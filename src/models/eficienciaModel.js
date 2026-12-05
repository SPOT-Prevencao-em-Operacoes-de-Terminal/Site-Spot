var database = require("../database/config");

function resumo(idEmpresa, dias) {
    var instrucao = `
        SELECT s.id_servidor,
               s.hostname,
               NULL AS tipo_origem,
               c.id_componente,
               c.nome AS componente,
               MAX(l.dia_hora) AS ultima_leitura,
               CASE WHEN c.nome LIKE 'Rede%' THEN 'MiB/s' ELSE c.unidade_medida END AS unidade_medida,
               cf.limite AS limite_operacional,
               AVG(l.valor) AS media,
               MAX(l.valor) AS pico,
               COUNT(l.valor) AS total_leituras,
               SUM(CASE WHEN l.valor IS NOT NULL AND l.valor >= cf.limite THEN 1 ELSE 0 END) AS leituras_acima_limite,
               100 * AVG(l.valor >= cf.limite) AS pct_acima_limite,
               COUNT(DISTINCT DATE(l.dia_hora)) AS dias_com_leitura,
               COUNT(DISTINCT CASE WHEN l.valor >= cf.limite THEN DATE(l.dia_hora) END) AS dias_com_excedencia,
               cap.capacidade_fisica AS capacidade_fisica,
               cap.unidade_capacidade AS unidade_capacidade,
               cap.identificador_capacidade AS identificador_capacidade
        FROM leitura l
        JOIN configuracao cf ON cf.fk_componente = l.fk_configComponente
                            AND cf.fk_servidor = l.fk_configServidor
        JOIN servidor s ON s.id_servidor = l.fk_configServidor
        JOIN componente c ON c.id_componente = l.fk_configComponente
        LEFT JOIN capacidade_servidor_componente cap
               ON cap.fk_servidor = s.id_servidor
              AND cap.fk_componente = c.id_componente
        WHERE s.fk_empresa = ${Number(idEmpresa)}
          AND l.dia_hora >= NOW() - INTERVAL ${Number(dias)} DAY
          AND (c.id_componente IN (1, 2, 3) OR c.nome LIKE 'Rede%')
        GROUP BY s.id_servidor, s.hostname,
                 c.id_componente, c.nome, CASE WHEN c.nome LIKE 'Rede%' THEN 'MiB/s' ELSE c.unidade_medida END, cf.limite,
                 cap.capacidade_fisica, cap.unidade_capacidade, cap.identificador_capacidade
        ORDER BY s.hostname, c.id_componente;
    `;
    return database.executar(instrucao);
}

// Perfil por dia da semana/hora do servidor. O agrupamento mede recorrência
// por amostras e por dias; não infere a duração de um evento.
function carga(idEmpresa, dias, recurso, idServidor) {
    var filtros = {
        cpu: "c.id_componente = 1",
        ram: "c.id_componente = 3",
        disco: "c.id_componente = 2",
        rede: "c.nome LIKE 'Rede%'"
    };
    var filtroComponente = filtros[recurso];
    if (!filtroComponente) return Promise.reject({ sqlMessage: "Componente inválido" });

    var filtroServidor = idServidor ? `AND s.id_servidor = ${Number(idServidor)}` : "";
    var instrucao = `
        SELECT DAYOFWEEK(l.dia_hora) AS dia_semana,
               HOUR(l.dia_hora) AS hora,
               c.id_componente,
               c.nome AS componente,
               CASE WHEN c.nome LIKE 'Rede%' THEN 'MiB/s' ELSE c.unidade_medida END AS unidade_medida,
               cf.limite AS limite_operacional,
               AVG(l.valor) AS media,
               MAX(l.valor) AS pico,
               COUNT(*) AS total_leituras,
               SUM(l.valor >= cf.limite) AS leituras_acima_limite,
               100 * AVG(l.valor >= cf.limite) AS pct_acima_limite,
               COUNT(DISTINCT DATE(l.dia_hora)) AS dias_com_leitura,
               COUNT(DISTINCT CASE WHEN l.valor >= cf.limite THEN DATE(l.dia_hora) END) AS dias_com_excedencia
        FROM leitura l
        JOIN configuracao cf ON cf.fk_componente = l.fk_configComponente
                            AND cf.fk_servidor = l.fk_configServidor
        JOIN servidor s ON s.id_servidor = l.fk_configServidor
        JOIN componente c ON c.id_componente = l.fk_configComponente
        WHERE s.fk_empresa = ${Number(idEmpresa)}
          ${filtroServidor}
          AND ${filtroComponente}
          AND l.dia_hora >= NOW() - INTERVAL ${Number(dias)} DAY
        GROUP BY DAYOFWEEK(l.dia_hora), HOUR(l.dia_hora),
                 c.id_componente, c.nome, CASE WHEN c.nome LIKE 'Rede%' THEN 'MiB/s' ELSE c.unidade_medida END, cf.limite
        ORDER BY dia_semana, hora;
    `;
    return database.executar(instrucao);
}

// Série diária para estimar tendência de consumo. A regressão é aplicada no
// front-end aos valores observados; a API não extrapola nem prevê falhas.
function tendencia(idEmpresa, dias, recurso, idServidor) {
    var filtros = {
        cpu: "c.id_componente = 1",
        ram: "c.id_componente = 3",
        disco: "c.id_componente = 2",
        rede: "c.nome LIKE 'Rede%'"
    };
    var filtroComponente = filtros[recurso];
    if (!filtroComponente) return Promise.reject({ sqlMessage: "Componente inválido" });

    var instrucao = `
        SELECT DATE_FORMAT(DATE(l.dia_hora), '%Y-%m-%d') AS dia,
               s.id_servidor,
               s.hostname,
               NULL AS tipo_origem,
               c.id_componente,
               c.nome AS componente,
               CASE WHEN c.nome LIKE 'Rede%' THEN 'MiB/s' ELSE c.unidade_medida END AS unidade_medida,
               cf.limite AS limite_operacional,
               AVG(l.valor) AS media_diaria,
               MAX(l.valor) AS pico_diario,
               COUNT(*) AS total_leituras
        FROM leitura l
        JOIN configuracao cf ON cf.fk_componente = l.fk_configComponente
                            AND cf.fk_servidor = l.fk_configServidor
        JOIN servidor s ON s.id_servidor = l.fk_configServidor
        JOIN componente c ON c.id_componente = l.fk_configComponente
        WHERE s.fk_empresa = ${Number(idEmpresa)}
          AND s.id_servidor = ${Number(idServidor)}
          AND ${filtroComponente}
          AND l.dia_hora >= NOW() - INTERVAL ${Number(dias)} DAY
        GROUP BY DATE_FORMAT(DATE(l.dia_hora), '%Y-%m-%d'), s.id_servidor, s.hostname,
                 c.id_componente, c.nome,
                 CASE WHEN c.nome LIKE 'Rede%' THEN 'MiB/s' ELSE c.unidade_medida END,
                 cf.limite
        ORDER BY dia;
    `;
    return database.executar(instrucao);
}

module.exports = { resumo, carga, tendencia };
