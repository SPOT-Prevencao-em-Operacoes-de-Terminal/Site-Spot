var express = require("express");
var router = express.Router();
var eficienciaController = require("../controllers/eficienciaController");

router.get("/resumo/:idEmpresa/:dias", function (req, res) {
    eficienciaController.resumo(req, res);
});

// Mantém o resumo agregado legado e adiciona o perfil por servidor.
router.get("/carga/:idEmpresa/:dias/:recurso", function (req, res) {
    eficienciaController.carga(req, res);
});
router.get("/carga/:idEmpresa/:dias/:recurso/:idServidor", function (req, res) {
    eficienciaController.carga(req, res);
});
router.get("/tendencia/:idEmpresa/:dias/:recurso/:idServidor", function (req, res) {
    eficienciaController.tendencia(req, res);
});

// RELATÓRIO: POST porque a ação gera arquivo e pode enviar e-mail
router.post("/relatorio/:idEmpresa/:dias", function (req, res) {
    eficienciaController.relatorio(req, res);
});
 
module.exports = router;

