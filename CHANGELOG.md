# CHANGELOG — MasterCore-Holding

Fonte Única de Verdade da holding. Toda decisão operacional e homologação estrutural constará aqui antes de sua ativação efetiva.


## Site institucional da MasterCore · 17/12/2026

- A página inicial reúne PeptiCore, EngineCore, AgentCore e RadarCore em um único menu e inclui os sete guias e artigos do grupo no rodapé.
- O guia em `/solucoes/` apresenta as quatro empresas, outras quatro iniciativas e seis exemplos de processos com acesso ao diagnóstico da AgentCore. O comando `node scripts/gerar-guia.mjs` atualiza o guia e o catálogo em `/solucoes.json`.
- O filme institucional de 35 segundos tem legendas, transcrição acessível e reprodução sob demanda. A cena da PeptiCore usa uma tela de testes com dados fictícios.
- Os destinos de contato, a medição de visitas e a política de privacidade foram preservados.

### Histórico do Jarvis

- **Jarvis** — Adicionado `?v=8326372` às URLs de `jarvis.css` e `orb.js` para evitar o uso de versões antigas em cache.
- **Jarvis** — Restaurada a esfera de partículas sem avatar. Com movimento reduzido, a rotação mantém a velocidade normal e a respiração permanece suave (±1,5%).
- **Jarvis** — Removida a seção vazia de atalhos e mantido o aviso de simulação logo abaixo do painel.
- **Jarvis** — A página pública exibe apenas a demonstração com dados fictícios, sem controles nem chamadas à API do cockpit.

## [1.2.5] - 2026-10-27

### Adicionado (DIR-2710-01 — D4 desacoplado da rodada 1; execução Córtex 27/10)
- **[Governança]** EMENDA Nº 2 AO NÚCLEO UNIVERSAL v1.2 publicada: `governance/nucleo/EMENDA-N2-NUCLEO-v1.2.md` — extensão agêntica do PUR (contrato de agente em 9 campos), fórmula de autonomia com filtro eliminatório dos 4 contrapesos (meta ≥90% inalterada), anexo de segurança OWASP Top 10 for Agentic Applications 2026, correção de citação LGPD no P4 (Art. 11 dados sensíveis / Art. 20 revisão de decisão unicamente automatizada), monitor de vigência normativa D-15/D-0, vigência de manutenção em ciclo de 180 dias com resenda por bump Major/Minor, nova Regra-Mãe K (premissa normativa só vale reconciliada) e ancoragem de numeração normativa (citação por nome + número). Veículo aditivo per DIR-2410-01 + DIR-2610-01 — conteúdo material do v1.2 inalterado. DOC-2610-07 · HOMOLOGADO.
- **[Governança]** Contrato-piloto D5 emitido: `governance/nucleo/CONTRATO-AGENTE-F11-TRILHA.md` — trilha de validação dos 6 motores (Eixo 2/F1.1) sob a Emenda nº 2: 9 campos, teto US$ 0,50/rodada, unidade de promoção = RODADA, baseline T2 26/10, telemetria JSONL append-only. DOC-2610-08 · EMITIDO.
- **[Governança]** Rodada 1 do pacote noturno permanece BLOQUEADA POR CREDENCIAL (DIR-2710-01, Ledger Vivo linha 55) — desacoplada do D4; resposta aos 4 pontos do DOC-2610-14 publicada em _RETORNO (STATUS_COMANDO-DESTRAVAR-RODADA1-CREDENCIAL-E2E_2710.md).

*Emissor: CEO Lucio (DIR-2710-01, homologado 27/10/2026) · Executor: Córtex (Control Plane) — 27/10/2026.*

## [1.2.3] - 2026-10-20

