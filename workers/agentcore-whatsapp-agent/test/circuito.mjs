import { track } from "./fixtures/history.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { Miniflare } from "miniflare";

const start = Date.parse("2027-01-04T12:30:00Z");
const minute = 60000;
const iso = t => new Date(t).toISOString();
const to = "+12025550123";
const waba = "+5511955099200";
const consent = "anterior\n[lgpd_aceite_agentcore_wa_email:teste]";
const prefix = "brand:agentcore:circuito:";
function event(time = start) {
  return { id: "abc123", summary: "AgentCore — Conversa de Diagnóstico (15 min)", status: "confirmed",
    start: { dateTime: iso(time) }, end: { dateTime: iso(time + 15 * minute) },
    description: "Nome: Teste<br>Sobrenome: Exemplo<br>E-mail: teste@example.invalid<br>Empresa: Sintética<br>WhatsApp: " + to,
    hangoutLink: "https://meet.google.com/abc-defg-hij" };
}

function ficha(mock, etapa, resultado) {
  assert.equal(mock.properties.ac_etapa_conversa, etapa);
  assert.equal(mock.properties.ac_resultado_call, resultado);
}

async function setup(t, overrides = {}) {
  const calls = [], alerts = [], sends = [], notes = [];
  const mock = { items: [event()], total: 1, portalId: 52439324, properties: { message: consent,
    email: "teste@example.invalid", phone: to, hs_email_optout: null, ac_optout_whatsapp: null, ac_etapa_conversa: null } };
  track(mock);
  const mf = new Miniflare({
    cf: false,
    compatibilityDate: "2026-06-01", kvNamespaces: ["MASTERCORE_WA_KV"],
    modules: [{ type: "ESModule", path: "clock.mjs", contents: `
      import worker from "./index.js";
      export default { async fetch(req, env) {
        const scheduledTime = Number(req.headers.get("time"));
        Date.now = () => scheduledTime;
        if (new URL(req.url).pathname === "/tick") {
          await worker.scheduled({ scheduledTime }, env);
          return new Response(null, {status:204});
        }
        return worker.fetch(req, env);
      } };` }, ...["index.js", "circuito.js"].map(path => ({ type: "ESModule", path,
        contents: readFileSync(new URL("../src/" + path, import.meta.url), "utf8") }))],
    bindings: { AGENTCORE_CIRCUITO_ENABLED: "on", AGENTCORE_WA_ENABLED: "on", TEST_ALLOWLIST: to,
      WA_INTERNAL_TRIGGER_SECRET: "internal", YCLOUD_FROM_NUMBER_MASTERCORE: waba,
      YCLOUD_API_KEY_MASTERCORE: "mock", YCLOUD_WEBHOOK_SECRET_MASTERCORE: "sign", HUBSPOT_TOKEN_MASTERCORE: "mock",
      JARVIS_WEBHOOK_URL: "https://jarvis.invalid/", JARVIS_WEBHOOK_SECRET: "jarvis",
      GOOGLE_CALENDAR_CREDENTIALS_MASTERCORE: JSON.stringify({ client_id: "mock", client_secret: "mock", refresh_token: "mock" }),
      ...overrides },
    async outboundService(req) {
      const { hostname, pathname } = new URL(req.url);
      calls.push({ hostname, pathname, method: req.method });
      if (hostname === "oauth2.googleapis.com") return Response.json({ access_token: "mock",
        scope: "https://www.googleapis.com/auth/calendar.events.readonly" });
      if (hostname === "www.googleapis.com") {
        assert.equal(req.method, "GET");
        assert.equal(decodeURIComponent(pathname), "/calendar/v3/calendars/contato@mastercore.app/events");
        return Response.json({ items: mock.items });
      }
      const raw = await req.text();
      const body = raw ? JSON.parse(raw) : undefined;
      if (hostname === "jarvis.invalid") {
        assert.equal(req.headers.get("Authorization"), "Bearer jarvis");
        assert.ok(req.headers.get("Idempotency-Key"));
        alerts.push(body);
      } else if (hostname === "api.ycloud.com") {
        sends.push(body);
        return Response.json({ id: "out" + sends.length, totalPrice: mock.price, currency: "BRL" });
      } else if (hostname === "api.openai.com") {
        return Response.json({ choices: [{ message: { content: "Obrigado! Podemos conversar por 15 minutos. Escolha um horário aqui:" } }] });
      } else if (pathname.endsWith("/unsubscribe-all")) {
        mock.properties.hs_email_optout = true;
      } else if (pathname.endsWith("/search")) return Response.json({ total: mock.total, results: [{ id: "123" }] });
      else if (pathname.endsWith("/123")) {
        if (req.method === "PATCH") {
          if (mock.rateLimit) {
            mock.rateLimit = false;
            mock.properties.message += "\n[wa:anterior] recibo\nPARAR";
            mock.properties.ac_etapa_conversa = "opt_out";
            return new Response(null, { status: 429 });
          }
          Object.assign(mock.properties, body.properties);
        }
        else {
          const fields = new URL(req.url).searchParams.get("properties").split(",");
          for (const field of ["ac_etapa_conversa", "ac_optout_whatsapp", "ac_resultado_call"])
            assert.ok(fields.includes(field), field);
        }
        return Response.json(mock.snapshot());
      } else if (pathname.endsWith("/notes")) {
        notes.push(body);
        if (mock.optOutAfterNote) mock.properties.ac_optout_whatsapp = "true";
      }
      else if (!pathname.endsWith("/details")) return new Response(null, { status: 500 });
      return Response.json({ portalId: mock.portalId });
    }
  });
  t.after(() => mf.dispose());
  const kv = await mf.getKVNamespace("MASTERCORE_WA_KV");
  const post = (path, time, body, auth = "internal", extra = {}) => mf.dispatchFetch("https://worker.invalid/" + path,
    { method: "POST", headers: { time: String(time), Authorization: "Bearer " + auth, ...extra }, body: JSON.stringify(body) });
  const tick = async offset => { const res = await post("tick", start + offset * minute); assert.equal(res.status, 204, await res.text()); };
  const presence = (status, offset, auth) => post("internal/circuito/presenca", start + offset * minute,
    { evento: "abc123", horario: iso(start), status }, auth);
  const report = async () => (await post("internal/circuito/relatorio", start,
    { inicio: iso(start - 86400000), fim: iso(start + 86400000) })).json();
  return { tick, presence, post, report, mock, calls, sends, alerts, notes, kv };
}

