import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('aviso de privacidade institucional e link de desativação', () => {
  const html = readFileSync(join(root, 'privacidade/index.html'), 'utf8');
  for (const text of ['Aviso de privacidade', 'Cookies e medição', 'privacidade@mastercore.app',
    'https://tools.google.com/dlpage/gaoptout', 'art. 33']) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /contato@mastercore\.app|pepticore/i);
});

test('sitemap inclui o aviso de privacidade', () => {
  const xml = readFileSync(join(root, 'sitemap.xml'), 'utf8');
  assert.ok(xml.includes('<loc>https://mastercore.app/privacidade/</loc>'));
});

test('cada rodapé público aponta para o aviso de privacidade', () => {
  for (const file of readdirSync(root, { recursive: true })) {
    if (!/\.html?$/i.test(file) || file === 'agentcore.html') continue;
    if (['.git', 'node_modules', 'agentcore', 'oauth', 'jarvis', 'workers'].includes(file.split(sep)[0])) continue;

    const html = readFileSync(join(root, file), 'utf8');
    const footers = /<footer\b[^>]*>[\s\S]*?<\/footer>|<(div|p) class="(?:foot|disc)">[\s\S]*?<\/\1>/gi;
    for (const [footer] of html.matchAll(footers)) {
      assert.match(footer, /<a\b[^>]*\shref=["']\/privacidade\/["'][^>]*>\s*Privacidade\s*<\/a>/i, file);
    }
  }
});
