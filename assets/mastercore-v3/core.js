/* MasterCore — four individually addressable layers of pre-rendered optical glass. */
(() => {
  'use strict';
  const host = document.getElementById('core');
  if (!host || host.querySelector('[data-mc-object]')) return;
  const base = new URL('.', document.currentScript?.src || document.baseURI);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;
  canvas.setAttribute('data-mc-object', '');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = canvas.height = 1024;
  canvas.style.cssText = 'display:block;width:100%;height:100%;cursor:grab;touch-action:pan-y pinch-zoom;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent';
  host.appendChild(canvas);
  const dark = document.createElement('canvas');
  dark.width = 808;
  dark.height = 416;
  const tint = dark.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const images = [];
  const material = [0, 1, 1, 2];
  const shade = [0, 0, 0, 0];
  let open = false, layer = null, paused = false, visible = true;
  let angle = 0, target = 0, spread = 0;
  let drag = null, last = 0, request = 0, lastPaint = '', first = true;
  let lastFrame = 0, inSequence = false;
  const frame = degrees => ((Math.round(degrees / 2) % 45) + 45) % 45;
  const sheet = index => index ? Math.ceil(index / 4) : 0;
  // The fully extended stack needs a little more clearance than the solid.
  const zoom = () => 1.10 - .12 * spread;
  const spareData = navigator.connection?.saveData;
  const failures = new Set();
  const wake = () => {
    if (!request && !inSequence && visible && !document.hidden && images[0]) request = requestAnimationFrame(animate);
  };
  function load(id, priority) {
    if (images[id] !== undefined || failures.has(id)) return;
    images[id] = null;
    const img = new Image();
    img.decoding = 'async';
    img.fetchPriority = priority;
    img.onload = async () => {
      if (img.decode) { try { await img.decode(); } catch (_) {} }
      images[id] = img;
      if (!id || sheet(frame(angle)) === id) wake();
      if (inSequence || id === 0) window.dispatchEvent(new Event('mcframe'));
    };
    img.onerror = () => {
      failures.add(id);
      images[id] = undefined;
    };
    img.src = new URL('core-' + id + '.webp', base).href;
  }
  // Each decoded four-angle sheet occupies ~9 MiB. Only prepare neighbours
  // until motion starts. Other angles load on demand during longer gestures.
  function prime(degrees, range = 8) {
    if (spareData) return;
    for (let step = 8; step <= range; step += 8) {
      load(sheet(frame(degrees + step)), 'low');
      load(sheet(frame(degrees - step)), 'low');
    }
  }
  function paint() {
    let i = frame(angle);
    if (!images[sheet(i)]) {
      load(sheet(i), 'high');
      i = lastFrame;
    }
    const gap = 147 + 62 * spread;
    const stamp = i + ':' + gap.toFixed(2) + ':' + shade.map(n => n.toFixed(3)).join(',');
    if (lastPaint === stamp) return;
    lastPaint = stamp;
    lastFrame = i;
    const img = images[sheet(i)];
    const index = i ? (i - 1) % 4 : 0;
    const w = i ? 624 : 808;
    const h = i ? 320 : 416;
    const x = (index % 2) * w;
    const y = Math.floor(index / 2) * h * 3;
    ctx.clearRect(0, 0, 1024, 1024);
    const z = zoom();
    ctx.setTransform(z, 0, 0, z, 512 * (1 - z), 512 * (1 - z));
    for (let k = 3; k >= 0; k--) {
      const sy = y + material[k] * h;
      const top = 304 + (k - 1.5) * gap;
      if (shade[k] < 0.001) {
        ctx.drawImage(img, x, sy, w, h, 108, top, 808, 416);
      } else {
        tint.globalCompositeOperation = 'copy';
        tint.drawImage(img, x, sy, w, h, 0, 0, 808, 416);
        tint.globalCompositeOperation = 'source-atop';
        tint.fillStyle = 'rgba(0, 9, 25,' + shade[k] + ')';
        tint.fillRect(0, 0, 808, 416);
        ctx.drawImage(dark, 108, top);
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (first) {
      first = false;
      host.classList.add('painted');
      window.dispatchEvent(new CustomEvent('coreready'));
      if (!reduced.matches && !spareData) setTimeout(() => {
        if (visible && !paused && !document.hidden && !inSequence) prime(angle);
      }, 450);
    }
  }
  function animate(now) {
    request = 0;
    if (document.hidden || !visible || inSequence) { last = 0; return; }
    const dt = last ? Math.min(50, now - last) : 16.7;
    last = now;
    const still = paused || reduced.matches;
    const approach = (from, to, tau, epsilon) => {
      if (still || Math.abs(to - from) < epsilon) return to;
      return to + (from - to) * Math.exp(-dt / tau);
    };
    angle = drag ? target : approach(angle, target, 128, 0.08);
    spread = approach(spread, Number(open), 114, 0.0007);
    let moving = angle !== target || spread !== Number(open);
    for (let k = 0; k < 4; k++) {
      const dim = open && layer !== null && layer !== k ? .51 : 0;
      shade[k] = approach(shade[k], dim, 92, .002);
      if (shade[k] !== dim) moving = true;
    }
    paint();
    if (moving) wake();
    else last = 0;
  }
  function setOpen(value) {
    value = Boolean(value);
    if (value === open) return;
    open = value;
    wake();
    window.dispatchEvent(new CustomEvent('corechange', { detail: value }));
  }
  function setLayer(value) {
    layer = Number.isInteger(value) && value >= 0 && value <= 3 ? value : null;
    wake();
  }
  function turn(degrees) {
    if (!Number.isFinite(degrees) || !degrees) return;
    target += degrees;
    load(sheet(frame(target)), 'high');
    prime(angle, 24);
    wake();
  }
  function setPaused(value) {
    paused = Boolean(value);
    wake();
  }
  // The film and the draggable object share the same sheets and starting pose.
  function useSequence(value) {
    if (value === inSequence) return;
    inSequence = value;
    last = 0;
    if (value) {
      // Hand off exactly the visible ray-traced pose, even mid-flick or
      // when the next angle has not yet arrived over the network.
      const shown = lastFrame * 2;
      angle = target = shown + Math.round((angle - shown) / 90) * 90;
      if (drag) release({ pointerId: drag.id, type: 'pointercancel' });
      prime(angle, 24);
    } else wake();
  }
  function createSequence(surface) {
    const draw = window.mcSequence(surface, images, id => load(id, 'high'));
    return progress => draw(progress, angle, spread, shade, paused || reduced.matches, zoom());
  }
  window.core3d = {
    setOpen, setPaused, setLayer, turn, useSequence, createSequence,
    get ready() { return Boolean(images[0]); }
  };
  canvas.addEventListener('pointerdown', ev => {
    if (!ev.isPrimary || ev.button !== 0 || drag || inSequence) return;
    prime(angle, 16);
    target = angle;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, previous: ev.clientX,
      when: ev.timeStamp, velocity: 0, moved: false, base: angle,
      scale: 193 / Math.max(1, canvas.getBoundingClientRect().width) };
    canvas.setPointerCapture(ev.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', ev => {
    if (!drag || ev.pointerId !== drag.id || drag.panning) return;
    const dx = ev.clientX - drag.x;
    const dy = ev.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      if (ev.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) {
        drag.panning = true;
        return;
      }
    }
    drag.moved = true;
    const velocity = (ev.clientX - drag.previous) * drag.scale / Math.max(5, ev.timeStamp - drag.when);
    drag.velocity = 0.45 * drag.velocity + 0.55 * velocity;
    drag.previous = ev.clientX;
    drag.when = ev.timeStamp;
    angle = target = drag.base + dx * drag.scale;
    if (!spareData) load(sheet(frame(angle + Math.sign(velocity) * 8)), 'low');
    wake();
  });
  function release(ev) {
    if (!drag || drag.id !== ev.pointerId) return;
    const d = drag;
    drag = null;
    canvas.style.cursor = 'grab';
    if (canvas.hasPointerCapture(d.id)) canvas.releasePointerCapture(d.id);
    if (ev.type !== 'pointerup' || d.panning || inSequence) return;
    if (!d.moved && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 5) {
      setOpen(!open);
    } else if (!paused && !reduced.matches && ev.timeStamp - d.when < 70) {
      target += Math.min(50, Math.max(-50, d.velocity * 96));
      load(sheet(frame(target)), 'high');
    }
    wake();
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(name, release);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) wake();
    }).observe(host);
  }
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', () => {
    failures.clear();
    if (!images[0]) load(0, 'high');
    else if (inSequence) window.dispatchEvent(new Event('mcframe'));
    else wake();
  });
  if (reduced.addEventListener) reduced.addEventListener('change', wake);
  else reduced.addListener(wake);
  load(0, 'high');
})();
