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
    if (attempt || !(result.status === 408 || result.status === 429 || result.status >= 500)) return result;
    await result.body?.cancel();
    await new Promise(resolve => setTimeout(resolve, 200));
  }
}

function contactId(record, email) {
  const id = record?.id;
  if ((typeof id !== "string" && !Number.isSafeInteger(id)) || !/^[1-9]\d*$/.test(id)) return;
  if (record.error || record.ok === false || record.success === false || record.archived === true) return;
  if (record.properties?.email && record.properties.email.toLowerCase() !== email) return;
  return String(id);
}

async function saveContact(token, email, p) {
  const marker = p.origem === "agentcore-diagnostico" && p.aceite_lgpd_em
    ? `[lgpd_aceite_agentcore_wa_email:${p.aceite_lgpd_em}]` : "";
  const fields = marker ? "email,message" : "email";
  const lookup = () => hubspot(token, contacts + "/" + encodeURIComponent(email) + "?idProperty=email&properties=" + fields);
  let found = await lookup();
  const properties = { email };
  const clean = value => typeof value === "string" ? value.trim() : "";
  const [first, ...rest] = clean(p.nome).split(/\s+/);
  if (first) properties.firstname = first;
  if (rest.length) properties.lastname = rest.join(" ");
  if (clean(p.whatsapp)) properties.phone = clean(p.whatsapp);
  if (clean(p.empresa)) properties.company = clean(p.empresa);

  if (found.status === 404) {
    const creation = await hubspot(token, contacts, "POST", {
      properties: marker ? { ...properties, message: marker } : properties,
    });
    if (creation.status === 201) {
      const id = contactId(await creation.json(), email);
      return id && { receipt_id: id, created: true };
    }
    // Another submission may have created this email between lookup and POST.
    if (creation.status !== 409) return;
    found = await lookup();
  }
  if (found.status !== 200) return;
  const record = await found.json();
  const id = contactId(record, email);
  if (!id) return;
  // A late partial may only append missing consent evidence.
  const changes = p.status === "completo" ? properties : {};
  if (marker) {
    const previous = record.properties?.message ?? "";
    if (typeof previous !== "string") return;
    if (!previous.includes(marker)) changes.message = previous ? previous + "\n" + marker : marker;
  }
  if (Object.keys(changes).length) {
    const update = await hubspot(token, contacts + "/" + id, "PATCH", { properties: changes });
    if (update.status !== 200 || contactId(await update.json(), email) !== id) return;
  }
  return { receipt_id: id, created: false };
}

async function post(url, headers, data) {
  return fetch(url, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(data),
  });
}

function escapeHtml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function diagnosticEmail(email, p, booking) {
  const { nome, empresa, processo, pessoas, volume, gargalo, prazo } = p;
  const paragraphs = link => [
    `Olá, ${nome}, tudo bem?`,
    `Acabei de receber o diagnóstico que você preencheu para a ${empresa} sobre ${processo}.`,
    `Olhando os números que você colocou — ${pessoas} na equipe lidando com ${volume}, com o principal gargalo em ${gargalo} e horizonte de ${prazo} — já dá para ver dois pontos práticos onde normalmente fica dinheiro e tempo na mesa: conversas e oportunidades que esfriam por falta de retomada na hora certa, e horas semanais da equipe presas em acompanhamentos repetitivos.`,
    `Antes de te mostrar qualquer coisa: a conversa de 15 minutos não é apresentação de software. A ideia é só fazer uma conta simples com os números da ${empresa} e ver se faz sentido rodar um piloto de 30 dias acompanhado de perto, medindo o antes e o depois no seu próprio caixa.`,
    `Você pode escolher o melhor horário aqui: ${link}`,
    `Se quiser adiantar para eu já chegar com a conta pronta na conversa, pode responder este e-mail com o valor médio aproximado de um atendimento ou venda na ${empresa}.`,
    "Se preferir não receber novas mensagens sobre este diagnóstico, é só responder avisando.",
    "Abraço,\nLucio Neto – AgentCore / MasterCore",
  ];
  const url = escapeHtml(booking);
  const html = paragraphs("").map(escapeHtml);
  html[4] += `<a href="${url}">${url}</a>`;
  return {
    sender: { name: "AgentCore", email: "contato@mastercore.app" }, to: [{ email }],
    subject: `Seu diagnóstico da ${empresa} (${processo})`.replace(/[\r\n]+/g, " "),
    textContent: paragraphs(booking).join("\n\n"),
    htmlContent: html.map(line =>
      `<p style="max-width:640px;line-height:1.5;margin:0 0 16px 0">${line.replaceAll("\n", "<br>")}</p>`
    ).join("\n"),
  };
}

