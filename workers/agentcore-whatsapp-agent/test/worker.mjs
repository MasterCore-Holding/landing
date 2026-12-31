import { track } from "./fixtures/history.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { allowed } from "../src/index.js";

const lead = { brand: "agentcore", journey_id: "j1", contact_id: "123", to: "+12025550123",
  nome: "Teste", empresa: "Fictícia", processo: "triagem", gargalo: "fila" };
const config = {
  TEST_ALLOWLIST: lead.to, WA_LIVE_SENDING_ENABLED: "off", AGENTCORE_WA_ENABLED: "on", WA_INTERNAL_TRIGGER_SECRET: "mock-trigger",
  YCLOUD_API_KEY_MASTERCORE: "mock-send", YCLOUD_WEBHOOK_SECRET_MASTERCORE: "mock-sign",
  YCLOUD_FROM_NUMBER_MASTERCORE: lead.to, LLM_MODEL: "mock", LLM_API_KEY: "mock-model",
  AGENTCORE_META_TEMPLATE_NAME: "agentcore_diagnostico_followup_v1",
  AGENTCORE_META_TEMPLATE_LANG: "pt_BR", AGENTCORE_BOOKING_URL: "https://agenda.invalid/test",
  HUBSPOT_TOKEN_MASTERCORE: "mock-crm", BREVO_API_KEY_MASTERCORE: "mock-email",
  ESCALATION_EMAIL_TO: "equipe@example.invalid", JARVIS_WEBHOOK_URL: "https://jarvis.invalid/",
  JARVIS_WEBHOOK_SECRET: "mock-alert"
};

const consent = "Texto anterior\n[lgpd_aceite_agentcore_wa_email:teste]";
const notes = calls => calls.filter(c => c.pathname === "/crm/v3/objects/notes");
const sends = calls => calls.filter(c => c.hostname === "api.ycloud.com");
const models = calls => calls.filter(c => c.hostname === "api.openai.com");
const patches = calls => calls.filter(c => c.method === "PATCH");

