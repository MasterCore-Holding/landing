import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import worker from "../src/index.js";

const origin = "https://mastercore.app";
const config = {
  ALLOWED_ORIGIN: origin, UPSTREAM_URL: "https://processor.invalid",
  JARVIS_WEBHOOK_SECRET: "local-test", DIAGNOSTIC_PORTAL_ID: "7654321", DIAGNOSTIC_RECEIPTS:"v1"
};
const sample = {
  origem: "agentcore-diagnostico", status: "completo", aceite: true, lgpd: true,
  test_mode: false, receipt_version: 1, journey_id: crypto.randomUUID(), event_id: crypto.randomUUID()
};
function confirmed(p, overrides = {}) {
  const { journey_id, event_id, status, origem, test_mode } = p;
  return { ok: true, receipt: { version: 1, state: "confirmed", durable: true,
    portal_id: config.DIAGNOSTIC_PORTAL_ID, crm_id: "654321", first_conversion: true,
    replayed: false, journey_id, event_id, status, origem, test_mode, ...overrides } };
}
function handle(data, env = {}, requestOrigin = origin) {
  return worker.fetch(new Request("https://intake.invalid/", {
    method: "POST", headers: {Origin: requestOrigin}, body: JSON.stringify(data)
  }), { ...config, ...env });
}

const internal = {email:"qa-sintetico+unit@example.invalid", whatsapp:"00000000000"};
const isolated = {DIAGNOSTIC_QA:"true", DIAGNOSTIC_QA_RECIPIENTS:internal.email, DIAGNOSTIC_ORIGIN:origin};
const preview = {...sample,...internal,test_mode:true};
for (const [description, status, payload, expected, state] of [
  ["302 redirect", 302, confirmed(preview), 502, "unverified"],
  ["202 with run ID", 202, {accepted: true, id: "x"}, 502, "unverified"],
  ["204 empty", 204, null, 502, "unverified"],
  ["200 accepted", 200, {ok: true}, 502, "unverified"],
  ["200 unrelated ID", 200, {ok: true, id: "1"}, 502, "unverified"],
  ["200 explicit rejection", 200, {success: false}, 502, "unverified"],
  ["429 quota", 429, null, 502, "unverified"],
  ["202 cannot confirm", 202, confirmed(preview), 502, "unverified"],
  ["202 missing durable key", 202, confirmed(preview, {state: "pending"}), 502, "unverified"],
  ["202 durable receipt", 202, confirmed(preview, {state: "pending", receipt_id: "q1"}), 502, "unverified"],
  ["201 confirmed", 201, confirmed(preview), 200, "confirmed"],
  ["200 confirmed", 200, confirmed(preview), 200, "confirmed"]
]) {
  test(description, async t => {
    const upstream = t.mock.method(globalThis, "fetch", async (url, init) => {
      assert.equal(url, config.UPSTREAM_URL);
      assert.equal(init.headers["Idempotency-Key"], sample.event_id);
      assert.equal(init.redirect, "manual");
      return payload ? Response.json(payload, {status}) : new Response(null, {status});
    });
    const result = await handle(preview,isolated);
    assert.equal(upstream.mock.callCount(), 1);
    assert.equal(result.status, expected);
    const content = await result.json();
    assert.equal(content.ok, expected === 200);
    assert.equal(content.state, state);
    if (expected === 200) {
      assert.equal(content.event_id, sample.event_id);
      assert.equal(content.receipt_id,"654321");
    } else assert.equal(content.receipt_id,undefined);
    assert.equal(!!content.conversion, false);
    assert.doesNotMatch(JSON.stringify(content), /crm_id|portal_id/);
  });
}

test("receipt must belong to the same journey, event, stage, mode, origin and portal", async t => {
  let changes;
  t.mock.method(globalThis, "fetch", async () => Response.json(confirmed(preview, changes)));
  for (changes of [{status:"parcial"}, {journey_id:"different"}, {event_id:"different"},
    {version:2}, {durable:false}, {test_mode:false}, {origem:"other"}, {portal_id:"12"},
    {crm_id:""}, {crm_id:"0"}, {crm_id:"not-a-record"}]) {
    assert.equal((await (await handle(preview,isolated)).json()).state, "unverified");
  }
});

