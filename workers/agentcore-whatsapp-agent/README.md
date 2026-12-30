# AgentCore • WhatsApp Nível 3 (LE-212-3)

Worker isolado, desligado por padrão. Use namespace AGENTCORE_WA_KV e credenciais exclusivos da AgentCore. O exemplo contém apenas nomes e configuração pública. Não há fallback para outro produto.

## Testes locais

Na raiz do repositório, com Node 24 e npm, instale o Miniflare localmente se necessário.

```sh
npm install --prefix workers/agentcore-whatsapp-agent --no-save --no-package-lock miniflare@4.20260730.0
node --test workers/agentcore-whatsapp-agent/test/*.mjs
node --test tests/*.test.mjs
```

O Miniflare executa o módulo em workerd com KV efêmero, dados sintéticos e interceptação de toda saída HTTP. Não configure credenciais reais.

## Contratos

Somente AGENTCORE_WA_ENABLED igual a `on` libera o template e o loop. Com `off`, o webhook ainda aceita opt-out autenticado. Use HTTPS para agenda e Jarvis. Todos os fetch usam redirect manual e rejeitam respostas fora de 2xx.

- YCloud usa YCLOUD_API_KEY_AGENTCORE, YCLOUD_WEBHOOK_SECRET_AGENTCORE e YCLOUD_FROM_NUMBER_AGENTCORE (E.164).
- LLM_API_KEY e LLM_MODEL atendem à API Chat Completions da OpenAI. O modelo recebe o diagnóstico, a mensagem e o último turno, com store desativado. Pode escolher apenas a pergunta sobre ticket médio T ou o convite para a conversa. O Worker acrescenta AGENTCORE_BOOKING_URL. Qualquer outra saída aciona atendimento humano.
- HUBSPOT_TOKEN_AGENTCORE precisa consultar a conta e ler e atualizar contatos do portal 52439324. O PATCH substitui a propriedade message por um resumo JSON com origem, IDs, motivo e flags. Sem jornada, busca um contato único por phone ou mobilephone. Se a identificação falhar, mantém o bloqueio e retorna 503.
- BREVO_API_KEY_AGENTCORE autentica o envio interno de contato@mastercore.app para ESCALATION_EMAIL_TO. Jarvis recebe o mesmo resumo em POST JSON para JARVIS_WEBHOOK_URL com Bearer JARVIS_WEBHOOK_SECRET. Os alertas não incluem texto livre da conversa.

### POST /internal/trigger

Use Authorization Bearer com AGENTCORE_INTERNAL_TRIGGER_SECRET e corpo JSON. O chamador autenticado fornece o ID do contato do portal, o telefone correspondente com autorização para contato e o diagnóstico.

```json
{"journey_id":"j1","contact_id":"123","to":"+12025550123","nome":"Teste","empresa":"Fictícia","processo":"triagem","gargalo":"fila"}
```

Template Meta aprovado `agentcore_diagnostico_followup_v1`, UTILITY, pt_BR. AGENTCORE_META_TEMPLATE_NAME e AGENTCORE_META_TEMPLATE_LANG selecionam o template. Parâmetros posicionais na ordem nome, empresa, processo e gargalo.

> Olá, {{1}}. Recebemos o diagnóstico que você preencheu para a {{2}} sobre {{3}} (gargalo principal: {{4}}). Para deixarmos a conta pronta antes da conversa de 15 minutos, você pode confirmar qual é o valor médio aproximado de um atendimento ou venda aí na {{2}} — ou, se preferir, já responder com dois horários bons para conversarmos? Se preferir não continuar o atendimento por WhatsApp, é só responder PARAR.

### POST /webhook/ycloud

Envie `whatsapp.inbound_message.received` com id e whatsappInboundMessage (from, to e text.body). O cabeçalho `YCloud-Signature: t=<segundos Unix>,s=<hex>` usa HMAC-SHA256 de timestamp, ponto e bytes originais. Tolerância de 300 segundos. A assinatura é verificada antes do JSON. Só o número configurado recebe eventos.

PARAR tem prioridade, inclusive durante pausa. O Worker grava stop por telefone sem expiração e registra no CRM. Pedidos sensíveis, irritação e saídas bloqueadas gravam pause com escalated verdadeiro antes das três integrações em paralelo. O reenvio do mesmo evento retoma canais pendentes. Retornos 204 para sucesso ou evento ignorado, 400 para dados inválidos, 401 para autenticação inválida e 503 para falhas externas.

## Limites do esqueleto

- A reserva journey por journey_id antecede o envio. active identifica a última jornada por telefone. Se houver reserva sem sent, confira o envio na YCloud antes de liberar nova tentativa. KV é eventualmente consistente e não garante exclusão mútua entre requisições simultâneas.
- O último turno expira em 24 horas e recibos de evento e canal em sete dias. Diagnóstico, associação, pausa e opt-out persistem. Defina retenção e revisão humana antes de produção.
- Processamento síncrono com limite de quatro segundos por chamada. Validar latência, fila durável, remetente Brevo e contrato Jarvis antes de ativar. Nenhuma integração real foi exercitada.
