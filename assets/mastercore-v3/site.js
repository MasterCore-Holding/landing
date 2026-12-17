(() => {
  'use strict';
  document.documentElement.classList.add('js');
  const get = id => document.getElementById(id);
  const tabs = Array.from(document.querySelectorAll('.companies [role="tab"]'));
  const works = get('gallery');
  function show(index, focus=false) {
    tabs.forEach((tab, i) => {
      const selected = index === i;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      get(tab.getAttribute('aria-controls')).hidden = !selected;
    });
    if (focus) tabs[index].focus({preventScroll:true});
  }
  window.mcSelect = show;
  show(0);
  function select(index, focus = false) {
    if (!window.mcJourney?.go(index, focus)) {
      show(index, focus);
      const section = get('showcase');
      if (section.getBoundingClientRect().top > innerHeight * .25) {
        section.scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});
      }
    }
    const hash = '#' + tabs[index].id;
    if (location.hash !== hash) history.replaceState(null,'',hash);
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(index));
    tab.addEventListener('keydown', evt => {
      const offset = matchMedia('(max-width:760px)').matches ? 2 : 1;
      const next = {ArrowRight:index+1, ArrowLeft:index-1, ArrowDown:index+offset, ArrowUp:index-offset, Home:0, End:tabs.length-1}[evt.key];
      if (!Number.isInteger(next)) return;
      evt.preventDefault();
      select((next + tabs.length) % tabs.length, true);
    });
  });
  let gesture = null;
  works.addEventListener('touchstart', e => {
    gesture = e.touches.length === 1 ? e.touches[0] : null;
  }, {passive:true});
  works.addEventListener('touchcancel', () => {gesture=null}, {passive:true});
  works.addEventListener('touchend', e => {
    if (!gesture || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - gesture.clientX;
    const dy = e.changedTouches[0].clientY - gesture.clientY;
    gesture = null;
    if (Math.abs(dx) < 55 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    const prev = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
    select((prev - Math.sign(dx) + tabs.length) % tabs.length);
  }, {passive:true});

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function navigate(hash, clicked=false) {
    const i = tabs.findIndex(el => '#' + el.id === hash);
    if (i >= 0) {
      if (!window.mcJourney?.go(i)) {
        show(i);
        get('showcase').scrollIntoView({behavior:'instant',block:'start'});
      }
      if (clicked) tabs[i].focus({preventScroll:true});
      return true;
    }
    // Preserve the previous public link to the partnership offer.
    const item = get(hash === '#parceria' ? 'parcerias' : hash.slice(1));
    if (!item) return false;
    if (item.matches('details')) {
      item.open=true;
      const el = item.closest('.routes') || item;
      el.scrollIntoView({behavior:clicked && !reduced.matches?'smooth':'instant',block:'start'});
      if (clicked) item.querySelector('summary').focus({preventScroll:true});
      return true;
    }
    return false;
  }
  document.addEventListener('click',ev=>{
    const target = ev.target.closest('a[href^="#"]');
    if(!target||ev.defaultPrevented||ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.altKey||ev.button!==0) return;
    const hash=target.getAttribute('href');
    if(navigate(hash,true)){
      ev.preventDefault();
      if(location.hash!==hash) history.pushState(null,'',hash);
    }
  });
  window.addEventListener('hashchange',()=>navigate(location.hash));
  window.addEventListener('load',()=>{if(location.hash)navigate(location.hash)},{once:true});
  const modal = get('movie'), film=modal.querySelector('video');
  let before=null;
  document.querySelectorAll('[data-movie]').forEach(btn=>btn.addEventListener('click',()=>{
    before=btn;
    modal.showModal();
    film.play().catch(()=>{film.controls=true;});
  }));
  modal.querySelector('button').addEventListener('click',()=>modal.close());
  modal.addEventListener('click',e=>{if(e.target===modal)modal.close();});
  modal.addEventListener('close',()=>{
    film.pause();film.currentTime=0;
    before?.focus({preventScroll:true});
  });
  document.querySelector('footer .brand')?.addEventListener('click',()=>window.masterCoreOS?.close());
  document.querySelectorAll('.routes,.outline').forEach(group=>{
    group.addEventListener('toggle',e=>{
      if(!e.target.open || !e.target.matches('details'))return;
      group.querySelectorAll('details[open]').forEach(el=>{if(el!==e.target) el.open=false;});
    },true);
  });
})();
