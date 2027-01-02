import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { Script, runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const base = 'https://mastercore.app/agentcore/';
const page = read('agentcore/index.html');
const form = read('agentcore/diagnostico/index.html');
const voicePage = read('agentcore/voz/index.html');
const player = read('agentcore/voz/player.js');
const policy = read('agentcore/privacidade/index.html');
const code = html => html.split('</head>').at(-1).match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const matches = (s, re) => Array.from(s.matchAll(re), a => a[1]);
const text = s => s.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();

test('Uma oferta no HTML inicial, sem depender do script', () => {
  const titles = matches(page, /<h1\b[^>]*>(.*?)<\/h1>/g).map(text);
  assert.deepEqual(titles, ['Que parte da sua empresa você delegaria à IA?']);
  assert.match(page, /Agência de agentes de IA para empresas/);
  assert.match(page, /implantação de agentes de IA/i);
  assert.doesNotMatch(page, /só paga|15 minutos|30 dias|1ª onda|2ª onda|R\$/i);
  for (const term of ['Cenário sintético','Reserva duplicada bloqueada no teste','O desconto exige aprovação',
    'Reuniões realizadas','Dinheiro recebido e conciliado, separado das mensagens enviadas','comparação válida']) {
    assert.ok(page.slice(page.indexOf('<main'),page.indexOf('</main>')).includes(term),term);
  }
  assert.match(page, /prefers-reduced-motion:reduce/);
  assert.match(page, /:focus-visible/);
  assert.doesNotMatch(page, /<script[^>]+\bsrc=|<video|<canvas|<form\s+action/);
  new Script(code(page));
  new Script(code(form));
});

test('Canônica, compartilhamento e sitemap seguem a rota final', () => {
  const map = matches(read('sitemap.xml'), /<loc>(.*?)<\/loc>/g);
  for (const [html, url] of [[page,base],[form,base+'diagnostico/'],[voicePage,base+'voz/']]) {
    assert.deepEqual(matches(html, /<link rel="canonical" href="([^"]+)"/g),[url]);
    assert.equal(map.filter(x=>x===url).length,1);
    assert.doesNotMatch(html, /<meta name="robots"[^>]*noindex/);
  }
  assert.match(page, /<meta property="og:url" content="https:\/\/mastercore\.app\/agentcore\/">/);
  assert.ok(existsSync(new URL('agentcore/cenas/compartilhar.jpg',root)));
  assert.ok(!map.includes(base+'privacidade/'));
  assert.match(policy, /noindex, nofollow/);
  assert.doesNotMatch(read('robots.txt'), /Disallow:\s*\/agentcore/);
});

test('Links internos e fragmentos existentes na versão local', () => {
  const ids = matches(page, /\sid="([^"]+)"/g);
  assert.equal(new Set(ids).size,ids.length);
  const links = matches(page, /<a [^>]*href="([^"]+)"/g);
  const profiles = [
    'https://www.instagram.com/agentcore.app/',
    'https://www.threads.com/@agentcore.app',
    'https://www.facebook.com/1552542907937881',
    'https://www.tiktok.com/@agentcore.app',
    'https://www.youtube.com/channel/UC9qkO0D5jjg-rsXte0RVr5g',
    'https://x.com/agentcore_app',
  ];
  const footer = page.match(/<footer>[\s\S]*?<\/footer>/)[0];
  assert.deepEqual(links.filter(link => profiles.includes(link)), profiles);
  for(const link of links){
    if (profiles.includes(link)) {
      assert.ok(footer.includes(`href="${link}"`), link);
      continue;
    }
    if(link.startsWith('#')){ assert.ok(ids.includes(link.slice(1)),link); continue; }
    if(link.startsWith('mailto:')) continue;
    const url = new URL(link, base);
    if (['https://pepticore.app/','https://enginecore.app/'].includes(link)) continue;
    if ([
      'https://www.instagram.com/reel/Dg3VM0my7tn/',
      'https://www.facebook.com/reel/1881648816181855/',
      'https://www.tiktok.com/@pepticore.app/video/7718541331374656769'
    ].includes(link)) continue;
    assert.equal(url.origin, 'https://mastercore.app');
    assert.ok(existsSync(fileURLToPath(new URL('.'+url.pathname+'index.html',root))),link);
  }
  assert.ok(links.includes('mailto:agentcore@mastercore.app'));
  assert.ok(links.includes('mailto:contato@mastercore.app'));
  assert.equal(links.filter(x=>x.includes('/conteudo/')).length,10);
  for(const id of ['demo','ofertas','whatsapp','atendimento','reativacao-clientes','comparativo','faq','contato'])assert.ok(ids.includes(id),id);
  for(const [slug,process] of [['cobranca-de-vencidos-com-ia','cobranca'],['automacao-escritorio-contabil-ia','contabil']]){
    assert.ok(read('agentcore/conteudo/'+slug+'/index.html').includes('/agentcore/diagnostico/?processo='+process));
  }
});

test('Sete perguntas e respostas estruturadas conferem com as visíveis', () => {
  const nodes = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
  const contents = matches(page, /<details>([\s\S]*?)<\/details>/g);
  const faqs = nodes.find(n=>n['@type']==='FAQPage').mainEntity;
  assert.equal(contents.length,7);
  assert.equal(contents.length,faqs.length);
  contents.forEach((entry,i)=>{
    assert.equal(text(entry.match(/<summary>(.*?)<\/summary>/)[1]),faqs[i].name);
    assert.equal(text(entry.match(/<p>(.*?)<\/p>/)[1]),faqs[i].acceptedAnswer.text);
  });
  assert.equal(nodes.find(n=>n['@type']==='Service').provider['@id'],nodes.find(n=>n['@type']==='Organization')['@id']);
  assert.equal(nodes.find(n=>n['@type']==='WebPage').url,base);
});

test('Privacidade e eventos separam contato parcial, envio e qualificação', () => {
  assert.match(policy, /mesmo que você não conclua/);
  assert.match(form, /Ao avançar, você já envia/);
  assert.match(form, /<form hidden>/);
  const consent = form.match(/<label><input type="checkbox" name="aceite" required>.*?<\/label>/)?.[0];
  assert.ok(consent);
  assert.match(consent, /href="\/privacidade\/"/);
  assert.equal(text(consent), 'Aceito que a AgentCore (MasterCore) entre em contato por WhatsApp e e-mail sobre este diagnóstico, conforme a Política de Privacidade (LGPD).');
  assert.match(form,/status: step === 0 \? 'parcial' : 'completo'/);
  assert.ok(form.indexOf("stepSignal('diagnostico_enviado')") > form.indexOf('if (!response.ok)'));
  const ga = "analytics.src = 'https://www.googletagmanager.com/gtag/js?id=G-V3GXE7T33Q'";
  assert.ok(form.includes(ga));
  assert.ok(page.includes(ga));
  assert.doesNotMatch(form.replace(ga,'')+page.replace(ga,''), /diagnostico_qualificado|localStorage|sendBeacon|googletagmanager|52078201/);
  assert.equal(matches(form, /const liveDiagnosticEndpoint = '([^']+)'/g).join(''),'https://mastercore-qualificacao-webhook.mastercore-group.workers.dev');
  assert.equal(matches(form, /data-stage="([^"]+)"/g).length,5);
});

const expectedProcess = key => ({financeiro:'cobranca', voz:'atendimento'})[key] ?? key;

