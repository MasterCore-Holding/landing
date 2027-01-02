/* MasterCore • optical glass and projection, driven entirely by scroll position. */
(() => {
  'use strict';
  const asset = new URL('acervo.webp', document.currentScript?.src || document.baseURI);
  const mix = (a, b, t) => a + (b - a) * t;
  function ease(a, b, t) {
    const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return u * u * (3 - 2 * u);
  }
  const tau = 2 * Math.PI;
  const light = ['51,242,211', '184,118,255', '255,157,55', '96,165,250'];
  const materials = [0, 1, 1, 2];
  // Coordinates below are from the centre of the stage, in units of its side.
  const artwork = [
    { size: .602, x: .006, y: -.182 },
    { size: .797, x: .041, y: -.153 },
    { size: .712, x: -.004, y: -.136 },
    { size: .825, x: 0, y: -.116 }
  ];
  const stacks = [
    [.735, .625, .578, .545], [.785, .662, .615], [.845, .72], [.90]
  ].map(sizes => {
    // Orthographic model: 0.195 half-thickness, 20.7° elevation, 3.65 field.
    const pile = [];
    let y = .477 - sizes[sizes.length - 1] * .18;
    for (let i = sizes.length - 1; i >= 0; --i) {
      pile[i] = { s: sizes[i], y };
      if (i) y -= .06 * (sizes[i] + sizes[i - 1]);
    }
    return pile;
  });
  function buffer(w, h, read = false) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c.getContext('2d', { willReadFrequently: read });
  }

  // Unmatte the black studio background once, before compositing onto a
  // transparent canvas. The premultiplied colours of highlights stay intact.
  function sculpture(atlas, i) {
    const n = atlas.naturalWidth / 2;
    const g = buffer(n, n, true);
    g.drawImage(atlas, i % 2 * n, (i >> 1) * n, n, n, 0, 0, n, n);
    try {
      const pixels = g.getImageData(0, 0, n, n);
      const a = pixels.data;
      for (let p = 0; p < a.length; p += 4) {
        // O quarto quadrante do atlas traz a luz verde do radar original.
        // Mapeia essa luz para o azul da marca e preserva os reflexos neutros.
        if (i === 3) {
          const neutral = Math.max(a[p], a[p + 2]);
          const green = a[p + 1] - neutral;
          if (green > 0) {
            a[p] = neutral + green * 96 / 255;
            a[p + 1] = neutral + green * 165 / 255;
            a[p + 2] = neutral + green * 250 / 255;
          }
        }
        const peak = Math.max(a[p], a[p + 1], a[p + 2]);
        if (peak < 4) a[p + 3] = 0;
        else if (peak < 54) {
          const alpha = (peak - 3) * 5;
          for (let j = 0; j < 3; ++j) a[p + j] *= 255 / alpha;
          a[p + 3] = alpha;
        }
      }
      g.putImageData(pixels, 0, 0);
    } catch (_) { /* Screen blending also works in restricted previews. */ }
    g.globalCompositeOperation = 'destination-in';
    function feather(x, y, start, end) {
      const fade = g.createLinearGradient(0, 0, x, y);
      fade.addColorStop(0, 'transparent');
      fade.addColorStop(start, '#000');
      fade.addColorStop(end, '#000');
      fade.addColorStop(1, 'transparent');
      g.fillStyle = fade;
      g.fillRect(0, 0, n, n);
    }
    // Preserve the pointed tips of the prism, feather its outgoing beams.
    feather(n, 0, i === 1 ? .07 : .016, i === 1 ? .807 : .984);
    feather(0, n, .014, .987);
    return g.canvas;
  }

  window.mcSequence = function mcSequence(canvas, images, requestSheet) {
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return () => {};
    const surfaces = [];
    const atlas = new Image();
    const pieces = [];
    let previous = '', latest, available = false;
    atlas.decoding = 'async';
    atlas.onload = () => {
      available = true;
      previous = '';
      if (latest) draw(...latest);
      // Avoid four synchronous pixel readbacks in the first interactive frame.
      // A direct tab jump prepares its own sculpture immediately in project().
      const prepare = k => {
        if (k >= 4) return;
        const next = () => {
          if (!pieces[k]) pieces[k] = sculpture(atlas, k);
          prepare(k + 1);
        };
        if (window.requestIdleCallback) window.requestIdleCallback(next, { timeout: 900 });
        else setTimeout(next, 60);
      };
      prepare(0);
    };
    atlas.src = asset.href;

    // The same 45 ray-traced viewing directions and material atlas as core.js.
    function frame(degrees) {
      const index = ((Math.round(degrees / 2) % 45) + 45) % 45;
      if (images[Math.ceil(index / 4)]) return index;
      requestSheet?.(Math.ceil(index / 4));
      for (let i = 1; i <= 22; i++) {
        const lo = (index + 45 - i) % 45, hi = (index + i) % 45;
        if (images[Math.ceil(lo / 4)]) return lo;
        if (images[Math.ceil(hi / 4)]) return hi;
      }
      return 0;
    }

    function glass(k, x, y, scale, angle, dim, tint, opacity = 1) {
      if (opacity < .001) return;
      const f = frame(angle);
      const img = images[Math.ceil(f / 4)];
      const index = f ? (f - 1) % 4 : 0;
      const w = f ? 624 : 808, h = f ? 320 : 416;
      const sx = (index % 2) * w, sy = ((index >> 1) * 3 + materials[k]) * h;
      const dx = x - 404 * scale / 1024, dy = y - 208 * scale / 1024;
      const dw = 808 * scale / 1024, dh = 416 * scale / 1024;
      ctx.globalAlpha = opacity;
      if (dim < .001 && tint < .001) {
        ctx.drawImage(img, sx, sy, w, h, dx, dy, dw, dh);
      } else {
        // Translation, depth and opacity can change without repainting the
        // material. Cache one bounded texture per slab, never a full filmstrip.
        const cache = surfaces[k] ||= { g: buffer(808, 416), key: '' };
        const g = cache.g;
        dim = Math.round(dim * 255) / 255;
        tint = Math.round(tint * 255) / 255;
        const key = [f, dim, tint].join('/');
        if (key !== cache.key) {
          cache.key = key;
          g.globalCompositeOperation = 'copy';
          g.drawImage(img, sx, sy, w, h, 0, 0, 808, 416);
          if (tint > .001) {
            // Keep the white specular highlights of the original glass.
            g.globalCompositeOperation = 'hue';
            g.fillStyle = 'rgba(' + light[k] + ',' + tint + ')';
            g.fillRect(0, 0, 808, 416);
            g.globalCompositeOperation = 'destination-in';
            g.drawImage(img, sx, sy, w, h, 0, 0, 808, 416);
          }
          if (dim > .001) {
            g.globalCompositeOperation = 'source-atop';
            // The plate above shades the upper surface more than the bevel.
            const contact = Math.min(1, 4 * tint);
            const shadow = g.createLinearGradient(0, 20, 0, 396);
            shadow.addColorStop(0, 'rgba(0,9,25,' + dim * (1 + .14 * contact) + ')');
            shadow.addColorStop(.58, 'rgba(0,9,25,' + dim + ')');
            shadow.addColorStop(1, 'rgba(0,9,25,' + dim * (1 - .19 * contact) + ')');
            g.fillStyle = shadow;
            g.fillRect(0, 0, 808, 416);
          }
        }
        ctx.drawImage(g.canvas, dx, dy, dw, dh);
      }
      ctx.globalAlpha = 1;
    }

    function glow(x, y, rx, ry, color, power) {
      if (power < .002) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      halo.addColorStop(0, 'rgba(' + color + ',' + power + ')');
      halo.addColorStop(.35, 'rgba(' + color + ',' + power * .46 + ')');
      halo.addColorStop(.72, 'rgba(' + color + ',' + power * .09 + ')');
      halo.addColorStop(1, 'rgba(' + color + ',0)');
      ctx.fillStyle = halo;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }

    function project(k, plate, growth, alpha, pulse) {
      if (alpha < .001 || growth <= 0) return;
      const obj = artwork[k], rest = stacks[k][0];
      if (available && !pieces[k]) pieces[k] = sculpture(atlas, k);
      const color = light[k], piece = pieces[k];
      const offset = obj.y - rest.y + .05 * rest.s;
      const size = obj.size * growth;
      const x = obj.x * growth - size / 2, y = offset * growth - size / 2;
      const s = plate.s;
      ctx.save();
      ctx.translate(plate.x, plate.y - s * .05);
      ctx.globalCompositeOperation = 'screen';
      glow(0, -.12 * growth, .38 * growth, .35 * growth, color, .078 * alpha);
      // A narrow specular reflection confined to the upper glass surface.
      if (piece) {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(0, 0, .26 * s, .092 * s, 0, 0, tau);
        ctx.clip();
        ctx.scale(1, -1);
        ctx.globalAlpha = .28 * alpha;
        ctx.drawImage(piece, x, y, size, size);
        ctx.restore();
      }
      glow(0, 0, .32 * s, .091 * s, color, .37 * alpha);
      glow(0, -.04 * s, .17 * s, .215 * s, color, (.17 + .13 * pulse) * alpha);
      glow(0, 0, .21 * s, .034 * s, color, (.43 + .12 * pulse) * alpha);
      glow(0, 0, .096 * s, .009 * s, '244,255,255', .65 * alpha);
      if (piece) {
        ctx.globalAlpha = alpha;
        ctx.drawImage(piece, x, y, size, size);
      }
      ctx.restore();
    }
    const shadow = (rank, k) => rank ? .28 + .15 * rank : k ? .18 : 0;

    function opening(p, box, stage, angle, spread, shades, still, zoom, w, h) {
      const travel = ease(.015, .81, p);
      const takeoff = ease(0, .36, p);
      const reveal = ease(.48, .91, p);
      const x = mix(box.x + box.size / 2, stage.x, travel);
      const y = mix(box.y + box.size / 2, stage.y, travel);
      const side = stage.size;
      const origin = box.size * zoom / side;
      const end = Math.round(angle / 90) * 90;
      // Start in the actual hero frame. As the text and the tabs emerge,
      // reserve their space at both edges, including short landscape phones.
      const guard = ease(.32, .69, p);
      const top = mix(0, Math.max(0, stage.y - .5 * side), guard);
      const bottom = mix(h, Math.min(h, stage.y + .5 * side), guard);
      const room = Math.max(0, Math.min(y - top, bottom - y));
      const expanded = Math.min(box.size * 1.08, room / .86, 2.06 * Math.min(x, w - x)) / side;
      const gap = mix((147 + 62 * spread) / 1024 * origin,
        (still ? .178 : .423) * expanded, takeoff);
      ctx.translate(x, y);
      ctx.scale(side, side);
      for (let k = 3; k >= 0; k--) {
        // The lower plates settle first. At either endpoint the parallax
        // and relative angles vanish, so scrolling back follows the same path.
        const delay = (3 - k) * .018;
        const dock = ease(.345 + delay, .842 + delay, p);
        const arc = still ? 0 : takeoff * (1 - dock);
        const depth = (1.5 - k) * arc;
        const rest = stacks[0][k];
        const plate = {
          x: depth * .046 * expanded,
          y: mix((k - 1.5) * gap, rest.y, dock),
          s: mix(mix(origin, expanded, takeoff), rest.s, dock) * (1 + depth * .022)
        };
        const turn = mix(angle, end, dock) + (22 - 10 * k) * arc;
        const dim = (shades[k] || 0) * (1 - takeoff) + shadow(k, k) * dock;
        glass(k, plate.x, plate.y, plate.s, turn, dim, (k ? .22 : 1) * dock);
        if (!k && reveal > 0) {
          const headroom = (y - top) / side + plate.y - .05 * plate.s;
          const height = rest.y - .05 * rest.s - artwork[0].y + artwork[0].size / 2;
          project(0, plate, Math.min(.14 + .86 * reveal, headroom / height),
            ease(.48, .79, p), Math.sin(Math.PI * reveal));
        }
      }
    }

    function exchange(p, stage, still) {
      const current = Math.min(3, Math.floor(p) - 1);
      const f = current === 3 ? 0 : p - Math.floor(p);
      const r = Math.min(1, Math.max(0, (f - .30) / .61));
      const rise = ease(.075, 1, r);
      const slide = ease(0, .86, r);
      const exit = 1 - ease(.28, .79, r);
      const enter = ease(.19, .73, r);
      const direction = current % 2 ? 1 : -1;
      const bend = still ? 0 : Math.sin(Math.PI * rise);
      const step = current + 1;
      ctx.translate(stage.x, stage.y);
      ctx.scale(stage.size, stage.size);
      for (let k = 3; k > current; k--) {
        const rank = k - current;
        const a = stacks[current][rank], b = stacks[step][rank - 1];
        const plate = {
          x: -direction * .107 * bend / rank,
          y: mix(a.y, b.y, rise) - .033 * bend / rank,
          s: mix(a.s, b.s, rise) * (1 + .048 * bend / rank)
        };
        const turn = direction * 14 * bend / rank;
        const dim = mix(shadow(rank, k), shadow(rank - 1, k), rise);
        glass(k, plate.x, plate.y, plate.s, turn, dim, rank === 1 ? .22 + .78 * rise : .22);
        if (rank === 1 && enter > 0) {
          const growth = still ? 1 : .16 + .84 * ease(.19, 1, r);
          project(k, plate, growth, enter, bend);
        }
      }
      if (exit > 0) {
        const a = stacks[current][0];
        const motion = still ? 0 : slide;
        const plate = {
          x: direction * .316 * motion,
          y: a.y - .157 * motion - .026 * Math.sin(Math.PI * motion),
          s: a.s * (1 - .60 * motion)
        };
        glass(current, plate.x, plate.y, plate.s, -direction * 24 * motion,
          shadow(0, current), 1, exit);
        project(current, plate, 1 - .60 * motion, 1 - ease(.235, .72, r), 0);
      }
    }

    function draw(progress, angle = 0, spread = 0, shades = [], still = false, zoom = 1) {
      const box = canvas.mcBox, stage = canvas.mcStage;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h || !images[0] || !box || !stage || stage.size <= 0) return;
      latest = [progress, angle, spread, shades, still, zoom];
      const dpr = Math.min(window.devicePixelRatio || 1, 2.25, Math.sqrt(3800000 / (w * h)));
      const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
      let p = Math.max(0, Math.min(progress, 4));
      // Freeze the rendered frame during the reading interval.
      if (p >= 1 && p % 1 <= .30) p = Math.floor(p);
      else if (p % 1 >= .91) p = Math.ceil(p);
      const key = [p, still, w, h, pw, ph, stage.x, stage.y, stage.size, available,
        images.filter(Boolean).length, ...(p < 1 ? [angle, spread, zoom, ...shades, box.x, box.y, box.size] : [])].join('/');
      if (key === previous && canvas.width === pw && canvas.height === ph) return;
      previous = key;
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      if (p < 1) opening(p, box, stage, angle, spread, shades, still, zoom, w, h);
      else exchange(p, stage, still);
      ctx.restore();
    }
    return draw;
  };
  window.mcSequence.sculpture = sculpture;
})();