function setup(t, overrides = {}) {
  const calls = [];
  const mock = { total: 1, properties: { message: consent, email: "teste+wa@example.invalid", hs_email_optout: null, ac_optout_whatsapp: null, ac_etapa_conversa: null },
    portalId: 52439324, reply: "Obrigado! Podemos conversar por 15 minutos. Escolha um horário aqui:" };
  track(mock);
  const mf = new Miniflare({
    cf: false,
    modules: true, modulesRules: [{ type: "ESModule", include: ["**/*.js"] }], scriptPath: fileURLToPath(new URL("../src/index.js", import.meta.url)),
    compatibilityDate: "2026-06-01", bindings: { ...config, ...overrides }, kvNamespaces: ["MASTERCORE_WA_KV"],
    async outboundService(req) {
      const { hostname, pathname, search } = new URL(req.url);
      const raw = await req.text();
      const body = raw ? JSON.parse(raw) : undefined;
      calls.push({ hostname, pathname, search, body, headers: req.headers, method: req.method });
      if (pathname.endsWith("/associations/notes")) return Response.json({ results: mock.saved ? [{ id: "42" }] : [] });
      if (pathname.endsWith("/notes/batch/read")) return Response.json({ results: [mock.saved] });
      if (mock.lost && pathname.endsWith("/notes")) {
        mock.saved = body;
        return new Response(null, { status: 504 });
      }
      if (hostname === mock.fail || pathname.endsWith(mock.failPath)) return new Response(null, { status: 302, headers: { location: "https://trap.invalid" } });
      if (pathname.endsWith("/123")) {
        if (req.method === "PATCH" && mock.race && body.properties.message) {
          const status = mock.race;
          delete mock.race;
          mock.properties.message += concurrent;
          mock.properties.ac_etapa_conversa = "opt_out";
          mock.properties.ac_optout_whatsapp = "true";
          mock.properties.hs_email_optout = "true";
          mock.snapshot();
          if (status !== 200) return new Response(null, { status });
        }
        if (req.method === "PATCH" && mock.failPatch) return new Response(null, { status: 503 });
        if (req.method === "PATCH") {
          Object.assign(mock.properties, body.properties);
          if (mock.hideHistory) mock.gap = true;
        }
        else assert.equal(search, "?properties=email,message,hs_email_optout,ac_optout_whatsapp,ac_etapa_conversa,ac_resultado_call&propertiesWithHistory=message,ac_etapa_conversa");
        return Response.json(mock.snapshot());
      }
      if (pathname.endsWith("/unsubscribe-all") && !mock.delay) mock.properties.hs_email_optout = "true";
      return Response.json({ portalId: mock.portalId, choices: [{ message: { content: mock.reply } }],
        total: mock.total, results: [{ id: "123" }] });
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
  assert.equal(sends(calls).length, 1);
  assert.equal(sends(calls)[0].headers.get("X-API-Key"), "mock-send");
  assert.deepEqual(sends(calls)[0].body.template, {
    name: config.AGENTCORE_META_TEMPLATE_NAME, language: { code: "pt_BR" },
    components: [{ type: "body", parameters: ["Teste", "Fictícia", "triagem", "fila"].map(text => ({ type: "text", text })) }]
  });
});

test("HMAC rejeita alteração e timestamp vencido, ignora outro número", async t => {
  const { webhook, calls, state } = setup(t);
  assert.equal(await webhook("PARAR", "bad", 0, " "), 401);
  assert.equal(await webhook("PARAR", "old", 350), 401);
  assert.equal(await webhook("PARAR", "wrong", 0, "", "outro"), 204);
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
  assert.deepEqual(calls.map(c => c.method), ["GET", "GET", "PATCH", "GET", "POST", "GET", "POST"]);
  assert.match(patches(calls)[0].body.properties.message, /\n\[opt_out_wa_email:[^\]]+:evt1\]/);
  assert.equal(patches(calls)[0].body.properties.ac_optout_whatsapp, "true");
  assert.equal(patches(calls)[0].body.properties.ac_etapa_conversa, "opt_out");
  assert.equal(notes(calls)[0].body.associations[0].to.id, lead.contact_id);
  assert.equal(calls[4].pathname, "/communication-preferences/v4/statuses/teste%2Bwa%40example.invalid/unsubscribe-all");
  assert.equal(calls[4].search, "?channel=EMAIL");
});

test("off impede envio e preserva opt-out sem jornada", async t => {
  const { trigger, webhook, calls, state } = setup(t, { AGENTCORE_WA_ENABLED: "off", TEST_ALLOWLIST: "" });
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
      "api.brevo.com", ...Array(text === "Oi" ? 7 : 5).fill("api.hubapi.com"),
      ...(text === "Oi" ? ["api.openai.com"] : []), "jarvis.invalid"
    ]);
    const message = patches(calls)[0].body.properties.message;
    assert.ok(message.startsWith(consent + "\n"));
    assert.ok(message.endsWith("\n[wa:agentcore:evt1] " + JSON.stringify(summary)));
    assert.equal(notes(calls)[0].body.properties.hs_note_body, message.split("\n").at(-1));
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
  assert.equal(sends(calls).length, 2);
  assert.equal(models(calls).length, 1);
  assert.equal(notes(calls).length, 2);
  assert.match(models(calls)[0].body.messages[0].content, /AgentCore, do Grupo MasterCore/);
  assert.equal(JSON.parse(models(calls)[0].body.messages[1].content).diagnostic.gargalo, "fila");
  assert.equal(sends(calls)[1].body.text.body, mock.reply + " " + config.AGENTCORE_BOOKING_URL);
});

test("template com envio incerto não é reenviado nem confirmado", async t => {
  const { trigger, calls, mock } = setup(t);
  mock.fail = "api.ycloud.com";
  assert.equal(await trigger(), 503);
  assert.equal(await trigger(), 503);
  assert.equal(sends(calls).length, 1);
});

test("opt-out durante pausa continua permanente", async t => {
  const { trigger, webhook, state, calls } = setup(t);
  await trigger();
  await webhook("humano");
  calls.length = 0;
  assert.equal(await webhook("PARAR", "stop"), 204);
  assert.ok((await state("stop:")).opt_out);
  assert.deepEqual(calls.map(c => c.method), ["GET", "GET", "PATCH", "GET", "POST", "GET", "POST"]);
});

test("brand obrigatório e exato, mesmo com flags desligadas", async t => {
  const { trigger, calls } = setup(t, { AGENTCORE_WA_ENABLED: "off", TEST_ALLOWLIST: "" });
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
      const summary = JSON.parse(notes(calls)[0].body.properties.hs_note_body.split("] ")[1]);
      assert.deepEqual(Object.keys(patches(calls)[0].body.properties), ["message"]);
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
  assert.equal(JSON.parse(models(calls)[0].body.messages[1].content).previous, null);
  assert.equal(await webhook("humano", "evt2"), 204);
  for (const key of keys) {
    assert.ok(await db.get("brand:agentcore:" + key), key);
    assert.equal(await db.get("brand:enginecore:" + key), '"isolado"');
    assert.equal(await db.get(key), null);
  }
});

