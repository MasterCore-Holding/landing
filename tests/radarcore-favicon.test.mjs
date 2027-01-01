import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const radar = new URL('../radarcore/', import.meta.url);

test('RadarCore tem SVG e fallbacks PNG nas dimensões esperadas', () => {
  const svg = readFileSync(new URL('favicon.svg', radar), 'utf8');
  assert.match(svg, /#9AF3A9/);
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
      '<link rel="icon" type="image/svg+xml" href="/radarcore/favicon.svg?v=1">',
      '<link rel="icon" type="image/png" sizes="32x32" href="/radarcore/favicon-32x32.png?v=1">',
      '<link rel="apple-touch-icon" sizes="180x180" href="/radarcore/apple-touch-icon.png?v=1">',
    ]);
  });
}