function simulate(search, sessionStorage, referrer='') {
  const events = [];
  const stub = () => ({
    hidden:false, dataset:{}, listeners:{}, classList:{remove(){},add(){}},
    setAttribute(){},addEventListener(key,fn){this.listeners[key]=fn;}
  });
  const links = [...page.matchAll(/data-dx="([^"]+)" href="([^"]+)"/g)].map(([,position,href])=>({
    ...stub(), href:href.replaceAll('&amp;', '&'), dataset:{dx:position}
  }));
  const document = {
    referrer,querySelector:stub,querySelectorAll:s=>s==='[data-dx]'?links:[],
    addEventListener(){},dispatchEvent:e=>events.push(e.detail)
  };
  runInNewContext(code(page),{
    URL, URLSearchParams, document, sessionStorage, location:{search}, matchMedia:()=>({matches:true}),
    CustomEvent:class{constructor(key,{detail}){assert.equal(key,'agentcore:funil');this.detail=detail;}}
  });
  return {links,events};
}
test('Links originais preservam atribuição sem diálogo. Visita e clique não disparam conversão nem coletam dados pessoais', () => {
  const {links,events} = simulate('?utm_campaign=pesquisa&utm_source=origem&email=privado&processo=contabil&origem=ac&token=abc');
  assert.deepEqual(events.map(x=>x.etapa),['visita']);
  assert.equal(links.length,13);
  for (const link of links) {
    const url=new URL(link.href);
    assert.equal(url.origin+url.pathname,base+'diagnostico/');
    assert.equal(url.searchParams.get('utm_campaign'),'pesquisa');
    const source = link.dataset.dx;
    const chosen = ['menu','hero','final','direto'].includes(source) ? 'contabil' : expectedProcess(source);
    assert.equal(url.searchParams.get('processo'),chosen);
    assert.equal(url.searchParams.get('origem'),'ac');
    assert.equal(url.searchParams.get('ref'),'agentcore_'+link.dataset.dx);
    assert.equal(url.searchParams.has('email'),false);
    assert.equal(url.searchParams.has('token'),false);
    link.listeners.click();
  }
  assert.deepEqual(events.map(x=>x.etapa),['visita',...Array(13).fill('clique_diagnostico')]);
  assert.doesNotMatch(JSON.stringify(events),/privado|pesquisa|abc/);
});

test('Atribuição anterior tem precedência e processo desconhecido é ignorado', () => {
  const {links} = simulate('?ref=parceria&processo=desconhecido&utm_content=variacao');
  for(const {href,dataset} of links){
    const p=new URL(href).searchParams;
    assert.equal(p.get('ref'),'parceria');
    assert.equal(p.get('utm_content'),'variacao');
    assert.equal(p.has('processo'),!['menu','hero','final','direto'].includes(dataset.dx));
  }
});

// Exercita o código do formulário real com campos e transporte em memória.
// Nenhuma requisição sai da suíte. A validação nativa é testada no navegador.
function localForm(acknowledgements,processo='cobranca',memory) {
  const requests = [], stages = [], events = [], elements = {};
  const fake = () => ({append(){}, focus(){}, scrollIntoView(){}, querySelector:fake, hidden:true});
  const el = id => elements[id] ??= fake();
  const fields = Object.fromEntries(Object.entries({
    nome:'Exemplo', empresa:'Empresa sintética', whatsapp:'(00) 00000-0000',
    email:'teste@example.invalid', aceite:'on', processo,
    segmento:'Serviços', volume:'1', pessoas:'1', solucao_atual:'Planilha',
    gargalo:'Conferir faturas', prazo:'Só avaliando', canal:'WhatsApp'
  }).map(([key,value]) => [key,{value}]));
  fields.aceite.checked = true;
  const groups = [['nome','empresa','whatsapp','email','aceite'],
    ['processo','segmento'],['volume','pessoas'],['solucao_atual','gargalo'],['prazo','canal']];
  const steps = groups.map((names,i) => ({
    dataset:{stage:i},querySelector:fake,querySelectorAll:()=>names.map(n=>fields[n])
  }));
  const target = Object.assign(fake(),{elements:fields,querySelectorAll:()=>steps});
  const document = {
    head:fake(),getElementById:el,createElement:fake,querySelector:q=>q==='form'?target:el(q),
    dispatchEvent:e=>stages.push(e.detail.etapa)
  };
  runInNewContext(form.match(/<script>([\s\S]*?)<\/script>/)[1] + '\ngtag = track;\n' + code(form),{
    crypto,TextEncoder,URL,
    track:(...args)=>events.push(args),
    URLSearchParams,AbortSignal,document,sessionStorage:memory,window:{scrollTo(){}},
    location:{origin:'https://mastercore.app',search:'?utm_source=origem&ref=ac&processo='+processo},
    CustomEvent:class{constructor(key,{detail}){assert.equal(key,'agentcore:funil');this.detail=detail;}},
    FormData:class{* [Symbol.iterator](){for(const [k,v] of Object.entries(fields))if(!v.disabled)yield [k,v.value];}},
    fetch:async (url,opts)=>{
      assert.equal(opts.method,'POST');
      requests.push(JSON.parse(opts.body));
      const ok=acknowledgements.shift();
      const {journey_id,event_id,status}=requests.at(-1);
      return Response.json({ok,state:'confirmed',receipt_id:'123',journey_id,event_id,status,conversion:true},{status:ok?200:503});
    }
  });
  return {requests,stages,events,el,fields,submit:()=>target.onsubmit({preventDefault(){}})};
}
test('Voltar e avançar não repete contato inalterado, e a conclusão leva os campos e a origem',async()=>{
  const {requests,stages,events,el,submit} = localForm([true,true]);
  await Promise.all([submit(),submit()]);
  assert.equal(requests.length,1);
  assert.equal(requests[0].gargalo,undefined);
  assert.deepEqual(events,[]);
  el('back').onclick();
  for(let i=0;i<5;i++) await submit();
  assert.deepEqual(requests.map(r=>r.status),['parcial','completo']);
  assert.ok(requests.every(r => r.aceite === true && r.lgpd === true));
  assert.deepEqual(structuredClone(events),[['event','generate_lead',{origem:'agentcore-diagnostico'}]]);
  assert.equal(requests[1].utm_source,'origem');
  assert.equal(requests[1].ref,'ac');
  assert.equal(requests[1].processo,'cobranca');
  assert.equal(requests[1].gargalo,'Conferir faturas');
  assert.deepEqual(stages,['contato_parcial','diagnostico_enviado']);
  assert.equal(el('result').hidden,false);
});

test('Erros de transporte preservam as respostas e não contam como envio confirmado',async()=>{
  const {requests,stages,el,submit} = localForm([false,true,false,true]);
  await submit();
  assert.equal(el('error').hidden,false);
  assert.deepEqual(stages,[]);
  for(let i=0;i<5;i++) await submit();
  assert.equal(el('result').hidden,true);
  assert.equal(el('next').disabled,false);
  assert.deepEqual(stages,['contato_parcial']);
  await submit();
  const iso = requests[0].aceite_lgpd_em;
  assert.equal(new Date(iso).toISOString(),iso);
  assert.deepEqual(requests.map(r=>r.aceite_lgpd_em),[iso,iso,iso,iso]);
  assert.equal(requests[0].event_id,requests[1].event_id);
  assert.equal(requests[2].event_id,requests[3].event_id);
  assert.deepEqual(stages,['contato_parcial','diagnostico_enviado']);
  assert.equal(el('result').hidden,false);
});

