var database = require("../database/config");

// ---------------------------------------------------------------------------
// Dashboard de Análise Histórica (SPOT)
//
// Regras herdadas do restante do projeto (dashboardMaquina.js / servidorModel.js):
//   - componentes: 1 = CPU, 2 = Disco, 3 = RAM (rede não entra nesta análise)
//   - estados: Crítico >= limite | Atenção >= limite - 5 | Normal < limite - 5
//   - alerta.grau_alerta só guarda Crítico ou Atenção
//
// Conceitos desta dashboard (valide com o grupo):
//   - OCORRÊNCIA: alertas consecutivos do mesmo servidor + componente, separados por
//     menos de JANELA_OCORRENCIA_MIN minutos, contam como UMA ocorrência (a primeira).
//     Sem isso, uma sobrecarga de 1h geraria centenas de "alertas" (leitura a cada 5 s).
//   - TEMPO DE RECUPERAÇÃO: minutos entre a ocorrência e a primeira leitura seguinte
//     do mesmo servidor + componente que voltou ao estado Normal (valor < limite - 5).
//     Ocorrências ainda não recuperadas ficam com NULL e não entram na média.
//   - TURNOS: manhã 06h–14h | tarde 14h–22h | madrugada 22h–06h
//
// Dica de performance (rodar uma vez no MySQL):
//   CREATE INDEX idx_leitura_busca ON leitura (fk_configServidor, fk_configComponente, dia_hora);
// ---------------------------------------------------------------------------

var COMPONENTES = "1, 2, 3";
var MARGEM_ATENCAO = 5;
var JANELA_OCORRENCIA_MIN = 10;

function turnoSql(coluna) {
    return `CASE
                WHEN HOUR(${coluna}) >= 6 AND HOUR(${coluna}) < 14 THEN 'manha'
                WHEN HOUR(${coluna}) >= 14 AND HOUR(${coluna}) < 22 THEN 'tarde'
                ELSE 'madrugada'
            END`;
}

// Tabela base: uma linha por ocorrência. Parâmetros: [idEmpresa, inicio, fim]
function baseOcorrencias() {
    return `
        SELECT a.id_alerta, a.grau_alerta, l.dia_hora,
               s.id_servidor, s.hostname, l.fk_configComponente AS id_componente,
               TIMESTAMPDIFF(MINUTE, l.dia_hora, (
                   SELECT MIN(l2.dia_hora) FROM leitura l2
                   WHERE l2.fk_configServidor = l.fk_configServidor
                     AND l2.fk_configComponente = l.fk_configComponente
                     AND l2.dia_hora > l.dia_hora
                     AND l2.valor < cf.limite - ${MARGEM_ATENCAO}
               )) AS min_recuperacao
        FROM alerta a
        JOIN leitura l ON l.id_leitura = a.fk_leitura
        JOIN servidor s ON s.id_servidor = l.fk_configServidor
        JOIN configuracao cf ON cf.fk_componente = l.fk_configComponente
                            AND cf.fk_servidor = l.fk_configServidor
        WHERE s.fk_empresa = ?
          AND l.fk_configComponente IN (${COMPONENTES})
          AND l.dia_hora >= ? AND l.dia_hora < ?
          AND NOT EXISTS (
              SELECT 1 FROM alerta a0
              JOIN leitura l0 ON l0.id_leitura = a0.fk_leitura
              WHERE l0.fk_configServidor = l.fk_configServidor
                AND l0.fk_configComponente = l.fk_configComponente
                AND l0.dia_hora < l.dia_hora
                AND l0.dia_hora >= DATE_SUB(l.dia_hora, INTERVAL ${JANELA_OCORRENCIA_MIN} MINUTE)
          )
    `;
}

// Total de ocorrências e tempo médio de recuperação (todos os componentes/servidores)
function geral(idEmpresa, inicio, fim) {
    var instrucaoSql = `
        SELECT COUNT(*) AS total, ROUND(AVG(min_recuperacao)) AS tmr
        FROM (${baseOcorrencias()}) o;
    `;
    return database.executar(instrucaoSql, [idEmpresa, inicio, fim]);
}

function porComponente(idEmpresa, inicio, fim) {
    var instrucaoSql = `
        SELECT id_componente, COUNT(*) AS alertas, ROUND(AVG(min_recuperacao)) AS tmr
        FROM (${baseOcorrencias()}) o
        GROUP BY id_componente;
    `;
    return database.executar(instrucaoSql, [idEmpresa, inicio, fim]);
}

function porServidor(idEmpresa, inicio, fim) {
    var instrucaoSql = `
        SELECT id_servidor, hostname, COUNT(*) AS total, ROUND(AVG(min_recuperacao)) AS tmr
        FROM (${baseOcorrencias()}) o
        GROUP BY id_servidor, hostname
        ORDER BY total DESC, hostname;
    `;
    return database.executar(instrucaoSql, [idEmpresa, inicio, fim]);
}

function porServidorComponente(idEmpresa, inicio, fim) {
    var instrucaoSql = `
        SELECT id_servidor, id_componente, COUNT(*) AS alertas
        FROM (${baseOcorrencias()}) o
        GROUP BY id_servidor, id_componente;
    `;
    return database.executar(instrucaoSql, [idEmpresa, inicio, fim]);
}

function porDia(idEmpresa, inicio, fim) {
    var instrucaoSql = `
        SELECT DATE_FORMAT(dia_hora, '%Y-%m-%d') AS dia, grau_alerta, COUNT(*) AS alertas
        FROM (${baseOcorrencias()}) o
        GROUP BY dia, grau_alerta;
    `;
    return database.executar(instrucaoSql, [idEmpresa, inicio, fim]);
}

function porTurno(idEmpresa, inicio, fim) {
    var instrucaoSql = `
        SELECT ${turnoSql("dia_hora")} AS turno, COUNT(*) AS alertas
        FROM (${baseOcorrencias()}) o
        GROUP BY turno;
    `;
    return database.executar(instrucaoSql, [idEmpresa, inicio, fim]);
}

// Consumo médio (%) por turno e componente, usando TODAS as leituras do período
function consumoPorTurno(idEmpresa, inicio, fim) {
    var instrucaoSql = `
        SELECT ${turnoSql("l.dia_hora")} AS turno, l.fk_configComponente AS id_componente,
               ROUND(AVG(l.valor), 1) AS media
        FROM leitura l
        JOIN servidor s ON s.id_servidor = l.fk_configServidor
        WHERE s.fk_empresa = ?
          AND l.fk_configComponente IN (${COMPONENTES})
          AND l.dia_hora >= ? AND l.dia_hora < ?
        GROUP BY turno, l.fk_configComponente;
    `;
    return database.executar(instrucaoSql, [idEmpresa, inicio, fim]);
}

module.exports = {
    geral,
    porComponente,
    porServidor,
    porServidorComponente,
    porDia,
    porTurno,
    consumoPorTurno
};
