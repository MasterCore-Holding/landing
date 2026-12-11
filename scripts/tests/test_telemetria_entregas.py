"""Regressão do contrato pelo validador e pelo emissor usados em close_cycle.sh."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1] / "fechamento"
SEM_DADOS = "sem dados auditáveis"


def bloco(identificador, **medicao):
    return {"id": identificador, "nome": "encaminhar", "status": "concluido",
            "gate_controle": "nenhum", "evidencia": f"fixture/{identificador}", **medicao}


def ciclo(*blocos):
    return {"versao_runbook": "1.0", "data_execucao": "2026-12-11T12:00:00-03:00",
            "executor": "teste-sintetico", "blocos": blocos,
            "resumo": {"concluidos": len(blocos), "falhas": 0, "pendentes": 0, "gates_acionados": []}}


def executar(script, dados):
    with tempfile.TemporaryDirectory() as pasta:
        arquivo = Path(pasta) / "ciclo.json"
        arquivo.write_text(json.dumps(dados), encoding="utf-8")
        return subprocess.run([sys.executable, "-B", SCRIPTS / script, arquivo],
                              capture_output=True, text=True)


class TesteTelemetria(unittest.TestCase):
    def medir(self, dados):
        for script in ("validate_retorno.py", "telemetria.py"):
            processo = executar(script, dados)
            self.assertEqual(processo.returncode, 0, processo.stdout + processo.stderr)
        return json.loads(processo.stdout)

    def test_duas_entregas_com_o_mesmo_custo(self):
        for ident, tentativas, aceite, incidentes, retrabalho in (
            ("SINT-A", 1, "confirmado", 0, 0.0), ("SINT-B", 6, "pendente", 1, 83.3)
        ):
            with self.subTest(ident=ident):
                campos = dict(entrega_id=ident, tentativas=tentativas, aceite=aceite,
                              chamadas_ia=tentativas, custo_brl=12, incidentes=incidentes)
                dados = ciclo(bloco("B1"), bloco("B2", **campos))
                dados["resumo"]["custo_brl"] = 12
                saida = self.medir(dados)
                self.assertEqual(saida["entregas"], [dict(bloco_id="B2", **campos)])
                self.assertEqual(saida["contrapesos"], {
                    "1_qualidade_primeira_execucao": aceite == "confirmado",
                    "2_retrabalho_percentual": retrabalho, "3_incidentes": incidentes, "4_custo_brl": 12})

    def test_legado_e_custo_do_ciclo(self):
        dados = ciclo(bloco("B1"))
        for valor, esperado in ((None, SEM_DADOS), (0, 0), (12, 12)):
            if valor is not None:
                dados["resumo"]["custo_brl"] = valor
            saida = self.medir(dados)
            self.assertEqual(saida["entregas"], [])
            self.assertEqual(saida["execucao"]["concluidos"], 1)
            self.assertEqual(saida["contrapesos"], {
                "1_qualidade_primeira_execucao": SEM_DADOS, "2_retrabalho_percentual": SEM_DADOS,
                "3_incidentes": SEM_DADOS, "4_custo_brl": esperado})

    def test_duas_entregas_sem_ratear_custo_ou_inventar_incidentes(self):
        dados = ciclo(bloco("B1", entrega_id="A", tentativas=2, aceite="recusado", incidentes=1, custo_brl=0),
                      bloco("B2", entrega_id="B", tentativas=1, aceite="confirmado", chamadas_ia=3))
        saida = self.medir(dados)
        a, b = saida["entregas"]
        self.assertEqual((a["custo_brl"], b["custo_brl"], b["chamadas_ia"]), (0, None, 3))
        self.assertEqual(saida["contrapesos"], {
            "1_qualidade_primeira_execucao": False, "2_retrabalho_percentual": 33.3,
            "3_incidentes": SEM_DADOS, "4_custo_brl": SEM_DADOS})

    def test_entrega_aguardando_primeira_tentativa(self):
        saida = self.medir(ciclo(bloco("B", entrega_id="A", tentativas=0, aceite="pendente", custo_brl=None)))
        self.assertIsNone(saida["entregas"][0]["custo_brl"])
        self.assertEqual(saida["contrapesos"]["2_retrabalho_percentual"], SEM_DADOS)

    def test_contrato_invalido(self):
        valido = dict(entrega_id="A", tentativas=1, aceite="confirmado")
        casos = [ciclo(bloco("B1", **valido), bloco("B2", **valido)), ciclo(bloco("B1", custo_brl=1)),
                 ciclo(bloco("B1", entrega_id="A")), ciclo(bloco("B1", tentativas=1, aceite="confirmado"))]
        for chave, valor in (("tentativas", 0), ("tentativas", True), ("tentativas", -1),
                             ("aceite", "sim"), ("entrega_id", "A B"), ("custo_brl", -1),
                             ("custo_brl", True), ("custo_brl", "12"), ("incidentes", -1), ("chamadas_ia", 0.5)):
            casos.append(ciclo(bloco("B1", **{**valido, chave: valor})))
        for dados in casos:
            with self.subTest(blocos=dados["blocos"]):
                processo = executar("validate_retorno.py", dados)
                self.assertEqual(processo.returncode, 1, processo.stdout + processo.stderr)
                self.assertIn("SCHEMA INVÁLIDO", processo.stdout)


if __name__ == "__main__":
    unittest.main()
