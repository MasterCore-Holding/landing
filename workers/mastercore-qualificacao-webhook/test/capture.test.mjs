import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import worker from "../src/index.js";

const api = "https://api.hubapi.com";
const details = api + "/account-info/v3/details";
const contacts = api + "/crm/v3/objects/contacts";
const query = "?idProperty=email&properties=email,message,hs_email_optout,ac_optout_whatsapp,ac_etapa_conversa&propertiesWithHistory=message";
const lookup = contacts + "/fixture%40example.invalid" + query;
const notes = api + "/crm/v3/objects/notes";
const associations = contacts + "/987/associations/notes?limit=100";
const update = contacts + "/987";
const brevo = "https://api.brevo.com/v3/smtp/email";
const ai = "https://processor.invalid/";
const lead = { email:"fixture@example.invalid", origem:"qualificacao", status:"completo",
  nome:"Contato Exemplo", empresa:"Fixture", whatsapp:"00000000000", lgpd:true };
const env = { HUBSPOT_TOKEN_LEADS:"fixture-crm", UPSTREAM_URL:ai,
  JARVIS_WEBHOOK_SECRET:"fixture-ai", BREVO_API_KEY:"fixture-mail" };

function setup(t, override = {}) {
  const calls = [], records = new Map(), jobs = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const body = init.body && JSON.parse(init.body);
    calls.push({url, ...init, body});
    if (override[url]) return override[url]();
    if (url === details) return Response.json({portalId:52439324});
    if (url === ai || url === brevo) return new Response("quota", {status:500});
    if (url.endsWith("/associations/notes?limit=100")) return Response.json({results:[]});
    if (url === notes) return Response.json({id:"555"},{status:201});
    if (init.method === "GET" && url.startsWith(contacts + "/")) {
      const email = decodeURIComponent(new URL(url).pathname.split("/").at(-1));
      return records.has(email) ? Response.json({id:"987",properties:records.get(email)}) :
        new Response(null,{status:404});
    }
    const {properties} = body;
    const email = properties.email;
    if (url === contacts && init.method === "POST") {
      if (records.has(email)) return new Response(null,{status:409});
      records.set(email,properties);
      return Response.json({id:"987",properties},{status:201});
    }
    if (url !== update || init.method !== "PATCH" || !records.has(email)) throw Error("unexpected request");
    records.set(email,{...records.get(email),...properties});
    return Response.json({id:"987",properties:records.get(email)});
  });
  async function send(change = {}, config = {}) {
    const req = new Request("https://worker.invalid", {method:"POST",
      headers:{Origin:"https://mastercore.app"}, body:JSON.stringify({...lead,...change})});
    const res = await worker.fetch(req, {...env,...config}, {waitUntil:job=>jobs.push(job)});
    await Promise.all(jobs);
    return [res.status,await res.json()];
  }
  return {calls,records,jobs,send};
}

test("HubSpot precede IA, cota 500 não impede confirmação", async t => {
  const {send,calls,jobs} = setup(t);
  const proof = {receipt_id:"987",brand:"MasterCore",status:"completo"};
  assert.deepEqual(await send(),[200,{ok:true,state:"confirmed",...proof}]);
  assert.deepEqual(calls.map(c=>c.url),[details,lookup,contacts,associations,notes,ai]);
  assert.equal(calls[0].method,"GET");
  assert.equal(calls[1].method,"GET");
  assert.equal(calls[0].headers.Authorization,"Bearer fixture-crm");
  assert.equal(calls[1].headers.Authorization,"Bearer fixture-crm");
  assert.equal(calls[2].headers.Authorization,"Bearer fixture-crm");
  assert.equal(calls[5].headers.Authorization,"Bearer fixture-ai");
  assert.deepEqual(calls[5].body,{...lead,...proof});
  assert.equal(jobs.length,1);
});

