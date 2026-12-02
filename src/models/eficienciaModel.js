var database = require("../database/config");

// Média, pico e % de leituras acima do limite, por servidor e componente.
function resumo(idEmpresa, dias) {
    var instrucao = `
        SELECT s.id_servidor,
               s.hostname,
               c.nome AS componente,
               cf.limite AS limite,
               AVG(l.valor) AS media,
               MAX(l.valor) AS pico,
               100 * AVG(l.valor >= cf.limite) AS pct_acima_limite
        FROM leitura l
        JOIN configuracao cf ON cf.fk_componente = l.fk_configComponente
                            AND cf.fk_servidor   = l.fk_configServidor
        JOIN servidor s ON s.id_servidor = l.fk_configServidor
        JOIN componente c ON c.id_componente = l.fk_configComponente
        WHERE s.fk_empresa = ${Number(idEmpresa)}
          AND l.dia_hora >= NOW() - INTERVAL ${Number(dias)} DAY
        GROUP BY s.id_servidor, s.hostname, c.nome, cf.limite;
    `;
    return database.executar(instrucao);
}

// idServidor opcional: ausente mantém o perfil agregado da frota.
function carga(idEmpresa, dias, recurso, idServidor) {
    var padroes = { cpu: 'CPU%', ram: 'Mem%', disco: 'Disco%', rede: 'Rede%' };
    var padrao = padroes[recurso];
    if (!padrao) return Promise.reject({ sqlMessage: 'Recurso inválido' });

    var filtroServidor = '';
    if (idServidor !== undefined && idServidor !== null && idServidor !== '') {
        var idServidorNum = Number(idServidor);
        if (!Number.isInteger(idServidorNum) || idServidorNum <= 0) {
            return Promise.reject({ sqlMessage: 'Servidor inválido' });
        }
        filtroServidor = ` AND s.id_servidor = ${idServidorNum}`;
    }

    var instrucao = `
        SELECT DAYOFWEEK(l.dia_hora) AS dia_semana,
               HOUR(l.dia_hora) AS hora,
               AVG(CASE WHEN c.nome LIKE 'Rede%' THEN l.valor / cf.limite * 100 ELSE l.valor END) AS media,
               COUNT(*) AS leituras
        FROM leitura l
        JOIN configuracao cf ON cf.fk_componente = l.fk_configComponente
                            AND cf.fk_servidor   = l.fk_configServidor
        JOIN servidor s ON s.id_servidor = l.fk_configServidor
        JOIN componente c ON c.id_componente = l.fk_configComponente
        WHERE s.fk_empresa = ${Number(idEmpresa)}
          AND c.nome LIKE '${padrao}'
          AND l.dia_hora >= NOW() - INTERVAL ${Number(dias)} DAY
          ${filtroServidor}
        GROUP BY DAYOFWEEK(l.dia_hora), HOUR(l.dia_hora);
    `;
    return database.executar(instrucao);
}

module.exports = { resumo, carga };
