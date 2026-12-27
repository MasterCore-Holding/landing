const MAX_BODY_BYTES = 64 * 1024;
const eventKey = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

// Receipt v1 is opt-in. Other forms and older pages keep their original contract.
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
  const marker = /^(?:qa-|ac10-\d{4}-)/i.test(String(p.ref ?? "")) ||
    /teste sint[eé]tico|interno sem prospec/i.test(String(p.empresa ?? ""));
  if (!qa) return !syntheticEmail && !marker;
  const recipients = (env.DIAGNOSTIC_QA_RECIPIENTS || "").split(",").map(s => s.trim().toLowerCase());
  return syntheticEmail && recipients.includes(email) && /^00\d{8,9}$/.test(String(p.whatsapp ?? ""));
}

// A transport acknowledgement cannot attest to an application-level write.
// Only return opaque client-generated keys, never the private record or receipt.
function receipt(p, result, status, origin, portal) {
  const ids = { journey_id: p.journey_id, event_id: p.event_id, status: p.status };
  const r = result?.receipt;
  const matches = result?.ok === true && r?.version === 1 && r.test_mode === p.test_mode &&
    typeof portal === "string" && /^[1-9]\d*$/.test(portal) && r.portal_id === portal &&
    r.journey_id === ids.journey_id && r.event_id === ids.event_id &&
    r.status === p.status && r.origem === p.origem && r.durable === true;
  const committed = matches && [200, 201].includes(status) &&
    r.state === "confirmed" && typeof r.crm_id === "string" && /^[1-9]\d*$/.test(r.crm_id);
  if (!committed) {
    // A durable pending event must be recoverable by the consumer under the same key.
    const queued = matches && [200, 201, 202].includes(status) && r.state === "pending" &&
      typeof r.receipt_id === "string" && r.receipt_id.trim().length > 0;
    return json(202, { ...ids, ok: false, state: queued ? "pending" : "unverified" }, origin);
  }
  // Only the canonical consumer can grant the first conversion, once per journey.
  const conversion = p.status === "completo" && p.test_mode === false &&
    r.test_mode === false && r.first_conversion === true && r.replayed === false;
  return json(200, { ...ids, ok: true, state: "confirmed", conversion }, origin);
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
  async fetch(request, env) {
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
    if (v1 && !validRequest(payload)) {
      return json(400, { ok: false, error: "Identificação de envio inválida" }, origin);
    }
    // Preview and live consumers must be separate. A request cannot opt into QA routing.
    const qa = env.DIAGNOSTIC_QA === "true";
    if ((qa && !v1) || (v1 && !allowedDiagnostic(payload, origin, env, qa))) {
      return json(403, { ok: false, error: "Ambiente incompatível" }, origin);
    }
    // Never fall back to a legacy fire-and-forget destination during rollout.
    if (v1 && (env.DIAGNOSTIC_RECEIPTS !== "v1" ||
        typeof env.DIAGNOSTIC_PORTAL_ID !== "string" || !/^[1-9]\d*$/.test(env.DIAGNOSTIC_PORTAL_ID))) {
      return json(503, { ok: false, error: "Confirmação de cadastro indisponível" }, origin);
    }
    if (!env.JARVIS_WEBHOOK_SECRET) {
      return json(503, { ok: false, error: "Webhook secret não configurado" }, origin);
    }
    if (!env.UPSTREAM_URL) {
      return json(502, { ok: false, error: "Falha ao contatar o destino" }, origin);
    }

    let upstream;
    try {
      upstream = await fetch(env.UPSTREAM_URL, {
        method: "POST",
        ...(v1 ? { redirect: "error" } : {}),
        headers: {
          "Content-Type": "application/json",
          ...(v1 ? { "Idempotency-Key": payload.event_id } : {}),
          Authorization: `Bearer ${env.JARVIS_WEBHOOK_SECRET}`,
        },
        body: raw,
      });
    } catch {
      return json(502, { ok: false, error: "Falha ao contatar o destino" }, origin);
    }
    if (upstream.ok) {
      // HTTP success alone does not override an explicit rejection from the destination.
      // Preserve the existing contract for empty/non-JSON successful responses.
      let result;
      if (upstream.headers.get("Content-Type")?.toLowerCase().includes("application/json")) {
        try {
          const body = await upstream.text();
          if (body.trim()) result = JSON.parse(body);
        } catch {
          return json(502, { ok: false, error: "Resposta inválida do destino" }, origin);
        }
        if (result && (result.ok === false || result.success === false || result.error)) {
          return json(502, { ok: false, error: "Envio recusado pelo destino" }, origin);
        }
      }
      return v1 ? receipt(payload, result, upstream.status, origin, env.DIAGNOSTIC_PORTAL_ID)
        : json(200, { ok: true }, origin);
    }
    const status = upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502;
    return json(status, { ok: false, error: `Destino respondeu ${upstream.status}` }, origin);
  },
};
