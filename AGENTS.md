# Landing da MasterCore

## Governança

- [Regras vigentes](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#regras-vigentes)
- [Padrão de fonte única](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#padrao-fonte-unica-2026-12-11)
- [Meta de 28/02/2027 para o 1º pagante/cliente e abertura do beta](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#mastercore-metas-28-02-beta-pos-carnaval-2026-12-27)
- [Captura de leads e cota de IA](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#mastercore-captura-leads-desacoplada-cota-ia-2026-12-26)
- [HubSpot para AgentCore e EngineCore](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#mastercore-hubspot-52439324-obrigatorio-agentcore-enginecore-2026-12-24)
- [Publish dos funis após reteste](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#mastercore-publish-pacote-13-funis-pos-reteste-2026-12-26)
- [L-0021 · Disciplina de captura de lead, registro no CRM e recibo](https://github.com/mastercore-group/mastercore-governance/blob/main/LICOES.md#l-0021)
- [Responsabilidade do CÓRTEX pelo código](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#codigo-100-cortex-2026-12-10)
- [Como o CÓRTEX trabalha](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#cortex-como-trabalha)
- [CI local](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#ci-local-ate-2027-01-01)
- [Critérios para PR sensível](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#criterios-pr-sensivel)
- [Lauren · Merge e Publish](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#lauren-merge-publish-2026-12-09)
- [Prova em produção](https://github.com/mastercore-group/mastercore-governance/blob/main/DECISIONS.md#prova-em-producao-2026-12-10)

## Instruções técnicas locais

- Crie uma branch nova a partir da `main` atualizada. Não faça push direto na `main` nem force-push. Não use `[skip ci]`.
- Não inclua dados pessoais (PII) nem segredos.
- Rode `node --test tests/*.test.mjs` localmente.
- Mudanças em `workers/` exigem testes do Worker em workerd/Miniflare.
