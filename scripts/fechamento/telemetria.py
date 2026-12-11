#!/usr/bin/env python3
"""telemetria.py — registra os 4 contrapesos por fechamento (Padrão Opção A §6, Índice de Autonomia ≥ 90%).
Emite UMA linha JSONL (o chamador faz append em governance/telemetria/contrapesos.jsonl).
Regra P8: sem evidência auditável → 'sem dados auditáveis' (nunca zero artificial)."""
import datetime
import json
import sys

SEM_DADOS = "sem dados auditáveis"


def medir_entregas(blocos):
    entregas = []
    for bloco in blocos:
        if "entrega_id" in bloco:
            entregas.append({
                "entrega_id": bloco["entrega_id"],
                "bloco_id": bloco["id"],
                "tentativas": int(bloco["tentativas"]),
                "aceite": bloco["aceite"],
                "custo_brl": bloco.get("custo_brl"),
                "chamadas_ia": bloco.get("chamadas_ia"),
                "incidentes": bloco.get("incidentes"),
            })
    return entregas


def main():
    if len(sys.argv) != 2:
        print("uso: telemetria.py <ciclo.json>", file=sys.stderr)
        return 2
    with open(sys.argv[1], encoding="utf-8") as f:
        d = json.load(f)
    blocos = d.get("blocos", [])
    total = len(blocos)
    res = d.get("resumo", {})
    falhas = res.get("falhas", 0)
    pendentes = res.get("pendentes", 0)
    custo = res.get("custo_brl")
    entregas = medir_entregas(blocos)
    tentativas = sum(e["tentativas"] for e in entregas)
    repeticoes = sum(max(0, e["tentativas"] - 1) for e in entregas)
    primeira_execucao = SEM_DADOS
    incidentes = SEM_DADOS
    if entregas:
        primeira_execucao = all(e["aceite"] == "confirmado" and e["tentativas"] == 1 for e in entregas)
        if all(e["incidentes"] is not None for e in entregas):
            incidentes = sum(e["incidentes"] for e in entregas)
    registro = {
        "versao_telemetria": 2,
        "ts": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "data_execucao": d.get("data_execucao"),
        "runbook_versao": d.get("versao_runbook"),
        "executor": d.get("executor"),
        "execucao": {
            "total_blocos": total,
            "concluidos": res.get("concluidos", 0),
            "falhas": falhas,
            "pendentes": pendentes,
        },
        "entregas": entregas,
        "contrapesos": {
            "1_qualidade_primeira_execucao": primeira_execucao,
            "2_retrabalho_percentual": round(100 * repeticoes / tentativas, 1) if tentativas else SEM_DADOS,
            "3_incidentes": incidentes,
            "4_custo_brl": custo if custo is not None else SEM_DADOS,
        },
        "indice_autonomia": "sem dados auditáveis (agregação por período — passo 5 do plano de implementação)",
    }
    print(json.dumps(registro, ensure_ascii=False))
    return 0

if __name__ == "__main__":
    sys.exit(main())
