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

// Sem WebGL, simula o relógio do navegador e observa o desenho no Canvas 2D.
function verifyOrb(reduce) {
  let nextFrame, radius, particle, ring;
  const ctx = {
    translate() {}, clearRect() {}, save() {}, restore() {},
    rotate(angle) { ring ??= angle; },
    beginPath() {}, setLineDash() {}, arc() {}, stroke() {},
    createRadialGradient(x, y, r, x2, y2, outerRadius) {
      radius = outerRadius;
      return { addColorStop() {} };
    },
    fillRect(x, y) { particle = { x, y, color: this.fillStyle }; }
  };
  const canvas = {
    clientWidth: 400, clientHeight: 400,
    getContext: type => type === '2d' ? ctx : null
  };
  const buttons = states.map(state => ({ dataset: { state }, setAttribute() {} }));
  require('node:vm').runInNewContext(fs.readFileSync(path.join(path.dirname(file), 'orb.js'), 'utf8'), {
    Image: class {}, // Simula a esfera antes do carregamento de imagens.
    document: {
      querySelector: () => canvas, querySelectorAll: () => buttons,
      documentElement: { style: { setProperty() {} } }
    },
    devicePixelRatio: 1, performance: { now: () => 0 },
    matchMedia: () => ({ matches: reduce, addEventListener() {} }),
    ResizeObserver: class { observe() {} },
    requestAnimationFrame(callback) { nextFrame = callback; },
    cancelAnimationFrame() { nextFrame = null; }
  });
  const initial = particle;
  const startRadius = radius;
  for (const ms of [1000, 2000]) {
    const draw = nextFrame;
    nextFrame = null;
    assert.equal(typeof draw, 'function', 'Orbe parado com reduced-motion=' + reduce);
    ring = undefined;
    draw(ms);
  }
  assert.notDeepEqual(particle, initial);
  // A respiração muda a escala, mas só a rotação muda o ângulo da partícula.
  const angle = p => Math.atan2(p.y, p.x);
  assert.ok(Math.abs(angle(particle) - angle(initial)) > 1e-6,
    'Partícula sem rotação com reduced-motion=' + reduce);
  if (reduce) {
    assert.notEqual(radius, startRadius);
    assert.ok(Math.abs(radius / startRadius - 1) < .03);
  }
  const rotation = { ring, particle: angle(particle) - angle(initial) };
  buttons.find(button => button.dataset.state === 'alert').onclick();
  assert.notEqual(particle.color, initial.color);
  return rotation;
}
const normal = verifyOrb(false);
const reduced = verifyOrb(true);
assert.ok(Math.abs(reduced.ring) > 1e-6);
assert.equal(reduced.ring, normal.ring, 'Rotação dos anéis após 2 s');
assert.ok(Math.abs(reduced.particle - normal.particle) < 1e-12, 'Rotação das partículas após 2 s');
console.log('Rotação após 2 s (rad)', { normal, reduced });
console.log('Orbe OK · Canvas 2D, movimento reduzido e cor por estado');
