var alertaModel = require("../models/alertaModel");

var IDS_COMPONENTES_RAM = [3, 7, 8, 9, 10, 11, 12];

function listarPorServidor(req, res) {
    var idServidor = Number(req.params.idServidor);
    if (!Number.isInteger(idServidor) || idServidor <= 0) {
        return res.status(400).json({ mensagem: "Servidor inválido." });
    }

    var limite = Math.min(Math.max(Number(req.query.limite) || 50, 1), 200);

    alertaModel.listarPorServidor(idServidor, limite)
        .then(function (resultado) { res.status(200).json(resultado); })
        .catch(function (erro) {
            console.log("Erro ao listar alertas:", erro);
            res.status(500).json({ mensagem: "Não foi possível listar os alertas." });
        });
}

function listarRamPorServidor(req, res) {
    var idServidor = Number(req.params.idServidor);
    if (!Number.isInteger(idServidor) || idServidor <= 0) {
        return res.status(400).json({ mensagem: "Servidor inválido." });
    }

    var limite = Math.min(Math.max(Number(req.query.limite) || 10, 1), 100);

    alertaModel.listarRamPorServidor(idServidor, limite, IDS_COMPONENTES_RAM)
        .then(function (resultado) { res.status(200).json(resultado); })
        .catch(function (erro) {
            console.log("Erro ao listar alertas de RAM:", erro);
            res.status(500).json({ mensagem: "Não foi possível listar os alertas de memória RAM." });
        });
}

module.exports = { listarPorServidor, listarRamPorServidor };
 