test("invalid or misrouted input never reaches the processor", async t => {
  const outbound = t.mock.method(globalThis, "fetch", async () => Response.json({ok:true}));
  for (const change of [{event_id:"text"}, {journey_id:sample.event_id}, {status:"x"}, {aceite:false},
    {lgpd:false}, {test_mode:"no"}, {receipt_version:2}, {origem:"different"}]) {
    assert.equal((await handle({...sample, ...change})).status, 400);
  }
  assert.equal((await handle({...sample, test_mode:true})).status, 403);
  assert.equal((await handle(sample, {DIAGNOSTIC_QA:"true"})).status, 403);
  assert.equal((await handle({}, {DIAGNOSTIC_QA:"true"})).status, 403);
  assert.equal((await handle(preview, {...isolated,DIAGNOSTIC_PORTAL_ID:undefined})).status, 503);
  assert.equal((await handle(preview, {...isolated,DIAGNOSTIC_RECEIPTS:undefined})).status, 503);
  assert.equal(outbound.mock.callCount(), 0);
});

test("QA never grants a conversion even on first capture", async t => {
  t.mock.method(globalThis, "fetch", async (_,init) => Response.json(confirmed(JSON.parse(init.body))));
  for (const status of ["parcial","completo"]) {
    assert.equal((await (await handle({...preview,status},isolated)).json()).conversion,false);
  }
});

// Simulate the v1 HTTP boundary for browser-only retry and revision scenarios.
async function browserResponse(_, opts) {
  try {
    const {receipt:r} = await (await fetch(config.UPSTREAM_URL,opts)).json();
    return Response.json({ok:true,state:r.state,receipt_id:r.crm_id,journey_id:r.journey_id,
      event_id:r.event_id,status:r.status,conversion:r.first_conversion === true && r.replayed === false});
  } catch {
    return Response.json({ok:false,state:"unverified"},{status:502});
  }
}

// Exercise the exact inline submission functions without a browser or any network.
const html = readFileSync(new URL("../../../agentcore/diagnostico/index.html",import.meta.url),"utf8");
const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1]);
const main = scripts.find(s=>s.includes("async function submitStage"));
const submitCode = main.slice(main.indexOf("const tabMemory"),main.indexOf("function stepSignal"));
for (const script of scripts) new Function(script);
function tab(fetch, storage, search = "", gtag = () => {}, options = {}) {
  let loaded = false;
  const sessionStorage = {
    getItem(key) {return storage.get(key);},
    setItem(key,v) {storage.set(key,v);}
  };
  const context = { crypto, sessionStorage, TextEncoder, AbortSignal, fetch, URL, URLSearchParams,
    location:{search,origin:options.origin ?? origin}, window:{}, document:{createElement:()=>({}), head:{append(){loaded=true;}}} };
  const configured = scripts[0]
    .replace("const qaDiagnosticOrigin = '';", "const qaDiagnosticOrigin = " + JSON.stringify(options.qaOrigin ?? "") + ";")
    .replace("const qaDiagnosticEndpoint = '';", "const qaDiagnosticEndpoint = " + JSON.stringify(options.qaEndpoint ?? "") + ";");
  runInNewContext(configured,context);
  context.gtag = gtag;
  return { submit: runInNewContext(submitCode + "\nsubmitStage",context), loaded };
}
const contact = "internal-fictional-input";
const form = {origem: sample.origem, status: "completo", empresa: "Fixture", aceite:true, lgpd:true};
test("a real receipt is required even with an older proxy", async () => {
  let conversions=0;
  for (const response of [Response.json({ok:true}),new Response(null,{status:204}),
    Response.json({state:"confirmed",ok:true,conversion:true,event_id:"foreign"})]) {
    const api = tab(async()=>response,new Map(),"",()=>{conversions++;});
    assert.equal(await api.submit(form,contact),"unverified");
  }
  assert.equal(conversions,0);
});

