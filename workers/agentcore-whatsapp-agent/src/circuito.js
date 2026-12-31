const prefix = "brand:agentcore:circuito:";
const calendar = "contato@mastercore.app";
const title = "AgentCore — Conversa de Diagnóstico (15 min)";
const minute = 60000, day = 1440 * minute;
const unknown = "não informado";
const enabled = env => env.AGENTCORE_CIRCUITO_ENABLED === "on" && env.AGENTCORE_WA_ENABLED === "on" &&
  env.YCLOUD_FROM_NUMBER_MASTERCORE === "+5511955099200";
const iso = ms => new Date(ms).toISOString();
const response = status => new Response(null, { status });
const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});

function local(ms) {
  const { day, month, year, hour, minute } = Object.fromEntries(
    dateFormat.formatToParts(ms).map(p => [p.type, p.value]));
  return { data: day + "/" + month + "/" + year, hora: Number(hour) + "h" + minute,
    midnight: Date.parse(year + "-" + month + "-" + day + "T00:00:00-03:00") };
}

function phone(raw) {
  let digits = String(raw || "").replace(/[\s().+-]/g, "");
  if (!String(raw).startsWith("+") && /^\d{10,11}$/.test(digits)) digits = "55" + digits;
  return /^[1-9]\d{7,14}$/.test(digits) ? "+" + digits : null;
}

function booking(event) {
  const lines = (event.description || "").replace(/<br\s*\/?\s*>|<\/p>|<\/div>/gi, "\n")
    .replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").split("\n").map(s => s.trim()).filter(Boolean);
  function field(label) {
    const pattern = new RegExp("^" + label + "(?:\\s*:\\s*|$)", "i");
    const index = lines.findIndex(line => pattern.test(line));
    if (index < 0) return;
    return (lines[index].replace(pattern, "") || lines[index + 1])?.slice(0, 200);
  }
  const guests = (event.attendees || []).filter(a => !a.self && !a.organizer && a.email !== calendar);
  const email = field("E-?mail") || guests[0]?.email;
  const link = event.hangoutLink || event.conferenceData?.entryPoints?.find(p => p.entryPointType === "video")?.uri;
  return {
    email: /^[^\s@]+@[^\s@]+$/.test(email) ? email.toLowerCase() : null,
    ambiguous: guests.length > 1 || !!(guests[0]?.email && guests[0].email.toLowerCase() !== email?.toLowerCase()),
    to: phone(field("WhatsApp")), nome: field("Nome") || guests[0]?.displayName?.split(" ")[0],
    empresa: field("Empresa"), meet: /^https:\/\/meet\.google\.com\/[\w-]+(?:\?\S*)?$/.test(link) ? link : null
  };
}

