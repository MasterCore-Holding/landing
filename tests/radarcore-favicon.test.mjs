import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const radar = new URL('../radarcore/', import.meta.url);

test('RadarCore tem SVG e fallbacks PNG nas dimensões esperadas', () => {
  const svg = readFileSync(new URL('favicon.svg', radar), 'utf8');
  assert.match(svg, /stroke="#60A5FA"/);
  assert.match(svg, /fill="#60A5FA"/);
  assert.match(svg, /#02050D/);
  for (const [file, size] of [['favicon-32x32.png', 32], ['apple-touch-icon.png', 180]]) {
    const png = readFileSync(new URL(file, radar));
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', file);
    assert.equal(png.readUInt32BE(16), size, file);
    assert.equal(png.readUInt32BE(20), size, file);
  }
});

for (const page of ['index.html', 'real/index.html']) {
  test(`RadarCore usa apenas os ícones versionados em ${page}`, () => {
    const html = readFileSync(new URL(page, radar), 'utf8');
    const head = html.match(/<head>([\s\S]*?)<\/head>/i)?.[1];
    assert.ok(head);
    assert.deepEqual(head.match(/<link\b[^>]*\brel=["'](?:shortcut icon|icon|apple-touch-icon)["'][^>]*>/gi), [
      '<link rel="icon" type="image/svg+xml" href="/radarcore/favicon.svg?v=2">',
      '<link rel="icon" type="image/png" sizes="32x32" href="/radarcore/favicon-32x32.png?v=2">',
      '<link rel="apple-touch-icon" sizes="180x180" href="/radarcore/apple-touch-icon.png?v=2">',
    ]);
  });
}

test('RadarCore usa azul safira nas referências do grupo', () => {
  assert.match(read('assets/mastercore-v3/site.css'), /--radar:\s*#60A5FA/i);
  assert.match(read('assets/mastercore-v3/sequence.js'), /'96,165,250'\s*\]/);
  assert.match(read('assets/mastercore-v3/catalog.css'), /\.group-list article:nth-child\(4\)\{--color:var\(--radar\)/);
});

test('AgentCore mantém marcas brancas na faixa e no caso interno, com setas laranja', () => {
  const agent = read('agentcore/index.html');
  const base = read('agentcore/base.css');
  assert.doesNotMatch(agent, /#60a5fa|#pesquisa\s+\.stamp/i);
  assert.match(agent, /\.strip a,\.stamp\{[^}]*color:#fff\b/i);
  assert.match(base, /--amber:#ffb765\b/i);
  assert.match(agent, /\.stamp \.i\{[^}]*color:var\(--amber\)/);
  const cards = [...agent.matchAll(/<a class="stamp" href="[^"]+">([\s\S]*?)<\/a>/g)];
  assert.deepEqual(cards.map(([, html]) => html.replace(/<[^>]*>/g, '').trim()), ['PeptiCore', 'RadarCore', 'MasterCore']);
  for (const [, html] of cards) {
    const [logo, arrow] = html.split('</svg>');
    assert.match(logo, /(?:stroke|fill)="currentColor"/);
    assert.match(arrow, /class="i"[^>]*stroke="currentColor"/);
  }
  assert.doesNotMatch(agent, /\.strip a\[href="#pesquisa"\]/);
  const strip = agent.match(/<nav class="wrap strip"[^>]*>([\s\S]*?)<\/nav>/)[1];
  const logo = strip.match(/<a href="#pesquisa">([\s\S]*?)RadarCore<\/a>/)[1];
  assert.match(logo, /stroke="currentColor"/);
  assert.match(logo, /fill="currentColor"/);
  assert.doesNotMatch(strip, /#60A5FA/i);
});

test('Links da RadarCore na TowerCore herdam a cor local', () => {
  const links = read('towercore/index.html').match(/<a [^>]*href="\/radarcore\/"[^>]*>[\s\S]*?<\/a>/g);
  assert.equal(links.length, 2);
  for (const link of links) assert.match(link, /currentColor/);
});
