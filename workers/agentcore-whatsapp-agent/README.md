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

As três flags começam em `off`. Só o valor exato `on` habilita uma marca.

| brand | Flag | Com a flag ligada |
| --- | --- | --- |
| `agentcore` | `AGENTCORE_WA_ENABLED` | Template e conversa com guardrails |
| `enginecore` | `ENGINECORE_WA_ENABLED` | 501 até existir atendimento próprio |
| `mastercore` | `MASTERCORE_WA_ENABLED` | 501 até existir atendimento próprio |

Uma marca desligada retorna 204 sem disparo. Com `off`, o webhook ainda aceita opt-out autenticado. Use HTTPS para agenda e Jarvis. Todos os fetch usam redirect manual e rejeitam respostas fora de 2xx.

- YCloud usa YCLOUD_API_KEY_MASTERCORE, YCLOUD_WEBHOOK_SECRET_MASTERCORE e YCLOUD_FROM_NUMBER_MASTERCORE (E.164).
- LLM_API_KEY e LLM_MODEL atendem à API Chat Completions da OpenAI. O modelo recebe o diagnóstico, a mensagem e o último turno, com store desativado. Pode escolher apenas a pergunta sobre ticket médio T ou o convite para a conversa. O Worker acrescenta AGENTCORE_BOOKING_URL. Qualquer outra saída aciona atendimento humano.
- HUBSPOT_TOKEN_MASTERCORE precisa consultar a conta e ler e atualizar contatos do portal 52439324. O PATCH substitui a propriedade message por um resumo JSON com origem, IDs, motivo e flags. Sem jornada, busca um contato único por phone ou mobilephone. Se a identificação falhar, mantém o bloqueio e retorna 503.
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

## Limites do esqueleto

- A reserva journey por journey_id antecede o envio. active identifica a última jornada por telefone. Se houver reserva sem sent, confira o envio na YCloud antes de liberar nova tentativa. KV é eventualmente consistente e não garante exclusão mútua entre requisições simultâneas.
- O último turno expira em 24 horas e recibos de evento e canal em sete dias. Diagnóstico, associação, pausa e opt-out persistem. Defina retenção e revisão humana antes de produção.
- Processamento síncrono com limite de quatro segundos por chamada. Validar latência, fila durável, remetente Brevo e contrato Jarvis antes de ativar. Nenhuma integração real foi exercitada.