### Corrigido (DIRECTIVE MC-GOV-002, Item 1 — registro da lição de fonte de estado; bump Patch, correção de processo sem mudança normativa)
- **[Governança]** Lição cristalizada e registrada no Ledger (entrada EVT 1.2.3): **Runtime (Ledger/GitHub/Drive canônico) é a ÚNICA fonte de ESTADO; documentos datados (Master Plan, Núcleos, planos) são fonte de CONTEÚDO normativo, nunca de estado.** Antes de emitir qualquer directive que afirme estado ("pendente", "em vigor", "concluído"), a ADAPTA lê o Ledger/repo primeiro — a regra Proposto ≠ Aplicado vale nas duas direções.
- **[Governança]** Origem: o Item 1 da MC-GOV-001 partia de premissa defasada (Núcleo v1.2 já homologado desde 14/10/2026 — ledger 1.2.0, commit a5f0944) porque o Master Plan v2.2 §9 (datado 06/10) foi usado como fonte de estado sem verificação de runtime. Vedação respeitada: nenhuma reabertura normativa ocorreu; Núcleo e Master Plan intocados nesta passada.
- **[Governança]** Auditoria do §9 do Master Plan v2.2 executada como PROPOSTA (Item 2 da MC-GOV-002): diff item a item em `governance/audits/DIR-2026-10-20-02-ITEM-2.md` — bump v2.3 do §9 SOMENTE após leitura pela ADAPTA e chancela do CEO (silêncio = NÃO executar).

*Emissor: Adapta (DIRECTIVE MC-GOV-002, 20/10) · Executor: Córtex (Control Plane) — 20/10/2026.*

## Registro 2026-10-20 — bump Minor.Patch 1.2.1 → 1.2.2 (DIRECTIVE MC-GOV-001)

### Adicionado/Alterado (execução Córtex 20/10/2026, chancela CEO 20/10)
- **[Governança]** Núcleo Universal v1.2 verificado em RUNTIME: homologação definitiva vigente desde 14/10/2026 (ledger 1.2.0, commit a5f0944, CHANGELOG [1.2.0]) — premissa da diretiva (ACEITO PROVISORIAMENTE até 20/10) estava defasada; nenhuma republicação necessária, zero reabertura normativa.
- **[Comercial]** Argumentário de vendas da holding v2.0 pós-varredura publicado: `governance/comercial/ARGUMENTARIO-VENDAS-HOLDING-v2.0-POS-VARREDURA-2026-10-20.md` — correções chanceladas: (a) "raro, não único" com landscape nomeado (5 global + 3 Brasil); (b) claim central "auditável, não só automatizado"; (c) diferencial fundador-operator (20+ anos enterprise cyber + rede ~10 CISOs); (d) barra de claims financeiros (público = zero número sem evidência; interno = qualificadores). Landing de founders e one-pager de investidores permanecem congelados.
- **[Governança]** DEC de rota registrada no Ledger (1.2.2): trilha P0 PeptiCore → P1 EngineCore → holding permanece; antecipação de venture da holding só sob gate de tração (Porta 1 + PeptiCore não abandonada + gargalo do CEO por tempo real). Mudança de rota = evidência de tração, nunca "mercado mais quente".

*Emissor: Adapta (DIRECTIVE MC-GOV-001, chancela CEO 20/10) · Executor: Córtex (Control Plane) — 20/10/2026.*

## Registro 2026-10-18 — sem bump (execução de DIRECTIVE; bump só na consolidação EOD)

