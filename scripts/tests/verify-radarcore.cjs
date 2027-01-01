const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const publicFiles=['agentcore/base.css'];
for(const dir of ['radarcore','radar-qualificacao']){
  for(const file of fs.readdirSync(path.join(root,dir),{recursive:true})){
    if(/\.(?:html?|css|[cm]?js|svg|json|txt)$/i.test(file)) publicFiles.push(path.join(dir,file));
  }
}
for(const page of ['radarcore/index.html','radarcore/real/index.html','radar-qualificacao/index.html']) assert.ok(publicFiles.includes(page),page);
for(const file of publicFiles){
  assert.doesNotMatch(fs.readFileSync(path.join(root,file),'utf8'),/dais|48h|veredito/i,file);
}
console.log('PASS: linguagem pública do RadarCore e da qualificação.');
const html=fs.readFileSync(process.env.RADARCORE_HTML||__dirname+'/../../radarcore/real/index.html','utf8');
const code=Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi), m=>m[1])
 .find(s=>!s.includes('dataLayer') && s.includes('function onCred('));
assert.ok(code,'Script inline do RadarCore ausente');
new vm.Script(code);
function harness(responses=[]){
 const els=new Map(),storage=new Map(),calls=[],timers=[];
 const el=id=>{if(!els.has(id))els.set(id,{style:{},textContent:'',innerHTML:'',classList:{toggle(){}},setAttribute(){}});return els.get(id)};
 const ctx={console,Date,Number,JSON,Math,Error,Object,Promise,String,atob,URL,
  localStorage:{removeItem:k=>storage.delete(k)},
  sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  document:{getElementById:el,querySelectorAll:()=>[]},
  window:{addEventListener(){}},setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimeout(){},
  fetch:async(url,opts)=>{calls.push({url,opts});const r=responses.shift();if(!r)throw Error('Unexpected fetch');return {ok:r.status!==403,status:r.status||200,json:async()=>r.body}}
 };
 ctx.google={accounts:{id:{initialize(){},renderButton(){},disableAutoSelect(){}}}};ctx.window.google=ctx.google;
 vm.createContext(ctx);vm.runInContext(code,ctx);return {ctx,el,calls,storage,timers};
}
const token=exp=>'head.'+Buffer.from(JSON.stringify({exp})).toString('base64url')+'.sig';
const valid=token(Math.floor(Date.now()/1000)+1800);
const data={meta:{atualizado:'2026-10-22T16:45:00Z'},mesa:{frentes:[]},feed:{},vektor:{registros:[],execucao:{evidencia:'Cobertura parcial de teste'}},kpis:[]};

