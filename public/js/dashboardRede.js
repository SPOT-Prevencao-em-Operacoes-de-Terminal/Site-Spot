const INTERVALO_REDE_MS = 10000;
const INTERVALO_HISTORICO_REDE_MS = 30000;

const METRICAS_REDE = {
    trafego: {
        rotulo: "Tráfego total",
        ids: {
            valor: "valor-rede-trafego",
            status: "status-rede-trafego",
            barra: "barra-rede-trafego",
            limite: "limite-rede-trafego"
        }
    },
    download: {
        rotulo: "Download",
        ids: {
            valor: "valor-rede-download",
            status: "status-rede-download",
            barra: "barra-rede-download",
            limite: "limite-rede-download"
        }
    },
    upload: {
        rotulo: "Upload",
        ids: {
            valor: "valor-rede-upload",
            status: "status-rede-upload",
            barra: "barra-rede-upload",
            limite: "limite-rede-upload"
        }
    },
    retransmissoes: {
        rotulo: "Retransmissões TCP",
        ids: {
            valor: "valor-rede-retransmissoes",
            status: null,
            barra: "barra-rede-retransmissoes",
            limite: "limite-rede-retransmissoes"
        }
    },
    descartados: {
        rotulo: "Pacotes descartados",
        ids: {
            valor: "valor-rede-descartados",
            status: null,
            barra: "barra-rede-descartados",
            limite: "limite-rede-descartados"
        }
    }
};

let idServidorRede = null;
let perfilRede = "admin";
let dadosAtuaisRede = {};
let historicoRede = {};
let alertasRede = [];
let graficoRede = null;

function escaparHtmlRede(texto) {
    return String(texto ?? "").replace(/[&<>"']/g, function (caractere) {
        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[caractere];
    });
}

function formatarNumeroRede(valor, casas) {
    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return "--";
    }

    return numero.toLocaleString("pt-BR", {
        minimumFractionDigits: 0,
        maximumFractionDigits: casas ?? 2
    });
}

function formatarLeituraRede(item) {
    if (!item || item.valor === null || item.valor === undefined) {
        return "--";
    }

    const valor = Number(item.valor);
    const unidade = item.unidade_medida || "";

    if (!Number.isFinite(valor)) {
        return "--";
    }

    if (unidade === "MB/s" && valor > 0 && valor < 1) {
        return `${formatarNumeroRede(valor * 1024, 1)} KB/s`;
    }

    const numeroFormatado = formatarNumeroRede(valor, 2);

    if (unidade === "%") {
        return `${numeroFormatado}%`;
    }

    return `${numeroFormatado} ${unidade}`.trim();
}

function formatarLimiteRede(item) {
    if (!item || item.limite === null || item.limite === undefined) {
        return "Limite não configurado";
    }

    const limite = formatarNumeroRede(item.limite, 2);
    const unidade = item.unidade_medida || "";

    return `Limite: ${limite} ${unidade}`.trim();
}

function obterLimiteAtencaoRede(item) {
    const limite = Number(item.limite);

    // Mantém a margem de 5 usada para métricas em MB/s.
    // Para porcentagens, usa 75% do limite para respeitar a unidade.
    if (item.unidade_medida === "%") {
        return Math.max(0, limite * 0.75);
    }

    return Math.max(0, limite - 5);
}

function obterStatusRede(item) {
    if (!item || item.valor === null || item.valor === undefined) {
        return {
            classe: "etiqueta-atencao",
            texto: "Sem leitura"
        };
    }

    if (item.limite === null || item.limite === undefined) {
        return {
            classe: "etiqueta-atencao",
            texto: "Sem limite"
        };
    }

    const valor = Number(item.valor);
    const limite = Number(item.limite);
    const inicioAtencao = obterLimiteAtencaoRede(item);

    if (!Number.isFinite(valor) || !Number.isFinite(limite)) {
        return {
            classe: "etiqueta-atencao",
            texto: "Sem leitura"
        };
    }

    if (valor >= limite) {
        return {
            classe: "etiqueta-critica",
            texto: "Crítico"
        };
    }

    if (valor >= inicioAtencao) {
        return {
            classe: "etiqueta-atencao",
            texto: "Atenção"
        };
    }

    return {
        classe: "etiqueta-normal",
        texto: "Normal"
    };
}

