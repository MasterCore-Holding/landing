import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('Grupo MasterCore substitui a assinatura antiga no bloco legal', () => {
  const html = footer('index.html');
  assert.doesNotMatch(html, /© [0-9]{4} MasterCore Holding Societária · São Paulo, Brasil/);
  assert.match(html, /<div class="legal">\s*<p>Grupo MasterCore<\/p>/);
});

test('rodapés com copyright datado usam 2027', () => {
  for (const file of ['MasterCore — Venture Studio.html', 'public/index.html', 'solucoes/index.html']) {
    const html = footer(file);
    assert.match(html, /© 2027 MasterCore\b/, file);
    assert.doesNotMatch(html, /© 2026/, file);
  }
});
