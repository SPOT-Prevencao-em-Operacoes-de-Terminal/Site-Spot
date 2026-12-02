var eficienciaModel = require("../models/eficienciaModel");

function resumo(req, res) {
    eficienciaModel.resumo(req.params.idEmpresa, req.params.dias)
        .then(resultado => resultado.length > 0 ? res.status(200).json(resultado) : res.status(204).send())
        .catch(erro => {
            console.log("Erro ao buscar resumo de eficiência: ", erro.sqlMessage || erro);
            res.status(500).json(erro.sqlMessage || erro);
        });
}

function carga(req, res) {
    eficienciaModel.carga(req.params.idEmpresa, req.params.dias, req.params.recurso, req.params.idServidor)
        .then(resultado => res.status(200).json(resultado))
        .catch(erro => {
            console.log("Erro ao buscar carga por horário: ", erro.sqlMessage || erro);
            res.status(500).json(erro.sqlMessage || erro);
        });
}

module.exports = { resumo, carga };
