;(() => {
  'use strict';
  const home = document.getElementById('inicio');
  if (!home) return;
  const pick = selector => home.querySelector(selector);
  const lead = pick('.mc-lead');
  const os = pick('#mc-os');
  const menu = pick('#mc-menu');
  const menuButton = pick('.mc-menu-button');
  const primary = pick('[data-open-os]');
  const triggers = document.querySelectorAll('[data-open-os]');
  const tabs = [...os.querySelectorAll('[role="tab"]')];
  const panels = [...os.querySelectorAll('[role="tabpanel"]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 940px)');
  const motion = pick('.mc-motion');
  let open = false;
  let active = 0;
  let paused = false;
  let previous = primary;

  const menuVisible = () => menuButton.getAttribute('aria-expanded') === 'true';
  const showMenu = value => menuButton.setAttribute('aria-expanded', String(value));
  menuButton.addEventListener('click', () => showMenu(!menuVisible()));
  document.addEventListener('click', event => {
    if (!menuButton.contains(event.target)) showMenu(false);
  });
  document.addEventListener('focusin', event => {
    if (event.target !== menuButton && !menu.contains(event.target)) showMenu(false);
  });
  mobile.addEventListener('change', () => showMenu(false));

  function choose(index) {
    active = index;
    tabs.forEach((tab, i) => {
      tab.tabIndex = i === index ? 0 : -1;
      tab.setAttribute('aria-selected', String(i === index));
      panels[i].hidden = i !== index;
    });
    window.core3d?.setLayer?.(open ? index : null);
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => choose(index));
    tab.addEventListener('keydown', event => {
      const keys = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0, End: tabs.length - 1
      };
      if (!(event.key in keys)) return;
      event.preventDefault();
      choose(keys[event.key]);
      tabs[active].focus({ preventScroll: true });
    });
  });

  function render(value) {
    showMenu(false);
    open = value;
    home.classList.toggle('mc-open', value);
    lead.hidden = value;
    os.hidden = !value;
    triggers.forEach(button => button.setAttribute('aria-expanded', String(value)));
    choose(value ? active : 0);
    if (value) {
      tabs[active].focus({ preventScroll: true });
      const bounds = home.getBoundingClientRect();
      if (bounds.top < -50 || bounds.bottom < 0) {
        home.scrollIntoView({ block: 'start', behavior: reduced.matches ? 'instant' : 'smooth' });
      }
    } else {
      (previous.getClientRects().length ? previous : menuButton).focus({ preventScroll: true });
      previous = primary;
    }
  }
  function setOpen(value, source) {
    if (source && home.contains(source)) previous = source;
    if (value === open) {
      if (value) render(true);
      return;
    }
    window.core3d?.setOpen(value);
    if (open !== value) render(value);
  }
  window.addEventListener('corechange', event => {
    if (typeof event.detail === 'boolean' && open !== event.detail) render(event.detail);
  });
  window.addEventListener('coreready', () => {
    window.core3d?.setOpen(open);
    window.core3d?.setLayer?.(open ? active : null);
  });
  triggers.forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    setOpen(!open, button);
  }));
  pick('.mc-close').addEventListener('click', () => setOpen(false));
  pick('.brand').addEventListener('click', () => { if (open) setOpen(false); });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (menuVisible()) {
      showMenu(false);
      menuButton.focus({ preventScroll: true });
    } else if (open && home.getBoundingClientRect().bottom > 0) {
      setOpen(false);
    }
  });
  const rotate = pick('.mc-drag');
  rotate.addEventListener('click', () => window.core3d?.turn(26));
  rotate.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    window.core3d?.turn(event.key === 'ArrowLeft' ? -12 : 12);
  });
  motion.addEventListener('click', () => {
    paused = !paused;
    home.classList.toggle('mc-paused', paused);
    motion.title = paused ? 'Retomar animação' : 'Pausar animação';
    motion.setAttribute('aria-label', motion.title);
    window.core3d?.setPaused(paused);
  });
  window.masterCoreOS = { open: () => setOpen(true), close: () => setOpen(false) };
})();
