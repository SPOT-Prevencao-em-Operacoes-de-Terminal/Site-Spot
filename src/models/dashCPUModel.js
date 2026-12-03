var database = require("../database/config");

const ID_COMPONENTE_QTD_CORES = 20;
const ID_COMPONENTE_IOWAIT = 21;
const ID_COMPONENTE_LOAD_1M = 22;
const ID_COMPONENTE_BASE_CORE = 50;

/**
 * Busca a quantidade de núcleos lógicos registrada para o servidor (componente ID 20).
 * @param {number} idServidor
 * @returns {Promise<Array>}
 */
function buscarQuantidadeCores(idServidor) {
    var instrucaoSql = `
        SELECT valor, dia_hora
        FROM leitura
        WHERE fk_configComponente = ${ID_COMPONENTE_QTD_CORES}
          AND fk_configServidor = ${Number(idServidor)}
        ORDER BY dia_hora DESC, id_leitura DESC
        LIMIT 1;
    `;

    console.log("Executando a instrução SQL (qtd cores): \n" + instrucaoSql);
    return database.executar(instrucaoSql);
}

/**
 * Busca a leitura mais recente de utilização (%) para cada núcleo lógico do servidor,
 * percorrendo dinamicamente de 0 até (qtdCores - 1) a partir do componente base 50.
 * @param {number} idServidor
 * @param {number} qtdCores
 * @returns {Promise<Array<{core: number, id_componente: number, valor: number|null, dia_hora: string|null}>>}
 */
async function buscarUsoPorCore(idServidor, qtdCores) {
    var leiturasCores = [];
    var servidorId = Number(idServidor);
    var totalCores = Number(qtdCores);

    for (var i = 0; i < totalCores; i++) {
        var idComponenteCore = ID_COMPONENTE_BASE_CORE + i;

        var instrucaoSql = `
            SELECT valor, dia_hora
            FROM leitura
            WHERE fk_configComponente = ${idComponenteCore}
              AND fk_configServidor = ${servidorId}
            ORDER BY dia_hora DESC, id_leitura DESC
            LIMIT 1;
        `;

        console.log(`Executando a instrução SQL (Core ${i} - Comp ${idComponenteCore}): \n` + instrucaoSql);
        var resultado = await database.executar(instrucaoSql);

        if (resultado.length > 0) {
            leiturasCores.push({
                core: i,
                id_componente: idComponenteCore,
                valor: Number(resultado[0].valor),
                dia_hora: resultado[0].dia_hora
            });
        } else {
            leiturasCores.push({
                core: i,
                id_componente: idComponenteCore,
                valor: null,
                dia_hora: null
            });
        }
    }

    return leiturasCores;
}

/**
 * Busca a leitura mais recente de IOWait (componente ID 21) e o limite configurado
 * para o servidor informado.
 * @param {number} idServidor
 * @returns {Promise<Array<{iowait: number, limite_critico: number, dia_hora: string}>>}
 */
function buscarIowait(idServidor) {
    var instrucaoSql = `
        SELECT
            l.valor AS iowait,
            c.limite AS limite_critico,
            l.dia_hora
        FROM leitura l
        INNER JOIN configuracao c
            ON c.fk_componente = l.fk_configComponente
           AND c.fk_servidor = l.fk_configServidor
        WHERE l.fk_configComponente = ?
          AND l.fk_configServidor = ?
        ORDER BY l.dia_hora DESC, l.id_leitura DESC
        LIMIT 1;
    `;

    console.log("Executando a instrução SQL (IOWait): \n" + instrucaoSql);
    return database.executar(instrucaoSql, [ID_COMPONENTE_IOWAIT, Number(idServidor)]);
}

/**
 * Busca a leitura mais recente de Load Average (componente ID 22) para o servidor.
 * @param {number} idServidor
 * @returns {Promise<Array<{valor: number, dia_hora: string}>>}
 */
function buscarLoadAtual(idServidor) {
    var instrucaoSql = `
        SELECT valor, dia_hora
        FROM leitura
        WHERE fk_configComponente = ?
          AND fk_configServidor = ?
        ORDER BY dia_hora DESC, id_leitura DESC
        LIMIT 1;
    `;

    console.log("Executando a instrução SQL (Load atual): \n" + instrucaoSql);
    return database.executar(instrucaoSql, [ID_COMPONENTE_LOAD_1M, Number(idServidor)]);
}

/**
 * Busca a leitura histórica de Load Average (componente ID 22) mais próxima
 * de `minutosAtras` minutos atrás (anterior ou igual ao horário de referência).
 * Caso não exista leitura tão antiga, retorna o registro mais antigo disponível.
 * @param {number} idServidor
 * @param {number} minutosAtras
 * @returns {Promise<Array<{valor: number, dia_hora: string}>>}
 */
