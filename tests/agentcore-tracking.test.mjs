import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL('../agentcore/' + file, import.meta.url), 'utf8');
const source = read('tracking.js');
const production = 'https://mastercore.app';
const utms = { utm_source: 'teste', utm_medium: 'cpc', utm_campaign: 'voz ia', utm_content: 'a+b', utm_term: 'agendar' };
const campaign = '?' + new URLSearchParams({ ...utms, email: 'qa@example.invalid' });
const enabled = { googleAdsId: 'AW-123456789', googleAdsLeadLabel: 'teste', metaPixelId: '123456789' };
const anchor = href => ({ href, getAttribute: () => href, matches: () => false, dataset: {} });

async function visit(path, { origin = production, search = campaign, config } = {}) {
  const html = read(path + 'index.html');
  const head = html.match(/<script>(.*?)<\/script>/s)[1];
  const bootstrap = html.match(/<script type="text\/javascript">(.*?)<\/script>/s)[1];
  const scripts = [], handlers = {}, link = anchor('/agentcore/diagnostico/');
  const context = {
    URL, URLSearchParams, config,
    location: { origin, search, href: origin + '/agentcore/' + path + search },
    document: {
      head: { append: el => scripts.push(el.src) }, createElement: () => ({}),
      addEventListener: (name, fn) => { handlers[name] = fn; },
      querySelectorAll: () => [link]
    }
  };
  context.window = context;
  // O carregador em memória executa o módulo real sem rede ou pixels externos.
  runInNewContext(head + '\n' + source.replace('export function', 'function') + '\n' +
    bootstrap.replace("import('/agentcore/tracking.js')", 'Promise.resolve({ initTracking: () => initTracking(window.config) })'), context);
  await new Promise(resolve => setImmediate(resolve));
  const click = target => handlers.click({ target: { closest: () => target } });
  const funnel = detail => handlers['agentcore:funil']({ detail });
  const events = () => structuredClone(Array.from(context.dataLayer || [], args => [...args]).slice(2));
  const pixel = () => Array.from(context.fbq?.queue || [], args => [...args]);
  return { scripts, handlers, click, funnel, events, pixel, link, lead: context.agentcoreLead };
}

for (const path of ['', 'voz/', 'diagnostico/']) {
  test('GA4 com cinco UTMs e sem Ads ou Pixel em /agentcore/' + path, async () => {
    const v = await visit(path);
    const params = { send_to: 'G-V3GXE7T33Q', ...utms };
    assert.deepEqual(Object.fromEntries(new URL(v.link.href).searchParams), utms);
    v.funnel({ etapa: 'visita', posicao: 'landing', email: 'qa@example.invalid' });
    v.click({ matches: () => true, dataset: { dx: 'hero' } });
    v.click(anchor('https://wa.me/000?text=privado'));
    v.click(anchor('/agentcore/agendar/?ref=teste'));
    await new Promise(resolve => setImmediate(resolve));
    const expected = [
      ['event', 'agentcore_funil', { ...params, etapa: 'visita', posicao: 'landing' }],
      ['event', 'cta_click', { ...params, posicao: 'hero' }],
      ['event', 'whatsapp_click', params],
      ['event', 'schedule_click', params]
    ];
    if (path === 'diagnostico/') {
      await v.lead();
      expected.push(['event', 'generate_lead', { ...params, origem: 'agentcore-diagnostico' }]);
    }
    assert.deepEqual(v.events(), expected);
    assert.deepEqual(v.scripts, ['https://www.googletagmanager.com/gtag/js?id=G-V3GXE7T33Q']);
    assert.deepEqual(v.pixel(), []);
  });

  test('Bloqueio integral mesmo com IDs ativos em /agentcore/' + path, async () => {
    for (const options of [{ search: '?ref=qa-um' }, { search: '?ref=ok&ref=AC10-dois' }, { origin: 'https://preview.invalid' }]) {
      const v = await visit(path, { ...options, config: enabled });
      assert.deepEqual(v.scripts, []);
      assert.deepEqual(v.handlers, {});
      assert.equal(v.lead, undefined);
      assert.deepEqual(v.pixel(), []);
    }
  });
}

test('Ads e Pixel separados do funil e ativados apenas com configuração completa', async () => {
  for (const key of ['googleAdsId', 'googleAdsLeadLabel']) {
    const v = await visit('diagnostico/', { config: { ...enabled, [key]: '', metaPixelId: '' } });
    await v.lead();
    assert.deepEqual(v.events().map(e => e[1]), ['generate_lead']);
    assert.equal(v.scripts.length, 1);
  }
  const v = await visit('diagnostico/', { config: enabled });
  assert.deepEqual(v.scripts, ['https://www.googletagmanager.com/gtag/js?id=G-V3GXE7T33Q',
    'https://connect.facebook.net/en_US/fbevents.js']);
  v.funnel({ etapa: 'diagnostico_enviado' });
  v.click(anchor('/agentcore/agendar/'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(v.events().map(e => e[1]), [enabled.googleAdsId, 'agentcore_funil', 'schedule_click']);
  assert.deepEqual(v.pixel().map(e => e.at(-1)), [enabled.metaPixelId, 'PageView', 'Schedule']);
  await v.lead();
  assert.deepEqual(v.events().slice(-2).map(e => e[1]), ['generate_lead', 'conversion']);
  assert.deepEqual(v.events().at(-1)[2], { send_to: 'AW-123456789/teste' });
  assert.deepEqual(v.pixel().at(-1), ['trackSingle', enabled.metaPixelId, 'Lead']);
});