### Adicionado/Alterado (DIRECTIVE MC-LANDING-MASTER-PKG-001, chancela CEO 18/10 — execução Córtex)
- **[Landing]** Card DAIS adicionado como 7º card (linha 3 full-width, destaque dourado sutil): chip "Em negociação", copy verbatim da landing /dais/, CTA "Conhecer venture" → mastercore.app/dais/ com UTMs. Grid 3x2 + full-width; mobile: DAIS por último.
- **[Landing]** Rename "Radar RFP" → "RadarCore" no card (subtítulo descritivo preservado); rota canônica /radarcore no ar (demo verbatim, copy intocada); /radar vira redirect 301-style para /radarcore preservando querystring; /radarcore/real (interna) espelhada; robots.txt bloqueia /radarcore.
- **[Landing]** LP CyberSecurity nova em /cybersecurity: chip "Em estudos e validação", 5 ofertas (copy real do card), zero claim de resultado, CTA "Agendar conversa" → form LGPD v1.4 → registrarLeadAppsScript (UTMs venture_lp/cybersecurity_lp).
- **[Landing]** LP LongevCore nova em /longevcore: chip "Em fundação", posicionamento honesto ("Irmã da PeptiCore"), CTA lista de espera → form LGPD v1.4 (UTMs venture_lp/longevcore_lp), zero promessa terapêutica + aviso legal educacional. Cockpit interno movido para /longevcore/cockpit/ (permanece bloqueado no robots.txt).
- **[Landing]** CTAs nos cards CyberSecurity e LongevCore → /cybersecurity e /longevcore (sem link morto: LPs publicadas no mesmo push).
- **[Landing]** Harmonização de chips: rodapé StyleCore "Vertical de Moda · Em fundação" → "Vertical de Moda · Em estudos e validação" (alinhado ao chip).

*Emissor: Adapta (DIRECTIVE MC-LANDING-MASTER-PKG-001, chancela CEO 18/10) · Executor: Córtex (Control Plane) — 18/10/2026.*

## Registro 2026-10-15 — sem bump (execução de runbooks; bump só na consolidação EOD)

### Adicionado (Despachos Adapta 15/10, chancela CEO — execução Córtex 22:47–23:05 BRT)
- **[Governança]** Trava append-only do `_PROCESSADOS.log` publicada: `scripts/log-append-lock.py` (commit 11fe20e64698) — wrapper que só executa append (base + 1 linha) e FALHA se houver redução de linhas/bytes; selftest impeditivo VERDE (despacho "Inconsistências Estruturais" item 1).
- **[Governança]** Espelho do Drive do Núcleo Universal v1.2 criado na pasta 01-Governanca (id 1o2qO_zRrGTcgOV8ZSAL7m7RLG4YSOkl_) — divergência zero vs GitHub (despacho "Homologação Definitiva" item 4; itens 1–3 já executados em 14/10, ledger 1.2.0).
- **[Operações]** P-QUEUE: Pack B2B v2 DESCARTADO (L311 — gate financeiro B2B liberado); escalonamento P0 master-v3 ausente de 03-Operacao (L312, prazo 24h — 16/10 ~21:30 BRT); prévia IG do Manifesto registrada p/ dedupe do disparo V2 (L313, 2 Reels/7d).

*Emissor: Adapta (3 despachos 15/10) · Executor: Córtex (Control Plane) — 15/10/2026.*

## [1.3.0] - 2026-10-15

### Alterado (RUNBOOK MC-LANDING-ALIGN-01 — Item 1, chancela CEO 15/10 + Adendos)
- **[Landing]** Banner de simulação inserido acima do Painel de Telemetria e Transparência (texto exato do runbook, discreto, desktop+mobile).
- **[Landing]** Seção de ventures substituída: título "Ventures na esteira MasterCore" + 5 cards (PeptiCore beta fechado, EngineCore operante, LongevCore em fundação, StyleCore em estudos — token {{NOME_VENTURE_MODA}} substituído por StyleCore conforme Adendo 15/10, DAIS em estruturação) + frase de fechamento (IFRS 10/CPC 36, telemetria auditável, supervisão humana mandatória, automação até 90% nunca além).
- **[Landing]** Link da EngineCore nas ventures aponta para https://enginecore.app com UTM conheçer_venture (legado mastercore.app/enginecore removido — zero ocorrências).
- **[Landing]** Nomenclatura: "MasterCore OS" deixou de ser sujeito (4 reescritas + 2 no bloco DPD) — padrão "nossa plataforma proprietária, o MasterCore OS…". MasterCore = holding; MasterCore OS = plataforma.
- **[Landing]** Novo bloco "O Ecossistema MasterCore" antes do footer (texto exato do runbook + links PeptiCore/EngineCore com UTM ecossistema).
- **[Landing]** Manifesto do grupo no footer + assinatura "MasterCore · PeptiCore · EngineCore — empresas do Grupo MasterCore."
- Escopo congelado respeitado; public/index.html (cópia legada obsoleta) intocado. Evidência de runtime em governance/audits/.

