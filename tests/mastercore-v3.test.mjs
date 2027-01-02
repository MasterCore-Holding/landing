import { runInNewContext } from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFileSync(join(root, file), 'utf8');
const home = read('index.html');
const guide = read('solucoes/index.html');
const catalog = JSON.parse(read('solucoes.json'));
const sitemap = Array.from(read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1]);
const matches = (text, pattern) => Array.from(text.matchAll(pattern), m=>m[1]);
const links = text => matches(text, /<a\b[^>]*?\bhref="([^"]+)"/g).map(x=>x.replaceAll('&amp;', '&'));
const withoutQuery = href => href.split('?')[0];

test('O menu, o rodapé e o catálogo mantêm a mesma ordem de empresas', () => {
  const names = catalog.grupo.map(entry=>entry.nome);
  const nav = home.match(/<nav class="ft-companies"[\s\S]*?<\/nav>/)?.[0];
  const tabs = home.match(/<div class="companies"[\s\S]*?<\/div>/g);
  assert.equal(tabs?.length,1);
  assert.doesNotMatch(home,/class="mc-family"/);
  assert.deepEqual(matches(tabs[0],/<\/svg>([^<]+)<\/button>/g),names);
  assert.deepEqual(links(nav).map(withoutQuery), catalog.grupo.map(e=>e.url));
  const group = guide.match(/<section id="grupo"[\s\S]*?<\/section>/)[0];
  assert.deepEqual(links(group), [...catalog.grupo,...catalog.outrasIniciativas].map(e=>e.url));
  assert.equal(new Set(links(group)).size,links(group).length);
});

test('Os rodapés mantêm todos os artigos do sitemap exceto os oito guias de janeiro', () => {
  const outsideFooters = [
    'agentcore/conteudo/agente-de-voz-ia-vs-ura-telefone/',
    'agentcore/conteudo/ligacao-em-30-segundos-para-leads/',
    'agentcore/conteudo/confirmacao-de-agenda-e-resgate-de-faltas-por-voz/',
    'agentcore/conteudo/integrar-agente-de-voz-ia-pabx-whatsapp-crm/',
    'agentcore/conteudo/qualificacao-de-leads-whatsapp-crm-ia/',
    'conteudo/como-validar-ferramentas-de-ia-sem-modismos/',
    'conteudo/radar-inteligencia-mercado-ciencia-regulacao/',
    'conteudo/editais-e-desafios-de-inovacao-aberta-com-ia/',
  ].map(path => 'https://mastercore.app/' + path);
  const posts = sitemap.filter(u=>u.includes('/conteudo/')).sort();
  assert.equal(sitemap.filter(u=>u==='https://mastercore.app/solucoes/').length,1);
  assert.ok(posts.length >= 12 + outsideFooters.length);
  assert.equal(new Set(posts).size, posts.length);
  for (const page of [home,guide]) {
    const footer = page.match(/<footer>[\s\S]*?<\/footer>/)[0];
    const linked = links(footer).filter(u=>u.includes('/conteudo/'));
    assert.deepEqual([...linked, ...outsideFooters].sort(), posts);
  }
});

test('Links internos, âncoras, imagens, fontes e scripts da V3', () => {
  for (const [page,base] of [[home,'https://mastercore.app/'],[guide,'https://mastercore.app/solucoes/']]) {
    const ids = matches(page,/\sid="([^"]+)"/g);
    assert.equal(new Set(ids).size,ids.length);
    assert.equal(page.match(/<link rel="canonical" href="([^"]+)"/)?.[1],base);
    for (const ld of matches(page,/<script type="application\/ld\+json">([\s\S]+?)<\/script>/g)) JSON.parse(ld);
    for (const href of matches(page,/\s(?:href|src|poster)="([^"]+)"/g)) {
      const url = new URL(href.replaceAll('&amp;', '&'), base);
      if (url.origin!=='https://mastercore.app') continue;
      const filename = decodeURIComponent(url.pathname).replace(/^\//,'');
      const file = filename===''||filename.endsWith('/') ? filename+'index.html' : filename;
      const resolved = existsSync(join(root,file)) ? file : file+'/index.html';
      assert.ok(existsSync(join(root,resolved)),href);
      if (url.hash) assert.ok(read(resolved).includes('id="'+url.hash.slice(1)+'"'),href);
    }
  }
  for (let i=0; i<12; i++) assert.ok(existsSync(join(root,'assets/mastercore-v3/core-'+i+'.webp')));
});

test('Os pilotos chegam ao formulário correto com parâmetros e identificadores preservados', () => {
  const pilots=catalog.solucoes.find(x=>x.id==='operacoes').exemplos;
  const form=read('agentcore/diagnostico/index.html');
  assert.ok(pilots.length>=6);
  for(const {id,acao} of pilots){
    const destination=new URL(acao.url);
    assert.equal(destination.origin+destination.pathname,'https://mastercore.app/agentcore/diagnostico/');
    assert.equal(destination.searchParams.get('utm_content'),'v3_guia_'+id);
    assert.ok(form.includes(destination.searchParams.get('processo')+':'));
    assert.ok(guide.includes('id="'+id+'"'));
    assert.ok(links(guide).includes(acao.url));
  }
});