test("token, portal e consentimento falham antes da escrita", async t => {
  const {send,calls} = setup(t,{[details]:()=>Response.json({portalId:52078201})});
  const fail = [503,{ok:false,state:"unverified"}];
  assert.deepEqual(await send({}, {HUBSPOT_TOKEN_LEADS:""}),fail);
  for (const p of [{lgpd:false},{aceite:false},{email:""}]) assert.equal((await send(p))[0],400);
  assert.deepEqual(await send(),fail);
  assert.deepEqual(calls.map(c=>c.url),[details]);
});

for (const status of [408,429,500,503,400,302,202,200,201]) {
  test("criação sem prova " + status, async t => {
    const {send,calls} = setup(t,{[contacts]:()=>Response.json({id:status===201?"x":"42"},{status})});
    assert.deepEqual(await send({}, {LEAD_NOTIFY_INTERNAL:"on"}),[502,{ok:false,state:"unverified"}]);
    assert.deepEqual(calls.map(c=>c.url),[details,lookup,contacts,...([408,429,500,503].includes(status)?[contacts]:[])]);
  });
}

test("retry transitório com sucesso, mesmo sem rotina configurada", async t => {
  let n=0;
  const {send,calls}=setup(t,{[contacts]:()=>++n===1 ? new Response(null,{status:429}) :
    Response.json({id:123},{status:201})});
  assert.equal((await send({}, {UPSTREAM_URL:"",JARVIS_WEBHOOK_SECRET:""}))[1].receipt_id,"123");
  assert.equal(calls.length,6);
});

test("parcial, completo, repetição e parcial tardio mantêm um contato e um aviso", async t => {
  const {send,calls,records,jobs}=setup(t);
  const config={LEAD_NOTIFY_INTERNAL:"on"};
  const p={origem:"EngineCore",status:"parcial",nome:"Inicial",empresa:""};
  for (const data of [p,{origem:"EngineCore"},{origem:"EngineCore"},{...p,email:" FIXTURE@example.invalid "}])
    assert.equal((await send(data,config))[0],200);
  assert.equal(records.size,1);
  assert.deepEqual(records.get(lead.email),{email:lead.email,firstname:"Contato",lastname:"Exemplo",
    company:"Fixture",phone:"00000000000"});
  assert.equal(calls.filter(c=>c.url===lookup).length,6);
  assert.equal(calls.filter(c=>c.url===contacts && c.method==="POST").length,1);
  assert.equal(calls.filter(c=>c.url===update && c.method==="PATCH").length,2);
  assert.equal(jobs.length,5);
  const mail=calls.filter(c=>c.url===brevo);
  assert.equal(mail.length,1);
  assert.equal(mail[0].headers["api-key"],"fixture-mail");
  assert.deepEqual(mail[0].body.to,[{email:"contato@mastercore.app"}]);
  assert.equal(mail[0].body.subject,"[EngineCore] Novo lead - EngineCore");
  assert.match(mail[0].body.textContent,/^EngineCore\nEngineCore\nparcial\nreceipt_id: 987\n[\d/:, ]+ BRT$/);
});

for (const change of [{email:"qa-sintetico+test@example.invalid"},{ref:"qa-demo"},{ref:"ac10-x"},{ref_code:"qa-x"}]) {
  test("sem aviso para "+JSON.stringify(change),async t=>{
    const {send,calls}=setup(t);
    assert.equal((await send(change,{LEAD_NOTIFY_INTERNAL:"on"}))[0],200);
    assert.deepEqual(calls.map(c=>c.url),[details,contacts + "/" + encodeURIComponent(change.email ?? lead.email) + query,contacts,associations,notes,ai]);
  });
}

test("AgentCore v1 recebe prova correlacionada mesmo com falhas no processador e aviso",async t=>{
  const fail=()=>{throw Error("offline");};
  const {send,calls,jobs}=setup(t,{[ai]:fail,[brevo]:fail});
  const ids={journey_id:crypto.randomUUID(),event_id:crypto.randomUUID()};
  const result=await send({...ids,origem:"agentcore-diagnostico",aceite:true,test_mode:false,receipt_version:1},
    {LEAD_NOTIFY_INTERNAL:"on"});
  assert.deepEqual(result,[200,{...ids,ok:true,state:"confirmed",receipt_id:"987",
    status:"completo",brand:"AgentCore",processing:"pending",conversion:true}]);
  assert.equal(calls[5].headers["Idempotency-Key"],ids.event_id);
  assert.equal(jobs.length,1);
});

