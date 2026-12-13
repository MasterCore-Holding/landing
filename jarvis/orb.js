const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const modes = {
  idle:      { hue: 185, light: 35, speed: .16, pulse: t => .025 * Math.sin(t * 1.6) },
  listening: { hue: 146, light: 185, speed: .32, pulse: t => .07 * Math.sin(t * 4) },
  thinking:  { hue: 263, light: 268, speed: 1.2, pulse: t => .04 * Math.cos(t * 3) },
  speaking:  { hue: 35, light: 35, speed: .42, pulse: t => .06 * Math.sin(t * 8) + .03 * Math.cos(t * 13) },
  alert:     { hue: 348, light: 0, speed: -.6, pulse: t => .09 * Math.cos(t * 5) ** 6 }
};
const tau = Math.PI * 2;
let mode = modes.idle;
let frame;
let radius;

// A malha de paralelos ondulados gira em torno do eixo vertical.
const points = [];
for (let row = 1; row < 76; row++) {
  const angle = Math.PI * row / 76;
  const count = Math.round(166 * Math.sin(angle));
  for (let i = 0; i < count; i++) {
    const lon = tau * i / count;
    const lat = angle + .13 * Math.sin(3 * lon + angle * 7) * Math.sin(angle);
    points.push([Math.cos(lon) * Math.sin(lat), Math.cos(lat), Math.sin(lon) * Math.sin(lat)]);
  }
}

let face = [];
const avatar = new Image();
avatar.onload = () => {
  const buffer = document.createElement('canvas');
  const n = 192;
  buffer.width = buffer.height = n;
  const sample = buffer.getContext('2d');
  if (!sample) return;
  sample.drawImage(avatar, 0, 0, n, n);
  const { data } = sample.getImageData(0, 0, n, n);
  const luminance = new Float32Array(n * n);
  for (let i = 0; i < luminance.length; i++) {
    const k = i * 4;
    luminance[i] = (.2126 * data[k] + .7152 * data[k+1] + .0722 * data[k+2]) / 255;
  }

  const grid = [];
  let total = 0;
  for (let y = 1; y < n - 1; y++) {
    for (let x = 1; x < n - 1; x++) {
      const i = y * n + x;
      const red = data[i*4], blue = data[i*4+2];
      const light = luminance[i];
      if (light < .065 || (red < 32 && blue - red > 23)) continue;
      const dx = luminance[i+1] - luminance[i-1];
      const dy = luminance[i+n] - luminance[i-n];
      const edge = Math.hypot(dx, dy);
      const lens = Math.abs(x - 96) - 32;
      const accent = red > 100 && (red - blue > 45 ||
        (Math.abs(lens) < 16 && Math.abs(y - 85 + .26 * lens) < 5));
      const weight = Math.min(1, .19 + .75 * light + 1.8 * edge + (accent ? .4 : 0));
      const u = (x - 96) / 96, v = (y - 96) / 96;
      const z = .32 * (1 - u*u - .45*v*v) + .13 * light;
      total += weight;
      grid.push({ x: u, y: v, z, weight, accent, total });
    }
  }
  // Uma amostra por intervalo de peso mantém a silhueta e limita o custo por quadro.
  if (!total) return;
  let index = 0;
  face = Array.from({ length: 3500 }, (_, i) => {
    const target = (i + Math.random()) * total / 3500;
    while (grid[index].total < target) index++;
    return grid[index];
  });
};
avatar.src = 'assets/jarvis-avatar.webp';

function drawFace(r, time, breath) {
  const angle = Math.sin(time * .38) * 25 * Math.PI / 180;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const accent = `hsl(${mode.light},100%,60%)`;
  const intensity = mode === modes.idle ? .65 : mode === modes.speaking ? .94 : .85;
  ctx.save();
  for (const { x, y, z, weight, accent: lit } of face) {
    const shimmer = .07 * Math.sin(time * 2 + x * 137 + y * 83);
    const size = Math.max(1, r * (.007 + .012 * weight));
    ctx.globalAlpha = Math.min(1, (lit ? intensity + breath * 2 : .24 + .70 * weight) + shimmer);
    ctx.fillStyle = lit ? accent : weight > .65 ? '#e4f3ff' : '#91bce6';
    ctx.fillRect((x * cos + z * sin) * r, y * r, size, size);
  }
  ctx.restore();
}

function draw(ms = 0) {
  const seconds = ms / 1000;
  const time = reduced.matches ? seconds * .25 : seconds;
  const { hue, speed, pulse } = mode;
  // Em movimento reduzido, o raio respira (±1,5% a cada 8 segundos).
  const breath = reduced.matches ? .015 * Math.sin(seconds * tau / 8) : pulse(time);
  const r = radius * (1 + breath);
  const halo = face.length ? mode.light : hue;
  ctx.clearRect(-canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.5 * r);
  glow.addColorStop(0, `hsla(${halo},90%,42%,.1)`);
  glow.addColorStop(.64, `hsla(${halo},95%,50%,${face.length ? .18 + breath : .27})`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(-2*r, -2*r, 4*r, 4*r);

  ctx.save();
  ctx.rotate(time * speed / 3);
  ctx.strokeStyle = `hsla(${halo},90%,65%,.45)`;
  for (const [scale, dash] of [[1.22, [1, 6]], [1.31, [radius * .58, radius * .45]]]) {
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.arc(0, 0, scale * radius, 0, tau);
    ctx.stroke();
  }
  ctx.restore();

  if (face.length) drawFace(r, time, breath);
  else drawSphere(r, time, speed, hue);
  frame = requestAnimationFrame(draw);
}

function drawSphere(r, time, speed, hue) {
  const sin = Math.sin(time * speed);
  const cos = Math.cos(time * speed);
  ctx.save();
  ctx.rotate(-.32);
  ctx.globalCompositeOperation = 'lighter';
  const shades = Array.from({ length: 24 }, (_, i) =>
    `hsl(${hue + i * 1.6},100%,${72 - i}%)`);
  for (const [x, y, z] of points) {
    const depth = z * cos - x * sin;
    const perspective = 1 / (1 - depth * .22);
    const wave = Math.sin(y * 9 + time * 2 + depth * 4);
    const scale = r * perspective * (1 + wave * .037);
    const px = (x * cos + z * sin) * scale;
    const py = y * scale;
    const size = Math.max(1, radius * .013) * perspective * (1 + .34 * wave);
    ctx.globalAlpha = .49 + depth * .32 + wave * .17;
    ctx.fillStyle = shades[Math.floor(11.5 + y * 11 + .5)];
    ctx.fillRect(px, py, size, size);
  }
  ctx.restore();
}

function render() {
  cancelAnimationFrame(frame);
  const ratio = Math.min(devicePixelRatio, 2);
  canvas.width = canvas.clientWidth * ratio;
  canvas.height = canvas.clientHeight * ratio;
  radius = Math.min(canvas.width, canvas.height) * .35;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  document.documentElement.style.setProperty('--orb', `hsl(${mode.light},100%,72%)`);
  draw(performance.now());
}

const states = document.querySelectorAll('[data-state]');
for (const button of states) {
  button.onclick = () => {
    for (const item of states) item.setAttribute('aria-pressed', item === button);
    mode = modes[button.dataset.state];
    render();
  };
}
reduced.addEventListener('change', render);
new ResizeObserver(render).observe(canvas);
render();
