# `_RETORNO/` — Retorno de execução de runbooks (Padrão Opção A)

Este diretório é a **fila de fechamento de ciclo**. O executor (Maestro/Base44) grava aqui o
resultado de cada runbook e o workflow `.github/workflows/fechamento-ciclo.yml` fecha o ciclo
automaticamente (bump + changelog + ledger + pendências + telemetria + WhatsApp).

## Como o executor grava um ciclo

1. Escreva **`_RETORNO/ciclo.json`** conforme `_RETORNO/schema.json` (obrigatório: `versao_runbook`,
   `data_execucao`, `executor`, `blocos[]`, `resumo`). Um ciclo por commit.
2. Cada bloco precisa de `status` explícito e `evidencia` real de runtime — **proposto ≠ aplicado**.
3. **Sanitize antes de gravar** (Art. 11 LGPD): nada de credenciais, tokens, CPF, dados de saúde
   de titular. O workflow escaneia o arquivo (padrões de credencial/CPF) e BLOQUEIA o ciclo se
   encontrar algo — a escalada vai ao CEO.
4. Se um bloco toca um dos 4 Gates de Controle (saúde / jurídico / financeiro / societário),
   marque `gate_controle`. O workflow **não fecha** o ciclo, grava `governance/audits/BLOQUEIO-*`
   e escala o CEO. Automação de processo sim; decisão de domínio crítico nunca.
5. Opcional por bloco: `"tipo": "feature|fix|sync"` (feature→bump minor, fix→patch, sync→sem bump)
   e `"fecha_pendencia": "<path no ledger>"` (fecha item de `artifacts_pending` do ledger —
   histórico preservado em `ledger.pendencias_fechadas`).
6. Commit com autor permitido: `pepticoreapp@gmail.com` (Base44), `contato@mastercore.app` ou
   `agent@picoclaw.local` (Córtex). Push de autor fora da allowlist é BLOQUEADO pelo workflow
   (nunca aceitar push não autenticado). Evolução futura: assinatura HMAC do payload.

### Medição por entrega

Em um único bloco de cada entrega medida, informe os totais acumulados até o fechamento.
Use o mesmo ID operacional nos ciclos seguintes. Cada linha é uma fotografia da entrega
na data de execução. Para consolidar períodos, use a última fotografia de cada ID.
Um segundo bloco com o mesmo ID no mesmo ciclo é rejeitado para evitar dupla contagem.

```json
{"id":"B2","nome":"encaminhar","status":"concluido","gate_controle":"nenhum",
 "evidencia":"fixture/aceite-A","entrega_id":"SINT-A","tentativas":1,
 "aceite":"confirmado","custo_brl":12,"chamadas_ia":1,"incidentes":0}
```

`tentativas` inclui a primeira execução. Uma tentativa pode fazer várias chamadas de IA.
Use `confirmado` somente com o recibo do aceite em `evidencia`. Use `pendente` enquanto
aguarda resposta e `recusado` quando houver recusa. Custo é o total da entrega, inclusive
das tentativas anteriores. Custo omitido ou nulo e contadores opcionais omitidos aparecem
como `null` na entrega. Zero indica medição explícita.

A telemetria v2 mantém a contagem de blocos. Os três primeiros contrapesos consideram
as entregas identificadas no ciclo. Qualidade de primeira execução exige que todas tenham
aceite confirmado em uma tentativa. Retrabalho é a porcentagem das tentativas que excederam
a primeira de cada entrega. O total de incidentes exige contagem em todas as entregas medidas.
O quarto contrapeso continua lendo apenas o custo declarado do ciclo em `resumo.custo_brl`.

O formato antigo continua válido. Ao processá-lo, a v2 emite `entregas: []` e
`sem dados auditáveis` para os três indicadores sem medição. O fechamento acrescenta
uma linha ao JSONL e preserva as linhas históricas.

## O que o workflow faz

- Guard anti-loop: commits do próprio `github-actions[bot]` não re-disparam fechamento.
- Valida origem → sanitização → schema → gates → bump (ledger `currentVersion`) →
  CHANGELOG → telemetria (`governance/telemetria/contrapesos.jsonl`) → auditoria
  (`governance/audits/FECHAMENTO-*.md`) → arquiva o ciclo em `_RETORNO/arquivo/`.
- Notificação WhatsApp em tempo real (YCloud). Sem secrets configurados, registra
  `governance/audits/NOTIFICACAO-PENDENTE-*.md` — nunca falha em silêncio.
- Falha reversível antes da escrita = nada é gravado; irreversível/estrutural = run FAILED +
  `governance/audits/FALHA-FECHAMENTO-*.md`.
