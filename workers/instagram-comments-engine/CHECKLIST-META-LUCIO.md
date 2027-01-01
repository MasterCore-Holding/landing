# LE-213 · Autorização Meta pelo navegador do Lucio

**Preparação futura.** Sem terminal, box ou publicação. Mantenha as três flags em `off` e o cron vazio. Use Standard Access apenas para ativos próprios e usuários com função no app. Se a Meta exigir revisão ou acesso adicional, pare.

## 1. Separar os ativos

- [ ] No Meta Business Suite, confira em **Configurações → Contas** se cada Instagram profissional está vinculado à Página correta e se seu perfil já tem acesso. Não altere permissões.
- [ ] Em [Meus apps](https://developers.facebook.com/apps/), selecione o app do grupo para MasterCore, AgentCore e EngineCore. Use outro app e sessão separada para PeptiCore. Confira **Instagram API com Facebook Login** em cada app.

## 2. Repetir para cada uma das quatro marcas

- [ ] No [Explorador da API Graph](https://developers.facebook.com/tools/explorer/), selecione o app correto e a versão v25.0. Em **Obter token de acesso do usuário**, marque `instagram_basic`, `instagram_manage_comments`, `pages_show_list` e `pages_read_engagement`. Reserve `instagram_manage_messages` para DM futura.
- [ ] Clique em **Gerar token de acesso**, revise a autorização e selecione somente a Página e o Instagram da marca. Confira se a seleção preserva autorizações anteriores. Não copie o token para chats, arquivos, URLs ou prints.
- [ ] Execute **GET** `me/accounts?fields=id,name,instagram_business_account{id,username}`. Confira o @ e anote o **id de instagram_business_account**, diferente do ID da Página. No seletor de tokens, escolha **Obter token de acesso da Página** e a Página conferida. Valide com **GET** `me?fields=id,instagram_business_account{id,username}`. Confira validade no [Depurador de tokens](https://developers.facebook.com/tools/debug/accesstoken/) e programe renovação antes de expirar.

## 3. Conferir com o responsável Cloudflare antes de ligar

- [ ] Em **Workers & Pages → Worker → Settings → Variables and Secrets**, use **Secret** para `IG_<MARCA>_TOKEN` (token de Página distinto). Substitua `<MARCA>` por MASTERCORE, AGENTCORE e ENGINECORE em `mastercore-ig-comments`, ou apenas PEPTICORE em `pepticore-ig-comments`. Confira as variáveis de cada marca com o mesmo prefixo e sufixos `ACCOUNT_ID`, `CONTEXT`, `KEYWORD` e `LINK` (HTTPS oficial).
- [ ] Secrets separados por Worker: `META_APP_SECRET` do respectivo app, `META_VERIFY_TOKEN`, `IG_INTERNAL_SECRET`, `IG_APPROVAL_SECRET`, `JARVIS_WEBHOOK_URL` e `JARVIS_WEBHOOK_SECRET`. Use valores distintos e destinos isolados. Confira KV exclusivo, BRAND_QUEUE SQLite e AI no plano gratuito.
- [ ] Quando houver endpoint autorizado, em **Webhooks → Instagram** use a URL HTTPS do Worker com `/webhook/meta`, o respectivo `META_VERIFY_TOKEN` e o campo `comments`. Confira a assinatura da conta no app. Não ative entregas com o motor desligado. Não clique em Deploy nesta etapa.
