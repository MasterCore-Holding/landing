import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const origin = 'https://mastercore.app';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const page = route => read(route + 'index.html');
const articles = readdirSync(new URL('../agentcore/conteudo/', import.meta.url))
  .map(slug => 'agentcore/conteudo/' + slug + '/');
const wave = [
  'agentcore/conteudo/retomada-de-propostas-e-orcamentos/',
  'agentcore/conteudo/conferencia-de-nota-fiscal-e-pedidos/',
  'agentcore/conteudo/chamados-de-acesso-ti-com-ia/',
  'agentcore/conteudo/rastreio-de-pedidos-e-entregas/',
  'conteudo/venture-studio-aceleradora-ou-incubadora/',
];
const master = [wave[4], 'solucoes/', 'qualificacao/', 'conteudo/venture-studio-ia-brasil/'];
const agent = ['agentcore/atendimento/', 'agentcore/voz/', ...articles];

function asset(url) {
  assert.equal(new URL(url).origin, origin);
  assert.ok(statSync(new URL('..' + new URL(url).pathname, import.meta.url)).isFile());
}

function meta(html, key) {
  const tags = html.match(/<meta\b[^>]*>/gi).filter(tag => tag.includes('="' + key + '"'));
  assert.equal(tags.length, 1, key);
  return tags[0].match(/content="([^"]+)"/)[1];
}

test('llms.txt cobre as duas marcas e só aponta para páginas locais', () => {
  assert.ok(articles.length >= 6);
  const doc = read('llms.txt');
  assert.match(doc, /^# MasterCore\s/);
  const [first, second] = doc.split(/^## AgentCore$/m);
  for (const [section, routes] of [[first, ['', ...master]], [second, ['agentcore/', 'agentcore/diagnostico/', ...agent]]]) {
    for (const route of routes) assert.ok(section.includes('](' + origin + '/' + route + ')'), route);
  }
  for (const [, link] of doc.matchAll(/\]\(([^)]+)\)/g)) {
    const url = new URL(link);
    assert.equal(url.origin, origin);
    assert.match(page(url.pathname.slice(1)), /<title>/i, link);
  }
});


for (const route of [...master, ...agent]) {
  test('Compartilhamento em /' + route, () => {
    const html = page(route);
    const image = meta(html, 'og:image');
    asset(image);
    // As suítes das duas marcas conferem as dimensões nos próprios arquivos.
    const share = route.startsWith('agentcore/') ? '/agentcore/cenas/compartilhar.jpg' : '/assets/mastercore-v3/og-image.png';
    assert.equal(image, origin + share);
    assert.equal(meta(html, 'og:image:width'), '1200');
    assert.equal(meta(html, 'og:image:height'), '630');
    assert.equal(meta(html, 'twitter:card'), 'summary_large_image');
    assert.equal(meta(html, 'twitter:image'), image);
  });
}

const officialProfiles = {
  MasterCore: [
    'https://www.instagram.com/mastercore.app/',
    'https://www.facebook.com/1514354908424756',
    'https://www.threads.com/@mastercore.app',
    'https://www.tiktok.com/@grupomastercore',
    'https://www.youtube.com/channel/UCXPDMjn-MBxcylVZZE0Tb_w',
    'https://x.com/GrupoMasterCore',
  ],
  AgentCore: [
    'https://www.instagram.com/agentcore.app/',
    'https://www.facebook.com/1552542907937881',
    'https://www.threads.com/@agentcore.app',
    'https://www.tiktok.com/@agentcore.app',
    'https://www.youtube.com/channel/UC9qkO0D5jjg-rsXte0RVr5g',
    'https://x.com/agentcore_app',
  ],
};

for (const [route, name] of [['', 'MasterCore'], ['agentcore/', 'AgentCore']]) {
  test('Dados estruturados de ' + name, () => {
    const schema = JSON.parse(page(route).match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    const nodes = schema['@graph'] ?? [schema];
    const org = nodes.find(item => item['@type'] === 'Organization' && item.name === name);
    asset(org.logo);
    assert.deepEqual(org.sameAs, officialProfiles[name]);
    if (route) assert.equal(org['@id'], origin + '/agentcore/#agencia');
    if (route) assert.equal(nodes.find(item => item['@type'] === 'Service').areaServed, 'BR');
  });
}

test('Descrição de soluções tem até 155 caracteres', () => {
  assert.ok(meta(page('solucoes/'), 'description').length <= 155);
});

for (const route of ['qualificacao/', 'agentcore/diagnostico/']) {
  test('Título único em /' + route, () => {
    assert.equal(page(route).match(/<h1\b/gi)?.length, 1);
  });
}

test('StyleCore sem redirecionamento', () => {
  assert.match(page(''), /href="https:\/\/mastercore\.app\/stylecore\/"/);
  assert.doesNotMatch(page(''), /href="(?:https:\/\/mastercore\.app)?\/stylecore"/);
});

const guides = [
  ...wave,
  'agentcore/conteudo/cobranca-de-vencidos-com-ia/',
  'agentcore/conteudo/automacao-escritorio-contabil-ia/',
  'agentcore/conteudo/montar-agente-ia-sozinho-ou-pronto/',
  'conteudo/venture-studio-ia-brasil/',
];
const support = 'agentcore/atendimento/';
const inactive = 'agentcore/conteudo/mensagens-recuperar-clientes-inativos/';
const words = html => html.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).length;
const schemas = html => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
  .map(match => JSON.parse(match[1]));

