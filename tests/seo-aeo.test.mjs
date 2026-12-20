import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const origin = 'https://mastercore.app';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const page = route => read(route + 'index.html');
const articles = readdirSync(new URL('../agentcore/conteudo/', import.meta.url))
  .map(slug => 'agentcore/conteudo/' + slug + '/');
const master = ['solucoes/', 'qualificacao/', 'conteudo/venture-studio-ia-brasil/'];
const agent = ['agentcore/atendimento/', ...articles];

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
    assert.equal(meta(html, 'og:image:width'), '1200');
    assert.equal(meta(html, 'og:image:height'), '630');
    assert.equal(meta(html, 'twitter:card'), 'summary_large_image');
    assert.equal(meta(html, 'twitter:image'), image);
  });
}

for (const [route, name] of [['', 'MasterCore'], ['agentcore/', 'AgentCore']]) {
  test('Dados estruturados de ' + name, () => {
    const schema = JSON.parse(page(route).match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    const nodes = schema['@graph'] ?? [schema];
    const org = nodes.find(item => item['@type'] === 'Organization' && item.name === name);
    asset(org.logo);
    assert.deepEqual(org.sameAs, [], 'Nenhum perfil oficial confirmado');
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