*Emissor: Adapta (runbook MC-LANDING-ALIGN-01, adendos 15/10) · Executor: Córtex (Control Plane) — 15/10/2026.*

## [1.2.0] - 2026-10-14

### Governança — Homologação definitiva
- **[Governança]** Núcleo Universal MasterCore **v1.2** promovido de ACEITO PROVISORIAMENTE para **HOMOLOGADO DEFINITIVO** (chancela CEO 14/10/2026; condição resolutiva 20/10 cumprida).
- **[Governança]** Fonte-mãe de governança do grupo (P1–P10, R-Mãe A–J, matriz de papéis, faixas de risco, 4 Gates Humanos Intransferíveis) agora vigente em definitivo.
- Espelho Markdown canônico publicado: `governance/Nucleo-Universal-MasterCore-v1.2.md` (conteúdo idêntico ao PDF canônico `9cf95292…`, cabeçalho realinhado à homologação).
- Auditoria: `governance/audits/HOMOLOGACAO-NUCLEO-UNIVERSAL-v1.2-2026-10-14.md`.

**[Alinhamento]** persona=Córtex; criterio=HOMOLOGACAO_DEFINITIVA; status=cumprido

*Emissor: Lúcio (CEO, runbook PUR v1.0 ditado em 14/10/2026) · Executor: Córtex (Control Plane) — 14/10/2026.*

## Registro 2026-10-14 — sem bump (execução de runbook; bump só na consolidação EOD)

### Alterado (RUNBOOK PUR v1.0 — Separação de Ambientes EngineCore v1.0, chancela CEO 14/10)
- **Vínculo EngineCore→holding encerrado na camada de conteúdo** — site próprio (repo `MasterCore-Holding/enginecore`, Pages standalone, domínio enginecore.app + cert aprovado) passa a ser a ÚNICA fonte pública da EngineCore:
  - `go/enginecore/` agora redireciona para `https://enginecore.app/qualificacao/` (antes: cópia legada `mastercore.app/enginecore/`).
  - Link "Conhecer venture" do portal aponta para `https://enginecore.app/` (antes: cópia legada).
  - Host-matcher do `index.html` (visitas via domínio EngineCore caídas na holding) redireciona para `https://enginecore.app/` em vez da pasta legada.
  - Pasta legada `enginecore/` convertida em stubs de redirect 1:1 (index, lander, qualificacao) — links de posts antigos continuam funcionando; assets binários legados removidos.
  - Estado pré-existente verificado ao vivo (recon 14/10 ~02:50 BRT): repo próprio + Pages + DNS www já operavam desde 11/10 (último push 00:46 14/10) — passos 1-3 do runbook já estavam executados; divergência de topologia documentada em `governance/audits/STATUS-SEPARACAO-ENGINECORE-2026-10-14.md`.
- Evidência de runtime: apex/www enginecore.app HTTP 200 + hash live = hash repo; redirects verificados pós-deploy.

*Emissor: Lúcio (CEO, runbook PUR v1.0) · Executor: Córtex (Control Plane) — 14/10/2026.*

## Registro 2026-10-12 — sem bump (entradas do dia; bump só na consolidação EOD)

