const actions = new Set(["resumo", "tarefas", "agentes"]);
const rsa = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
let certs;

function json(status, data, headers = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "Content-Type": "application/json", ...headers },
  });
}

function decode(segment) {
  const raw = atob(segment.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

function parse(segment) {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(decode(segment)));
}

async function accessKey(issuer, kid) {
  const now = Date.now();
  const matches = key => key.kid === kid && key.kty === "RSA";
  let jwk;
  const cached = certs?.issuer === issuer && now < certs.expires;
  if (cached) {
    jwk = certs.keys.find(matches);
    if (!jwk) {
      if (now - certs.lastForcedRefresh < 60000) throw new Error("Chave desconhecida");
      certs.lastForcedRefresh = now;
    }
  }
  if (!jwk) {
    const response = await fetch(issuer + "/cdn-cgi/access/certs", {
      redirect: "manual", signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Certificados indisponíveis");
    const { keys } = await response.json();
    if (!Array.isArray(keys)) throw new Error("Certificados inválidos");
    jwk = keys.find(matches);
    certs = { issuer, keys, expires: now + 3600000, lastForcedRefresh: cached || !jwk ? now : -Infinity };
    if (!jwk) throw new Error("Chave desconhecida");
  }
  return crypto.subtle.importKey("jwk", jwk, rsa, false, ["verify"]);
}

async function authorized(request, env) {
  try {
    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.ALLOWED_EMAIL) return false;
    if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false;
    const [header, payload, signature] = token.split(".");
    const { alg, kid } = parse(header);
    if (alg !== "RS256" || typeof kid !== "string" || !kid) return false;

    const issuer = "https://" + env.ACCESS_TEAM_DOMAIN;
    const key = await accessKey(issuer, kid);
    const input = new TextEncoder().encode(header + "." + payload);
    if (!await crypto.subtle.verify(rsa, key, decode(signature), input)) return false;

    const { iss, aud, exp, nbf, email } = parse(payload);
    const now = Date.now() / 1000;
    return iss === issuer && typeof email === "string" && email.trim() !== ""
      && email.trim().toLowerCase() === env.ALLOWED_EMAIL.trim().toLowerCase()
      && (aud === env.ACCESS_AUD || (Array.isArray(aud) && aud.length === 1 && aud[0] === env.ACCESS_AUD))
      && Number.isFinite(exp) && exp > now
      && (nbf === undefined || (Number.isFinite(nbf) && nbf <= now));
  } catch {
    return false;
  }
}

async function vitals(env) {
  try {
    const raw = await env.JARVIS_KV.get("vitals");
    if (raw === null) {
      return json(200, { empresas: [], tarefas: [], agentes: [], atualizado_em: new Date().toISOString() });
    }
    const { empresas, tarefas, agentes, atualizado_em } = JSON.parse(raw);
    if ([empresas, tarefas, agentes].every(Array.isArray)
        && empresas.every(item => typeof item === "string" || typeof item?.nome === "string")
        && typeof atualizado_em === "string" && Number.isFinite(Date.parse(atualizado_em))) {
      return json(200, { empresas, tarefas, agentes, atualizado_em });
    }
  } catch {
    // Falhas de leitura e JSON inválido têm a mesma resposta.
  }
  return json(502, { erro: "vitals_indisponiveis" });
}

async function action(request, env) {
  const type = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  const body = type === "application/json" ? await request.json().catch(() => null) : null;
  if (!actions.has(body?.acao) || Object.keys(body).length !== 1) {
    return json(400, { erro: "acao_invalida" });
  }
  if (!env.JARVIS_ACTION_WEBHOOK_URL || !env.JARVIS_ACTION_WEBHOOK_SECRET) {
    return json(503, { erro: "acao_indisponivel" });
  }
  try {
    const response = await fetch(env.JARVIS_ACTION_WEBHOOK_URL, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + env.JARVIS_ACTION_WEBHOOK_SECRET,
      },
      body: JSON.stringify({ acao: body.acao, origem: "painel-jarvis", em: new Date().toISOString() }),
    });
    if (response.ok) return json(202, { ok: true });
  } catch {
    // Não expor detalhes do webhook.
  }
  return json(502, { erro: "acao_nao_confirmada" });
}

export default {
  async fetch(request, env) {
    if (!await authorized(request, env)) return json(401, { erro: "acesso_restrito" });
    const { pathname } = new URL(request.url);
    if (pathname === "/jarvis/api/vitals") {
      return request.method === "GET" ? vitals(env) : json(405, { erro: "metodo_invalido" }, { Allow: "GET" });
    }
    if (pathname === "/jarvis/api/action") {
      return request.method === "POST" ? action(request, env) : json(405, { erro: "metodo_invalido" }, { Allow: "POST" });
    }
    return json(404, { erro: "nao_encontrado" });
  },
};
