// ===========================================================================
// SPOT | Dashboard de Análise Histórica
// Dados vêm de GET /historico/semanal/:idEmpresa e GET /historico/diario/:idEmpresa
// ===========================================================================

// Faixas de tempo de recuperação (minutos) - ajuste com o grupo se necessário
const TMR_NORMAL_ATE = 12;
const TMR_ATENCAO_ATE = 18;

const COR = { cpu: "#3B82F6", ram: "#8B5CF6", disco: "#10B981" };
const NOME = { cpu: "CPU", ram: "Memória RAM", disco: "Disco" };
const ICONE = { cpu: "fa-microchip", ram: "fa-memory", disco: "fa-hard-drive" };
const ROTULOS_TURNO = ["Manhã (06h–14h)", "Tarde (14h–22h)", "Madrugada (22h–06h)"];
const CHAVES_TURNO = ["manha", "tarde", "madrugada"];

let idEmpresa = null;
const dados = { semanal: null, diario: null };
const estado = { turnoPeriodo: "24h", turnoMetrica: "todos", tabelaPeriodo: "7d" };
const graficos = { turno: null, rosca: null, linha: null };

// ---------- utilitários ----------
function esc(texto) {
    return String(texto).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
}

function el(id) { return document.getElementById(id); }
function fmtMin(v) { return v === null || v === undefined ? "—" : v + " min"; }
function fmtPct(v) { return v === null || v === undefined ? "—" : String(v).replace(".", ",") + "%"; }

function classeTmr(min) {
    if (min <= TMR_NORMAL_ATE) return { etiqueta: "etiqueta-normal", cor: "#10B981" };
    if (min <= TMR_ATENCAO_ATE) return { etiqueta: "etiqueta-atencao", cor: "#F59E0B" };
    return { etiqueta: "etiqueta-critica", cor: "#EF4444" };
}

async function buscar(url) {
    const resposta = await fetch(url);
    if (!resposta.ok) throw new Error("HTTP " + resposta.status);
    return resposta.json();
}

function mostrarErro(texto) {
    const aviso = el("aviso-erro");
    aviso.innerText = texto;
    aviso.style.display = "block";
    el("txt-periodo").innerText = "—";
    el("txt-geracao").innerText = "—";
}

// ---------- inicialização ----------
async function inicializarHistorico() {
    const nome = sessionStorage.NOME_USUARIO;
    if (nome) el("b_usuario").innerText = nome;

    // ?empresa=1 na URL serve só para testar sem login
    idEmpresa = sessionStorage.ID_EMPRESA || new URLSearchParams(window.location.search).get("empresa");
    if (!idEmpresa) {
        mostrarErro("Sessão sem empresa. Faça login novamente.");
        return;
    }

    try {
        const respostas = await Promise.all([
            buscar(`/historico/semanal/${idEmpresa}`),
            buscar(`/historico/diario/${idEmpresa}`)
        ]);
        dados.semanal = respostas[0];
        dados.diario = respostas[1];

        Chart.defaults.font.family = "Inter, system-ui, sans-serif";
        Chart.defaults.font.size = 12;

        renderizarFaixa();
        renderizarKpis();
        renderizarGraficoTurno();
        renderizarRosca();
        renderizarGraficoLinha();
        renderizarResumo();
        renderizarTmr();
        renderizarTabela();
        ligarFiltros();
        carregarRelatorio();
    } catch (erro) {
        console.error("Erro ao carregar análise histórica:", erro);
        mostrarErro("Não foi possível carregar os dados históricos. Tente novamente em instantes.");
    }
}

