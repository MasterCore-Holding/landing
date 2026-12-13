import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { env, jwk, sign } from "./access.mjs";

const snapshot = {
  empresas: ["Empresa A", { nome: "Empresa B" }], tarefas: ["Tarefa A"],
  agentes: [{ ativo: true }], atualizado_em: "2026-01-01T00:00:00Z",
};

const valid = await sign();

function setup(t, { raw = JSON.stringify(snapshot), config = {}, hook = () => new Response() } = {}) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    if (url === "https://team.example/cdn-cgi/access/certs") {
      return Response.json({ keys: [{ ...jwk, kid: "test" }] });
    }
    return hook();
  });
  const kv = t.mock.fn(async () => raw);
  async function send({
    path = "vitals", method = path === "action" ? "POST" : "GET",
    token = valid, body, type = "application/json",
  } = {}) {
    const headers = { "Content-Type": type };
    if (token) headers["Cf-Access-Jwt-Assertion"] = token;
    const request = new Request("https://site.example/jarvis/api/" + path, {
      method, headers, body: JSON.stringify(body),
    });
    const result = await worker.fetch(request, { ...env, JARVIS_KV: { get: kv }, ...config });
    assert.equal(result.headers.get("Cache-Control"), "no-store");
    assert.equal(result.headers.get("Content-Type"), "application/json");
    assert.equal(result.headers.has("Access-Control-Allow-Origin"), false);
    return [result.status, await result.json()];
  }
  return { send, kv, calls };
}

test("sem JWT, inclusive em caminho desconhecido", async t => {
  const { send, calls } = setup(t);
  for (const path of ["vitals", "action", "outro"]) {
    assert.deepEqual(await send({ path, token: null }), [401, { erro: "acesso_restrito" }]);
  }
  assert.equal(calls.length, 0);
});

for (const [name, claims] of Object.entries({
  "email diferente": { email: "outro@example.org" },
  "aud errado": { aud: ["outro"] },
  "expirado": { exp: 1 },
  "nbf futuro": { nbf: 4102444800 },
  "iss errado": { iss: "https://other.example" },
})) {
  test(name, async t => {
    const { send, kv } = setup(t);
    assert.deepEqual(await send({ token: await sign(claims) }), [401, { erro: "acesso_restrito" }]);
    assert.equal(kv.mock.callCount(), 0);
  });
}

test("assinatura inválida, algoritmo incorreto e JWT malformado", async t => {
  const { send } = setup(t);
  const tampered = valid.replace(/\.[^.]+$/, "." + Buffer.alloc(256).toString("base64url"));
  for (const token of [tampered, await sign({}, { alg: "HS256" }), "inválido"]) {
    assert.deepEqual(await send({ token }), [401, { erro: "acesso_restrito" }]);
  }
});

test("vitals lê a chave correta e reutiliza certificados por até uma hora", async t => {
  const { send, kv, calls } = setup(t);
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 3600001);
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await send({ token: await sign({ aud: env.ACCESS_AUD }) }), [200, snapshot]);
  }
  assert.deepEqual(kv.mock.calls[0].arguments, ["vitals"]);
  assert.equal(calls.length, 1);
  Date.now.mock.mockImplementation(() => now + 7200002);
  assert.deepEqual(await send({ token: await sign() }), [200, snapshot]);
  assert.equal(calls.length, 2);
});

test("KV vazio", async t => {
  const { send } = setup(t, { raw: null });
  const start = Date.now();
  const [status, data] = await send();
  const time = Date.parse(data.atualizado_em);
  assert.ok(time >= start && time <= Date.now());
  assert.deepEqual([status, data], [200, { empresas: [], tarefas: [], agentes: [], atualizado_em: data.atualizado_em }]);
});

test("KV com formato inválido", async t => {
  const { send } = setup(t, { raw: JSON.stringify({ ...snapshot, empresas: [null] }) });
  assert.deepEqual(await send(), [502, { erro: "vitals_indisponiveis" }]);
});

const action = { path: "action", body: { acao: "resumo" } };
test("ação fora da lista, campos extras ou tipo incorreto", async t => {
  const { send, calls } = setup(t);
  for (const options of [{ body: { acao: "outra" } }, { body: { acao: "resumo", extra: 1 } }, { type: "text/plain" }]) {
    assert.equal((await send({ ...action, ...options }))[0], 400);
  }
  assert.ok(calls.every(call => call.url !== env.JARVIS_ACTION_WEBHOOK_URL));
});

test("ações aceitas com Bearer e corpo do painel", async t => {
  const { send, calls } = setup(t);
  for (const acao of ["resumo", "tarefas", "agentes"]) {
    assert.deepEqual(await send({ path: "action", body: { acao } }), [202, { ok: true }]);
    const { url, options } = calls.at(-1);
    assert.equal(url, env.JARVIS_ACTION_WEBHOOK_URL);
    assert.equal(options.method, "POST");
    assert.deepEqual(options.headers, { Authorization: "Bearer test-only", "Content-Type": "application/json" });
    const body = JSON.parse(options.body);
    assert.deepEqual(body, { acao, origem: "painel-jarvis", em: new Date(body.em).toISOString() });
  }
});

for (const [name, hook] of [
  ["erro HTTP", () => new Response(null, { status: 500 })],
  ["timeout", () => { throw new DOMException("timeout", "TimeoutError"); }],
]) {
  test("webhook com " + name, async t => {
    const { send } = setup(t, { hook });
    assert.deepEqual(await send(action), [502, { erro: "acao_nao_confirmada" }]);
  });
}

for (const key of ["JARVIS_ACTION_WEBHOOK_URL", "JARVIS_ACTION_WEBHOOK_SECRET"]) {
  test(key + " ausente", async t => {
    const { send } = setup(t, { config: { [key]: "" } });
    assert.deepEqual(await send(action), [503, { erro: "acao_indisponivel" }]);
  });
}

test("caminho desconhecido e métodos inválidos", async t => {
  const { send } = setup(t);
  assert.equal((await send({ path: "outro" }))[0], 404);
  assert.equal((await send({ method: "OPTIONS" }))[0], 405);
  assert.equal((await send({ path: "action", method: "GET" }))[0], 405);
});
