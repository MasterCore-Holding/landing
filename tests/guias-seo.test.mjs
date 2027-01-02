import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const hash = text => createHash('sha256').update(text).digest('hex');
const sitemap = read('sitemap.xml');
const llms = read('llms.txt');

// Entrada de 01/01/2027. SHA-256 dos metadados, JSON-LD e corpo convertido de Markdown para HTML.
const guides = [
  [
    'agentcore/conteudo/agente-de-voz-ia-vs-ura-telefone/',
    'a8d88b6b95d13d6a68fb36fdea65b84c8e21dec5aaa97bdb35582d5c30c6951c',
    '0259a746aa98e29d33c22b3672611a7fe6f4b6aa4802fe7dbf9bd951beb5cedf',
    '8cba894cdee2bf45303fd3b68d1e3851e3f1a0ca2615e679f0884fb72546b359',
  ],
  [
    'agentcore/conteudo/ligacao-em-30-segundos-para-leads/',
    '1fdfb758052a9eb0445b38bcb9548dc17ad544997ae42982b7f0c8788944224a',
    '309c3569a89c8294fcbefb2aa0c787a5bd197c2d0c4fed0114c30c550935e624',
    'ca021b0e42308d143274517b93f958551ecd37f159be7b2830d205a73cde78e6',
  ],
  [
    'agentcore/conteudo/confirmacao-de-agenda-e-resgate-de-faltas-por-voz/',
    '6824d4a8b14a9225497974684ffd57097c9967813610cdb8cfc03efb59660e43',
    'da7c13ead744fd809dcf2569b81376974fbd691a54583830f34b071fd841a2fa',
    'b67e7d07359279154a16345e199f60c6fcb378551b5b00e9c878965d86aabc6b',
  ],
  [
    'agentcore/conteudo/integrar-agente-de-voz-ia-pabx-whatsapp-crm/',
    'c4bd2eed31dd09ef8890c9cb659b3ff763d4a2d5dee750d78bd6a2b668cc5322',
    'ebb9839c6124229c14c0c0610db61141864b64dae7cb108eb92118c67a807d59',
    'a91026e03a92816932f40d2ad29716b0f2c6b2b4ad09b0d9aaa92f78e0d0a871',
  ],
  [
    'agentcore/conteudo/qualificacao-de-leads-whatsapp-crm-ia/',
    '9ff91dcc92f9c3a077d62826019d707e578ae81aa2b632778c605bf8ce4360e2',
    '6121981ce442c26622b9bb36895dced2c1425a442932089b96bbd896087d5a7b',
    '3eba921366c512768b716196867c3d45baef18f2c21f9865fb7453777a904441',
  ],
  [
    'conteudo/como-validar-ferramentas-de-ia-sem-modismos/',
    '8625c3a4e7b2c51242c53643ca4a9a080d63205d5d70729f6a1d924b9452125c',
    'b01d5874c58bc8bb3fd89bf182ae211424ce74fd67c480981543aa134de243ef',
    'd8eca2dd842a22b7dfea3330af5b3eb1e49508528a98592ebfcc72927ff22d30',
  ],
  [
    'conteudo/radar-inteligencia-mercado-ciencia-regulacao/',
    '96183c57b189216419a8a9f58848c4e1649075ee0c7e265c05b32ddf6e915cc8',
    '95369ac47c14fde0b07960d4f623333f7bbd19eb84f46215374ba7c109073ea1',
    'c829e9ff93e558f25626ec0e7ef672c0c16284f6e81d98c961a16ebc1f5352cb',
  ],
  [
    'conteudo/editais-e-desafios-de-inovacao-aberta-com-ia/',
    'd9da5ffafed84ef173e62979094a5f622f5764c429f615472c85c33abee909bd',
    '3ad00d31e226f87f33c434b5bccdb0ef137e8612ec9d2aa95ecebb38f089812a',
    '894491704f5a9be5590ce2848a9bdf529610bdbed0837431531c6f2fc3d1f097',
  ],
];

for (const [path, metaHash, schemaHash, bodyHash] of guides) {
  test('Guia SEO/AEO ' + path, () => {
    const html = read(path + 'index.html');
    const url = 'https://mastercore.app/' + path;
    const agent = path.startsWith('agentcore/');
    const head = html.split('</head>')[0];
    const body = html.match(/<article>\n([\s\S]*?)\n<\/article>/)[1];
    assert.equal(hash(head.match(/<title>[\s\S]*?<meta name="twitter:image"[^>]*>/)[0]), metaHash);
    assert.equal(head.match(/<meta /g).length, 17);
    assert.equal(head.match(/<title>/g).length, 1);
    assert.deepEqual(head.match(/<link rel="canonical"[^>]*>/g), ['<link rel="canonical" href="' + url + '">']);
    const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1);
    const schema = JSON.parse(scripts[0][1]);
    assert.equal(schema['@context'], 'https://schema.org');
    const graph = schema['@graph'];
    assert.deepEqual(graph.map(node => node['@type']), ['Article', 'FAQPage', 'BreadcrumbList']);
    assert.equal(graph[0].mainEntityOfPage['@id'], url);
    assert.equal(graph[2].itemListElement.at(-1).item, url);
    const faq = body.split('<h2 id="faq">Perguntas frequentes</h2>')[1].split('<hr')[0];
    const visible = [...faq.matchAll(/<h3[^>]*>(.*?)<\/h3>\s*<p>(.*?)<\/p>/g)]
      .map(([, q, a]) => [q, a].map(text => text.replaceAll('&amp;', '&')));
    assert.deepEqual(visible, graph[1].mainEntity.map(q => [q.name, q.acceptedAnswer.text]));
    assert.equal(hash(scripts[0][0]), schemaHash);
    assert.equal(hash(body), bodyHash);
    assert.equal(sitemap.split('<loc>' + url + '</loc>').length, 2);
    assert.equal(llms.split('](' + url + ')').length, 2);
    assert.doesNotMatch(html, /\b(?:DAIS|CÓRTEX|handoff|cockpit|backlog)\b|@luciobneto|cookie-banner/i);
    if (agent) {
      assert.match(body, /piloto supervisionado/i);
      assert.doesNotMatch(html, /[$€£]|\b(?:BRL|USD|EUR|preços?|mensalidades?)\b|\d[\d.,]*\s*(?:mil\s+)?(?:reais|dólares|euros|centavos)\b/i);
    }
  });
}
