import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { safe, draft } from "../src/policy.mjs";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const brands = ["mastercore", "agentcore", "enginecore", "pepticore"];
const comment = (id, text, from = "99") => ({ id: String(id), text, from: { id: from }, media: { id: "81" } });
async function setup(t, scope = "group", flags = {}) {
  const kvName = "IG_" + scope.toUpperCase() + "_KV";
  const bindings = {
    IG_ENGINE_ENABLED: "on", AUTO_PUBLISH_ENABLED: "on", COMMENT_TO_DM_ENABLED: "off",
    DEPLOYMENT_SCOPE: scope, IG_INTERNAL_SECRET: "poll", IG_APPROVAL_SECRET: "approve",
    META_VERIFY_TOKEN: "verify", META_APP_SECRET: "test", JARVIS_WEBHOOK_URL: "https://jarvis.test/",
    JARVIS_WEBHOOK_SECRET: "hook", ...flags,
  };
  brands.forEach((b, i) => {
    const k = "IG_" + b.toUpperCase();
    bindings[k + "_ACCOUNT_ID"] = String(i + 1);
    bindings[k + "_TOKEN"] = "token" + (i + 1);
    bindings[k + "_LINK"] = "https://" + b + ".test/";
    bindings[k + "_CONTEXT"] = bindings[k + "_KEYWORD"] = b;
  });
  const state = { calls: [], packets: [], posts: [], answered: new Set(), comments: [] };
  const mf = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: root + "worker.mjs",
    compatibilityDate: "2026-05-01", bindings, kvNamespaces: [kvName],
    durableObjects: { BRAND_QUEUE: { className: "BrandQueue", useSQLite: true } },
    outboundService: async req => {
      const url = new URL(req.url);
      const token = req.headers.get("Authorization");
      state.calls.push([url.pathname, token]);
      if (url.hostname === "jarvis.test") {
        assert.equal(token, "Bearer hook");
        state.packets.push(await req.json());
        return new Response("ok");
      }
      assert.equal(url.hostname, "graph.facebook.com");
      const [, , key, edge] = url.pathname.split("/");
      const from = { id: token.at(-1) };
      if (edge === "media") return Response.json({ data: [{ id: "81", owner: { id: key } }] });
      if (edge === "comments") return Response.json({ data: state.comments });
      if (edge === "replies" && req.method === "GET") {
        return Response.json({ data: state.answered.has(key) ? [{ from }] : [] });
      }
      if (edge === "replies" && req.method === "POST") {
        state.posts.push((await req.json()).message);
        return Response.json({ id: "9" + key });
      }
      assert.equal(req.method, "GET");
      return Response.json({ id: key, from, text: state.bad ? "outra" : state.posts.at(-1) });
    },
  });
  t.after(() => mf.dispose());
  const request = (path, init) => mf.dispatchFetch("https://test" + path, init);
  const internal = (route, body, secret = route) => request("/internal/" + route, {
    method: "POST", headers: { Authorization: "Bearer " + secret }, body: JSON.stringify(body),
  });
  const hook = (account, comments, tamper = false) => {
    const body = JSON.stringify({ object: "instagram", entry: [{ id: account,
      changes: comments.map(value => ({ field: "comments", value })) }] }, null, 2);
    const signature = createHmac("sha256", "test").update(body).digest("hex");
    return request("/webhook/meta", { method: "POST", body: body + (tamper ? " " : ""),
      headers: { "X-Hub-Signature-256": "sha256=" + signature } });
  };
  const kv = await mf.getKVNamespace(kvName);
  return Object.assign(state, { request, hook, internal, kv, mf });
}

for (const scope of ["group", "pepticore"]) {
  test(scope + " • validação Meta, HMAC bruto, escopo e token", async t => {
    const s = await setup(t, scope);
    const own = scope === "group" ? "2" : "4";
    const other = own === "2" ? "4" : "2";
    const query = "/webhook/meta?hub.mode=subscribe&hub.challenge=abc&hub.verify_token=";
    assert.equal(await (await s.request(query + "verify")).text(), "abc");
    assert.equal((await s.request(query + "wrong")).status, 403);
    const data = [comment(31, "Olá")];
    assert.equal((await s.hook(own, data, true)).status, 401);
    for (const ig_account_id of [other, "333"]) {
      assert.equal((await s.hook(ig_account_id, data)).status, 403);
      assert.equal((await s.internal("poll", { ig_account_id })).status, 403);
      assert.equal((await s.internal("approve", { ig_account_id })).status, 403);
    }
    assert.equal(s.calls.length, 0);
    assert.equal((await s.hook(own, data)).status, 200);
    assert.equal(s.calls[0][1], "Bearer token" + own);
    assert.equal(s.packets[0].brand, brands[own - 1]);
  });
}

test("OFF impede cron, ingestão e aprovação", async t => {
  const s = await setup(t, "group", { IG_ENGINE_ENABLED: "off" });
  await (await s.mf.getWorker()).scheduled();
  assert.equal((await s.internal("poll", {})).status, 503);
  assert.equal((await s.internal("approve", {})).status, 503);
  assert.equal((await s.hook("1", [comment(1, "Oi")])).status, 503);
  assert.equal(s.calls.length, 0);
});

