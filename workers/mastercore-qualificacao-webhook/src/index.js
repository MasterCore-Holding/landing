const MAX_BODY_BYTES = 64 * 1024;
const eventKey = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function validConsentTime(value) {
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) return false;
  // Date.parse normalizes dates such as February 30. Check the local date separately.
  const date = value.slice(0, 10);
  return Number.isFinite(Date.parse(value)) && new Date(date).toISOString().startsWith(date);
}

// AgentCore v1 also correlates the submission and journey.
function validRequest(p) {
  return p.receipt_version === 1 && p.origem === "agentcore-diagnostico" &&
    ["parcial", "completo"].includes(p.status) && p.aceite === true && p.lgpd === true &&
    typeof p.test_mode === "boolean" &&
    [p.journey_id, p.event_id].every(k => typeof k === "string" && eventKey.test(k)) &&
    p.journey_id !== p.event_id;
}

// Test traffic must match the server's environment AND its exact internal recipients.
// A client-provided flag or URL parameter alone cannot select a delivery channel.
function allowedDiagnostic(p, origin, env, qa) {
  const expectedOrigin = env.DIAGNOSTIC_ORIGIN || (qa ? "" : "https://mastercore.app");
  if (origin !== expectedOrigin || p.test_mode !== qa) return false;
  const email = String(p.email ?? "").trim().toLowerCase();
  const syntheticEmail = /^qa-sintetico\+[a-z0-9._-]+@[^@\s]+$/.test(email);
  const marker = /^(?:qa-|ac10-)/i.test(String(p.ref ?? "").trim()) ||
    /teste sint[eé]tico|interno sem prospec/i.test(String(p.empresa ?? ""));
  if (!qa) return !syntheticEmail && !marker;
  const recipients = (env.DIAGNOSTIC_QA_RECIPIENTS || "").split(",").map(s => s.trim().toLowerCase());
  return syntheticEmail && recipients.includes(email) && /^00\d{8,9}$/.test(String(p.whatsapp ?? ""));
}

const PORTAL = "52439324";
const contacts = "/crm/v3/objects/contacts";
const sources = new Set([
  "qualificacao", "radar-qualificacao", "DAIS Landing", "DAIS Sentinela",
  "LP CyberSecurity (mastercore.app/cybersecurity)", "LP StyleCore (mastercore.app/stylecore)",
  "LP LongevCore (mastercore.app/longevcore)", "agentcore-diagnostico", "EngineCore",
]);

