/* Spider Patch · interacciones del centro multilingüe (/spider-patch/).
   Todo el contenido funciona sin JavaScript; esto solo agrega comodidad. */
(() => {
  'use strict';
  const root = document.documentElement;
  const lang = root.dataset.spiderLanguage || 'es';
  const rtl = root.dir === 'rtl';
  // Idioma: misma preferencia que el resto de LAqP (laqpDatabaseLanguage, la que guarda el pie global).
  // Se sigue leyendo la clave anterior de Spider Patch para quien ya la tenía guardada.
  const KEY = 'laqpDatabaseLanguage';
  const LEGACY_KEY = 'laqp-spider-language';

  // El pie tiene enlaces reales; se recuerda la elección para las entradas en español.
  const preview = new URL(location.href).searchParams.has('preview');
  let stored = null;
  try { stored = localStorage.getItem(KEY) || localStorage.getItem(LEGACY_KEY); } catch { /* sin almacenamiento */ }
  const languages = ['es', 'en', 'pt', 'it', 'ar'];
  if (lang === 'es' && !preview && languages.includes(stored) && stored !== 'es') {
    const link = document.querySelector('#site-footer a[data-laqp-language="' + stored + '"]');
    if (link) { location.replace(link.getAttribute('href') + location.search + location.hash); return; }
  } else if (!preview) {
    try { localStorage.setItem(KEY, lang); localStorage.removeItem(LEGACY_KEY); } catch { /* sin almacenamiento */ }
  }
  document.addEventListener('click', event => {
    const link = event.target.closest('#site-footer a[data-laqp-language]');
    if (link) try { localStorage.setItem(KEY, link.dataset.laqpLanguage); } catch { /* sin almacenamiento */ }
  });

  // Portada · Soundtracks: con varias publicadas, una carátula al azar elegida una sola vez al cargar.
  // Sin rotación, controles ni temporizadores; sin JS queda la primera, ya presente en el HTML.
  const disc = document.querySelector('.sp-music img.sp-disc[data-sp-covers]');
  if (disc) {
    try {
      const covers = JSON.parse(disc.dataset.spCovers);
      if (covers.length > 1) {
        const pick = covers[Math.floor(Math.random() * covers.length)];
        const source = disc.closest('picture')?.querySelector('source');
        if (source) { if (pick.srcset) source.srcset = pick.srcset; else source.remove(); }
        disc.src = pick.src;
        disc.alt = pick.alt;
      }
    } catch { /* se conserva la carátula inicial */ }
  }

  // Copiar contraseña con confirmación accesible; la selección manual sigue disponible.
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-copy-password]');
    if (!button) return;
    const status = button.parentElement.querySelector('.sp-copy-status');
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(button.dataset.copyPassword);
      else {
        const area = document.createElement('textarea');
        area.value = button.dataset.copyPassword; area.style.position = 'fixed'; area.style.opacity = '0';
        document.body.append(area); area.select();
        const copied = document.execCommand('copy'); area.remove(); button.focus();
        if (!copied) throw Error('copy');
      }
      if (status) status.textContent = button.dataset.copied;
    } catch { if (status) status.textContent = button.dataset.copyError; }
  });

  // Tutorial: el reproductor se carga solo bajo acción, en el segundo indicado.
  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-sp-video]');
    if (!trigger) return;
    const box = trigger.closest('.sp-official');
    if (!box || box.querySelector('iframe')) return;
    event.preventDefault();
    const start = parseInt(trigger.dataset.start || '0', 10) || 0;
    const frame = document.createElement('iframe');
    frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(trigger.dataset.spVideo)
      + '?autoplay=1&rel=0' + (start ? '&start=' + start : '');
    frame.title = trigger.dataset.title || 'YouTube';
    frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    const image = box.querySelector('picture') || box.querySelector('img');
    if (image) image.replaceWith(frame); else box.prepend(frame);
    if (trigger.tagName === 'A') delete trigger.dataset.spVideo; else trigger.hidden = true;
    frame.focus();
  });

  // Historial: desplazamiento nativo con controles accesibles cuando desborda.
  document.querySelectorAll('[data-sp-carousel]').forEach(track => {
    const controls = document.createElement('div');
    controls.className = 'sp-carousel-controls';
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', track.dataset.label || '');
    const make = (label, symbol, dir) => {
      const button = document.createElement('button');
      button.type = 'button'; button.setAttribute('aria-label', label); button.textContent = symbol;
      button.addEventListener('click', () => {
        const item = track.querySelector('article');
        const step = item ? item.getBoundingClientRect().width + 16 : track.clientWidth * 0.8;
        track.scrollBy({ left: dir * step * (rtl ? -1 : 1), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      });
      return button;
    };
    const prev = make(track.dataset.prev || 'Anterior', rtl ? '→' : '←', -1);
    const next = make(track.dataset.next || 'Siguiente', rtl ? '←' : '→', 1);
    controls.append(prev, next);
    track.after(controls);
    const update = () => {
      const overflow = track.scrollWidth > track.clientWidth + 2;
      controls.classList.toggle('sp-active', overflow);
      const position = Math.abs(track.scrollLeft);
      prev.disabled = position < 4;
      next.disabled = position + track.clientWidth >= track.scrollWidth - 4;
    };
    track.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    track.addEventListener('focusin', event => event.target.closest('article')?.scrollIntoView({ block: 'nearest', inline: 'start' }));
    update();
  });

  // Biblioteca musical: filtros locales por categoría (sin JS se ven todos los álbumes).
  const filters = document.querySelector('[data-sp-filters]');
  if (filters) {
    const cards = [...document.querySelectorAll('.sp-shelf .sp-record[data-family]')];
    filters.hidden = false;
    filters.addEventListener('click', event => {
      const button = event.target.closest('[data-sp-filter]');
      if (!button) return;
      filters.querySelectorAll('[data-sp-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      const family = button.dataset.spFilter;
      cards.forEach(card => { card.hidden = Boolean(family) && card.dataset.family !== family; });
    });
  }

  // Buscador de canciones: sin distinción de tildes ni mayúsculas; conserva numeración y orden.
  const panel = document.querySelector('[data-sp-search]');
  const input = document.getElementById('sp-song-query');
  const list = document.querySelector('.sp-songs');
  if (panel && input && list) {
    panel.hidden = false;
    const rows = [...list.querySelectorAll('li')];
    const status = document.querySelector('.sp-search-status');
    const clear = panel.querySelector('[data-sp-search-clear]');
    const fold = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const index = rows.map(row => fold(row.textContent));
    const run = () => {
      const query = fold(input.value);
      let shown = 0;
      rows.forEach((row, i) => { const match = !query || index[i].includes(query); row.hidden = !match; if (match) shown++; });
      if (clear) clear.hidden = !query;
      if (status) status.textContent = !query ? '' : shown ? input.dataset.count.replace('{n}', shown).replace('{total}', rows.length) : input.dataset.none;
    };
    input.addEventListener('input', run);
    input.addEventListener('keydown', event => { if (event.key === 'Escape') { input.value = ''; run(); } });
    clear?.addEventListener('click', () => { input.value = ''; run(); input.focus(); });
  }
})();
