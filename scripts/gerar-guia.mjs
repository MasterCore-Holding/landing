// Regenerate the static buyer's guide from the same data that agents receive.
// Run node scripts/gerar-guia.mjs when updating the dataset or shared footer.
import {readFileSync,writeFileSync} from 'node:fs';
const file = name=>new URL('../'+name,import.meta.url);
const home=readFileSync(file('index.html'),'utf8');
const data=JSON.parse(readFileSync(file('solucoes.json'),'utf8'));
const safe=string=>string.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const jump=({texto,url},style='under')=>`<a href="${safe(url)}" class="${style}">${safe(texto)}</a>`;
const homeFooter=home.match(/<footer>[\s\S]+?<\/footer>/)[0];
const companyNav=homeFooter.match(/\s*<nav class="ft-companies"[^>]*>[\s\S]+?<\/nav>/)[0];
const companyLinks=[...companyNav.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
if (!data.grupo.length || companyLinks.length!==data.grupo.length || data.grupo.some((g,i)=>{
  const [,url,label]=companyLinks[i];
  const name=label.replace(/<[^>]+>/g,'').trim();
  return name!==g.nome || url.split('?')[0]!==g.url;
})) throw Error('As empresas e os links do guia devem corresponder aos do rodapé.');
// The guide lists the group immediately before the footer. Show those links only once.
const footer=homeFooter.replace(companyNav,'').replaceAll('href="#','href="/#')
  .replace('href="/solucoes/">Guia de soluções','href="/solucoes.json">Catálogo em JSON');
const org=JSON.parse(home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
const routes=data.solucoes.find(s=>s.id==='operacoes').exemplos;
const ids=new Set();
for (const e of routes) {
  if(!/^[a-z][a-z0-9-]*$/.test(e.id) || ids.has(e.id)) throw Error('Identificador inválido ou repetido: '+e.id);
  ids.add(e.id);
  const link=new URL(e.acao.url);
  if(link.origin!=='https://mastercore.app' || link.pathname!=='/agentcore/diagnostico/' ||
    (e.id==='orcamentos' ? link.searchParams.get('processo')!=='vendas' : !['cobranca','atendimento','contabil'].includes(link.searchParams.get('processo'))) ||
    link.searchParams.get('utm_content')!=='v3_guia_'+e.id) throw Error('Verificar diagnóstico de '+e.id);
}
for(const [,id] of home.matchAll(/href="\/solucoes\/#([^"]+)"/g)){
  if(!ids.has(id) && !data.solucoes.some(s=>s.id===id) && id!=='grupo') throw Error('Destino ausente no guia: '+id);
}
const catalog={
 '@context':'https://schema.org','@type':'OfferCatalog',name:org.hasOfferCatalog.name,
 itemListElement:data.solucoes.map(s=>({
   '@type':'Offer',url:s.acao.url,description:s.condicoes,
   itemOffered:{'@type':'Service',name:s.nome,description:s.resumo,
     ...(s.id==='operacoes'?{serviceType:routes.map(e=>e.processo)}:{}),
     provider:{'@type':'Organization',name:s.marca,url:s.url},
     audience:{'@type':'BusinessAudience',audienceType:s.publico}}
 }))
};
const examples={
 '@context':'https://schema.org','@type':'ItemList',name:'Exemplos de pilotos da AgentCore',
 itemListElement:routes.map((e,i)=>({
   '@type':'ListItem',position:i+1,name:e.pergunta,url:'#'+e.id,description:e.entrega,
   item:{'@type':'WebPageElement',name:e.processo,url:'#'+e.id,description:e.entrega,
     potentialAction:{'@type':'ContactAction',name:e.acao.texto,target:e.acao.url}}
 }))
};
const caseLinks=routes.map(e=>`<li><a href="#${e.id}">${safe(e.processo)}</a></li>`).join('\n');
const pilotGuides={
  orcamentos: '<a class="under" href="/agentcore/conteudo/retomada-de-propostas-e-orcamentos/">Guia de retomada de propostas</a>',
  cobranca: '<a class="under" href="/agentcore/conteudo/cobranca-de-vencidos-com-ia/">Guia de cobrança de vencidos com IA</a>'
};
const caseDetails=routes.map(e=>`
    <article class="pilot" id="${e.id}" aria-labelledby="q-${e.id}">
      <p class="category">${safe(e.processo)}</p>
      <h3 id="q-${e.id}">${safe(e.pergunta)}</h3>
      <p>${safe(e.entrega)}</p>
      <dl><dt>Como medir</dt><dd>${safe(e.indicador)}</dd></dl>
      ${jump(e.acao)}${pilotGuides[e.id]?`
      ${pilotGuides[e.id]}`: ''}
    </article>`).join('\n');
const links=data.solucoes.map(s=>`<a href="#${s.id}">${safe(s.nome)}</a>`).join('\n');
const section=(s)=>`
<section id="${s.id}" aria-labelledby="h-${s.id}">
  <p class="category">${safe(s.marca)}</p>
  <h2 id="h-${s.id}">${safe(s.nome)}</h2>
  <p>${safe(s.resumo)}</p>
  <dl>
    <dt>Para quem</dt><dd>${safe(s.publico)}</dd>
    ${s.id==='operacoes'?`<dt>Exemplos de piloto</dt><dd><ul class="pilot-links">${caseLinks}</ul></dd>`:
      `<dt>O que medir</dt><dd>${s.exemplos.map(e=>`<div class="ex"><strong>${safe(e.processo)}</strong> ${safe(e.entrega)}<span>${safe(e.indicador)}</span></div>`).join('')}</dd>`}
    <dt>Condições</dt><dd>${safe(s.condicoes)}</dd>
    <dt>Integrações</dt><dd>${safe(s.integracoes)}</dd>${s.id==='operacoes'?`
    <dt>Outras rotinas</dt><dd>Veja quando a equipe assume a <a href="/agentcore/conteudo/conferencia-de-nota-fiscal-e-pedidos/">conferência de notas fiscais</a>, os <a href="/agentcore/conteudo/chamados-de-acesso-ti-com-ia/">chamados de acesso em TI</a> e o <a href="/agentcore/conteudo/rastreio-de-pedidos-e-entregas/">rastreio de entregas</a>.</dd>`:''}
    <dt>Decisão humana</dt><dd>${safe(s.supervisao)}</dd>
  </dl>${s.id==='parceria'?`
  <p><a class="under" href="/conteudo/venture-studio-aceleradora-ou-incubadora/">Compare venture studio, aceleradora e incubadora</a></p>`:''}
  <div class="acts">${jump(s.acao,'mc-primary')}${jump(s.referencia)}</div>
${s.id==='operacoes'?`  <div class="pilots">${caseDetails}</div>`:''}
</section>`;
const group=data.grupo.map(g=>`
      <article>
        <h3><a href="${safe(g.url)}" aria-label="Conhecer a ${safe(g.nome)}">${safe(g.nome)}<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16 16 4M5 4h11v11" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></a></h3>
        <p>${safe(g.descricao)}</p>
      </article>`).join('\n');
const otherLinks=data.outrasIniciativas.map(g=>`<li>${jump({texto:g.nome,url:g.url})}</li>`).join('\n');
writeFileSync(file('solucoes/index.html'),`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-V3GXE7T33Q"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-V3GXE7T33Q');</script>
<link rel="canonical" href="https://mastercore.app/solucoes/">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Guia de soluções | MasterCore</title>
<meta name="description" content="Compare pilotos de cobrança, qualificação no WhatsApp, retomada de orçamentos e coleta de documentos com agentes de IA. Veja marketing e parcerias.">
<meta property="og:image" content="https://mastercore.app/assets/mastercore-v3/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://mastercore.app/assets/mastercore-v3/og-image.png">
<link rel="icon" href="/assets/mastercore-v3/logo.svg" type="image/svg+xml">
<link rel="alternate" type="application/json" href="/solucoes.json" title="Catálogo de soluções da MasterCore">
<link rel="stylesheet" href="/assets/mastercore-v3/site.css">
<link rel="stylesheet" href="/assets/mastercore-v3/hero.css">
<link rel="stylesheet" href="/assets/mastercore-v3/catalog.css">
<script type="application/ld+json">${JSON.stringify(catalog).replaceAll('<','\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify(examples).replaceAll('<','\\u003c')}</script>
</head>
<body>
<header class="block">
<a class="brand" href="/"><img src="/assets/mastercore-v3/logo.svg" alt="" width="36" height="36">MasterCore</a>
<a class="under" href="/#ofertas">Voltar às ofertas</a>
</header>
<main class="block">
<div class="cover">
  <h1>Guia de soluções</h1>
  <p>Compare o que os agentes assumem, como medir o resultado e quando sua equipe precisa decidir.</p>
</div>
<div class="guide">
  <nav aria-label="Soluções">
    ${links}
    <a href="#grupo">Iniciativas do grupo</a>
    <a class="under" href="/solucoes.json">Catálogo em JSON</a>
  </nav>
  <div class="entries">
    ${data.solucoes.map(section).join('\n')}
    <section id="grupo" aria-labelledby="h-grupo">
     <p class="category">MasterCore</p>
     <h2 id="h-grupo">Iniciativas do grupo</h2>
     <div class="group-list">${group}
     </div>
     <div class="group-more">
       <h3>Outras iniciativas e parcerias</h3>
       <ul>${otherLinks}</ul>
     </div>
    </section>
    <p class="update">Atualizado em <time datetime="${data.atualizado}">${data.atualizado.split('-').reverse().join('/')}</time></p>
  </div>
</div>
</main>
${footer}
</body>
</html>
`);

