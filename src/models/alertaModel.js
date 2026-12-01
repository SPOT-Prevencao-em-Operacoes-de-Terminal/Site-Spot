
var database = require("../database/config");

function listarAlertas(idServidor, limite, idsComponentes) {
    var filtroComponente = Array.isArray(idsComponentes) && idsComponentes.length
        ? `AND l.fk_configComponente IN (${idsComponentes.map(Number).join(", ")})`
        : "";

    var instrucaoSql = `
        SELECT a.id_alerta, a.grau_alerta, l.fk_configComponente AS id_componente,
               c.nome AS componente, c.unidade_medida,
               l.valor, cf.limite,
               DATE_FORMAT(l.dia_hora, '%d/%m %H:%i:%s') AS momento,
               TIMESTAMPDIFF(SECOND, l.dia_hora, NOW()) AS segundos_atras
        FROM alerta a
        JOIN leitura l ON l.id_leitura = a.fk_leitura
        JOIN componente c ON c.id_componente = l.fk_configComponente
        LEFT JOIN configuracao cf ON cf.fk_componente = l.fk_configComponente
                                 AND cf.fk_servidor = l.fk_configServidor
        WHERE l.fk_configServidor = ?
          ${filtroComponente}
        ORDER BY a.id_alerta DESC
        LIMIT ${Number(limite)};
    `;
    return database.executar(instrucaoSql, [idServidor]);
}

function listarPorServidor(idServidor, limite) {
    return listarAlertas(idServidor, limite, null);
}

function listarRamPorServidor(idServidor, limite, idsComponentes) {
    return listarAlertas(idServidor, limite, idsComponentes);
}

module.exports = { listarPorServidor, listarRamPorServidor };
 