function ligarFiltros() {
    function ligar(seletor, atributo, aoMudar) {
        document.querySelectorAll(seletor).forEach(function (botao) {
            botao.addEventListener("click", function () {
                botao.parentNode.querySelectorAll(".btn-filtro").forEach(function (b) { b.classList.remove("ativo"); });
                botao.classList.add("ativo");
                aoMudar(botao.getAttribute(atributo));
            });
        });
    }
    ligar("[data-turno-periodo]", "data-turno-periodo", function (v) { estado.turnoPeriodo = v; atualizarGraficoTurno(); });
    ligar("[data-turno-metrica]", "data-turno-metrica", function (v) { estado.turnoMetrica = v; atualizarGraficoTurno(); });
    ligar("[data-tabela-periodo]", "data-tabela-periodo", function (v) { estado.tabelaPeriodo = v; renderizarTabela(); });
}

// ---------- faixa de atualização ----------
function renderizarFaixa() {
    const s = dados.semanal.periodo;
    const d = dados.diario.periodo;
    el("txt-periodo").innerHTML =
        `<strong>${esc(s.rotulo)}</strong> · comparado à semana anterior (${esc(s.anterior)}). ` +
        `Nas visões de 24h: ${esc(d.janela)}.`;
}

// ---------- KPIs ----------
function etiquetaVariacao(atual, anterior, rotuloBase) {
    if (atual === null || anterior === null || atual === undefined || anterior === undefined) {
        return { classe: "etiqueta-neutra", texto: "Sem comparação com a semana anterior" };
    }
    const dif = atual - anterior;
    if (dif === 0) return { classe: "etiqueta-neutra", texto: "Igual à semana anterior" };
    const unidade = (rotuloBase === "alertas" && Math.abs(dif) === 1) ? "alerta" : rotuloBase;
    return dif < 0
        ? { classe: "etiqueta-normal", texto: `▼ ${Math.abs(dif)} ${unidade} vs. semana anterior` }
        : { classe: "etiqueta-critica", texto: `▲ ${dif} ${unidade} vs. semana anterior` };
}

function renderizarKpis() {
    const k = dados.semanal.kpis;
    const cartoes = [];

    const v1 = etiquetaVariacao(k.tmrGeral, k.tmrGeralAnterior, "min");
    cartoes.push({ icone: "fa-clock", titulo: "Tempo médio de recuperação", valor: fmtMin(k.tmrGeral),
        sub: "Todos os componentes e servidores", etiqueta: v1 });

    if (k.componenteMaiorTmr) {
        const acima = k.tmrGeral !== null ? k.componenteMaiorTmr.tmr - k.tmrGeral : 0;
        cartoes.push({ icone: "fa-memory", titulo: "Componente com maior recuperação", valor: esc(k.componenteMaiorTmr.nome),
            sub: `${k.componenteMaiorTmr.tmr} min em média`,
            etiqueta: acima > 0 ? { classe: "etiqueta-critica", texto: `▲ ${acima} min acima da média geral` }
                                : { classe: "etiqueta-neutra", texto: "Na média geral" } });
    } else {
        cartoes.push({ icone: "fa-memory", titulo: "Componente com maior recuperação", valor: "—",
            sub: "Sem recuperações no período", etiqueta: { classe: "etiqueta-neutra", texto: "—" } });
    }

    if (k.servidorMaisAlertas) {
        const s = k.servidorMaisAlertas;
        const v = etiquetaVariacao(s.alertas, s.anterior, "alertas");
        cartoes.push({ icone: "fa-server", titulo: "Servidor com mais alertas", valor: esc(s.hostname),
            sub: `${s.alertas} ocorrências · ${fmtPct(s.percentual)} do total`,
            etiqueta: v.classe === "etiqueta-critica" ? { classe: "etiqueta-atencao", texto: v.texto } : v });
    } else {
        cartoes.push({ icone: "fa-server", titulo: "Servidor com mais alertas", valor: "—",
            sub: "Sem alertas no período", etiqueta: { classe: "etiqueta-neutra", texto: "—" } });
    }

    if (k.diaMaisAlertas) {
        const d = k.diaMaisAlertas;
        cartoes.push({ icone: "fa-calendar-days", titulo: "Dia com mais alertas", valor: esc(d.diaSemana),
            sub: `${d.alertas} alertas · ${fmtPct(d.percentual)} das ocorrências`,
            etiqueta: { classe: "etiqueta-neutra", texto: `${d.criticos} deles críticos` } });
    } else {
        cartoes.push({ icone: "fa-calendar-days", titulo: "Dia com mais alertas", valor: "—",
            sub: "Sem alertas no período", etiqueta: { classe: "etiqueta-neutra", texto: "—" } });
    }

    el("kpis").innerHTML = cartoes.map(function (c) {
        return `
            <div class="cartao-metrica kpi-hist">
                <div class="topo-cartao-metrica">
                    <div class="info-titulo-metrica">
                        <i class="fa-solid ${c.icone} icone-metrica"></i>
                        <span>${c.titulo}</span>
                    </div>
                </div>
                <div class="valor-metrica-destaque">${c.valor}</div>
                <div class="sub-kpi">${c.sub}</div>
                <span class="etiqueta-estado ${c.etiqueta.classe}">${c.etiqueta.texto}</span>
            </div>`;
    }).join("");
}

