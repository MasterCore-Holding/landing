(() => {
  const scene = document.querySelector('.scene');
  const piece = scene.querySelector('.sculpture');
  const atlas = new Image();
  atlas.onload = () => {
    if (window.mcSequence?.sculpture && document.createElement('canvas').getContext('2d')) {
      piece.append(window.mcSequence.sculpture(atlas, 3));
    }
  };
  atlas.src = '/assets/mastercore-v3/acervo.webp';

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function reset() {
    piece.style.removeProperty('--pitch');
    piece.style.removeProperty('--yaw');
  }
  function tilt(event) {
    if (reduced.matches || !event.isPrimary) return;
    const box = scene.getBoundingClientRect();
    const axis = value => Math.max(-1, Math.min(1, 2 * value - 1));
    piece.style.setProperty('--pitch', -10 * axis((event.clientY - box.top) / box.height) + 'deg');
    piece.style.setProperty('--yaw', 14 * axis((event.clientX - box.left) / box.width) + 'deg');
  }
  scene.addEventListener('pointerdown', event => {
    if (!reduced.matches && event.isPrimary) scene.setPointerCapture(event.pointerId);
    tilt(event);
  });
  scene.addEventListener('pointermove', tilt);
  for (const type of ['pointerleave', 'pointerup', 'pointercancel']) {
    scene.addEventListener(type, reset);
  }
  reduced.addEventListener('change', reset);
})();
