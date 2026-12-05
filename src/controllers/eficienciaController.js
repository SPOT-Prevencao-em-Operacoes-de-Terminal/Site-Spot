var eficienciaModel = require("../models/eficienciaModel");
var path = require("path");
var os = require("os");
var fs = require("fs");
var execFile = require("child_process").execFile;

function idPositivo(valor) {
    var n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

function diasValidos(valor) {
    var n = Number(valor);
    return [7, 14, 30].includes(n) ? n : null;
}

function resumo(req, res) {
    var idEmpresa = idPositivo(req.params.idEmpresa);
    var dias = diasValidos(req.params.dias);
    if (!idEmpresa || !dias) return res.status(400).json({ mensagem: "Empresa ou período inválido." });

    eficienciaModel.resumo(idEmpresa, dias)
        .then(resultado => resultado.length ? res.status(200).json(resultado) : res.status(204).send())
        .catch(erro => {
            console.log("Erro ao buscar resumo de eficiência:", erro.sqlMessage || erro);
            res.status(500).json({ mensagem: "Não foi possível buscar o resumo de eficiência." });
        });
}

function carga(req, res) {
    var idEmpresa = idPositivo(req.params.idEmpresa);
    var dias = diasValidos(req.params.dias);
    var idServidor = req.params.idServidor ? idPositivo(req.params.idServidor) : null;
    var recursos = ["cpu", "ram", "disco", "rede"];
    if (!idEmpresa || !dias || !recursos.includes(req.params.recurso) || (req.params.idServidor && !idServidor)) {
        return res.status(400).json({ mensagem: "Empresa, período, servidor ou componente inválido." });
    }

    eficienciaModel.carga(idEmpresa, dias, req.params.recurso, idServidor)
        .then(resultado => res.status(200).json(resultado))
        .catch(erro => {
            console.log("Erro ao buscar perfil de carga:", erro.sqlMessage || erro);
            res.status(500).json({ mensagem: "Não foi possível buscar o perfil de carga." });
        });
}

function tendencia(req, res) {
    var idEmpresa = idPositivo(req.params.idEmpresa);
    var dias = diasValidos(req.params.dias);
    var idServidor = idPositivo(req.params.idServidor);
    var recursos = ["cpu", "ram", "disco", "rede"];
    if (!idEmpresa || !dias || !idServidor || !recursos.includes(req.params.recurso)) {
        return res.status(400).json({ mensagem: "Empresa, período, servidor ou componente inválido." });
    }

    eficienciaModel.tendencia(idEmpresa, dias, req.params.recurso, idServidor)
        .then(resultado => res.status(200).json(resultado))
        .catch(erro => {
            console.log("Erro ao buscar série diária de eficiência:", erro.sqlMessage || erro);
            res.status(500).json({ mensagem: "Não foi possível buscar o histórico deste recurso." });
        });
}

// ---------- RELATÓRIO (PDF / e-mail) ----------
// Executa o script Python do relatório. Variáveis opcionais no .env:
//   SPOT_RELATORIO_SCRIPT = caminho completo do emitir_relatorio_eficiencia.py
//   SPOT_PYTHON           = comando do Python (padrão: python3)
var ORIGENS = ["TODOS", "REAL", "SIMULADO", "SEM_ORIGEM"];
var ESPERA_MS = { download: 10 * 1000, email: 2 * 60 * 1000 }; // intervalo mínimo entre gerações, por empresa
var ultimaGeracao = {};
var emExecucao = {};

var MENSAGENS_EMAIL = {
    sem_credenciais: "O envio de e-mail não está configurado no servidor (SPOT_EMAIL_REMETENTE e SPOT_EMAIL_SENHA).",
    sem_destinatarios: "Não há usuários ativos com e-mail cadastrado nesta empresa.",
    falha_envio: "O relatório foi gerado, mas houve falha ao enviar o e-mail."
};

function lerResultado(stdout) {
    var linhas = String(stdout || "").trim().split("\n");
    for (var i = linhas.length - 1; i >= 0; i--) {
        if (linhas[i].indexOf("SPOT_RESULTADO ") === 0) {
            try { return JSON.parse(linhas[i].slice("SPOT_RESULTADO ".length)); } catch (e) { return null; }
        }
    }
    return null;
}

function relatorio(req, res) {
    var idEmpresa = idPositivo(req.params.idEmpresa);
    var dias = diasValidos(req.params.dias);
    var modo = req.query.modo === "email" ? "email" : "download";
    var origem = req.query.origem || "TODOS";
    if (!idEmpresa || !dias || !ORIGENS.includes(origem)) {
        return res.status(400).json({ mensagem: "Empresa, período ou origem inválidos." });
    }

    var chave = idEmpresa + ":" + modo;
    if (emExecucao[chave]) return res.status(429).json({ mensagem: "Já existe um relatório sendo gerado. Aguarde." });
    var espera = ultimaGeracao[chave] ? ESPERA_MS[modo] - (Date.now() - ultimaGeracao[chave]) : 0;
    if (espera > 0) return res.status(429).json({ mensagem: "Aguarde " + Math.ceil(espera / 1000) + " s para gerar outro relatório." });

    var script = process.env.SPOT_RELATORIO_SCRIPT || path.join(__dirname, "..", "..", "relatorio", "emitir_relatorio_eficiencia.py");
    if (!fs.existsSync(script)) {
        return res.status(503).json({ mensagem: "Script do relatório não encontrado. Configure SPOT_RELATORIO_SCRIPT no .env.dev." });
    }
    var python = process.env.SPOT_PYTHON || "python3";
    var saida = path.join(os.tmpdir(), "spot_relatorio_" + idEmpresa + "_" + Date.now() + ".pdf");
    var args = [script, "--empresa", String(idEmpresa), "--dias", String(dias), "--origem", origem, "--saida", saida, "--json"];
    if (modo === "download") args.push("--sem-email");

    emExecucao[chave] = true;
    execFile(python, args, { timeout: 60000, maxBuffer: 1024 * 1024, cwd: path.dirname(script) }, function (erro, stdout, stderr) {
        delete emExecucao[chave];
        ultimaGeracao[chave] = Date.now();
        var resultado = lerResultado(stdout);
        var limpar = function () { fs.unlink(saida, function () { }); };

        if (resultado && resultado.codigo === 1) {
            limpar();
            return res.status(404).json({ mensagem: "Não há leituras no período para gerar o relatório." });
        }
        if (resultado && resultado.codigo === 2) {
            limpar();
            return res.status(502).json({ mensagem: MENSAGENS_EMAIL[resultado.motivo] || MENSAGENS_EMAIL.falha_envio });
        }
        if (erro || !resultado || resultado.codigo !== 0) {
            console.log("Erro ao gerar relatório de eficiência:", String(stderr || (erro && erro.message) || "").slice(0, 500));
            limpar();
            return res.status(500).json({ mensagem: "Não foi possível gerar o relatório." });
        }
        if (modo === "email") {
            limpar();
            return res.status(200).json({ mensagem: "Relatório enviado para " + resultado.destinatarios + " usuário(s) ativo(s).", destinatarios: resultado.destinatarios });
        }
        var nome = "relatorio_eficiencia_" + new Date().toISOString().slice(0, 10) + ".pdf";
        res.download(saida, nome, function () { limpar(); });
    });
}

module.exports = { resumo, carga, tendencia, relatorio };
