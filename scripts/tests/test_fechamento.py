import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


class FechamentoTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.remote = self.root / "origem.git"
        self.summary = self.root / "summary"
        self.actions_env = self.root / "actions-env"
        self.env = dict(os.environ, GIT_ALLOW_PROTOCOL="file", GIT_TERMINAL_PROMPT="0",
                        GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1",
                        GITHUB_STEP_SUMMARY=str(self.summary), GITHUB_ENV=str(self.actions_env))
        self.git("init", "--bare", str(self.remote))
        self.git("init", "-b", "teste")
        self.git("config", "user.name", "Executor sintético")
        self.git("config", "user.email", "agent@picoclaw.local")
        scripts = Path(__file__).resolve().parents[1] / "fechamento"
        shutil.copytree(scripts, self.repo / "scripts/fechamento")
        (self.repo / "_RETORNO").mkdir()
        (self.repo / "ledger").mkdir()
        (self.repo / "ledger/system-ledger.json").write_text('{"currentVersion":"1.0.0","entries":[{}]}')
        (self.repo / "CHANGELOG.md").write_text("# Teste\n")
        self.git("add", "scripts", "ledger", "CHANGELOG.md")
        self.git("commit", "-qm", "Base sintética")
        self.git("remote", "add", "origin", str(self.remote))
        self.git("push", "-qu", "origin", "teste")
        self.remote_base = self.git("rev-parse", "HEAD")
        self.payload = {"versao_runbook": "1", "data_execucao": "2026-12-11T00:00:00Z", "executor": "teste",
                        "blocos": [{"id": "B1", "nome": "Teste", "status": "concluido",
                                    "evidencia": "fixture sintética", "gate_controle": "nenhum"}],
                        "resumo": {"concluidos": 1, "falhas": 0, "pendentes": 0, "gates_acionados": []}}
        self.cycle = self.repo / "_RETORNO/ciclo.json"

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.repo, env=self.env, text=True,
                              capture_output=True, check=True).stdout.strip()

    def fechar(self, commit_entrada=True):
        self.cycle.write_text(json.dumps(self.payload))
        self.git("add", "--", "_RETORNO/ciclo.json")
        if commit_entrada:
            self.git("commit", "-qm", "Entrada sintética")
        self.input_commit = self.git("rev-parse", "HEAD")
        (self.repo / "alheio-staged.txt").write_text("marcador alheio ao ciclo")
        self.git("add", "alheio-staged.txt")
        (self.repo / "alheio-untracked.txt").write_text("fora do índice")
        return subprocess.run(["bash", "scripts/fechamento/close_cycle.sh"], cwd=self.repo,
                              env=self.env, text=True, capture_output=True)

    def verificar_rejeicao(self, motivo, marcador):
        result = self.fechar()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(self.git("rev-parse", "HEAD"), self.input_commit)
        self.assertEqual(self.git("--git-dir", str(self.remote), "rev-parse", "teste"), self.remote_base)
        self.assertEqual(self.git("diff", "--cached", "--name-only"), "alheio-staged.txt")
        self.assertFalse((self.repo / "governance").exists())
        self.assertFalse((self.repo / "_RETORNO/arquivo").exists())
        digest = hashlib.sha256(self.cycle.read_bytes()).hexdigest()
        for output in (result.stdout, self.summary.read_text(), self.actions_env.read_text()):
            self.assertIn(motivo, output)
            self.assertIn(digest, output)
            self.assertNotIn(marcador, output)
        self.assertNotIn(marcador, result.stderr)

    def test_rejeicao_sanitizacao(self):
        marcador = "000.000.000-00"
        self.payload["blocos"][0]["evidencia"] = marcador
        self.verificar_rejeicao("sanitização", marcador)

    def test_rejeicao_schema(self):
        marcador = "CAMPO_SINTETICO_PRIVADO"
        self.payload[marcador] = "fora do schema"
        self.verificar_rejeicao("schema inválido", marcador)

    def test_rejeicao_gate(self):
        marcador = "ID_SINTETICO_PRIVADO"
        self.payload["blocos"][0].update(id=marcador, gate_controle="saude")
        self.payload["resumo"]["gates_acionados"] = ["saude"]
        self.verificar_rejeicao("gate de controle (saude)", marcador)

    def test_rejeicao_origem(self):
        marcador = "origem-sintetica@example.invalid"
        self.git("config", "user.email", marcador)
        self.verificar_rejeicao("origem não autorizada", marcador)

    def test_fechamento_valido(self):
        self.verificar_fechamento(commit_entrada=True)

    def test_fechamento_valido_com_entrada_nova_no_indice(self):
        self.verificar_fechamento(commit_entrada=False)

    def verificar_fechamento(self, commit_entrada):
        result = self.fechar(commit_entrada)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.git("rev-parse", "HEAD"), self.git("--git-dir", str(self.remote), "rev-parse", "teste"))
        ledger = json.loads((self.repo / "ledger/system-ledger.json").read_text())
        self.assertEqual(ledger["currentVersion"], "1.1.0")
        arquivos = list((self.repo / "_RETORNO/arquivo").glob("ciclo-*.json"))
        self.assertEqual(len(arquivos), 1)
        self.assertEqual(json.loads(arquivos[0].read_text()), self.payload)
        self.assertFalse(self.cycle.exists())
        self.assertEqual(self.git("diff", "--cached", "--name-only"), "alheio-staged.txt")
        self.assertNotIn("alheio-", self.git("ls-tree", "-r", "--name-only", "HEAD"))
        self.assertIn("Ciclo fechado automaticamente", self.actions_env.read_text())


if __name__ == "__main__":
    unittest.main()
