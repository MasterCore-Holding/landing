import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const id = 'G-V3GXE7T33Q';

for (const file of readdirSync(root, { recursive: true })) {
  if (!/\.html?$/i.test(file)) continue;
  const directory = file.split(sep)[0];
  if (['.git', 'node_modules', 'jarvis', 'workers'].includes(directory)) continue;

  test(`GA4 em /${file}`, () => {
    const html = readFileSync(join(root, file), 'utf8');
    if (directory === 'agentcore') {
      assert.doesNotMatch(html, /googletagmanager|G-V3GXE7T33Q|gtag\s*\(/i);
      return;
    }

    const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '';
    assert.ok(head.includes(`<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script>`));
    assert.ok(head.includes(`gtag('config','${id}');`));
    assert.equal(html.split(id).length - 1, 2);
  });
}
