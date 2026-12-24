/* Spider Patch · página de lanzamiento: visor de capturas y sección activa.
   Sin JavaScript las capturas son enlaces comunes. */
(() => {
  'use strict';
  const root = document.querySelector('.sl');
  if (!root) return;

  // Sección visible en la navegación rápida.
  const nav = root.querySelector('.sl-nav > div');
  const links = nav ? [...nav.querySelectorAll('a')] : [];
  if (links.length && 'IntersectionObserver' in window) {
    const sections = links.map(a => document.getElementById(a.getAttribute('href').slice(1)));
    const mark = active => links.forEach((link, i) => {
      if (sections[i] !== active) { link.removeAttribute('aria-current'); return; }
      if (link.hasAttribute('aria-current')) return;
      link.setAttribute('aria-current', 'true');
      const a = link.getBoundingClientRect(), b = nav.getBoundingClientRect();
      if (a.left < b.left || a.right > b.right) nav.scrollBy({ left: a.left - b.left - 20 });
    });
    const observer = new IntersectionObserver(entries => {
      entries.filter(x => x.isIntersecting).forEach(x => mark(x.target));
    }, { rootMargin: '-35% 0px -60% 0px' });
    [root.querySelector('.sl-hero'), root.querySelector('.sl-stats'), ...sections].filter(Boolean).forEach(x => observer.observe(x)); // en la portada no se marca ninguna
  }

  // Visor de capturas.
  const viewer = root.querySelector('.sl-viewer');
  if (!viewer || !viewer.showModal) return;
  const shots = [...root.querySelectorAll('[data-sl-shot]')];
  const image = viewer.querySelector('img'), caption = viewer.querySelector('figcaption');
  let current = 0;
  const show = index => {
    current = (index + shots.length) % shots.length;
    const thumb = shots[current].querySelector('img');
    image.src = shots[current].href;
    image.alt = thumb.alt;
    caption.textContent = thumb.alt;
  };
  shots.forEach((shot, i) => shot.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    show(i);
    viewer.showModal();
  }));
  viewer.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.sl;
    if (action === 'prev') show(current - 1);
    else if (action === 'next') show(current + 1);
    else if (action === 'close' || event.target === viewer) viewer.close();
  });
  viewer.addEventListener('keydown', event => {
    const forward = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const back = forward === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight';
    if (event.key === forward) show(current + 1);
    else if (event.key === back) show(current - 1);
  });
  viewer.addEventListener('close', () => shots[current].focus());
})();