async function sendDiagnostic(env, id, email, p, booking) {
  const path = contacts + "/" + id;
  const marker = "[agentcore_n2_sent:" + p.journey_id;
  async function unsentMessage() {
    const response = await hubspot(env.HUBSPOT_TOKEN_LEADS, path + "?properties=message");
    if (response.status !== 200) return;
    const record = await response.json();
    if (String(record.id) !== id || record.archived || record.error) return;
    const value = record.properties?.message;
    if (value !== null && typeof value !== "string") return;
    const message = value ?? "";
    if (!message.includes(marker + "]") && !message.includes(marker + " messageId=")) return message;
  }

  if (await unsentMessage() === undefined) return;
  const result = await post("https://api.brevo.com/v3/smtp/email", { "api-key": env.BREVO_API_KEY },
    diagnosticEmail(email, p, booking));
  if (!result.ok) return;
  const messageId = (await result.json().catch(() => null))?.messageId || "unknown";
  // Include edits made while Brevo was processing the email.
  const previous = await unsentMessage();
  if (previous === undefined) return;
  const entry = `${marker} messageId=${messageId} at=${new Date().toISOString()}]`;
  const saved = await hubspot(env.HUBSPOT_TOKEN_LEADS, path, "PATCH", {
    properties: { message: previous ? previous + "\n" + entry : entry },
  });
  if (!saved.ok) console.error("AgentCore N2: falha ao gravar marcador", saved.status);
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

    const { origem, status, journey_id, event_id } = payload;
    const brand = origem === "EngineCore" ? "EngineCore" :
      origem === "agentcore-diagnostico" ? "AgentCore" : "MasterCore";
    const proof = { receipt_id: saved.receipt_id, brand, status };
    if (env.UPSTREAM_URL && env.JARVIS_WEBHOOK_SECRET) {
      ctx.waitUntil(post(env.UPSTREAM_URL, {
        Authorization: "Bearer " + env.JARVIS_WEBHOOK_SECRET,
        ...(v1 ? { "Idempotency-Key": event_id } : {}),
      }, { ...payload, ...proof }).catch(() => {}));
    }
    const booking = env.AGENTCORE_BOOKING_URL?.trim();
    if (origem === "agentcore-diagnostico" && status === "completo" && !payload.test_mode && !qa &&
        env.AGENTCORE_N2_ENABLED === "on" && booking && env.BREVO_API_KEY &&
        typeof journey_id === "string" && eventKey.test(journey_id)) {
      ctx.waitUntil(sendDiagnostic(env, saved.receipt_id, email, payload, booking)
        .catch(() => console.error("AgentCore N2: falha no processamento")));
    }
    if (saved.created && env.LEAD_NOTIFY_INTERNAL === "on" && env.BREVO_API_KEY &&
        !payload.test_mode && !/^qa-sintetico\+/.test(email) &&
        ![payload.ref, payload.ref_code].some(ref => /^(qa-|ac10-)/i.test(String(ref ?? "").trim())) &&
        !/teste sint[eé]tico|interno sem prospec/i.test(String(payload.empresa ?? ""))) {
      ctx.waitUntil(notify(env.BREVO_API_KEY, origem, proof).catch(() => {}));
    }
    return json(200, { ok: true, state: "confirmed", ...proof,
      ...(v1 ? { journey_id, event_id, conversion: status === "completo" } : {}) }, origin);
  },
};