async function buscarLoadHistorico(idServidor, minutosAtras) {
    var servidorId = Number(idServidor);
    var instrucaoHistorico = `
        SELECT valor, dia_hora
        FROM leitura
        WHERE fk_configComponente = ?
          AND fk_configServidor = ?
          AND dia_hora <= DATE_SUB(NOW(), INTERVAL ? MINUTE)
        ORDER BY dia_hora DESC, id_leitura DESC
        LIMIT 1;
    `;

    console.log(`Executando a instrução SQL (Load ${minutosAtras}m): \n` + instrucaoHistorico);
    var resultado = await database.executar(instrucaoHistorico, [
        ID_COMPONENTE_LOAD_1M,
        servidorId,
        Number(minutosAtras)
    ]);

    if (resultado.length > 0) {
        return resultado;
    }

    var instrucaoFallback = `
        SELECT valor, dia_hora
        FROM leitura
        WHERE fk_configComponente = ?
          AND fk_configServidor = ?
        ORDER BY dia_hora ASC, id_leitura ASC
        LIMIT 1;
    `;

    console.log(`Executando a instrução SQL (Fallback Load ${minutosAtras}m): \n` + instrucaoFallback);
    return database.executar(instrucaoFallback, [ID_COMPONENTE_LOAD_1M, servidorId]);
}

function buscarLoad5Min(idServidor) {
    return buscarLoadHistorico(idServidor, 5);
}

function buscarLoad15Min(idServidor) {
    return buscarLoadHistorico(idServidor, 15);
}

/**
 * Busca o histórico dos últimos 15 minutos de Load Average (componente ID 22),
 * agrupado de 1 em 1 minuto em ordem cronológica, com referências de 5m e 15m atrás
 * (usando fallback para o registro mais antigo quando não houver histórico suficiente).
 * @param {number} idServidor
 * @returns {Promise<Array<{horario: string, dia_hora: Date, load_1: number, load_5: number, load_15: number}>>}
 */
async function buscarHistoricoLoad15Min(idServidor) {
    var servidorId = Number(idServidor);

    var sqlRecentes = `
        SELECT valor, dia_hora
        FROM leitura
        WHERE fk_configComponente = ?
          AND fk_configServidor = ?
          AND dia_hora >= DATE_SUB(NOW(), INTERVAL 35 MINUTE)
        ORDER BY dia_hora ASC, id_leitura ASC;
    `;

    var sqlMaisAntigo = `
        SELECT valor, dia_hora
        FROM leitura
        WHERE fk_configComponente = ?
          AND fk_configServidor = ?
        ORDER BY dia_hora ASC, id_leitura ASC
        LIMIT 1;
    `;

    var [leiturasRecentes, resMaisAntigo] = await Promise.all([
        database.executar(sqlRecentes, [ID_COMPONENTE_LOAD_1M, servidorId]),
        database.executar(sqlMaisAntigo, [ID_COMPONENTE_LOAD_1M, servidorId])
    ]);

    if (leiturasRecentes.length === 0) {
        return [];
    }

    var maisAntigo = resMaisAntigo.length > 0 ? resMaisAntigo[0] : leiturasRecentes[0];
    var limite15Min = Date.now() - 15 * 60 * 1000;
    var porMinuto = new Map();

    for (var i = 0; i < leiturasRecentes.length; i++) {
        var item = leiturasRecentes[i];
        var dt = new Date(item.dia_hora);
        if (dt.getTime() < limite15Min) continue;

        var hh = String(dt.getHours()).padStart(2, "0");
        var mm = String(dt.getMinutes()).padStart(2, "0");
        var chave = hh + ":" + mm;
        porMinuto.set(chave, item);
    }

    var pontosMinuto = Array.from(porMinuto.entries()).slice(-15);

    function buscarValorAnterior(targetMs) {
        var encontrado = null;
        for (var j = leiturasRecentes.length - 1; j >= 0; j--) {
            var t = new Date(leiturasRecentes[j].dia_hora).getTime();
            if (t <= targetMs) {
                encontrado = leiturasRecentes[j];
                break;
            }
        }
        return encontrado ? Number(encontrado.valor) : Number(maisAntigo.valor);
    }

    return pontosMinuto.map(function (entry) {
        var horario = entry[0];
        var leituraAtual = entry[1];
        var msAtual = new Date(leituraAtual.dia_hora).getTime();

        return {
            horario: horario,
            dia_hora: leituraAtual.dia_hora,
            load_1: Number(leituraAtual.valor),
            load_5: buscarValorAnterior(msAtual - 5 * 60 * 1000),
            load_15: buscarValorAnterior(msAtual - 15 * 60 * 1000)
        };
    });
}

module.exports = {
    buscarQuantidadeCores,
    buscarUsoPorCore,
    buscarIowait,
    buscarLoadAtual,
    buscarLoad5Min,
    buscarLoad15Min,
    buscarHistoricoLoad15Min
};