async function events(env, now) {
  const { client_id, client_secret, refresh_token } = JSON.parse(env.GOOGLE_CALENDAR_CREDENTIALS_MASTERCORE);
  if (![client_id, client_secret, refresh_token].every(Boolean)) throw new Error("OAuth incompleto");
  const token = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(4000),
    body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: "refresh_token" })
  });
  if (!token.ok) throw new Error("OAuth");
  const { access_token, scope } = await token.json();
  if (!access_token || !/^https:\/\/www.googleapis.com\/auth\/calendar(?:\.events)?\.readonly$/.test(scope))
    throw new Error("Escopo inválido");
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(calendar) + "/events");
  url.search = new URLSearchParams({
    timeMin: iso(now - day), timeMax: iso(now + 90 * day), showDeleted: "true", singleEvents: "true",
    maxResults: "250", fields: "nextPageToken,items(id,status,summary,start,end,description,attendees,hangoutLink,conferenceData)"
  });
  const result = new Map();
  for (let page = 0; page < 5; page++) {
    const res = await fetch(url, { headers: { Authorization: "Bearer " + access_token },
      redirect: "manual", signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error("Agenda indisponível");
    const { items, nextPageToken } = await res.json();
    for (const item of items || []) {
      if (/^[\w-]{1,256}$/.test(item.id)) result.set(item.id, item);
    }
    if (!nextPageToken) return result;
    url.searchParams.set("pageToken", nextPageToken);
  }
  throw new Error("Agenda incompleta");
}

async function* list(kv, group) {
  let cursor;
  do {
    const page = await kv.list({ prefix: prefix + group, cursor });
    yield* page.keys;
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
}

function metric(kv, kind, id, at, cost = null) {
  return kv.put(prefix + "metric:" + kind + ":" + id, "1", { metadata: { kind, at, cost } });
}

function amount(message) {
  const value = message.totalPrice;
  return message.currency === "BRL" && value != null && /^\d+(\.\d+)?$/.test(value) &&
    Number.isFinite(Number(value)) ? Number(value) : null;
}

async function report(kv, start, end) {
  const counts = { diagnosticos: 0, respostas: 0, agendamentos: 0, comparecimentos: 0, resgates: 0, opt_outs: 0 };
  let total = 0, known = true, sent = 0;
  for await (const { metadata: m } of list(kv, "metric:")) {
    if (m.at < start || m.at >= end) continue;
    if (m.kind === "envio") {
      sent++;
      if (m.cost === null) known = false;
      else total += m.cost;
    } else if (Object.hasOwn(counts, m.kind)) counts[m.kind]++;
  }
  const custo_total = sent && known ? total : null;
  return { inicio: iso(start), fim: iso(end), ...counts, custo_total,
    custo_por_conversa_agendada: counts.agendamentos && custo_total !== null ? total / counts.agendamentos : null };
}

async function capture(env, journey, summary, kind, msg) {
  if (!enabled(env) || journey?.brand !== "agentcore") return;
  const kv = env.MASTERCORE_WA_KV;
  const key = prefix + "profile:" + journey.contact_id;
  const profile = await kv.get(key, "json") || {};
  const at = Date.now();
  if (profile.last === summary.event_id) return;
  profile.last = summary.event_id;
  profile.gargalo = journey.diagnostic?.gargalo || profile.gargalo;
  profile.origem = typeof summary.origem === "string" ? summary.origem.slice(0, 120) : profile.origem || summary.source;
  profile.ticket = summary.ticket_medio || profile.ticket;
  profile.objecoes = [...new Set([...(profile.objecoes || []), ...(summary.objecoes || [])])];
  profile.historico = [...(profile.historico || []), {
    at: iso(at), tipo: kind, duvida: summary.pergunta, resposta: summary.resposta, motivo: summary.reason
  }].slice(-20);
  const received = Date.parse(msg?.sendTime);
  if (received <= at && received > (profile.received || 0)) {
    profile.received = received;
    profile.from = msg.from;
  }
  await metric(kv, kind, summary.event_id, at);
  await kv.put(key, JSON.stringify(profile), { expirationTtl: 90 * 86400 });
}

async function delivery(env, message) {
  await metric(env.MASTERCORE_WA_KV, "envio", message.id || crypto.randomUUID(), Date.now(), amount(message));
}

async function cost(env, message) {
  if (enabled(env) && message?.from === env.YCLOUD_FROM_NUMBER_MASTERCORE && message.id && amount(message) !== null) {
    const kv = env.MASTERCORE_WA_KV;
    const { metadata } = await kv.getWithMetadata(prefix + "metric:envio:" + message.id);
    if (metadata && metadata.cost !== amount(message)) await metric(kv, "envio", message.id, metadata.at, amount(message));
  }
  return response(204);
}

function template(name, values) {
  return { type: "template", template: { name, language: { code: "pt_BR" },
    components: [{ type: "body", parameters: values.map(text => ({ type: "text", text })) }] } };
}

export function callProperties(status, current, blocked) {
  const properties = resultProperties(status, current);
  if (blocked) delete properties.ac_etapa_conversa;
  return properties;
}

function resultProperties(status, current) {
  const missed = current.ac_etapa_conversa === "no_show" || current.ac_resultado_call === "no_show";
  switch (status) {
    case "agendamento": return { ac_etapa_conversa: "call_agendada", ac_resultado_call: "pendente" };
    case "remarcacao":
      if (!missed) return { ac_etapa_conversa: "call_agendada", ac_resultado_call: "remarcada" };
      // A remarcação após falta e o resgate detectado pelo KV têm o mesmo resultado.
    case "resgate": return { ac_etapa_conversa: "resgatado", ac_resultado_call: "resgatada" };
    case "cancelamento": return { ac_resultado_call: "cancelada" };
    case "compareceu": return { ac_etapa_conversa: "compareceu", ac_resultado_call: "compareceu" };
    case "faltou": return { ac_etapa_conversa: "no_show", ac_resultado_call: "no_show" };
  }
}

export function createCircuito({ api, https, required, readContact, record, send }) {
  async function jarvis(env, id, tipo, data) {
    await api(https(env.JARVIS_WEBHOOK_URL), {
      Authorization: "Bearer " + required(env.JARVIS_WEBHOOK_SECRET), "Idempotency-Key": id
    }, { brand: "agentcore", tipo, ...data });
  }

  async function processEvent(env, now, state) {
    const kv = env.MASTERCORE_WA_KV;
    const { id, start, form, done } = state;
    const base = "agentcore:" + id + ":" + start + ":";
    const when = { evento: id, horario: iso(start) };
    async function alert(tipo, extra = {}) {
      if (done[tipo]) return;
      await jarvis(env, base + tipo, tipo, { ...when, ...extra });
      done[tipo] = true;
    }

    if (!state.contact_id) {
      if (form.ambiguous || !(form.to || form.email)) return alert("contato_indefinido");
      let found;
      try {
        found = await readContact(env, form.to, null, form.email);
      } catch (error) {
        if (error.message !== "Contato indefinido") throw error;
        return alert("contato_indefinido");
      }
      const { props, contact } = found;
      const numbers = [phone(props.mobilephone), phone(props.phone)].filter(Boolean);
      if ((form.to && numbers.length && !numbers.includes(form.to)) ||
          (form.email && props.email && props.email.toLowerCase() !== form.email)) return alert("contato_indefinido");
      state.contact_id = contact;
      state.to = form.to || numbers[0];
      state.nome = form.nome || props.firstname;
      state.empresa = form.empresa || props.company;
    }

    const { contact_id, to, nome, empresa } = state;
    const profile = await kv.get(prefix + "profile:" + contact_id, "json") || {};
    const context = {
      gargalo: profile.gargalo || unknown, ticket: profile.ticket || unknown,
      origem: profile.origem || unknown, historico: profile.historico?.length ? profile.historico : unknown,
      objecoes: profile.objecoes?.length ? profile.objecoes : unknown
    };
    if (state.checkRescue && !state.cancelled) {
      // A presença pode ter sido marcada entre a última leitura e a remarcação.
      const missed = state.pending.find(item => item.status === "faltou" && item.start < start) ||
        await kv.get(prefix + "missed:" + contact_id, "json");
      if (missed && missed.start < start && !missed.rescued) {
        state.pending.push({ status: "resgate", start, at: now });
        state.rescue = missed;
      }
      delete state.checkRescue;
    }
    while (state.pending.length) {
      const { status, start: slot, at } = state.pending[0];
      const event_id = ["circuito", id, slot, status].join(":");
      const key = prefix + "log:" + event_id;
      if (!await kv.get(key)) {
        await record(env, to, { brand: "agentcore", event_id, contact_id, at: iso(at), status,
          horario: iso(slot), ...context, resumo: profile.gargalo || unknown }, key);
        await kv.put(key, "1");
      }
      const kind = { agendamento: "agendamentos", compareceu: "comparecimentos", resgate: "resgates" }[status];
      if (kind) await metric(kv, kind, event_id, at);
      if ((status === "faltou" && state.rescue?.start !== slot) || status === "resgate") {
        await kv.put(prefix + "missed:" + contact_id, JSON.stringify(status === "faltou" ?
          { start: slot } : { ...state.rescue, rescued: true }));
      }
      state.pending.shift();
    }
    if (state.cancelled) return;
    const { data, hora } = local(start);
    async function deliver(stage, content) {
      if (done[stage]) return;
      const key = prefix + "send:" + base + stage;
      if (await kv.get(key)) return alert("conciliar_" + stage);
      if (!to || !nome) return alert("dados_incompletos");
      const journey = { brand: "agentcore", contact_id, to };
      if (await send(env, journey, content, { reserve: () => kv.put(key, "1") })) done[stage] = now;
    }
    if (now >= state.end) {
      if (!state.attendance) return alert("confirmar_presenca");
      if (state.attendance === "faltou" && local(now).data === data)
        await deliver("noshow", template("agentcore_call_noshow_v1", [nome, hora]));
      return;
    }
    if (now >= start) return;
    if (start - now <= 30 * minute) await alert("briefing", {
      nome: nome || unknown, empresa: empresa || unknown, ...context,
      objecao_provavel: { hipotese: true, descricao: profile.objecoes?.at(-1) || unknown }
    });
    if (!form.meet) return alert("sem_meet");
    const reminder = template("agentcore_call_lembrete_v1", [nome, data, hora, form.meet]);
    if (!done.confirmacao) {
      const open = profile.from === to && now >= profile.received && now - profile.received < day;
      await deliver("confirmacao", open ? { type: "text", text: {
        body: nome + ", sua conversa com a AgentCore está confirmada para " + data + " às " + hora + ". Meet: " + form.meet
      } } : reminder);
      if (done.confirmacao && start - now <= state.before + 5 * minute) done.lembrete = "agrupado";
    } else if (start - now <= state.before) await deliver("lembrete", reminder);
  }

  function due(state, now) {
    const { start, end, done, attendance } = state;
    if (state.pending.length) return now + 5 * minute;
    if (state.cancelled) return null;
    if (attendance) return attendance === "faltou" && !done.noshow && local(now).data === local(start).data ?
      now + 5 * minute : null;
    if (now >= end) return done.confirmar_presenca ? null : now + 5 * minute;
    if (now >= start) return end;
    return Math.min(end, !done.confirmacao ? now + 5 * minute : Infinity,
      !done.lembrete ? start - state.before : Infinity, !done.briefing ? start - 30 * minute : Infinity);
  }

  function save(kv, state, now, next = due(state, now)) {
    const { id, start, cancelled, form } = state;
    return kv.put(prefix + "event:" + id, JSON.stringify(state), {
      metadata: { start, cancelled, due: next, meet: form.meet },
      expirationTtl: Math.ceil(Math.max(0, start - now) / 1000) + 90 * 86400
    });
  }

  async function tick(env, now) {
    if (!enabled(env)) return;
    const kv = env.MASTERCORE_WA_KV;
    const agenda = await events(env, now);
    const known = new Map();
    for await (const { name, metadata } of list(kv, "event:")) known.set(name.slice((prefix + "event:").length), metadata);
    const jobs = [];
    for (const id of new Set([...agenda.keys(), ...known.keys()])) {
      const event = agenda.get(id), old = known.get(id);
      const cancelled = event?.status === "cancelled";
      const valid = event?.summary === title && event.status === "confirmed";
      const start = Date.parse(event?.start?.dateTime), end = Date.parse(event?.end?.dateTime);
      if (!old && (!valid || end <= now)) continue;
      if (old && !cancelled && !valid && !old.cancelled && (event || old.start > now - day)) continue;
      if (valid && (end - start !== 15 * minute || (old && start !== old.start && end <= now))) continue;
      const form = valid && booking(event);
      const changed = valid && (!old || start !== old.start || old.cancelled);
      const cancel = cancelled && old && !old.cancelled;
      if (!changed && !cancel && !(valid && old.meet !== form.meet) &&
          (old?.due == null || old.due > now)) continue;
      jobs.push({ id, changed, cancel, form, start, end, priority: cancel || changed ? 0 : old.due });
    }
    // Uma falha não deve impedir a execução dos outros eventos do lote.
    let failed = false;
    // Rotação evita que três contatos bloqueados monopolizem a fila.
    const fresh = jobs.filter(job => !job.priority);
    const pending = jobs.filter(job => job.priority).sort((a, b) => a.priority - b.priority);
    const offset = pending.length > 3 ? Math.floor(now / (5 * minute)) % pending.length : 0;
    for (const job of [...fresh, ...pending.slice(offset), ...pending.slice(0, offset)].slice(0, 3)) {
      const { id, changed, cancel, form, start, end } = job;
      let state = await kv.get(prefix + "event:" + id, "json");
      const before = JSON.stringify(state);
      if (form && state?.contact_id &&
          (state.form.email !== form.email || state.form.to !== form.to || form.ambiguous)) {
        if (!state.done.conflito) {
          await jarvis(env, "agentcore:" + id + ":" + start + ":conflito", "contato_indefinido",
            { evento: id, horario: iso(start) });
          state.done.conflito = true;
          await save(kv, state, now);
        }
        continue;
      }
      if (cancel) {
        state.cancelled = true;
        state.pending.push({ status: "cancelamento", start: state.start, at: now });
      } else if (changed) {
        const minutes = Number(env.AGENTCORE_REMINDER_MINUTES);
        const status = state ? "remarcacao" : "agendamento";
        state = { id, start, end, form, cancelled: false, done: {}, checkRescue: true,
          before: (Number.isInteger(minutes) && minutes > 0 && minutes <= 1440 ? minutes : 60) * minute,
          pending: [...(state?.pending || []), { status, start, at: now }] };
      } else if (form) {
        if (!state.contact_id) state.form = form;
        else state.form.meet = form.meet;
      }
      try {
        await processEvent(env, now, state);
      } catch {
        failed = true;
      }
      if (JSON.stringify(state) !== before) await save(kv, state, now);
    }
    const today = local(now).midnight;
    const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * day;
    const weekly = prefix + "weekly:" + monday;
    if (!await kv.get(weekly)) {
      await jarvis(env, "agentcore:weekly:" + monday, "relatorio_semanal", await report(kv, monday - 7 * day, monday));
      await kv.put(weekly, "1", { expirationTtl: 14 * 86400 });
    }
    if (failed) throw new Error("Pendências no circuito");
  }

  async function internal(request, env, path) {
    if (!enabled(env) || request.method !== "POST") return response(404);
    if (!env.WA_INTERNAL_TRIGGER_SECRET || request.headers.get("Authorization") !== "Bearer " + env.WA_INTERNAL_TRIGGER_SECRET)
      return response(401);
    const body = await request.json().catch(() => null);
    if (!body || (body.brand && body.brand !== "agentcore")) return response(400);
    const kv = env.MASTERCORE_WA_KV;
    if (path === "/internal/circuito/relatorio") {
      const start = Date.parse(body.inicio), end = Date.parse(body.fim);
      if (!(start < end)) return response(400);
      return Response.json(await report(kv, start, end));
    }
    if (path !== "/internal/circuito/presenca") return response(404);
    const { evento, horario, status } = body;
    if (typeof evento !== "string" || !/^[\w-]{1,256}$/.test(evento) || !["compareceu", "faltou"].includes(status)) return response(400);
    const state = await kv.get(prefix + "event:" + evento, "json");
    const now = Date.now();
    if (!state || state.cancelled || state.start !== Date.parse(horario) || now < state.end) return response(409);
    if (state.attendance) return response(state.attendance === status ? 204 : 409);
    state.attendance = status;
    state.pending.push({ status, start: state.start, at: now });
    await save(kv, state, now, now);
    return response(202);
  }

  return { tick, internal, enabled, capture, delivery, cost };
}
