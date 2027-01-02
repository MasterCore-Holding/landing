import test from "node:test";
import { runInNewContext } from "node:vm";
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
  const faults = {}, processed = [];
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
  const posts = [], queries = [], notices = [], done = new Set();
  const options = {
    modules: true, script, compatibilityDate: "2025-06-01",
    bindings: { HUBSPOT_TOKEN_LEADS: "fixture", UPSTREAM_URL: "https://processor.invalid/",
      JARVIS_WEBHOOK_SECRET: "fixture", LEAD_NOTIFY_INTERNAL:"on", BREVO_API_KEY:"fixture" },
    async outboundService(request) {
      const url = new URL(request.url);
      const path = url.pathname;
      const body = request.method === "GET" ? null : await request.json();
      if ((!mode || mode === 500) && !Object.keys(initial).length && url.origin === "https://processor.invalid") {
        const key = request.headers.get("Idempotency-Key");
        if (request.headers.get("Authorization") !== "Bearer fixture") unexpected.push("auth");
        if (request.method === "GET") {
          queries.push(key);
          faults.duringQuery?.();
          if (faults.unavailable) return new Response(null, {status:503});
          return Response.json(faults.answer ?? {event_id:key, processed:done.has(key)});
        }
        if (key !== body.event_id) unexpected.push("key");
        posts.push(key);
        if (faults.reject) return new Response(null, {status:faults.reject});
        if (faults.reply) return Response.json(faults.reply);
        done.add(key);
        processed.push(body.status);
        if (faults.lostResponse) throw Error("synthetic timeout");
        return Response.json({event_id:key, processed:true});
      }
      if (url.origin === "https://api.brevo.com") {
        notices.push(body);
        return Response.json({});
      }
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
        if (faults.lostNote) return new Response(null, {status:502});
        return Response.json(notes.at(-1), {status:201});
      }
      if (request.method === "POST" && path === "/crm/v3/objects/contacts" && faults.create) {
        faults.create = false;
        Object.assign(properties, body.properties);
        write(properties.message);
        return Response.json({id:"123", properties}, {status:201});
      }
      if (request.method === "GET" && path.endsWith("/contacts/fixture%40example.invalid")) {
        operations.push("GET");
        if (faults.create) return new Response(null, {status:404});
        if (faults.blind && patches.length >= 2) return new Response(null, {status:503});
        if (!["",",firstname,lastname,phone,company"].some(extra => url.searchParams.get("properties") ===
            "email,message,hs_email_optout,ac_optout_whatsapp,ac_etapa_conversa" + extra) ||
            url.searchParams.get("propertiesWithHistory") !== "message") unexpected.push(url.search);
        return Response.json({id:"123", properties,
          propertiesWithHistory:mode === "blind" || (mode === "gap" && patches.length) ? undefined : {message:history}});
      }
      if (request.method === "PATCH" && path.endsWith("/contacts/123")) {
        operations.push("PATCH");
        patches.push(body.properties);
        if (faults.stopDuringRepair) {
          faults.stopDuringRepair = false;
          parar();
        }
        if (faults.limit) return new Response(null, {status:429});
        if (faults.ignore) return Response.json({id:"123", properties});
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
  };
  let mf = new Miniflare(options);
  async function restart() {
    await mf.dispose();
    mf = new Miniflare(options);
  }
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
  return {send, restart, posts, queries, notices, properties, operations, notes, patches, faults, processed, write};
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

const finalStage = {...complete, event_id:"11111111-1111-4111-8111-111111111111"};
for (const [scenario, fault, applied = false, confirmed = false] of [
  ...[200, 201, 204, 202, 503].map(status => [status + " vazio", {reject:status}]),
  ["outro evento", {reply:{event_id:lead.event_id, processed:true}}],
  ["sem efeito", {reply:{event_id:finalStage.event_id, processed:false}}],
  ["resposta perdida", {lostResponse:true}, true],
  ["recibo durável", {}, true, true],
]) {
  test("conclusão com " + scenario + " preserva captura e conversão sem repetir POST", async t => {
    const {send, faults, posts, queries, processed, notes} = fixture(t);
    await send();
    Object.assign(faults, fault);
    const [status, proof] = await send(finalStage);
    assert.equal(status, 200);
    assert.equal(proof.state, "confirmed");
    assert.equal(proof.receipt_id, "123");
    assert.equal(proof.event_id, finalStage.event_id);
    assert.equal(proof.conversion, true);
    assert.equal(proof.processing, confirmed ? "confirmed" : "pending");

    // A replay without authoritative evidence of absence cannot retry.
    faults.unavailable = !confirmed;
    const [, replay] = await send(finalStage);
    assert.equal(replay.processing, proof.processing);
    assert.equal(replay.receipt_id, proof.receipt_id);
    assert.equal(replay.conversion, false);
    assert.equal(replay.conversion_recovery, finalStage.event_id);
    assert.equal(notes.length, 2);
    assert.deepEqual(queries, [finalStage.event_id]);
    assert.deepEqual(posts, [lead.event_id, finalStage.event_id]);
    assert.deepEqual(processed, applied ? ["parcial", "completo"] : ["parcial"]);
  });
}

for (const fault of ["lostNote", "limit", "ignore"]) {
  test("Nota completa sem aplicação por " + fault + " só confirma após recuperar o perfil", async t => {
    const {send, faults, notes, properties, patches, processed} = fixture(t);
    assert.equal((await send())[0], 200);
    faults[fault] = true;
    assert.deepEqual(await send(finalStage), pending);
    assert.equal(patches.length, 1 + ({lostNote:0, limit:3, ignore:1})[fault]);
    assert.equal(properties.company, undefined);
    assert.equal(notes.length, 2);
    faults[fault] = false;
    assert.equal((await send(finalStage))[0], 200);
    assert.equal(properties.company, complete.empresa);
    assert.equal((await send(finalStage))[1].conversion, false);
    assert.equal(notes.length, 2);
    assert.deepEqual(processed, ["parcial", "completo"]);
  });
}

for (const change of [{company:"Atual"}, flags, {message:stopped}]) {
  test("Nota pendente não sobrescreve " + Object.keys(change)[0], async t => {
    const {send, faults, properties, notes, patches, write} = fixture(t);
    assert.equal((await send())[0], 200);
    faults.lostNote = true;
    assert.deepEqual(await send(finalStage), pending);
    faults.lostNote = false;
    if (change.message) write(change.message);
    else Object.assign(properties, change);
    const before = structuredClone({properties, notes, patches});
    assert.deepEqual(await send(finalStage), pending);
    assert.deepEqual({properties, notes, patches}, before);
  });
}

test("resposta final perdida e reload conciliam uma única conversão no submitStage real", async t => {
  const {send, notes, processed, patches} = fixture(t);
  const {submit, proofs, events} = journey(send, true);
  assert.equal(await submit("parcial"), "confirmed");
  await assert.rejects(submit("completo"), /resposta perdida/);
  assert.equal(proofs[1].conversion, true);
  assert.equal(events.length, 0);
  for (let i = 0; i < 2; i++) {
    assert.equal(await submit("completo"), "confirmed");
    assert.equal(proofs.at(-1).conversion, false);
    assert.equal(proofs.at(-1).conversion_recovery, proofs[1].event_id);
    assert.deepEqual(events.map(args => args[1]), ["generate_lead"]);
  }
  assert.equal(notes.length, 2);
  assert.equal(patches.length, 2);
  assert.deepEqual(processed, ["parcial","completo"]);
});

test("PARAR entre GET e PATCH do replay é restaurado antes do 409", async t => {
  const {send, faults, properties, notes, patches, processed} = fixture(t);
  assert.equal((await send())[0], 200);
  faults.lostNote = true;
  assert.deepEqual(await send(finalStage), pending);
  faults.lostNote = false;
  faults.stopDuringRepair = true;
  assert.deepEqual(await send(finalStage), pending);
  assert.ok(properties.message.includes(stop));
  assert.ok(properties.message.includes(acceptance));
  assert.deepEqual(Object.keys(patches.at(-1)), ["message"]);
  for (const key in flags) assert.equal(properties[key], flags[key]);
  assert.deepEqual(await send(finalStage), pending);
  assert.equal(notes.length, 2);
  assert.deepEqual(processed, ["parcial"]);
});

function journey(send, lose = false) {
  const html = readFileSync(new URL("../../../agentcore/diagnostico/index.html", import.meta.url), "utf8");
  const code = html.slice(html.indexOf("const tabMemory"), html.indexOf("function stepSignal"));
  const storage = new Map(), events = [], proofs = [];
  const submit = status => runInNewContext(code + "\nsubmitStage", {
    crypto, TextEncoder, AbortSignal, testVisit:false, diagnosticEndpoint:() => "https://worker.invalid/",
    sessionStorage:{getItem:k => storage.get(k), setItem:(k,v) => storage.set(k,v)},
    gtag:(...args) => events.push(args),
    async fetch(_, init) {
      const [status, body] = await send(JSON.parse(init.body));
      proofs.push(body);
      if (lose && proofs.length === 2) throw Error("resposta perdida");
      return globalThis.Response.json(body, {status});
    },
  })({email:lead.email, origem:lead.origem, empresa:"Fixture", aceite:true, lgpd:true, status}, "fixture");
  return {submit, proofs, events};
}

for (const [scenario, fault] of [
  ["A", {blind:true}], ["B", {reject:503}], ["C", {lostResponse:true}], ["redirect", {reject:302}],
]) {
  test("entrega " + scenario + " em outro isolate", async t => {
    const {send, restart, faults, posts, queries, processed, notes, notices, patches, properties} = fixture(t);
    const create = scenario === "B" || scenario === "C";
    faults.create = create;
    const {submit, proofs, events} = journey(send);
    assert.equal(await submit("parcial"), "confirmed");
    Object.assign(faults, fault);
    if (fault.blind) await assert.rejects(submit("completo"), /409/);
    else assert.equal(await submit("completo"), "confirmed");
    await restart();
    Object.assign(faults, {blind:false, reject:0, lostResponse:false});
    for (let i = 0; i < 3; i++) assert.equal(await submit("completo"), "confirmed");
    const id = proofs[2].event_id;
    assert.equal(properties.company, "Fixture");
    assert.equal(patches.length, create ? 1 : 2);
    assert.equal(notes.length, 2);
    assert.equal(notices.length, create ? 1 : 0);
    assert.deepEqual(events.map(args => args[1]), ["generate_lead"]);
    assert.deepEqual(processed, ["parcial","completo"]);
    assert.deepEqual(posts.slice(1), fault.reject ? [id,id] : [id]);
    assert.deepEqual(queries, [id,id,id]);
    if (!fault.blind) assert.equal(proofs[1].processing, "pending");
    for (const proof of proofs.slice(2)) {
      assert.equal(proof.processing, "confirmed");
      assert.equal(proof.conversion, false);
      assert.equal(proof.conversion_recovery, id);
    }
  });
}

test("entrega sem prova de ausência fica pendente", async t => {
  const {send, faults, posts, queries} = fixture(t);
  faults.reject = 503;
  await send(finalStage);
  faults.reject = 0;
  faults.unavailable = true;
  for (const answer of [null, {}, {event_id:lead.event_id,processed:false},
    {event_id:finalStage.event_id,processed:"false"}]) {
    faults.answer = answer;
    assert.equal((await send(finalStage))[1].processing, "pending");
    faults.unavailable = false;
  }
  assert.equal(queries.length, 4);
  assert.deepEqual(posts, [finalStage.event_id]);
});

test("entrega bloqueada por PARAR durante consulta", async t => {
  const {send, faults, posts, write, properties} = fixture(t);
  faults.reject = 503;
  await send(finalStage);
  faults.reject = 0;
  faults.duringQuery = () => write(properties.message + "\n" + stop);
  assert.deepEqual(await send(finalStage), pending);
  for (const key of Object.keys(flags)) {
    write(properties.message.split("\n" + stop)[0]);
    properties[key] = flags[key];
    assert.deepEqual(await send(finalStage), pending);
    delete properties[key];
  }
  assert.equal(posts.length, 1);
});

test("entrega antiga não restaura versão superada", async t => {
  const {send, faults, posts, properties} = fixture(t);
  faults.reject = 503;
  await send(finalStage);
  faults.reject = 0;
  await send({...complete, empresa:"Atual"});
  const [, proof] = await send(finalStage);
  assert.equal(proof.processing, "superseded");
  assert.equal(proof.conversion_recovery, undefined);
  assert.equal(properties.company, "Atual");
  assert.deepEqual(posts, [finalStage.event_id, lead.event_id]);
});
