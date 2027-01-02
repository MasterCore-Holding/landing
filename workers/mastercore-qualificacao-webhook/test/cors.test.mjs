import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const master = "https://mastercore.app";
const engine = "https://enginecore.app";
const both = `${master},${engine}`;
const env = {
  ALLOWED_ORIGIN: both,
  HUBSPOT_TOKEN_LEADS: "fixture",
  JARVIS_WEBHOOK_SECRET: "test-only",
};

const lead = JSON.stringify({email:"fixture@example.invalid",origem:"EngineCore",status:"completo"});
function crm(url, init) {
  if (url.endsWith("/associations/notes?limit=100")) return Response.json({results:[]});
  if (url.endsWith("/objects/notes")) return Response.json({id:"456"},{status:201});
  if (init.method === "GET") return lookup(url);
}
const lookup = url => url.endsWith("/details") ? Response.json({portalId:52439324}) : Response.json({id:"123",properties:{}});
function request(method, origin, body = lead) {
  return new Request("https://worker.example", {
    method,
    headers: origin ? { Origin: origin } : {},
    body: method === "POST" ? body : undefined,
  });
}

function checkCors(response, origin) {
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal(response.headers.get("Vary"), "Origin");
}

for (const method of ["OPTIONS", "POST"]) {
  for (const [origin, allowed, accepted] of [
    [master, both, true],
    [engine, both, true],
    ["https://evil.example", both, false],
    [undefined, both, false],
    [engine, engine, true],
    [master, engine, false],
    [engine, ` ${master} , , ${engine} `, true],
    [master, undefined, true],
    [engine, undefined, false],
  ]) {
    test(`${method} ${origin ?? "sem Origin"} | ${allowed ?? "padrão"}`, async t => {
      const upstream = t.mock.method(globalThis, "fetch", async (url, init) => crm(url, init) ?? Response.json({id:"123"}));
      const response = await worker.fetch(request(method, origin), { ...env, ALLOWED_ORIGIN: allowed });
      assert.equal(upstream.mock.callCount(), accepted && method === "POST" ? 6 : 0);
      if (accepted) {
        assert.equal(response.status, method === "OPTIONS" ? 204 : 200);
        checkCors(response, origin);
      } else {
        assert.equal(response.status, 403);
        assert.equal(response.headers.has("Access-Control-Allow-Origin"), false);
        assert.deepEqual(await response.json(), { ok: false, error: "Origem não permitida" });
      }
    });
  }
}

test("POST mantém a origem validada nas respostas de erro", async t => {
  const upstream = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429 }));
  for (const [body, overrides, status] of [
    ["{", {}, 400],
    [" ".repeat(65537), {}, 413],
    [lead, { HUBSPOT_TOKEN_LEADS: "" }, 503],
    ["{}", {}, 400],
    [lead, {}, 503],
  ]) {
    const response = await worker.fetch(request("POST", engine, body), { ...env, ...overrides });
    assert.equal(response.status, status);
    checkCors(response, engine);
  }
  assert.equal(upstream.mock.callCount(), 2);
});

test("HTTP 2xx não mascara rejeição explícita do destino", async t => {
  for (const payload of [{ok:false}, {success:false}, {error:"detalhe privado"}]) {
    const upstream = t.mock.method(globalThis, "fetch", async (url, init) => crm(url, init) ?? Response.json({id:"123",...payload}, {status:200}));
    const response = await worker.fetch(request("POST", master), env);
    assert.equal(response.status, 502);
    checkCors(response, master);
    assert.deepEqual(await response.json(), {ok:false,state:"unverified"});
    upstream.mock.restore();
  }
});

test("JSON malformado com HTTP 200 não confirma envio", async t => {
  t.mock.method(globalThis,"fetch", async (url, init) => crm(url, init) ?? new Response("{", {headers:{"Content-Type":"application/json"}}));
  const response = await worker.fetch(request("POST", engine), env);
  assert.equal(response.status,502);
  checkCors(response,engine);
  assert.equal((await response.json()).ok,false);
});

test("ack explícito, 204 e resposta vazia nunca confirmam", async t => {
  for (const make of [
    () => Response.json({ok:true}),
    () => new Response(null,{status:204}),
    () => new Response("",{headers:{"Content-Type":"application/json"}})
  ]) {
    const upstream=t.mock.method(globalThis,"fetch",async(url, init)=>crm(url, init) ?? make());
    const response=await worker.fetch(request("POST",engine),env);
    assert.equal(response.status,502);
    assert.deepEqual(await response.json(),{ok:false,state:"unverified"});
    upstream.mock.restore();
  }
});

test("limite de 64 KiB mede bytes UTF-8, não caracteres", async t => {
  const upstream=t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:204}));
  const response=await worker.fetch(request("POST",master,JSON.stringify({data:"é".repeat(40000)})),env);
  assert.equal(response.status,413);
  assert.equal(upstream.mock.callCount(),0);
});