for (const route of [...guides, support, inactive, 'solucoes/']) {
  test('Título, oferta, sitemap e destinos internos em /' + route, () => {
    const html = page(route);
    const canonical = origin + '/' + route;
    assert.equal(html.match(/<h1\b/gi)?.length, 1);
    assert.doesNotMatch(html, /\b14\s+dias\b/i);
    assert.ok(read('sitemap.xml').includes('<loc>' + canonical + '</loc><lastmod>2026-12-19</lastmod>'));
    for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
      const url = new URL(href.replaceAll('&amp;', '&'), canonical);
      if (url.origin !== origin) continue;
      const file = url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '');
      const target = read(file);
      if (url.hash) assert.ok(target.includes('id="' + decodeURIComponent(url.hash.slice(1)) + '"'), href);
    }
  });
}

for (const route of [...guides, support, inactive]) {
  test('Trilha, artigo e FAQ visível em /' + route, () => {
    const html = page(route);
    const data = schemas(html);
    const trail = data.find(item => item['@type'] === 'BreadcrumbList').itemListElement;
    assert.equal(trail.at(-1).item, origin + '/' + route);
    if (route !== support) {
      assert.equal(data.find(item => item['@type'] === 'Article').dateModified, '2026-12-19');
    }
    const faq = html.split('<h2>Perguntas frequentes</h2>')[1].split(/<\/(?:article|section)>/)[0];
    const visible = [...faq.matchAll(/<h3>(.*?)<\/h3>\s*<p>(.*?)<\/p>/gs)].map(([, name, text]) => ({
      '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text },
    }));
    assert.equal(visible.length, route === support ? 3 : route === inactive ? 5 : 6);
    assert.deepEqual(data.find(item => item['@type'] === 'FAQPage').mainEntity, visible);
    if (guides.includes(route)) {
      const article = html.match(/<article>(.*?)<\/article>/s)[1];
      assert.ok(words(article) >= 1200 && words(article) <= 1600);
      const answer = article.split('<h2>')[0].match(/<blockquote>(.*?)<\/blockquote>/s)[1];
      assert.ok(words(answer) >= 40 && words(answer) <= 60);
      assert.match(article, /<table>/);
      assert.match(article, /<h2>Checklist[^<]*<\/h2>\s*<ul>/);
    }
  });
}

