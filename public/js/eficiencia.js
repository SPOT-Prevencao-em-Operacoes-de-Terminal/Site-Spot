// SPOT | Eficiência e capacidade
// Mantém as rotas existentes; não requer alteração no banco de dados.
function chaveDe(nome) {
    const n = (nome || '').toLowerCase();
    if (n.startsWith('cpu')) return 'cpu';
    if (n.startsWith('mem') || n.includes('ram')) return 'ram';
    if (n.startsWith('disco')) return 'disco';
    if (n.startsWith('rede')) return 'rede';
    return null;
}
const NOME = { cpu: 'CPU', ram: 'Memória RAM', disco: 'Disco', rede: 'Rede' };
const RECURSOS = ['cpu', 'ram', 'disco', 'rede'];
const CORES = { cpu: '#3B82F6', ram: '#8B5CF6', disco: '#10B981', rede: '#06B6D4' };
const COR_ESTADO = { pressao: '#EF4444', ocioso: '#F59E0B', adequado: '#10B981' };
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DIAS_LONGO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
let periodo = 30, recurso = 'cpu', servidores = [], selecionado = null, servidorCarga = 'todos';
let graficoServidor = null, graficoMediaPico = null;
const media = valores => valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : 0;
const fmt = valor => Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const esc = valor => String(valor ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function inicializarEficiencia() {
    const nome = sessionStorage.NOME_USUARIO;
    if (nome) document.getElementById('b_usuario').textContent = nome;
    carregar();
}
function marcarBotao(botao) {
    botao.parentElement.querySelectorAll('.btn-filtro').forEach(b => b.classList.remove('ativo'));
    botao.classList.add('ativo');
}
function mudarPeriodo(dias, botao) { periodo = dias; marcarBotao(botao); carregar(); }
function mudarRecurso(chave, botao) { recurso = chave; marcarBotao(botao); desenharComparacao(); carregarCarga(); }
function empresaLogada() { return sessionStorage.ID_EMPRESA; }

async function carregar() {
    const aviso = document.getElementById('aviso-eficiencia');
    if (!empresaLogada()) {
        aviso.textContent = 'Sessão sem empresa. Faça login novamente.';
        aviso.classList.add('visivel');
        document.getElementById('lista-servidores').innerHTML = '<p class="ef-vazio">Não foi possível identificar a empresa.</p>';
        return;
    }
    try {
        const resp = await fetch(`/eficiencia/resumo/${encodeURIComponent(empresaLogada())}/${periodo}`);
        if (resp.status === 204) servidores = [];
        else if (resp.ok) servidores = agrupar(await resp.json());
        else throw new Error(`HTTP ${resp.status}`);
        if (!servidores.some(s => s.id === selecionado)) selecionado = servidores[0]?.id ?? null;
        if (servidorCarga !== 'todos' && !servidores.some(s => String(s.id) === servidorCarga)) servidorCarga = 'todos';
        desenharResumo();
    } catch (erro) {
        console.error('Erro ao carregar eficiência:', erro);
        aviso.textContent = 'Não foi possível carregar os dados de eficiência. Tente novamente.';
        aviso.classList.add('visivel');
    }
    carregarCarga();
}

function agrupar(linhas) {
    const mapa = new Map();
    linhas.forEach(l => {
        const k = chaveDe(l.componente);
        if (!k) return;
        const id = Number(l.id_servidor);
        if (!mapa.has(id)) mapa.set(id, { id, nome: l.hostname || `Servidor ${id}`, recursos: {} });
        const limite = Number(l.limite) > 0 ? Number(l.limite) : 100;
        const bruto = Number(l.media) || 0;
        const pctLimite = Number(l.pct_acima_limite) || 0;
        // Todas as barras são relativas ao limite configurado, inclusive rede.
        mapa.get(id).recursos[k] = {
            mediaBruta: bruto, picoBruto: Number(l.pico) || 0, limite,
            usoPct: bruto / limite * 100, picoPct: (Number(l.pico) || 0) / limite * 100,
            pctLimite
        };
    });
    return Array.from(mapa.values()).map(s => {
        const itens = Object.entries(s.recursos);
        const sobPressao = itens.filter(([, r]) => r.pctLimite >= 20);
        const ociosos = itens.filter(([k, r]) => ['cpu', 'ram'].includes(k) && r.usoPct < 30 && r.pctLimite < 5);
        s.faixaSegura = itens.length ? media(itens.map(([, r]) => 100 - r.pctLimite)) : 100;
        s.usoMedio = itens.length ? media(itens.map(([, r]) => r.usoPct)) : 0;
        s.pressao = sobPressao.length > 0;
        s.ocioso = ociosos.length > 0;
        s.estado = s.pressao ? 'pressao' : s.ocioso ? 'ocioso' : 'adequado';
        s.prioridade = Math.max(0, ...itens.map(([, r]) => r.pctLimite));
        return s;
    }).sort((a, b) => (b.pressao - a.pressao) || (b.prioridade - a.prioridade) || (b.ocioso - a.ocioso) || a.nome.localeCompare(b.nome));
}

function origem(s) {
    const n = s.nome.toLowerCase();
    if (n === 'pop-os') return { texto: 'Dado real', tipo: 'real' };
    if (n.startsWith('sim-')) return { texto: 'Simulado', tipo: 'simulado' };
    return { texto: 'Origem não identificada', tipo: 'neutro' };
}
function resumoTexto(s) {
    const alertas = Object.entries(s.recursos).filter(([, r]) => r.pctLimite >= 20).sort((a, b) => b[1].pctLimite - a[1].pctLimite);
    if (alertas.length) {
        const [k, r] = alertas[0];
        return `${NOME[k]} acima do limite em ${fmt(r.pctLimite)}% das leituras`;
    }
    const baixos = Object.entries(s.recursos).filter(([k, r]) => ['cpu', 'ram'].includes(k) && r.usoPct < 30 && r.pctLimite < 5);
    if (baixos.length) return `${baixos.map(([k]) => NOME[k]).join(' e ')} com possível capacidade ociosa`;
    return 'Recursos dentro da faixa analisada';
}
function desenharResumo() {
    const pressao = servidores.filter(s => s.pressao).length;
    const ocioso = servidores.filter(s => s.ocioso).length;
    const faixa = media(servidores.map(s => s.faixaSegura));
    document.getElementById('kpi-servidores').textContent = servidores.length;
    document.getElementById('kpi-pressao').textContent = pressao;
    document.getElementById('kpi-ocioso').textContent = ocioso;
    document.getElementById('kpi-faixa').textContent = servidores.length ? `${fmt(faixa)}%` : '—';
    document.getElementById('contador-servidores').textContent = servidores.length;
    atualizarFiltroCarga();
    desenharLista();
    desenharDetalhe();
    desenharComparacao();
}
function desenharLista() {
    const el = document.getElementById('lista-servidores');
    if (!servidores.length) { el.innerHTML = '<p class="ef-vazio">Sem leituras no período selecionado.</p>'; return; }
    el.innerHTML = servidores.map(s => {
        const orig = origem(s);
        const label = s.estado === 'pressao' ? 'Pressão' : s.estado === 'ocioso' ? 'Ociosidade possível' : 'Adequado';
        const comps = ['cpu', 'ram', 'disco'].filter(k => s.recursos[k]).map(k => {
            const r = s.recursos[k], width = Math.max(0, Math.min(r.usoPct, 100));
            return `<div class="ef-mini-recurso"><span>${NOME[k]}</span><span class="ef-trilho"><i style="width:${width}%;background:${CORES[k]}"></i></span><b>${fmt(r.usoPct)}%</b></div>`;
        }).join('');
        return `<button class="ef-servidor ${selecionado === s.id ? 'selecionado' : ''}" onclick="selecionarServidor(${s.id})" aria-pressed="${selecionado === s.id}">
            <span class="ef-servidor-cab"><b>${esc(s.nome)}</b><span class="ef-estado ${s.estado}">${label}</span></span>
            <span class="ef-origem ${orig.tipo}">${orig.texto}</span><span class="ef-servidor-motivo">${esc(resumoTexto(s))}</span>
            <span class="ef-mini-lista">${comps}</span></button>`;
    }).join('');
}
function atualizarFiltroCarga() {
    const seletor = document.getElementById('filtro-servidor-carga');
    const opcoes = servidores.map(s => `<option value="${s.id}">${esc(s.nome)}</option>`).join('');
    seletor.innerHTML = `<option value="todos">Toda a frota</option>${opcoes}`;
    seletor.value = servidorCarga;
}
function selecionarServidor(id) {
    selecionado = Number(id);
    servidorCarga = String(id);
    atualizarFiltroCarga();
    desenharLista();
    desenharDetalhe();
    carregarCarga();
}
function mudarServidorCarga(valor) {
    servidorCarga = valor;
    if (valor !== 'todos') selecionado = Number(valor);
    desenharLista();
    desenharDetalhe();
    carregarCarga();
}
function recomendacao(k, r) {
    if (r.pctLimite >= 20) return { estado: 'pressao', titulo: 'Investigar capacidade', texto: `Limite excedido em ${fmt(r.pctLimite)}% das leituras. Verifique picos, tendência e impacto no serviço antes de ampliar recursos.` };
    if (['cpu', 'ram'].includes(k) && r.usoPct < 30 && r.pctLimite < 5) return { estado: 'ocioso', titulo: 'Avaliar dimensionamento', texto: `Uso médio equivalente a ${fmt(r.usoPct)}% do limite configurado. Confirme os picos e horários de maior carga antes de reduzir capacidade.` };
    return { estado: 'adequado', titulo: 'Acompanhar configuração', texto: 'Sem recorrência relevante acima do limite no período analisado.' };
}
function desenharDetalhe() {
    const s = servidores.find(x => x.id === selecionado);
    const corpo = document.getElementById('detalhe-servidor');
    const origemEl = document.getElementById('origem-servidor');
    if (!s) {
        document.getElementById('titulo-servidor').textContent = 'Análise do servidor';
        document.getElementById('subtitulo-servidor').textContent = 'Selecione um servidor para avaliar seus recursos.';
        origemEl.hidden = true;
        corpo.innerHTML = '<div class="ef-vazio">Selecione um servidor na lista.</div>';
        if (graficoServidor) { graficoServidor.destroy(); graficoServidor = null; }
        return;
    }
    const orig = origem(s);
    document.getElementById('titulo-servidor').textContent = s.nome;
    document.getElementById('subtitulo-servidor').textContent = `Resumo de ${periodo} dias · médias comparadas ao limite configurado`;
    origemEl.hidden = false; origemEl.className = `ef-origem ${orig.tipo}`; origemEl.textContent = orig.texto;
    const linhas = RECURSOS.map(k => {
        const r = s.recursos[k];
        if (!r) return `<div class="ef-recurso-detalhe"><div class="ef-recurso-nome"><b>${NOME[k]}</b><span class="ef-sem-dados">Sem leituras</span></div></div>`;
        const rec = recomendacao(k, r), width = Math.max(0, Math.min(r.usoPct, 100));
        const unidade = k === 'rede' ? ' MB/s' : '%';
        return `<div class="ef-recurso-detalhe"><div class="ef-recurso-nome"><b>${NOME[k]}</b><span class="ef-estado ${rec.estado}">${rec.estado === 'pressao' ? 'Pressão' : rec.estado === 'ocioso' ? 'Possível ociosidade' : 'Adequado'}</span></div>
            <div class="ef-recurso-valores"><span>Média <b>${fmt(r.mediaBruta)}${unidade}</b></span><span>Pico <b>${fmt(r.picoBruto)}${unidade}</b></span><span>Limite <b>${fmt(r.limite)}${unidade}</b></span></div>
            <div class="ef-trilho ef-trilho-grande"><i style="width:${width}%;background:${COR_ESTADO[rec.estado]}"></i><span class="ef-limite-marcador" title="Limite configurado"></span></div>
            <p class="ef-recomendacao ${rec.estado}"><b>${rec.titulo}:</b> ${rec.texto}</p></div>`;
    }).join('');
    corpo.innerHTML = `<div class="ef-detalhe-kpis"><div><span>Utilização média do limite</span><b>${fmt(s.usoMedio)}%</b></div><div><span>Leituras dentro dos limites</span><b>${fmt(s.faixaSegura)}%</b></div></div><div class="ef-recursos-detalhe">${linhas}</div><p class="ef-nota">A média não mostra sozinha os picos nem garante capacidade de sobra. Valide tendências e horários críticos antes de alterar o servidor.</p>`;
}


function desenharComparacao() {
    const canvas = document.getElementById('grafico-media-pico');
    if (!canvas) return;
    if (graficoMediaPico) { graficoMediaPico.destroy(); graficoMediaPico = null; }
    if (!servidores.length) return;

    const valores = servidores.map(s => s.recursos[recurso]?.picoPct ?? null);
    const maxValor = Math.max(100, ...valores.filter(v => v !== null));
    const maxEixo = Math.ceil(maxValor / 20) * 20;
    const linhaLimite = {
        id: 'linhaLimiteConfigurado',
        afterDatasetsDraw(chart) {
            const escala = chart.scales.x;
            const x = escala.getPixelForValue(100);
            const { top, bottom, left, right } = chart.chartArea;
            if (x < left || x > right) return;
            const ctx = chart.ctx;
            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 1.5;
            ctx.moveTo(x, top);
            ctx.lineTo(x, bottom);
            ctx.stroke();
            ctx.restore();
        }
    };
    graficoMediaPico = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: servidores.map(s => s.nome),
            datasets: [
                { label: 'Média do período', data: servidores.map(s => s.recursos[recurso]?.usoPct ?? null), backgroundColor: '#3B82F6', borderRadius: 3, maxBarThickness: 13 },
                { label: 'Pico do período', data: valores, backgroundColor: '#F59E0B', borderRadius: 3, maxBarThickness: 13 }
            ]
        },
        options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${c.parsed.x === null ? 'sem dados' : `${fmt(c.parsed.x)}% do limite`}` } }
            },
            scales: {
                x: { beginAtZero: true, max: maxEixo, title: { display: true, text: '% do limite configurado' }, ticks: { callback: v => `${v}%`, color: '#64748B' }, grid: { color: '#E2E8F0' } },
                y: { ticks: { color: '#475569', autoSkip: false }, grid: { display: false } }
            }
        },
        plugins: [linhaLimite]
    });
    document.querySelector('.ef-chart-wrap').style.height = `${Math.max(220, servidores.length * 54 + 60)}px`;
}

async function carregarCarga() {
    try {
        const filtroServidor = servidorCarga === 'todos' ? '' : `/${encodeURIComponent(servidorCarga)}`;
        const resp = await fetch(`/eficiencia/carga/${encodeURIComponent(empresaLogada())}/${periodo}/${recurso}${filtroServidor}`);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        desenharCarga(await resp.json());
    } catch (erro) {
        console.error('Erro ao carregar perfil de carga:', erro);
        document.getElementById('insight-carga').textContent = 'Não foi possível carregar o perfil de carga.';
    }
}
function desenharCarga(dados) {
    const grade = {};
    dados.forEach(d => { grade[`${d.dia_semana}-${d.hora}`] = { media: Number(d.media), n: Number(d.leituras), dia: Number(d.dia_semana), hora: Number(d.hora) }; });
    const celulas = Object.values(grade), maximo = recurso === 'rede' ? Math.max(0.0001, ...celulas.map(c => c.media)) : 100;
    let html = '<div></div>' + Array.from({ length: 24 }, (_, h) => `<div class="rot">${h % 3 === 0 ? `${h}h` : ''}</div>`).join('');
    for (let d = 1; d <= 7; d++) {
        html += `<div class="rot rot-dia">${DIAS[d - 1]}</div>`;
        for (let h = 0; h < 24; h++) {
            const c = grade[`${d}-${h}`];
            if (!c) { html += '<div class="cel vazio"></div>'; continue; }
            const alfa = (0.12 + 0.88 * Math.min(c.media / maximo, 1)).toFixed(2);
            const u = '% do limite';
            html += `<div class="cel" style="opacity:${alfa}" title="${DIAS_LONGO[d - 1]}, ${h}h: ${fmt(c.media)}${u} · ${c.n} leituras"></div>`;
        }
    }
    document.getElementById('mapa-calor').innerHTML = html;
    const insight = document.getElementById('insight-carga');
    if (!celulas.length) { insight.textContent = `Sem leituras de ${NOME[recurso]} no período.`; return; }
    const pico = celulas.reduce((a, b) => b.media > a.media ? b : a);
    const escopo = servidorCarga === 'todos' ? 'da frota' : `do servidor ${servidores.find(s => String(s.id) === servidorCarga)?.nome || ''}`;
    insight.textContent = `Maior média de ${NOME[recurso]} ${escopo}: ${DIAS_LONGO[pico.dia - 1]}, por volta das ${pico.hora}h (${fmt(pico.media)}% do limite).`;
}