function prepararTooltipRede(chave, statusEl) {
    let container = statusEl.closest(".container-etiqueta");

    if (!container) {
        container = document.createElement("div");
        container.className = "container-etiqueta";
        statusEl.parentNode.insertBefore(container, statusEl);
        container.appendChild(statusEl);
    }

    let tooltip = container.querySelector(".painel-tooltip-parametros");

    if (!tooltip) {
        tooltip = document.createElement("div");
        tooltip.className = "painel-tooltip-parametros";
        tooltip.id = `tooltip-rede-${chave}`;
        container.appendChild(tooltip);
    }

    return tooltip;
}

function atualizarTooltipRede(chave, item, statusEl) {
    const tooltip = prepararTooltipRede(chave, statusEl);
    const titulo = METRICAS_REDE[chave].rotulo;

    if (!item || item.limite === null || item.limite === undefined) {
        tooltip.innerHTML = `
            <span class="titulo-tooltip">${escaparHtmlRede(titulo)}</span>
            <div class="item-parametro">
                <span>Limite não configurado</span>
            </div>`;
        return;
    }

    const limite = Number(item.limite);
    const inicioAtencao = obterLimiteAtencaoRede(item);
    const unidade = item.unidade_medida === "%"
        ? "%"
        : ` ${item.unidade_medida || ""}`;

    const inicioFormatado = formatarNumeroRede(inicioAtencao, 2);
    const limiteFormatado = formatarNumeroRede(limite, 2);

    tooltip.innerHTML = `
        <span class="titulo-tooltip">${escaparHtmlRede(titulo)}</span>

        <div class="item-parametro">
            <span class="ponto-etiqueta ponto-verde"></span>
            <span>Normal: &lt; ${inicioFormatado}${unidade}</span>
        </div>

        <div class="item-parametro">
            <span class="ponto-etiqueta ponto-amarelo"></span>
            <span>Atenção: ${inicioFormatado} a &lt; ${limiteFormatado}${unidade}</span>
        </div>

        <div class="item-parametro">
            <span class="ponto-etiqueta ponto-vermelho"></span>
            <span>Crítico: &ge; ${limiteFormatado}${unidade}</span>
        </div>`;
}

function atualizarIndicadoresRede(dados) {
    dadosAtuaisRede = dados || {};

    Object.keys(METRICAS_REDE).forEach(function (chave) {
        const config = METRICAS_REDE[chave];
        const item = dadosAtuaisRede[chave];

        const valorEl = document.getElementById(config.ids.valor);
        const statusEl = document.getElementById(config.ids.status);
        const barraEl = document.getElementById(config.ids.barra);
        const limiteEl = document.getElementById(config.ids.limite);

        if (!valorEl || !barraEl || !limiteEl) {
            return;
        }

        valorEl.textContent = formatarLeituraRede(item);

        const status = obterStatusRede(item);

        if (statusEl) {
            statusEl.className = `etiqueta-estado ${status.classe}`;
            statusEl.innerHTML = `
                <i class="fa-solid fa-circle-info icone-info-etiqueta"></i>
                ${escaparHtmlRede(status.texto)}`;
            atualizarTooltipRede(chave, item, statusEl);
        }
        limiteEl.textContent = formatarLimiteRede(item);

        if (item && item.limite !== null && item.limite !== undefined) {
            const valor = Number(item.valor);
            const limite = Number(item.limite);
            const percentual = limite > 0 ? (valor / limite) * 100 : 0;

            barraEl.style.width = `${Math.min(Math.max(percentual, 0), 100)}%`;
        } else {
            barraEl.style.width = "0%";
        }
    });

    atualizarStatusQualidadeRede();
    preencherResumoRede();
}

