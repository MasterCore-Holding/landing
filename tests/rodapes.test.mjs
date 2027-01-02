import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const networks = ['Instagram', 'Threads', 'Facebook', 'TikTok', 'YouTube', 'X'];
const profiles = {
  MasterCore: [
    'https://www.instagram.com/mastercore.app/',
    'https://www.threads.com/@mastercore.app',
    'https://www.facebook.com/1514354908424756',
    'https://www.tiktok.com/@grupomastercore',
    'https://www.youtube.com/channel/UCXPDMjn-MBxcylVZZE0Tb_w',
    'https://x.com/GrupoMasterCore',
  ],
  AgentCore: [
    'https://www.instagram.com/agentcore.app/',
    'https://www.threads.com/@agentcore.app',
    'https://www.facebook.com/1552542907937881',
    'https://www.tiktok.com/@agentcore.app',
    'https://www.youtube.com/channel/UC9qkO0D5jjg-rsXte0RVr5g',
    'https://x.com/agentcore_app',
  ],
};

function footer(file) {
  const html = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  assert.doesNotMatch(html, /luciobneto/i);
  return html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/i)[0];
}

for (const [brand, file] of [['MasterCore', 'index.html'], ['AgentCore', 'agentcore/index.html']]) {
  test(brand + ' tem seis perfis oficiais, únicos e acessíveis no rodapé', () => {
    const html = footer(file);
    const strip = html.match(/<nav class="footer-social"[^>]*>([\s\S]*?)<\/nav>/);
    assert.ok(strip, 'Faixa de redes sociais ausente');
    const links = [...strip[1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)];
    assert.equal(links.length, networks.length);
    links.forEach(([, attrs, icon], i) => {
      const url = profiles[brand][i];
      assert.equal(attrs.match(/\shref="([^"]+)"/)?.[1], url);
      assert.equal(html.split(url).length, 2, url);
      assert.ok(attrs.includes(` aria-label="${networks[i]} da ${brand}"`), url);
      assert.match(attrs, /\starget="_blank"/);
      const rel = attrs.match(/\srel="([^"]+)"/)?.[1].split(/\s+/);
      assert.ok(rel?.includes('noopener') && rel.includes('noreferrer'), url);
      assert.match(icon, /^\s*<svg\b[\s\S]*<\/svg>\s*$/);
    });
  });
}

const root = new URL('../', import.meta.url);
const guides = dir => readdirSync(new URL(dir, root), { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => dir + entry.name + '/index.html');

const radarGuides = [
  'conteudo/como-validar-ferramentas-de-ia-sem-modismos/index.html',
  'conteudo/editais-e-desafios-de-inovacao-aberta-com-ia/index.html',
  'conteudo/radar-inteligencia-mercado-ciencia-regulacao/index.html',
];

const pages = {
  MasterCore: [
    'index.html', 'MasterCore — Venture Studio.html', 'public/index.html', 'solucoes/index.html',
    ...guides('conteudo/').filter(file => !radarGuides.includes(file)),
  ],
  AgentCore: [
    'agentcore/index.html', 'agentcore/atendimento/index.html', 'agentcore/voz/index.html',
    'agentcore/privacidade/index.html', ...guides('agentcore/conteudo/'),
  ],
  RadarCore: ['radarcore/index.html', 'radarcore/real/index.html', ...radarGuides],
};

for (const [brand, files] of Object.entries(pages)) {
  test(brand + ' usa a assinatura de 2027 em cada rodapé', () => {
    const expected = brand === 'MasterCore' ? '© 2027 Grupo MasterCore' : `© 2027 ${brand} · Grupo MasterCore`;
    for (const file of files) {
      const html = footer(file);
      assert.ok(html.includes(expected), file);
      if (file === 'index.html') assert.ok(html.includes(`<div class="legal"><p>${expected}</p>`));
    }
  });
}

test('nenhum HTML mantém copyright de 2026 ou Holding Societária no rodapé', () => {
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.html') || file.split(/[\\/]/).includes('node_modules')) continue;
    const html = readFileSync(new URL(file, root), 'utf8');
    for (const [block] of html.matchAll(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi)) {
      assert.doesNotMatch(block, /(?:©|&copy;|&#169;)\s*2026|Holding\s+Societária/i, file);
    }
  }
});

for (const [file, email] of [
  ['agentcore/index.html', 'agentcore@mastercore.app'],
  ['agentcore/voz/index.html', 'agentcore@mastercore.app'],
  ['agentcore/atendimento/index.html', 'agentcore@mastercore.app'],
  ['radarcore/index.html', 'contato@mastercore.app'],
  ['radarcore/real/index.html', 'contato@mastercore.app'],
]) {
  test(file + ' oferece contato por e-mail no rodapé', () => {
    assert.ok(footer(file).includes(`<a href="mailto:${email}">${email}</a>`));
  });
}

test('Placar oferece contato com o RadarCore e aponta para a seção de qualificação', () => {
  const read = path => readFileSync(new URL('../radarcore/' + path, import.meta.url), 'utf8');
  assert.ok(read('real/index.html').includes('<a class="btn" href="/radarcore/#qualificacao">Falar sobre o RadarCore</a>'));
  assert.match(read('index.html'), /<section id="qualificacao"/);
});
