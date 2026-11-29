var historicoModel = require("../models/historicoModel");

var COMPONENTES = [
    { id: 1, chave: "cpu", nome: "CPU" },
    { id: 3, chave: "ram", nome: "Memória RAM" },
    { id: 2, chave: "disco", nome: "Disco" }
];
var TURNOS = [
    { chave: "manha", nome: "Manhã (06h–14h)" },
    { chave: "tarde", nome: "Tarde (14h–22h)" },
    { chave: "madrugada", nome: "Madrugada (22h–06h)" }
];
var DIAS_SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
var DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// ---------- datas ----------
function dois(n) { return n < 10 ? "0" + n : String(n); }
function sqlData(d) {
    return d.getFullYear() + "-" + dois(d.getMonth() + 1) + "-" + dois(d.getDate()) + " " +
        dois(d.getHours()) + ":" + dois(d.getMinutes()) + ":" + dois(d.getSeconds());
}
function isoDia(d) { return d.getFullYear() + "-" + dois(d.getMonth() + 1) + "-" + dois(d.getDate()); }
function diaMes(d) { return dois(d.getDate()) + "/" + dois(d.getMonth() + 1); }
function diaMesAno(d) { return diaMes(d) + "/" + d.getFullYear(); }
function hora(d) { return dois(d.getHours()) + "h" + dois(d.getMinutes()); }
function somarDias(d, n) { var r = new Date(d); r.setDate(r.getDate() + n); return r; }

// Relatório semanal: gerado toda segunda às 08h00, analisa a semana anterior completa (seg 00h até seg 00h).
function janelaSemanal(agora) {
    var geracao = new Date(agora);
    geracao.setHours(8, 0, 0, 0);
    geracao.setDate(geracao.getDate() - ((geracao.getDay() + 6) % 7)); // volta até a segunda-feira
    if (geracao > agora) geracao = somarDias(geracao, -7);              // ainda não passou das 08h de segunda

    var fim = new Date(geracao);
    fim.setHours(0, 0, 0, 0);
    var inicio = somarDias(fim, -7);
    return { inicio: inicio, fim: fim, anteriorInicio: somarDias(inicio, -7), anteriorFim: inicio, geracao: geracao };
}

// Relatório diário: gerado todo dia às 07h00, analisa as 24h anteriores.
function janelaDiaria(agora) {
    var fim = new Date(agora);
    fim.setHours(7, 0, 0, 0);
    if (fim > agora) fim = somarDias(fim, -1);
    return { inicio: somarDias(fim, -1), fim: fim, geracao: fim };
}

// ---------- utilitários ----------
function num(v) { return v === null || v === undefined ? null : Number(v); }
function pct(parte, total) { return total > 0 ? Math.round((parte / total) * 1000) / 10 : 0; }
function chaveGrau(grau) { return String(grau || "").toLowerCase().startsWith("cr") ? "criticos" : "atencao"; }

function validarEmpresa(req, res) {
    var idEmpresa = Number(req.params.idEmpresa);
    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        res.status(400).json({ mensagem: "Empresa inválida." });
        return null;
    }
    return idEmpresa;
}

function responderErro(res, erro) {
    console.log("Erro ao montar a análise histórica:", erro);
    res.status(500).json({ mensagem: "Não foi possível carregar a análise histórica." });
}

// ---------- montagem dos blocos ----------
function montarTurnos(linhas) {
    var turnos = { manha: {}, tarde: {}, madrugada: {} };
    linhas.forEach(function (l) {
        var comp = COMPONENTES.find(function (c) { return c.id === Number(l.id_componente); });
        if (comp && turnos[l.turno]) turnos[l.turno][comp.chave] = num(l.media);
    });

    // turno que exige mais atenção = maior média entre CPU, RAM e Disco
    var melhor = null;
    TURNOS.forEach(function (t) {
        var v = ["cpu", "ram", "disco"].map(function (k) { return turnos[t.chave][k]; })
            .filter(function (x) { return x !== undefined && x !== null; });
        if (!v.length) return;
        var media = v.reduce(function (a, b) { return a + b; }, 0) / v.length;
        if (!melhor || media > melhor.media) {
            melhor = { chave: t.chave, nome: t.nome, media: media,
                cpu: turnos[t.chave].cpu, ram: turnos[t.chave].ram, disco: turnos[t.chave].disco };
        }
    });
    return { turnos: turnos, turnoMaiorUso: melhor };
}

