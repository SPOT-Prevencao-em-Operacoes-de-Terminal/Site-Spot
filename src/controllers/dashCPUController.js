var dashCPUModel = require("../models/dashCPUModel");

/**
 * Obtém a quantidade dinâmica de núcleos do servidor e o percentual
 * de utilização mais recente de cada core lógico.
 */
async function obterUsoPorCore(req, res) {
    var idServidor = Number(req.params.idServidor);

    if (!Number.isInteger(idServidor) || idServidor <= 0) {
        return res.status(400).json({
            erro: "O parâmetro idServidor deve ser um número inteiro positivo."
        });
    }

    try {
        var resultadoQtd = await dashCPUModel.buscarQuantidadeCores(idServidor);

        if (resultadoQtd.length === 0) {
            return res.status(404).json({
                erro: "Quantidade de núcleos não encontrada para este servidor."
            });
        }

        var qtdCores = Number(resultadoQtd[0].valor);

        if (!Number.isInteger(qtdCores) || qtdCores <= 0) {
            return res.status(422).json({
                erro: "Quantidade de núcleos registrada é inválida."
            });
        }

        var detalhesCores = await dashCPUModel.buscarUsoPorCore(idServidor, qtdCores);
        var cpuPerCore = detalhesCores.map(function (item) {
            return item.valor;
        });

        return res.status(200).json({
            idServidor: idServidor,
            cores: qtdCores,
            cpu_per_core: cpuPerCore,
            detalhes_cores: detalhesCores
        });
    } catch (erro) {
        console.log("Houve um erro ao buscar o uso individual por core:", erro.sqlMessage || erro);
        return res.status(500).json({
            erro: erro.sqlMessage || "Erro interno ao consultar dados de CPU."
        });
    }
}

/**
 * Obtém a leitura mais recente de IOWait e o limite crítico configurado para o servidor.
 */
async function obterIowait(req, res) {
    var idServidor = Number(req.params.idServidor);

    if (!Number.isInteger(idServidor) || idServidor <= 0) {
        return res.status(400).json({
            erro: "O parâmetro idServidor deve ser um número inteiro positivo."
        });
    }

    try {
        var resultado = await dashCPUModel.buscarIowait(idServidor);

        if (resultado.length === 0) {
            return res.status(404).json({
                erro: "Nenhuma leitura de IOWait encontrada para este servidor."
            });
        }

        var registro = resultado[0];
        var iowait = Number(registro.iowait);
        var limiteCritico = registro.limite_critico !== null && registro.limite_critico !== undefined
            ? Number(registro.limite_critico)
            : 15.0;

        if (Number.isNaN(iowait)) {
            return res.status(422).json({
                erro: "Valor de IOWait registrado é inválido."
            });
        }

        return res.status(200).json({
            idServidor: idServidor,
            iowait: iowait,
            limite_critico: limiteCritico,
            dia_hora: registro.dia_hora
        });
    } catch (erro) {
        console.log("Houve um erro ao buscar o IOWait:", erro.sqlMessage || erro);
        return res.status(500).json({
            erro: erro.sqlMessage || "Erro interno ao consultar IOWait."
        });
    }
}

/**
 * Obtém Load Average atual (1m), históricos (5m e 15m) a partir do componente 22
 * e a quantidade de núcleos lógicos (componente 20) para o servidor.
 */
async function obterLoadAverage(req, res) {
    var idServidor = Number(req.params.idServidor);

    if (!Number.isInteger(idServidor) || idServidor <= 0) {
        return res.status(400).json({
            erro: "O parâmetro idServidor deve ser um número inteiro positivo."
        });
    }

    try {
        var [resAtual, res5, res15, resNucleos] = await Promise.all([
            dashCPUModel.buscarLoadAtual(idServidor),
            dashCPUModel.buscarLoad5Min(idServidor),
            dashCPUModel.buscarLoad15Min(idServidor),
            dashCPUModel.buscarQuantidadeCores(idServidor)
        ]);

        if (resAtual.length === 0) {
            return res.status(404).json({
                erro: "Nenhuma leitura de Load Average encontrada para este servidor."
            });
        }

        if (resNucleos.length === 0) {
            return res.status(404).json({
                erro: "Quantidade de núcleos não encontrada para este servidor."
            });
        }

        var load1 = Number(resAtual[0].valor);
        var load5 = res5.length > 0 ? Number(res5[0].valor) : null;
        var load15 = res15.length > 0 ? Number(res15[0].valor) : null;
        var nucleos = Number(resNucleos[0].valor);

        if (Number.isNaN(load1) || !Number.isInteger(nucleos) || nucleos <= 0) {
            return res.status(422).json({
                erro: "Valores de Load Average ou núcleos registrados são inválidos."
            });
        }

        return res.status(200).json({
            idServidor: idServidor,
            load_1: load1,
            load_5: load5,
            load_15: load15,
            nucleos: nucleos,
            dia_hora_atual: resAtual[0].dia_hora,
            dia_hora_5: res5.length > 0 ? res5[0].dia_hora : null,
            dia_hora_15: res15.length > 0 ? res15[0].dia_hora : null
        });
    } catch (erro) {
        console.log("Houve um erro ao buscar o Load Average:", erro.sqlMessage || erro);
        return res.status(500).json({
            erro: erro.sqlMessage || "Erro interno ao consultar Load Average."
        });
    }
}

/**
 * Obtém o histórico dos últimos 15 minutos de Load Average (componente 22)
 * e a quantidade de núcleos lógicos (componente 20) para preenchimento inicial do gráfico.
 */
async function obterHistoricoLoadAverage(req, res) {
    var idServidor = Number(req.params.idServidor);

    if (!Number.isInteger(idServidor) || idServidor <= 0) {
        return res.status(400).json({
            erro: "O parâmetro idServidor deve ser um número inteiro positivo."
        });
    }

    try {
        var [historico, resNucleos] = await Promise.all([
            dashCPUModel.buscarHistoricoLoad15Min(idServidor),
            dashCPUModel.buscarQuantidadeCores(idServidor)
        ]);

        if (historico.length === 0) {
            return res.status(404).json({
                erro: "Nenhum histórico de Load Average encontrado para este servidor."
            });
        }

        if (resNucleos.length === 0) {
            return res.status(404).json({
                erro: "Quantidade de núcleos não encontrada para este servidor."
            });
        }

        var nucleos = Number(resNucleos[0].valor);
        if (!Number.isInteger(nucleos) || nucleos <= 0) {
            return res.status(422).json({
                erro: "Quantidade de núcleos registrada é inválida."
            });
        }

        return res.status(200).json({
            idServidor: idServidor,
            nucleos: nucleos,
            historico: historico
        });
    } catch (erro) {
        console.log("Houve um erro ao buscar o histórico de Load Average:", erro.sqlMessage || erro);
        return res.status(500).json({
            erro: erro.sqlMessage || "Erro interno ao consultar histórico de Load Average."
        });
    }
}

module.exports = {
    obterUsoPorCore,
    obterIowait,
    obterLoadAverage,
    obterHistoricoLoadAverage
};