test("ponteiro inválido ou de outro telefone não libera contexto nem impede PARAR", async t => {
  const { trigger, webhook, calls, kv, state } = setup(t);
  const db = await kv();
  await db.put("brand:agentcore:journey:j1", JSON.stringify({ ...lead, to: "outro" }));
  await db.put("brand:agentcore:sent:j1", "1");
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

for (const list of [null, "", lead.to.slice(1), lead.to + ",inválido", lead.to + ",", " " + lead.to]) {
  test("lista ausente, vazia ou inválida bloqueia as três marcas " + JSON.stringify(list), async t => {
    const { trigger, webhook, calls, kv } = setup(t, { TEST_ALLOWLIST: list, WA_LIVE_SENDING_ENABLED: "ON",
      ENGINECORE_WA_ENABLED: "on", MASTERCORE_WA_ENABLED: "on" });
    const db = await kv();
    for (const brand of ["agentcore", "enginecore", "mastercore"]) {
      assert.equal(await trigger({ ...lead, brand }), 204);
      assert.equal(await db.get("brand:" + brand + ":journey:j1"), null);
      assert.equal(await db.get("active:" + lead.to), null);
    }
    await db.put("active:" + lead.to, JSON.stringify({ brand: lead.brand, journey_id: "j1" }));
    await db.put("brand:agentcore:journey:j1", JSON.stringify(lead));
    await db.put("brand:agentcore:sent:j1", "1");
    assert.equal(await webhook("oi"), 204);
    assert.equal(calls.length, 0);
    assert.equal(await webhook("PARAR"), 204);
    assert.ok(await db.get("stop:" + lead.to));
  });
}

test("on exato libera sem lista, mas respeita opt-out", async t => {
  const { trigger, webhook, calls, mock } = setup(t, { TEST_ALLOWLIST: "", WA_LIVE_SENDING_ENABLED: "on" });
  assert.equal(await trigger(), 204);
  assert.equal(sends(calls).length, 1);
  mock.properties.hs_email_optout = true;
  assert.equal(await webhook("oi"), 204);
  assert.equal(models(calls).length, 0);
  assert.equal(sends(calls).length, 1);
});

test("marcador, opt-out nativo ou leitura falha impedem reserva", async t => {
  const { trigger, calls, mock, state, kv } = setup(t);
  mock.properties.message += "\n[opt_out_wa_email:teste:evt]";
  assert.equal(await trigger(), 204);
  mock.properties.message = consent;
  mock.properties.hs_email_optout = "true";
  assert.equal(await trigger(), 204);
  mock.portalId = 0;
  assert.equal(await trigger(), 503);
  mock.portalId = 52439324;
  mock.failPath = "/123";
  assert.equal(await trigger(), 503);
  assert.equal(await state("active:"), null);
  assert.equal(await (await kv()).get("brand:agentcore:journey:j1"), null);
  assert.equal(sends(calls).length, 0);
});

test("stop legado, portal errado, contato ambíguo, sem email e retry de PARAR", async t => {
  const { webhook, mock, kv, calls, state } = setup(t, { AGENTCORE_WA_ENABLED: "off", TEST_ALLOWLIST: "" });
  await (await kv()).put("stop:" + lead.to, JSON.stringify({ event_id: "antigo", opt_out: true }));
  mock.portalId = 1;
  assert.equal(await webhook("PARAR"), 503);
  assert.equal(calls.length, 1);
  assert.ok((await state("stop:")).opt_out);
  mock.portalId = 52439324;
  for (mock.total of [0, 2]) assert.equal(await webhook("PARAR"), 503);
  mock.total = 1;
  mock.properties.email = null;
  assert.equal(await webhook("PARAR"), 503);
  mock.properties.email = "teste@example.invalid";
  mock.failPath = "/unsubscribe-all";
  assert.equal(await webhook("PARAR"), 503);
  mock.failPath = null;
  mock.delay = true;
  assert.equal(await webhook("PARAR", "novo"), 503);
  mock.properties.hs_email_optout = "true";
  mock.failPath = "/notes";
  assert.equal(await webhook("PARAR"), 503);
  mock.failPath = null;
  assert.equal(await webhook("PARAR"), 204);
  assert.equal(await webhook("PARAR", "outro"), 204);
  assert.equal(calls.filter(c => c.pathname.endsWith("/unsubscribe-all")).length, 2);
  assert.equal(patches(calls).length, 1);
  assert.equal(notes(calls).length, 2);
  assert.ok(mock.properties.message.startsWith(consent + "\n"));
  assert.equal(mock.properties.message.match(/opt_out_wa_email:/g).length, 1);
  assert.equal(sends(calls).length, 0);
});

test("notas associadas e resumo por troca, retry sem repetir resposta ou nota concluída", async t => {
  const { trigger, webhook, mock, calls } = setup(t, { TEST_ALLOWLIST: [lead.to, lead.to].join(",") });
  mock.failPath = "/notes";
  assert.equal(await trigger(), 503);
  mock.failPath = null;
  assert.equal(await trigger(), 204);
  assert.equal(await trigger(), 204);
  assert.equal(sends(calls).length, 1);
  assert.deepEqual(patches(calls).map(c => c.body.properties.ac_etapa_conversa),
    ["diagnostico_recebido", "template_enviado"]);
  calls.length = 0;
  const input = "Ticket médio de R$ 350,00. Qual o ganho e como é cobrado?";
  mock.failPath = "/notes";
  assert.equal(await webhook(input), 503);
  mock.failPath = null;
  assert.equal(await webhook(input), 204);
  assert.equal(await webhook(input), 204);
  assert.equal(models(calls).length, 1);
  assert.equal(sends(calls).length, 1);
  assert.equal(patches(calls).length, 1);
  assert.equal(notes(calls).length, 2);
  const note = notes(calls).at(-1).body;
  assert.deepEqual(note.associations, [{ to: { id: "123" }, types: [
    { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 202 }
  ] }]);
  assert.equal(note.properties.hs_note_body, mock.properties.message.split("\n").at(-1));
  const summary = JSON.parse(note.properties.hs_note_body.split("] ")[1]);
  assert.equal(summary.ticket_medio, "350,00");
  assert.deepEqual(summary.objecoes, ["ganho", "cobrado"]);
  assert.equal(summary.agendamento, "link_enviado");
  assert.equal(summary.opt_out, false);
  assert.equal(await webhook("Agendei", "evt2"), 204);
  assert.match(notes(calls).at(-1).body.properties.hs_note_body, /informado_pelo_lead/);
});

test("Nota criada com resposta perdida é conciliada pelo event_id", async t => {
  const { webhook, calls, mock } = setup(t);
  mock.lost = true;
  assert.equal(await webhook("PARAR"), 503);
  assert.equal(await webhook("PARAR"), 204);
  assert.equal(notes(calls).length, 1);
  assert.equal(patches(calls).length, 1);
  assert.equal(calls.filter(c => c.pathname.endsWith("/unsubscribe-all")).length, 1);
  assert.ok(calls.some(c => c.pathname.endsWith("/notes/batch/read")));
});

test("Ficha Viva incremental mantém diagnóstico, histórico e valores ausentes", async t => {
  const { trigger, calls, mock, webhook } = setup(t);
  const props = mock.properties;
  Object.assign(props, { ac_ticket_medio: "210", ac_urgencia: "hoje", ac_resultado_call: "pendente" });
  assert.equal(await trigger({ ...lead, canal_origem: "site", volume_mensal: 80,
    ticket_medio: null, urgencia: "  " }), 204);
  assert.deepEqual(patches(calls)[0].body.properties, {
    ac_etapa_conversa: "diagnostico_recebido", ac_dor_principal: "fila",
    ac_volume_mensal: "80", ac_canal_origem: "site"
  });
  assert.equal(props.ac_etapa_conversa, "template_enviado");
  const invite = mock.reply;
  mock.reply = "Qual é o valor médio aproximado de um atendimento ou venda na sua empresa?";
  assert.equal(await webhook("120 atendimentos por mês, urgente"), 204);
  assert.equal(props.ac_etapa_conversa, "em_qualificacao");
  assert.equal(props.ac_volume_mensal, "120");
  assert.equal(props.ac_ticket_medio, "210");
  assert.equal(props.ac_urgencia, "urgente");
  mock.reply = invite;
  assert.equal(await webhook("R$ 350,00", "evt2"), 204);
  assert.equal(props.ac_etapa_conversa, "link_enviado");
  assert.equal(props.ac_ticket_medio, "350,00");
  assert.equal(await webhook("desconto?", "evt3"), 204);
  assert.equal(props.ac_etapa_conversa, "escalado_humano");
  assert.equal(props.ac_principal_objecao, "desconto");
  assert.equal(props.ac_ticket_medio, "350,00");
  assert.equal(props.ac_canal_origem, "site");
  assert.equal(props.ac_dor_principal, "fila");
  assert.equal(props.ac_resultado_call, "pendente");
  assert.ok(props.message.startsWith(consent + "\n"));
  assert.equal(notes(calls).length, 4);
});

test("opt-out WhatsApp barra reserva e LLM, mas não dispensa unsubscribe EMAIL", async t => {
  const { trigger, calls, mock, webhook, state } = setup(t);
  for (const value of [true, "true"]) {
    mock.properties.ac_optout_whatsapp = value;
    assert.equal(await trigger(), 204);
    assert.equal(await state("active:"), null);
  }
  assert.equal(patches(calls).length, 0);
  assert.equal(sends(calls).length, 0);
  mock.properties.ac_optout_whatsapp = "false";
  assert.equal(await trigger(), 204);
  mock.properties.ac_optout_whatsapp = true;
  assert.equal(await webhook("oi"), 204);
  assert.equal(models(calls).length, 0);
  assert.equal(sends(calls).length, 1);
  assert.equal(await webhook("PARAR", "stop"), 204);
  assert.equal(mock.properties.hs_email_optout, "true");
  assert.equal(mock.properties.ac_optout_whatsapp, "true");
});

test("retomada de escalação após PARAR preserva opt_out", async t => {
  const { trigger, calls, mock, webhook, kv } = setup(t);
  assert.equal(await trigger(), 204);
  mock.failPatch = true;
  assert.equal(await webhook("humano"), 503);
  mock.failPatch = false;
  assert.equal(await webhook("PARAR", "stop"), 204);
  await (await kv()).delete("stop:" + lead.to); // Simula atraso de visibilidade do KV.
  assert.equal(await webhook("humano"), 204);
  assert.deepEqual(Object.keys(patches(calls).at(-1).body.properties), ["message"]);
  assert.equal(mock.properties.ac_etapa_conversa, "opt_out");
  assert.equal(mock.properties.ac_optout_whatsapp, "true");
  assert.match(mock.properties.message, /opt_out_wa_email:/);
});

const concurrent = "\n[wa:agentcore:prev] recibo\n[opt_out_wa_email:teste:stop]\nPARAR";
for (const status of [200, 429, 503]) {
  test("AC10-2512 — PARAR entre GET e PATCH " + status, async t => {
    const { trigger, webhook, calls, mock } = setup(t);
    assert.equal(await trigger(), 204);
    const before = mock.properties.message;
    calls.length = 0;
    mock.race = status;
    assert.equal(await webhook("humano"), 204);
    const writes = patches(calls);
    assert.equal(writes.length, 2);
    assert.equal(calls[calls.indexOf(writes[1]) - 1].method, "GET");
    const repair = writes[1].body.properties;
    assert.ok(repair.message.includes(concurrent));
    assert.ok(!repair.ac_etapa_conversa || repair.ac_etapa_conversa === "opt_out");
    assert.equal(mock.properties.ac_etapa_conversa, "opt_out");
    assert.equal(mock.properties.ac_optout_whatsapp, "true");
    assert.equal(mock.properties.hs_email_optout, "true");
    assert.ok(mock.properties.message.startsWith(before + "\n"));
    assert.equal(notes(calls).length, 1);
    assert.ok(mock.properties.message.includes(notes(calls)[0].body.properties.hs_note_body));
    assert.equal(mock.properties.message.match(/\[wa:agentcore:evt1\]/g).length, 1);
    assert.equal(sends(calls).length, 0);
  });
}

test("AC10-2512 — sem histórico pós-PATCH mantém pendência e Nota única", async t => {
  const { mock, webhook, calls } = setup(t);
  mock.race = 200;
  mock.hideHistory = true;
  assert.equal(await webhook("humano"), 503);
  assert.equal(await webhook("humano"), 503);
  assert.equal(notes(calls).length, 1);
  mock.gap = mock.hideHistory = false;
  assert.equal(await webhook("humano"), 204);
  assert.ok(mock.properties.message.includes(concurrent));
  assert.equal(mock.properties.ac_etapa_conversa, "opt_out");
  assert.equal(notes(calls).length, 1);
});