async function hubspot(token, path, method = "GET", body) {
  for (let attempt = 0; ; attempt++) {
    const result = await fetch("https://api.hubapi.com" + path, {
      method, redirect: "manual", signal: AbortSignal.timeout(3500),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    if (attempt || method === "PATCH" || path === notes || !transient(result.status)) return result;
    await result.body?.cancel();
    await backoff();
  }
}

function objectId(record, email) {
  const id = record?.id;
  if ((typeof id !== "string" && !Number.isSafeInteger(id)) || !/^[1-9]\d*$/.test(id)) return;
  if (record.error || record.ok === false || record.success === false || record.archived === true) return;
  if (record.properties?.email && record.properties.email.toLowerCase() !== email) return;
  return String(id);
}

const transient = status => status === 408 || status === 429 || status >= 500;
const backoff = () => new Promise(resolve => setTimeout(resolve, 200));
const notes = "/crm/v3/objects/notes";
const pending = { reconciliation_required: true };

async function fingerprint(p) {
  // Sort every object, preserving array order and nested answers in the revision.
  const canonical = JSON.stringify(p, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

// Only retry against the exact contact snapshot that preceded the Note.
function snapshot(record) {
  return fingerprint([record.id, record.updatedAt, record.properties]);
}

async function ensureNote(token, id, p, marker, revision, baseline) {
  const key = typeof p.event_id === "string" && eventKey.test(p.event_id)
    ? p.event_id : marker || revision;
  const tag = `[captacao:${key}]`;
  const journey = p.receipt_version === 1 ? `[jornada:${p.journey_id}]` : "";
  const body = [tag, p.origem, p.status, journey, `[revisao:${revision}]`, marker].filter(Boolean).join(" ");
  const expected = baseline ? body + " [base:" + baseline + "]" : body;
  let replayed = false;
  let sameSnapshot = true;
  // Read direct associations instead of relying on the CRM search index.
  let after = "";
  do {
    const page = await hubspot(token, contacts + "/" + id + "/associations/notes?limit=100" + after);
    if (page.status !== 200) return false;
    const { results, paging } = await page.json();
    if (!Array.isArray(results)) return false;
    if (results.length) {
      const batch = await hubspot(token, notes + "/batch/read", "POST", {
        properties: ["hs_note_body"], inputs: results.map(({ id }) => ({ id })),
      });
      if (batch.status !== 200) return false;
      const data = await batch.json();
      if (data.status !== "COMPLETE" || data.results?.length !== results.length) return false;
      for (const note of data.results) {
        const value = note.properties?.hs_note_body;
        if (typeof value !== "string") return false;
        if (!value.includes(tag)) continue;
        // An old or conflicting receipt on ANY page makes the event ambiguous.
        if (replayed) return false;
        if (value !== expected) {
          if (!baseline || !value.startsWith(body + " ") ||
              !/^\[base:(?:created|[a-f0-9]{64})\]$/.test(value.slice(body.length + 1))) return false;
          sameSnapshot = false;
        }
        replayed = true;
      }
    }
    after = paging?.next ? "&after=" + encodeURIComponent(paging.next.after) : "";
  } while (after);

  if (replayed) return { replayed: true, sameSnapshot };

  // Never replay a POST with an ambiguous outcome.
  const response = await hubspot(token, notes, "POST", {
    properties: { hs_timestamp: new Date().toISOString(), hs_note_body: expected },
    associations: [{ to: { id }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 202 }] }],
  });
  return response.status === 201 && objectId(await response.json(), "") && { replayed: false, sameSnapshot };
}

function optedOut(fields) {
  return String(fields.hs_email_optout) === "true" || String(fields.ac_optout_whatsapp) === "true" ||
    fields.ac_etapa_conversa === "opt_out" || /\[opt_out_wa_email:/i.test(fields.message);
}

// A plain read-back cannot see an intervening write already overwritten by our PATCH.
// Require a continuous history from the snapshot to the current message.
function intervening(before, after) {
  const history = after.propertiesWithHistory?.message;
  const previous = before.propertiesWithHistory?.message;
  if (!Array.isArray(history) || !Array.isArray(previous)) return;
  const sorted = rows => [...rows].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const versions = sorted(history);
  const anchor = sorted(previous)[0];
  if ((anchor?.value ?? "") !== (before.properties.message ?? "") ||
      versions[0]?.value !== after.properties.message ||
      versions.some(v => typeof v.value !== "string" || !Number.isFinite(Date.parse(v.timestamp)))) return;
  const end = anchor ? versions.findIndex(v => v.timestamp === anchor.timestamp && v.value === anchor.value)
    : versions.length;
  if (end < 0) return;
  return versions.slice(0, end).map(v => v.value);
}

function mergeMessage(current, evidence) {
  let message = current;
  for (const value of evidence) {
    if (!value || message.includes(value)) continue;
    if (value.includes(message)) message = value;
    else {
      const missing = value.split("\n").filter(line => !message.split("\n").includes(line));
      if (missing.length) message += "\n" + missing.join("\n");
    }
  }
  return message;
}

async function saveContact(token, email, p) {
  const marker = p.origem === "agentcore-diagnostico" && p.aceite_lgpd_em
    ? `[lgpd_aceite_agentcore_wa_email:${p.aceite_lgpd_em}]` : "";
  const revision = await fingerprint(p);
  const applied = p.receipt_version === 1 && p.status === "completo" ? `[completo:${revision}]` : "";
  const fields = "email,message,hs_email_optout,ac_optout_whatsapp,ac_etapa_conversa" +
    (applied ? ",firstname,lastname,phone,company" : "") + "&propertiesWithHistory=message";
  const lookup = () => hubspot(token, contacts + "/" + encodeURIComponent(email) + "?idProperty=email&properties=" + fields);
  let found = await lookup();
  const properties = { email };
  const clean = value => typeof value === "string" ? value.trim() : "";
  const [first, ...rest] = clean(p.nome).split(/\s+/);
  if (first) properties.firstname = first;
  if (rest.length) properties.lastname = rest.join(" ");
  if (clean(p.whatsapp)) properties.phone = clean(p.whatsapp);
  if (clean(p.empresa)) properties.company = clean(p.empresa);

  const matches = fields => Object.entries(properties).every(([key, value]) => fields?.[key] === value);
  if (found.status === 404) {
    const message = [marker, applied].filter(Boolean).join("\n");
    const creation = await hubspot(token, contacts, "POST", {
      properties: message ? { ...properties, message } : properties,
    });
    if (creation.status === 201) {
      const created = await creation.json();
      const id = objectId(created, email);
      if (!id) return;
      if (optedOut(created.properties ?? {}) ||
          (applied && (!matches(created.properties) || created.properties.message !== message))) return pending;
      const note = await ensureNote(token, id, p, marker, revision, applied ? "created" : "").catch(() => false);
      return note && !note.replayed ? { receipt_id: id, created: true } : pending;
    }
    // Another submission may have created this email between lookup and POST.
    if (creation.status !== 409) return;
    found = await lookup();
  }
  if (found.status !== 200) return;
  let record = await found.json();
  const id = objectId(record, email);
  if (!id) return;
  const baseline = applied ? await snapshot(record) : "";
  const note = await ensureNote(token, id, p, marker, revision, baseline).catch(() => false);
  if (!note) return pending;

  // Association pagination can take time. Re-check the profile before repairing a replay.
  if (applied && note.replayed) {
    if (!record.properties || optedOut(record.properties)) return pending;
    try {
      const fresh = await lookup();
      if (fresh.status !== 200) return pending;
      record = await fresh.json();
      if (objectId(record, email) !== id) return pending;
    } catch {
      return pending;
    }
  }
  const evidence = new Set();
  let stopped = false;
  let profile = p.status === "completo";
  for (let attempt = 0; attempt < 3; attempt++) {
    const fields = record.properties;
    if (!fields) return pending;
    const current = fields.message ?? "";
    if (typeof current !== "string") return pending;
    stopped ||= optedOut(fields);
    if (marker) {
      // Without a baseline a later read cannot distinguish a lost PARAR from a clean append.
      const history = record.propertiesWithHistory?.message;
      if (!Array.isArray(history) || (current && !history.some(v => v.value === current))) return pending;
      evidence.add(current);
    }
    if (attempt === 0 && note.replayed && (!applied || current.includes(applied))) {
      if (stopped || (marker && !current.includes(marker))) return pending;
      // A later applied revision supersedes this one. Never restore it or grant analytics again.
      const latest = applied && !current.slice(current.indexOf(applied) + applied.length).includes("[completo:");
      if (latest && !matches(fields)) return pending;
      // A partial must never follow a completed profile on recovery.
      const superseded = applied ? !latest : current.includes("[completo:");
      async function stillCurrent() {
        const fresh = await lookup();
        if (fresh.status !== 200) return false;
        const next = await fresh.json();
        return objectId(next, email) === id && !!next.properties && !optedOut(next.properties) &&
          await snapshot(next) === await snapshot(record);
      }
      return { receipt_id: id, created: false, replayed: true, recover: latest, superseded, stillCurrent };
    }
    if (applied && profile && !stopped && (!note.sameSnapshot || await snapshot(record) !== baseline))
      return pending;
    if (attempt === 0 && note.replayed && stopped) return pending;
    const message = mergeMessage(current, evidence);
    const changes = profile && !stopped ? { ...properties } : {};
    if (message !== current) changes.message = message;
    if (marker && !message.includes(marker)) changes.message = message ? message + "\n" + marker : marker;
    if (applied && profile && !stopped)
      changes.message = [changes.message ?? current, applied].filter(Boolean).join("\n");
    if (!Object.keys(changes).length) return stopped ? pending : { receipt_id: id, created: false };

    let response;
    try {
      response = await hubspot(token, contacts + "/" + id, "PATCH", { properties: changes });
    } catch {
      // Timeout may have committed. Re-read before any retry.
    }
    if (response?.status === 200) {
      if (objectId(await response.json().catch(() => null), email) !== id) return applied ? pending : undefined;
      profile = false;
    } else {
      if (response && !transient(response.status) && response.status !== 409) return applied ? pending : undefined;
      await response?.body?.cancel();
      await backoff();
    }
    let next;
    try {
      const read = await lookup();
      if (read.status !== 200) return pending;
      next = await read.json();
    } catch {
      return pending;
    }
    if (objectId(next, email) !== id || !next.properties) return pending;
    stopped ||= optedOut(next.properties);
    if (changes.message !== undefined) {
      const values = intervening(record, next);
      if (!values) return pending;
      for (const value of values) {
        evidence.add(value);
        stopped ||= optedOut({ message: value });
      }
    }
    record = next;
    const actual = next.properties.message ?? "";
    if (typeof actual !== "string") return pending;
    if (applied && !stopped) {
      if (actual.includes(applied) && matches(next.properties)) profile = false;
      else if (!profile) return pending;
    }
    if ((!marker || actual.includes(marker)) && mergeMessage(actual, evidence) === actual && !profile)
      return stopped ? pending : { receipt_id: id, created: false };
  }
  return pending;
}

async function post(url, headers, data) {
  const response = await fetch(url, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(data),
  });
  if (!response.ok) throw Error("POST failed");
  return response;
}

// Live v1: the authorized receiver must deduplicate by Idempotency-Key.
// Only an exact event receipt attests to durable effect (true) or definitive
// absence (false, never in flight). Only a replay GET can authorize a retry.
async function readEffect(response, eventId) {
  const result = await response.json();
  if (result?.event_id === eventId && typeof result.processed === "boolean" &&
      Object.keys(result).length === 2) return result.processed;
}

async function processEvent(url, headers, data, saved) {
  if (saved.superseded) return "superseded";
  if (saved.replayed) {
    const response = await fetch(url, {
      method: "GET", redirect: "manual", signal: AbortSignal.timeout(3000),
      headers: { ...headers, "Cache-Control": "no-store" },
    });
    if (response.status !== 200) return "pending";
    const processed = await readEffect(response, data.event_id);
    if (processed === undefined) return "pending";
    if (processed) return "confirmed";
    // The processor lookup may have raced with PARAR or a newer revision.
    if (!await saved.stillCurrent().catch(() => false)) return pending;
  }
  const response = await post(url, headers, data);
  if (![200, 201].includes(response.status)) return "pending";
  return await readEffect(response, data.event_id) === true ? "confirmed" : "pending";
}

async function notify(key, origem, { brand, status, receipt_id }) {
  const email = "contato@mastercore.app";
  const time = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  await post("https://api.brevo.com/v3/smtp/email", { "api-key": key }, {
    sender: { email }, to: [{ email }], subject: "[" + brand + "] Novo lead - " + origem,
    textContent: [brand, origem, status, "receipt_id: " + receipt_id, time + " BRT"].join("\n"),
  });
}

function unverified(origin, status = 502) {
  return json(status, { ok: false, state: "unverified" }, origin);
}

// Only the isolated QA processor can receive preview traffic. No CRM or email credentials here.
async function preview(p, origin, env) {
  const portal = env.DIAGNOSTIC_PORTAL_ID;
  if (env.DIAGNOSTIC_RECEIPTS !== "v1" || !/^[1-9]\d*$/.test(portal) ||
      [PORTAL, "52078201"].includes(String(portal)) || !env.UPSTREAM_URL || !env.JARVIS_WEBHOOK_SECRET)
    return unverified(origin, 503);
  const response = await fetch(env.UPSTREAM_URL, {
    method: "POST", redirect: "manual", headers: {
      "Content-Type": "application/json", "Idempotency-Key": p.event_id,
      Authorization: "Bearer " + env.JARVIS_WEBHOOK_SECRET,
    }, body: JSON.stringify(p),
  });
  if (![200, 201].includes(response.status)) return unverified(origin);
  const body = await response.json();
  const r = body?.receipt;
  if (body?.ok !== true || body.error || body.success === false || r?.version !== 1 ||
      r.portal_id !== portal || r.durable !== true || r.state !== "confirmed" ||
      typeof r.crm_id !== "string" || !/^[1-9]\d*$/.test(r.crm_id) ||
      !["journey_id", "event_id", "origem", "status", "test_mode"].every(k => r[k] === p[k]))
    return unverified(origin);
  return json(200, { ok: true, state: "confirmed", receipt_id: r.crm_id, brand: "AgentCore",
    status: p.status, journey_id: p.journey_id, event_id: p.event_id, conversion: false }, origin);
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function json(status, body, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...(origin ? corsHeaders(origin) : {}) },
  });
}

