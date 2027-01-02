import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const id = 'G-V3GXE7T33Q';

const voiceGuides = new Set([
  'agente-de-voz-ia-vs-ura-telefone',
  'ligacao-em-30-segundos-para-leads',
  'confirmacao-de-agenda-e-resgate-de-faltas-por-voz',
  'integrar-agente-de-voz-ia-pabx-whatsapp-crm',
  'qualificacao-de-leads-whatsapp-crm-ia',
].map(slug => join('agentcore', 'conteudo', slug, 'index.html')));

for (const file of readdirSync(root, { recursive: true })) {
  if (!/\.html?$/i.test(file)) continue;
  const directory = file.split(sep)[0];
  if (['.git', 'node_modules', 'jarvis', 'workers'].includes(directory)) continue;

  test(`GA4 em /${file}`, () => {
    const html = readFileSync(join(root, file), 'utf8');
    const diagnostic = file === join('agentcore', 'diagnostico', 'index.html');
    const voice = file === join('agentcore', 'voz', 'index.html');
    const home = file === join('agentcore', 'index.html');
    if ((directory === 'agentcore' && !home && !diagnostic && !voice && !voiceGuides.has(file)) || file === 'agentcore.html' || directory === 'oauth') {
      assert.doesNotMatch(html, /googletagmanager|G-V3GXE7T33Q|gtag/i);
      return;
    }

    const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '';
    if (home || diagnostic || voice) {
      assert.ok(head.includes("if (liveDiagnosticVisit && !testVisit) {"));
      assert.ok(head.includes("analytics.async = true;"));
      assert.ok(head.includes(`analytics.src = 'https://www.googletagmanager.com/gtag/js?id=${id}'`));
      assert.ok(head.includes(`gtag('config','${id}');`));
      assert.equal(html.split(id).length - 1, 2);
      return;
    }
    assert.ok(head.includes(`<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script>`));
    assert.ok(head.includes(`<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');</script>`));
    assert.equal(html.split(id).length - 1, 2);
  });
}

test('GA4 da AgentCore só carrega em produção fora de QA', () => {
  const live = 'https://mastercore.app';
  for (const path of ['', 'voz', 'diagnostico']) {
    const html = readFileSync(join(root, 'agentcore', path, 'index.html'), 'utf8');
    const script = html.split('</head>')[0].match(/<script>(.*?)<\/script>/s)[1];
    for (const [origin, search, active] of [
      [live, '', true], [live, '?ref=qa-teste', false], [live, '?ref=ac10-teste', false],
      ['https://preview.example', '', false],
    ]) {
      const loaded = [];
      const window = {};
      const document = { createElement: () => ({}), head: { append: el => loaded.push(el.src) } };
      runInNewContext(script, { window, document, location: { origin, search }, URLSearchParams });
      assert.deepEqual(loaded, active ? ['https://www.googletagmanager.com/gtag/js?id=' + id] : []);
      assert.deepEqual(Array.from(window.dataLayer ?? [], args => args[0]), active ? ['js', 'config'] : []);
    }
  }
});
