
var medidaModel = require("../models/medidaModel");

var ID_CPU = 1, ID_DISCO = 2, ID_RAM = 3, ID_REDE = 4;
var IDS_COMPONENTES_RAM = [3, 7, 8, 9, 10, 11, 12];
var IDS_SERIES_RAM = [7, 8, 9, 10, 12];
var NOMES_COMPONENTES_REDE = [
    "Rede | Trafego",
    "Rede | Download",
    "Rede | Upload",
    "Rede | Retransmissões TCP",
    "Rede | Pacotes descartados"
];

function idValido(valor) {
    var n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}
//----acrese
function chaveComponenteRede(nome) {
    var normalizado = String(nome || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

    var parte = normalizado.indexOf("|") >= 0
        ? normalizado.split("|").pop().trim()
        : normalizado.trim();

    var mapa = {
        "trafego": "trafego",
        "download": "download",
        "upload": "upload",
        "retransmissoes tcp": "retransmissoes",
        "pacotes descartados": "descartados"
    };

    return mapa[parte] || null;
}

function buscarTempoReal(req, res) {
    var idServidor = idValido(req.params.idServidor);
    if (!idServidor) return res.status(400).json({ mensagem: "Servidor inválido." });

    medidaModel.buscarTempoReal(idServidor)
        .then(function (resultado) { res.status(200).json(resultado); })
        .catch(function (erro) {
            console.log("Erro ao buscar tempo real:", erro);
            res.status(500).json({ mensagem: "Não foi possível buscar as medidas." });
        });
}

function buscarUltimas(req, res) {
    var idServidor = idValido(req.params.idServidor);
    if (!idServidor) return res.status(400).json({ mensagem: "Servidor inválido." });

    var limite = Math.min(Math.max(Number(req.query.limite) || 20, 1), 100);

    Promise.all([
        medidaModel.buscarUltimas(idServidor, ID_CPU, limite),
        medidaModel.buscarUltimas(idServidor, ID_RAM, limite),
        medidaModel.buscarUltimas(idServidor, ID_DISCO, limite),
        medidaModel.buscarUltimas(idServidor, ID_REDE, limite)

    ])
        .then(function (series) {
            // o model devolve do mais novo ao mais antigo; o gráfico precisa do inverso
            res.status(200).json({
                cpu: series[0].reverse(),
                ram: series[1].reverse(),
                disco: series[2].reverse(),
                rede: series[3].reverse()
            });
        })
        .catch(function (erro) {
            console.log("Erro ao buscar últimas medidas:", erro);
            res.status(500).json({ mensagem: "Não foi possível buscar as medidas." });
        });
}

function buscarTempoRealRam(req, res) {
    var idServidor = idValido(req.params.idServidor);
    if (!idServidor) return res.status(400).json({ mensagem: "Servidor inválido." });

    medidaModel.buscarTempoRealRam(idServidor, IDS_COMPONENTES_RAM)
        .then(function (resultado) {
            var mapa = {};
            resultado.forEach(function (item) {
                mapa[item.id_componente] = {
                    id_componente: item.id_componente,
                    nome: item.nome,
                    unidade_medida: item.unidade_medida,
                    valor: item.valor,
                    limite: item.limite,
                    momento: item.momento
                };
            });
            res.status(200).json(mapa);
        })
        .catch(function (erro) {
            console.log("Erro ao buscar tempo real de RAM:", erro);
            res.status(500).json({ mensagem: "Não foi possível buscar as medidas de memória RAM." });
        });
}

function buscarUltimasRam(req, res) {
    var idServidor = idValido(req.params.idServidor);
    if (!idServidor) return res.status(400).json({ mensagem: "Servidor inválido." });

    var limite = Math.min(Math.max(Number(req.query.limite) || 25, 1), 100);

    var promessasSeries = IDS_SERIES_RAM.map(function (idComp) {
        return medidaModel.buscarUltimas(idServidor, idComp, limite);
    });

    Promise.all([
        medidaModel.buscarComponentesPorIds(IDS_SERIES_RAM),
        Promise.all(promessasSeries)
    ])
        .then(function (respostas) {
            var metadados = {};
            respostas[0].forEach(function (comp) {
                metadados[comp.id_componente] = comp;
            });

            var mapa = {};
            IDS_SERIES_RAM.forEach(function (idComp, indice) {
                var info = metadados[idComp] || { id_componente: idComp, nome: null, unidade_medida: null };
                mapa[idComp] = {
                    id_componente: idComp,
                    nome: info.nome,
                    unidade_medida: info.unidade_medida,
                    dados: respostas[1][indice].reverse()
                };
            });

            res.status(200).json(mapa);
        })
        .catch(function (erro) {
            console.log("Erro ao buscar série histórica de RAM:", erro);
            res.status(500).json({ mensagem: "Não foi possível buscar o histórico de memória RAM." });
        });
}
//-----------
function buscarTempoRealRede(req, res) {
    var idServidor = idValido(req.params.idServidor);

    if (!idServidor) {
        return res.status(400).json({ mensagem: "Servidor inválido." });
    }

    medidaModel.buscarTempoRealRedePorNomes(idServidor, NOMES_COMPONENTES_REDE)
        .then(function (resultado) {
            var mapa = {};

            resultado.forEach(function (item) {
                var chave = chaveComponenteRede(item.nome);
                if (!chave) return;

                mapa[chave] = {
                    chave: chave,
                    id_componente: item.id_componente,
                    nome: item.nome,
                    unidade_medida: item.unidade_medida,
                    valor: item.valor,
                    limite: item.limite,
                    momento: item.momento
                };
            });

            res.status(200).json(mapa);
        })
        .catch(function (erro) {
            console.log("Erro ao buscar tempo real de Rede:", erro);
            res.status(500).json({
                mensagem: "Não foi possível buscar as medidas de Rede."
            });
        });
}

function buscarUltimasRede(req, res) {
    var idServidor = idValido(req.params.idServidor);

    if (!idServidor) {
        return res.status(400).json({ mensagem: "Servidor inválido." });
    }

    var limite = Math.min(Math.max(Number(req.query.limite) || 30, 1), 200);

    medidaModel.buscarComponentesPorNomes(NOMES_COMPONENTES_REDE)
        .then(function (componentes) {
            var promessas = componentes.map(function (componente) {
                return medidaModel.buscarUltimasRede(
                    idServidor,
                    componente.id_componente,
                    limite
                );
            });

            return Promise.all([componentes, Promise.all(promessas)]);
        })
        .then(function (respostas) {
            var mapa = {};

            respostas[0].forEach(function (componente, indice) {
                var chave = chaveComponenteRede(componente.nome);
                if (!chave) return;

                mapa[chave] = {
                    chave: chave,
                    id_componente: componente.id_componente,
                    nome: componente.nome,
                    unidade_medida: componente.unidade_medida,
                    dados: respostas[1][indice].reverse()
                };
            });

            res.status(200).json(mapa);
        })
        .catch(function (erro) {
            console.log("Erro ao buscar histórico de Rede:", erro);
            res.status(500).json({
                mensagem: "Não foi possível buscar o histórico de Rede."
            });
        });
}

module.exports = {
    buscarTempoReal,
    buscarUltimas,
    buscarTempoRealRam,
    buscarUltimasRam,
    buscarTempoRealRede,
    buscarUltimasRede
};