function montarTabelaServidores(linhasServidor, linhasComp) {
    return linhasServidor.map(function (s) {
        var linha = { id_servidor: s.id_servidor, hostname: s.hostname, cpu: 0, ram: 0, disco: 0,
            total: Number(s.total), tmr: num(s.tmr) };
        linhasComp.filter(function (c) { return c.id_servidor === s.id_servidor; }).forEach(function (c) {
            var comp = COMPONENTES.find(function (x) { return x.id === Number(c.id_componente); });
            if (comp) linha[comp.chave] = Number(c.alertas);
        });
        return linha;
    });
}

// ---------- GET /historico/semanal/:idEmpresa ----------
function semanal(req, res) {
    var idEmpresa = validarEmpresa(req, res);
    if (!idEmpresa) return;

    var j = janelaSemanal(new Date());
    var ini = sqlData(j.inicio), fim = sqlData(j.fim);
    var aIni = sqlData(j.anteriorInicio), aFim = sqlData(j.anteriorFim);

    Promise.all([
        historicoModel.geral(idEmpresa, ini, fim),
        historicoModel.geral(idEmpresa, aIni, aFim),
        historicoModel.porComponente(idEmpresa, ini, fim),
        historicoModel.porServidor(idEmpresa, ini, fim),
        historicoModel.porServidor(idEmpresa, aIni, aFim),
        historicoModel.porServidorComponente(idEmpresa, ini, fim),
        historicoModel.porDia(idEmpresa, ini, fim),
        historicoModel.porTurno(idEmpresa, ini, fim),
        historicoModel.consumoPorTurno(idEmpresa, ini, fim)
    ]).then(function (r) {
        var geral = r[0][0] || { total: 0, tmr: null };
        var geralAnt = r[1][0] || { total: 0, tmr: null };
        var total = Number(geral.total);
        var tmrGeral = num(geral.tmr);

        // componentes
        var componentes = COMPONENTES.map(function (c) {
            var linha = r[2].find(function (x) { return Number(x.id_componente) === c.id; });
            var alertas = linha ? Number(linha.alertas) : 0;
            return { chave: c.chave, nome: c.nome, alertas: alertas, percentual: pct(alertas, total),
                tmr: linha ? num(linha.tmr) : null };
        });

        // alertas por dia (sempre 7 posições, mesmo sem alertas)
        var alertasPorDia = [];
        for (var i = 0; i < 7; i++) {
            var d = somarDias(j.inicio, i);
            var chave = isoDia(d);
            var item = { data: chave, rotulo: DIAS_CURTOS[d.getDay()], dataCurta: diaMes(d),
                diaSemana: DIAS_SEMANA[d.getDay()], criticos: 0, atencao: 0, total: 0 };
            r[6].filter(function (x) { return x.dia === chave; }).forEach(function (x) {
                item[chaveGrau(x.grau_alerta)] += Number(x.alertas);
            });
            item.total = item.criticos + item.atencao;
            alertasPorDia.push(item);
        }
        var totalCriticos = alertasPorDia.reduce(function (a, x) { return a + x.criticos; }, 0);
        var totalAtencao = alertasPorDia.reduce(function (a, x) { return a + x.atencao; }, 0);

        var diaTop = alertasPorDia.reduce(function (a, x) { return x.total > a.total ? x : a; }, alertasPorDia[0]);
        var diaCrit = alertasPorDia.reduce(function (a, x) { return x.criticos > a.criticos ? x : a; }, alertasPorDia[0]);

        // turno com mais alertas
        var turnoTop = null;
        TURNOS.forEach(function (t) {
            var linha = r[7].find(function (x) { return x.turno === t.chave; });
            var qtd = linha ? Number(linha.alertas) : 0;
            if (qtd > 0 && (!turnoTop || qtd > turnoTop.alertas)) {
                turnoTop = { chave: t.chave, nome: t.nome, alertas: qtd, percentual: pct(qtd, total) };
            }
        });

        // componente com maior tempo de recuperação
        var compTmr = componentes.filter(function (c) { return c.tmr !== null; })
            .sort(function (a, b) { return b.tmr - a.tmr; })[0] || null;

        // servidor com mais alertas
        var srvTop = r[3][0] || null;
        var srvTopAnterior = srvTop ? r[4].find(function (x) { return x.id_servidor === srvTop.id_servidor; }) : null;

        var tabela = montarTabelaServidores(r[3], r[5]);
        var consumo = montarTurnos(r[8]);

        res.status(200).json({
            periodo: {
                rotulo: DIAS_CURTOS[j.inicio.getDay()] + " " + diaMes(j.inicio) + " a " +
                    DIAS_CURTOS[somarDias(j.fim, -1).getDay()] + " " + diaMesAno(somarDias(j.fim, -1)),
                anterior: diaMes(j.anteriorInicio) + " a " + diaMes(somarDias(j.anteriorFim, -1)),
                geradoEm: diaMesAno(j.geracao) + " às " + hora(j.geracao)
            },
            kpis: {
                tmrGeral: tmrGeral,
                tmrGeralAnterior: num(geralAnt.tmr),
                componenteMaiorTmr: compTmr ? { nome: compTmr.nome, tmr: compTmr.tmr } : null,
                servidorMaisAlertas: srvTop ? {
                    hostname: srvTop.hostname, alertas: Number(srvTop.total), percentual: pct(Number(srvTop.total), total),
                    anterior: srvTopAnterior ? Number(srvTopAnterior.total) : 0
                } : null,
                diaMaisAlertas: diaTop.total > 0 ? {
                    diaSemana: diaTop.diaSemana, data: diaTop.dataCurta, alertas: diaTop.total,
                    percentual: pct(diaTop.total, total), criticos: diaTop.criticos
                } : null
            },
            resumo: {
                total: total, criticos: totalCriticos, atencao: totalAtencao,
                turnoMaisAlertas: turnoTop,
                picoCriticos: diaCrit.criticos > 0 ? { diaSemana: diaCrit.diaSemana, data: diaCrit.dataCurta, qtd: diaCrit.criticos } : null
            },
            alertasPorDia: alertasPorDia,
            componentes: componentes,
            tmrServidores: r[3].filter(function (s) { return s.tmr !== null; })
                .map(function (s) { return { hostname: s.hostname, tmr: num(s.tmr), alertas: Number(s.total) }; })
                .sort(function (a, b) { return b.tmr - a.tmr; }),
            servidores: tabela,
            turnos: consumo.turnos,
            turnoMaiorUso: consumo.turnoMaiorUso
        });
    }).catch(function (erro) { responderErro(res, erro); });
}

// ---------- GET /historico/diario/:idEmpresa ----------
function diario(req, res) {
    var idEmpresa = validarEmpresa(req, res);
    if (!idEmpresa) return;

    var j = janelaDiaria(new Date());
    var ini = sqlData(j.inicio), fim = sqlData(j.fim);

    Promise.all([
        historicoModel.porServidor(idEmpresa, ini, fim),
        historicoModel.porServidorComponente(idEmpresa, ini, fim),
        historicoModel.consumoPorTurno(idEmpresa, ini, fim)
    ]).then(function (r) {
        var consumo = montarTurnos(r[2]);
        res.status(200).json({
            periodo: {
                janela: diaMes(j.inicio) + " às " + hora(j.inicio) + " a " + diaMes(j.fim) + " às " + hora(j.fim),
                geradoEm: diaMesAno(j.geracao) + " às " + hora(j.geracao)
            },
            servidores: montarTabelaServidores(r[0], r[1]),
            turnos: consumo.turnos,
            turnoMaiorUso: consumo.turnoMaiorUso
        });
    }).catch(function (erro) { responderErro(res, erro); });
}

module.exports = { semanal, diario, janelaSemanal, janelaDiaria };
