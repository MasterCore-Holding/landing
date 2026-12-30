import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { allowed } from "../src/index.js";

const lead = { brand: "agentcore", journey_id: "j1", contact_id: "123", to: "+12025550123",
  nome: "Teste", empresa: "Fictícia", processo: "triagem", gargalo: "fila" };
const config = {
  AGENTCORE_WA_ENABLED: "on", WA_INTERNAL_TRIGGER_SECRET: "mock-trigger",
  YCLOUD_API_KEY_MASTERCORE: "mock-send", YCLOUD_WEBHOOK_SECRET_MASTERCORE: "mock-sign",
  YCLOUD_FROM_NUMBER_MASTERCORE: "+12025550124", LLM_MODEL: "mock", LLM_API_KEY: "mock-model",
  AGENTCORE_META_TEMPLATE_NAME: "agentcore_diagnostico_followup_v1",
  AGENTCORE_META_TEMPLATE_LANG: "pt_BR", AGENTCORE_BOOKING_URL: "https://agenda.invalid/test",
  HUBSPOT_TOKEN_MASTERCORE: "mock-crm", BREVO_API_KEY_MASTERCORE: "mock-email",
  ESCALATION_EMAIL_TO: "equipe@example.invalid", JARVIS_WEBHOOK_URL: "https://jarvis.invalid/",
  JARVIS_WEBHOOK_SECRET: "mock-alert"
};

function setup(t, overrides = {}) {
  const calls = [];
  const mock = { portalId: 52439324, reply: "Obrigado! Podemos conversar por 15 minutos. Escolha um horário aqui:" };
  const mf = new Miniflare({
    modules: true, scriptPath: fileURLToPath(new URL("../src/index.js", import.meta.url)),
    compatibilityDate: "2026-06-01", bindings: { ...config, ...overrides }, kvNamespaces: ["MASTERCORE_WA_KV"],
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
  function webhook(text, id = "evt1", age = 0, suffix = "", to = config.YCLOUD_FROM_NUMBER_MASTERCORE) {
    const body = JSON.stringify({ id, type: "whatsapp.inbound_message.received",
      whatsappInboundMessage: { from: lead.to, to, text: { body: text } } }, null, 2);
    const ts = Math.floor(Date.now() / 1000) - age;
    const sig = createHmac("sha256", "mock-sign").update(ts + "." + body).digest("hex");
    return post("/webhook/ycloud", body + suffix, { "YCloud-Signature": "t=" + ts + ",s=" + sig });
  }
  const state = async prefix => (await mf.getKVNamespace("MASTERCORE_WA_KV")).get(prefix + lead.to, "json");
  return { calls, mock, trigger, webhook, state, kv: () => mf.getKVNamespace("MASTERCORE_WA_KV") };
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
  assert.equal((await state("stop:")).source, "mastercore_waba");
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
    const summary = await state("brand:agentcore:pause:");
    assert.equal(summary.brand, "agentcore");
    assert.equal(summary.source, "agentcore_whatsapp");
    assert.deepEqual(JSON.parse(calls.find(c => c.hostname === "api.brevo.com").body.textContent), summary);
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
  assert.equal(calls.find(c => c.hostname === "jarvis.invalid").body.source, "mastercore_waba");
});

test("redirect manual, pausa persistente e retry só do canal pendente", async t => {
  const { mock, calls, webhook, state, trigger } = setup(t);
  await trigger();
  mock.fail = "api.brevo.com";
  assert.equal(await webhook("desconto"), 503);
  assert.equal((await state("brand:agentcore:pause:")).escalated, true);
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
  assert.match(calls[1].body.messages[0].content, /AgentCore, do Grupo MasterCore/);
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

test("brand obrigatório e exato, mesmo com flags desligadas", async t => {
  const { trigger, calls } = setup(t, { AGENTCORE_WA_ENABLED: "off" });
  for (const brand of [undefined, null, "pepticore", "AgentCore", "outra", ["agentcore"], "__proto__"])
    assert.equal(await trigger({ ...lead, brand }), 400);
  assert.equal(calls.length, 0);
});

for (const brand of ["enginecore", "mastercore"]) {
  for (const flag of ["off", "on"]) {
    test(brand + " " + flag + " nunca usa a jornada AgentCore", async t => {
      const { trigger, webhook, calls, kv, state } = setup(t, { [brand.toUpperCase() + "_WA_ENABLED"]: flag });
      await trigger();
      calls.length = 0;
      const db = await kv();
      const active = { brand, journey_id: lead.journey_id };
      await db.put("active:" + lead.to, JSON.stringify(active));
      const status = flag === "on" ? 501 : 204;
      assert.equal(await trigger({ ...lead, brand }), status);
      assert.equal(await webhook("humano"), status);
      assert.equal(await webhook("oi"), status);
      assert.equal(calls.length, 0);
      assert.equal(await webhook("PARAR"), 204);
      const summary = JSON.parse(calls.at(-1).body.properties.message);
      assert.equal(summary.brand, brand);
      assert.equal(summary.source, brand + "_whatsapp");
      assert.equal(summary.contact_id, undefined);
      assert.deepEqual(await state("stop:"), summary);
      calls.length = 0;
      for (const target of ["agentcore", brand])
        assert.equal(await trigger({ ...lead, brand: target, journey_id: "nova" }), 204);
      assert.equal(calls.length, 0);
    });
  }
}

test("mesmos IDs em outra marca não interferem em reserva, turno, pausa e recibos", async t => {
  const { trigger, webhook, calls, kv, state } = setup(t);
  const db = await kv();
  const keys = ["journey:j1", "sent:j1", "turn:j1", "pause:" + lead.to, "done:evt1",
    "done:evt2", ...["hubspot", "brevo", "jarvis"].map(c => "notify:" + c + ":evt2")];
  for (const key of keys) await db.put("brand:enginecore:" + key, '"isolado"');
  assert.equal(await trigger(), 204);
  assert.deepEqual(await state("active:"), { brand: "agentcore", journey_id: "j1" });
  assert.equal(await webhook("olá"), 204);
  assert.equal(JSON.parse(calls[1].body.messages[1].content).previous, null);
  assert.equal(await webhook("humano", "evt2"), 204);
  for (const key of keys) {
    assert.ok(await db.get("brand:agentcore:" + key), key);
    assert.equal(await db.get("brand:enginecore:" + key), '"isolado"');
    assert.equal(await db.get(key), null);
  }
});

test("ponteiro inválido ou de outro telefone não libera contexto nem impede PARAR", async t => {
  const { trigger, webhook, calls, kv, state } = setup(t);
  await trigger({ ...lead, to: "+12025550125" });
  const db = await kv();
  calls.length = 0;
  for (const raw of [JSON.stringify({ brand: "agentcore", journey_id: "j1" }),
    JSON.stringify({ brand: "pepticore", journey_id: "j1" }), "journey:j1"]) {
    await db.put("active:" + lead.to, raw);
    assert.equal(await webhook("oi"), 204);
    assert.equal(await webhook("humano"), 204);
  }
  assert.equal(calls.length, 0);
  assert.equal(await webhook("PARAR"), 204);
  assert.equal((await state("stop:")).source, "mastercore_waba");
});