for (const config of [{ AGENTCORE_WA_ENABLED: "off" }, { AGENTCORE_CIRCUITO_ENABLED: "true" },
  { AGENTCORE_CIRCUITO_ENABLED: "off" }, { YCLOUD_FROM_NUMBER_MASTERCORE: to }]) {
  test("isolamento " + JSON.stringify(config), async t => {
    const { tick, calls } = await setup(t, config);
    await tick(-120);
    assert.deepEqual(calls, []);
  });
}

test("confirmação, lembrete, briefing, presença, relatório e Nota associada", async t => {
  const { tick, mock, sends, alerts, notes, presence, report } = await setup(t);
  mock.items.push({ ...event(), id: "outro", summary: "PeptiCore" });
  mock.price = "0.25";
  await tick(-120);
  await tick(-65);
  ficha(mock, "call_agendada", "pendente");
  assert.equal(sends.length, 1);
  assert.deepEqual(sends[0].template.components[0].parameters.map(p => p.text),
    ["Teste", "04/01/2027", "9h30", event().hangoutLink]);
  assert.equal(sends[0].template.language.code, "pt_BR");
  assert.equal(notes[0].associations[0].to.id, "123");
  assert.ok(mock.properties.message.startsWith(consent + "\n" + notes[0].properties.hs_note_body));
  await tick(-60);
  await tick(-35);
  assert.equal(alerts.filter(a => a.tipo === "briefing").length, 0);
  await tick(-30);
  await tick(-25);
  assert.equal(sends.length, 2);
  assert.equal(alerts.filter(a => a.tipo === "briefing").length, 1);
  assert.equal(alerts.find(a => a.tipo === "briefing").objecao_provavel.hipotese, true);
  assert.equal((await presence("compareceu", 10)).status, 409);
  assert.equal((await presence("compareceu", 15, "bad")).status, 401);
  assert.equal((await presence("compareceu", 15)).status, 202);
  await tick(20);
  assert.equal(notes.length, 2);
  assert.match(notes[1].properties.hs_note_body, /compareceu/);
  ficha(mock, "compareceu", "compareceu");
  const data = await report();
  assert.equal(data.agendamentos, 1);
  assert.equal(data.comparecimentos, 1);
  assert.equal(data.custo_por_conversa_agendada, 0.5);
  assert.equal(alerts.filter(a => a.tipo === "relatorio_semanal").length, 1);
});

