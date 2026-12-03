
var database = require("../database/config");

function buscarLeiturasTempoReal(idServidor, idsComponentes) {
    var filtroComponente = Array.isArray(idsComponentes) && idsComponentes.length
        ? `AND fk_configComponente IN (${idsComponentes.map(Number).join(", ")})`
        : "";

    var instrucaoSql = `
        SELECT l.fk_configComponente AS id_componente,
               c.nome, c.unidade_medida, l.valor, cf.limite,
               DATE_FORMAT(l.dia_hora, '%H:%i:%s') AS momento
        FROM leitura l
        JOIN componente c ON c.id_componente = l.fk_configComponente
        LEFT JOIN configuracao cf ON cf.fk_componente = l.fk_configComponente
                                 AND cf.fk_servidor = l.fk_configServidor
        WHERE l.id_leitura IN (
            SELECT MAX(id_leitura) FROM leitura
            WHERE fk_configServidor = ?
              ${filtroComponente}
            GROUP BY fk_configComponente
        );
    `;
    return database.executar(instrucaoSql, [idServidor]);
}

// Última leitura de cada componente do servidor (KPIs e polling), já com o limite
function buscarTempoReal(idServidor) {
    return buscarLeiturasTempoReal(idServidor, null);
}

// Última leitura apenas dos componentes de memória RAM (3, 7, 8, 9, 10, 11, 12)
function buscarTempoRealRam(idServidor, idsComponentes) {
    return buscarLeiturasTempoReal(idServidor, idsComponentes);
}

// Metadados (nome e unidade_medida) dos componentes solicitados
function buscarComponentesPorIds(idsComponentes) {
    var idsSql = idsComponentes.map(Number).join(", ");
    var instrucaoSql = `
        SELECT id_componente, nome, unidade_medida
        FROM componente
        WHERE id_componente IN (${idsSql});
    `;
    return database.executar(instrucaoSql);
}

// Últimas N leituras de UM componente (gráfico). Vem do mais novo para o mais antigo.
function buscarUltimas(idServidor, idComponente, limite) {
    var instrucaoSql = `
        SELECT valor, DATE_FORMAT(dia_hora, '%H:%i:%s') AS momento
        FROM leitura
        WHERE fk_configServidor = ? AND fk_configComponente = ?
        ORDER BY id_leitura DESC
        LIMIT ${Number(limite)};
    `;
    return database.executar(instrucaoSql, [idServidor, idComponente]);
}

module.exports = {
    buscarTempoReal,
    buscarTempoRealRam,
    buscarComponentesPorIds,
    buscarUltimas
};
 