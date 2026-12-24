/* Portadas de LAqP — rotaciones «Del campo al juego» y «Hora de jugar», selector de Herramientas
 * e invitación de Discord. Sin JS queda la primera pieza de cada bloque, ambos listados de
 * herramientas visibles y los enlaces reales. Diseño aprobado «Inicio y navegación general». */
(function () {
  'use strict';
  const root = document.querySelector('body.laqp-home');
  if (!root) return;

  // Imágenes de las piezas no visibles: se cargan solo cuando se muestran.
  const loadImages = card => card.querySelectorAll('img[data-src]').forEach(img => {
    if (img.dataset.srcset) img.srcset = img.dataset.srcset;
    img.src = img.dataset.src;
    img.removeAttribute('data-src');
    img.removeAttribute('data-srcset');
  });

  // Elección por día UTC al cargar; no avanza sola, ni al cambiar de pestaña ni al pasar el puntero.
  const day = Math.floor(Date.now() / 86400000);
  document.querySelectorAll('.laqp-home .rotation').forEach(section => {
    const cards = [...section.querySelectorAll('.deck > a')];
    const controls = section.querySelector('.rot-nav');
    if (!cards.length || !controls) return;
    if (cards.length < 2) { section.classList.add('single'); return; }
    // Hora de jugar: la votación tiene prioridad (Top, Ahorcado, Top, ranking, Top, Tier List, Ahorcado).
    const wheel = section.classList.contains('arcade') && cards.length === 4 ? [0, 1, 0, 2, 0, 3, 1] : cards.map((_, i) => i);
    let index = wheel[day % wheel.length];
    const live = document.createElement('span');
    live.className = 'sr';
    live.setAttribute('role', 'status');
    section.append(live);
    const show = step => {
      index = (index + step + cards.length) % cards.length;
      cards.forEach((card, i) => {
        const visible = i === index;
        card.inert = !visible;
        card.classList.toggle('visible', visible);
        card.setAttribute('aria-hidden', String(!visible));
        if (visible) loadImages(card);
      });
      const count = (index + 1) + ' / ' + cards.length;
      controls.querySelector('bdi').textContent = count;
      if (step) live.textContent = cards[index].dataset.name + ' · ' + count;
    };
    controls.querySelectorAll('button').forEach((button, i) => { button.addEventListener('click', () => show(i ? 1 : -1)); });
    show(0);
    section.classList.add('ready');
  });

  // Herramientas: «Armá tu equipo» y «Editores» sin recargar ni guardar preferencias.
  const tools = document.querySelector('.laqp-home .tools');
  if (tools) {
    const buttons = [...tools.querySelectorAll('.switch button')];
    const lists = [...tools.querySelectorAll('.list')];
    const select = n => {
      buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(n === j)));
      lists.forEach((list, j) => { list.hidden = n !== j; });
    };
    buttons.forEach((button, i) => button.addEventListener('click', () => select(i)));
    tools.querySelector('.switch').hidden = false;
    tools.classList.add('enhanced');
    select(0);
  }

  // Discord: solo con una invitación válida en /database/community.json; sin ella no hay enlace.
  const discord = document.querySelector('.laqp-home [data-home-discord]');
  if (discord && typeof window.laqpCommunityConfig === 'function') {
    window.laqpCommunityConfig().then(config => {
      const invite = config && config.discord && config.discord.inviteUrl;
      if (!invite) return;
      const url = new URL(invite);
      if (url.protocol !== 'https:' || !['discord.gg', 'discord.com'].includes(url.hostname) || !url.pathname.slice(1)) return;
      discord.href = url.href;
      discord.hidden = false;
    }).catch(() => {});
  }
})();
