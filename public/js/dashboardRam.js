let graficoComposicao = null;
let graficoSwapProcesso = null;
let idServidorAtual = null;

/**
 * Dados mockados estruturados para facilitar a substituição por chamadas `fetch` na fase de back-end.
 */
const DADOS_MOCK_RAM = {
    totalRamGb: 16,
    totalSwapGb: 4,
    limites: {
        ramUsadaPercent: { atencao: 65, critico: 80, invertido: false },
        ramDisponivelGb: { atencao: 4, critico: 2, invertido: true },
        swapPercent: { atencao: 25, critico: 50, invertido: false },
        maiorProcessoMb: { atencao: 2048, critico: 4096, invertido: false }
    },
    kpis: {
        ramUsadaGb: 11.4,
        ramDisponivelGb: 3.1,
        cacheGb: 1.5,
        swapPercent: 18.5,
        maiorProcessoNome: "java.exe",
        maiorProcessoMb: 2840
    },
    historico: {
        momentos: ["11:10", "11:12", "11:14", "11:16", "11:18", "11:20", "11:22", "11:24", "11:26", "11:28", "11:30"],
        ramUsadaGb: [8.4, 8.9, 9.3, 9.8, 10.2, 10.6, 10.9, 11.1, 11.5, 11.3, 11.4],
        ramDisponivelGb: [6.0, 5.5, 5.1, 4.6, 4.3, 3.9, 3.6, 3.4, 3.0, 3.2, 3.1],
        ramCacheGb: [1.6, 1.6, 1.6, 1.6, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5],
        swapPercent: [8.0, 9.2, 10.5, 12.0, 14.2, 15.8, 16.5, 17.1, 19.0, 18.2, 18.5],
        maiorProcessoMb: [1650, 1780, 1920, 2100, 2240, 2410, 2550, 2680, 2910, 2800, 2840]
    },
    alertas: [
        {
            grau_alerta: "Atenção",
            mensagem: "RAM Disponível Real caiu para 3.1 GB (mínimo recomendado: 4 GB)",
            momento: "11:30",
            segundos_atras: 45
        },
        {
            grau_alerta: "Atenção",
            mensagem: "Processo java.exe em 2840 MB (limite atenção: 2048 MB)",
            momento: "11:26",
            segundos_atras: 240
        },
        {
            grau_alerta: "Atenção",
            mensagem: "RAM Usada atingiu 71.9% (11.5 GB de 16 GB)",
            momento: "11:26",
            segundos_atras: 240
        },
        {
            grau_alerta: "Crítico",
            mensagem: "Pico de Uso de Swap em 54.0% durante rotina em lote",
            momento: "10:45",
            segundos_atras: 2700
        },
        {
            grau_alerta: "Crítico",
            mensagem: "RAM Disponível Real crítica em 1.8 GB",
            momento: "09:12",
            segundos_atras: 8280
        }
    ]
};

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

function obterIdServidor() {
    const params = new URLSearchParams(window.location.search);
    const idUrl = params.get("idServidor");
    const idSessao = sessionStorage.ID_MAQUINA;
    const idFinal = idUrl || idSessao || "1";

    sessionStorage.ID_MAQUINA = idFinal;
    return idFinal;
}

/**
 * Ponto único de obtenção de dados da tela.
 * Na integração com back-end, substituir o retorno mockado por `fetch`.
 */
async function obterDadosRam(idServidor) {
    return {
        idServidor: idServidor,
        totalRamGb: DADOS_MOCK_RAM.totalRamGb,
        totalSwapGb: DADOS_MOCK_RAM.totalSwapGb,
        limites: DADOS_MOCK_RAM.limites,
        kpis: DADOS_MOCK_RAM.kpis,
        historico: DADOS_MOCK_RAM.historico,
        alertas: DADOS_MOCK_RAM.alertas
    };
}

function calcularStatusKpi(valor, regra) {
    if (!regra) {
        return { classe: "etiqueta-normal", texto: "Normal" };
    }

    if (regra.invertido) {
        if (valor <= regra.critico) return { classe: "etiqueta-critica", texto: "Crítico" };
        if (valor <= regra.atencao) return { classe: "etiqueta-atencao", texto: "Atenção" };
        return { classe: "etiqueta-normal", texto: "Normal" };
    }

    if (valor >= regra.critico) return { classe: "etiqueta-critica", texto: "Crítico" };
    if (valor >= regra.atencao) return { classe: "etiqueta-atencao", texto: "Atenção" };
    return { classe: "etiqueta-normal", texto: "Normal" };
}

