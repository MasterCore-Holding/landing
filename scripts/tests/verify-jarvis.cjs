const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const file = path.resolve(__dirname, '../../jarvis/index.html');
assert.ok(fs.existsSync(file), 'Falta jarvis/index.html');
const html = fs.readFileSync(file, 'utf8');
assert.match(html, /<span class="badge">Demo<\/span>/);
const states = [...html.matchAll(/data-state="([^"]+)"/g)].map(match => match[1]);
assert.deepEqual(states.sort(), ['alert', 'idle', 'listening', 'speaking', 'thinking']);
assert.doesNotMatch(html, /mailto:|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
const visible = html.replace(/<svg\b.*?<\/svg>/gs, ' ');
assert.doesNotMatch(html, /tel:/i);
assert.doesNotMatch(visible, /(?:\d[ ().+-]*){8,}/);
console.log('Jarvis OK · HTML, Demo, cinco estados e ausência de contatos');