test("same revision survives a reload, different revisions and stages get separate IDs", async t => {
  const received = [], storage = new Map(), events = [];
  t.mock.method(globalThis, "fetch", async (_,init)=>{
    const p=JSON.parse(init.body);
    received.push(p);
    return Response.json(confirmed(p));
  });
  const submit = (p,key = contact) =>
    tab(browserResponse,storage,"",(...args)=>events.push(args)).submit(p,key);
  await submit({...form,status:"parcial"});
  await submit(form);
  await submit(form);
  await submit({...form,volume:"10"});
  await submit({...form,volume:"10"}, "different-contact");
  const [partial,complete,retry,updated,other] = received;
  assert.equal(storage.get("ac-diagnostic-v1:aceite:" + partial.journey_id), partial.aceite_lgpd_em);
  assert.ok(partial.aceite_lgpd_em);
  for (const revision of [complete,retry,updated]) assert.equal(revision.aceite_lgpd_em, partial.aceite_lgpd_em);
  assert.equal(complete.event_id, retry.event_id);
  assert.notEqual(complete.event_id, partial.event_id);
  assert.notEqual(complete.event_id, updated.event_id);
  assert.equal(partial.journey_id, updated.journey_id);
  assert.notEqual(other.journey_id,updated.journey_id);
  assert.equal(events.length,2);
  assert.equal(events[0][1],"generate_lead");
  assert.doesNotMatch(JSON.stringify([...storage]), /Fixture|internal-fictional|different-contact/);
});

test("an ambiguous timeout keeps the same ID and analytics cannot cause resubmission", async t => {
  const attempts = [];
  t.mock.method(globalThis,"fetch",async (_,init)=>{
    const p=JSON.parse(init.body);
    attempts.push(p.event_id);
    if (attempts.length===1) throw Error("timeout");
    return Response.json(confirmed(p));
  });
  const api=tab(browserResponse,new Map(),"",()=>{throw Error("analytics offline");});
  await assert.rejects(api.submit(form,contact),/HTTP 502/);
  assert.equal(await api.submit(form,contact),"confirmed");
  assert.equal(attempts.length,2);
  assert.equal(attempts[0],attempts[1]);
});
test("QA requires the expected origin, exact synthetic recipient and a non-routable phone", async t => {
  const upstream=t.mock.method(globalThis,"fetch",async ()=>Response.json({ok:true}));
  const p={...sample,...internal,test_mode:true};
  for (const change of [{email:"qa-sintetico+other@example.invalid"},{email:""},{whatsapp:"10000000001"}]) {
    assert.equal((await handle({...p,...change},isolated)).status,403);
  }
  for (const change of [{DIAGNOSTIC_QA_RECIPIENTS:""},{DIAGNOSTIC_ORIGIN:""},{DIAGNOSTIC_ORIGIN:"https://other.invalid"}]) {
    assert.equal((await handle(p,{...isolated,...change})).status,403);
  }
  assert.equal(upstream.mock.callCount(),0);
});
test("test markers and unrelated brands cannot enter live delivery by changing a flag", async t => {
  const upstream=t.mock.method(globalThis,"fetch",async ()=>Response.json({ok:true}));
  for (const change of [internal,{ref:"qa-12"},{empresa:"Teste sintético"}]) {
    assert.equal((await handle({...sample,...change})).status,403);
  }
  assert.equal((await handle(sample,{DIAGNOSTIC_ORIGIN:"https://other.invalid"})).status,403);
  assert.equal(upstream.mock.callCount(),0);
});
test("test form uses isolated intake and no analytics even on confirmed completion", async t => {
  let conversions=0;
  t.mock.method(globalThis, "fetch",async (_,init)=>Response.json(confirmed(JSON.parse(init.body))));
  const qaPage = "https://preview.example.invalid";
  const qaEndpoint = "https://isolated-worker.example.invalid/";
  const api = tab((url,opts)=>{
    assert.equal(url,qaEndpoint);
    assert.equal(opts.redirect,"error");
    return handle(JSON.parse(opts.body),{...isolated,ALLOWED_ORIGIN:qaPage,DIAGNOSTIC_ORIGIN:qaPage},qaPage);
  },new Map(),"?ref=qa-demo",()=>{conversions++;},
    {origin:qaPage,qaOrigin:qaPage,qaEndpoint});
  assert.equal(api.loaded,false);
  assert.equal(await api.submit({...form,...internal},contact),"confirmed");
  assert.equal(conversions,0);
});

