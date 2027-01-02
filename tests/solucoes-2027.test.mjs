import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const html = read('solucoes/index.html');

test('Propor parceria tem espaço acima e abaixo no mobile', () => {
  const section = html.match(/<section id="parceria"[^>]*>([\s\S]*?)<\/section>/)[1];
  assert.match(section, /Compare venture studio, aceleradora e incubadora<\/a><\/p>\s*<div class="acts"><a [^>]+>Propor parceria<\/a>\s*<a [^>]+>Avaliar um projeto pontual<\/a>/);
  const css = read('assets/mastercore-v3/catalog.css');
  const mobile = css.match(/@media\(max-width:600px\)\{([\s\S]*?)\n\}/)[1];
  const actions = mobile.match(/#parceria \.acts\{([^}]+)\}/)?.[1] ?? '';
  for (const rule of ['flex-direction:column', 'margin-top:24px', 'gap:24px']) {
    assert.ok(actions.split(';').includes(rule), rule);
  }
});

test('Iniciativas do grupo apresenta a descrição aprovada da AgentCore', () => {
  const group = html.match(/<section id="grupo"[^>]*>([\s\S]*?)<\/section>/)[1];
  const agent = group.match(/>AgentCore<svg[^]*?<\/h3>\s*<p>([^<]+)<\/p>/);
  assert.equal(agent?.[1], 'Agentes de IA sob medida operando no WhatsApp, telefone/PABX (AgentCore Voz) e CRM da empresa — atendimento 24/7, ligação em 30 segundos para leads, qualificação, confirmação de agenda, retomada de propostas e financeiro. Sua equipe define as regras e decide as exceções.');
});

test('Soluções exibe a data de atualização de 01/01/2027', () => {
  assert.ok(html.includes('Atualizado em <time datetime="2027-01-01">01/01/2027</time>'));
});