// ---------- desempenho por turno ----------
function datasetsTurno() {
    const turnos = dados[estado.turnoPeriodo === "24h" ? "diario" : "semanal"].turnos;
    return ["cpu", "ram", "disco"]
        .filter(function (k) { return estado.turnoMetrica === "todos" || estado.turnoMetrica === k; })
        .map(function (k) {
            return {
                label: NOME[k],
                data: CHAVES_TURNO.map(function (t) { return turnos[t][k] === undefined ? null : turnos[t][k]; }),
                backgroundColor: COR[k], borderRadius: 4, maxBarThickness: 34
            };
        });
}

function renderizarGraficoTurno() {
    graficos.turno = new Chart(el("grafico-turno"), {
        type: "bar",
        data: { labels: ROTULOS_TURNO, datasets: datasetsTurno() },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { position: "bottom", labels: { usePointStyle: true, boxWidth: 8 } },
                tooltip: { callbacks: { label: function (c) { return ` ${c.dataset.label}: ${c.parsed.y}%`; } } }
            },
            scales: {
                y: { min: 0, max: 100, ticks: { stepSize: 25, callback: function (v) { return v + "%"; } } },
                x: { grid: { display: false } }
            }
        }
    });
    atualizarTextoTurno();
}

function atualizarGraficoTurno() {
    graficos.turno.data.datasets = datasetsTurno();
    graficos.turno.update();
    atualizarTextoTurno();
}

function atualizarTextoTurno() {
    const fonte = dados[estado.turnoPeriodo === "24h" ? "diario" : "semanal"];
    const t = fonte.turnoMaiorUso;
    const janela = estado.turnoPeriodo === "24h" ? "nas últimas 24h" : "nos últimos 7 dias";
    if (!t) {
        el("txt-turno-atencao").innerText = "Sem leituras no período selecionado.";
        return;
    }
    const partes = [];
    if (t.ram !== undefined && t.ram !== null) partes.push(`RAM média de ${Math.round(t.ram)}%`);
    if (t.cpu !== undefined && t.cpu !== null) partes.push(`CPU média de ${Math.round(t.cpu)}%`);
    el("txt-turno-atencao").innerHTML =
        `Turno que exige mais atenção: <strong>${esc(t.nome)}</strong> · ${partes.join(" e ")} ${janela}.`;
}

