import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

// NODE_PATH can point to an isolated install of miniflare@4.20260730.0.
const { Miniflare, Response } = createRequire(import.meta.url)("miniflare");
const script = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const lead = {
  email: "fixture@example.invalid", origem: "agentcore-diagnostico", status: "parcial",
  aceite: true, lgpd: true, aceite_lgpd_em: "2026-12-28T10:00:00.123Z",
  receipt_version: 1, test_mode: false, journey_id: crypto.randomUUID(), event_id: crypto.randomUUID(),
};
const acceptance = `[lgpd_aceite_agentcore_wa_email:${lead.aceite_lgpd_em}]`;
const original = "Histórico sintético  \n[recibo:123]";
const stop = "[opt_out_wa_email:2026-12-29T00:00:00Z]";
const stopped = original + "\n" + stop;
const flags = { hs_email_optout: "true", ac_optout_whatsapp: "true", ac_etapa_conversa: "opt_out" };

function fixture(t, mode, initial = {}) {
  const properties = { email: lead.email, ...initial };
  const history = [], notes = [], operations = [], patches = [], unexpected = [];
  function write(value) {
    properties.message = value;
    history.unshift({ value, timestamp: new Date(1700000000000 + history.length).toISOString() });
  }
  write(initial.message ?? original);
  function parar() {
    write(stopped);
    if (mode !== "text") Object.assign(properties, flags);
  }
  const mf = new Miniflare({
    modules: true, script, compatibilityDate: "2025-06-01",
    bindings: { HUBSPOT_TOKEN_LEADS: "fixture", UPSTREAM_URL: "https://processor.invalid/",
      JARVIS_WEBHOOK_SECRET: "fixture" },
    async outboundService(request) {
      const url = new URL(request.url);
      const path = url.pathname;
      const body = request.method === "GET" ? null : await request.json();
      if ((!mode || mode === 500) && !Object.keys(initial).length && url.origin === "https://processor.invalid") return Response.json({});
      if (url.origin !== "https://api.hubapi.com") {
        unexpected.push(url.origin);
        return new Response(null, {status: 403});
      }
      if (path === "/account-info/v3/details") return Response.json({portalId:52439324});
      if (path.endsWith("/contacts/123/associations/notes"))
        return Response.json({results:notes.map(({id}) => ({id}))});
      if (path === "/crm/v3/objects/notes/batch/read")
        return Response.json({status:"COMPLETE",results:notes});
      if (path === "/crm/v3/objects/notes" && request.method === "POST") {
        notes.push({id:String(500 + notes.length), ...body});
        return Response.json(notes.at(-1), {status:201});
      }
      if (request.method === "GET" && path.endsWith("/contacts/fixture%40example.invalid")) {
        operations.push("GET");
        if (url.searchParams.get("properties") !== "email,message,hs_email_optout,ac_optout_whatsapp,ac_etapa_conversa" ||
            url.searchParams.get("propertiesWithHistory") !== "message") unexpected.push(url.search);
        return Response.json({id:"123", properties,
          propertiesWithHistory:mode === "blind" || (mode === "gap" && patches.length) ? undefined : {message:history}});
      }
      if (request.method === "PATCH" && path.endsWith("/contacts/123")) {
        operations.push("PATCH");
        patches.push(body.properties);
        if (patches.length === 1 && mode) {
          if (typeof mode === "number") {
            if (mode !== 500) setTimeout(parar, 15);
            return new Response(null, {status:mode});
          }
          parar();
        }
        Object.assign(properties, body.properties);
        if (body.properties.message) write(body.properties.message);
        if (mode === "persistent") write(stopped);
        return Response.json({id:"123", properties});
      }
      unexpected.push(path);
      return new Response(null, {status:400});
    },
  });
  t.after(async () => {
    await mf.dispose();
    assert.deepEqual(unexpected, []);
  });
  async function send(change = {}) {
    const res = await mf.dispatchFetch("https://worker.invalid/", {
      method:"POST", headers:{Origin:"https://mastercore.app"}, body:JSON.stringify({...lead,...change}),
    });
    return [res.status, await res.json()];
  }
  return {send, properties, operations, notes, patches};
}