test("remarcação e cancelamento mínimo invalidam pendências", async t => {
  const { mock, tick, sends, notes, alerts } = await setup(t);
  await tick(-120);
  mock.items = [event(start + 180 * minute)];
  await tick(-90);
  ficha(mock, "call_agendada", "remarcada");
  await tick(-60);
  mock.items = [{ id: "abc123", status: "cancelled" }];
  await tick(-30);
  await tick(120);
  await tick(150);
  assert.equal(sends.length, 2);
  assert.equal(notes.length, 3);
  assert.match(notes[1].properties.hs_note_body, /remarcacao/);
  assert.match(notes[2].properties.hs_note_body, /cancelamento/);
  ficha(mock, "call_agendada", "cancelada");
  assert.ok(!alerts.some(a => a.tipo === "briefing"));
});

test("sem Meet, confirmação agrupada, faltou explícito uma vez e resgate", async t => {
  const { mock, tick, presence, sends, alerts, notes, report } = await setup(t);
  delete mock.items[0].hangoutLink;
  await tick(-80);
  assert.equal(sends.length, 0);
  assert.ok(alerts.some(a => a.tipo === "sem_meet"));
  mock.items = [event()];
  await tick(-60);
  await tick(-55);
  await tick(15);
  assert.equal(sends.length, 1);
  assert.ok(alerts.some(a => a.tipo === "confirmar_presenca"));
  assert.equal((await presence("faltou", 20)).status, 202);
  await tick(25);
  await tick(30);
  ficha(mock, "no_show", "no_show");
  assert.equal(sends.length, 2);
  assert.equal(sends[1].template.name, "agentcore_call_noshow_v1");
  assert.deepEqual(sends[1].template.components[0].parameters.map(p => p.text), ["Teste", "9h30"]);
  mock.items = [event(start + 180 * minute)];
  await tick(35);
  ficha(mock, "resgatado", "resgatada");
  assert.ok(notes.some(n => n.properties.hs_note_body.includes("resgate")));
  assert.equal((await report()).resgates, 1);
  assert.equal((await report()).custo_por_conversa_agendada, null);
});

test("ambiguidade e bloqueios independentes", async t => {
  const { tick, mock, kv, sends, alerts, report } = await setup(t);
  mock.total = 2;
  await tick(-120);
  assert.ok(alerts.some(a => a.tipo === "contato_indefinido"));
  assert.equal((await report()).custo_por_conversa_agendada, null);
  mock.total = 1;
  mock.properties.message = "sem aceite";
  await tick(-115);
  mock.properties.message = consent + "\n[opt_out_wa_email:teste]";
  await tick(-110);
  mock.properties.message = consent;
  mock.properties.hs_email_optout = true;
  await tick(-105);
  mock.properties.hs_email_optout = false;
  await kv.put("brand:agentcore:pause:" + to, "1");
  await tick(-100);
  await kv.delete("brand:agentcore:pause:" + to);
  await kv.put("stop:" + to, "1");
  await tick(-95);
  assert.equal(sends.length, 0);
});

test("janela de 24h, atualização assinada do custo e recusa de vínculo externo", async t => {
  const { kv, tick, sends, report, post } = await setup(t);
  await kv.put(prefix + "profile:123", JSON.stringify({ from: to, received: start - 3 * 60 * minute }));
  await tick(-120);
  assert.equal(sends[0].type, "text");
  assert.match(sends[0].text.body, /04\/01\/2027 às 9h30.*meet.google.com/);
  const time = start / 1000;
  for (const id of ["out1", "outraMarca"]) {
    const body = { type: "whatsapp.message.updated", whatsappMessage: { id, from: waba, totalPrice: "0.42", currency: "BRL" } };
    const signature = createHmac("sha256", "sign").update(time + "." + JSON.stringify(body)).digest("hex");
    const res = await post("webhook/ycloud", start, body, "", { "YCloud-Signature": "t=" + time + ",s=" + signature });
    assert.equal(res.status, 204);
  }
  assert.equal((await report()).custo_por_conversa_agendada, 0.42);
});

test("allowlist vazia e marcação no dia seguinte nunca disparam", async t => {
  const { tick, sends, presence, notes } = await setup(t, { TEST_ALLOWLIST: "" });
  await tick(-120);
  await tick(15);
  assert.equal((await presence("faltou", 1440)).status, 202);
  await tick(1445);
  assert.equal(sends.length, 0);
  assert.match(notes.at(-1).properties.hs_note_body, /faltou/);
});

test("remarcação entre a presença e o cron registra falta e resgate sem disparar no-show", async t => {
  const { tick, presence, mock, sends, notes, report } = await setup(t);
  await tick(-120);
  assert.equal((await presence("faltou", 16)).status, 202);
  mock.items = [event(start + 180 * minute)];
  await tick(20);
  await tick(25);
  assert.equal(sends.length, 2);
  assert.ok(sends.every(s => s.template.name === "agentcore_call_lembrete_v1"));
  assert.deepEqual(notes.map(n => JSON.parse(n.properties.hs_note_body.split("] ")[1]).status),
    ["agendamento", "faltou", "remarcacao", "resgate"]);
  assert.equal((await report()).resgates, 1);
});

