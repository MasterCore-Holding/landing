# AgentCore • WhatsApp Nível 3 (LE-212-3)

Um único número YCloud da WABA MasterCore atende AgentCore, EngineCore e MasterCore. O namespace `MASTERCORE_WA_KV` e as credenciais da WABA são exclusivos desse grupo de jornadas. PeptiCore fica fora deste Worker, sem compartilhar número, KV ou credenciais.

## Testes locais

Na raiz do repositório, com Node 24 e npm, instale o Miniflare localmente se necessário.

```sh
npm install --prefix workers/agentcore-whatsapp-agent --no-save --no-package-lock miniflare@4.20260730.0
node --test workers/agentcore-whatsapp-agent/test/*.mjs
node --test tests/*.test.mjs
```

O Miniflare executa o módulo em workerd com KV efêmero, dados sintéticos e interceptação de toda saída HTTP. Não configure credenciais reais.

## Contratos

As cinco flags começam em `off`. Só o valor exato `on` habilita uma marca. Apenas `WA_LIVE_SENDING_ENABLED="on"` dispensa a lista de teste. Em qualquer outro caso, `TEST_ALLOWLIST` é um **secret** CSV de números E.164 completos, sem espaços, com correspondência exata. Ausência, lista vazia ou qualquer item inválido bloqueia todos. Mantenha o exemplo vazio e fora de `[vars]`.

A trava vale para as três marcas antes da reserva e do LLM e dentro de `send()`, inclusive em reenvios. Bloqueios retornam 204. Antes de contatar o lead, o Worker verifica stop, pausa, portal e contato. Marcador `[opt_out_wa_email:…]`, `hs_email_optout=true` ou `ac_optout_whatsapp=true` impede envio mesmo em modo live. Falha de leitura retorna 503 sem envio.

| brand | Flag | Com a flag ligada |
| --- | --- | --- |
| `agentcore` | `AGENTCORE_WA_ENABLED` | Template e conversa com guardrails |
| `enginecore` | `ENGINECORE_WA_ENABLED` | 501 até existir atendimento próprio |
| `mastercore` | `MASTERCORE_WA_ENABLED` | 501 até existir atendimento próprio |

Uma marca desligada retorna 204 sem disparo. Com `off`, o webhook ainda aceita opt-out autenticado. Use HTTPS para agenda e Jarvis. Todos os fetch usam redirect manual e rejeitam respostas fora de 2xx.

- YCloud usa YCLOUD_API_KEY_MASTERCORE, YCLOUD_WEBHOOK_SECRET_MASTERCORE e YCLOUD_FROM_NUMBER_MASTERCORE (E.164).
- LLM_API_KEY e LLM_MODEL atendem à API Chat Completions da OpenAI. O modelo recebe o diagnóstico, a mensagem e o último turno, com store desativado. Pode escolher apenas a pergunta sobre ticket médio T ou o convite para a conversa. O Worker acrescenta AGENTCORE_BOOKING_URL. Qualquer outra saída aciona atendimento humano.
- HUBSPOT_TOKEN_MASTERCORE precisa consultar a conta, ler e atualizar contatos, cancelar assinaturas com `communication_preferences.write`, criar Notas com `crm.objects.notes.write` e ler notas associadas para conciliar respostas perdidas. O Worker usa as propriedades existentes, sem alterar o esquema.
- BREVO_API_KEY_MASTERCORE autentica o envio interno de contato@mastercore.app para ESCALATION_EMAIL_TO. Jarvis recebe o mesmo resumo em POST JSON para JARVIS_WEBHOOK_URL com Bearer JARVIS_WEBHOOK_SECRET. Os alertas não incluem texto livre da conversa.

### POST /internal/trigger

Use Authorization Bearer com WA_INTERNAL_TRIGGER_SECRET e corpo JSON. O campo `brand` é obrigatório e aceita apenas os três valores da tabela. Ausência, `pepticore` ou outro valor retorna 400 antes da consulta às flags. O chamador autenticado fornece o ID do contato do portal, o telefone correspondente com autorização para contato e o diagnóstico.

