var express = require("express");
var router = express.Router();
var medidaController = require("../controllers/medidaController");
 
router.get("/ram/tempo-real/:idServidor", function (req, res) {
    medidaController.buscarTempoRealRam(req, res);
});

router.get("/ram/ultimas/:idServidor", function (req, res) {
    medidaController.buscarUltimasRam(req, res);
});

router.get("/tempo-real/:idServidor", function (req, res) {
    medidaController.buscarTempoReal(req, res);
});
 
router.get("/ultimas/:idServidor", function (req, res) {
    medidaController.buscarUltimas(req, res);
});
 
module.exports = router;
 