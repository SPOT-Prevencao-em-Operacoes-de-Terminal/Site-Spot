const INTERVALO_MS = 5000;
const MAX_PONTOS = 25;
const MARGEM_ATENCAO_PADRAO = 5;
const MARGEM_ATENCAO_DISPONIVEL_GB = 2;
const MARGEM_ATENCAO_PROCESSO_MB = 512;
const ESCALA_PROCESSO_PADRAO_MB = 4096;

const COMP = {
    RAM_PORCENTAGEM: 3,
    RAM_USADA: 7,
    RAM_DISPONIVEL: 8,
    RAM_CACHE: 9,
    SWAP_USO: 10,
    SWAP_USADO_GB: 11,
    MAIOR_PROCESSO: 12
};

let graficoComposicao = null;
let graficoSwapProcesso = null;
let timerPolling = null;
let idServidorAtual = null;

// ---------- utilitários ----------
function esc(texto) {
    return String(texto).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
}

function fmt(valor, casas) {
    const num = Number(valor);
    if (casas === undefined) casas = 1;
    return Number.isInteger(num) ? String(num) : num.toFixed(casas);
}

function sufixoDe(unidade) {
    return unidade === "%" ? "%" : " " + (unidade || "");
}

function numOuNull(item) {
    if (!item || item.valor === null || item.valor === undefined) return null;
    const n = Number(item.valor);
    return Number.isNaN(n) ? null : n;
}

function limOuNull(item) {
    if (!item || item.limite === null || item.limite === undefined) return null;
    const n = Number(item.limite);
    return Number.isNaN(n) ? null : n;
}

function obterIdServidor() {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("idServidor") || sessionStorage.ID_MAQUINA;

    if (!id) {
        window.location.href = "./cardsAdmin.html";
        return null;
    }

    sessionStorage.ID_MAQUINA = id;
    return id;
}

// ---------- regras de status e KPIs ----------
function calcularStatus(valor, limite, opcoes) {
    if (valor === null || valor === undefined || limite === null || limite === undefined) {
        return { classe: "etiqueta-normal", texto: "Normal" };
    }

    const invertido = Boolean(opcoes && opcoes.invertido);
    const margem = opcoes && opcoes.margem !== undefined ? opcoes.margem : MARGEM_ATENCAO_PADRAO;

    if (invertido) {
        if (valor <= limite) return { classe: "etiqueta-critica", texto: "Crítico" };
        if (valor <= limite + margem) return { classe: "etiqueta-atencao", texto: "Atenção" };
        return { classe: "etiqueta-normal", texto: "Normal" };
    }

    if (valor >= limite) return { classe: "etiqueta-critica", texto: "Crítico" };
    if (valor >= limite - margem) return { classe: "etiqueta-atencao", texto: "Atenção" };
    return { classe: "etiqueta-normal", texto: "Normal" };
}

function atualizarTooltip(idTooltip, titulo, limite, unidade, opcoes) {
    const painel = document.getElementById(idTooltip);
    if (!painel) return;

    if (limite === null || limite === undefined) {
        painel.innerHTML = `
            <span class="titulo-tooltip">${esc(titulo)}</span>
            <div class="item-parametro"><span>Limite não configurado</span></div>`;
        return;
    }

    const invertido = Boolean(opcoes && opcoes.invertido);
    const margem = opcoes && opcoes.margem !== undefined ? opcoes.margem : MARGEM_ATENCAO_PADRAO;
    const sufixo = sufixoDe(unidade);

    const textos = invertido
        ? {
            normal: `Normal: &gt; ${fmt(limite + margem)}${sufixo}`,
            atencao: `Atenção: ${fmt(limite)}${sufixo} - ${fmt(limite + margem)}${sufixo}`,
            critico: `Crítico: &le; ${fmt(limite)}${sufixo}`
        }
        : {
            normal: `Normal: &lt; ${fmt(Math.max(0, limite - margem))}${sufixo}`,
            atencao: `Atenção: ${fmt(Math.max(0, limite - margem))}${sufixo} - ${fmt(limite)}${sufixo}`,
            critico: `Crítico: &ge; ${fmt(limite)}${sufixo}`
        };

    painel.innerHTML = `
        <span class="titulo-tooltip">${esc(titulo)}</span>
        <div class="item-parametro">
            <span class="ponto-etiqueta ponto-verde"></span>
            <span>${textos.normal}</span>
        </div>
        <div class="item-parametro">
            <span class="ponto-etiqueta ponto-amarelo"></span>
            <span>${textos.atencao}</span>
        </div>
        <div class="item-parametro">
            <span class="ponto-etiqueta ponto-vermelho"></span>
            <span>${textos.critico}</span>
        </div>`;
}