for (const page of ["qualificacao","radar-qualificacao","dais","dais/sentinela","cybersecurity","stylecore","longevcore"]) {
  test(page+" só conta com recibo confirmado",async ()=>{
    const html=readFileSync(new URL("../../../"+page+"/index.html",import.meta.url),"utf8");
    const fragment=html.match(/if \((response|r)\.status !== 200\)[\s\S]*?gtag\('event', 'generate_lead'.*?;[^\n]*\n(?: +\})?/);
    assert.ok(fragment);
    const run=runInNewContext("(async ("+fragment[1]+",payload,gtag)=>{"+fragment[0]+"})");
    let events=0;
    const good={ok:true,state:"confirmed",receipt_id:"42"};
    for (const [status,body] of [[200,{ok:true}],[200,{...good,receipt_id:" "}],[200,{...good,state:"pending"}],[202,good]])
      await assert.rejects(run(Response.json(body,{status}),lead,()=>events++));
    assert.equal(events,0);
    await run(Response.json(good),lead,()=>events++);
    assert.equal(events,1);
  });
}

test("sem versão, marcadores de QA também não entram no diagnóstico de produção",async t=>{
  const {send,calls}=setup(t);
  for (const marker of [{ref:"ac10-x"},{test_mode:true},{email:"qa-sintetico+unit@example.invalid"}])
    assert.equal((await send({origem:"agentcore-diagnostico",...marker}))[0],403);
  assert.equal(calls.length,0);
});

test("contrato workerd: todas as chamadas do Worker usam redirect manual",async t=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.doesNotMatch(source,/redirect\s*:\s*["']error["']/);
  const redirect=()=>Response.redirect("https://other.invalid/",307);
  const {send,calls}=setup(t,{[ai]:redirect,[brevo]:redirect});
  for (let i=0;i<2;i++) assert.equal((await send({}, {LEAD_NOTIFY_INTERNAL:"on"}))[0],200);
  assert.deepEqual(calls.map(c=>c.url),[details,lookup,contacts,associations,notes,ai,brevo,details,lookup,associations,notes,update,lookup,ai]);
  for (const call of calls) assert.equal(call.redirect,"manual");
});

test("409 na criação exige nova consulta, atualiza sem aviso",async t=>{
  let reads=0;
  const {send,calls}=setup(t,{
    [lookup]:()=>++reads===1 ? new Response(null,{status:404}) : Response.json({id:"987",properties:{email:lead.email}}),
    [contacts]:()=>new Response(null,{status:409}),
    [update]:()=>Response.json({id:"987",properties:{email:lead.email}})
  });
  assert.equal((await send({},{LEAD_NOTIFY_INTERNAL:"on"}))[1].receipt_id,"987");
  assert.deepEqual(calls.map(c=>c.url),[details,lookup,contacts,lookup,associations,notes,update,lookup,ai]);
  assert.equal(calls[6].method,"PATCH");
});

test("falha na consulta não autoriza criar",async t=>{
  const {send,calls}=setup(t,{[lookup]:()=>Response.redirect("https://other.invalid/",301)});
  assert.equal((await send({},{LEAD_NOTIFY_INTERNAL:"on"}))[0],502);
  assert.deepEqual(calls.map(c=>c.url),[details,lookup]);
});

test("PATCH com ID divergente não confirma nem avisa",async t=>{
  const {send,calls}=setup(t,{[lookup]:()=>Response.json({id:"987",properties:{email:lead.email}}),[update]:()=>Response.json({id:"123"})});
  assert.equal((await send({},{LEAD_NOTIFY_INTERNAL:"on"}))[0],502);
  assert.deepEqual(calls.map(c=>c.url),[details,lookup,associations,notes,update]);
});
