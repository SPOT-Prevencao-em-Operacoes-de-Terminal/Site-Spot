const NOME = { cpu: 'CPU', ram: 'Memória RAM', disco: 'Disco', rede: 'Rede' };
const RECURSOS = ['cpu', 'ram', 'disco', 'rede'];
const periodo = 7;
let servidores = [];
let servidoresCadastrados = [];
let selecionado = null;
let recursoSelecionado = null;
let classificacaoFiltro = 'TODAS';
let ordenacao = 'criticidade';
let graficoTendencia = null;
let graficoComparacao = null;
let requisicaoGrafico = 0;

const n = valor => valor === null || valor === undefined || valor === '' || Number.isNaN(Number(valor)) ? null : Number(valor);
const fmt = valor => valor === null || valor === undefined ? '—' : Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const esc = texto => String(texto ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const fmtValor = (valor, unidade) => `${fmt(valor)}${unidade ? ` ${unidade}` : ''}`;

function idEmpresa() { return sessionStorage.ID_EMPRESA; }
function chaveDe(linha) {
    const id = Number(linha.id_componente);
    const nome = (linha.componente || '').toLowerCase();
    if (id === 1) return 'cpu';
    if (id === 2) return 'disco';
    if (id === 3) return 'ram';
    return nome.startsWith('rede') ? 'rede' : null;
}
function tipoOrigem(valor) {
    const tipo = String(valor || '').toUpperCase();
    return ['REAL', 'SIMULADO'].includes(tipo) ? tipo : 'SEM_ORIGEM';
}
function comoData(valor) {
    if (!valor) return null;
    const data = valor instanceof Date ? valor : new Date(String(valor).replace(' ', 'T'));
    return Number.isNaN(data.getTime()) ? null : data;
}
function textoOrigem(valor) {
    return ({ REAL: 'Real', SIMULADO: 'Simulado', SEM_ORIGEM: 'Origem não informada' })[tipoOrigem(valor)];
}
function inicializarEficiencia() {
    const nome = sessionStorage.NOME_USUARIO;
    if (nome) document.getElementById('b_usuario').textContent = nome;
    document.addEventListener('keydown', evento => {
        if (evento.key === 'Escape') {
            if (!document.getElementById('modal-recomendacoes').hidden) fecharRecomendacoes();
            if (!document.getElementById('modal-comparacao').hidden) fecharComparacao();
        }
    });
    carregar();
}
function mudarClassificacao(valor) { classificacaoFiltro = valor; atualizarResumoKpis(); desenharResumo(); }
function mudarOrdenacao(valor) { ordenacao = valor; desenharResumo(); }
async function carregar() {
    const aviso = document.getElementById('aviso-eficiencia');
    aviso.classList.remove('visivel');
    if (!idEmpresa()) {
        aviso.textContent = 'Sessão sem empresa. Faça login novamente.';
        aviso.classList.add('visivel');
        return;
    }
    try {
        const resposta = await fetch(`/eficiencia/resumo/${encodeURIComponent(idEmpresa())}/${periodo}`);
        if (resposta.status === 204) servidores = [];
        else if (resposta.ok) servidores = agrupar(await resposta.json());
        else throw new Error(`HTTP ${resposta.status}`);
        try {
            const respostaServidores = await fetch(`/servidores/listar/${encodeURIComponent(idEmpresa())}`);
            if (respostaServidores.ok) {
                const cadastrados = await respostaServidores.json();
                servidoresCadastrados = Array.isArray(cadastrados)
                    ? cadastrados.map(item => ({ id: Number(item.id), nome: item.hostname || `Servidor ${item.id}` }))
                        .filter(item => Number.isFinite(item.id) && item.id > 0)
                    : [];
            }
        } catch (erroServidores) {
            console.warn('Não foi possível carregar a lista completa de servidores:', erroServidores);
            servidoresCadastrados = [];
        }
        atualizarResumoKpis();
        desenharResumo();
    } catch (erro) {
        console.error('Erro ao carregar eficiência:', erro);
        aviso.textContent = 'Não foi possível carregar os dados de eficiência.';
        aviso.classList.add('visivel');
    }
}

function agrupar(linhas) {
    const mapa = new Map();
    linhas.forEach(linha => {
        const chave = chaveDe(linha);
        if (!chave) return;
        const id = Number(linha.id_servidor);
        if (!mapa.has(id)) mapa.set(id, { id, nome: linha.hostname || `Servidor ${id}`, origem: tipoOrigem(linha.tipo_origem), recursos: {} });
        const limite = n(linha.limite_operacional);
        const media = n(linha.media);
        const acima = Number(linha.leituras_acima_limite) || 0;
        const recurso = {
            unidade: linha.unidade_medida || (chave === 'rede' ? 'MiB/s' : '%'), media, pico: n(linha.pico), limite,
            ultimaLeitura: comoData(linha.ultima_leitura),
            total: Number(linha.total_leituras) || 0, acima, pctAcima: n(linha.pct_acima_limite) || 0,
            diasLeitura: Number(linha.dias_com_leitura) || 0, diasAcima: Number(linha.dias_com_excedencia) || 0,
            mediaVsLimite: limite > 0 && media !== null ? media / limite * 100 : null,
            picoVsLimite: limite > 0 && n(linha.pico) !== null ? Number(linha.pico) / limite * 100 : null,
            capacidade: n(linha.capacidade_fisica), unidadeCapacidade: linha.unidade_capacidade || null,
            identificadorCapacidade: linha.identificador_capacidade || null
        };
        mapa.get(id).recursos[chave] = recurso;
    });

    return Array.from(mapa.values()).map(servidor => {
        const recursos = Object.entries(servidor.recursos);
        recursos.forEach(([chave, recurso]) => {
            recurso.pressaoRecorrente = recurso.pctAcima >= 20 && recurso.diasAcima >= 2;
            recurso.excedenciaSemRecorrencia = recurso.acima > 0 && !recurso.pressaoRecorrente;
            recurso.baixaUtilizacao = ['cpu', 'ram'].includes(chave) && recurso.unidade === '%'
                && recurso.media !== null && recurso.media < 30 && recurso.pctAcima < 5 && recurso.diasLeitura >= 2;
        });
        servidor.pressao = recursos.some(([, recurso]) => recurso.pressaoRecorrente);
        servidor.excedencia = recursos.some(([, recurso]) => recurso.excedenciaSemRecorrencia);
        servidor.subutilizacao = recursos.some(([, recurso]) => recurso.baixaUtilizacao);
        servidor.baixa = !servidor.pressao && !servidor.excedencia && servidor.subutilizacao;
        servidor.estado = servidor.pressao ? 'pressao' : servidor.excedencia ? 'verificar' : servidor.baixa ? 'baixa' : 'adequado';
        servidor.prioridade = Math.max(0, ...recursos.map(([, recurso]) => recurso.pressaoRecorrente ? recurso.pctAcima : 0));
        servidor.maiorRelativo = Math.max(0, ...recursos.map(([, recurso]) => recurso.mediaVsLimite || 0));
        servidor.totalLeituras = recursos.reduce((total, [, recurso]) => total + recurso.total, 0);
        servidor.ultimaLeitura = recursos.map(([, recurso]) => recurso.ultimaLeitura).filter(Boolean)
            .sort((a, b) => b.getTime() - a.getTime())[0] || null;
        return servidor;
    });
}

function servidoresPorOrigem() { return servidores; }
function servidoresFiltrados() {
    const porOrigem = servidoresPorOrigem();
    const filtrados = classificacaoFiltro === 'TODAS' ? porOrigem : porOrigem.filter(servidor => servidor.estado === classificacaoFiltro);
    return [...filtrados].sort((a, b) => {
        if (ordenacao === 'consumo') return b.maiorRelativo - a.maiorRelativo || a.nome.localeCompare(b.nome);
        return (b.pressao - a.pressao) || (b.prioridade - a.prioridade) || (b.excedencia - a.excedencia)
            || (b.baixa - a.baixa) || b.maiorRelativo - a.maiorRelativo || a.nome.localeCompare(b.nome);
    });
}
function classeEstado(estado) { return estado === 'verificar' ? 'excedencia' : estado; }
function rotuloEstado(estado) { return ({ pressao: 'Sobrecarga', verificar: 'Atenção', baixa: 'Ocioso', adequado: 'Normal' })[estado]; }
function estadoRecurso(recurso) {
    if (!recurso) return 'sem_dados';
    if (recurso.pressaoRecorrente) return 'pressao';
    if (recurso.acima > 0) return 'verificar';
    if (recurso.baixaUtilizacao) return 'baixa';
    return 'adequado';
}
function rotuloEstadoRecurso(estado) {
    return ({ pressao: 'Sobrecarga', verificar: 'Atenção', baixa: 'Ocioso', adequado: 'Normal', sem_dados: 'Sem dados' })[estado];
}
function recursosProblematicos(servidor) {
    return RECURSOS.map(chave => ({ chave, recurso: servidor.recursos[chave], estado: estadoRecurso(servidor.recursos[chave]) }))
        .filter(item => ['pressao', 'verificar'].includes(item.estado));
}

function atualizarResumoKpis() {
    const base = servidoresFiltrados();
    document.getElementById('kpi-total').textContent = fmt(servidoresCadastrados.length || servidores.length);
    document.getElementById('kpi-pressao').textContent = fmt(base.filter(s => s.pressao).length);
    document.getElementById('kpi-atencao').textContent = fmt(base.filter(s => s.excedencia).length);
    document.getElementById('kpi-ocioso').textContent = fmt(base.filter(s => s.subutilizacao).length);
}

function desenharResumo() {
    const filtrados = servidoresFiltrados();
    if (!filtrados.some(servidor => servidor.id === selecionado)) {
        selecionado = filtrados[0]?.id ?? null;
        recursoSelecionado = null;
    }
    desenharLista(filtrados);
    const servidor = filtrados.find(item => item.id === selecionado);
    desenharDetalhes(servidor);
    if (!document.getElementById('modal-comparacao').hidden) desenharComparacao();
}

function desenharLista(filtrados) {
    const lista = document.getElementById('lista-servidores');
    if (!filtrados.length) {
        lista.innerHTML = '<p class="ef-vazio">Nenhum servidor corresponde aos filtros selecionados.</p>';
        return;
    }
    lista.innerHTML = filtrados.map(servidor => {
        const componentesComDados = RECURSOS.filter(chave => servidor.recursos[chave]).length;
        const problemas = recursosProblematicos(servidor);
        const origemBadge = servidor.origem !== 'SEM_ORIGEM'
            ? `<span class="ef-origem ${servidor.origem.toLowerCase()}">${textoOrigem(servidor.origem)}</span>` : '';
        const etiquetas = problemas.length ? problemas.map(({ chave, recurso, estado }) =>
            `<span class="ef-etiqueta-problema ${classeEstado(estado)}"><b>${NOME[chave]}</b>${fmtValor(recurso.media, recurso.unidade)} · ${rotuloEstadoRecurso(estado)}</span>`
        ).join('') : '<span class="ef-sem-problema">Nenhum componente acima do limite</span>';
        return `<button class="ef-servidor ${selecionado === servidor.id ? 'selecionado' : ''}" onclick="selecionarServidor(${servidor.id})" aria-pressed="${selecionado === servidor.id}">
            <span class="ef-servidor-cab"><b>${esc(servidor.nome)}</b><span class="ef-estado ${classeEstado(servidor.estado)}">${rotuloEstado(servidor.estado)}</span></span>
            <span class="ef-etiquetas-problema">${etiquetas}</span>
            <span class="ef-servidor-resumo">${origemBadge}<span>${componentesComDados}/4 componentes</span><span>${fmt(servidor.totalLeituras)} leituras</span></span>
        </button>`;
    }).join('');
}

function selecionarServidor(id) {
    selecionado = Number(id);
    recursoSelecionado = null;
    desenharResumo();
}
function selecionarRecurso(chave) {
    recursoSelecionado = chave;
    const servidor = servidores.find(item => item.id === selecionado);
    if (!servidor) return;
    desenharCardsComponentes(servidor);
    desenharGraficoVazio('Carregando histórico real…');
    carregarTendencia(servidor, chave);
}

function desenharDetalhes(servidor) {
    const titulo = document.getElementById('titulo-servidor');
    const origem = document.getElementById('origem-servidor');
    if (!servidor) {
        titulo.textContent = 'Selecione um servidor.';
        origem.hidden = true;
        document.getElementById('ultima-atualizacao').textContent = 'Última leitura —';
        document.getElementById('resumo-servidor').innerHTML = '<div class="ef-vazio">Os componentes aparecerão aqui.</div>';
        document.getElementById('lista-recomendacoes').innerHTML = '<div class="ef-vazio">Selecione um servidor para ver recomendações.</div>';
        document.getElementById('servidor-modal-recomendacoes').textContent = '';
        document.getElementById('abrir-recomendacoes').disabled = true;
        document.getElementById('subtitulo-grafico').textContent = 'Selecione um componente para ver o histórico diário.';
        document.getElementById('componente-grafico').textContent = '—';
        desenharGraficoVazio('Selecione um servidor.');
        return;
    }
    titulo.textContent = servidor.nome;
    origem.hidden = servidor.origem === 'SEM_ORIGEM';
    if (!origem.hidden) {
        origem.className = `ef-origem ${servidor.origem.toLowerCase()}`;
        origem.textContent = textoOrigem(servidor.origem);
    }
    document.getElementById('ultima-atualizacao').textContent = servidor.ultimaLeitura
        ? `Última leitura ${servidor.ultimaLeitura.toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' })}`
        : 'Última leitura indisponível';
    document.getElementById('abrir-recomendacoes').disabled = false;

    const maisPrioritario = estado => RECURSOS.filter(chave => estadoRecurso(servidor.recursos[chave]) === estado)
        .sort((a, b) => (servidor.recursos[b]?.pctAcima || 0) - (servidor.recursos[a]?.pctAcima || 0)
            || (servidor.recursos[b]?.diasAcima || 0) - (servidor.recursos[a]?.diasAcima || 0))[0];
    const candidato = maisPrioritario('pressao') || maisPrioritario('verificar') || RECURSOS.filter(chave => servidor.recursos[chave])
        .sort((a, b) => (servidor.recursos[b]?.total || 0) - (servidor.recursos[a]?.total || 0))[0] || null;
    if (!servidor.recursos[recursoSelecionado]) recursoSelecionado = candidato;
    desenharCardsComponentes(servidor);
    desenharRecomendacoes(servidor);
    if (recursoSelecionado) {
        desenharGraficoVazio('Carregando histórico real…');
        carregarTendencia(servidor, recursoSelecionado);
    } else {
        document.getElementById('subtitulo-grafico').textContent = 'Não há componente com dados neste período.';
        document.getElementById('componente-grafico').textContent = '—';
        desenharGraficoVazio('Sem dados históricos para este servidor.');
    }
}

function desenharCardsComponentes(servidor) {
    const cards = RECURSOS.map(chave => {
        const recurso = servidor.recursos[chave];
        const estado = estadoRecurso(recurso);
        const classe = estado === 'sem_dados' ? 'sem-dados' : classeEstado(estado);
        const selecionadoCss = chave === recursoSelecionado ? ' selecionado' : '';
        const conteudo = recurso
            ? `<div class="ef-componente-media"><strong>${fmtValor(recurso.media, recurso.unidade)}</strong><span>Média</span></div>
               <div class="ef-componente-metricas"><span>Limite <b>${fmtValor(recurso.limite, recurso.unidade)}</b></span><span>Acima <b>${fmt(recurso.acima)}/${fmt(recurso.total)}</b></span></div>
               ${recurso.capacidade !== null ? `<div class="ef-componente-capacidade">Capacidade física: <b>${fmtValor(recurso.capacidade, recurso.unidadeCapacidade)}${recurso.identificadorCapacidade ? ` · ${esc(recurso.identificadorCapacidade)}` : ''}</b></div>` : ''}`
            : '<div class="ef-componente-sem-dados">Sem leituras no período</div>';
        return `<button class="ef-componente-card ${classe}${selecionadoCss}" onclick="selecionarRecurso('${chave}')" aria-pressed="${chave === recursoSelecionado}" ${recurso ? '' : 'disabled'}>
            <span class="ef-componente-topo"><b>${NOME[chave]}</b><span class="ef-estado ${classe}">${rotuloEstadoRecurso(estado)}</span></span>${conteudo}</button>`;
    }).join('');
    document.getElementById('resumo-servidor').innerHTML = `<div class="ef-componente-grade">${cards}</div>`;
}

function textoInvestigacao(chave, estado) {
    const investigacoes = {
        cpu: 'Identifique processos de maior consumo e verifique tarefas dispensáveis. Se a demanda legítima continuar recorrente, avalie otimização ou capacidade adicional.',
        ram: 'Identifique processos que mais usam memória e investigue possíveis vazamentos. Considere ampliar RAM somente se a demanda recorrente justificar.',
        disco: 'Verifique arquivos, logs e temporários que ocupam espaço; avalie arquivamento ou expansão conforme a necessidade observada.',
        rede: 'Investigue o volume e as origens do tráfego e verifique gargalos de comunicação antes de considerar mudanças na infraestrutura.'
    };
    if (estado === 'pressao') return investigacoes[chave];
    if (estado === 'verificar') return 'Houve leitura acima do limite, mas sem recorrência suficiente para classificar como sobrecarga. Confira o histórico e monitore novas ocorrências.';
    if (estado === 'baixa') return 'A média ficou baixa em vários dias. Confira a finalidade e os períodos de pico antes de considerar reduzir recursos; os dados não confirmam desperdício.';
    return '';
}
function desenharRecomendacoes(servidor) {
    const container = document.getElementById('lista-recomendacoes');
    document.getElementById('servidor-modal-recomendacoes').textContent = `${servidor.nome} · últimos ${periodo} dias`;
    const recomendaveis = RECURSOS.map(chave => ({ chave, recurso: servidor.recursos[chave], estado: estadoRecurso(servidor.recursos[chave]) }))
        .filter(item => ['pressao', 'verificar', 'baixa'].includes(item.estado));
    if (!recomendaveis.length) {
        container.innerHTML = '<div class="ef-recomendacao-normal"><span class="ef-estado adequado">Normal</span><p>Não há ocorrências acima do limite neste período. Mantenha o acompanhamento.</p></div>';
        return;
    }
    const ordem = { pressao: 0, verificar: 1, baixa: 2 };
    recomendaveis.sort((a, b) => ordem[a.estado] - ordem[b.estado]
        || (b.recurso?.pctAcima || 0) - (a.recurso?.pctAcima || 0));
    container.innerHTML = recomendaveis.map(({ chave, recurso, estado }) => {
        const prioridade = estado === 'pressao' ? 'Alta' : estado === 'verificar' ? 'Média' : 'Análise';
        const classe = classeEstado(estado);
        const resumo = recurso ? `Média ${fmtValor(recurso.media, recurso.unidade)} · acima do limite ${fmt(recurso.acima)} de ${fmt(recurso.total)} leituras válidas` : '';
        return `<article class="ef-recomendacao ${classe}"><div class="ef-recomendacao-cab"><b>${NOME[chave]}</b><span class="ef-prioridade ${classe}">Prioridade ${prioridade}</span></div>
            <div class="ef-recomendacao-situacao"><span class="ef-estado ${classe}">${rotuloEstadoRecurso(estado)}</span><span>${resumo}</span></div>
            <div class="ef-justificativa"><b>Por que essa recomendação?</b><p>${justificarRecomendacao(recurso, estado)}</p></div>
            <div class="ef-acoes-sugeridas"><b>Ações sugeridas</b><p>${textoInvestigacao(chave, estado)}</p></div></article>`;
    }).join('');
}

function justificarRecomendacao(recurso, estado) {
    if (!recurso) return 'Não há leituras válidas suficientes para justificar uma recomendação.';
    const total = recurso.total;
    const acima = recurso.acima;
    const pct = recurso.pctAcima;
    const dias = recurso.diasAcima;
    const media = fmtValor(recurso.media, recurso.unidade);
    const limite = fmtValor(recurso.limite, recurso.unidade);
    if (estado === 'pressao') {
        const frequencia = acima === total && total > 0
            ? `Todas as ${fmt(total)} leituras válidas ficaram no limite ou acima dele.`
            : `${fmt(acima)} de ${fmt(total)} leituras (${fmt(pct)}%) ficaram no limite ou acima dele.`;
        return `A média foi ${media} frente ao limite operacional de ${limite}. ${frequencia} A excedência ocorreu em ${fmt(dias)} dias distintos, atendendo ao critério atual de recorrência.`;
    }
    if (estado === 'verificar') {
        return `${fmt(acima)} de ${fmt(total)} leituras (${fmt(pct)}%) atingiram ou ultrapassaram o limite de ${limite}; a média foi ${media} e a excedência ocorreu em ${fmt(dias)} dia(s) distinto(s). O sinal ainda não atende ao critério de sobrecarga recorrente (pelo menos 20% das leituras e excedência em 2 ou mais dias).`;
    }
    return `A média foi ${media}, abaixo de 30%, com leituras em ${fmt(recurso.diasLeitura)} dias; ${fmt(acima)} de ${fmt(total)} leituras (${fmt(pct)}%) ficaram no limite ou acima dele. Esse padrão sugere investigar possível subutilização; não confirma desperdício.`;
}

function abrirRecomendacoes() {
    const modal = document.getElementById('modal-recomendacoes');
    if (document.getElementById('abrir-recomendacoes').disabled) return;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    document.querySelector('.ef-modal-fechar').focus();
}
function fecharRecomendacoes() {
    const modal = document.getElementById('modal-recomendacoes');
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.style.overflow = '';
    document.getElementById('abrir-recomendacoes').focus();
}
function fecharRecomendacoesFundo(evento) {
    if (evento.target.id === 'modal-recomendacoes') fecharRecomendacoes();
}

function resumoComparativo(servidor) {
    let total = 0;
    let acima = 0;
    for (const chave of RECURSOS) {
        const recurso = servidor.recursos[chave];
        if (!recurso || recurso.limite === null || !Number.isFinite(recurso.total) || recurso.total <= 0) continue;
        if (!Number.isFinite(recurso.acima) || recurso.acima < 0 || recurso.acima > recurso.total) continue;
        total += recurso.total;
        acima += recurso.acima;
    }
    const componentesAtencao = RECURSOS.filter(chave => ['pressao', 'verificar'].includes(estadoRecurso(servidor.recursos[chave]))).length;
    return { total, acima, percentual: total > 0 ? acima / total * 100 : null, componentesAtencao };
}

function corComparacao(servidor) {
    if (servidor.pressao) return '#DC2626';
    if (servidor.excedencia) return '#D97706';
    if (servidor.baixa) return '#2563EB';
    return '#10B981';
}

const rotulosPercentualComparacao = {
    id: 'rotulosPercentualComparacao',
    afterDatasetsDraw(chart) {
        const contexto = chart.ctx;
        const barras = chart.getDatasetMeta(0).data;
        const valores = chart.data.datasets[0].data;
        contexto.save();
        contexto.font = '600 11px Inter, sans-serif';
        contexto.fillStyle = '#334155';
        contexto.textAlign = 'left';
        contexto.textBaseline = 'middle';
        barras.forEach((barra, indice) => {
            const valor = Number(valores[indice]);
            if (!Number.isFinite(valor)) return;
            const ponto = barra.getProps(['x', 'y'], true);
            const rotulo = `${fmt(valor)}%`;
            const largura = contexto.measureText(rotulo).width;
            if (ponto.x + largura + 10 > chart.width) {
                contexto.textAlign = 'right';
                contexto.fillText(rotulo, ponto.x - 6, ponto.y);
                contexto.textAlign = 'left';
            } else {
                contexto.fillText(rotulo, ponto.x + 7, ponto.y);
            }
        });
        contexto.restore();
    }
};

function desenharComparacao() {
    const vazio = document.getElementById('comparacao-sem-dados');
    const wrap = document.querySelector('.ef-grafico-comparacao-wrap');
    if (graficoComparacao) { graficoComparacao.destroy(); graficoComparacao = null; }
    const dadosPorId = new Map(servidoresPorOrigem().map(servidor => [servidor.id, servidor]));
    const todos = new Map(servidoresCadastrados.map(item => [item.id, dadosPorId.get(item.id) || {
        id: item.id, nome: item.nome, origem: 'SEM_ORIGEM', recursos: {},
        pressao: false, excedencia: false, baixa: false
    }]));
    servidoresPorOrigem().forEach(servidor => { if (!todos.has(servidor.id)) todos.set(servidor.id, servidor); });
    const lista = Array.from(todos.values()).map(servidor => ({ servidor, ...resumoComparativo(servidor) }))
        .sort((a, b) => (b.percentual ?? -1) - (a.percentual ?? -1) || a.servidor.nome.localeCompare(b.servidor.nome));
    const comDados = lista.filter(item => item.percentual !== null);
    const semDados = lista.filter(item => item.percentual === null);
    vazio.hidden = true;
    vazio.textContent = '';
    wrap.hidden = false;
    if (!comDados.length) {
        wrap.hidden = true;
        vazio.textContent = semDados.length
            ? `Sem dados recentes para comparar: ${semDados.map(item => item.servidor.nome).join(', ')}.`
            : 'Não há servidores cadastrados para comparar.';
        vazio.hidden = false;
        return;
    }
    if (typeof Chart === 'undefined') {
        wrap.hidden = true;
        vazio.textContent = 'O gráfico comparativo não pôde ser carregado.';
        vazio.hidden = false;
        return;
    }
    if (semDados.length) {
        vazio.innerHTML = `<b>Sem dados recentes:</b> ${semDados.map(item => esc(item.servidor.nome)).join(', ')}.`;
        vazio.hidden = false;
    }
    wrap.style.height = `${Math.max(300, Math.min(1100, comDados.length * 48 + 90))}px`;
    const ctx = document.getElementById('grafico-comparacao').getContext('2d');
    graficoComparacao = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: comDados.map(item => item.servidor.nome),
            datasets: [{
                label: 'Leituras acima dos limites',
                data: comDados.map(item => item.percentual),
                backgroundColor: comDados.map(item => corComparacao(item.servidor)),
                borderColor: comDados.map((item, index) => index === 0 ? '#0F3277' : corComparacao(item.servidor)),
                borderWidth: comDados.map((_, index) => index === 0 ? 2 : 0),
                borderRadius: 5,
                barThickness: 22,
                maxBarThickness: 28,
                breakdown: comDados.map(item => ({ acima: item.acima, total: item.total, componentes: item.componentesAtencao }))
            }]
        },
        options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            layout: { padding: { right: 42 } },
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: {
                    label: context => ` Acima dos limites: ${fmt(context.parsed.x)}%`,
                    afterLabel: context => {
                        const item = context.dataset.breakdown[context.dataIndex];
                        return [`Leituras acima: ${fmt(item.acima)} de ${fmt(item.total)}`, `Componentes com sobrecarga/atenção: ${item.componentes}`];
                    }
                } }
            },
            scales: {
                x: { min: 0, max: 100, ticks: { stepSize: 20, callback: valor => `${valor}%` }, grid: { color: '#E9EEF5' } },
                y: { grid: { display: false }, ticks: { color: '#334155', font: { size: 11 } } }
            }
        },
        plugins: [rotulosPercentualComparacao]
    });
}