function atualizarStatusQualidadeRede() {
    const statusEl = document.getElementById("status-rede-qualidade");
    const tooltip = document.getElementById("tooltip-rede-qualidade");
    if (!statusEl || !tooltip) return;

    const chaves = ["retransmissoes", "descartados"];
    const estados = chaves.map(function (chave) {
        return obterStatusRede(dadosAtuaisRede[chave]);
    });
    const possuiLeitura = chaves.some(function (chave) {
        return dadosAtuaisRede[chave] && dadosAtuaisRede[chave].valor !== null;
    });

    let geral = { classe: "etiqueta-normal", texto: "Normal" };
    if (!possuiLeitura) {
        geral = { classe: "etiqueta-atencao", texto: "Sem leitura" };
    } else if (estados.some((estado) => estado.classe === "etiqueta-critica")) {
        geral = { classe: "etiqueta-critica", texto: "Crítico" };
    } else if (estados.some((estado) => estado.classe === "etiqueta-atencao")) {
        geral = { classe: "etiqueta-atencao", texto: "Atenção" };
    }

    statusEl.className = `etiqueta-estado ${geral.classe}`;
    statusEl.innerHTML = `<i class="fa-solid fa-circle-info icone-info-etiqueta"></i> ${geral.texto}`;

    tooltip.innerHTML = `
        <span class="titulo-tooltip">Faixas da qualidade da conexão</span>
        ${chaves.map(function (chave) {
            const item = dadosAtuaisRede[chave];
            const rotulo = escaparHtmlRede(METRICAS_REDE[chave].rotulo);
            if (!item || item.limite === null || item.limite === undefined) {
                return `<div class="item-parametro"><span>${rotulo}: sem leitura ou limite</span></div>`;
            }
            const inicio = formatarNumeroRede(obterLimiteAtencaoRede(item), 2);
            const limite = formatarNumeroRede(item.limite, 2);
            const unidade = item.unidade_medida === "%" ? "%" : ` ${escaparHtmlRede(item.unidade_medida || "")}`;
            return `<div class="item-parametro"><span>${rotulo}: normal &lt; ${inicio}${unidade}; atenção até ${limite}${unidade}; crítico ≥ ${limite}${unidade}</span></div>`;
        }).join("")}`;
}

async function atualizarTempoRealRede() {
    try {
        const resposta = await fetch(
            `/medidas/rede/tempo-real/${encodeURIComponent(idServidorRede)}`,
            { cache: "no-store" }
        );

        if (!resposta.ok) {
            throw new Error(`HTTP ${resposta.status}`);
        }

        const dados = await resposta.json();
        atualizarIndicadoresRede(dados);
    } catch (erro) {
        console.error("Erro ao atualizar as métricas de Rede:", erro);
    }
}

function obterMapaSerieRede(serie) {
    const mapa = new Map();

    if (!serie || !Array.isArray(serie.dados)) {
        return mapa;
    }

    serie.dados.forEach(function (ponto) {
        mapa.set(ponto.momento, Number(ponto.valor));
    });

    return mapa;
}

function formatarRotuloMomentoRede(momento, incluirData) {
    const valor = String(momento || "");
    const completo = valor.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})(?::\d{2})?$/);

    if (!completo) return valor;
    return incluirData
        ? `${completo[3]}/${completo[2]} ${completo[4]}`
        : completo[4];
}

function formatarMomentoCompletoRede(momento) {
    return formatarRotuloMomentoRede(momento, true);
}

function atualizarGraficoRede(dados) {
    const canvas = document.getElementById("graficoRede");

    if (!canvas || typeof Chart === "undefined") {
        return;
    }

    historicoRede = dados || {};

    const serieDownload = obterMapaSerieRede(historicoRede.download);
    const serieUpload = obterMapaSerieRede(historicoRede.upload);

    const momentos = Array.from(
        new Set([...serieDownload.keys(), ...serieUpload.keys()])
    ).sort();
    const datas = new Set(momentos.map(function (momento) {
        const correspondencia = String(momento).match(/^\d{4}-\d{2}-\d{2}/);
        return correspondencia ? correspondencia[0] : null;
    }).filter(Boolean));
    const rotulosGrafico = momentos.map(function (momento) {
        return formatarRotuloMomentoRede(momento, datas.size > 1);
    });

    const valoresDownload = momentos.map(function (momento) {
        return serieDownload.has(momento) ? serieDownload.get(momento) : null;
    });

    const valoresUpload = momentos.map(function (momento) {
        return serieUpload.has(momento) ? serieUpload.get(momento) : null;
    });

    atualizarAnaliseGraficoRede(momentos, valoresDownload, valoresUpload);

    const configuracaoDados = {
        labels: rotulosGrafico,
        datasets: [
            {
                label: "Download",
                data: valoresDownload,
                borderColor: "#3B82F6",
                backgroundColor: "transparent",
                tension: 0.3,
                borderWidth: 2,
                pointRadius: 0,
                spanGaps: true
            },
            {
                label: "Upload",
                data: valoresUpload,
                borderColor: "#10B981",
                backgroundColor: "transparent",
                tension: 0.3,
                borderWidth: 2,
                pointRadius: 0,
                spanGaps: true
            }
        ]
    };

    if (!graficoRede) {
        graficoRede = new Chart(canvas.getContext("2d"), {
            type: "line",
            data: configuracaoDados,
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                interaction: {
                    intersect: false,
                    mode: "index"
                },
                plugins: {
                    legend: {
                        display: false
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        title: {
                            display: true,
                            text: "MB/s"
                        },
                        ticks: {
                            color: "#64748B"
                        },
                        grid: {
                            color: "#E2E8F0"
                        }
                    },
                    x: {
                        ticks: {
                            color: "#64748B",
                            maxTicksLimit: 8
                        },
                        grid: {
                            display: false
                        }
                    }
                }
            }
        });

        return;
    }

    graficoRede.data = configuracaoDados;
    graficoRede.update("none");
}

