const MAX_BODY_BYTES = 64 * 1024;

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
    try {
      JSON.parse(raw);
    } catch {
      return json(400, { ok: false, error: "JSON inválido" }, origin);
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
        headers: {
          "Content-Type": "application/json",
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
      if (upstream.headers.get("Content-Type")?.toLowerCase().includes("application/json")) {
        let result;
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
      return json(200, { ok: true }, origin);
    }
    const status = upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502;
    return json(status, { ok: false, error: `Destino respondeu ${upstream.status}` }, origin);
  },
};