function abrirComparacao() {
    const modal = document.getElementById('modal-comparacao');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    desenharComparacao();
    modal.querySelector('.ef-modal-fechar').focus();
}
function fecharComparacao() {
    const modal = document.getElementById('modal-comparacao');
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.style.overflow = document.getElementById('modal-recomendacoes').hidden ? '' : 'hidden';
    if (graficoComparacao) { graficoComparacao.destroy(); graficoComparacao = null; }
    document.getElementById('abrir-comparacao').focus();
}
function fecharComparacaoFundo(evento) {
    if (evento.target.id === 'modal-comparacao') fecharComparacao();
}

function desenharGraficoVazio(mensagem) {
    requisicaoGrafico++;
    if (graficoTendencia) { graficoTendencia.destroy(); graficoTendencia = null; }
    document.getElementById('mensagem-grafico').textContent = mensagem;
    document.getElementById('mensagem-grafico').hidden = false;
}
async function carregarTendencia(servidor, chave) {
    const req = ++requisicaoGrafico;
    const nome = NOME[chave];
    document.getElementById('componente-grafico').textContent = nome;
    document.getElementById('subtitulo-grafico').textContent = `${servidor.nome} · últimos ${periodo} dias`;
    if (typeof Chart === 'undefined') { desenharGraficoVazio('O gráfico não pôde ser carregado.'); return; }
    try {
        const resposta = await fetch(`/eficiencia/tendencia/${encodeURIComponent(idEmpresa())}/${periodo}/${chave}/${servidor.id}`);
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
        const linhas = await resposta.json();
        if (req !== requisicaoGrafico) return;
        if (!Array.isArray(linhas) || linhas.length < 2) { desenharGraficoVazio('Histórico insuficiente para mostrar uma tendência: são necessárias leituras em pelo menos dois dias.'); return; }
        desenharGrafico(servidor, chave, linhas);
    } catch (erro) {
        if (req !== requisicaoGrafico) return;
        console.error('Erro ao carregar tendência:', erro);
        desenharGraficoVazio('Não foi possível carregar o histórico deste componente.');
    }
}
function desenharGrafico(servidor, chave, linhas) {
    if (graficoTendencia) graficoTendencia.destroy();
    const recurso = servidor.recursos[chave];
    const unidade = recurso?.unidade || linhas[0]?.unidade_medida || '';
    const rotulos = linhas.map(linha => {
        const data = new Date(`${linha.dia}T00:00:00`);
        return data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    });
    const medias = linhas.map(linha => n(linha.media_diaria));
    const picos = linhas.map(linha => n(linha.pico_diario));
    const limites = linhas.map(linha => n(linha.limite_operacional));
    document.getElementById('mensagem-grafico').hidden = true;
    const ctx = document.getElementById('grafico-tendencia').getContext('2d');
    graficoTendencia = new Chart(ctx, {
        type: 'line',
        data: { labels: rotulos, datasets: [
            { label: 'Média diária', data: medias, borderColor: '#2563EB', backgroundColor: '#2563EB1A', borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 5, tension: .25, fill: true },
            { label: 'Pico diário', data: picos, borderColor: '#0F3277', backgroundColor: '#0F3277', borderWidth: 1.5, pointRadius: 2, pointHoverRadius: 4, tension: 0, borderDash: [4, 4] },
            { label: 'Limite operacional', data: limites, borderColor: '#DC2626', backgroundColor: '#DC2626', borderWidth: 1.5, pointRadius: 0, tension: 0, borderDash: [6, 4] }
        ] },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 7, padding: 14 } }, tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${fmt(ctx.parsed.y)} ${unidade}` } } },
            scales: { y: { beginAtZero: true, ...(unidade === '%' ? { max:100 } : {}), title: { display: !!unidade, text: unidade }, grid: { color: '#E9EEF5' } }, x: { grid: { display: false } } } }
    });
}

// ---------- RELATÓRIO (PDF) ----------
let gerandoRelatorio = false;

function definirStatusRelatorio(texto, tipo) {
    const status = document.getElementById('status-relatorio');
    status.textContent = texto;
    status.className = 'ef-relatorio-status' + (tipo ? ' ' + tipo : '');
}

function abrirRelatorio() {
    document.getElementById('descricao-relatorio').textContent = `Últimos ${periodo} dias · dados disponíveis da empresa`;
    definirStatusRelatorio('', '');
    document.getElementById('modal-relatorio').hidden = false;
    document.body.style.overflow = 'hidden';
    document.getElementById('btn-relatorio-baixar').focus();
}

function fecharRelatorio() {
    const modal = document.getElementById('modal-relatorio');
    if (modal.hidden || gerandoRelatorio) return;
    modal.hidden = true;
    document.body.style.overflow = '';
}

function fecharRelatorioFundo(evento) { if (evento.target.id === 'modal-relatorio') fecharRelatorio(); }
document.addEventListener('keydown', evento => { if (evento.key === 'Escape') fecharRelatorio(); });

async function gerarRelatorio() {
    if (gerandoRelatorio) return;
    if (!idEmpresa()) { definirStatusRelatorio('Sessão sem empresa. Faça login novamente.', 'erro'); return; }

    const botao = document.getElementById('btn-relatorio-baixar');
    gerandoRelatorio = true;
    botao.disabled = true;
    definirStatusRelatorio('Gerando relatório… isso pode levar alguns segundos.', '');
    try {
        const url = `/eficiencia/relatorio/${encodeURIComponent(idEmpresa())}/${periodo}?modo=download&origem=TODOS`;
        const resposta = await fetch(url, { method: 'POST' });
        if (!resposta.ok) {
            const erro = await resposta.json().catch(() => ({}));
            throw new Error(erro.mensagem || (resposta.status === 404
                ? 'Rota do relatório não encontrada no servidor. Confira a rota e reinicie o Node.'
                : `Não foi possível gerar o relatório (HTTP ${resposta.status}).`));
        }
        const arquivo = await resposta.blob();
        const link = document.createElement('a');
        link.href = URL.createObjectURL(arquivo);
        link.download = `relatorio_eficiencia_${new Date().toISOString().slice(0, 10)}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 4000);
        definirStatusRelatorio('PDF gerado. O download deve começar em instantes.', 'ok');
    } catch (erro) {
        definirStatusRelatorio(erro.message || 'Não foi possível gerar o relatório.', 'erro');
    } finally {
        gerandoRelatorio = false;
        botao.disabled = false;
    }
}

window.inicializarEficiencia = inicializarEficiencia;
window.mudarClassificacao = mudarClassificacao;
window.mudarOrdenacao = mudarOrdenacao;
window.selecionarServidor = selecionarServidor;
window.selecionarRecurso = selecionarRecurso;
window.abrirRecomendacoes = abrirRecomendacoes;
window.fecharRecomendacoes = fecharRecomendacoes;
window.fecharRecomendacoesFundo = fecharRecomendacoesFundo;
window.abrirComparacao = abrirComparacao;
window.fecharComparacao = fecharComparacao;
window.fecharComparacaoFundo = fecharComparacaoFundo;
window.gerarRelatorio = gerarRelatorio;
