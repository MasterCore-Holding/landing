import { classify, draft, safe } from "./policy.mjs";

const ttl = 7 * 86400;
const id = v => typeof v === "string" && /^\d{1,32}$/.test(v);
const json = Response.json.bind(Response);
function check(ok, status = 400) {
  if (!ok) throw new Response(null, { status });
}
function failure(e) {
  return new Response(null, { status: e instanceof Response ? e.status : 502 });
}

function brandsOutside(a) {
  return a.brand === "pepticore" ? ["mastercore", "agentcore", "enginecore"] : ["pepticore"];
}

function config(env) {
  const group = env.DEPLOYMENT_SCOPE === "group";
  check(group || env.DEPLOYMENT_SCOPE === "pepticore", 503);
  const kv = group ? env.IG_GROUP_KV : env.IG_PEPTICORE_KV;
  check(kv && !(group ? env.IG_PEPTICORE_KV : env.IG_GROUP_KV), 503);
  const accounts = (group ? ["mastercore", "agentcore", "enginecore"] : ["pepticore"]).map(brand => {
    const get = suffix => env["IG_" + brand.toUpperCase() + "_" + suffix];
    return { brand, account: get("ACCOUNT_ID"), token: get("TOKEN"), context: get("CONTEXT"),
      keyword: get("KEYWORD"), link: get("LINK") };
  });
  for (const field of ["account", "token", "context", "keyword", "link"]) {
    const values = accounts.map(a => a[field]);
    check(values.every(Boolean) && new Set(values).size === values.length, 503);
  }
  check(accounts.every(a => id(a.account) && new URL(a.link).protocol === "https:"), 503);
  return { accounts, kv };
}