async function verifyQualification() {
  const landing = fs.readFileSync(path.join(root, 'radarcore/index.html'), 'utf8');
  const legacy = fs.readFileSync(path.join(root, 'radar-qualificacao/index.html'), 'utf8');
  assert.match(legacy, /href="\/radarcore\/#qualificacao"/);
  assert.match(landing, /href="#qualificacao"/);
  const markup = landing.match(/<section id="qualificacao"[\s\S]*?<\/section>/)?.[0];
  assert.match(markup, /<form method="post"/);
  assert.match(markup, /type="checkbox" name="aceite_lgpd" required/);
  const values = {
    nome: 'Pessoa Exemplo', email: 'teste@example.invalid', empresa: 'Empresa Sintética',
    whatsapp: '(11) 90000-0000', objetivo: 'Monitorar editais de pesquisa.'
  };
  for (const key of Object.keys(values)) assert.ok(markup.includes('name="' + key + '"'));
  const client = fs.readFileSync(path.join(root, 'radarcore/qualificacao.js'), 'utf8');
  for (const [page,search] of [[landing,''],[legacy,'?utm_source=teste&utm_medium=site&utm_campaign=piloto']]) {
    const receipt = page.match(/async function confirmarRegistro\(response\)[\s\S]*?\n  }/)[0];
    const consent = { checked: false };
    const fields = { disabled: true };
    const button = { focus() {} }, feedback = { focus() {} };
    const calls = [], events = [];
    let submit, reset = false;
    const form = {
      querySelector: selector => ({fieldset:fields, button, '[role="status"]':feedback})[selector],
      elements: { namedItem: key => key === 'aceite_lgpd' ? consent : {value:values[key]} },
      addEventListener(type, handler) { assert.equal(type,'submit'); submit = handler; },
      reportValidity: () => true, reset() { reset = true; }
    };
    const good = {ok:true, state:'confirmed', receipt_id:'42'};
    const responses = [[503,good],[200,{...good,state:'pending'}],[200,{...good,receipt_id:' '}],[200,good]];
    vm.runInNewContext(client + '\n' + receipt + '\niniciarQualificacao(form, confirmarRegistro)', {
      form, URLSearchParams, location:{search}, AbortSignal, gtag:(...args)=>events.push(args),
      fetch:async (url,options) => {
        calls.push({url,options});
        const [status,body] = responses.shift();
        return {status,json:async()=>body};
      }
    });
    const send = () => submit({preventDefault(){}});
    await send();
    assert.equal(calls.length,0);
    consent.checked = true;
    for(let i=0;i<3;i++) {
      await send();
      assert.equal(fields.disabled,false);
      assert.equal(reset,false);
      assert.equal(button.textContent,'Tentar novamente');
      assert.equal(events.length,0);
    }
    const pending = send();
    assert.equal(fields.disabled,true);
    assert.match(feedback.textContent,/Enviando/);
    await Promise.all([pending,send()]);
    assert.equal(calls.length,4);
    assert.equal(events.length,1);
    assert.equal(events[0][1],'generate_lead');
    assert.ok(reset && fields.hidden);
    assert.match(feedback.textContent,/Contato registrado/);
    const {url,options} = calls[0];
    assert.equal(url,'https://mastercore-qualificacao-webhook.mastercore-group.workers.dev');
    assert.equal(options.method,'POST');
    const body = JSON.parse(options.body);
    assert.equal(body.origem,'radar-qualificacao');
    assert.equal(body.status,'completo');
    assert.equal(body.aceite_lgpd,true);
    assert.equal(new Date(body.aceite_lgpd_em).toISOString(),body.aceite_lgpd_em);
    assert.equal(body.observacao,'RADARCORE-B2B | ' + values.objetivo);
    for(const [key,value] of Object.entries(values)) assert.equal(body[key],key === 'whatsapp' ? '11900000000' : value);
    assert.deepEqual([body.utm_source,body.utm_medium,body.utm_campaign],
      search ? ['teste','site','piloto'] : ['radarcore','landing_radarcore','radar_b2b']);
  }
  console.log('PASS: formulário B2B, consentimento, UTMs, payload, nova tentativa e recibo com HTTP simulado.');
}