function calcularResumoSerieRede(momentos, valores, unidade) {
    const pontos = momentos.map(function (momento, indice) {
        return { momento: momento, valor: valores[indice] };
    }).filter(function (ponto) {
        return Number.isFinite(ponto.valor);
    });

    if (pontos.length === 0) return null;

    const pico = pontos.reduce(function (maior, atual) {
        return atual.valor > maior.valor ? atual : maior;
    });
    const media = pontos.reduce((soma, ponto) => soma + ponto.valor, 0) / pontos.length;
    return { pico: pico, media: media, quantidade: pontos.length, unidade: unidade || "MB/s" };
}

function atualizarAnaliseGraficoRede(momentos, valoresDownload, valoresUpload) {
    const series = [
        {
            chave: "download",
            resumo: calcularResumoSerieRede(momentos, valoresDownload, historicoRede.download?.unidade_medida),
            limite: dadosAtuaisRede.download?.limite
        },
        {
            chave: "upload",
            resumo: calcularResumoSerieRede(momentos, valoresUpload, historicoRede.upload?.unidade_medida),
            limite: dadosAtuaisRede.upload?.limite
        }
    ];

    series.forEach(function (serie) {
        const resumo = serie.resumo;
        const label = serie.chave;
        const picoEl = document.getElementById(`pico-${label}-rede`);
        const horarioEl = document.getElementById(`horario-pico-${label}-rede`);
        const mediaEl = document.getElementById(`media-${label}-rede`);
        const limiteEl = document.getElementById(`uso-limite-${label}-rede`);

        if (!picoEl || !horarioEl || !mediaEl || !limiteEl) return;
        if (!resumo) {
            picoEl.textContent = "Sem dados";
            horarioEl.textContent = "Horário: --";
            mediaEl.textContent = "--";
            limiteEl.textContent = "Limite: --";
            return;
        }

        picoEl.textContent = formatarLeituraRede({ valor: resumo.pico.valor, unidade_medida: resumo.unidade });
        horarioEl.textContent = `Horário: ${formatarMomentoCompletoRede(resumo.pico.momento)}`;
        mediaEl.textContent = formatarLeituraRede({ valor: resumo.media, unidade_medida: resumo.unidade });

        const limite = Number(serie.limite);
        limiteEl.textContent = Number.isFinite(limite) && limite > 0
            ? `${formatarNumeroRede((resumo.pico.valor / limite) * 100, 1)}% do limite configurado`
            : "Limite não configurado";
    });

    const periodoEl = document.getElementById("periodo-analise-rede");
    if (periodoEl) {
        const quantidade = Math.max(
            series[0].resumo?.quantidade || 0,
            series[1].resumo?.quantidade || 0
        );
        periodoEl.textContent = quantidade
            ? `Análise das últimas ${quantidade} leituras disponíveis por série.`
            : "Aguardando leituras para calcular pico e média.";
    }
}

async function carregarHistoricoRede() {
    try {
        const resposta = await fetch(
            `/medidas/rede/ultimas/${encodeURIComponent(idServidorRede)}?limite=30`,
            { cache: "no-store" }
        );

        if (!resposta.ok) {
            throw new Error(`HTTP ${resposta.status}`);
        }

        const dados = await resposta.json();
        atualizarGraficoRede(dados);
    } catch (erro) {
        console.error("Erro ao carregar histórico de Rede:", erro);
    }
}

