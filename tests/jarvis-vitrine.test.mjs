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