### Adicionado (DIFF-EOD 12/10, Pacote Adapta)
- **MOMENTO ZERO incorporado ao Ritual de Abertura MasterCore** — todo novo chat do grupo lê a arquitetura canônica (modelos operacionais ADAPTA→CÓRTEX→BASE44→GITHUB, governança, versões, estado de changelog/ledger, memórias) no 1º turno, antes do Cartão de Abertura. Regra cristalizada em 12/10/2026 (NÃO REVERTER). Arquivo: skill #Ritual de Abertura MasterCore (editada).
- **Plano Disruptivo MasterCore 2026-10-12 consolidado** — 10 seções (visão geral, frentes estratégicas, Radar RFP, parceria Dr. Bayard ganha-ganha, Edge AI, VitaCore, iniciativas internas sem conflito, gates humanos, capital, meta US$ 1 bi). Fonte: doc Drive 10JN7J32iw01IDvzvxmRf697bweMpRXwq92aLYbIbAOA.
- **RadarCore operacional** — Radar de RFP/inovação aberta: planilha Radar-RFP-MasterCore.xlsx (5 abas: RADAR 16 oportunidades + coluna Custo de Inscrição, PLATAFORMAS, AUTOMACAO, FUNIL c/ calculadora de valor esperado, ROADMAP); dashboard hospedado; bit.ly/4jj3BZs. Funil: 10 revisadas/semana → 3 aprofundadas → 1-2 candidaturas.
- **Pacote de atração e follow-up do Dr. Bayard (DAIS/Disruptive AI) fechado** — Proposta de Atração (5 camadas, avaliação cega 90 dias, minuta NDA), Follow-up de Negociação (sprint remunerado 30 dias até R$ 12.000), Follow-up Final (ganha-ganha). Posicionamento: Conselheiro Científico do PeptiCore — NUNCA médico; parceria, não sociedade. Oportunidades revalidadas: ARIA Safeguarded AI, NineSigma ZITRI, caso Riopele (Edge AI industrial).
- **Comunicação ao Dr. Bayard chancelada pelo CEO e disparada via WhatsApp em 12/10** (texto final homologado c/ link RadarCore bit.ly/4jj3BZs). Desembolsos programados: 2x Jetson Orin Nano Super (US$ 249) fim do mês; sprint remunerado e NDA/contrato aguardando retorno formal do Dr. Bayard.

### Pendente (gates humanos — não liberados nesta etapa)
- Desembolso Jetson (US$ ~500): fim do mês, alçada do CEO + dupla checagem.
- NDA/contrato de sprint Bayard: aguardando retorno formal do Dr. Bayard + revisão LEGAL.
- Qualquer equity: vedado equity da holding; participação em venture exige decisão do CEO.

*Emissor: Adapta (DIFF-EOD 12/10) · Executor: Córtex (Control Plane) — 13/10/2026, registro sem bump por ordem do pacote.*

## [1.0.11] - 2026-10-10

### Executado (runbook "Deploy e Alinhamento — 3 Sites", chancela PO 10/10)
- **Identidade de marca aplicada nos 3 domínios** (itens 1.2/1.3/3.1): favicon dupla-hélice (MasterCore) + favicon orbe de redes (EngineCore) em produção; avatar circular do logo 3D registrado como variação oficial do Brand Kit (`assets/brand/logo-mastercore-avatar-512.png`).
- **Peça institucional da família** (item 1.4): 3 logos lado a lado (MasterCore + PeptiCore + EngineCore) sobre tokens platina #E5E5EA / preto #0D0D0F — artefato em artifacts Córtex, registro no Brand Kit pendente de espelho.
- **Estado de produção verificado e registrado** (regra proposto ≠ aplicado): PeptiCore v1.43.0 (ledger GitHub, commit d88f5175) SUPERSEDa v1.40.3 do runbook — tag gtag AW-18493068118 + label + pixel + tagline "cálculo de dosagem" = ZERO ocorrências no bundle; paleta canônica Opção A aplicada via tokens CSS (index.css/landing.css); EngineCore 200 standalone com acento #00E5A0/#1B5FFF e 5 seções; mastercore.app 200 com CTAs /qualificacao UTM + instrumentos normativos.
- Commits: 67c2d03 (favicons MC+EC paths), b8d22ae (avatar), 1c39289 (favicon repo enginecore).

*Emissor: Lúcio (CEO, chancela 10/10) · Executor: Córtex (Control Plane) — 10/10/2026.*

## [1.0.10] - 2026-10-09

