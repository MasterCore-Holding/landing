/* One normal document scroll, with a fixed interval for each venture. */
(() => {
  'use strict';
  const core = window.core3d;
  if (!core?.createSequence || !window.mcSequence || !window.mcSelect ||
      !CSS.supports('position','sticky') || !CSS.supports('height','1svh')) return;
  const track = document.getElementById('journey');
  const home = document.getElementById('inicio');
  const panel = document.getElementById('showcase');
  const viewport = track.querySelector('.viewfinder');
  const marker = document.getElementById('empresas');
  const surface = track.querySelector('.sequence');
  const origin = home.querySelector('canvas');
  const stage = track.querySelector('.stage-target');
  const menu = panel.querySelector('.companies');
  const menuHome = menu.parentElement;
  const rail = home.querySelector('.mc-floor');
  const menuSwitch = .295;
  const tabs = [...menu.querySelectorAll('[role="tab"]')];
  // Reuse the same controls and event handlers at both ends of the transition.
  function placeMenu(inIntro) {
    const parent = inIntro ? rail : menuHome;
    if (menu.parentElement === parent) return;
    if (inIntro) rail.append(menu);
    else menuHome.prepend(menu);
    remeasure = true;
  }
  const tones = tabs.map(t => 'var(--' + t.id.replace('core','') + ')');
  const allow = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 540px) and (min-width:320px), (prefers-reduced-motion: no-preference) and (min-width:761px) and (min-height:369px)');
  const style = track.style;
  const set = (key, value) => {
    if (style.getPropertyValue(key) !== value) style.setProperty(key, value);
  };
  const clamp = x => Math.max(0, Math.min(1, x));
  function fade(lo, hi, x) {
    const t = clamp((x - lo) / (hi - lo));
    return t*t*(3-2*t);
  }
  let active = false, playing = false, index = -1, step = 1, draw;
  let pending = 0, lastP = -1, remeasure = true, focusFirst = false;
  const top = () => scrollY + track.getBoundingClientRect().top;
  function capture() {
    const screen = surface.getBoundingClientRect();
    const hero = origin.getBoundingClientRect();
    const dest = stage.getBoundingClientRect();
    surface.mcBox = { x: hero.left - screen.left, y: hero.top - screen.top, size: hero.width };
    surface.mcStage = {
      x: dest.left - screen.left + dest.width / 2,
      y: dest.top - screen.top + dest.height / 2,
      size: Math.max(1, Math.min(dest.width, dest.height * .955))
    };
    remeasure = false;
  }
  function play(value) {
    if (value === playing) return;
    playing = value;
    core.useSequence(value);
    track.classList.toggle('playing', value);
    remeasure = true;
  }
  function select(next, focus = false) {
    if (next === index && !focus) return;
    index = next;
    window.mcSelect(index, focus);
    set('--tone', tones[index]);
  }
  function render() {
    pending = 0;
    if (!active) return;
    const p = Math.min(4.4, Math.max(0, -track.getBoundingClientRect().top / step));
    if (lastP === p && !remeasure) return;
    lastP = p;
    const wide = innerWidth > 760;
    placeMenu(wide && p < menuSwitch);
    play(p > 0 && core.ready);
    if (playing) {
      if (remeasure) capture();
      draw(p);
    }
    const next = Math.min(3, Math.max(0, Math.floor(p - .60)));
    const t = p % 1;
    const intro = fade(.10,.43,p);
    const onstage = wide ? fade(menuSwitch,.56,p) : fade(.43,.715,p);
    let opacity = wide ? fade(.39,.63,p) : fade(.49,.755,p);
    let shift = 24 * (1 - opacity);
    // Keep text legible even if the reader stops between two layers.
    if (p >= 1 && p < 4 && t < .60) {
      const out = fade(.42,.60,t);
      opacity = 1 - .14*out;
      shift = -8*out;
    }
    set('--sea', (1 - fade(.24,.87,p)).toFixed(3));
    set('--lead', (1-intro).toFixed(3));
    set('--rail-opacity', (1-fade(.10,menuSwitch,p)).toFixed(3));
    set('--lift', (42*intro).toFixed(1)+'px');
    set('--brands', onstage.toFixed(3));
    set('--copy', opacity.toFixed(3));
    set('--drift', shift.toFixed(1)+'px');
    set('--fraction', clamp(p/4).toFixed(4));
    if (home.inert !== (p > .35)) home.inert = p > .35;
    const hidePanel = p < (wide ? .50 : .595);
    if (panel.inert !== hidePanel) panel.inert = hidePanel;
    const takeFocus = focusFirst && p >= .87;
    select(next, takeFocus);
    if (takeFocus) focusFirst = false;
  }
  function schedule() {
    if (active && !pending) pending = requestAnimationFrame(render);
  }
  function measure() {
    if (!active) return;
    const priorStep = step;
    step = Math.max(1, marker.offsetTop);
    if (priorStep !== step && lastP > 0 && lastP < 4.4) {
      scrollTo({ top: top()+lastP*step, behavior:'instant' });
    }
    remeasure = true;
    schedule();
  }
  function setup() {
    const enabled = allow.matches && !home.classList.contains('mc-paused');
    if (enabled === active) { measure(); return; }
    active = enabled;
    if (enabled) {
      if (!draw) draw = core.createSequence(surface);
      track.insertBefore(marker, viewport);
      track.classList.add('travelling');
      measure();
      render();
    } else {
      play(false);
      placeMenu(false);
      track.classList.remove('travelling');
      viewport.insertBefore(marker, panel);
      home.inert = panel.inert = false;
      lastP = index = -1;
      focusFirst = false;
    }
  }

  // Tab, touch and keyboard shortcuts move to a stable, readable frame.
  function go(i, focus = false) {
    if (!active) return false;
    const fromIntro = menu.parentElement === rail;
    focusFirst = false;
    scrollTo({top:top()+(i+1)*step, behavior:'instant'});
    select(i, focus);
    render();
    if (fromIntro) tabs[i].focus({ preventScroll:true });
    return true;
  }
  window.mcJourney = { go, get active() { return active; } };
  for (const link of document.querySelectorAll('a[href="#inicio"]')) {
    link.addEventListener('click', e => {
      if (!active || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      focusFirst = false;
      window.masterCoreOS?.close();
      if (location.hash !== '#inicio') history.pushState(null, '', '#inicio');
      scrollTo({top:top(), behavior:'smooth'});
    });
  }
  for (const link of document.querySelectorAll('a[href="#empresas"],a[href="#ventures"]')) {
    link.addEventListener('click', e => {
      if (!active || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      focusFirst = e.detail === 0;
    });
  }
  home.addEventListener('click', e => {
    if (e.target.closest('.mc-menu-button')) return;
    if (active && lastP > 0 && e.target.closest('[data-open-os],.mc-close,.mc-drag,.mc-motion,.mc-menu-button')) {
      scrollTo({top:top(), behavior:'instant'});
      render();
    }
  }, true);
  home.querySelector('.mc-motion').addEventListener('click', setup);
  window.addEventListener('scroll', schedule, { passive:true });
  window.addEventListener('resize', measure, { passive:true });
  window.addEventListener('pageshow', measure);
  window.addEventListener('mcframe', () => { lastP = -1; schedule(); });
  allow.addEventListener('change', setup);
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(measure);
    [viewport,stage,origin].forEach(el => observer.observe(el));
  }
  document.fonts?.ready.then(measure);
  setup();
})();
