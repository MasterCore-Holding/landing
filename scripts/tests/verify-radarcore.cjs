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
  const source = fs.readFileSync(path.join(root,file),'utf8').normalize('NFC');
  assert.doesNotMatch(source,/dais|48h|veredito/i,file);
  if (file.startsWith('radarcore' + path.sep)) {
    const blocked = /corte\s+de\s+ganho|↘|kill\s+gate|vektorscore|cnpj|ict|consórcio|exemplo\s+sintético/i;
    assert.doesNotMatch(source,blocked,file);
  }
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

const landing = fs.readFileSync(path.join(root, 'radarcore/index.html'), 'utf8');
function verifyImpactAndRadar() {
  const css = fs.readFileSync(path.join(root, 'radarcore/radar.css'), 'utf8');
  assert.match(css, /--sapphire:\s*#60A5FA\b/i);
  for (const page of [landing, html]) assert.match(page, /color="#60A5FA"/);
  assert.doesNotMatch([landing, html, css].join('\n'), /#(?:9af3a9|7ce890)|rgba?\(\s*154,\s*243,\s*169\b/i);
  const impact = landing.match(/<section id="impacto">([\s\S]*?)<\/section>/)?.[1];
  assert.ok(impact, 'Seção #impacto ausente');
  assert.ok(impact.includes('<p>Nenhuma tecnologia entra na operação por promessa. Comparamos o fluxo atual com agentes de IA orquestrados nas mesmas tarefas reais — a troca só vira padrão quando o ganho passa de 20% sem perder qualidade.</p>'));
  assert.ok(impact.includes('<h3>De 45 min para 9 min com agentes de IA</h3>'));
  assert.ok(impact.includes('<div class="measure">Processo manual sem agentes <b>45 min</b></div>'));
  assert.ok(impact.includes('<div class="measure">Fluxo orquestrado por agentes <b>9 min</b></div>'));
  assert.ok(impact.includes('<p>Exemplo ilustrativo de pesquisa, triagem e resposta executadas por agentes com supervisão humana. Critério do RadarCore: 7 dias de teste lado a lado e ganho mínimo de 20%.</p>'));
  assert.match(css, /\.measure\s*\+\s*\.measure\s*\{[^}]*var\(--sapphire\)[^}]*bottom\s*\/\s*20%\s/);
  const baseCss = css.replace(/@media[^{]*\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}/g, '');
  assert.doesNotMatch(css, /\.scan\b[^{}]*\{[^}]*(?:display:\s*none|visibility:\s*hidden|animation(?:-name)?:\s*none|animation-play-state:\s*paused)/i);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^@]*?\.sculpture\s+\.scan\s*\{[^}]*--period:\s*8s\b/);
  for (const page of [landing, html]) assert.ok(page.includes('href="/radarcore/radar.css?v=4"'));
  assert.ok(landing.includes('src="/radarcore/hero.js?v=2"'));
  assert.match(baseCss, /\.sculpture\s+\.scan\s*\{[^}]*display:\s*block/);
  assert.doesNotMatch(css, /:has\(\s*canvas\s*\)[^{}]*\.scan\b/);
  assert.match(landing, /class="scan">(?:\s*<i><\/i>){4}\s*<\/div>/);
  assert.match(baseCss, /\.scan::before\s*\{[^}]*animation:\s*sweep\b/);
  assert.match(baseCss, /\.scan i::after\s*\{[^}]*animation:\s*ping\b/);
  console.log('PASS: impacto, barras, cache e varredura independente do canvas.');
}

async function verifyQualification() {
  const legacy = fs.readFileSync(path.join(root, 'radar-qualificacao/index.html'), 'utf8');
  const canonical = 'https://mastercore.app/radarcore/';
  assert.ok(landing.includes('<link rel="canonical" href="' + canonical + '">'));
  assert.match(landing,/<meta name="robots" content="index, follow">/);
  for (const file of ['llms.txt','sitemap.xml']) {
    assert.equal(fs.readFileSync(path.join(root,file),'utf8').split(canonical).length,2,file);
  }
  const robots = fs.readFileSync(path.join(root,'robots.txt'),'utf8');
  assert.match(robots,/^Allow: \/radarcore\/$/m);
  assert.match(robots,/^Disallow: \/radarcore\/real/m);
  const graph = JSON.parse(landing.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
  for (const type of ['Organization','WebPage','SoftwareApplication','BreadcrumbList','FAQPage']) {
    assert.ok(graph.some(item => item['@type'] === type),type);
  }
  const faq = landing.match(/<section id="faq">([\s\S]*?)<\/section>/)[1];
  const visible = Array.from(faq.matchAll(/<summary>(.*?)<\/summary><p>(.*?)<\/p>/g), m => [m[1],m[2]]);
  assert.equal(visible.length,5);
  assert.deepEqual(graph.find(item => item['@type'] === 'FAQPage').mainEntity.map(q => [q.name,q.acceptedAnswer.text]),visible);
  console.log('PASS: canônica, indexação, sitemap, llms.txt e cinco respostas idênticas ao JSON-LD.');
  assert.match(legacy, /href="\/radarcore\/#qualificacao"/);
  assert.match(landing, /href="#qualificacao"/);
  const markup = landing.match(/<section id="qualificacao"[\s\S]*?<\/section>/)?.[0];
  assert.match(markup, /<form method="post"/);
  assert.match(markup, /type="checkbox" name="aceite_lgpd" required/);
  const fronts = Array.from(markup.matchAll(/name="frentes" value="([^"]+)"/g),m=>m[1]);
  assert.deepEqual(fronts,['Tecnologia e IA','Mercado e Concorrentes','Ciência e Regulatório','Editais e Inovação']);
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
      querySelectorAll(selector) {
        assert.equal(selector,'[name="frentes"]:checked');
        return search ? [] : [fronts[0],fronts[2]].map(value=>({value}));
      },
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
    assert.equal(body.observacao,'RADARCORE-B2B | ' + values.objetivo + (search ? '' : ' | Frentes: Tecnologia e IA, Ciência e Regulatório'));
    for(const [key,value] of Object.entries(values)) assert.equal(body[key],key === 'whatsapp' ? '11900000000' : value);
    assert.deepEqual([body.utm_source,body.utm_medium,body.utm_campaign],
      search ? ['teste','site','piloto'] : ['radarcore','landing_radarcore','radar_b2b']);
  }
  console.log('PASS: formulário B2B, consentimento, UTMs, payload, nova tentativa e recibo com HTTP simulado.');
}

(async()=>{
 verifyImpactAndRadar();
 await verifyQualification();
 let h=harness();assert.equal(h.ctx.credentialExpiry('bad'),0);
 assert.equal(h.ctx.score({score:41,vektor_score:62,VektorScore:73,vektorScore:84}),84);
 assert.equal(h.ctx.score({score:41,vektor_score:62,VektorScore:73}),73);
 assert.equal(h.ctx.score({score:41,vektor_score:62}),62);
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
 assert.match(h.el('tb').innerHTML,/Sem pontuação confirmada.*Histórico/);
 console.log('PASS: Tech, recibos, filtros por empresa, corte VektorScore e registros legados.');
 assert.ok(!code.includes("fetch('/radar-data"));assert.ok(!code.includes('12*3600'));assert.ok(code.includes("await callGate(cred,'data')"));
 console.log('PASS: syntax; malformed/expired credential; denied account; server revalidation; protected data only; stale data warning; expiry clears panel; data denial; malformed payload; logout. Mocked runtime: real Google login still unverified.');
})().catch(e=>{console.error(e);process.exitCode=1});

