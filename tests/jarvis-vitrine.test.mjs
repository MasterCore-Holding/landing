import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../jarvis/', import.meta.url));
const html = readFileSync(join(root, 'index.html'), 'utf8');

test('a vitrine não oferece o cockpit', () => {
  assert.ok(!/\sid\s*=\s*(?:"cockpit"|'cockpit'|cockpit(?=[\s>]))/i.test(html), '#cockpit presente');
});

test('a vitrine não oferece ações privadas', () => {
  assert.ok(!/\sdata-action(?=[\s=>])/i.test(html), 'data-action presente');
});

test('nenhum arquivo da vitrine referencia a API privada', () => {
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (statSync(file).isFile()) {
      assert.ok(!readFileSync(file).includes('/jarvis/api/'), name);
    }
  }
});

test('a vitrine não exibe a seção de atalhos', () => {
  assert.ok(!html.includes('class="shortcuts"'), 'class="shortcuts" presente');
  assert.ok(!html.includes('Atalhos'), 'título Atalhos presente');
});

test('o aviso de simulação aparece uma única vez logo após o dashboard', () => {
  const aviso = 'Simulação · Dados fictícios';
  assert.equal(html.split(aviso).length - 1, 1);
  assert.ok(html.includes(`<p class="aviso-demo">${aviso}</p>`), 'aviso fora do parágrafo');
  assert.match(html, /<div class="dashboard">[\s\S]*?<\/div>\s*<p class="aviso-demo">/);
});

test('a vitrine não contém nem referencia jarvis-avatar', () => {
  const encontrados = readdirSync(root, { recursive: true }).filter(name => {
    const file = join(root, name);
    return name.includes('jarvis-avatar') ||
      (statSync(file).isFile() && readFileSync(file).includes('jarvis-avatar'));
  });
  assert.deepEqual(encontrados, []);
});

test('scripts e folhas de estilo locais têm versão na URL', () => {
  const semVersao = [];
  for (const [tag, tipo] of html.matchAll(/<(script|link)\s[^>]*>/gi)) {
    const attrs = Object.fromEntries(
      Array.from(tag.matchAll(/\s(src|href|rel)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi),
        ([, nome, a, b, c]) => [nome.toLowerCase(), a ?? b ?? c])
    );
    const src = tipo.toLowerCase() === 'script' ? attrs.src :
      attrs.rel?.toLowerCase().split(/\s+/).includes('stylesheet') ? attrs.href : undefined;
    if (src === undefined || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(src.trim())) continue;
    const url = new URL(src, 'https://example.test/jarvis/');
    if (!url.search.startsWith('?v=') || !url.searchParams.get('v')?.trim()) semVersao.push(src);
  }
  assert.deepEqual(semVersao, []);
});
