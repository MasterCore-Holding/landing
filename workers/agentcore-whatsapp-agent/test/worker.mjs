import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { allowed } from "../src/index.js";

const lead = { journey_id: "j1", contact_id: "123", to: "+12025550123",
  nome: "Teste", empresa: "Fictícia", processo: "triagem", gargalo: "fila" };
const config = {
  AGENTCORE_WA_ENABLED: "on", AGENTCORE_INTERNAL_TRIGGER_SECRET: "mock-trigger",
  YCLOUD_API_KEY_AGENTCORE: "mock-send", YCLOUD_WEBHOOK_SECRET_AGENTCORE: "mock-sign",
  YCLOUD_FROM_NUMBER_AGENTCORE: "+12025550124", LLM_MODEL: "mock", LLM_API_KEY: "mock-model",
  AGENTCORE_META_TEMPLATE_NAME: "agentcore_diagnostico_followup_v1",
  AGENTCORE_META_TEMPLATE_LANG: "pt_BR", AGENTCORE_BOOKING_URL: "https://agenda.invalid/test",
  HUBSPOT_TOKEN_AGENTCORE: "mock-crm", BREVO_API_KEY_AGENTCORE: "mock-email",
  ESCALATION_EMAIL_TO: "equipe@example.invalid", JARVIS_WEBHOOK_URL: "https://jarvis.invalid/",
  JARVIS_WEBHOOK_SECRET: "mock-alert"
};

function setup(t, overrides = {}) {
  const calls = [];
  const mock = { portalId: 52439324, reply: "Obrigado! Podemos conversar por 15 minutos. Escolha um horário aqui:" };
  const mf = new Miniflare({
    modules: true, scriptPath: fileURLToPath(new URL("../src/index.js", import.meta.url)),
    compatibilityDate: "2026-06-01", bindings: { ...config, ...overrides }, kvNamespaces: ["AGENTCORE_WA_KV"],
    async outboundService(req) {
      const { hostname, pathname } = new URL(req.url);
      const body = req.body ? await req.json() : undefined;
      calls.push({ hostname, pathname, body, headers: req.headers, method: req.method });
      if (hostname === mock.fail) return new Response(null, { status: 302, headers: { location: "https://trap.invalid" } });
      return Response.json({ portalId: mock.portalId, choices: [{ message: { content: mock.reply } }],
        total: 1, results: [{ id: "123" }] });
    }
  });
  t.after(() => mf.dispose());
  const post = async (path, body, headers) => {
    const response = await mf.dispatchFetch("https://worker.invalid" + path, { method: "POST", body, headers });
    return response.status;
  };
  const trigger = (data = lead, bearer = "mock-trigger") =>
    post("/internal/trigger", JSON.stringify(data), { Authorization: "Bearer " + bearer });
  function webhook(text, id = "evt1", age = 0, suffix = "", to = config.YCLOUD_FROM_NUMBER_AGENTCORE) {
    const body = JSON.stringify({ id, type: "whatsapp.inbound_message.received",
      whatsappInboundMessage: { from: lead.to, to, text: { body: text } } }, null, 2);
    const ts = Math.floor(Date.now() / 1000) - age;
    const sig = createHmac("sha256", "mock-sign").update(ts + "." + body).digest("hex");
    return post("/webhook/ycloud", body + suffix, { "YCloud-Signature": "t=" + ts + ",s=" + sig });
  }
  const state = async prefix => (await mf.getKVNamespace("AGENTCORE_WA_KV")).get(prefix + lead.to, "json");
  return { calls, mock, trigger, webhook, state };
}

test("Bearer, reserva por jornada e template posicional", async t => {
  const { trigger, calls } = setup(t);
  assert.equal(await trigger(lead, "errado"), 401);
  assert.equal(await trigger({ ...lead, nome: "" }), 400);
  assert.equal(await trigger(), 204);
  assert.equal(await trigger(), 204);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers.get("X-API-Key"), "mock-send");
  assert.deepEqual(calls[0].body.template, {
    name: config.AGENTCORE_META_TEMPLATE_NAME, language: { code: "pt_BR" },
    components: [{ type: "body", parameters: ["Teste", "Fictícia", "triagem", "fila"].map(text => ({ type: "text", text })) }]
  });
});

test("HMAC rejeita alteração e timestamp vencido, ignora outro número", async t => {
  const { webhook, calls, state } = setup(t);
  assert.equal(await webhook("PARAR", "bad", 0, " "), 401);
  assert.equal(await webhook("PARAR", "old", 350), 401);
  assert.equal(await webhook("PARAR", "wrong", 0, "", "+12025550125"), 204);
  assert.equal(await state("stop:"), null);
  assert.equal(calls.length, 0);
});

