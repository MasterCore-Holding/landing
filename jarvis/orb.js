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

const avatar = new Image();
avatar.src = 'assets/jarvis-avatar.webp';

function drawAvatar(r, light, strength) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, tau);
  ctx.shadowColor = ctx.strokeStyle = `hsl(${light},100%,60%)`;
  ctx.shadowBlur = r * .18;
  ctx.lineWidth = r * .045;
  ctx.globalAlpha = strength;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
  ctx.clip();
  ctx.drawImage(avatar, -r, -r, 2*r, 2*r);

  // Centros das lentes no WebP de 192 px: (64, 85) e (128, 85).
  ctx.globalAlpha = strength;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r / 3, -11 * r / 96);
    ctx.rotate(-side * .26);
    ctx.scale(.27 * r, .12 * r);
    const eye = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    eye.addColorStop(0, `hsl(${light},100%,75%)`);
    eye.addColorStop(.45, `hsla(${light},100%,50%,.85)`);
    eye.addColorStop(1, 'transparent');
    ctx.fillStyle = eye;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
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
  const sin = Math.sin(time * speed);
  const cos = Math.cos(time * speed);
  ctx.clearRect(-canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.5 * r);
  glow.addColorStop(0, `hsla(${hue + 30},90%,42%,.1)`);
  glow.addColorStop(.64, `hsla(${hue + 16},95%,50%,.27)`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(-2*r, -2*r, 4*r, 4*r);

  ctx.save();
  ctx.rotate(time * speed / 3);
  ctx.strokeStyle = `hsla(${hue},90%,65%,.45)`;
  for (const [scale, dash] of [[1.22, [1, 6]], [1.31, [radius * .58, radius * .45]]]) {
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.arc(0, 0, scale * radius, 0, tau);
    ctx.stroke();
  }
  ctx.restore();

  const face = avatar.complete && avatar.naturalWidth ? .76 * r : 0;
  if (face) {
    const strength = mode === modes.idle ? .38 : mode === modes.speaking ? .82 : .72;
    drawAvatar(face, mode.light, Math.min(1, strength + breath * 3));
  }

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
    const overFace = px * px + py * py < face * face;
    if (overFace && depth < 0) continue;
    const size = Math.max(1, radius * .013) * perspective * (1 + .34 * wave);
    ctx.globalAlpha = (.49 + depth * .32 + wave * .17) * (overFace ? .18 : 1);
    ctx.fillStyle = shades[Math.floor(11.5 + y * 11 + .5)];
    ctx.fillRect(px, py, size, size);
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
