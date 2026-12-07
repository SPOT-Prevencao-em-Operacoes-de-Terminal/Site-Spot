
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

//---- adicionando
function buscarTempoRealRedePorNomes(idServidor, nomes) {
    if (!Array.isArray(nomes) || nomes.length === 0) {
        return Promise.resolve([]);
    }

    var placeholders = nomes.map(function () {
        return "?";
    }).join(", ");

    var instrucaoSql = `
        SELECT l.fk_configComponente AS id_componente,
               c.nome,
               c.unidade_medida,
               l.valor,
               cf.limite,
               DATE_FORMAT(l.dia_hora, '%H:%i:%s') AS momento
        FROM leitura l
        JOIN componente c
          ON c.id_componente = l.fk_configComponente
        LEFT JOIN configuracao cf
          ON cf.fk_componente = l.fk_configComponente
         AND cf.fk_servidor = l.fk_configServidor
        WHERE l.id_leitura IN (
            SELECT MAX(l2.id_leitura)
            FROM leitura l2
            JOIN componente c2
              ON c2.id_componente = l2.fk_configComponente
            WHERE l2.fk_configServidor = ?
              AND c2.nome IN (${placeholders})
            GROUP BY l2.fk_configComponente
        );
    `;

    return database.executar(instrucaoSql, [idServidor].concat(nomes));
}
//----------
function buscarComponentesPorNomes(nomes) {
    if (!Array.isArray(nomes) || nomes.length === 0) {
        return Promise.resolve([]);
    }

    var placeholders = nomes.map(function () {
        return "?";
    }).join(", ");

    var instrucaoSql = `
        SELECT id_componente, nome, unidade_medida
        FROM componente
        WHERE nome IN (${placeholders});
    `;

    return database.executar(instrucaoSql, nomes);
}
//----------------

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

// Histórico de Rede mantém a data completa para ordenar séries que cruzam a meia-noite.
function buscarUltimasRede(idServidor, idComponente, limite) {
    var instrucaoSql = `
        SELECT valor, DATE_FORMAT(dia_hora, '%Y-%m-%d %H:%i:%s') AS momento
        FROM leitura
        WHERE fk_configServidor = ? AND fk_configComponente = ?
        ORDER BY dia_hora DESC, id_leitura DESC
        LIMIT ${Number(limite)};
    `;
    return database.executar(instrucaoSql, [idServidor, idComponente]);
}

module.exports = {
    buscarTempoReal,
    buscarTempoRealRam,
    buscarComponentesPorIds,
    buscarUltimas,
    buscarUltimasRede,
    buscarTempoRealRedePorNomes,    //--acresentando rede
    buscarComponentesPorNomes,    //--acresentando rede

};

