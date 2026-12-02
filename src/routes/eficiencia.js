var express = require("express");
var router = express.Router();
var eficienciaController = require("../controllers/eficienciaController");

router.get("/resumo/:idEmpresa/:dias", function (req, res) {
    eficienciaController.resumo(req, res);
});

// Mantém a rota agregada atual e oferece outra rota para filtrar um servidor.
router.get("/carga/:idEmpresa/:dias/:recurso", function (req, res) {
    eficienciaController.carga(req, res);
});
router.get("/carga/:idEmpresa/:dias/:recurso/:idServidor", function (req, res) {
    eficienciaController.carga(req, res);
});

module.exports = router;