function chaveAlertaRede(nomeComponente) {
    const nome = String(nomeComponente || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

    const parte = nome.includes("|")
        ? nome.split("|").pop().trim()
        : nome.trim();

    const mapa = {
        "trafego": "trafego",
        "download": "download",
        "upload": "upload",
        "retransmissoes tcp": "retransmissoes",
        "pacotes descartados": "descartados"
    };

    return mapa[parte] || null;
}

function formatarTempoAlertaRede(segundos, momento) {
    const tempo = Number(segundos);

    if (!Number.isFinite(tempo)) {
        return momento || "";
    }

    if (tempo < 60) {
        return "Agora";
    }

    if (tempo < 3600) {
        return `Há ${Math.floor(tempo / 60)} min`;
    }

    if (tempo < 86400) {
        return `Há ${Math.floor(tempo / 3600)} h`;
    }

    return momento || "";
}

function renderizarAlertasRede(alertas) {
    const painel = document.getElementById("lista-alertas-rede");
    const modal = document.getElementById("conteudo-modal-alertas-rede");

    if (!painel || !modal) {
        return;
    }

    if (!alertas.length) {
        const vazio = '<p class="mensagem-alerta">Nenhum alerta de Rede registrado.</p>';
        painel.innerHTML = vazio;
        modal.innerHTML = vazio;
        return;
    }

    let htmlPainel = "";
    let htmlModal = "";

    alertas.forEach(function (alerta, indice) {
        const critico = String(alerta.grau_alerta || "")
            .toLowerCase()
            .startsWith("cr");

        const classePonto = critico ? "alerta-critico" : "alerta-atencao";
        const classeEtiqueta = critico ? "etiqueta-critica" : "etiqueta-atencao";
        const textoEstado = critico ? "Crítico" : "Atenção";
        const sufixo = alerta.unidade_medida === "%"
            ? "%"
            : ` ${alerta.unidade_medida || ""}`;

        const mensagem = escaparHtmlRede(
            `${alerta.componente} em ${formatarNumeroRede(alerta.valor, 2)}${sufixo}`
        );

        const limite = alerta.limite === null || alerta.limite === undefined
            ? ""
            : ` (limite ${formatarNumeroRede(alerta.limite, 2)}${sufixo})`;

        const mensagemCompleta = escaparHtmlRede(`${mensagem}${limite}`);
        const tempo = escaparHtmlRede(
            formatarTempoAlertaRede(alerta.segundos_atras, alerta.momento)
        );

        if (indice < 3) {
            htmlPainel += `
                <div class="item-alerta-historico" onclick="abrirAlertasRede()">
                    <div class="conteudo-alerta-item">
                        <span class="ponto-estado-alerta ${classePonto}"></span>
                        <div>
                            <p class="mensagem-alerta">${mensagem}</p>
                            <span class="tempo-alerta">${tempo}</span>
                        </div>
                    </div>
                    <i class="fa-solid fa-chevron-right icone-seta-alerta"></i>
                </div>`;
        }

        htmlModal += `
            <div class="item-alerta-historico">
                <div class="conteudo-alerta-item">
                    <span class="ponto-estado-alerta ${classePonto}"></span>
                    <div>
                        <p class="mensagem-alerta">${mensagemCompleta}</p>
                        <span class="tempo-alerta">${tempo}</span>
                    </div>
                </div>
                <span class="badge-modal ${classeEtiqueta}">${textoEstado}</span>
            </div>`;
    });

    painel.innerHTML = htmlPainel;
    modal.innerHTML = htmlModal;
}

async function carregarAlertasRede() {
    try {
        const resposta = await fetch(
            `/alertas/${encodeURIComponent(idServidorRede)}?limite=100`,
            { cache: "no-store" }
        );

        if (!resposta.ok) {
            throw new Error(`HTTP ${resposta.status}`);
        }

        const alertas = await resposta.json();

        alertasRede = alertas.filter(function (alerta) {
            return chaveAlertaRede(alerta.componente) !== null;
        });

        renderizarAlertasRede(alertasRede);
    } catch (erro) {
        console.error("Erro ao carregar alertas de Rede:", erro);

        const painel = document.getElementById("lista-alertas-rede");
        if (painel) {
            painel.innerHTML =
                '<p class="mensagem-alerta">Não foi possível carregar os alertas.</p>';
        }
    }
}

function preencherResumoRede() {
    const corpoTabela = document.getElementById("tabela-resumo-rede");

    if (!corpoTabela) {
        return;
    }

    const ordem = [
        "trafego",
        "download",
        "upload",
        "retransmissoes",
        "descartados"
    ];

    corpoTabela.innerHTML = ordem.map(function (chave) {
        const config = METRICAS_REDE[chave];
        const item = dadosAtuaisRede[chave];

        if (!item) {
            return `
                <tr>
                    <td>${escaparHtmlRede(config.rotulo)}</td>
                    <td>Sem leitura</td>
                    <td>--</td>
                    <td>--</td>
                    <td>--</td>
                </tr>`;
        }

        return `
            <tr>
                <td>${escaparHtmlRede(config.rotulo)}</td>
                <td>${escaparHtmlRede(formatarLeituraRede(item))}</td>
                <td>${escaparHtmlRede(item.unidade_medida || "--")}</td>
                <td>${escaparHtmlRede(formatarLimiteRede(item).replace("Limite: ", ""))}</td>
                <td>${escaparHtmlRede(item.momento || "--")}</td>
            </tr>`;
    }).join("");

    const horarioEl = document.getElementById("horario-resumo-rede");
    if (horarioEl) {
        const momentos = Object.values(dadosAtuaisRede)
            .map((item) => item?.momento)
            .filter(Boolean)
            .sort();
        horarioEl.textContent = momentos.length
            ? `Horário disponível para ${momentos.length} métricas; consulte a coluna “Coletado às” para cada leitura.`
            : "Horário da coleta indisponível.";
    }
}

function abrirResumoRede() {
    preencherResumoRede();
    document.getElementById("modal-resumo-rede")?.classList.add("ativo");
}

function abrirAlertasRede() {
    document.getElementById("modal-alertas-rede")?.classList.add("ativo");
}

function fecharModalRede(idModal) {
    document.getElementById(idModal)?.classList.remove("ativo");
}

function configurarNavegacaoRede() {
    const parametros = new URLSearchParams(window.location.search);

    perfilRede = parametros.get("perfil") === "user" ? "user" : "admin";

    const paginaServidores = perfilRede === "user"
        ? "cardsUser.html"
        : "cardsAdmin.html";

    const paginaServidor = perfilRede === "user"
        ? "dashboardUser.html"
        : "dashboardAdmin.html";

    document.getElementById("link-servidores-rede")?.setAttribute("href", paginaServidores);
    document.getElementById("link-visao-geral-rede")?.setAttribute("href", paginaServidores);
    document.getElementById("link-contato-rede")?.setAttribute(
        "href",
        perfilRede === "user" ? "info_contato.html" : "info_contato_admin.html"
    );

    document.querySelectorAll("[data-admin-only]").forEach(function (item) {
        item.hidden = perfilRede !== "admin";
    });

    const idAtual = parametros.get("idServidor") || sessionStorage.ID_MAQUINA;

    if (!idAtual || !/^\d+$/.test(idAtual)) {
        window.location.href = paginaServidores;
        return false;
    }

    idServidorRede = idAtual;
    sessionStorage.ID_MAQUINA = idAtual;

    document.getElementById("titulo-maquina-rede").textContent =
        `Monitoramento de Rede · Máquina ${idAtual}`;

    document.getElementById("link-voltar-servidor-rede")?.setAttribute(
        "href",
        `${paginaServidor}?idServidor=${encodeURIComponent(idAtual)}`
    );
    const breadcrumbServidor = document.getElementById("breadcrumb-servidor-rede");
    if (breadcrumbServidor) {
        breadcrumbServidor.textContent = `Monitoramento do Servidor (Máquina ${idAtual})`;
    }

    return true;
}

async function inicializarDashboardRede() {
    if (!configurarNavegacaoRede()) {
        return;
    }

    await Promise.all([
        atualizarTempoRealRede(),
        carregarHistoricoRede(),
        carregarAlertasRede()
    ]);

    setInterval(atualizarTempoRealRede, INTERVALO_REDE_MS);
    setInterval(carregarHistoricoRede, INTERVALO_HISTORICO_REDE_MS);
    setInterval(carregarAlertasRede, INTERVALO_HISTORICO_REDE_MS);
}

document.addEventListener("click", function (evento) {
    document.querySelectorAll(".modal-overlay.ativo").forEach(function (modal) {
        if (evento.target === modal) {
            modal.classList.remove("ativo");
        }
    });
});

document.addEventListener("DOMContentLoaded", inicializarDashboardRede);
