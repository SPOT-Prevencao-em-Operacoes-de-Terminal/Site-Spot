var express = require("express");
var router = express.Router();
var relatorioController = require("../controllers/relatorioController");

// Informações do relatório semanal mais recente (data de geração, período)
router.get("/ultimo/:idEmpresa", function (req, res) {
    relatorioController.ultimo(req, res);
});

// Download do PDF gerado pelo Python
router.get("/baixar/:idEmpresa", function (req, res) {
    relatorioController.baixar(req, res);
});

module.exports = router;