test('Piloto de reativação, diagnóstico de atendimento e retomada de orçamentos', () => {
  assert.match(meta(page(inactive), 'description'), /piloto de 30 dias/);
  assert.match(page(inactive), /implantação e parcela variável por êxito ou processo concluído/);
  const main = page(support).match(/<main>(.*?)<\/main>/s)[1];
  assert.ok(words(main) >= 600 && words(main) <= 800);
  assert.doesNotMatch(main, /15 minutos/);
  assert.match(main, /cerca de 2 minutos/);
  assert.match(main, /\?processo=atendimento">Iniciar mini-diagnóstico/);
  const solutions = page('solucoes/');
  const target = schemas(solutions).find(item => item['@type'] === 'ItemList')
    .itemListElement.find(entry => entry.url === '#orcamentos').item.potentialAction.target;
  assert.equal(new URL(target).searchParams.get('processo'), 'vendas');
  assert.ok(solutions.includes('href="' + target.replaceAll('&', '&amp;') + '"'));
});

test('Onda 1 tem entradas contextuais, CTAs e destinos HTTP 200 para Googlebot', async t => {
  const server = createServer((request, response) => {
    try {
      const path = new URL(request.url, origin).pathname.slice(1);
      response.end(page(path));
    } catch {
      response.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const local = 'http://127.0.0.1:' + server.address().port;
  const targets = new Set();
  const processes = ['vendas', 'operacoes', 'ti', 'atendimento'];
  const solutions = page('solucoes/').split('<footer>')[0];

  for (const [index, route] of wave.entries()) {
    const html = page(route);
    const canonical = origin + '/' + route;
    const article = schemas(html).find(item => item['@type'] === 'Article');
    assert.equal(article.datePublished, '2026-12-19');
    assert.equal(article.mainEntityOfPage['@id'], canonical);
    assert.equal(article.description, meta(html, 'description'));
    assert.ok(html.includes('<link rel="canonical" href="' + canonical + '">'));
    assert.ok(html.includes('<title>' + meta(html, 'og:title') + '</title>'));
    const action = processes[index] ? '/agentcore/diagnostico/?processo=' + processes[index] : '/qualificacao/';
    assert.ok(html.includes('class="btn" href="' + origin + action + '"'));
    assert.ok(solutions.includes('href="/' + route + '"'), route);
    if (processes[index]) assert.ok(page('agentcore/').split('<footer>')[1].includes(canonical));
    targets.add('/' + route);
    for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
      const url = new URL(href, canonical);
      if (url.origin === origin) targets.add(url.pathname + url.search);
    }
  }
  for (const [source, destination] of [
    ['agentcore/conteudo/automacao-escritorio-contabil-ia/', wave[1]],
    [support, wave[3]],
    ['conteudo/venture-studio-ia-brasil/', wave[4]],
  ]) assert.ok(page(source).includes('href="/' + destination + '"'), source);

  for (const target of targets) {
    const response = await fetch(local + target, { headers: { 'User-Agent': 'Googlebot' }, redirect: 'manual' });
    assert.equal(response.status, 200, target);
    assert.match(await response.text(), /<title>.+<\/title>/i, target);
  }
});

for (const [route, title] of Object.entries({
  'agentcore/': 'AgentCore | Agência de agentes de IA para empresas',
  'agentcore/voz/': 'AgentCore Voz | Agentes de Voz com IA no Telefone e CRM',
  'agentcore/agendar/': 'AgentCore | Conversa de Diagnóstico (15 min)',
  'radarcore/': 'RadarCore | Inteligência de IA, Ciência e Mercado',
})) {
  test('Título exato e único em /' + route, () => {
    const head = page(route).split('</head>')[0];
    assert.deepEqual(head.match(/<title>[^<]*<\/title>/g), ['<title>' + title + '</title>']);
  });
}

const agency = origin + '/agentcore/';
for (const [path, label] of [['', null], ['voz/', 'AgentCore Voz'], ['diagnostico/', 'Diagnóstico']]) {
  const route = 'agentcore/' + path;
  const url = agency + path;
  const head = page(route).split('</head>')[0];
  const title = head.match(/<title>(.*?)<\/title>/)[1];
  const description = meta(head, 'description');

  test('Robots, Open Graph e Twitter em /' + route, () => {
    const image = agency + 'cenas/compartilhar.jpg';
    const expected = {
      robots: 'index, follow',
      'og:type': 'website', 'og:locale': 'pt_BR', 'og:url': url,
      'og:site_name': path === 'voz/' ? 'AgentCore · MasterCore' : 'AgentCore',
      'og:title': title, 'og:description': description, 'og:image': image,
      'og:image:width': '1200', 'og:image:height': '630',
      'twitter:card': 'summary_large_image', 'twitter:title': title,
      'twitter:description': description, 'twitter:image': image,
    };
    for (const [key, value] of Object.entries(expected)) assert.equal(meta(head, key), value, key);
  });

  test('WebPage, organização e breadcrumbs em /' + route, () => {
    const schema = JSON.parse(head.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.equal(schema['@context'], 'https://schema.org');
    const node = type => {
      const found = schema['@graph'].filter(item => item['@type'] === type);
      assert.equal(found.length, 1, type);
      return found[0];
    };
    const web = node('WebPage');
    assert.equal(web.url, url);
    assert.equal(web.name, title);
    assert.equal(web.description, description);
    assert.equal(web.inLanguage, 'pt-BR');
    if (path) {
      assert.equal(web['@id'], url + '#webpage');
      assert.deepEqual(web.publisher, { '@id': agency + '#agencia' });
      assert.deepEqual(web.isPartOf, { '@type': 'WebSite', name: 'MasterCore', url: origin + '/' });
      assert.equal(web.datePublished, '2027-01-01');
    }
    if (path || 'dateModified' in web) assert.equal(web.dateModified, '2027-01-01');
    if (path === 'voz/') {
      assert.equal(node('Service')['@id'], url + '#servico');
      assert.deepEqual(web.about, { '@id': node('Service')['@id'] });
      assert.deepEqual(node('Organization').sameAs, officialProfiles.AgentCore);
      assert.equal(node('Organization')['@id'], web.publisher['@id']);
    }
    const trail = node('BreadcrumbList');
    if (!path) assert.equal(trail['@id'], url + '#breadcrumb');
    const steps = [['MasterCore', origin + '/'], ['AgentCore', agency]];
    if (label) steps.push([label, url]);
    assert.deepEqual(trail.itemListElement, steps.map(([name, item], i) =>
      ({ '@type': 'ListItem', position: i + 1, name, item })));
  });
}

test('Sitemap atualiza as três páginas da AgentCore', () => {
  const entries = read('sitemap.xml').match(/<url>.*?<\/url>/gs);
  for (const path of ['', 'voz/', 'diagnostico/']) {
    const found = entries.filter(entry => entry.includes('<loc>' + agency + path + '</loc>'));
    assert.equal(found.length, 1, path);
    assert.deepEqual(found[0].match(/<lastmod>.*?<\/lastmod>/g), ['<lastmod>2027-01-01</lastmod>']);
  }
});