async function remote(url, token, body, parse = true) {
  check(token && new URL(url).protocol === "https:", 503);
  const res = await fetch(url, {
    method: body ? "POST" : "GET", redirect: "manual", signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  check(res.ok, 502);
  if (parse) return res.json();
}
const graph = (a, path, body) => remote("https://graph.facebook.com/v25.0/" + path, a.token, body);

async function answered(a, comment) {
  let after = "";
  for (let page = 0; page < 5; page++) {
    const replies = await graph(a, comment + "/replies?fields=from&limit=50" + after);
    if (replies.data.some(r => r.from?.id === a.account)) return true;
    check(replies.data.every(r => id(r.from?.id)), 502);
    if (!replies.paging?.next) return false;
    check(replies.paging.cursors?.after, 502);
    after = "&after=" + encodeURIComponent(replies.paging.cursors.after);
  }
  throw new Error("pagination");
}

function direct(a, media) {
  const link = new URL(a.link);
  link.searchParams.set("utm_source", "instagram");
  link.searchParams.set("utm_medium", "direct");
  link.searchParams.set("utm_campaign", a.brand);
  link.searchParams.set("utm_content", media);
  return link.href;
}

// Um objeto por marca. KV é eventualmente consistente e não oferece compare-and-swap.
export class BrandQueue {
  constructor(state, env) {
    this.store = state.storage;
    this.env = env;
    this.tail = Promise.resolve();
  }
  fetch(req) {
    const job = this.tail.then(async () => {
      const { account, comment, approval } = await req.json();
      const { accounts, kv } = config(this.env);
      const a = accounts.find(x => x.account === account);
      check(a && id(comment.id), 403);
      const key = "brand:" + a.brand + ":comment:" + comment.id;
      const record = await this.store.get(key);
      if (approval) return this.approve(a, kv, key, record, approval);
      if (record || comment.from.id === account || await answered(a, comment.id)) return json({ ignored: true });
      const policy = classify(comment.text, a, !!comment.parent_id);
      const item = { brand: a.brand, ig_account_id: account, comment_id: comment.id,
        media_id: comment.media.id, ...policy };
      if (item.track === 1) {
        item.draft = await draft(this.env, a, item.intent);
        check(safe(item.draft), 503);
        item.action = { method: "POST", path: "/internal/approve", body: {
          ig_account_id: account, brand: a.brand, comment_id: comment.id,
          approval_id: crypto.randomUUID(), approved: true,
        } };
        if (item.dm_candidate && this.env.COMMENT_TO_DM_ENABLED === "on") {
          item.direct_link = direct(a, item.media_id);
        }
      }
      await kv.put(key, JSON.stringify(item), { expirationTtl: ttl });
      await remote(this.env.JARVIS_WEBHOOK_URL, this.env.JARVIS_WEBHOOK_SECRET,
        { ...item, event_id: key }, false);
      const expires = Date.now() + ttl * 1000;
      if (!await this.store.getAlarm()) await this.store.setAlarm(expires);
      await this.store.put(key, { expires, status: item.status });
      return json({ status: item.status });
    }).catch(failure);
    this.tail = job.then(() => {});
    return job;
  }
  async alarm() {
    const rows = await this.store.list({ prefix: "brand:" });
    let next = Infinity;
    for (const [key, row] of rows) {
      if (row.expires <= Date.now()) await this.store.delete(key);
      else next = Math.min(next, row.expires);
    }
    if (next < Infinity) await this.store.setAlarm(next);
  }
  async approve(a, kv, key, record, body) {
    check(body.approved === true && body.brand === a.brand, 403);
    check(record?.status === "pending_approval" && record.expires > Date.now(), 409);
    const item = await kv.get(key, "json");
    check(item?.track === 1 && item.ig_account_id === a.account &&
      item.action.body.approval_id === body.approval_id, 409);
    const message = body.message ?? item.draft;
    check(safe(message) && !brandsOutside(a).some(name => message.toLowerCase().includes(name)), 422);
    check(!await answered(a, item.comment_id), 409);
    // Resultado incerto exige reconciliação manual, nunca repetir o POST.
    await this.store.put(key, { ...record, status: "publishing" });
    const reply = await graph(a, item.comment_id + "/replies", { message });
    check(id(reply.id), 502);
    const read = await graph(a, reply.id + "?fields=id,text,from");
    check(read.id === reply.id && read.text === message && read.from?.id === a.account, 502);
    const streak = message === item.draft && body.tone_edited !== true ?
      (await this.store.get("streak") ?? 0) + 1 : 0;
    const result = { status: "published", reply_id: reply.id, calibration_streak: streak,
      calibration_ready: streak >= 15 };
    await this.store.put({ streak, [key]: { ...record, status: result.status } });
    // KV limita gravações na mesma chave a uma por segundo.
    const delay = (await this.store.get("lastWrite") ?? 0) + 1050 - Date.now();
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    await kv.put("brand:" + a.brand + ":calibration_streak", String(streak));
    await this.store.put("lastWrite", Date.now());
    return json(result);
  }
}

function dispatch(env, a, comment, approval) {
  check(id(comment.id));
  if (!approval) {
    check(id(comment.media?.id) && id(comment.from?.id) && typeof comment.text === "string");
  }
  const stub = env.BRAND_QUEUE.get(env.BRAND_QUEUE.idFromName(a.brand));
  return stub.fetch("https://queue.local/", {
    method: "POST", body: JSON.stringify({ account: a.account, comment, approval }),
  });
}
async function ingest(env, a, comment) {
  const res = await dispatch(env, a, comment);
  check(res.ok, res.status);
}

async function poll(env, accounts) {
  for (const a of accounts) {
    const media = await graph(a, a.account + "/media?fields=id,owner&limit=2");
    for (const post of media.data) {
      check(id(post.id) && post.owner?.id === a.account, 403);
      const comments = await graph(a, post.id + "/comments?fields=id,text,from,parent_id&limit=5");
      for (const c of comments.data) await ingest(env, a, { ...c, media: { id: post.id } });
    }
  }
  return json({ status: "polled" });
}

async function webhook(req, env, find) {
  const signature = req.headers.get("X-Hub-Signature-256");
  check(env.META_APP_SECRET && /^sha256=[0-9a-f]{64}$/.test(signature), 401);
  const bytes = await req.arrayBuffer();
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.META_APP_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const mac = Uint8Array.from(signature.slice(7).match(/../g), h => parseInt(h, 16));
  check(await crypto.subtle.verify("HMAC", key, mac, bytes), 401);
  const payload = JSON.parse(new TextDecoder().decode(bytes));
  check(payload.object === "instagram" && Array.isArray(payload.entry));
  const batch = payload.entry.map(entry => ({ a: find(entry.id), changes: entry.changes }));
  for (const { a, changes } of batch) {
    for (const { field, value } of changes) {
      if (field === "comments") {
        if (value.ig_account_id !== undefined) check(value.ig_account_id === a.account, 403);
        await ingest(env, a, value);
      }
    }
  }
  return json({ received: true });
}

export default {
  async scheduled(_, env) {
    if (env.IG_ENGINE_ENABLED === "on") await poll(env, config(env).accounts);
  },
  async fetch(req, env) {
    try {
      const { pathname, searchParams } = new URL(req.url);
      const meta = pathname === "/webhook/meta";
      if (meta && req.method === "GET") {
        check(env.META_VERIFY_TOKEN && searchParams.get("hub.mode") === "subscribe" &&
          searchParams.get("hub.verify_token") === env.META_VERIFY_TOKEN &&
          searchParams.has("hub.challenge"), 403);
        return new Response(searchParams.get("hub.challenge"));
      }
      check(req.method === "POST", 405);
      check(env.IG_ENGINE_ENABLED === "on", 503);
      const { accounts } = config(env);
      const find = account => {
        const a = accounts.find(x => x.account === account);
        check(a, 403);
        return a;
      };
      if (meta) return await webhook(req, env, find);
      const approve = pathname === "/internal/approve";
      check(approve || pathname === "/internal/poll", 404);
      const secret = approve ? env.IG_APPROVAL_SECRET : env.IG_INTERNAL_SECRET;
      check(secret && secret !== (approve ? env.IG_INTERNAL_SECRET : env.IG_APPROVAL_SECRET) && req.headers.get("Authorization") === "Bearer " + secret, 401);
      const body = JSON.parse((await req.text()) || "{}");
      if (approve) return await dispatch(env, find(body.ig_account_id), { id: body.comment_id }, body);
      return await poll(env, body.ig_account_id === undefined ? accounts : [find(body.ig_account_id)]);
    } catch (e) {
      return e instanceof SyntaxError ? new Response(null, { status: 400 }) : failure(e);
    }
  },
};