test('Filme institucional com 35 segundos, reprodução sob demanda e transcrição', () => {
  assert.equal((home.match(/data-movie /g) ?? []).length,2);
  assert.equal((home.match(/Assistir ao filme da MasterCore, 35 segundos/g) ?? []).length,2);
  assert.match(home, /Filme MasterCore<span>0:35<\/span>/);
  assert.match(home, /id="roteiro-filme">E se sua empresa fosse operada/);
  const player = home.match(/<video [^>]+>/)?.[0] ?? '';
  assert.match(player, /controls playsinline preload="none"/);
  assert.doesNotMatch(player, /autoplay/);
  assert.match(player, /aria-describedby="roteiro-filme"/);
  const src = player.match(/src="([^"]+)"/)[1];
  const mp4 = readFileSync(join(root,withoutQuery(src)));
  const boxes = {};
  for (let i=0;i<mp4.length;) {
    const size = mp4.readUInt32BE(i);
    assert.ok(size>=8 && i+size<=mp4.length);
    const name=mp4.toString('ascii',i+4,i+8);
    boxes[name]=i;
    i+=size;
  }
  assert.equal(boxes.ftyp,0);
  assert.ok(boxes.moov < boxes.mdat,'Os metadados devem preceder os dados para reprodução progressiva');
  const movie = mp4.subarray(boxes.moov,boxes.mdat);
  assert.equal(movie.toString('ascii',12,16),'mvhd');
  assert.equal(movie[16],0);
  assert.ok(Math.abs(movie.readUInt32BE(32)/movie.readUInt32BE(28)-35)<.05);
  assert.ok(movie.includes('avc1') && movie.includes('mp4a'));
  assert.match(read('assets/mastercore-v3/site.css'),/#movie video\s*\{[^}]*aspect-ratio:16\/9/);
});

test('O sitemap exclui TowerCore e a cópia antiga da home', () => {
  for (const url of sitemap) {
    assert.doesNotMatch(new URL(url).pathname, /^\/(towercore|public)\/?$/);
  }
});

test('As páginas têm uma única canônica e a cópia antiga aponta para a home', () => {
  for (const path of ['cybersecurity', 'dais', 'dais/sentinela', 'stylecore', 'public']) {
    const head = read(path + '/index.html').split('</head>')[0];
    const canonical = path === 'public' ? '/' : '/' + path + '/';
    assert.deepEqual(matches(head, /<link rel="canonical" href="([^"]+)"/g),
      ['https://mastercore.app' + canonical], path);
    if (path === 'public') assert.match(head, /<meta name="robots" content="noindex, follow">/);
  }
});

test('A home compartilha o mesmo PNG de 1200 × 630 no Open Graph e no Twitter', () => {
  const head = home.split('</head>')[0];
  const file = 'assets/mastercore-v3/og-image.png';
  for (const tag of ['property="og:image"', 'name="twitter:image"']) {
    assert.ok(head.includes(`<meta ${tag} content="https://mastercore.app/${file}">`), tag);
  }
  assert.match(head, /<meta property="og:image:width" content="1200">/);
  assert.match(head, /<meta property="og:image:height" content="630">/);
  const png = readFileSync(join(root, file));
  assert.equal(png.toString('hex', 0, 16), '89504e470d0a1a0a0000000d49484452');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});

test('Os cards usam barra final antes dos parâmetros de campanha', () => {
  const urls = links(home);
  for (const path of ['cybersecurity', 'longevcore']) {
    const base = 'https://mastercore.app/' + path;
    assert.ok(urls.some(url => url.startsWith(base + '/?utm_source=')), path);
    assert.ok(!urls.some(url => url.startsWith(base + '?')), path);
  }
});

test('O scroll da home depende da viewport e da pausa manual, inclusive com movimento reduzido', () => {
  const journey = read('assets/mastercore-v3/journey.js');
  const core = read('assets/mastercore-v3/core.js');
  assert.match(journey, /const allow = matchMedia\('\(min-height: 540px\) and \(min-width:320px\), \(min-width:761px\) and \(min-height:369px\)'\)/);
  assert.match(core, /function createSequence\([^)]*\)\s*\{[^}]*draw\(progress, angle, spread, shade, paused, zoom\(\)\)/);
  for (const asset of ['hero.css', 'core.js', 'journey.js']) {
    const url = home.split('/assets/mastercore-v3/' + asset)[1];
    assert.match(url, /^\?v=[\w.-]+"/);
  }
});

