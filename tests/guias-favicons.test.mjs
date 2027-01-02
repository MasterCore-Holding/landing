import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const agent = new URL('agentcore/', root);

test('AgentCore tem SVG e fallbacks PNG nas dimensões esperadas', () => {
  const svg = readFileSync(new URL('favicon.svg', agent), 'utf8');
  assert.match(svg, /viewBox="0 0 48 48"/);
  assert.match(svg, /#ffb765/);
  const logo = readFileSync(new URL('logo.svg', agent), 'utf8');
  assert.ok(svg.includes(logo.match(/<path[^>]* d="([^"]+)"/)[1]));
  assert.match(svg, /#09090B/);
  for (const [file, size] of [['favicon-32x32.png', 32], ['apple-touch-icon.png', 180]]) {
    const png = readFileSync(new URL(file, agent));
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', file);
    assert.equal(png.readUInt32BE(16), size, file);
    assert.equal(png.readUInt32BE(20), size, file);
  }
});

const pages = [
  'agentcore/index.html',
  'agentcore/conteudo/agente-de-voz-ia-vs-ura-telefone/index.html',
  'agentcore/conteudo/confirmacao-de-agenda-e-resgate-de-faltas-por-voz/index.html',
  'agentcore/conteudo/integrar-agente-de-voz-ia-pabx-whatsapp-crm/index.html',
  'agentcore/conteudo/ligacao-em-30-segundos-para-leads/index.html',
  'agentcore/conteudo/qualificacao-de-leads-whatsapp-crm-ia/index.html',
  'conteudo/como-validar-ferramentas-de-ia-sem-modismos/index.html',
  'conteudo/editais-e-desafios-de-inovacao-aberta-com-ia/index.html',
  'conteudo/radar-inteligencia-mercado-ciencia-regulacao/index.html',
];

for (const page of pages) {
  const brand = page.startsWith('agentcore/') ? 'agentcore' : 'radarcore';
  const version = brand === 'radarcore' ? 2 : 1;
  test(`${brand} usa apenas os ícones versionados em ${page}`, () => {
    const html = readFileSync(new URL(page, root), 'utf8');
    const head = html.match(/<head>([\s\S]*?)<\/head>/i)?.[1];
    assert.ok(head);
    assert.deepEqual(head.match(/<link\b[^>]*\brel=["'](?:shortcut icon|icon|apple-touch-icon)["'][^>]*>/gi), [
      `<link rel="icon" type="image/svg+xml" href="/${brand}/favicon.svg?v=${version}">`,
      `<link rel="icon" type="image/png" sizes="32x32" href="/${brand}/favicon-32x32.png?v=${version}">`,
      `<link rel="apple-touch-icon" sizes="180x180" href="/${brand}/apple-touch-icon.png?v=${version}">`,
    ]);
  });
}