(async()=>{
 await verifyQualification();
 let h=harness();assert.equal(h.ctx.credentialExpiry('bad'),0);
 assert.match(h.ctx.rowRegistry({iniciativa:'<unsafe>',prazo:'Prazo a confirmar',estado:'DILIGÊNCIA'}),/&lt;unsafe&gt;/);
 h=harness([{status:403,body:{error:'acesso_nao_autorizado'}},{body:{ready:false}}]);await h.ctx.onCred({credential:valid});assert.equal(h.el('panel').style.display,'none');assert.equal(h.storage.size,0);
 h=harness([{body:{ok:true,email:'authorized@example.test'}},{body:{ok:true,data:JSON.stringify(data)}}]);await h.ctx.onCred({credential:valid});assert.equal(h.el('panel').style.display,'block');assert.equal(h.storage.get('mc_radar_cred'),valid);assert.equal(h.calls.length,2);assert.ok(h.calls.every(x=>x.url===h.ctx.HUB));assert.match(h.el('freshness').textContent,/24(?:h| horas)/);
 h.timers[0].fn();assert.equal(h.el('panel').style.display,'none');assert.equal(h.storage.size,0);
 h=harness([{body:{ok:true,email:'authorized@example.test'}},{status:403,body:{error:'sessao_expirada'}},{body:{ready:false}}]);await h.ctx.onCred({credential:valid});assert.equal(h.el('panel').style.display,'none');
 h=harness([{body:{ok:true,email:'authorized@example.test'}},{body:{ok:true,data:'broken'}},{body:{ready:false}}]);await h.ctx.onCred({credential:valid});assert.equal(h.el('panel').style.display,'none');assert.equal(h.storage.size,0);
 h=harness([{body:{ready:false}}]);await h.ctx.onCred({credential:token(1)});assert.equal(h.calls.length,1);assert.equal(h.el('panel').style.display,'none');
 h=harness([{body:{ok:true,email:'authorized@example.test'}},{body:{ok:true,data:JSON.stringify(data)}},{body:{ready:true,client_id:'test'}}]);await h.ctx.onCred({credential:valid});h.ctx.sair();assert.equal(h.el('panel').style.display,'none');assert.equal(h.storage.size,0);
 const live={
  tech:{registros:[
   {empresa:'MasterCore',estagio:'Em triagem'},
   {empresa:'PeptiCore',estagio:'Em prova sandbox 7d'},
   {empresa:'MasterCore',estagio:'Incorporado',nome:'Teste',recibo:{antes:'40 min',depois:'30 min'}},
   {empresa:'Interno',estagio:'Impacto real',nome:'<exemplo>'}
  ]},
  vektor:{oportunidades:[
   {empresa:'MasterCore',iniciativa:'No corte',vektorScore:70},
   {empresa:'MasterCore',iniciativa:'Abaixo',score:69},
   {empresa:'AgentCore',iniciativa:'Outra',VektorScore:91}
  ]}
 };
 h=harness([{body:{ok:true}},{body:{ok:true,data:live}},{body:{ready:false}}]);
 await h.ctx.onCred({credential:valid});
 assert.equal(JSON.parse(h.calls[1].opts.body).action,'data');
 assert.equal(h.el('kpis').innerHTML.match(/<b>1<\/b>/g).length,4);
 assert.match(h.el('rate').textContent,/50%/);
 assert.match(h.el('receipts').innerHTML,/40 min → 30 min/);
 assert.match(h.el('receipts').innerHTML,/&lt;exemplo&gt;/);
 assert.match(h.el('tb').innerHTML,/Outra/);
 h.el('company').value='MasterCore';h.ctx.render();
 assert.match(h.el('tb').innerHTML,/No corte/);
 assert.doesNotMatch(h.el('tb').innerHTML,/Abaixo|Outra/);
 assert.doesNotMatch(h.el('receipts').innerHTML,/exemplo/);
 h.el('company').value='Frota/Interno';h.ctx.render();
 assert.match(h.el('rate').textContent,/100%/);
 h.ctx.sair();
 assert.equal(h.ctx.DATA,null);
 const legacy={vektor:{registros:[{titular:'EngineCore',iniciativa:'Histórico'}]}};
 h=harness([{body:{ok:true}},{body:{ok:true,data:legacy}}]);
 await h.ctx.onCred({credential:valid});
 h.el('company').value='EngineCore';h.ctx.render();
 assert.match(h.el('tb').innerHTML,/Sem VektorScore confirmado.*Histórico/);
 console.log('PASS: Tech, recibos, filtros por empresa, corte VektorScore e registros legados.');
 assert.ok(!code.includes("fetch('/radar-data"));assert.ok(!code.includes('12*3600'));assert.ok(code.includes("await callGate(cred,'data')"));
 console.log('PASS: syntax; malformed/expired credential; denied account; server revalidation; protected data only; stale data warning; expiry clears panel; data denial; malformed payload; logout. Mocked runtime: real Google login still unverified.');
})().catch(e=>{console.error(e);process.exitCode=1});