```json
{"brand":"agentcore","journey_id":"j1","contact_id":"123","to":"+12025550123","nome":"Teste","empresa":"Fictícia","processo":"triagem","gargalo":"fila"}
```

Template Meta `agentcore_diagnostico_followup_v1`, UTILITY, pt_BR. AGENTCORE_META_TEMPLATE_NAME e AGENTCORE_META_TEMPLATE_LANG selecionam o template. Parâmetros posicionais na ordem nome, empresa, processo e gargalo.

```text
Olá, {{1}}, aqui é da AgentCore, do Grupo MasterCore. Recebemos o diagnóstico que você preencheu para a {{2}} sobre {{3}} (gargalo principal: {{4}}).

Para deixarmos a conta pronta antes da conversa de 15 minutos, você pode confirmar qual é o valor médio aproximado de um atendimento ou venda aí na {{2}} — ou, se preferir, já responder com dois horários bons para conversarmos?

Se preferir não continuar o atendimento por WhatsApp, é só responder PARAR.
```

### POST /webhook/ycloud

Envie `whatsapp.inbound_message.received` com id e whatsappInboundMessage (from, to e text.body). O cabeçalho `YCloud-Signature: t=<segundos Unix>,s=<hex>` usa HMAC-SHA256 de timestamp, ponto e bytes originais. Tolerância de 300 segundos. A assinatura é verificada antes do JSON. Só o número configurado recebe eventos.

O ponteiro `active:<number>` guarda JSON `{ "brand": "agentcore", "journey_id": "j1" }`. A conversa exige uma jornada confirmada com a mesma marca, ID e telefone. O prefixo `brand:<brand>:` separa `journey:<journey_id>`, `sent:<journey_id>`, `turn:<journey_id>`, `pause:<number>`, `done:<event_id>` e `notify:<channel>:<event_id>`.

PARAR tem prioridade, inclusive durante pausa ou com todas as flags desligadas. O bloqueio `stop:<number>` vale para as três marcas e resulta em 204 nos próximos disparos, inclusive antes do 501. Os resumos incluem `brand` e `source` igual a `<brand>_whatsapp`. Sem ponteiro válido, o opt-out usa `mastercore_waba` nos dois campos. Na ausência de ponteiro, pedidos sensíveis também geram alertas com essa origem quando alguma marca está habilitada, sem acessar diagnóstico ou LLM. Ponteiros corrompidos são ignorados. O Worker grava stop por telefone sem expiração e registra no CRM. Pedidos sensíveis, irritação e saídas bloqueadas gravam pause com escalated verdadeiro antes das três integrações em paralelo. O reenvio do mesmo evento retoma canais pendentes. Retornos 204 para sucesso ou evento ignorado, 400 para dados inválidos, 401 para autenticação inválida e 503 para falhas externas.

## HubSpot e retomada

Antes de acessar contatos, valide o portal 52439324 em `/account-info/v3/details`. Use o ID da jornada ou, na ausência dele, um único resultado por phone ou mobilephone. A leitura solicita `?properties=email,message,hs_email_optout,ac_optout_whatsapp,ac_etapa_conversa,ac_resultado_call`. O PATCH preserva todo o texto, inclusive `[lgpd_aceite_agentcore_wa_email:…]`, e acrescenta em nova linha `[wa:<brand>:<event_id>] <JSON>`. O template usa `template:<journey_id>` como ID.

### Ficha Viva do AgentCore

Somente `agentcore` escreve propriedades `ac_*`. Após as travas de envio, o primeiro PATCH registra `ac_etapa_conversa=diagnostico_recebido` e usa `gargalo` como dor se não houver dor explícita. O trigger aceita os campos opcionais `dor_principal`, `ticket_medio`, `volume_mensal`, `urgencia`, `principal_objecao` e `canal_origem`, com ou sem prefixo `ac_`. Cada valor vai para a propriedade de mesmo nome com prefixo. Strings vazias, nulos, objetos e textos multilinha ou acima de 256 caracteres são omitidos. Informe apenas dados comerciais sem PII.