// ---------- rosca: componentes com mais alertas ----------
function renderizarRosca() {
    const comps = dados.semanal.componentes;
    el("total-rosca").innerText = dados.semanal.resumo.total;
    el("legenda-rosca").innerHTML = comps.map(function (c) {
        return `<div><i class="ponto-legenda ponto-${c.chave}"></i>${esc(c.nome)}<b>${c.alertas} · ${fmtPct(c.percentual)}</b></div>`;
    }).join("");

    graficos.rosca = new Chart(el("grafico-rosca"), {
        type: "doughnut",
        data: {
            labels: comps.map(function (c) { return c.nome; }),
            datasets: [{ data: comps.map(function (c) { return c.alertas; }),
                backgroundColor: comps.map(function (c) { return COR[c.chave]; }), borderWidth: 0 }]
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: "68%", plugins: { legend: { display: false } } }
    });
}

// ---------- alertas no período ----------
function renderizarGraficoLinha() {
    const dias = dados.semanal.alertasPorDia;
    function serie(rotulo, campo, cor) {
        return { label: rotulo, data: dias.map(function (d) { return d[campo]; }), borderColor: cor,
            backgroundColor: cor, tension: 0.35, pointRadius: 3, borderWidth: 2 };
    }
    graficos.linha = new Chart(el("grafico-linha"), {
        type: "line",
        data: {
            labels: dias.map(function (d) { return [d.rotulo, d.dataCurta]; }),
            datasets: [serie("Críticos", "criticos", "#EF4444"), serie("Atenção", "atencao", "#F59E0B")]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: { legend: { position: "bottom", labels: { usePointStyle: true, boxWidth: 8 } } },
            scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } }
        }
    });
}

// ---------- resumo do período ----------
function renderizarResumo() {
    const r = dados.semanal.resumo;
    const pc = r.total > 0 ? (r.criticos / r.total) * 100 : 0;
    const turno = r.turnoMaisAlertas
        ? `<strong>${esc(r.turnoMaisAlertas.nome)}</strong><small>${r.turnoMaisAlertas.alertas} alertas · ${fmtPct(r.turnoMaisAlertas.percentual)} do total</small>`
        : `<strong>—</strong><small>Sem alertas no período</small>`;
    const pico = r.picoCriticos
        ? `<strong>${esc(r.picoCriticos.diaSemana)} (${esc(r.picoCriticos.data)})</strong><small>${r.picoCriticos.qtd} críticos · maior do período</small>`
        : `<strong>—</strong><small>Nenhum alerta crítico no período</small>`;

    el("resumo-periodo").innerHTML = `
        <div>
            <span>TOTAL DE ALERTAS</span>
            <strong>${r.total}</strong>
            <div class="barra-gravidade">
                <i style="width:${pc}%;background:#EF4444"></i>
                <i style="width:${r.total > 0 ? 100 - pc : 0}%;background:#F59E0B"></i>
            </div>
            <small>${r.criticos} críticos · ${r.atencao} atenção</small>
        </div>
        <div><span>TURNO COM MAIS ALERTAS</span>${turno}</div>
        <div><span>PICO DE ALERTAS CRÍTICOS</span>${pico}</div>`;
}

// ---------- tempo médio de recuperação ----------
function renderizarTmr() {
    const s = dados.semanal;
    const media = s.kpis.tmrGeral;
    const valores = s.componentes.map(function (c) { return c.tmr; })
        .concat(s.tmrServidores.map(function (x) { return x.tmr; }), [media])
        .filter(function (v) { return v !== null && v !== undefined; });
    const max = Math.max(30, Math.ceil(Math.max.apply(null, valores.concat([0])) / 5) * 5);
    const marcador = media !== null ? `<b style="left:${(media / max) * 100}%"></b>` : "";
    const legenda = media !== null ? `Linha tracejada = média geral (${media} min)` : "Sem recuperações no período";
    el("sub-tmr-comp").innerText = legenda;
    el("sub-tmr-srv").innerText = legenda;

    el("tmr-componentes").innerHTML = s.componentes.map(function (c) {
        const barra = c.tmr !== null
            ? `<i style="width:${(c.tmr / max) * 100}%;background:${COR[c.chave]}"></i>${marcador}` : "";
        return `
            <div class="linha-tmr">
                <div class="rotulo"><i class="fa-solid ${ICONE[c.chave]}"></i>${esc(c.nome)}</div>
                <div class="trilho-tmr">${barra}</div>
                <div class="valor">${fmtMin(c.tmr)}</div>
                <div class="qtd">${c.alertas} alertas</div>
            </div>`;
    }).join("");

    el("tmr-servidores").innerHTML = s.tmrServidores.length
        ? s.tmrServidores.map(function (x) {
            return `
                <div class="linha-tmr so-servidor">
                    <div class="rotulo">${esc(x.hostname)}</div>
                    <div class="trilho-tmr"><i style="width:${(x.tmr / max) * 100}%;background:${classeTmr(x.tmr).cor}"></i>${marcador}</div>
                    <div class="valor">${x.tmr} min</div>
                </div>`;
        }).join("")
        : `<div class="vazio-hist">Nenhum servidor com recuperação registrada no período.</div>`;
}