// These guards run in the browser before even the legacy production Worker could see QA data.
test("QA on live or any unconfigured preview cannot make a network submission", async () => {
  let calls = 0;
  const never = async () => { calls++; throw Error("fetch must not run"); };
  const preview = "https://preview.example.invalid";
  for (const [opts,search,p] of [
    [{}, "?ref=qa-demo", {...form,...internal}],
    [{}, "", {...form,...internal}],
    [{origin:preview}, "?ref=qa-demo", {...form,...internal}],
    [{origin:preview}, "", form],
    [{origin:preview,qaOrigin:preview,qaEndpoint:"https://isolated.example.invalid/"}, "", form],
    [{origin:preview,qaOrigin:"https://wrong.example.invalid",qaEndpoint:"https://isolated.example.invalid/"}, "?ref=qa-demo", {...form,...internal}]
  ]) {
    const api = tab(never,new Map(),search,()=>{},opts);
    if (opts.origin === preview || search) assert.equal(api.loaded,false);
    await assert.rejects(api.submit(p,contact),/Destino de teste/);
  }
  assert.equal(calls,0);
});

test("QA target cannot fall back to production or a user-selected URL", async () => {
  const qaPage = "https://preview.example.invalid";
  let calls=0;
  for (const qaEndpoint of [
    "https://mastercore-qualificacao-webhook.mastercore-group.workers.dev/",
    "https://mastercore-qualificacao-webhook.mastercore-group.workers.dev/qa",
    "https://mastercore.app/",
    "http://isolated.example.invalid/",
    "https://user:pass@isolated.example.invalid/",
    "https://isolated.example.invalid/?redirect=live",
    "https://isolated.example.invalid/#fragment"
  ]) {
    const api=tab(async()=>{calls++;},new Map(),"?ref=qa-demo&endpoint=https://override.invalid",
      ()=>{}, {origin:qaPage,qaOrigin:qaPage,qaEndpoint});
    await assert.rejects(api.submit({...form,...internal},contact),/Destino de teste/);
  }
  assert.equal(calls,0);
});

test("lost response after a commit, late partial, resumption, quota and dedup at the interface", async t => {
  // A disposable test double for the processor. This is not a production persistence layer.
  const { DatabaseSync } = await import("node:sqlite");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(tmpdir() + "/diagnostic-");
  let db = new DatabaseSync(dir + "/test.sqlite");
  t.after(() => { db.close(); rmSync(dir,{recursive:true,force:true}); });
  db.exec("CREATE TABLE contacts(id TEXT PRIMARY KEY,stage TEXT); CREATE TABLE events(id TEXT PRIMARY KEY,journey TEXT,stage TEXT)");
  let lost = true;
  const seen = [];
  t.mock.method(globalThis,"fetch",async (_,init)=>{
    const p=JSON.parse(init.body);
    seen.push(p);
    const first = !db.prepare("SELECT id FROM contacts WHERE id=? AND stage='completo'").get(p.journey_id);
    db.exec("BEGIN IMMEDIATE");
    const replayed = !db.prepare("INSERT OR IGNORE INTO events VALUES(?,?,?)")
      .run(p.event_id,p.journey_id,p.status).changes;
    db.prepare("INSERT INTO contacts VALUES(?,?) ON CONFLICT(id) DO UPDATE SET stage=excluded.stage WHERE contacts.stage='parcial'")
      .run(p.journey_id,p.status);
    db.exec("COMMIT");
    // Zero AI allowance: no enrichment is called and both persisted tables survive.
    if (p.status==="completo" && lost) {
      lost=false;
      db.close();
      db=new DatabaseSync(dir + "/test.sqlite");
      throw Error("response lost");
    }
    return Response.json(confirmed(p,{replayed,first_conversion:first && p.status==="completo"}));
  });
  const localStorage = new Map(), conversions = [];
  const loadTab = ()=> tab(browserResponse,localStorage,"",(...args)=>conversions.push(args));
  const api=loadTab();
  await assert.rejects(api.submit(form,contact),/HTTP 502/);
  const reloaded=loadTab();
  assert.equal(await reloaded.submit(form,contact),"confirmed");
  assert.equal(await reloaded.submit({...form,status:"parcial"},contact),"confirmed");
  assert.equal(seen[0].event_id,seen[1].event_id);
  assert.equal(seen[0].journey_id,seen[2].journey_id);
  assert.equal(db.prepare("SELECT count(*) AS n FROM contacts").get().n,1);
  assert.equal(db.prepare("SELECT stage FROM contacts").get().stage,"completo");
  assert.equal(db.prepare("SELECT count(*) AS n FROM events").get().n,2);
  assert.equal(conversions.length,0);
});