function atualizarTooltipKpi(idTooltip, titulo, regra, unidade) {
    const painel = document.getElementById(idTooltip);
    if (!painel || !regra) return;

    const sufixo = unidade === "%" ? "%" : " " + unidade;
    const textos = regra.invertido
        ? {
            normal: `Normal: &gt; ${fmt(regra.atencao)}${sufixo}`,
            atencao: `Atenção: ${fmt(regra.critico)}${sufixo} - ${fmt(regra.atencao)}${sufixo}`,
            critico: `Crítico: &le; ${fmt(regra.critico)}${sufixo}`
        }
        : {
            normal: `Normal: &lt; ${fmt(regra.atencao)}${sufixo}`,
            atencao: `Atenção: ${fmt(regra.atencao)}${sufixo} - ${fmt(regra.critico)}${sufixo}`,
            critico: `Crítico: &ge; ${fmt(regra.critico)}${sufixo}`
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
        const percentualBarra = Math.max(0, Math.min(config.percentualBarra, 100));
        elBarra.style.width = `${percentualBarra.toFixed(1)}%`;
    }
    if (elStatus) {
        const estado = calcularStatusKpi(config.valorAvaliacao, config.regra);
        elStatus.className = `etiqueta-estado ${estado.classe}`;
        elStatus.innerHTML = `<i class="fa-solid fa-circle-info icone-info-etiqueta"></i> ${estado.texto}`;
    }

    atualizarTooltipKpi(config.idTooltip, config.tituloTooltip, config.regra, config.unidadeTooltip);
}

function preencherKpis(dados) {
    const { kpis, limites, totalRamGb, totalSwapGb } = dados;

    const ramUsadaPercent = (kpis.ramUsadaGb / totalRamGb) * 100;
    const ramDisponivelPercent = (kpis.ramDisponivelGb / totalRamGb) * 100;
    const swapUsadaGb = (kpis.swapPercent / 100) * totalSwapGb;
    const escalaOfensorMb = Math.max(limites.maiorProcessoMb.critico * 1.25, kpis.maiorProcessoMb);

    aplicarKpi({
        idValor: "valor-kpi-ram-usada",
        idSubvalor: "subvalor-kpi-ram-usada",
        idBarra: "barra-kpi-ram-usada",
        idStatus: "status-kpi-ram-usada",
        idTooltip: "tooltip-kpi-ram-usada",
        tituloTooltip: "Parâmetros RAM Usada",
        unidadeTooltip: "%",
        textoValor: `${fmt(kpis.ramUsadaGb, 1)} GB`,
        textoSubvalor: `(${fmt(ramUsadaPercent, 1)}%)`,
        percentualBarra: ramUsadaPercent,
        valorAvaliacao: ramUsadaPercent,
        regra: limites.ramUsadaPercent
    });

    aplicarKpi({
        idValor: "valor-kpi-ram-disponivel",
        idSubvalor: "subvalor-kpi-ram-disponivel",
        idBarra: "barra-kpi-ram-disponivel",
        idStatus: "status-kpi-ram-disponivel",
        idTooltip: "tooltip-kpi-ram-disponivel",
        tituloTooltip: "Parâmetros RAM Disponível",
        unidadeTooltip: "GB",
        textoValor: `${fmt(kpis.ramDisponivelGb, 1)} GB`,
        textoSubvalor: `de ${fmt(totalRamGb, 0)} GB`,
        percentualBarra: ramDisponivelPercent,
        valorAvaliacao: kpis.ramDisponivelGb,
        regra: limites.ramDisponivelGb
    });

    aplicarKpi({
        idValor: "valor-kpi-swap",
        idSubvalor: "subvalor-kpi-swap",
        idBarra: "barra-kpi-swap",
        idStatus: "status-kpi-swap",
        idTooltip: "tooltip-kpi-swap",
        tituloTooltip: "Parâmetros Swap",
        unidadeTooltip: "%",
        textoValor: `${fmt(kpis.swapPercent, 1)}%`,
        textoSubvalor: `(${fmt(swapUsadaGb, 2)} GB)`,
        percentualBarra: kpis.swapPercent,
        valorAvaliacao: kpis.swapPercent,
        regra: limites.swapPercent
    });

    aplicarKpi({
        idValor: "valor-kpi-ofensor",
        idSubvalor: "subvalor-kpi-ofensor",
        idBarra: "barra-kpi-ofensor",
        idStatus: "status-kpi-ofensor",
        idTooltip: "tooltip-kpi-ofensor",
        tituloTooltip: "Parâmetros Processo",
        unidadeTooltip: "MB",
        textoValor: `${fmt(kpis.maiorProcessoMb, 0)} MB`,
        textoSubvalor: kpis.maiorProcessoNome,
        percentualBarra: (kpis.maiorProcessoMb / escalaOfensorMb) * 100,
        valorAvaliacao: kpis.maiorProcessoMb,
        regra: limites.maiorProcessoMb
    });
}

