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

As quatro flags começam em `off`. Só o valor exato `on` habilita uma marca. Apenas `WA_LIVE_SENDING_ENABLED="on"` dispensa a lista de teste. Em qualquer outro caso, `TEST_ALLOWLIST` é um **secret** CSV de números E.164 completos, sem espaços, com correspondência exata. Ausência, lista vazia ou qualquer item inválido bloqueia todos. Mantenha o exemplo vazio e fora de `[vars]`.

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

Antes de acessar contatos, valide o portal 52439324 em `/account-info/v3/details`. Use o ID da jornada ou, na ausência dele, um único resultado por phone ou mobilephone. A leitura solicita `?properties=email,message,hs_email_optout,ac_optout_whatsapp`. O PATCH preserva todo o texto, inclusive `[lgpd_aceite_agentcore_wa_email:…]`, e acrescenta em nova linha `[wa:<brand>:<event_id>] <JSON>`. O template usa `template:<journey_id>` como ID.

### Ficha Viva do AgentCore

Somente `agentcore` escreve propriedades `ac_*`. Após as travas de envio, o primeiro PATCH registra `ac_etapa_conversa=diagnostico_recebido` e usa `gargalo` como dor se não houver dor explícita. O trigger aceita os campos opcionais `dor_principal`, `ticket_medio`, `volume_mensal`, `urgencia`, `principal_objecao` e `canal_origem`, com ou sem prefixo `ac_`. Cada valor vai para a propriedade de mesmo nome com prefixo. Strings vazias, nulos, objetos e textos multilinha ou acima de 256 caracteres são omitidos. Informe apenas dados comerciais sem PII.

O Worker revalida o contato antes da reserva. Com o envio confirmado, o PATCH que acrescenta a linha em `message` registra `template_enviado`. A pergunta de ticket marca `em_qualificacao`, o convite marca `link_enviado` e a pausa para atendimento marca `escalado_humano`. Os turnos atualizam apenas dados identificados por regras locais, como “R$ 350”, “120 atendimentos por mês”, “urgente”, palavras de objeção e rótulos como “dor: fila” ou “origem: site”. Não há inferência de resultado de call. O Worker preserva `ac_resultado_call`.

Cada template, troca recebida e respondida, escalação e PARAR gera também uma Nota em `POST /crm/v3/objects/notes` associada ao contato pelo tipo 202. O resumo registra motivo, ticket identificado, dúvidas e objeções por palavras-chave, resposta permitida, agendamento e opt-out. Link enviado e agendamento informado pelo lead não comprovam reserva no calendário. O log não copia a conversa livre.

PARAR autenticado independe da lista e das flags. Primeiro persiste `stop:<number>` sem TTL. No AgentCore, o PATCH do marcador também grava `ac_optout_whatsapp="true"` e `ac_etapa_conversa="opt_out"`. O bloqueio de WhatsApp nunca é revertido e não dispensa a confirmação independente do opt-out de e-mail. Acrescenta `[opt_out_wa_email:<ISO8601>:<event_id>]`, cancela todos os e-mails com `POST /communication-preferences/v4/statuses/{email codificado}/unsubscribe-all?channel=EMAIL` e relê o contato para conferir `hs_email_optout=true`. Nunca reativa assinaturas. Falha, contato ambíguo ou e-mail ausente no cancelamento mantém o bloqueio e devolve 503. Reentrega ou novo PARAR retoma a pendência, inclusive para bloqueios antigos. **Brevo (#60) e a rotina de e-mail do Jarvis precisam consultar os mesmos quatro sinais** (stop, marcador e opt-outs de e-mail e WhatsApp).

O resumo persistente em `stop`, `pause`, `sent` ou `reply` permite retomar o CRM sem reenviar a resposta. A retomada confere linhas existentes e recibos do cancelamento e do HubSpot. Se a Nota ficou sem confirmação, consulta as associações e lê Notas em lotes antes de repetir o POST. Não há fila agendada. O chamador precisa repetir o evento após 503.

## Limites do esqueleto

- A reserva journey por journey_id antecede o envio. active identifica a última jornada por telefone. Se houver reserva sem sent, confira o envio na YCloud antes de liberar nova tentativa. KV é eventualmente consistente e não garante exclusão mútua entre requisições simultâneas. Escritas concorrentes em message e atraso de visibilidade das associações podem causar perda de atualização ou duplicação. A deduplicação cobre retries sequenciais com estado visível.
- O último turno expira em 24 horas e recibos de evento e dos alertas internos em sete dias. Resumos de resposta e recibos do CRM persistem. Diagnóstico, associação, pausa e opt-out persistem. Defina retenção e revisão humana antes de produção.
- Processamento síncrono com limite de quatro segundos por chamada. Validar latência, fila durável, remetente Brevo e contrato Jarvis antes de ativar. Nenhuma integração real foi exercitada.
