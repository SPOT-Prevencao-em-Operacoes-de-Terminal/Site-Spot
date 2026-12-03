var relatorioModel = require("../models/relatorioModel");

function validarEmpresa(req, res) {
    var idEmpresa = Number(req.params.idEmpresa);
    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        res.status(400).json({ mensagem: "Empresa inválida." });
        return null;
    }
    return idEmpresa;
}

// GET /relatorio/ultimo/:idEmpresa  -> informações do relatório mais recente (JSON)
function ultimo(req, res) {
    var idEmpresa = validarEmpresa(req, res);
    if (!idEmpresa) return;

    relatorioModel.buscarUltimo(idEmpresa).then(function (linhas) {
        if (linhas.length === 0) {
            return res.status(200).json({ existe: false });
        }
        var r = linhas[0];
        res.status(200).json({
            existe: true,
            geradoEm: r.gerado_em,
            periodoInicio: r.periodo_inicio,
            periodoFim: r.periodo_fim,
            enviado: !!r.enviado,
            nomeArquivo: r.nome_arquivo
        });
    }).catch(function (erro) {
        console.log("Erro ao buscar o último relatório:", erro);
        res.status(500).json({ mensagem: "Não foi possível consultar o relatório." });
    });
}

// GET /relatorio/baixar/:idEmpresa  -> entrega o PDF gerado pelo Python
function baixar(req, res) {
    var idEmpresa = validarEmpresa(req, res);
    if (!idEmpresa) return;

    relatorioModel.buscarArquivo(idEmpresa).then(function (linhas) {
        if (linhas.length === 0) {
            return res.status(404).json({ mensagem: "Relatório semanal ainda não gerado." });
        }
        var r = linhas[0];
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", 'attachment; filename="' + r.nome_arquivo + '"');
        res.setHeader("Content-Length", r.arquivo.length);
        res.status(200).send(r.arquivo);
    }).catch(function (erro) {
        console.log("Erro ao baixar o relatório:", erro);
        res.status(500).json({ mensagem: "Não foi possível baixar o relatório." });
    });
}

module.exports = { ultimo, baixar };