test("jornada v1A alimenta briefing, métricas e opt-out do circuito", async t => {
  const { tick, post, report, alerts, sends } = await setup(t, {
    AGENTCORE_META_TEMPLATE_NAME: "agentcore_diagnostico_followup_v1", AGENTCORE_META_TEMPLATE_LANG: "pt_BR",
    LLM_MODEL: "mock", LLM_API_KEY: "mock", AGENTCORE_BOOKING_URL: "https://agenda.invalid/"
  });
  const lead = { brand: "agentcore", to, contact_id: "123", journey_id: "j1", nome: "Teste", empresa: "Sintética",
    processo: "vendas", gargalo: "fila", origem: "landing" };
  assert.equal((await post("internal/trigger", start - 200 * minute, lead)).status, 204);
  async function inbound(id, offset, text) {
    const time = start + offset * minute;
    const body = { id, type: "whatsapp.inbound_message.received",
      whatsappInboundMessage: { from: to, to: waba, sendTime: iso(time), text: { body: text } } };
    const signature = createHmac("sha256", "sign").update(time / 1000 + "." + JSON.stringify(body)).digest("hex");
    const res = await post("webhook/ycloud", time, body, "", { "YCloud-Signature": "t=" + time / 1000 + ",s=" + signature });
    assert.equal(res.status, 204);
  }
  await inbound("evt1", -180, "R$ 250, agendamos?");
  await tick(-120);
  assert.equal(sends.at(-1).type, "text");
  await inbound("evt2", -90, "PARAR");
  await tick(-60);
  await tick(-30);
  assert.equal(sends.length, 3);
  const brief = alerts.find(a => a.tipo === "briefing");
  assert.equal(brief.ticket, "250");
  assert.equal(brief.origem, "landing");
  assert.equal(brief.gargalo, "fila");
  assert.equal(brief.historico[1].duvida, true);
  const stats = await report();
  assert.deepEqual([stats.diagnosticos, stats.respostas, stats.opt_outs], [1, 1, 1]);
});

for (const field of ["ac_optout_whatsapp", "ac_etapa_conversa"]) {
  test(field + " bloqueia confirmação e preserva a saída na Ficha Viva", async t => {
    const { mock, tick, sends, notes } = await setup(t);
    mock.properties[field] = field === "ac_optout_whatsapp" ? "true" : "opt_out";
    await tick(-120);
    assert.equal(sends.length, 0);
    assert.equal(notes.length, 1);
    ficha(mock, field === "ac_etapa_conversa" ? "opt_out" : null, "pendente");
    assert.equal(mock.properties.ac_optout_whatsapp, field === "ac_optout_whatsapp" ? "true" : null);
  });
}

test("opt-out após confirmação impede lembrete e no-show mesmo com falta explícita", async t => {
  const { mock, tick, sends, presence, notes } = await setup(t);
  await tick(-120);
  assert.equal(sends.length, 1);
  mock.properties.ac_optout_whatsapp = "true";
  await tick(-60);
  assert.equal(sends.length, 1);
  assert.equal((await presence("faltou", 20)).status, 202);
  await tick(25);
  assert.equal(sends.length, 1);
  assert.equal(notes.length, 2);
  ficha(mock, "call_agendada", "no_show");
  assert.equal(mock.properties.ac_optout_whatsapp, "true");
});

test("remarcação reconhece no_show já registrado no CRM", async t => {
  const { mock, tick } = await setup(t);
  await tick(-120);
  mock.properties.ac_etapa_conversa = "no_show";
  mock.items = [event(start + 180 * minute)];
  await tick(20);
  ficha(mock, "resgatado", "resgatada");
});

test("revalida o WhatsApp entre a Nota e o envio de confirmação", async t => {
  const { mock, tick, sends, notes } = await setup(t);
  mock.optOutAfterNote = true;
  await tick(-120);
  assert.equal(notes.length, 1);
  assert.equal(sends.length, 0);
});

test("AC10-2512 — circuito recalcula a ficha após 429 com saída apenas na etapa", async t => {
  const { mock, tick, sends, notes } = await setup(t);
  mock.rateLimit = true;
  await tick(-120);
  assert.equal(sends.length, 0);
  assert.equal(notes.length, 1);
  ficha(mock, "opt_out", "pendente");
  assert.equal(mock.properties.message, consent + "\n[wa:anterior] recibo\nPARAR\n" + notes[0].properties.hs_note_body);
});
