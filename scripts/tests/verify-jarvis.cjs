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

const asset = 'assets/jarvis-avatar.webp';
const webp = fs.readFileSync(path.join(path.dirname(file), asset));
assert.ok(webp.length >= 1024);
assert.equal(webp.toString('ascii', 0, 4), 'RIFF');
assert.equal(webp.toString('ascii', 8, 12), 'WEBP');

// Sem WebGL, simula o relógio do navegador e observa o desenho no Canvas 2D.
function verifyOrb(reduce, loaded = true) {
  let nextFrame, radius, source, sampled;
  const particles = [];
  const buffer = {
    drawImage(img) { source = img.src; },
    getImageData() {
      assert.equal(source, asset);
      sampled = true;
      // Capacete sintético com lentes claras e fundo marinho.
      const data = new Uint8ClampedArray(192 * 192 * 4);
      for (let y = 0; y < 192; y++) {
        for (let x = 0; x < 192; x++) {
          const eye = Math.abs(Math.abs(x - 96) - 32) < 12 && Math.abs(y - 85) < 5;
          const rgb = eye ? [255, 245, 210] : x >= 40 && x < 152 ? [110, 130, 150] : [14, 30, 54];
          data.set([...rgb, 255], (y * 192 + x) * 4);
        }
      }
      return { data };
    }
  };
  const ctx = {
    clip() {}, scale() {},
    drawImage() { assert.fail('Imagem desenhada no canvas visível'); },
    translate() {}, clearRect() { particles.length = 0; }, save() {}, restore() {}, rotate() {},
    beginPath() {}, setLineDash() {}, arc() {}, stroke() {},
    createRadialGradient(x, y, r, x2, y2, outerRadius) {
      if (outerRadius > 100) radius = outerRadius;
      return { addColorStop() {} };
    },
    fillRect(x, y, size) {
      if (size < 10) particles.push({ x, y, color: this.fillStyle });
    }
  };
  const canvas = {
    clientWidth: 400, clientHeight: 400,
    getContext: type => type === '2d' ? ctx : null
  };
  const buttons = states.map(state => ({ dataset: { state }, setAttribute() {} }));
  require('node:vm').runInNewContext(fs.readFileSync(path.join(path.dirname(file), 'orb.js'), 'utf8'), {
    Image: class {
      naturalWidth = loaded ? 192 : 0;
      complete = true;
      set src(value) {
        this.url = value;
        if (loaded) this.onload?.();
        else this.onerror?.();
      }
      get src() { return this.url; }
    },
    document: {
      createElement(tag) {
        assert.equal(tag, 'canvas');
        return { getContext: () => buffer };
      },
      querySelector: () => canvas, querySelectorAll: () => buttons,
      documentElement: { style: { setProperty() {} } }
    },
    devicePixelRatio: 1, performance: { now: () => 0 },
    matchMedia: () => ({ matches: reduce, addEventListener() {} }),
    ResizeObserver: class { observe() {} },
    requestAnimationFrame(callback) { nextFrame = callback; },
    cancelAnimationFrame() { nextFrame = null; }
  });
  assert.equal(Boolean(sampled), loaded);
  const eye = () => particles.find(p => Math.abs(p.x + 47) < 7 && Math.abs(p.y + 16) < 4);
  if (loaded) {
    assert.ok(particles.length >= 2500 && particles.length <= 4000);
    assert.ok(particles.every(p => Math.abs(p.x) < 90), 'Fundo marinho visível');
    assert.match(eye().color, /^hsl\(35,/);
  } else {
    assert.ok(particles.length > 7000, 'Falta a esfera original');
  }
  const initial = particles[0];
  const startRadius = radius;
  for (const ms of [1000, 2000]) {
    const draw = nextFrame;
    nextFrame = null;
    assert.equal(typeof draw, 'function', 'Orbe parado com reduced-motion=' + reduce);
    draw(ms);
  }
  const particle = particles[0];
  assert.notDeepEqual(particle, initial);
  // A respiração muda a escala, mas só a rotação muda o ângulo da partícula.
  const angle = p => Math.atan2(p.y, p.x);
  assert.ok(Math.abs(angle(particle) - angle(initial)) > 1e-6,
    'Partícula sem rotação com reduced-motion=' + reduce);
  if (reduce) {
    assert.notEqual(radius, startRadius);
    assert.ok(Math.abs(radius / startRadius - 1) < .03);
  }
  buttons.find(button => button.dataset.state === 'alert').onclick();
  if (loaded) assert.match(eye().color, /^hsl\(0,/);
  else assert.notEqual(particles[0].color, initial.color);
}
verifyOrb(false);
verifyOrb(true);
verifyOrb(true, false);
console.log('Orbe OK · Canvas 2D, WebP, olhos, movimento reduzido e fallback');