function aplicarKpi(config) {
    const elValor = document.getElementById(config.idValor);
    const elSubvalor = document.getElementById(config.idSubvalor);
    const elBarra = document.getElementById(config.idBarra);
    const elStatus = document.getElementById(config.idStatus);

    if (elValor) elValor.innerText = config.textoValor;
    if (elSubvalor) elSubvalor.innerText = config.textoSubvalor;
    if (elBarra) {
        const percentual = Math.max(0, Math.min(config.percentualBarra || 0, 100));
        elBarra.style.width = `${percentual.toFixed(1)}%`;
    }
    if (elStatus) {
        const estado = calcularStatus(config.valorAvaliacao, config.limite, config.opcoes);
        elStatus.className = `etiqueta-estado ${estado.classe}`;
        elStatus.innerHTML = `<i class="fa-solid fa-circle-info icone-info-etiqueta"></i> ${estado.texto}`;
    }

    atualizarTooltip(config.idTooltip, config.tituloTooltip, config.limite, config.unidadeTooltip, config.opcoes);
}

function atualizarKpis(dados) {
    const itemRamPct = dados[COMP.RAM_PORCENTAGEM];
    const itemUsada = dados[COMP.RAM_USADA];
    const itemDisp = dados[COMP.RAM_DISPONIVEL];
    const itemCache = dados[COMP.RAM_CACHE];
    const itemSwapPct = dados[COMP.SWAP_USO];
    const itemSwapGb = dados[COMP.SWAP_USADO_GB];
    const itemProc = dados[COMP.MAIOR_PROCESSO];

    const ramPct = numOuNull(itemRamPct);
    const usadaGb = numOuNull(itemUsada);
    const dispGb = numOuNull(itemDisp);
    const cacheGb = numOuNull(itemCache);
    const swapPct = numOuNull(itemSwapPct);
    const swapGb = numOuNull(itemSwapGb);
    const procMb = numOuNull(itemProc);

    let totalRamGb = null;
    if (usadaGb !== null && dispGb !== null) {
        totalRamGb = usadaGb + dispGb + (cacheGb || 0);
    } else if (usadaGb !== null && ramPct !== null && ramPct > 0) {
        totalRamGb = usadaGb / (ramPct / 100);
    }

    // 1. RAM Usada (GB e %)
    const limiteRamPct = limOuNull(itemRamPct);
    const limiteRamGb = limOuNull(itemUsada);
    const usarLimitePct = limiteRamPct !== null || ramPct !== null;
    aplicarKpi({
        idValor: "valor-kpi-ram-usada",
        idSubvalor: "subvalor-kpi-ram-usada",
        idBarra: "barra-kpi-ram-usada",
        idStatus: "status-kpi-ram-usada",
        idTooltip: "tooltip-kpi-ram-usada",
        tituloTooltip: "RAM Usada",
        unidadeTooltip: usarLimitePct ? "%" : "GB",
        textoValor: usadaGb !== null ? `${fmt(usadaGb, 1)} GB` : "--",
        textoSubvalor: ramPct !== null ? `${fmt(ramPct, 1)}%` : "--",
        percentualBarra: ramPct !== null ? ramPct : (totalRamGb && usadaGb !== null ? (usadaGb / totalRamGb) * 100 : 0),
        valorAvaliacao: limiteRamPct !== null ? ramPct : (limiteRamGb !== null ? usadaGb : ramPct),
        limite: limiteRamPct !== null ? limiteRamPct : limiteRamGb,
        opcoes: { invertido: false, margem: MARGEM_ATENCAO_PADRAO }
    });

    // 2. RAM Disponível (id_componente = 8, regra invertida)
    const limiteDisp = limOuNull(itemDisp);
    const margemDisp = limiteDisp !== null && limiteDisp < 1 ? 0.5 : MARGEM_ATENCAO_DISPONIVEL_GB;
    aplicarKpi({
        idValor: "valor-kpi-ram-disponivel",
        idSubvalor: "subvalor-kpi-ram-disponivel",
        idBarra: "barra-kpi-ram-disponivel",
        idStatus: "status-kpi-ram-disponivel",
        idTooltip: "tooltip-kpi-ram-disponivel",
        tituloTooltip: "Disponível",
        unidadeTooltip: "GB",
        textoValor: dispGb !== null ? `${fmt(dispGb, 1)} GB` : "--",
        textoSubvalor: totalRamGb ? `de ${fmt(totalRamGb, 1)} GB` : "GB",
        percentualBarra: totalRamGb && dispGb !== null ? (dispGb / totalRamGb) * 100 : 0,
        valorAvaliacao: dispGb,
        limite: limiteDisp,
        opcoes: { invertido: true, margem: margemDisp }
    });

    // 3. Uso de Swap (% e GB)
    const limiteSwap = limOuNull(itemSwapPct);
    aplicarKpi({
        idValor: "valor-kpi-swap",
        idSubvalor: "subvalor-kpi-swap",
        idBarra: "barra-kpi-swap",
        idStatus: "status-kpi-swap",
        idTooltip: "tooltip-kpi-swap",
        tituloTooltip: "Swap",
        unidadeTooltip: "%",
        textoValor: swapPct !== null ? `${fmt(swapPct, 1)}%` : "--",
        textoSubvalor: swapGb !== null ? `${fmt(swapGb, 2)} GB` : "--",
        percentualBarra: swapPct !== null ? swapPct : 0,
        valorAvaliacao: swapPct,
        limite: limiteSwap,
        opcoes: { invertido: false, margem: MARGEM_ATENCAO_PADRAO }
    });

    // 4. Maior Processo Ofensor (MB)
    const limiteProc = limOuNull(itemProc);
    const margemProc = limiteProc !== null ? Math.min(MARGEM_ATENCAO_PROCESSO_MB, Math.round(limiteProc * 0.2)) : MARGEM_ATENCAO_PROCESSO_MB;
    const escalaProc = Math.max(limiteProc || ESCALA_PROCESSO_PADRAO_MB, procMb || 0);
    aplicarKpi({
        idValor: "valor-kpi-ofensor",
        idSubvalor: "subvalor-kpi-ofensor",
        idBarra: "barra-kpi-ofensor",
        idStatus: "status-kpi-ofensor",
        idTooltip: "tooltip-kpi-ofensor",
        tituloTooltip: "Maior Processo",
        unidadeTooltip: "MB",
        textoValor: procMb !== null ? `${fmt(procMb, 0)} MB` : "--",
        textoSubvalor: itemProc && itemProc.nome ? itemProc.nome : "MB",
        percentualBarra: procMb !== null && escalaProc > 0 ? (procMb / escalaProc) * 100 : 0,
        valorAvaliacao: procMb,
        limite: limiteProc,
        opcoes: { invertido: false, margem: margemProc }
    });
}