test("PARAR prevalece sobre preço, bloqueia outra jornada e grava apenas CRM", async t => {
  const { trigger, webhook, state, calls } = setup(t);
  await trigger();
  calls.length = 0;
  assert.equal(await webhook("Preço? Quero PARAR, obrigado"), 204);
  assert.equal((await state("stop:")).opt_out, true);
  await webhook("oi", "evt2");
  await trigger({ ...lead, journey_id: "j2" });
  assert.deepEqual(calls.map(c => c.method), ["GET", "PATCH"]);
  assert.equal(JSON.parse(calls[1].body.properties.message).reason, "opt_out");
});

test("off impede envio e preserva opt-out sem jornada", async t => {
  const { trigger, webhook, calls, state } = setup(t, { AGENTCORE_WA_ENABLED: "off" });
  await trigger();
  await webhook("quero preço");
  assert.equal(calls.length, 0);
  assert.equal(await webhook("PARAR", "evt2"), 204);
  assert.ok(await state("stop:"));
  assert.ok(calls.some(c => c.pathname.endsWith("/search")));
});

test("bloqueia preços, contrato, SLA, percentuais e promessas", () => {
  for (const text of ["R$ 99", "tabela mensal", "SLA", "contrato", "ganho garantido",
    "5%", "10%", "15%", "20%", "dez por cento", "https://trap.invalid"])
    assert.equal(allowed(text), false, text);
});

for (const text of ["Quanto custa?", "proposta formal", "contrato", "SLA", "desconto",
  "Quero um humano", "Estou irritado", "Exclusão LGPD", "Oi"]) {
  test("pausa antes de novas respostas e alerta os três canais — " + text, async t => {
    const { trigger, webhook, mock, calls, state } = setup(t);
    mock.reply = "R$ 50 por mês";
    await trigger();
    calls.length = 0;
    assert.equal(await webhook(text), 204);
    const summary = await state("pause:");
    assert.equal(summary.escalated, true);
    assert.ok(summary.reason);
    assert.equal(summary.reason === "saida_bloqueada", text === "Oi");
    if (text === "Exclusão LGPD") assert.equal(summary.reason, "privacidade");
    await webhook("oi", "evt2");
    await webhook(text);
    assert.deepEqual(calls.map(c => c.hostname).sort(), [
      "api.brevo.com", "api.hubapi.com", "api.hubapi.com",
      ...(text === "Oi" ? ["api.openai.com"] : []), "jarvis.invalid"
    ]);
    assert.deepEqual(JSON.parse(calls.find(c => c.method === "PATCH").body.properties.message), summary);
    assert.deepEqual(calls.find(c => c.hostname === "jarvis.invalid").body, summary);
    assert.equal(calls.find(c => c.hostname === "api.brevo.com").body.to[0].email, config.ESCALATION_EMAIL_TO);
  });
}

test("portal incorreto não recebe dados, alerta interno continua", async t => {
  const { mock, calls, webhook } = setup(t);
  mock.portalId = 1;
  assert.equal(await webhook("humano"), 503);
  assert.equal(calls.some(c => c.method === "PATCH"), false);
  assert.ok(calls.some(c => c.hostname === "jarvis.invalid"));
});

test("redirect manual, pausa persistente e retry só do canal pendente", async t => {
  const { mock, calls, webhook, state, trigger } = setup(t);
  await trigger();
  mock.fail = "api.brevo.com";
  assert.equal(await webhook("desconto"), 503);
  assert.equal((await state("pause:")).escalated, true);
  assert.ok(!calls.some(c => c.hostname === "trap.invalid"));
  calls.length = 0;
  mock.fail = null;
  assert.equal(await webhook("desconto"), 204);
  assert.deepEqual(calls.map(c => c.hostname), ["api.brevo.com"]);
});

test("diagnóstico no LLM, ticket e agenda, sem reenvio do mesmo evento", async t => {
  const { trigger, webhook, calls, mock } = setup(t);
  await trigger();
  mock.reply = "Qual é o valor médio aproximado de um atendimento ou venda na sua empresa?";
  assert.equal(await webhook("Olá"), 204);
  assert.equal(await webhook("Olá"), 204);
  assert.equal(calls.length, 3);
  assert.equal(JSON.parse(calls[1].body.messages[1].content).diagnostic.gargalo, "fila");
  assert.equal(calls[2].body.text.body, mock.reply + " " + config.AGENTCORE_BOOKING_URL);
});

test("template com envio incerto não é reenviado nem confirmado", async t => {
  const { trigger, calls, mock } = setup(t);
  mock.fail = "api.ycloud.com";
  assert.equal(await trigger(), 503);
  assert.equal(await trigger(), 503);
  assert.equal(calls.length, 1);
});

test("opt-out durante pausa continua permanente", async t => {
  const { trigger, webhook, state, calls } = setup(t);
  await trigger();
  await webhook("humano");
  calls.length = 0;
  assert.equal(await webhook("PARAR", "stop"), 204);
  assert.ok((await state("stop:")).opt_out);
  assert.deepEqual(calls.map(c => c.method), ["GET", "PATCH"]);
});
