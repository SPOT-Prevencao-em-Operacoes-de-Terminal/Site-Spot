var express = require("express");
var router = express.Router();

var dashCPUController = require("../controllers/dashCPUController");

router.get("/uso-cores/:idServidor", function (req, res) {
    dashCPUController.obterUsoPorCore(req, res);
});

router.get("/iowait/:idServidor", function (req, res) {
    dashCPUController.obterIowait(req, res);
});

router.get("/load-average/historico/:idServidor", function (req, res) {
    dashCPUController.obterHistoricoLoadAverage(req, res);
});

router.get("/load-average/:idServidor", function (req, res) {
    dashCPUController.obterLoadAverage(req, res);
});

module.exports = router;