// ---------- gráficos ----------
function renderizarGraficoComposicao() {
    const canvas = document.getElementById("graficoComposicaoRam");
    if (!canvas) return;
    if (graficoComposicao) graficoComposicao.destroy();

    const criarSerie = function (rotulo, cor) {
        return {
            label: rotulo,
            data: [],
            borderColor: cor,
            backgroundColor: "transparent",
            tension: 0.32,
            borderWidth: 2.2,
            pointRadius: 0,
            pointHoverRadius: 4
        };
    };

    graficoComposicao = new Chart(canvas.getContext("2d"), {
        type: "line",
        data: {
            labels: [],
            datasets: [
                criarSerie("Usada (GB)", "#2563EB"),
                criarSerie("Disponível (GB)", "#10B981"),
                criarSerie("Cache (GB)", "#F59E0B")
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { mode: "index", intersect: false },
            plugins: { legend: { display: false } },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        maxTicksLimit: 5,
                        color: "#94A3B8",
                        callback: function (v) { return v + " GB"; }
                    },
                    grid: { color: "#F1F5F9" }
                },
                x: {
                    ticks: { color: "#94A3B8", maxTicksLimit: 6 },
                    grid: { display: false }
                }
            }
        }
    });
}

function filtrarComposicaoRam(tipo, elementoBotao) {
    document.querySelectorAll(".cartao-ram-composicao .btn-filtro").forEach(function (btn) {
        btn.classList.remove("ativo");
    });
    if (elementoBotao) elementoBotao.classList.add("ativo");

    if (!graficoComposicao) return;

    const visiveisPorTipo = {
        todos: [true, true, true],
        usada: [true, false, false],
        disponivel: [false, true, false],
        cache: [false, false, true]
    };
    const visiveis = visiveisPorTipo[tipo] || visiveisPorTipo.todos;

    visiveis.forEach(function (visivel, indice) {
        graficoComposicao.setDatasetVisibility(indice, visivel);
    });
    graficoComposicao.update();
}