test("poll, cron, dedup entre canais, TTL e intervenção humana", async t => {
  const s = await setup(t);
  s.comments = [comment(11, "Oi", "1"), comment(12, "Oi"), comment(13, "agentcore")];
  s.answered.add("12");
  const body = { ig_account_id: "1" };
  assert.equal((await s.internal("poll", body, "wrong")).status, 401);
  assert.equal((await s.internal("poll", body)).status, 200);
  await s.hook("1", s.comments);
  assert.deepEqual(s.packets.map(p => p.comment_id), ["13"]);
  const keys = await s.kv.list();
  assert.equal(keys.keys[0].name, "brand:mastercore:comment:13");
  assert.ok(Math.abs(keys.keys[0].expiration - Date.now()/1000 - 604800) < 10);
  s.answered.add("13");
  assert.equal((await s.internal("approve", s.packets[0].action.body)).status, 409);
  assert.equal(s.posts.length, 0);
  s.comments = [comment(13, "Oi")];
  s.answered.clear();
  await (await s.mf.getWorker()).scheduled();
  assert.deepEqual(s.packets.map(p => p.brand), brands.slice(0, 3));
});

test("3 > 2 > 1, portão de saúde sem texto, classes e DM OFF", async t => {
  const s = await setup(t);
  const cases = ["proposta com dose", "desconto", "contrato", "SLA", "tenho 15 anos", "CPF",
    "sintomas sigilosos", "prescrição", "diagnóstico médico", "efeito terapêutico",
    "quanto custa?", "agentcore", "demora", "soa robótico?", "obrigado"];
  const rows = cases.map((x, i) => comment(30+i, x));
  rows.push({ ...comment(49, "demora"), parent_id: "42" });
  assert.equal((await s.hook("2", rows)).status, 200);
  const p = s.packets;
  assert.deepEqual(p.map(x => x.track), [3,3,3,3,3,3,2,2,2,2,1,1,1,1,1,1]);
  for (const x of p.slice(0, 10)) {
    assert.ok(!x.action && !x.draft);
    if (x.track === 2) {
      assert.equal(x.status, "blocked_health_gate");
      assert.equal(x.gate, "portao-conteudo-saude");
    } else assert.equal(x.priority, "red");
  }
  assert.doesNotMatch(JSON.stringify(s.calls) + JSON.stringify(p) +
    await s.kv.get("brand:agentcore:comment:36"), /sigilosos/);
  for (const file of ["worker", "policy"]) assert.doesNotMatch(readFileSync(root + file + ".mjs","utf8"), /console\./);
  assert.match(p[10].draft, /diagnóstico/);
  assert.ok(p[11].dm_candidate && !p[11].direct_link);
  assert.equal(p[11].class, "A");
  assert.equal(p[12].class, "B");
  assert.match(p[12].draft, / ou /);
  assert.match(p[13].draft, /WhatsApp comercial oficial da MasterCore/);
  assert.equal(p[14].class, "C");
  assert.match(p[15].draft, /diagnóstico/);
  assert.equal(s.posts.length, 0);
});

test("aprovação explícita, duplo clique, 15 seguidas, edição e releitura", async t => {
  const s = await setup(t);
  const approve = (body, secret) => s.internal("approve", body, secret);
  for (let n = 1; n <= 17; n++) {
    await s.hook("3", [comment(n, "Obrigado")]);
    const body = s.packets.at(-1).action.body;
    if (n === 1) {
      assert.equal((await approve(body, "poll")).status, 401);
      assert.equal((await approve({ ...body, approved: false })).status, 403);
      assert.equal((await approve({ ...body, message: "R$ 10" })).status, 422);
      assert.equal((await approve({ ...body, approval_id: "fake" })).status, 409);
    }
    if (n === 16) body.message = "Muito obrigado!";
    if (n === 17) s.bad = true;
    const responses = await Promise.all([approve(body), approve(body)]);
    responses.sort((a,b) => a.status - b.status);
    assert.equal(s.posts.length, n);
    if (s.bad) {
      assert.deepEqual(responses.map(r => r.status), [409, 502]);
      break;
    }
    assert.equal(responses[1].status, 409);
    const result = await responses[0].json();
    assert.equal(result.calibration_ready, n === 15);
    const streak = n === 16 ? 0 : n;
    assert.equal(result.calibration_streak, streak);
    assert.equal(await s.kv.get("brand:enginecore:calibration_streak"), String(streak));
  }
});

test("IA restrita, fallback e filtro inclusive nas edições", async () => {
  for (const response of ["R$ 20", "preço", "tabela", "10%", "garantimos", "cura", "convite beta PeptiCore", "a\nb\nc\nd"]) {
    assert.equal(safe(response), false);
    assert.equal(await draft({ AI: { run: async () => ({ response }) } }, {}, "thanks"), "Obrigado por acompanhar!");
  }
  const AI = { run: async (_, { prompt }) => ({ response: JSON.parse(prompt).choices[1] }) };
  assert.equal(await draft({ AI }, {}, "thanks"), "Valeu por compartilhar isso com a gente!");
});

test("PeptiCore isolada, saúde em todas as marcas e UTM só no pacote autorizado", async t => {
  for (const scope of ["group", "pepticore"]) {
    const s = await setup(t, scope, { COMMENT_TO_DM_ENABLED: "on" });
    for (const account of scope === "group" ? ["1", "2", "3"] : ["4"]) {
      const brand = brands[account - 1];
      await s.hook(account, [comment(81, "dose"), comment(82, brand), comment(83, "parece robótico?")]);
      const [blocked, hot, generic] = s.packets.slice(-3);
      assert.equal(blocked.status, "blocked_health_gate");
      assert.equal((await s.internal("approve", { approved: true, brand, ig_account_id: account,
        comment_id: "81" })).status, 409);
      assert.equal(new URL(hot.direct_link).hostname, brand + ".test");
      assert.match(hot.direct_link, /utm_content=81/);
      assert.ok(!generic.direct_link);
      if (account === "4") {
        assert.doesNotMatch(JSON.stringify(s.packets), /mastercore|agentcore|enginecore/i);
        assert.equal((await s.internal("approve", { ...hot.action.body, message: "Procure a MasterCore" })).status, 422);
      }
    }
    assert.equal(s.posts.length, 0);
  }
});
