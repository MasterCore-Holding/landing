import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Miniflare, Response } from "miniflare";
import { env, jwk, sign } from "./access.mjs";

const certs = "https://team.example/cdn-cgi/access/certs";
const hook = env.JARVIS_ACTION_WEBHOOK_URL;
const redirect = () => Response.redirect("https://other.example/target", 307);
const keys = kid => Response.json({ keys: [{ ...jwk, kid }] });

function setup(t, { certificates = () => keys("test"), webhook = () => new Response() } = {}) {
  const calls = [];
  const mf = new Miniflare({
    modules: true,
    scriptPath: fileURLToPath(new URL("../src/index.js", import.meta.url)),
    compatibilityDate: "2025-01-01",
    bindings: env,
    kvNamespaces: ["JARVIS_KV"],
    async outboundService(request) {
      calls.push(request.url);
      if (request.url === certs) return certificates();
      if (request.url === hook) return webhook(request);
      return new Response(null, { status: 404 });
    },
  });
  t.after(() => mf.dispose());

  async function send(token, action = false) {
    const path = action ? "action" : "vitals";
    const result = await mf.dispatchFetch("https://site.example/jarvis/api/" + path, {
      method: action ? "POST" : "GET",
      headers: { "Cf-Access-Jwt-Assertion": token, "Content-Type": "application/json" },
      body: action ? JSON.stringify({ acao: "resumo" }) : undefined,
    });
    return [result.status, await result.json()];
  }
  return { send, calls };
}

test("workerd: vitals valida assinatura, e-mail, audiência e expiração", async t => {
  const { send, calls } = setup(t);
  assert.equal((await send(await sign()))[0], 200);
  for (const claims of [{ email: "outro@example.org" }, { aud: ["outro"] }, { exp: 1 }]) {
    assert.deepEqual(await send(await sign(claims)), [401, { erro: "acesso_restrito" }]);
  }
  assert.deepEqual(calls, [certs]);
});

test("workerd: kid ausente no cache força uma única atualização", async t => {
  let kid = "test";
  const { send, calls } = setup(t, { certificates: () => keys(kid) });
  assert.equal((await send(await sign()))[0], 200);
  kid = "novo";
  assert.equal((await send(await sign({}, { kid })))[0], 200);
  assert.deepEqual(calls, [certs, certs]);
  assert.equal((await send(await sign({}, { kid: "ausente" })))[0], 401);
  assert.deepEqual(calls, [certs, certs, certs]);
});

test("workerd: recusa redirect das certs sem seguir Location", async t => {
  const { send, calls } = setup(t, { certificates: redirect });
  assert.deepEqual(await send(await sign()), [401, { erro: "acesso_restrito" }]);
  assert.deepEqual(calls, [certs]);
});

test("workerd: action envia Bearer e não segue redirect do webhook", async t => {
  const received = [];
  const { send, calls } = setup(t, {
    async webhook(request) {
      received.push([request.method, request.headers.get("Authorization"), (await request.json()).acao]);
      return received.length === 1 ? new Response() : redirect();
    },
  });
  const token = await sign();
  assert.deepEqual(await send(token, true), [202, { ok: true }]);
  assert.deepEqual(await send(token, true), [502, { erro: "acao_nao_confirmada" }]);
  const expected = ["POST", "Bearer " + env.JARVIS_ACTION_WEBHOOK_SECRET, "resumo"];
  assert.deepEqual(received, [expected, expected]);
  assert.deepEqual(calls, [certs, hook, hook]);
});