// ---------- tabela servidor x componente ----------
function renderizarTabela() {
    const linhas = dados[estado.tabelaPeriodo === "24h" ? "diario" : "semanal"].servidores;
    const corpo = el("tabela-servidores");

    if (!linhas.length) {
        corpo.innerHTML = `<tr><td colspan="6" class="vazio-hist">Nenhum alerta no período selecionado.</td></tr>`;
        return;
    }

    const maximo = Math.max.apply(null, linhas.map(function (l) { return Math.max(l.cpu, l.ram, l.disco); }).concat([1]));
    function celula(v) {
        const alfa = 0.08 + (v / maximo) * 0.8;
        const cor = v / maximo >= 0.5 ? "#FFFFFF" : "inherit";
        return `<td style="background:rgba(29,78,216,${alfa.toFixed(2)});color:${cor};font-weight:700">${v}</td>`;
    }

    corpo.innerHTML = linhas.map(function (l) {
        const tmr = l.tmr === null
            ? `<td><span class="etiqueta-estado etiqueta-neutra">—</span></td>`
            : `<td><span class="etiqueta-estado ${classeTmr(l.tmr).etiqueta}">${l.tmr} min</span></td>`;
        return `<tr><td>${esc(l.hostname)}</td>${celula(l.cpu)}${celula(l.ram)}${celula(l.disco)}` +
            `<td style="font-weight:700">${l.total}</td>${tmr}</tr>`;
    }).join("");
}

// ---------- relatório semanal em PDF ----------
// O PDF é gerado pelo Python (outro repositório) e fica guardado na tabela `relatorio` do MySQL.
// Aqui só consultamos a data de geração e entregamos o download.
let relatorioDisponivel = false;

async function carregarRelatorio() {
    const botao = el("btn-baixar");
    try {
        const r = await buscar(`/relatorio/ultimo/${idEmpresa}`);
        relatorioDisponivel = r.existe;
        el("txt-geracao").innerHTML = r.existe
            ? `Relatório semanal gerado em <strong>${esc(r.geradoEm)}</strong> (${esc(r.periodoInicio)} a ${esc(r.periodoFim)}) · Fonte: histórico MySQL.`
            : `Relatório semanal <strong>ainda não gerado</strong> · Fonte: histórico MySQL.`;
    } catch (erro) {
        console.error("Erro ao consultar o relatório semanal:", erro);
        relatorioDisponivel = false;
        el("txt-geracao").innerText = "Não foi possível consultar o relatório semanal.";
    }
    botao.disabled = !relatorioDisponivel;
    botao.style.opacity = relatorioDisponivel ? "" : "0.5";
    botao.style.cursor = relatorioDisponivel ? "" : "not-allowed";
    botao.title = relatorioDisponivel ? "" : "O relatório semanal ainda não foi gerado";
}

function baixarRelatorio() {
    if (!relatorioDisponivel) return;
    window.location.href = `/relatorio/baixar/${idEmpresa}`;
}