export default {
  async fetch(request, env, ctx) {
    const allowedOrigins = (env.ALLOWED_ORIGIN || "https://mastercore.app")
      .split(",").map(s => s.trim()).filter(Boolean);
    const origin = request.headers.get("Origin");

    if (request.method !== "POST" && request.method !== "OPTIONS") {
      return new Response(JSON.stringify({ ok: false, error: "Método não permitido" }), {
        status: 405,
        headers: { "Content-Type": "application/json; charset=utf-8", Allow: "POST, OPTIONS" },
      });
    }
    if (!origin || !allowedOrigins.includes(origin)) {
      return json(403, { ok: false, error: "Origem não permitida" });
    }
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json(413, { ok: false, error: "Corpo grande demais" }, origin);
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return json(400, { ok: false, error: "JSON inválido" }, origin);
    }
    const v1 = payload?.receipt_version !== undefined;
    if (payload?.origem === "agentcore-diagnostico" && payload.aceite_lgpd_em !== undefined &&
        (payload.aceite !== true || payload.lgpd !== true || !validConsentTime(payload.aceite_lgpd_em))) {
      return json(400, { ok: false, error: "Aceite inválido" }, origin);
    }
    if (v1 && !validRequest(payload)) {
      return json(400, { ok: false, error: "Identificação de envio inválida" }, origin);
    }
    // Preview and live consumers must be separate. A request cannot opt into QA routing.
    const qa = env.DIAGNOSTIC_QA === "true";
    if ((qa && !v1) || (v1 && !allowedDiagnostic(payload, origin, env, qa)) ||
        (!v1 && payload?.origem === "agentcore-diagnostico" &&
          !allowedDiagnostic({ ...payload, test_mode: payload.test_mode ?? false }, origin, env, false))) {
      return json(403, { ok: false, error: "Ambiente incompatível" }, origin);
    }
    if (qa) {
      try { return await preview(payload, origin, env); }
      catch { return unverified(origin); }
    }
    const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!/^[^@\s]+@[^@\s]+$/.test(email) || payload.lgpd === false || payload.aceite === false ||
        !["parcial", "completo"].includes(payload.status) || !sources.has(payload.origem))
      return json(400, { ok: false, error: "Dados inválidos" }, origin);

    const token = env.HUBSPOT_TOKEN_LEADS;
    if (!token?.trim()) return unverified(origin, 503);
    let saved;
    try {
      const account = await hubspot(token, "/account-info/v3/details");
      if (account.status !== 200 || ![PORTAL, Number(PORTAL)].includes((await account.json()).portalId))
        return unverified(origin, 503);
      saved = await saveContact(token, email, payload);
    } catch {
      return unverified(origin);
    }
    if (!saved) return unverified(origin);
    if (saved.reconciliation_required)
      return json(409, { ok: false, state: "pending", reconciliation_required: true }, origin);

    const { origem, status, journey_id, event_id } = payload;
    const brand = origem === "EngineCore" ? "EngineCore" :
      origem === "agentcore-diagnostico" ? "AgentCore" : "MasterCore";
    const proof = { receipt_id: saved.receipt_id, brand, status };
    let processing = env.UPSTREAM_URL ? "pending" : "disabled";
    if (env.UPSTREAM_URL && env.JARVIS_WEBHOOK_SECRET) {
      const headers = { Authorization: "Bearer " + env.JARVIS_WEBHOOK_SECRET };
      const data = { ...payload, ...proof };
      if (v1) {
        headers["Idempotency-Key"] = event_id;
        processing = await processEvent(env.UPSTREAM_URL, headers, data, saved).catch(() => "pending");
        if (processing === pending)
          return json(409, { ok: false, state: "pending", reconciliation_required: true }, origin);
      } else if (!saved.replayed) {
        ctx.waitUntil(post(env.UPSTREAM_URL, headers, data).catch(() => {}));
      }
    }
    if (saved.created && env.LEAD_NOTIFY_INTERNAL === "on" && env.BREVO_API_KEY &&
        !payload.test_mode && !/^qa-sintetico\+/.test(email) &&
        ![payload.ref, payload.ref_code].some(ref => /^(qa-|ac10-)/i.test(String(ref ?? "").trim())) &&
        !/teste sint[eé]tico|interno sem prospec/i.test(String(payload.empresa ?? ""))) {
      ctx.waitUntil(notify(env.BREVO_API_KEY, origem, proof).catch(() => {}));
    }
    return json(200, { ok: true, state: "confirmed", ...proof,
      ...(v1 ? { journey_id, event_id, processing, conversion: status === "completo" && !saved.replayed,
        ...(saved.recover ? { conversion_recovery: event_id } : {}) } : {}) }, origin);
  },
};