function renderizarGraficoComposicao(historico, totalRamGb) {
    const canvas = document.getElementById("graficoComposicaoRam");
    if (!canvas) return;
    if (graficoComposicao) graficoComposicao.destroy();

    const criarSerie = function (rotulo, cor, dados) {
        return {
            label: rotulo,
            data: dados,
            borderColor: cor,
            backgroundColor: "transparent",
            tension: 0.32,
            borderWidth: 2.2,
            pointRadius: 2,
            pointHoverRadius: 4
        };
    };

    graficoComposicao = new Chart(canvas.getContext("2d"), {
        type: "line",
        data: {
            labels: historico.momentos,
            datasets: [
                criarSerie("Usada (GB)", "#2563EB", historico.ramUsadaGb),
                criarSerie("Disponível (GB)", "#10B981", historico.ramDisponivelGb),
                criarSerie("Cache (GB)", "#F59E0B", historico.ramCacheGb)
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: { legend: { display: false } },
            scales: {
                y: {
                    min: 0,
                    max: totalRamGb,
                    ticks: {
                        stepSize: 4,
                        color: "#94A3B8",
                        callback: function (v) { return v + " GB"; }
                    },
                    grid: { color: "#F1F5F9" }
                },
                x: {
                    ticks: { color: "#94A3B8", maxTicksLimit: 8 },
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
    const idsLegenda = ["legenda-ram-usada", "legenda-ram-disponivel", "legenda-ram-cache"];

    visiveis.forEach(function (visivel, indice) {
        graficoComposicao.setDatasetVisibility(indice, visivel);
        const elLegenda = document.getElementById(idsLegenda[indice]);
        if (elLegenda) elLegenda.style.display = visivel ? "inline-block" : "none";
    });
    graficoComposicao.update();
}

function renderizarGraficoSwapProcesso(historico) {
    const canvas = document.getElementById("graficoSwapProcesso");
    if (!canvas) return;
    if (graficoSwapProcesso) graficoSwapProcesso.destroy();

    graficoSwapProcesso = new Chart(canvas.getContext("2d"), {
        type: "line",
        data: {
            labels: historico.momentos,
            datasets: [
                {
                    label: "Swap (%)",
                    data: historico.swapPercent,
                    borderColor: "#EF4444",
                    backgroundColor: "rgba(239, 68, 68, 0.08)",
                    fill: true,
                    tension: 0.32,
                    borderWidth: 2,
                    pointRadius: 2,
                    yAxisID: "ySwap"
                },
                {
                    label: "Maior Processo (MB)",
                    data: historico.maiorProcessoMb,
                    borderColor: "#8B5CF6",
                    backgroundColor: "transparent",
                    tension: 0.32,
                    borderWidth: 2,
                    pointRadius: 2,
                    yAxisID: "yProcesso"
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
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
                        color: "#8B5CF6",
                        callback: function (v) { return v + " MB"; }
                    },
                    grid: { drawOnChartArea: false }
                },
                x: {
                    ticks: { color: "#94A3B8", maxTicksLimit: 6 },
                    grid: { display: false }
                }
            }
        }
    });
}

function textoTempoAlerta(segundos, momento) {
    if (segundos < 60) return "Agora mesmo";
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
        const mensagem = esc(alerta.mensagem);
        const tempo = esc(textoTempoAlerta(alerta.segundos_atras, alerta.momento));

        if (indice < 4) {
            htmlPainel += `
                <div class="item-alerta-historico" onclick="abrirModalHistoricoRam()">
                    <div class="conteudo-alerta-item">
                        <span class="ponto-estado-alerta ${conf.classePonto}"></span>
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
                    <span class="ponto-estado-alerta ${conf.classePonto}"></span>
                    <div>
                        <p class="mensagem-alerta">${mensagem}</p>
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

async function inicializarDashboardRam() {
    idServidorAtual = obterIdServidor();

    const titulo = document.getElementById("titulo-maquina-ram");
    if (titulo) {
        titulo.innerText = `Memória RAM - Máquina ${idServidorAtual}`;
    }

    const dados = await obterDadosRam(idServidorAtual);
    preencherKpis(dados);
    renderizarGraficoComposicao(dados.historico, dados.totalRamGb);
    renderizarGraficoSwapProcesso(dados.historico);
    renderizarAlertasRam(dados.alertas);
}

document.addEventListener("DOMContentLoaded", inicializarDashboardRam);
