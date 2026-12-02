var database = require("../database/config");

// Metadados do relatório semanal mais recente da empresa (sem trazer o PDF).
// As datas já voltam formatadas pelo MySQL para evitar problema de fuso no Node.
function buscarUltimo(idEmpresa) {
    var instrucaoSql = `
        SELECT id_relatorio, nome_arquivo,
               DATE_FORMAT(gerado_em, '%d/%m/%Y às %Hh%i') AS gerado_em,
               DATE_FORMAT(periodo_inicio, '%d/%m/%Y') AS periodo_inicio,
               DATE_FORMAT(DATE_SUB(periodo_fim, INTERVAL 1 DAY), '%d/%m/%Y') AS periodo_fim,
               enviado_em IS NOT NULL AS enviado
        FROM relatorio
        WHERE fk_empresa = ? AND tipo = 'semanal'
        ORDER BY periodo_inicio DESC
        LIMIT 1;
    `;
    return database.executar(instrucaoSql, [idEmpresa]);
}

// O PDF em si (coluna BLOB) do relatório semanal mais recente da empresa.
function buscarArquivo(idEmpresa) {
    var instrucaoSql = `
        SELECT nome_arquivo, arquivo
        FROM relatorio
        WHERE fk_empresa = ? AND tipo = 'semanal'
        ORDER BY periodo_inicio DESC
        LIMIT 1;
    `;
    return database.executar(instrucaoSql, [idEmpresa]);
}

module.exports = { buscarUltimo, buscarArquivo };