test('Home mantém o fallback e separa a campanha externa do CTA durante a sessão', () => {
  const script = matches(home, /<script>([\s\S]*?)<\/script>/g).find(s=>s.includes('mc_inbound_attribution'));
  const original = links(home).filter(h=>h.startsWith('https://'));
  const memory = new Map();
  const sessionStorage = {getItem:k=>memory.get(k), setItem:(k,v)=>memory.set(k,v)};
  function visit(search, referrer='') {
    const anchors = original.map(href=>({href}));
    runInNewContext(script,{URL,URLSearchParams,location:{search},sessionStorage,
      document:{referrer,querySelectorAll:()=>anchors}});
    return anchors.map(a=>a.href);
  }
  for (const referrer of ['', 'https://mastercore.app/', 'https://blog.mastercore.app/', 'ftp://example.org/', 'inválido']) {
    assert.deepEqual(visit('',referrer),original);
    assert.equal(memory.size,0);
  }
  for (const [host,medium] of [['google.com.br','organic'],['instagram.com','referral']]) {
    memory.clear();
    const result = visit('', 'https://WWW.'+host+'/post?ignorar=1');
    const footer = result.find(h=>h.includes('cta=v3_rodape'));
    assert.deepEqual(Object.fromEntries(new URL(footer).searchParams),{
      cta:'v3_rodape',cta_campaign:'mini_diagnostico',utm_source:host,utm_medium:medium
    });
    assert.deepEqual(visit('', 'https://bing.com/'),result);
  }
  const input = {utm_source:'teste',utm_medium:'cpc',utm_campaign:'a & b',utm_content:'x',
    utm_term:'café',gclid:'g+1',fbclid:'f2',origem:'portal',ref:'site',utm_id:'123'};
  const first = visit('?' + new URLSearchParams(input) + '&ignorar=1');
  assert.deepEqual(visit(''),first);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(memory.get('mc_inbound_attribution'))),input);
  const partial = visit('?fbclid=novo');
  assert.deepEqual(visit(''),partial);
  let count = 0;
  original.forEach((href,i)=>{
    const before = new URL(href);
    if (!/^https:\/\/(?:mastercore\.app\/(?:agentcore(?:\/diagnostico)?|qualificacao)|enginecore\.app\/qualificacao)\/$/.test(withoutQuery(href))) {
      assert.equal(first[i],href);
      return;
    }
    count++;
    const detail = before.search ? {cta:before.searchParams.get('utm_content'),cta_campaign:before.searchParams.get('utm_campaign')} : {};
    for (const [result,expected] of [[first,input],[partial,{fbclid:'novo'}]]) {
      assert.equal(new URL(result[i]).hash,before.hash);
      assert.equal(withoutQuery(result[i]),withoutQuery(href));
      assert.deepEqual(Object.fromEntries(new URL(result[i]).searchParams),{...detail,...expected});
    }
  });
  assert.equal(count,11);
});

test('A marca antiga da MasterCore não existe nos assets nem nas páginas', () => {
  const antigos = [
    'Logo_MasterCore.png',
    'assets/brand/mastercore-logo-canonical.png',
    'assets/brand/logo-mastercore-avatar-512.png',
  ];
  for (const file of antigos) assert.ok(!existsSync(join(root, file)), file);
  for (const file of readdirSync(root, { recursive: true })) {
    if (/\.html?$/i.test(file)) {
      assert.doesNotMatch(read(file), /Logo_MasterCore\.png|mastercore-logo-canonical\.png|logo-mastercore-avatar-512\.png/i, file);
    }
  }
});

test('A raiz fornece ICO em três tamanhos e o ícone oficial da Apple', () => {
  const ico = readFileSync(join(root, 'favicon.ico'));
  assert.deepEqual([...ico.subarray(0, 6)], [0, 0, 1, 0, 3, 0]);
  const sizes = [6, 22, 38].map(offset => [ico[offset], ico[offset + 1]]);
  assert.deepEqual(sizes.sort(), [[16, 16], [32, 32], [48, 48]]);
  assert.deepEqual(readFileSync(join(root, 'apple-touch-icon.png')),
    readFileSync(join(root, 'assets/brand/favicon-mastercore-180.png')));
});

test('A home e as páginas secundárias da MasterCore declaram os ícones', () => {
  const ico = '<link rel="icon" href="/favicon.ico" sizes="48x48">';
  assert.ok(home.includes(ico));
  const pages = ['cybersecurity', 'dais', 'stylecore', 'longevcore', 'tradcore',
    'agendar', 'oauth', 'public'].map(dir => dir + '/index.html');
  for (const file of [...pages, 'MasterCore — Venture Studio.html']) {
    const head = read(file).split('</head>')[0];
    assert.ok(head.includes(ico), file);
    for (const href of ['/assets/brand/favicon-mastercore-32.png',
      '/assets/brand/favicon-mastercore-512.png', '/apple-touch-icon.png']) {
      assert.ok(head.includes('href="' + href + '"'), file + ' ' + href);
    }
  }
});
