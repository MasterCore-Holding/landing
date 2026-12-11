#!/usr/bin/env bash
# close_cycle.sh — mecânica de fechamento do ciclo (Padrão Opção A).
# Roda no GitHub Actions com checkout do repo. Depende de: git, jq, python3, curl.
# Falha reversível (validação) = exit 1 antes de qualquer escrita. Irreversível = run FAILED + auditoria.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
CYCLE="_RETORNO/ciclo.json"
LEDGER="ledger/system-ledger.json"
CHANGELOG="CHANGELOG.md"
AUD="governance/audits"
TELEMETRIA="governance/telemetria/contrapesos.jsonl"
STAMP="$(date -u +%Y%m%d-%H%M%SZ)"
NOW_ISO="$(date +%Y-%m-%dT%H:%M:%S%:z)"

# A entrada pode já ser um commit local. Um push de recibo também enviaria esse histórico.
rejeitar_ciclo() {
  local motivo="$1"
  local recibo="Fechamento bloqueado | UTC=$STAMP | motivo=$motivo"
  if [[ -f "$CYCLE" && -r "$CYCLE" ]]; then
    recibo+=" | SHA-256=$(sha256sum < "$CYCLE" | cut -d' ' -f1)"
  fi
  printf '%s\n' "$recibo"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    printf '%s\n' "$recibo" >> "$GITHUB_STEP_SUMMARY"
  fi
  if [[ -n "${GITHUB_ENV:-}" ]]; then
    printf 'NOTIF_WHATSAPP=🚨 %s\n' "$recibo" >> "$GITHUB_ENV"
  fi
  exit 1
}

echo "== 1. Origem do push (nunca aceitar push não autenticado) =="
ALLOWED_EMAILS="pepticoreapp@gmail.com|contato@mastercore.app|agent@picoclaw.local"
AUTHOR_EMAIL="$(git log -1 --format='%ae')"
COMMITTER_EMAIL="$(git log -1 --format='%ce')"
if ! echo "$AUTHOR_EMAIL" | grep -Eq "^($ALLOWED_EMAILS)$" || ! echo "$COMMITTER_EMAIL" | grep -Eq "^($ALLOWED_EMAILS)$"; then
  rejeitar_ciclo "origem não autorizada"
fi
echo "Origem OK."

echo "== 2. Sanitização (Art. 11 LGPD) =="
python3 scripts/fechamento/sanitize_check.py "$CYCLE" || rejeitar_ciclo "sanitização"

echo "== 3. Validação do schema =="
# O validador pode descrever campos inválidos com valores do arquivo.
python3 scripts/fechamento/validate_retorno.py "$CYCLE" >/dev/null 2>&1 || rejeitar_ciclo "schema inválido"

echo "== 4. Gates de Controle (bloqueio mecânico) =="
GATES=$(python3 scripts/fechamento/check_gates.py "$CYCLE")
if [ "$GATES" != "nenhum" ]; then
  rejeitar_ciclo "gate de controle ($GATES)"
fi
echo "Gates: nenhum."

mkdir -p "$AUD" governance/telemetria _RETORNO/arquivo
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

echo "== 5. Ler ledger + changelog (read-before-write) =="
CUR_VER=$(jq -r '.currentVersion' "$LEDGER")
echo "Ledger atual: $CUR_VER"
TIPO=$(jq -r '[.blocos[].tipo // empty] | if length > 0 then .[0] else empty end' "$CYCLE")
FALHAS=$(jq -r '.resumo.falhas' "$CYCLE")
if [ -z "$TIPO" ]; then
  if [ "$FALHAS" = "0" ]; then TIPO="feature"; else TIPO="fix"; fi
fi
if [ "$TIPO" = "sync" ]; then
  NEW_VER="$CUR_VER"
  BUMP_KIND="sem-bump (reparo de sync)"
elif [ "$TIPO" = "fix" ]; then
  NEW_VER="$(echo "$CUR_VER" | awk -F. '{printf "%d.%d.%d", $1, $2, $3+1}')"
  BUMP_KIND="patch"
else
  NEW_VER="$(echo "$CUR_VER" | awk -F. '{printf "%d.%d.%d", $1, $2+1, 0}')"
  BUMP_KIND="minor"
fi
echo "Tipo: $TIPO → bump: $BUMP_KIND ($CUR_VER → $NEW_VER)"

echo "== 6. Fechamento de pendências =="
PEND_FECHADAS=$(python3 scripts/fechamento/close_pendencias.py "$CYCLE" "$LEDGER" "$NEW_VER" "$NOW_ISO")
echo "Pendências fechadas: ${PEND_FECHADAS:-nenhuma}"