test("matching proof without receipt, wrong stage or 202 never confirms", async () => {
  let events=0;
  for (const [status,change] of [[200,{receipt_id:undefined}], [200,{receipt_id:" "}],
    [200,{status:"parcial"}],[200,{journey_id:"other"}],[202,{}]]) {
    const api=tab(async (_,init)=>Response.json({...JSON.parse(init.body),ok:true,state:"confirmed",
      conversion:true,receipt_id:"1",...change},{status}),new Map(),"",()=>events++);
    assert.equal(await api.submit(form,contact),"unverified");
  }
  assert.equal(events,0);
});

test("AgentCore rejects invalid consent before any outbound call", async t => {
  const outbound = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  for (const aceite_lgpd_em of [null, 42, "", "2026-01-01", "2026-02-30T10:00:00Z", "2026-01-01T24:00:00Z"]) {
    assert.equal((await handle({...preview, aceite_lgpd_em}, isolated)).status, 400);
  }
  assert.equal(outbound.mock.callCount(), 0);
});

test("AgentCore appends consent once on creation or existing contact, without replacing prior text", async t => {
  const aceite_lgpd_em = "2026-12-28T10:00:00.123Z";
  const marker = `[lgpd_aceite_agentcore_wa_email:${aceite_lgpd_em}]`;
  const email = "fixture@example.invalid";
  let record;
  const writes = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("/account-info/v3/details")) return Response.json({portalId:52439324});
    if (url.endsWith("/associations/notes?limit=100")) return Response.json({results:[]});
    if (url.endsWith("/objects/notes")) return Response.json({id:"456"},{status:201});
    if (init.method === "GET") {
      assert.ok(new URL(url).searchParams.get("properties").split(",").includes("message"));
      return record ? Response.json(record) : new Response(null,{status:404});
    }
    const {properties} = JSON.parse(init.body);
    writes.push(properties);
    const message = [...(record?.propertiesWithHistory.message ?? [])];
    if (properties.message) message.unshift({value:properties.message, timestamp:"2026-12-29T00:00:00Z"});
    record = {id:"123", properties:{...record?.properties, ...properties}, propertiesWithHistory:{message}};
    return Response.json(record, {status:init.method === "POST" ? 201 : 200});
  });
  const send = status => handle({...sample, email, status, aceite_lgpd_em},
    {HUBSPOT_TOKEN_LEADS:"fixture", UPSTREAM_URL:undefined});
  assert.equal((await send("parcial")).status, 200);
  assert.equal(record.properties.message, marker);
  record.properties.message = "Histórico sintético  ";
  record.propertiesWithHistory.message = [{value:record.properties.message, timestamp:"2026-12-28T00:00:00Z"}];
  assert.equal((await send("parcial")).status, 200);
  assert.deepEqual(writes[1], {message:"Histórico sintético  \n" + marker});
  const result = await send("completo");
  assert.equal(result.status, 200);
  assert.equal((await result.json()).processing, "disabled");
  assert.equal((await send("parcial")).status, 200);
  assert.equal(writes.length, 3);
  const lines = record.properties.message.split("\n");
  assert.deepEqual(lines.slice(0,2), ["Histórico sintético  ", marker]);
  assert.equal(lines.length, 3);
  assert.match(lines[2], /^\[completo:[a-f0-9]{64}\]$/);
});