function renderizarGraficoSwapProcesso() {
    const canvas = document.getElementById("graficoSwapProcesso");
    if (!canvas) return;
    if (graficoSwapProcesso) graficoSwapProcesso.destroy();

    graficoSwapProcesso = new Chart(canvas.getContext("2d"), {
        type: "line",
        data: {
            labels: [],
            datasets: [
                {
                    label: "Swap (%)",
                    data: [],
                    borderColor: "#EF4444",
                    backgroundColor: "rgba(239, 68, 68, 0.08)",
                    fill: true,
                    tension: 0.32,
                    borderWidth: 2,
                    pointRadius: 0,
                    pointHoverRadius: 4,
                    yAxisID: "ySwap"
                },
                {
                    label: "Processo (MB)",
                    data: [],
                    borderColor: "#8B5CF6",
                    backgroundColor: "transparent",
                    tension: 0.32,
                    borderWidth: 2,
                    pointRadius: 0,
                    pointHoverRadius: 4,
                    yAxisID: "yProcesso"
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { mode: "index", intersect: false },
            plugins: { legend: { display: false } },
            scales: {
                ySwap: {
                    type: "linear",
                    position: "left",
                    min: 0,
                    max: 100,
                    ticks: {
                        stepSize: 25,
                        color: "#EF4444",
                        callback: function (v) { return v + "%"; }
                    },
                    grid: { color: "#F1F5F9" }
                },
                yProcesso: {
                    type: "linear",
                    position: "right",
                    min: 0,
                    ticks: {
                        maxTicksLimit: 5,
                        color: "#8B5CF6",
                        callback: function (v) { return v + " MB"; }
                    },
                    grid: { drawOnChartArea: false }
                },
                x: {
                    ticks: { color: "#94A3B8", maxTicksLimit: 5 },
                    grid: { display: false }
                }
            }
        }
    });
}

function extrairSerie(resposta, idComp) {
    return resposta[idComp] && Array.isArray(resposta[idComp].dados) ? resposta[idComp].dados : [];
}

function adicionarPonto(grafico, momento, valores) {
    if (!grafico || !momento) return;
    const rotulos = grafico.data.labels;
    if (rotulos[rotulos.length - 1] === momento) return;

    rotulos.push(momento);
    valores.forEach(function (v, indice) {
        grafico.data.datasets[indice].data.push(v);
    });

    if (rotulos.length > MAX_PONTOS) {
        rotulos.shift();
        grafico.data.datasets.forEach(function (d) { d.data.shift(); });
    }
    grafico.update("none");
}

function adicionarPontosTempoReal(dados) {
    const refComp = dados[COMP.RAM_USADA] || dados[COMP.RAM_DISPONIVEL] || dados[COMP.RAM_CACHE];
    if (refComp && refComp.momento) {
        adicionarPonto(graficoComposicao, refComp.momento, [
            numOuNull(dados[COMP.RAM_USADA]),
            numOuNull(dados[COMP.RAM_DISPONIVEL]),
            numOuNull(dados[COMP.RAM_CACHE])
        ]);
    }

    const refSwap = dados[COMP.SWAP_USO] || dados[COMP.MAIOR_PROCESSO];
    if (refSwap && refSwap.momento) {
        adicionarPonto(graficoSwapProcesso, refSwap.momento, [
            numOuNull(dados[COMP.SWAP_USO]),
            numOuNull(dados[COMP.MAIOR_PROCESSO])
        ]);
    }
}

// ---------- fetch das APIs ----------
async function carregarHistoricoRam() {
    try {
        const resposta = await fetch(`/medidas/ram/ultimas/${idServidorAtual}?limite=${MAX_PONTOS}`);
        if (!resposta.ok) throw new Error("HTTP " + resposta.status);
        const dados = await resposta.json();

        const serieUsada = extrairSerie(dados, COMP.RAM_USADA);
        const serieDisp = extrairSerie(dados, COMP.RAM_DISPONIVEL);
        const serieCache = extrairSerie(dados, COMP.RAM_CACHE);
        const baseComp = serieUsada.length ? serieUsada : (serieDisp.length ? serieDisp : serieCache);

        if (graficoComposicao) {
            graficoComposicao.data.labels = baseComp.map(function (p) { return p.momento; });
            graficoComposicao.data.datasets[0].data = serieUsada.map(function (p) { return p.valor; });
            graficoComposicao.data.datasets[1].data = serieDisp.map(function (p) { return p.valor; });
            graficoComposicao.data.datasets[2].data = serieCache.map(function (p) { return p.valor; });
            graficoComposicao.update();
        }

        const serieSwap = extrairSerie(dados, COMP.SWAP_USO);
        const serieProc = extrairSerie(dados, COMP.MAIOR_PROCESSO);
        const baseSwap = serieSwap.length ? serieSwap : serieProc;

        if (graficoSwapProcesso) {
            graficoSwapProcesso.data.labels = baseSwap.map(function (p) { return p.momento; });
            graficoSwapProcesso.data.datasets[0].data = serieSwap.map(function (p) { return p.valor; });
            graficoSwapProcesso.data.datasets[1].data = serieProc.map(function (p) { return p.valor; });
            graficoSwapProcesso.update();
        }
    } catch (erro) {
        console.error("Erro ao buscar histórico de memória RAM:", erro);
    }
}

async function atualizarTempoRealRam() {
    try {
        const resposta = await fetch(`/medidas/ram/tempo-real/${idServidorAtual}`);
        if (!resposta.ok) throw new Error("HTTP " + resposta.status);
        const dados = await resposta.json();

        atualizarKpis(dados);
        adicionarPontosTempoReal(dados);
    } catch (erro) {
        console.error("Erro ao buscar tempo real de memória RAM:", erro);
    }
}

async function carregarAlertasRam() {
    try {
        const resposta = await fetch(`/alertas/ram/${idServidorAtual}?limite=10`);
        if (!resposta.ok) throw new Error("HTTP " + resposta.status);
        renderizarAlertasRam(await resposta.json());
    } catch (erro) {
        console.error("Erro ao buscar alertas de memória RAM:", erro);
    }
}

// ---------- alertas e modal ----------
function textoTempoAlerta(segundos, momento) {
    if (segundos < 60) return "Agora";
    if (segundos < 3600) return `Há ${Math.floor(segundos / 60)} min`;
    if (segundos < 86400) return `Há ${Math.floor(segundos / 3600)} h`;
    return momento;
}

function renderizarAlertasRam(alertas) {
    const elPainel = document.getElementById("lista-alertas-ram");
    const elModal = document.getElementById("conteudo-modal-alertas-ram");
    if (!elPainel || !elModal) return;

    if (!alertas || !alertas.length) {
        const vazio = `<p class="mensagem-alerta">Nenhum alerta de memória RAM registrado.</p>`;
        elPainel.innerHTML = vazio;
        elModal.innerHTML = vazio;
        return;
    }

    const configEstado = {
        critico: { classeModal: "etiqueta-critica", textoModal: "Crítico", classePonto: "alerta-critico" },
        atencao: { classeModal: "etiqueta-atencao", textoModal: "Atenção", classePonto: "alerta-atencao" }
    };

    let htmlPainel = "";
    let htmlModal = "";

    alertas.forEach(function (alerta, indice) {
        const estado = String(alerta.grau_alerta).toLowerCase().startsWith("cr") ? "critico" : "atencao";
        const conf = configEstado[estado];
        const sufixo = sufixoDe(alerta.unidade_medida);
        const limiteTxt = alerta.limite === null || alerta.limite === undefined
            ? ""
            : ` (limite ${fmt(alerta.limite)}${sufixo})`;
        const mensagemCurta = esc(`${alerta.componente} em ${fmt(alerta.valor)}${sufixo}`);
        const mensagemCompleta = esc(`${alerta.componente} em ${fmt(alerta.valor)}${sufixo}${limiteTxt}`);
        const tempo = esc(textoTempoAlerta(alerta.segundos_atras, alerta.momento));

        if (indice < 3) {
            htmlPainel += `
                <div class="item-alerta-historico" onclick="abrirModalHistoricoRam()">
                    <div class="conteudo-alerta-item">
                        <span class="ponto-estado-alerta ${conf.classePonto}"></span>
                        <div>
                            <p class="mensagem-alerta">${mensagemCurta}</p>
                            <span class="tempo-alerta">${tempo}</span>
                        </div>
                    </div>
                    <i class="fa-solid fa-chevron-right icone-seta-alerta"></i>
                </div>`;
        }

        htmlModal += `
            <div class="item-alerta-historico">
                <div class="conteudo-alerta-item">
                    <span class="ponto-estado-alerta ${conf.classePonto}"></span>
                    <div>
                        <p class="mensagem-alerta">${mensagemCompleta}</p>
                        <span class="tempo-alerta">${tempo}</span>
                    </div>
                </div>
                <span class="badge-modal ${conf.classeModal}">${conf.textoModal}</span>
            </div>`;
    });

    elPainel.innerHTML = htmlPainel;
    elModal.innerHTML = htmlModal;
}

function abrirModalHistoricoRam() {
    const modal = document.getElementById("modal-historico-ram");
    if (modal) modal.classList.add("ativo");
}

function fecharModalHistoricoRam() {
    const modal = document.getElementById("modal-historico-ram");
    if (modal) modal.classList.remove("ativo");
}

window.addEventListener("click", function (event) {
    const modal = document.getElementById("modal-historico-ram");
    if (event.target === modal) fecharModalHistoricoRam();
});

// ---------- inicialização e polling ----------
async function cicloRam() {
    await atualizarTempoRealRam();
    await carregarAlertasRam();
}

async function inicializarDashboardRam() {
    idServidorAtual = obterIdServidor();
    if (!idServidorAtual) return;

    const titulo = document.getElementById("titulo-maquina-ram");
    if (titulo) {
        titulo.innerText = `Memória RAM · Máquina ${idServidorAtual}`;
    }

    renderizarGraficoComposicao();
    renderizarGraficoSwapProcesso();

    await carregarHistoricoRam();
    await cicloRam();
    timerPolling = setInterval(cicloRam, INTERVALO_MS);
}

document.addEventListener("DOMContentLoaded", inicializarDashboardRam);