echo "== 7. Atualizar ledger =="
TMP=$(mktemp)
jq --arg v "$NEW_VER" --arg d "$NOW_ISO" --arg t "$TIPO" --arg ex "$(jq -r '.executor' "$CYCLE")" \
   --arg rb "$(jq -r '.versao_runbook' "$CYCLE")" --argjson p "$(jq -c '[.blocos[] | {id, nome, status, evidencia, gate_controle}]' "$CYCLE")" \
   --arg pf "$PEND_FECHADAS" '
  .currentVersion = $v |
  .entries = [ (({
    version: $v,
    date: $d,
    type: (if $t == "sync" then "SYNC" elif $t == "fix" then "FIX" else "FEATURE" end),
    description: ("Fechamento automatico de ciclo (Padrao Opcao A) — runbook v" + $rb + " executado por " + $ex + ". Blocos: " + ($p | map(.id + ":" + .status) | join(", ")) + "."),
    blocos: $p
  }) + (if $pf != "" then {pendencias_fechadas: ($pf | split(","))} else {} end)) ] + .entries' "$LEDGER" > "$TMP"
mv "$TMP" "$LEDGER"

echo "== 8. Atualizar CHANGELOG =="
if [ "$TIPO" != "sync" ]; then
  BLOCOS_MD=$(jq -r '.blocos[] | "- **\(.id) \(.nome)** — \(.status): \(.evidencia)"' "$CYCLE")
  {
    echo "## [$NEW_VER] - $(date -u +%Y-%m-%d)"
    echo ""
    echo "### Fechamento automático de ciclo (Padrão Opção A)"
    echo "$BLOCOS_MD"
    echo ""
    echo "*Runbook v$(jq -r '.versao_runbook' "$CYCLE") · Executor: $(jq -r '.executor' "$CYCLE") · Fechamento: github-actions[bot] — $(date -u +%Y-%m-%dT%H:%M:%SZ).*"
    echo ""
    cat "$CHANGELOG"
  } > "$CHANGELOG.new"
  mv "$CHANGELOG.new" "$CHANGELOG"
fi

echo "== 9. Telemetria dos 4 contrapesos =="
python3 scripts/fechamento/telemetria.py "$CYCLE" >> "$TELEMETRIA"

echo "== 10. Auditoria do fechamento =="
{
  echo "# FECHAMENTO-CICLO-$STAMP"
  echo "- Runbook v$(jq -r '.versao_runbook' "$CYCLE") · Executor: $(jq -r '.executor' "$CYCLE") · Origem: $AUTHOR_EMAIL."
  echo "- Bump: $CUR_VER → $NEW_VER ($BUMP_KIND)."
  echo "- Resumo: concluídos=$(jq -r '.resumo.concluidos' "$CYCLE") · falhas=$FALHAS · pendentes=$(jq -r '.resumo.pendentes' "$CYCLE") · gates=nenhum."
  echo "- Pendências fechadas: ${PEND_FECHADAS:-nenhuma}."
  echo "- Telemetria: $TELEMETRIA (linha nova)."
  echo "- Integridade: sha256 do ciclo = $(sha256sum "$CYCLE" | cut -d' ' -f1)."
} > "$AUD/FECHAMENTO-CICLO-$STAMP.md"

echo "== 11. Arquivar ciclo + commit =="
RB_VER="$(jq -r '.versao_runbook' "$CYCLE")"
BLOCOS_SUM="$(jq -r '[.blocos[] | "\(.id):\(.status)"] | join(" · ")' "$CYCLE")"
ARQUIVO="_RETORNO/arquivo/ciclo-$STAMP.json"
mv "$CYCLE" "$ARQUIVO"
arquivos=("$ARQUIVO" "$LEDGER" "$TELEMETRIA" "$AUD/FECHAMENTO-CICLO-$STAMP.md")
if [ "$TIPO" != "sync" ]; then
  arquivos+=("$CHANGELOG")
fi
if git ls-files --error-unmatch -- "$CYCLE" >/dev/null 2>&1; then
  git add -u -- "$CYCLE"
fi
git add -- "${arquivos[@]}"
if git cat-file -e "HEAD:$CYCLE" 2>/dev/null; then
  arquivos+=("$CYCLE")
fi
git commit --only -m "chore(ciclo): fechamento automático $CUR_VER → $NEW_VER ($BUMP_KIND) — runbook v$RB_VER [$STAMP]" -- "${arquivos[@]}"
git push
echo "Fechamento concluído: $CUR_VER → $NEW_VER ($BUMP_KIND). Pendências fechadas: ${PEND_FECHADAS:-nenhuma}."
echo "NOTIF_WHATSAPP=✅ *Ciclo fechado automaticamente* — bump $CUR_VER → $NEW_VER ($BUMP_KIND). Blocos: $BLOCOS_SUM. Pendências fechadas: ${PEND_FECHADAS:-nenhuma}. Auditoria: FECHAMENTO-CICLO-$STAMP" >> "$GITHUB_ENV"
