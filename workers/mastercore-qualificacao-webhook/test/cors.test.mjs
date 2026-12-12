import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const master = "https://mastercore.app";
const engine = "https://enginecore.app";
const both = `${master},${engine}`;
const env = {
  ALLOWED_ORIGIN: both,
  UPSTREAM_URL: "https://upstream.example",
  JARVIS_WEBHOOK_SECRET: "test-only",
};

function request(method, origin, body = "{}") {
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
      const upstream = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
      const response = await worker.fetch(request(method, origin), { ...env, ALLOWED_ORIGIN: allowed });
      assert.equal(upstream.mock.callCount(), accepted && method === "POST" ? 1 : 0);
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
    ["{}", { JARVIS_WEBHOOK_SECRET: "" }, 503],
    ["{}", { UPSTREAM_URL: "" }, 502],
    ["{}", {}, 429],
  ]) {
    const response = await worker.fetch(request("POST", engine, body), { ...env, ...overrides });
    assert.equal(response.status, status);
    checkCors(response, engine);
  }
  assert.equal(upstream.mock.callCount(), 1);
});
