var express = require("express");
var router = express.Router();
var historicoController = require("../controllers/historicoController");

// Relatório semanal (segunda 08h00): últimos 7 dias, KPIs, alertas e tempo de recuperação
router.get("/semanal/:idEmpresa", function (req, res) {
    historicoController.semanal(req, res);
});

// Relatório diário (todo dia 07h00): últimas 24h, consumo por turno e servidores
router.get("/diario/:idEmpresa", function (req, res) {
    historicoController.diario(req, res);
});

module.exports = router;
