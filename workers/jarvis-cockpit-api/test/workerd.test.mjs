import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Miniflare, Response } from "miniflare";
import { env, jwk, sign } from "./access.mjs";

const certs = "https://team.example/cdn-cgi/access/certs";
const hook = env.JARVIS_ACTION_WEBHOOK_URL;
const redirect = () => Response.redirect("https://other.example/target", 307);
const keys = kid => Response.json({ keys: [{ ...jwk, kid }] });

function setup(t, { certificates = () => keys("test"), webhook = () => new Response(), bindings = env, clock = false } = {}) {
  const calls = [];
  const scriptPath = fileURLToPath(new URL("../src/index.js", import.meta.url));
  const mf = new Miniflare({
    scriptPath,
    modules: clock ? [
      {
        type: "ESModule", path: scriptPath + ".clock.mjs",
        contents: `
          import worker from "./index.js";
          export default {
            fetch(request, env) {
              Date.now = () => Number(request.headers.get("X-Test-Time"));
              return worker.fetch(request, env);
            }
          };
        `,
      },
      { type: "ESModule", path: scriptPath },
    ] : true,
    compatibilityDate: "2025-01-01",
    bindings,
    kvNamespaces: ["JARVIS_KV"],
    async outboundService(request) {
      calls.push(request.url);
      if (request.url === certs) return certificates();
      if (request.url === hook) return webhook(request);
      return new Response(null, { status: 404 });
    },
  });
  t.after(() => mf.dispose());

  async function send(token, action = false, time = Date.now()) {
    const path = action ? "action" : "vitals";
    const result = await mf.dispatchFetch("https://site.example/jarvis/api/" + path, {
      method: action ? "POST" : "GET",
      headers: { ...(clock && { "X-Test-Time": String(time) }), "Cf-Access-Jwt-Assertion": token, "Content-Type": "application/json" },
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
  assert.deepEqual(calls, [certs, certs]);
});

test("workerd: dois kids desconhecidos seguidos fazem uma só busca de certs", async t => {
  const { send, calls } = setup(t);
  for (const kid of ["ausente1", "ausente2"]) {
    assert.deepEqual(await send(await sign({}, { kid })), [401, { erro: "acesso_restrito" }]);
  }
  assert.equal((await send(await sign()))[0], 200);
  assert.deepEqual(calls, [certs]);
});

test("workerd: novo refresh por kid desconhecido só a partir de 60 s", async t => {
  let kid = "test";
  const { send, calls } = setup(t, { clock: true, certificates: () => keys(kid) });
  const now = Date.now();
  assert.equal((await send(await sign(), false, now))[0], 200);
  assert.deepEqual(await send(await sign({}, { kid: "ausente" }), false, now),
    [401, { erro: "acesso_restrito" }]);
  assert.deepEqual(calls, [certs, certs]);
  kid = "novo";
  const token = await sign({}, { kid });
  assert.deepEqual(await send(token, false, now + 59999), [401, { erro: "acesso_restrito" }]);
  assert.deepEqual(calls, [certs, certs]);
  assert.equal((await send(token, false, now + 60000))[0], 200);
  assert.deepEqual(calls, [certs, certs, certs]);
});

test("workerd: normaliza caixa e espaços nas pontas dos dois e-mails", async t => {
  const { send } = setup(t, { bindings: { ...env, ALLOWED_EMAIL: " contato@MASTERCORE.app " } });
  for (const email of ["Contato@MasterCore.app", "  CONTATO@mastercore.app "]) {
    assert.equal((await send(await sign({ email })))[0], 200);
  }
  assert.deepEqual(await send(await sign({ email: "outro@mastercore.app" })),
    [401, { erro: "acesso_restrito" }]);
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
