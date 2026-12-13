const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const modes = {
  idle:      { hue: 185, speed: .16, pulse: t => .025 * Math.sin(t * 1.6) },
  listening: { hue: 146, speed: .32, pulse: t => .07 * Math.sin(t * 4) },
  thinking:  { hue: 263, speed: 1.2, pulse: t => .04 * Math.cos(t * 3) },
  speaking:  { hue: 35, speed: .42, pulse: t => .06 * Math.sin(t * 8) + .03 * Math.cos(t * 13) },
  alert:     { hue: 348, speed: -.6, pulse: t => .09 * Math.cos(t * 5) ** 6 }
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

function draw(ms = 0) {
  const seconds = ms / 1000;
  const time = reduced.matches ? seconds * .25 : seconds;
  const { hue, speed, pulse } = mode;
  // Em movimento reduzido, o raio respira (±1,5% a cada 8 segundos).
  const breath = reduced.matches ? .015 * Math.sin(seconds * tau / 8) : pulse(time);
  const r = radius * (1 + breath);
  const sin = Math.sin(seconds * speed);
  const cos = Math.cos(seconds * speed);
  ctx.clearRect(-canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.5 * r);
  glow.addColorStop(0, `hsla(${hue + 30},90%,42%,.1)`);
  glow.addColorStop(.64, `hsla(${hue + 16},95%,50%,.27)`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(-2*r, -2*r, 4*r, 4*r);

  ctx.save();
  ctx.rotate(seconds * speed / 3);
  ctx.strokeStyle = `hsla(${hue},90%,65%,.45)`;
  for (const [scale, dash] of [[1.22, [1, 6]], [1.31, [radius * .58, radius * .45]]]) {
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.arc(0, 0, scale * radius, 0, tau);
    ctx.stroke();
  }
  ctx.restore();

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
    const size = Math.max(1, radius * .013) * perspective * (1 + .34 * wave);
    ctx.globalAlpha = .49 + depth * .32 + wave * .17;
    ctx.fillStyle = shades[Math.floor(11.5 + y * 11 + .5)];
    ctx.fillRect((x * cos + z * sin) * scale, y * scale, size, size);
  }
  ctx.restore();
  frame = requestAnimationFrame(draw);
}

function render() {
  cancelAnimationFrame(frame);
  const ratio = Math.min(devicePixelRatio, 2);
  canvas.width = canvas.clientWidth * ratio;
  canvas.height = canvas.clientHeight * ratio;
  radius = Math.min(canvas.width, canvas.height) * .35;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  document.documentElement.style.setProperty('--orb', `hsl(${mode.hue},100%,72%)`);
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