test('Símbolo e âmbar da AgentCore seguem a marca usada na MasterCore e as cenas são locais', () => {
  const symbol = 'M2 41 20 7h8L10 41zm14 0L30 15l16 26H35l-6-11-6 11z';
  assert.ok(read('index.html').includes(symbol) && page.includes(symbol));
  const amber = read('assets/mastercore-v3/site.css').match(/--agent:\s*(#[a-f0-9]{6})/i)[1];
  assert.ok(read('agentcore/base.css').includes('--amber:'+amber));
  for (const html of [page,read('agentcore/atendimento/index.html')]) {
    assert.ok(html.includes(symbol));
    assert.ok(html.includes('<link rel="stylesheet" href="/agentcore/base.css">'));
  }
  for (const name of ['empresa.webp', 'luz.webp', 'peca-1.webp', 'peca-3.webp', 'peca-video.webp', 'compartilhar.jpg']) {
    assert.ok(page.includes('cenas/'+name));
    assert.ok(existsSync(new URL('agentcore/cenas/'+name, root)));
  }
  assert.ok(page.includes('property="og:image" content="'+base+'cenas/compartilhar.jpg"'));
  const share = readFileSync(new URL('agentcore/cenas/compartilhar.jpg', root));
  const start = share.indexOf(Buffer.from([0xff, 0xc0]));
  assert.ok(start>=0);
  assert.equal(share.readUInt16BE(start+5),630);
  assert.equal(share.readUInt16BE(start+7),1200);
});

test('As oito salas são independentes, cada uma com duas decisões e duas entregas no HTML', () => {
  const stages = ['marketing','desenvolvimento','vendas','financeiro','atendimento','operacoes','ti','voz'];
  assert.deepEqual(matches(page, /<article id="sala-([^"]+)"/g),stages);
  assert.doesNotMatch(page, /<article[^>]*hidden/);
  for(const key of stages){
    const story=page.split('<article id="sala-'+key+'"')[1].split('</article>')[0];
    assert.equal(page.split('href="#sala-'+key+'" data-enter="'+key+'"').length-1,2);
    assert.ok(story.includes('id="titulo-'+key+'"'));
    assert.ok(story.includes('O que medir'));
    assert.ok(story.includes('data-dx="'+key+'"'));
    for (const prop of ['data-choice','data-outcome']){
      assert.deepEqual(matches(story,new RegExp(prop+'="(\\d)"','g')),['0','1']);
    }
    assert.ok(story.includes('data-restart'));
    assert.ok(story.includes('data-assess'));
    assert.equal(catalog[key].plans.length,3);
    assert.equal(matches(story,/<dl class="(change)">/g).length,2);
  }
  assert.match(page,/Dentro da MasterCore/);
  assert.match(page,/componentes reutilizáveis/);
  assert.match(page,/https:\/\/enginecore\.app\//);
  assert.match(page,/https:\/\/pepticore\.app\//);
  assert.match(page,/id="tour"/);
  assert.match(page,/source\.focus/);
  assert.match(page,/tour\.addEventListener\('cancel'/);
  assert.match(page,/Simulação · Dados fictícios/);
  const clock = player.split('function startCall() {')[1].split('function unavailable(')[0];
  assert.equal(matches(clock,/(setInterval)\(/g).length,1);
  assert.match(player,/clearInterval\(clock\)/);
  assert.match(page,/data-reset-tour>Reiniciar/);
  assert.match(read('agentcore/voz/player.css'),/prefers-reduced-motion:no-preference[^{]*\{\s*\.playing \.wave/);
  const flow = page.split('function respond(card, message, next) {')[1].split('function decide(')[0];
  assert.equal(matches(flow,/(setTimeout)\(/g).length,3);
  assert.doesNotMatch(page.replace(flow,'')+player.replace(clock,''),/setInterval\(|setTimeout\(/);
  assert.doesNotMatch(flow,/setInterval\(/);
  assert.match(page,/function returnCard\(\) \{\s*clearTimeout\(timer\)/);
});

test('A estimativa mostra só a carga atual e não tem transporte de dados', () => {
  const calculate=runInNewContext('('+code(page).match(/function workload[\s\S]+?\n  }/)[0]+')');
  for(const [items,minutes,expected] of [[120,5,'10 h'],[10,4,'40 min'],[1,0.5,'0,5 min'],[9,10,'1,5 h'],[75,12,'15 h']]) {
    assert.equal(calculate(items,minutes),expected+' por mês');
  }
  assert.doesNotMatch(code(page),/fetch\(|XMLHttpRequest|localStorage|sendBeacon/);
  const calc=page.split('<form id="calc"')[1].split('</form>')[0];
  assert.doesNotMatch(calc,/\bname=|\baction=|type="(?:email|tel|text)"/);
  assert.equal(matches(calc,/type="(number)"/g).length,2);
  assert.match(policy,/não transfere os minutos/);
  assert.match(page,/id="direct"/);
});

test('Os cards de ventures apontam para o topo de cada página', () => {
  const ventures=page.match(/<div class="ventures">((?:\s*<div\b[^>]*>[\s\S]*?<\/div>)+)\s*<\/div>/);
  assert.ok(ventures);
  const cards=Array.from(ventures[1].matchAll(/<div id="([^"]+)"><a class="stamp" href="([^"]+)">([\s\S]*?)<\/a>/g),
    ([,id,href,label])=>[id,text(label),href]);
  assert.deepEqual(cards,[
    ['produto','PeptiCore','https://pepticore.app/'],
    ['pesquisa','RadarCore','https://mastercore.app/radarcore/'],
    ['supervisao','MasterCore','https://mastercore.app/']
  ]);
});

test('A experiência interna apresenta fontes do grupo e as oito rotinas preservam o escopo', () => {
  const refs=page.split('id="grupo"')[1].split('</section>')[0];
  for(const name of ['EngineCore','PeptiCore','RadarCore','MasterCore','Que caixa é essa?'])assert.ok(refs.includes(name));
  for(const [file,hash] of [['index.html','como-funciona'],['index.html','sobre'],['radarcore/index.html','entrega']]){
    assert.ok(read(file).includes('id="'+hash+'"'));
  }
  for(const term of ['execução contínua','O que medir','Primeiro piloto','Com a sua equipe','Com o agente','Outra área','comparação válida','sem reabertura','Pedidos confirmados'])assert.ok(page.includes(term),term);
  assert.equal(matches(page,/<option value="(outro)">/g).length,1);
});
test('Os atalhos mantêm a nova escolha ao receber uma campanha anterior',()=>{
  for (const k of ['marketing','desenvolvimento','operacoes','vendas']){
    const {links}=simulate('?processo='+k+'&ref=portal&utm_source=mc');
    for (const l of links) {
      const target=new URL(l.href);
      const from=l.dataset.dx;
      const expected=['menu','hero','final','direto'].includes(from)?k:expectedProcess(from);
      assert.equal(target.searchParams.get('processo'),expected);
      assert.equal(target.searchParams.get('ref'),'portal');
      assert.equal(target.searchParams.get('utm_source'),'mc');
    }
  }
});

test('As novas escolhas chegam no formato existente, com descrição e limite de tamanho',async()=>{
  for(const [key,label] of Object.entries({
    marketing:'Marketing e campanhas', desenvolvimento:'Desenvolvimento de software',
    operacoes:'Operações administrativas', vendas:'Vendas e propostas'
  })){
    const {requests,stages,fields,submit}=localForm([true,true],key);
    for(let i=0;i<3;i++) await submit();
    const prefix='['+label+'] ';
    const n=fields.gargalo.maxLength;
    assert.equal(n+prefix.length,400);
    fields.gargalo.value='A'.repeat(n);
    await submit();
    await submit();
    assert.deepEqual(stages,['contato_parcial','diagnostico_enviado']);
    assert.equal(requests[0].gargalo,undefined);
    assert.equal(requests[1].processo,'outro');
    assert.equal(requests[1].gargalo,prefix+'A'.repeat(n));
  }
});

test('As categorias anteriores preservam o processo e o texto original',async()=>{
  for(const key of ['atendimento','contabil','juridico','ti','outro','cobranca']){
    const {requests,submit}=localForm([true,true],key);
    for(let i=0;i<5;i++) await submit();
    assert.equal(requests[1].processo,key);
    assert.equal(requests[1].gargalo,'Conferir faturas');
  }
});

test('Mudar de área com texto longo impede prosseguir até a correção',async()=>{
  const {requests,fields,submit,el}=localForm([true,true],'contabil');
  for(let i=0;i<3;i++) await submit();
  fields.gargalo.value='x'.repeat(400);
  el('back').onclick();
  el('back').onclick();
  fields.processo.value='desenvolvimento';
  await submit();
  await submit();
  let msg='';
  fields.gargalo.setCustomValidity=m=>msg=m;
  fields.gargalo.reportValidity=()=>false;
  await submit();
  assert.match(msg,/Reduza o texto/);
  assert.equal(requests.length,1);
  fields.gargalo.value='Conferir um pedido';
  await submit();
  await submit();
  assert.equal(requests[1].gargalo,'[Desenvolvimento de software] Conferir um pedido');
});

test('Volume do plano entra uma vez, é editável e fica fora do contato parcial',async()=>{
  let raw=JSON.stringify({process:'cobranca',volume:120,created:Date.now()});
  const memory={getItem:key=>key==='ac-piloto'?raw:null,removeItem(){raw=null;}};
  const {requests,fields,submit}=localForm([true,true],'cobranca',memory);
  assert.equal(fields.volume.value,'120');
  assert.equal(raw,null);
  await submit();
  assert.equal(requests[0].volume,undefined);
  fields.volume.value='105';
  for(let i=0;i<4;i++)await submit();
  assert.equal(requests[1].volume,'105');
  assert.equal(localForm([],'cobranca',memory).fields.volume.value,'1');
});

test('Dados de outro processo, vencidos, inválidos ou inacessíveis não passam ao diagnóstico',()=>{
  for(const v of [
    {process:'marketing',volume:120,created:Date.now()},
    {process:'cobranca',volume:120,created:Date.now()-121000},
    {process:'cobranca',volume:-1,created:Date.now()},
    {process:'cobranca',volume:1.23,created:Date.now()},
    {process:'cobranca',volume:500000000,created:Date.now()}
  ]){
    const mem={getItem:()=>JSON.stringify(v),removeItem(){}};
    assert.equal(localForm([],'cobranca',mem).fields.volume.value,'1');
  }
  assert.equal(localForm([],'cobranca',{getItem(){throw Error('bloqueado');}}).fields.volume.value,'1');
  assert.ok(!page.includes("searchParams.set('volume'"));
});

// Leitura da função efetivamente entregue, sem rede e sem dependências.
const {catalog,advise} = runInNewContext(code(page).slice(code(page).indexOf('  function workload'),code(page).indexOf('  const query'))+';({catalog,advise})');
const areas=Object.keys(catalog).filter(k=>k!=='outro');
const tools=['planilha','sistema','email','whatsapp','parceiro','outra'];
const gates=['limite','sempre','incerto'];
test('O caso interno tem as três referências e deixa o alcance explícito',()=>{
  const section=page.split('id="campanha"')[1].split('</section>')[0];
  assert.match(section,/datetime="2026-12-12"/);
  assert.match(section,/conferido no Metricool/i);
  assert.match(section,/Caso interno/);
  assert.match(section,/Não medimos aqui/);
  assert.match(section,/Com a AgentCore/);
  assert.match(section,/Com a sua equipe/);
  assert.match(section,/registramos cada entrega e tratamos falhas/);
  assert.equal(matches(section,/target="(_blank)" rel="noopener noreferrer"/g).length,3);
  assert.match(section,/instagram.com\/reel\/Dg3VM0my7tn/);
  assert.match(section,/facebook.com\/reel\/1881648816181855/);
  assert.match(section,/tiktok.com\/@pepticore.app\/video\/7718541331374656769/);
});
test('Reembolso e rastreio dão planos diferentes para as mesmas entradas',()=>{
  const refund=advise('atendimento',1,'sistema',20,6,'limite');
  const track=advise('atendimento',0,'sistema',20,6,'limite');
  assert.match(refund.title,/reembolso/);
  assert.match(refund.limit,/autoriza/);
  assert.match(track.title,/rastreio/);
  for(const f of ['title','scope','limit','measure','pilot'])assert.notEqual(refund[f],track[f]);
});
test('20 e 2.000 atendimentos mudam a orientação, não só a estimativa',()=>{
  const a=advise('atendimento',0,'sistema',20,6,'limite');
  const b=advise('atendimento',0,'sistema',2000,6,'limite');
  assert.equal(a.hours,'2 h por mês');
  assert.equal(b.hours,'200 h por mês');
  assert.match(a.verdict,/regra ou um modelo/);
  assert.match(b.verdict,/em paralelo/);
  assert.notEqual(a.rationale,b.rationale);
});
test('Faixas de carga, concentração em um caso e validação de entradas',()=>{
  for (const [n,band] of [[80,'curta'],[81,'regular'],[400,'regular'],[401,'intensa']]){
    assert.equal(advise('ti',0,'email',n,6,'sempre').band,band);
  }
  assert.match(advise('ti',0,'outra',1,3000,'sempre').verdict,/Poucas tarefas/);
  for(const n of [-1,0,NaN,Infinity,1.3,10000001])assert.equal(advise('vendas',0,'email',n,3,'limite'),undefined);
  for(const m of [0,0.01,NaN,Infinity,100000])assert.equal(advise('vendas',0,'email',2,m,'limite'),undefined);
  for(const [a,j,t] of [['invalida',0,'outra'],['ti',-1,'email'],['ti',2,'nada']])assert.equal(advise(a,j,t,20,2,'limite'),undefined);
  assert.equal(advise('outro',0,'outra',100,5,'incerto').task,'');
});
for(const a of areas)for(const choice of [0,1]){
  test('Decisão de '+a+' / '+choice+' com seis ferramentas, três regras e três volumes',()=>{
    const output=[];
    for(const t of tools)for(const g of gates)for(const n of [20,200,2000]){
      const plan=advise(a,choice,t,n,6,g);
      output.push(plan);
      assert.equal(plan.process,expectedProcess(a));
      assert.equal(plan.volume,n);
      assert.equal(plan.title,catalog[a].plans[choice][0]);
      for(const f of ['context','verdict','scope','limit','measure','integration','pilot','title','hours','rationale'])assert.ok(plan[f]?.length,f);
      if(g==='sempre')assert.match(plan.scope,/aguarda seu aceite/);
      if(g==='incerto')assert.match(plan.scope,/revise cada entrega/);
      if(g==='limite')assert.match(plan.scope,/limites aprovados/);
      assert.doesNotMatch(plan.verdict,/garant|economiz|receita|R\$/i);
    }
    assert.equal(new Set(output.map(o=>o.band)).size,3);
    assert.equal(new Set(output.map(o=>o.integration)).size,6);
    assert.equal(new Set(output.map(o=>o.scope)).size,3);
  });
}
test('Sugestão validada, editável e transmitida apenas no final',async()=>{
  const task='Triar pedidos de reembolso';
  const obj={created:Date.now(),process:'atendimento',volume:2000,solution:'Ferramenta',task};
  const memory={getItem:()=>JSON.stringify(obj),removeItem(){}};
  const {fields,requests,submit}=localForm([true,true],'atendimento',memory);
  assert.equal(fields.solucao_atual.value,'Ferramenta');
  assert.ok(fields.gargalo.value.includes(task));
  await submit();
  for(const field of ['gargalo','volume','solucao_atual'])assert.equal(requests[0][field],undefined);
  fields.gargalo.value='Quero separar as contestações';
  for(let i=0;i<4;i++)await submit();
  assert.equal(requests[1].volume,'2000');
  assert.equal(requests[1].gargalo,fields.gargalo.value);
  assert.equal(requests[1].solucao_atual,'Ferramenta');
  assert.equal(requests[1].minutes,undefined);
  obj.task='fora do catálogo'; obj.solution='outra solução';
  const res=localForm([],'atendimento',memory);
  assert.equal(res.fields.gargalo.value,'Conferir faturas');
  assert.equal(res.fields.solucao_atual.value,'Planilha');
});
test('Diagnóstico e aviso trazem o símbolo da AgentCore e explicam o envio logo na abertura',()=>{
  for(const doc of [form,policy])assert.match(doc,/aria-label="AgentCore, início"/);
  assert.ok(form.indexOf('class="notice"')<form.indexOf('name="nome"'));
  assert.match(page,/inicio_simulacao/);
  assert.match(page,/recomendacao_exibida/);
  assert.match(page,/clique_diagnostico/);
  assert.match(policy,/categoria da ferramenta/);
  assert.match(policy,/regra de aprovação/);
});
test('Os indicadores dos 16 desfechos conferem com o plano e também estão no HTML sem scripts',()=>{
  for (const key of areas) {
    const story=page.split('<article id="sala-'+key+'"')[1].split('</article>')[0];
    assert.ok(story.includes('data-indicator'));
    assert.equal(matches(story,/class="(branchmeasure)"/g).length,2);
    for(const j of [0,1]) {
      const line=story.split('data-outcome="'+j+'"')[1].split('class="branchmeasure">')[1].split('</p>')[0];
      assert.ok(line.endsWith(advise(key,j,'sistema',20,6,'incerto').measure));
    }
  }
  assert.match(code(page),/catalog\[card.dataset.room\].plans\[selected\]\[3\] : indicator.dataset.original/);
});

test('AgentCore mantém ref padrão na visita limpa e recupera somente atribuição na sessão', () => {
  const memory = new Map();
  const storage = {getItem:k=>memory.get(k), setItem:(k,v)=>memory.set(k,v)};
  const visit = search => simulate(search, storage).links.map(link=>new URL(link.href));
  const clean = visit('');
  assert.ok(clean.length > 0);
  assert.deepEqual(clean.map(u=>u.href), matches(page,/data-dx="[^"]+" href="([^"]+)"/g).map(h=>h.replaceAll('&amp;', '&')));
  const input = {utm_source:'teste',utm_medium:'cpc',utm_campaign:'a & b',utm_content:'x',
    utm_term:'café',gclid:'g+1',fbclid:'f2',origem:'portal',ref:'campanha',utm_id:'123'};
  const first = visit('?' + new URLSearchParams(input) + '&ignorar=1');
  assert.deepEqual(visit(''), first);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(memory.get('mc_inbound_attribution'))),input);
  first.forEach((url,i)=>{
    const expected = new URL(clean[i]);
    for (const [key,value] of Object.entries(input)) expected.searchParams.set(key,value);
    assert.equal(url.href,expected.href);
  });
});

test('Home → AgentCore #demo → diagnóstico preserva a origem pela URL e pela sessão', () => {
  const home = read('index.html');
  const script = matches(home, /<script>([\s\S]*?)<\/script>/g).find(s=>s.includes('mc_inbound_attribution'));
  const demo = {href:matches(home,/href="([^"]+#demo)"/g).find(h=>h.startsWith(base)).replaceAll('&amp;', '&')};
  const memory = new Map();
  const sessionStorage = {getItem:k=>memory.get(k), setItem:(k,v)=>memory.set(k,v)};
  const input = {utm_source:'portal',utm_campaign:'externa',utm_content:'anuncio',gclid:'abc'};
  runInNewContext(script,{URL,URLSearchParams,sessionStorage,location:{search:'?'+new URLSearchParams(input)},
    document:{querySelectorAll:()=>[demo]}});
  const url = new URL(demo.href);
  assert.equal(url.hash,'#demo');
  assert.deepEqual(Object.fromEntries(url.searchParams),{...input,cta:'nucleo_agentcore',cta_campaign:'conhecer_venture'});
  for (const search of ['',url.search]) {
    const {links} = simulate(search,sessionStorage,'https://mastercore.app/');
    for (const link of links) {
      const target = new URL(link.href);
      assert.equal(target.pathname,'/agentcore/diagnostico/');
      for (const [key,value] of Object.entries(input)) assert.equal(target.searchParams.get(key),value);
    }
    assert.deepEqual([...memory.keys()],['mc_inbound_attribution']);
  }
});

test('AgentCore ignora origem interna e registra apenas o domínio externo na primeira visita', () => {
  const memory = new Map();
  const storage = {getItem:k=>memory.get(k), setItem:(k,v)=>memory.set(k,v)};
  const visit = (referrer,search='') => simulate(search,storage,referrer).links.map(l=>l.href);
  const clean = visit('');
  for (const ref of ['https://mastercore.app/', 'https://www.mastercore.app/', 'https://a.b.mastercore.app/']) {
    assert.deepEqual(visit(ref),clean);
    assert.equal(memory.size,0);
  }
  for (const host of ['bing.com','google.co.uk','duckduckgo.com','search.yahoo.com','ecosia.org','yandex.ru','linkedin.com']) {
    memory.clear();
    const first = visit('http://www.'+host+'/post?x=1');
    const expected = {utm_source:host,utm_medium:host==='linkedin.com'?'referral':'organic'};
    assert.deepEqual(Object.fromEntries(new URLSearchParams(memory.get('mc_inbound_attribution'))),expected);
    for (const href of first) {
      const params = new URL(href).searchParams;
      assert.equal(params.get('utm_source'),host);
      assert.equal(params.get('utm_medium'),expected.utm_medium);
    }
    assert.deepEqual(visit('https://outro.example/'),first);
  }
  visit('https://bing.com/','?fbclid=novo');
  assert.equal(memory.get('mc_inbound_attribution'),'fbclid=novo');
  memory.clear();
  memory.set('ac_inbound_attribution','ref=legado');
  visit('');
  assert.equal(memory.get('mc_inbound_attribution'),'ref=legado');
});

test('Voz conclui em um clique e as demais salas aguardam aprovação e respeitam a recusa', () => {
  const script = code(page);
  const flow = script.slice(script.indexOf('const scripts ='),script.indexOf('function enter('));
  const rooms = matches(page,/data-room="([^"]+)"/g);
  assert.equal(rooms.length,8);
  for (const room of rooms) {
    const story = page.split('<article id="sala-'+room+'"')[1].split('</article>')[0];
    const headings = matches(story, /data-outcome="\d"[\s\S]*?<h4>(.*?)<\/h4>/g);
    const question = story.match(/class="decision"><h4>(.*?)<\/h4>/)[1];
    for (const choice of ['0','1']) {
      for (const approve of room==='voz' ? [true] : [false,true]) {
        const tasks = [];
        const node = () => ({
          dataset:{}, children:[], classList:{add(){},remove(){}},
          append(child){ this.children.push(child); child.remove=()=>this.children.splice(this.children.indexOf(child),1); },
          replaceChildren(){ this.children.length=0; },
          getBoundingClientRect(){ return {bottom:0}; },
          focus(){}, scrollIntoView(){}, prepend(){}
        });
        const log=node(), approval=node(), replies=node(), call=node(), status=node(), duration=node();
        const lines=log.children;
        const sound=node(), note=node(), loads=[];
        sound.setAttribute=(key,value)=>sound[key]=value;
        const clips=matches(page,/<audio preload="none" data-src="([^"]+)"/g)
          .map(src=>({dataset:{src},pause(){}}));
        const thread={querySelectorAll:()=>clips,querySelector:s=>({
          '[role="log"]':log, '[data-approval]':approval, '[data-replies]':replies, '[data-call]':call,
          '[data-ring]':{querySelector:()=>({checked:false})},'[data-status]':status,'time':duration,'[data-sound]':sound,'[data-audio-note]':note
        })[s]};
        const decision=node(), resolution=node(), next=node();
        decision.querySelector=()=>({textContent:question});
        resolution.querySelector=s=>({textContent:headings[s.match(/"(\d)"/)[1]]});
        const outcomes=['0','1'].map(outcome=>({dataset:{outcome}}));
        const card = {
          dataset:{room},querySelectorAll:()=>outcomes,
          querySelector:s=>({'.decision':decision,'.resolution':resolution,'.next':next})[s]||node()
        };
        let tick, now=0;
        const demo = runInNewContext(player.replace('export function','function')+flow+
          '\nconnectVoice({createPlayer}); ({decide,request,returnCard})',{
          window:{addEventListener(){}}, Worker:class {postMessage(path){loads.push(path);}},
          find:()=>thread, document:{createElement:node}, catalog, tour:node(), active:card, library:node(),
          Date:{now:()=>now}, setTimeout:fn=>tasks.push(fn), clearTimeout:()=>tasks.splice(0),
          setInterval(fn,delay){assert.equal(delay,1000); tick=fn; return 1;},
          clearInterval(id){assert.equal(id,1); tick=undefined;}
        });
        demo.decide(card);
        const pending = room==='voz'?'Falando…':'Digitando…';
        assert.equal(decision.hidden,true);
        assert.equal(call.hidden,room!=='voz');
        if(room==='voz'){
          assert.equal(lines.length,0);
          sound.onclick();
          assert.equal(sound['aria-pressed'],'false');
          sound.onclick();
          assert.equal(sound['aria-pressed'],'true');
          assert.equal(tick,undefined);
          assert.deepEqual(loads,[]);
          assert.equal(replies.children[0].textContent,'Iniciar chamada');
          replies.children[0].onclick();
          assert.equal(duration.textContent,'00:00');
          now=63000;
          tick();
          assert.equal(duration.textContent,'01:03');
          assert.match(lines.at(-1).textContent,/Olá! Aqui é a assistente de voz.*cobrança amigável\?/);
          assert.equal(replies.children.length,3);
          replies.children[Number(choice)].onclick();
          assert.match(lines.at(-1).textContent,/WhatsApp.*PABX atual.*dois canais\?/);
          assert.equal(replies.children.length,3);
          replies.children[2].onclick();
          assert.match(lines.at(-1).textContent,/registrei tudo no CRM.*quinze minutos.*dez horas.*WhatsApp/);
          assert.deepEqual(loads,clips.slice(0,3).map(clip=>clip.dataset.src));
        } else {
          assert.equal(tick,undefined);
          assert.match(lines[0].textContent,/^Olá,/);
          assert.equal(lines[0].className,'user');
          for (const turn of [0,1]) {
            assert.equal(lines.at(-1).textContent,pending);
            tasks.shift()();
            assert.match(lines.at(-1).textContent,turn===0?/assistente virtual da AgentCore.*\?$/:/\?$/);
            assert.equal(replies.hidden,false);
            assert.equal(replies.children.length,turn===0?2:1);
            replies.children[turn===0?Number(choice):0].onclick();
            assert.equal(replies.hidden,true);
            assert.equal(decision.hidden,true);
          }
          tasks.shift()();
          assert.match(lines.at(-2).textContent,/^✓/);
          assert.equal(lines.at(-1).textContent,question);
        }
        assert.equal(decision.hidden,false);
        const label = matches(story,/<button type="button" data-choice="\d">(.*?)<\/button>/g)[choice];
        const button = {dataset:{choice},textContent:label};
        demo.request(card,button);
        if (room==='voz') {
          assert.equal(label,choice==='0'?'Aprovar reserva':'Transferir para humano');
          assert.equal(resolution.hidden,false);
          assert.equal(approval.hidden,true);
          assert.equal(decision.hidden,true);
          assert.equal(tasks.length,0);
          demo.request(card,button);
        } else {
          assert.equal(lines.at(-1).textContent,pending);
          tasks.shift()();
          assert.doesNotMatch(lines.at(-1).textContent,/Digitando|Falando/);
          tasks.shift()();
          assert.match(lines.at(-1).textContent,/^✓/);
          assert.equal(approval.hidden,true);
          tasks.shift()();
          assert.match(lines.at(-1).textContent,/aprovação/);
          assert.equal(approval.hidden,false);
          assert.equal(resolution.hidden,true);
          const click = {target:{tagName:'BUTTON',hasAttribute:()=>approve}};
          approval.onclick(click);
          approval.onclick(click);
        }
        assert.equal(resolution.hidden,!approve);
        assert.equal(next.hidden,false);
        assert.equal(tick,undefined);
        assert.equal(tasks.length,0);
        assert.deepEqual(outcomes.filter(o=>!o.hidden).map(o=>o.dataset.outcome),approve?[choice]:[]);
        if(approve) {
          assert.equal(lines.at(-1).textContent,'✓ '+headings[choice]);
          assert.equal(lines.filter(line=>line.textContent===(room==='voz'?label:'Aprovado')).length,1);
        } else assert.match(lines.at(-1).textContent,/Recusado/);
        if(room==='voz') {
          assert.equal(status.textContent,choice==='1'?'Chamada transferida':'Chamada encerrada');
          assert.equal(loads.length,4);
          assert.equal(loads.at(-1),choice==='1'?'/agentcore/audio/voz-05-transferencia.mp3':'/agentcore/audio/voz-04-fechamento.mp3');
          assert.match(lines.at(-2).textContent,choice==='1'?/especialista humano/:/Horário reservado/);
        } else assert.deepEqual(loads,[]);
        demo.decide(card);
        assert.equal(lines.length,room==='voz'?0:2);
        assert.equal(resolution.hidden,true);
        demo.returnCard();
        assert.equal(tasks.length,0);
        assert.equal(tick,undefined);
      }
    }
  }
});

test('WhatsApp local por setor exige horário e confirmação e oferece atendimento humano', () => {
  const script = code(read('agentcore/atendimento/index.html'));
  new Script(script);
  assert.doesNotMatch(script,/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|WebSocket/);
  const {sectors,respond} = runInNewContext(script.split('const get =')[0]+'\n({sectors,respond})');
  assert.equal(sectors.length,4);
  for (const sector of sectors) {
    const ask = (message,slot)=>respond(sector,message,slot);
    assert.equal(ask('Qual o preço da consulta?').reply,sector.info);
    assert.ok(!ask('Confirmar').end);
    const options = ask('Quais os horários disponíveis?').options;
    for (const label of options.slice(0,2)) {
      const slot = ask(label);
      assert.equal(slot.pending,label);
      assert.ok(!slot.end);
      assert.ok(!ask('Cancelar',label).pending);
      const confirmed = ask('Confirmar',label);
      assert.ok(confirmed.end && confirmed.reply.includes(label) && confirmed.reply.includes(sector.service));
      const handoff = ask('Quero falar com uma pessoa',label);
      assert.ok(handoff.end && handoff.reply.includes(label));
      assert.match(handoff.reply,/transferido/);
    }
  }
});

test('AgentCore publica a prévia de agendamento e abre a mesma agenda pelos três caminhos', () => {
  const html = read('agentcore/agendar/index.html');
  const head = html.split('</head>')[0];
  const image = base + 'cenas/compartilhar.jpg';
  const agenda = 'https://calendar.app.google/6xmSfBJbbZ9Xi7qPA';
  const meta = Object.fromEntries(Array.from(
    head.matchAll(/<meta (?:property|name|http-equiv)="([^"]+)" content="([^"]+)"/g),
    match => [match[1], match[2]]
  ));

  assert.equal(meta['og:url'], base + 'agendar/');
  assert.equal(meta['og:title'], 'AgentCore | Conversa de Diagnóstico (15 min)');
  assert.match(meta['og:description'], /agende.*diagnóstico.*15 minutos.*AgentCore/i);
  assert.equal(meta['og:image'], image);
  assert.equal(meta['twitter:image'], image);
  assert.equal(meta.robots, 'noindex, nofollow');
  const logo = Buffer.from(read('agentcore/logo.svg').trim()).toString('base64');
  assert.ok(head.includes(`<link rel="icon" href="data:image/svg+xml;base64,${logo}" type="image/svg+xml">`));

  assert.equal(meta.refresh, '0;url=' + agenda);
  const redirects = [];
  runInNewContext(head.match(/<script>([\s\S]*?)<\/script>/)[1], {
    window: { location: { replace: url => redirects.push(url) } }
  });
  assert.deepEqual(redirects, [agenda]);
  assert.equal(html.match(/<a href="([^"]+)">[^<]+<\/a>/)[1], agenda);
});

test('AgentCore Voz tem seção própria depois do comparativo e antes das dúvidas', () => {
  const block = page.match(/<section [^>]*id="voz"[^>]*>[\s\S]*?<\/section>/)[0];
  assert.ok(page.indexOf(block) > page.indexOf('id="comparativo"'));
  assert.ok(page.indexOf(block) < page.indexOf('id="faq"'));
  assert.match(text(block), /AgentCore Voz.*Voz \+ WhatsApp \+ CRM.*PABX.*24\/7.*sem trocar de número.*piloto supervisionado.*lista prioritária.*demonstração assistida/i);
  assert.match(block, /<a [^>]*href="\/agentcore\/voz\/"/);
  assert.doesNotMatch(block, /<dialog|data-room=|(?:R|US)\$/i);
});

test('AgentCore Voz apresenta escopo, módulos, implantação gradual e limites do piloto', () => {
  const html = read('agentcore/voz/index.html');
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
  const hero = text(main.split('</section>')[0]);
  assert.match(hero, /Piloto supervisionado · Lista prioritária com demonstração assistida/);
  const integration = text(main.split('id="integracao"')[1].split('</section>')[0]);
  assert.match(hero, /Agentes de voz com IA integrados ao telefone, WhatsApp e CRM.*sem trocar seu PABX atual/);
  assert.match(integration, /PABX.*não precisa trocar de número.*não é operadora de telefonia nem fornece PABX/i);
  assert.match(integration, /AgentCore Voz.*telefônico 24\/7/i);
  assert.match(integration, /qualifica leads.*agenda e remarca horários.*faltar.*nova data.*automaticamente no CRM.*humano/i);
  const headings = list => matches(list, /<h3>(.*?)<\/h3>/g);
  const modules = main.match(/<ul>[\s\S]*?<\/ul>/)[0];
  assert.deepEqual(headings(modules), [
    'Ligação em 30s para novos leads',
    'Cobrança amigável e reativação de orçamentos parados',
    'Confirmação de agenda e resgate de faltas',
    'Recepção 24/7 sem “digite 1”'
  ]);
  const descriptions = matches(modules, /<p>(.*?)<\/p>/g);
  assert.match(descriptions[0], /meta do piloto.*30 segundos.*formulário ou anúncio.*qualifica.*agenda.*WhatsApp.*CRM/);
  assert.match(descriptions[1], /boletos.*orçamentos.*negociações sensíveis.*humano/);
  assert.match(descriptions[2], /Confirma.*remarca horários automaticamente.*vagas abertas/);
  assert.match(descriptions[3], /PABX atual.*linguagem natural.*CRM.*transfere/);
  const steps = main.match(/<ol>[\s\S]*?<\/ol>/)[0];
  assert.deepEqual(headings(steps), ['Modo sombra', 'Supervisionado', 'Autonomia']);
  assert.match(text(steps), /escuta.*roteiros.*sem que o agente fale sozinho.*revisa.*aprovação.*24\/7.*CRM.*alertas de exceção/i);
  const limits = text(main.split('id="limites"')[1]);
  assert.match(limits, /transferência imediata para um atendente humano.*pedir.*sair do roteiro/i);
  assert.match(limits, /não faz promessas nem orienta condutas clínicas ou jurídicas/i);
  assert.match(limits, /antes de gravar.*avisamos.*LGPD/i);
  const links = matches(main, /<a [^>]*href="([^"]+)"/g);
  assert.deepEqual(new Set(links), new Set(['/agentcore/diagnostico/', '/agentcore/agendar/']));
  for (const link of links) assert.ok(existsSync(new URL('.' + link + 'index.html', root)), link);
  assert.doesNotMatch(html, /<form\b|(?:R|US)\$|mensalidade|tabela de preços|Logo_MasterCore/i);
});

test('AgentCore Voz conserva a identidade visual e a prévia oficial de compartilhamento', () => {
  const html = read('agentcore/voz/index.html');
  const reference = read('agentcore/atendimento/index.html');
  assert.ok(html.includes(reference.match(/<link rel="icon"[^>]+>/)[0]));
  assert.ok(html.includes('<link rel="stylesheet" href="/agentcore/base.css">'));
  assert.deepEqual(matches(html, /<link rel="canonical" href="([^"]+)"/g), [base + 'voz/']);
  const meta = Object.fromEntries(Array.from(
    html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]+)"/g), m => [m[1], m[2]]
  ));
  assert.equal(meta.robots, 'index, follow');
  assert.equal(meta.description, 'Agentes de voz com IA integrados ao telefone, PABX, WhatsApp e CRM que sua empresa já usa. Ligação em 30s, confirmação de agenda, cobrança e recepção 24/7.');
  assert.equal(meta['og:description'], meta.description);
  assert.equal(meta['twitter:description'], meta.description);
  assert.equal(meta['og:url'], base + 'voz/');
  for (const key of ['og:image', 'twitter:image']) assert.equal(meta[key], base + 'cenas/compartilhar.jpg');
});

test('Voz ocupa a esquerda do quarto andar em frente a Marketing e usa o tour compartilhado', () => {
  const pins = page.match(/<div class="pins">([\s\S]*?)<\/div>/)[1];
  const rooms = matches(pins, /data-enter="([^"]+)"/g);
  assert.deepEqual(rooms, ['voz','marketing','desenvolvimento','vendas','financeiro','atendimento','operacoes','ti']);
  assert.match(pins, /class="pin pin7" href="#sala-voz" data-enter="voz".*?M12 5v14M5 12h14.*?<span>Voz<\/span>/);
  assert.match(pins, /class="pin pin0" href="#sala-marketing"/);
  assert.match(page, /\.pin7,\.pin0\{top:23%\}/);
  assert.deepEqual(matches(page, /\.pin7,\.pin1,\.pin3,\.pin5\{left:([^;}]+)/g), ['-3%','0','1.6%']);
  const dialog = page.match(/<dialog id="tour"[\s\S]*?<\/dialog>/)[0];
  assert.deepEqual(matches(dialog, /<option value="([^"]+)"/g).sort(), rooms.sort());
  assert.match(dialog, /data-approve>Aprovar/);
  assert.match(code(page), /enter\(link.dataset.enter,link\)/);
  assert.match(code(page), /stage.append\(card\)[\s\S]*tour.showModal\(\)/);
  const voice = page.match(/<article id="sala-voz"[\s\S]*?<\/article>/)[0];
  assert.match(text(voice), /Ligação simulada · Transcrição.*Agente:.*Cliente:/);
  assert.match(voice, /data-choice="1">Transferir para humano/);
  assert.match(voice, /data-outcome="0".*registrou automaticamente.*CRM.*WhatsApp/);
  assert.match(voice, /data-outcome="1".*Ligação transferida.*sem alterar a agenda nem enviar mensagem/);
  for (const route of ['voz','agendar']) assert.ok(voice.includes('href="/agentcore/'+route+'/"'));
  assert.doesNotMatch(page, /(?:R|US)\$/i);
});

test('A oferta principal traz os quatro módulos, implantação, limites e três ações', () => {
  const block = page.match(/<section [^>]*id="voz"[^>]*>[\s\S]*?<\/section>/)[0];
  assert.match(block,/Não somos operadora de telefonia nem vendemos PABX/);
  const titles = html => matches(html, /<li><h3>(.*?)<\/h3>/g);
  assert.deepEqual(titles(block), titles(read('agentcore/voz/index.html')));
  assert.equal(titles(block).length,7);
  assert.match(block,/meta do piloto.*30 segundos/);
  assert.match(block,/Recepção 24\/7.*PABX atual/);
  assert.match(block,/Transferência imediata.*humano.*fora do roteiro.*não faz promessas.*clínicas ou jurídicas/);
  assert.match(block,/Antes de gravar.*gravação.*LGPD/);
  assert.deepEqual(matches(block,/href="([^"]+)"/g).sort(),
    ['/agentcore/agendar/','/agentcore/diagnostico/','/agentcore/voz/']);
});

test('Service e FAQPage da oferta identificam a AgentCore e refletem o texto visível', () => {
  for (const html of [page, read('agentcore/voz/index.html')]) {
    assert.match(html,/<title>[^<]*AgentCore[^<]*<\/title>/);
    if (html === page) assert.match(html,/<meta name="description" content="[^"]*piloto supervisionado/i);
    assert.match(html,/Piloto supervisionado · Lista prioritária com demonstração assistida/);
    const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(schema['@context'],'https://schema.org');
    const nodes = schema['@graph'];
    const service = nodes.find(n=>n['@type']==='Service' && n.name==='AgentCore Voz');
    assert.equal(service.url,base+'voz/');
    assert.equal(service.provider['@id'],base+'#agencia');
    assert.match(service.description,/Piloto supervisionado/);
    assert.doesNotMatch(JSON.stringify(schema),/"(?:price|offers|aggregateRating|review)"|(?:R|US)\$|\d+%/i);
    const faq = nodes.find(n=>n['@type']==='FAQPage');
    const visible = matches(html,/<details>([\s\S]*?)<\/details>/g);
    assert.ok(visible.length>0);
    assert.deepEqual(faq.mainEntity,visible.map(item=>({
      '@type':'Question', name:text(item.match(/<summary>(.*?)<\/summary>/)[1]),
      acceptedAnswer:{'@type':'Answer',text:text(item.match(/<p>(.*?)<\/p>/)[1])}
    })));
  }
});

test('Os dois players usam as mesmas cinco falas locais sem autoplay', () => {
  const paths = ['01-saudacao','02-qualificacao','03-acao-crm','04-fechamento','05-transferencia']
    .map(name=>'/agentcore/audio/voz-'+name+'.mp3');
  for (const html of [page,read('agentcore/voz/index.html')]) {
    assert.deepEqual(matches(html,/<audio preload="none" data-src="([^"]+)"/g),paths);
    assert.doesNotMatch(html,/<audio[^>]*autoplay/);
    assert.match(html,/data-sound aria-label="Som da chamada" aria-pressed="true"/);
    assert.match(html,/role="log" aria-live="polite"/);
    assert.ok(html.includes('/agentcore/voz/player.js'));
  }
  assert.doesNotMatch(player,/getUserMedia|speechSynthesis|https?:\/\//);
  assert.match(player,/clip.onplaying/);
  assert.match(player,/clip.onpause = clip.onended = clip.onwaiting/);
  assert.match(player,/if \(muted\) pause\(\)/);
  assert.match(code(page),/function returnCard\(\) \{\s*clearTimeout\(timer\);\s*voice\?\.stop\(\)/);
});

test('AgentCore Voz tem resposta direta, quatro seções, trilha e sete perguntas indexáveis', () => {
  const title = 'AgentCore Voz | Agentes de Voz com IA no Telefone e CRM';
  assert.deepEqual(matches(voicePage, /<title>(.*?)<\/title>/g), [title]);
  for (const tag of ['og:title','twitter:title']) assert.ok(voicePage.includes('="'+tag+'" content="'+title+'"'));
  assert.deepEqual(matches(voicePage, /<h1\b[^>]*>(.*?)<\/h1>/g),
    ['Agentes de voz com IA integrados ao telefone, WhatsApp e CRM que sua empresa já usa']);
  const answer = voicePage.match(/<\/h1>\s*<p[^>]*>(.*?)<\/p>/)[1];
  assert.equal(answer, 'O AgentCore Voz é uma camada de agentes de voz com inteligência artificial que liga e atende clientes pelo telefone sem trocar seu PABX atual. Conectado ao WhatsApp e ao CRM da empresa, ele liga em até 30 segundos para novos leads, confirma agendas, cobra com educação e atende 24 horas sem menu de "digite 1", começando em piloto supervisionado.');
  assert.deepEqual(matches(voicePage, /<h2\b[^>]*>(.*?)<\/h2>/g), [
    'O que o agente de voz faz na prática',
    'Funciona com o PABX, WhatsApp e CRM que você já tem',
    'Como funciona o piloto supervisionado',
    'Perguntas frequentes sobre o AgentCore Voz'
  ]);
  const nodes = JSON.parse(voicePage.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
  assert.equal(nodes.find(n=>n['@type']==='Service').areaServed,'BR');
  assert.deepEqual(nodes.find(n=>n['@type']==='BreadcrumbList').itemListElement, [
    {'@type':'ListItem', position:1, name:'MasterCore', item:'https://mastercore.app/'},
    {'@type':'ListItem', position:2, name:'AgentCore', item:base},
    {'@type':'ListItem', position:3, name:'AgentCore Voz', item:base+'voz/'}
  ]);
  const faq = nodes.find(n=>n['@type']==='FAQPage').mainEntity;
  assert.equal(faq.length,7);
  assert.deepEqual(faq.map(n=>n.name), [
    'O que é o AgentCore Voz?',
    'O AgentCore Voz é uma operadora de telefonia ou substitui o meu PABX?',
    'Em quanto tempo o agente liga para um novo lead?',
    'Quais rotinas de telefone o AgentCore Voz consegue assumir?',
    'Como funciona a integração entre ligação de voz, WhatsApp e CRM?',
    'O agente sabe passar a ligação para um humano quando precisa?',
    'Como contratar e por que o projeto começa com piloto supervisionado?'
  ]);
  assert.equal(read('llms.txt').split(base+'voz/').length-1,1);
});

test('Voz carrega o GA4 do diagnóstico só em produção, sem conversão ou visitas de QA', () => {
  const snippet = voicePage.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.ok(form.includes(snippet.slice(snippet.indexOf('  function gtag'))));
  assert.doesNotMatch(voicePage,/generate_lead|gtag\('event'/);
  for (const [origin,search,live] of [
    ['https://mastercore.app','',true],
    ['https://mastercore.app','?ref=qa-voz',false],
    ['https://mastercore.app','?ref=ac10-voz',false],
    ['http://localhost','',false]
  ]) {
    const scripts = [], window = {};
    runInNewContext(snippet,{location:{origin,search},URLSearchParams,window,
      document:{createElement:()=>({}),head:{append:s=>scripts.push(s)}}});
    assert.equal(scripts.length,live?1:0);
    assert.deepEqual(Array.from(window.dataLayer||[],args=>args[0]),live?['js','config']:[]);
  }
});

test('CTAs de voz mantêm ações secundárias com área de toque e espaçamento no celular', () => {
  const home = page.split('<h3>Limites do atendimento</h3>')[1].split('</section>')[0];
  const intro = voicePage.split('<section aria-labelledby="promessa">')[1].split('</section>')[0];
  for (const block of [home, intro]) {
    const actions = block.match(/<\/p>\s*<div class="voice-actions">([\s\S]*?)<\/div>/)[1];
    const links = [...actions.matchAll(/<a class="([^"]+)" href="([^"]+)">([^<]+)<\/a>/g)];
    const expected = [
      ['btn', '/agentcore/agendar/', 'Agendar conversa'],
      ['btn compact', '/agentcore/diagnostico/', 'Iniciar diagnóstico'],
    ];
    if (block === home) expected.push(['btn compact', '/agentcore/voz/', 'Conhecer o AgentCore Voz']);
    assert.deepEqual(links.map(link => link.slice(1)), expected);
  }
  const css = read('agentcore/base.css');
  const layout = css.match(/\.voice-actions\{([^}]+)\}/)[1];
  assert.match(layout, /display:flex/);
  assert.match(layout, /gap:1\.125rem/);
  assert.match(layout, /margin-top:1\.75rem/);
  assert.match(css, /\.voice-actions \.btn\{[^}]*min-height:max\(44px,/);
  assert.match(css, /@media\(max-width:640px\)\{\s*\.voice-actions\{flex-direction:column\}/);
});