O Worker revalida o contato antes da reserva. Com o envio confirmado, o PATCH que acrescenta a linha em `message` registra `template_enviado`. A pergunta de ticket marca `em_qualificacao`, o convite marca `link_enviado` e a pausa para atendimento marca `escalado_humano`. Os turnos atualizam apenas dados identificados por regras locais, como “R$ 350”, “120 atendimentos por mês”, “urgente”, palavras de objeção e rótulos como “dor: fila” ou “origem: site”. Não há inferência de resultado de call. Os turnos da v1A preservam `ac_resultado_call`.

Cada template, troca recebida e respondida, escalação e PARAR gera também uma Nota em `POST /crm/v3/objects/notes` associada ao contato pelo tipo 202. O resumo registra motivo, ticket identificado, dúvidas e objeções por palavras-chave, resposta permitida, agendamento e opt-out. Link enviado e agendamento informado pelo lead não comprovam reserva no calendário. O log não copia a conversa livre.

PARAR autenticado independe da lista e das flags. Primeiro persiste `stop:<number>` sem TTL. No AgentCore, o PATCH do marcador também grava `ac_optout_whatsapp="true"` e `ac_etapa_conversa="opt_out"`. O bloqueio de WhatsApp nunca é revertido e não dispensa a confirmação independente do opt-out de e-mail. Acrescenta `[opt_out_wa_email:<ISO8601>:<event_id>]`, cancela todos os e-mails com `POST /communication-preferences/v4/statuses/{email codificado}/unsubscribe-all?channel=EMAIL` e relê o contato para conferir `hs_email_optout=true`. Nunca reativa assinaturas. Falha, contato ambíguo ou e-mail ausente no cancelamento mantém o bloqueio e devolve 503. Reentrega ou novo PARAR retoma a pendência, inclusive para bloqueios antigos. **Brevo (#60) e a rotina de e-mail do Jarvis precisam consultar os mesmos quatro sinais** (stop, marcador e opt-outs de e-mail e WhatsApp).

O resumo persistente em `stop`, `pause`, `sent` ou `reply` permite retomar o CRM sem reenviar a resposta. A retomada confere linhas existentes e recibos do cancelamento e do HubSpot. Se a Nota ficou sem confirmação, consulta as associações e lê Notas em lotes antes de repetir o POST. Não há fila agendada. O chamador precisa repetir o evento após 503.

## Limites do esqueleto

- A reserva journey por journey_id antecede o envio. active identifica a última jornada por telefone. Se houver reserva sem sent, confira o envio na YCloud antes de liberar nova tentativa. KV é eventualmente consistente e não garante exclusão mútua entre requisições simultâneas. Escritas concorrentes em message e atraso de visibilidade das associações podem causar perda de atualização ou duplicação. A deduplicação cobre retries sequenciais com estado visível.
- O último turno expira em 24 horas e recibos de evento e dos alertas internos em sete dias. Resumos de resposta e recibos do CRM persistem. Diagnóstico, associação, pausa e opt-out persistem. Defina retenção e revisão humana antes de produção.
- Processamento síncrono com limite de quatro segundos por chamada. Validar latência, fila durável, remetente Brevo e contrato Jarvis antes de ativar. Nenhuma integração real foi exercitada.

## LE-215 · Circuito AgentCore v1B

O mesmo Worker tem um único cron UTC `*/5 * * * *`. Só executa o circuito com
`AGENTCORE_CIRCUITO_ENABLED="on"`, `AGENTCORE_WA_ENABLED="on"` e remetente
`YCLOUD_FROM_NUMBER_MASTERCORE=+5511955099200`. Todas as flags ficam em `off`
no exemplo. Nenhuma chamada nova ocorre nessa configuração. Não há integração com PeptiCore.
A v1A continua tratando PARAR. Todo envio AgentCore, inclusive da v1A, exige agora o marcador
`[lgpd_aceite_agentcore_wa_email:...]` no início de uma linha de `message`. A trava compartilhada
revalida a lista de teste (salvo live explícito), portal 52439324, contato, `stop:<E.164>`,
`brand:agentcore:pause:<E.164>`, `[opt_out_wa_email:...]` e `hs_email_optout`.
Antes de cada confirmação, lembrete ou no-show, o Worker relê o contato.
`ac_optout_whatsapp=true` ou `ac_etapa_conversa=opt_out` bloqueia o envio e protege a etapa.
O circuito nunca altera o opt-out de WhatsApp. Mesmo com bloqueio, registra o resultado da call, o histórico e a Nota.
Leitura incompleta ou falha bloqueia a saída.

### Agenda externa e OAuth

A [agenda de diagnóstico](https://calendar.app.google/6xmSfBJbbZ9Xi7qPA) é administrada no Google.
O formulário pede Nome, Sobrenome, E-mail, Empresa e WhatsApp. A agenda controla as janelas
de segunda a sexta, 9h–10h, 12h–14h e 17h–18h em America/Sao_Paulo, duração de 15 minutos,
antecedência de 2 horas e intervalo de 15 minutos somente ao redor de compromissos reservados.
O Worker não cria bloqueios, edita eventos nem verifica a configuração da página pública.

Além dos secrets da v1A, `GOOGLE_CALENDAR_CREDENTIALS_MASTERCORE` recebe uma string JSON
com três campos obrigatórios, `client_id`, `client_secret` e `refresh_token`. A autorização OAuth
offline deve conceder unicamente `https://www.googleapis.com/auth/calendar.events.readonly`
ou `https://www.googleapis.com/auth/calendar.readonly`. O POST de renovação em
`oauth2.googleapis.com/token` precisa devolver esse único escopo. O token de acesso vive só na execução.
Nunca copie credenciais para o repositório.

O GET events.list consulta apenas contato@mastercore.app com showDeleted, de 24 horas atrás a
90 dias à frente. Só entra evento confirmado de 15 minutos com título exato
“AgentCore — Conversa de Diagnóstico (15 min)”. As respostas vêm de linhas de descrição
com rótulo e valor após dois-pontos ou na linha seguinte. Um único convidado externo pode
fornecer e-mail e nome. O sobrenome não é necessário para o contato. O telefone aceita E.164
ou DDD e número brasileiro. O Meet deve vir de hangoutLink ou conferenceData.
A busca no CRM usa OR entre email, phone e mobilephone. Zero, múltiplos resultados ou
dados conflitantes suspendem os disparos e geram alerta ao Jarvis. Um cancelamento com
apenas id e status recupera o estado anterior. A ausência na listagem não comprova cancelamento.
Remarcar o mesmo id invalida o horário anterior. Um novo id após falta do mesmo contato
também pode gerar resgate.

### Fluxo e recuperação

- A primeira leitura confirma a reserva. Com sendTime de entrada da mesma linha há menos de
  24 horas, a confirmação usa texto com data, hora e Meet. Fora disso usa o template
  UTILITY pt_BR `agentcore_call_lembrete_v1` com nome, DD/MM/AAAA, hora local (9h30) e Meet.
  O lembrete usa o mesmo template. `AGENTCORE_REMINDER_MINUTES` aceita 1–1440, padrão 60,
  fixado na reserva. Confirmação dentro da janela ou até cinco minutos antes dela já cobre o lembrete.
  Sem Meet há alerta e nova leitura, sem parâmetros vazios.
- A 30 minutos da conversa, o Jarvis recebe POST HTTPS com Bearer JARVIS_WEBHOOK_SECRET
  em JARVIS_WEBHOOK_URL, Idempotency-Key por evento, horário e tipo. O briefing informa
  nome, empresa, gargalo, ticket, origem, histórico resumido e objeção marcada como hipótese.
  Campos ausentes usam “não informado”. O trigger admite `origem` opcional. As últimas 20
  interações registram categorias, dúvidas, respostas e objeções, sem transcrição livre.
- Após o fim, o Jarvis recebe um pedido de confirmação se a presença estiver indefinida.
  Somente `faltou` explícito autoriza `agentcore_call_noshow_v1` com nome e hora original
  no mesmo dia local. O link fixo já está no template. A próxima reserva após falta gera resgate.
- Agendamento, remarcação, cancelamento, compareceu, faltou e resgate usam o registro v1A
  com event_id por id, instante e status, Nota CRM associada e linha JSON em message.
  A chave de tentativa da Nota permite conciliação. O mesmo PATCH de `message` atualiza
  os campos existentes da Ficha Viva do portal 52439324 conforme a tabela abaixo.
  Uma reserva de envio sem recibo gera alerta `conciliar_*`. Verifique a YCloud antes de
  qualquer intervenção. O cron não repete automaticamente um envio de resultado incerto.
- Os dados novos usam somente MASTERCORE_WA_KV sob `brand:agentcore:circuito:`.
  Perfis expiram em 90 dias e eventos em 90 dias após o horário ou a última atualização,
  o que ocorrer depois. Métricas e recibos persistem. KV é eventualmente consistente,
  sem transação entre CRM, KV e YCloud. Mantenha um único agendador. Execuções concorrentes
  e falhas entre efeito e recibo exigem conciliação.

| Evento | `ac_etapa_conversa` | `ac_resultado_call` |
| --- | --- | --- |
| Agendamento | `call_agendada` | `pendente` |
| Remarcação | `call_agendada` | `remarcada` |
| Remarcação após `no_show` ou resgate pelo KV | `resgatado` | `resgatada` |
| Cancelamento | preservada | `cancelada` |
| Presença explícita | `compareceu` | `compareceu` |
| Falta explícita | `no_show` | `no_show` |

### Operação interna

POST JSON com `Authorization: Bearer <WA_INTERNAL_TRIGGER_SECRET>`. Exemplos sintéticos.

- `/internal/circuito/presenca` recebe
  `{"evento":"abc123","horario":"2027-01-04T12:30:00Z","status":"compareceu"}`.
  Aceita também `faltou`. Retorna 202 para processamento no cron, 204 para repetição e 409
  para reserva inexistente, cancelada, horário divergente, chamada em curso ou decisão conflitante.
- `/internal/circuito/relatorio` recebe
  `{"inicio":"2027-01-04T00:00:00-03:00","fim":"2027-01-11T00:00:00-03:00"}`.
  O início é inclusivo e o fim exclusivo. Na primeira execução de cada semana local (segunda a domingo)
  o Jarvis recebe a semana anterior. Conta diagnósticos enviados, respostas recebidas, agendamentos novos,
  comparecimentos, resgates e opt-outs atribuídos à jornada. Cada envio aceita totalPrice em BRL
  da YCloud ou atualização assinada whatsapp.message.updated pelo mesmo id de saída.
  Sem valores completos em reais o custo fica null. Sem agendamentos o quociente também fica null.

O cron ligado executa até 288 vezes/dia, lista o índice KV por metadados, lê até cinco páginas
de 250 eventos e processa três reservas por rodada. Páginas incompletas interrompem a rodada.
O lote pode atrasar notificações. Verifique as cotas compartilhadas do plano gratuito antes de
qualquer ativação (1.000 escritas e 1.000 listagens KV por dia, 100.000 leituras por dia,
50 subrequisições externas por execução). Cada página KV e cada relatório consomem cota.
Sem garantia de custo zero com serviços externos ligados. Os testes interceptam toda saída
e não exigem publicação ou credenciais reais.