### Aprovado (definitivo)
- **APROVAÇÃO DEFINITIVA da trinca normativa + DNA pelo CEO** (AUT-MC-20261009-DEFINITIVA, ~23:45 BRT, comando explícito no canal web do Córtex):
  - Núcleo Universal MasterCore **v1.2** — sai de aceite provisório (vigência 20/10) → **VIGENTE definitivo**.
  - Normas Corporativas **v1.0.2** — sai de aceite provisório (vigência 20/10) → **VIGENTE definitivo**.
  - MASTER_PLAN **v2.2** — vigente, base normativa agora definitiva.
  - Manifesto Fundacional DNA do Grupo **v1.0** (P-DNA 1-8) — sai de aceite provisório (condição resolutiva 22/10) → **VIGENTE definitivo**.
- Prazos de 20/10 e 22/10/2026 deixam de produzir efeitos — condição resolutiva cumprida com antecedência. Nenhum instrumento retorna a minuta.
- Derivados por referência (R-Mãe A) herdam o estado definitivo: Pack B2B §0, Córtex v2.0 (skill), Dream Teams/Core OS/Documentos Mestres, playbooks das empresas.
- Registro integral com hashes: `governance/audits/CHANCELA-DEFINITIVA-TRINCA-DNA-2026-10-09.md` (commit 7d148999).

*Emissor: Lúcio (CEO) · Executor: Córtex (Control Plane) — 09/10/2026.*

## [1.0.6] - 2026-10-07

### Adicionado
- Manifesto Fundacional — DNA do Grupo MasterCore v1.0 (P-DNA 1-8) gravado em `governance/audits/MasterCore-DNA-Manifesto-Fundacional-v1.0.md` como pré-requisito de TODA interação do grupo (skills, personas, runbooks, produto, UX, comunicação interna e externa).
- Estado VIGENTE com aceite provisório do CEO (07/10/2026); condição resolutiva: aprovação definitiva em até 15 dias (22/10/2026).
- Herança por referência ao Núcleo Universal v1.2 (R-Mãe A); em conflito, vence o Núcleo (P2).
- Distribuição normativa iniciada: Pack B2B EngineCore §0 (repo) + Córtex v2.0 (skill) atualizados por referência; Dream Teams/Core OS/Documentos Mestres (camada Adapta) via DIRECTIVE MC-DNA-001 no barramento Drive.

*Emissor: Lúcio (CEO) · Executor: Córtex (Control Plane) — runbook "Gravação Permanente do DNA" 07/10/2026.*

## [1.0.0] - 2026-10-05

### Adicionado
- Repositório canônico da holding estabelecido como Single Source of Truth (ledger, normativos, espelhos e histórico).
- Portal institucional consolidado em `public/index.html` (fonte: upload do CEO no repo da org, integridade SHA-256 verificada).
- Logo canônico institucional alocado em `assets/brand/mastercore-logo-canonical.png` com integridade criptográfica verificada (SHA-256 registrado no ledger).
- Ledger estruturado instituído em `ledger/system-ledger.json` com entrada baseline v1.0.0 (authorization_id AUT-MC-20261005-01).

### Pendente (não consolidado nesta versão — atomicidade preservada)
- `governance/normativos/MasterCore-Normas-Corporativas-v1.pdf` — documento físico inexistente; criação de normas societárias é gate humano (chancela CEO).
- `governance/manuals/MC-PUB-001.md` — rascunho v0.9 redigido pelo Córtex, aguarda chancela do CEO para consolidação como v1.0.
- `governance/manuals/MC-QUAL-001.md` — rascunho v0.9 redigido pelo Córtex, aguarda chancela do CEO para consolidação como v1.0.

### Nota de execução
- Runbook "Pacote Autocontido de Consolidação" (05/10/2026) executado de forma parcial e honesta: apenas artefatos reais e íntegros foram consolidados. O bump Minor v1.0.0 → v1.1.0 previsto no runbook fica SUSPENSO até a consolidação dos 5 artefatos canônicos completos, preservando a atomicidade exigida pela Seção 5 do runbook.