const pending = [409, {ok:false, state:"pending", reconciliation_required:true}];
for (const mode of ["race", "text", 429, 503]) {
  test("PARAR durante " + mode + " preserva recibo e bloqueia confirmação", async t => {
    const {send, properties, operations, patches, notes} = fixture(t, mode);
    assert.deepEqual(await send(), pending);
    assert.deepEqual(operations, ["GET","PATCH","GET","PATCH","GET"]);
    assert.deepEqual(patches.map(Object.keys), [["message"],["message"]]);
    if (typeof mode === "number") assert.equal(patches[1].message, stopped + "\n" + acceptance);
    assert.ok(properties.message.startsWith(original + "\n"));
    for (const token of [stop, acceptance]) assert.equal(properties.message.split(token).length, 2);
    if (mode !== "text") for (const key in flags) assert.equal(properties[key], flags[key]);
    assert.equal(notes.length, 1);
    assert.ok(notes[0].properties.hs_note_body.includes(acceptance));
    assert.ok(notes[0].properties.hs_note_body.includes(lead.event_id));
    assert.deepEqual(notes[0].associations, [{to:{id:"123"}, types:[{associationCategory:"HUBSPOT_DEFINED", associationTypeId:202}]}]);
  });
}

for (const [mode, count] of [["blind", 0], ["gap", 1], ["persistent", 3]]) {
  test("conciliação pendente com limite de PATCH em " + mode, async t => {
    const {send, notes, patches} = fixture(t, mode);
    assert.deepEqual(await send(), pending);
    assert.equal(patches.length, count);
    assert.equal(notes.length, 1);
  });
}

test("500 sem concorrência relê antes de confirmar", async t => {
  const {send, operations, notes} = fixture(t, 500);
  assert.equal((await send())[0], 200);
  assert.deepEqual(operations, ["GET","PATCH","GET","PATCH","GET"]);
  assert.equal(notes.length, 1);
});

for (const [key,value] of Object.entries({...flags,message:stopped})) {
  test("opt-out isolado em " + key + " não reativa no completo", async t => {
    const {send, patches, properties} = fixture(t, null, {[key]:value});
    assert.deepEqual(await send({status:"completo"}), pending);
    assert.deepEqual(patches, [{message:(key === "message" ? stopped : original) + "\n" + acceptance}]);
    assert.ok(properties[key].startsWith(value));
  });
}

test("repetição mantém uma Nota e um aceite, data inválida não grava", async t => {
  const {send, notes, patches, properties} = fixture(t);
  assert.equal((await send({aceite_lgpd_em:"2026-02-30T00:00:00Z"}))[0], 400);
  assert.equal(notes.length, 0);
  assert.equal((await send())[0], 200);
  assert.equal((await send())[0], 200);
  assert.equal(notes.length, 1);
  assert.equal(patches.length, 1);
  assert.equal(properties.message, original + "\n" + acceptance);
});

const complete = {status:"completo", empresa:"Anterior", respostas:{volume:10}};
for (const [scenario, first, change] of [
  ["etapa", {}, {status:"completo"}],
  ["jornada", complete, {journey_id:crypto.randomUUID()}],
  ["revisão do perfil", complete, {empresa:"Outra"}],
  ["revisão aninhada", complete, {respostas:{volume:20}}],
  ["Nota antiga", complete, {}],
  ["Notas contraditórias", complete, {}],
]) {
  test("colisão de " + scenario + " exige reconciliação antes do PATCH", async t => {
    const {send, notes, patches, properties} = fixture(t);
    assert.equal((await send(first))[0], 200);
    const old = {id:"900", properties:{hs_note_body:
      `[captacao:${lead.event_id}] ${lead.origem} completo ${acceptance}`}};
    if (scenario === "Nota antiga") notes[0] = old;
    if (scenario === "Notas contraditórias") notes.push(old);
    const before = structuredClone({notes, patches, properties});
    assert.deepEqual(await send({...first, ...change}), pending);
    assert.deepEqual({notes, patches, properties}, before);
  });
}

test("repetição tardia não restaura perfil anterior nem repete conversão", async t => {
  const {send, notes, patches, properties} = fixture(t);
  assert.equal((await send(complete))[1].conversion, true);
  assert.equal((await send({...complete, event_id:crypto.randomUUID(), empresa:"Atual"}))[1].conversion, true);
  const [status, body] = await send(complete);
  assert.equal(properties.company, "Atual");
  assert.equal(patches.length, 2);
  assert.equal(notes.length, 2);
  assert.equal(status, 200);
  assert.equal(body.conversion, false);
});
