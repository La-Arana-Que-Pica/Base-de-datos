'use strict';

/* Campana de notificaciones. Sólo se carga con sesión iniciada.
 * No usa tiempo real: el contador se pide al entrar y al volver a la pestaña, como mucho cada dos minutos
 * y compartido entre páginas; la lista, recién al abrir el panel. */
(function () {
  if (window.LAQPNotifications) return window.LAQPNotifications.mount();
  const C = window.LAQPCommunity;
  const FRESH = 120000;
  const TEXT = {
    friend_request: 'te envió una solicitud de amistad',
    friend_accepted: 'aceptó tu solicitud de amistad',
    mention: 'te mencionó en un comentario',
    reply: 'respondió tu comentario',
  };
  const state = { root: null, unread: 0, items: null, next: null, busy: false };
  const cacheKey = () => `laqp-unread-${C.user()?.id}`;

  function remember(count) {
    state.unread = count;
    try { sessionStorage.setItem(cacheKey(), JSON.stringify({ count, at: Date.now() })); } catch { /* sin almacenamiento */ }
    paintCount();
  }

  async function refreshCount(force = false) {
    if (!C.user()) return;
    if (!force) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(cacheKey()) || 'null');
        if (saved && Date.now() - saved.at < FRESH) { state.unread = saved.count; return paintCount(); }
      } catch { /* se vuelve a pedir */ }
    }
    try { remember(await C.rpc('unread_notifications')); } catch (error) { console.warn('[LAqP Notificaciones]', error); }
  }

  function paintCount() {
    const root = state.root;
    if (!root) return;
    const counter = root.querySelector('.laqp-bell-count');
    counter.hidden = !state.unread;
    counter.textContent = state.unread > 99 ? '99+' : String(state.unread);
    root.querySelector('.laqp-bell-button').setAttribute('aria-label', state.unread ? `Notificaciones: ${state.unread} sin leer` : 'Notificaciones');
    const all = root.querySelector('[data-read-all]');
    if (all) all.disabled = !state.unread;
  }

  async function markRead(ids) {
    remember(await C.rpc('mark_notifications_read', { p_ids: ids }));
    state.items?.forEach(item => { if (!ids || ids.includes(item.id)) item.read = true; });
  }

  // La ruta sale del índice de contenido: se busca al abrir el aviso, no antes.
  async function destination(item) {
    if (!item.comment) return item.kind === 'friend_request' ? '/account/#friends' : C.profileUrl(item.actor);
    if (!window.LAQPContentIndex) await window.laqpLoadScript?.('/js/content-index.js?v=20261008a');
    return window.LAQPContentIndex.commentLink(item.comment.page_type, item.comment.page_id, item.comment.id);
  }

  async function open(item) {
    try {
      if (!item.read) await markRead([item.id]);
    } catch (error) { console.warn('[LAqP Notificaciones]', error); }
    const url = await destination(item);
    if (!url) return C.toast('Ese comentario ya no está disponible.', true);
    const lang = document.documentElement.lang;
    // Todas las secciones con comentarios existen en los cinco idiomas.
    const target = new URL(lang === 'es' || url.startsWith(`/${lang}/`) ? url : `/${lang}${url}`, location.origin);
    toggle(false);
    if (target.pathname === location.pathname && target.hash) {
      if (location.hash === target.hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
      else location.hash = target.hash;
    } else location.assign(target);
  }

  function row(item) {
    const line = C.el('li', `laqp-notice${item.read ? '' : ' is-unread'}`);
    const main = C.button('', 'laqp-notice-main', () => open(item));
    const copy = C.el('span', 'laqp-notice-copy');
    const title = C.el('span', 'laqp-notice-title');
    title.append(C.raw('strong', '', C.displayName(item.actor)), ' ', C.el('span', '', TEXT[item.kind] || 'tiene novedades para vos'));
    copy.append(title);
    if (item.comment?.excerpt) copy.append(C.raw('span', 'laqp-notice-excerpt', item.comment.excerpt));
    copy.append(C.timeAgo(item.created_at));
    main.append(C.avatar(item.actor, 40), copy);
    line.append(main);
    if (!item.read) {
      const read = C.button('', 'laqp-notice-read', async () => {
        read.disabled = true;
        try { await markRead([item.id]); paintList(); } catch (error) { C.toast(C.errorText(error), true); read.disabled = false; }
      });
      read.setAttribute('aria-label', 'Marcar como leída');
      read.title = 'Marcar como leída';
      line.append(read);
    }
    return line;
  }

  function paintList() {
    const body = state.root.querySelector('.laqp-bell-body');
    if (!state.items?.length) {
      body.replaceChildren(C.el('p', 'laqp-bell-empty', state.items ? 'No tenés notificaciones por ahora.' : 'Cargando…'));
      return;
    }
    const list = C.el('ul', 'laqp-notices');
    list.append(...state.items.map(row));
    body.replaceChildren(list);
    if (state.next) body.append(C.button('Ver anteriores', 'laqp-quiet-button', () => load(state.next)));
    paintCount();
  }

  async function load(before = null) {
    if (state.busy) return;
    state.busy = true;
    try {
      const page = await C.rpc('get_notifications', { p_before: before });
      state.items = before ? [...state.items, ...page.items] : page.items;
      state.next = page.next;
      remember(page.unread);
      paintList();
    } catch (error) {
      state.root.querySelector('.laqp-bell-body').replaceChildren(C.el('p', 'laqp-bell-empty', C.errorText(error, 'No pudimos cargar tus notificaciones.')));
    } finally { state.busy = false; }
  }

  function toggle(show) {
    const trigger = state.root.querySelector('.laqp-bell-button');
    const panel = state.root.querySelector('.laqp-bell-panel');
    panel.hidden = !show;
    trigger.setAttribute('aria-expanded', String(show));
    if (show) {
      document.querySelector('.laqp-user-menu[open]')?.removeAttribute('open');
      paintList();
      void load();
    }
  }

  function build() {
    const root = C.el('div', 'laqp-bell');
    const trigger = C.button('', 'laqp-bell-button', () => toggle(panel.hidden));
    trigger.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 6-3 7-3 8h18c0-1-3-2-3-8M10 21h4"/></svg><span class="laqp-bell-count" data-no-i18n hidden></span>';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'laqp-bell-panel');
    const panel = C.el('section', 'laqp-bell-panel');
    panel.id = 'laqp-bell-panel';
    panel.hidden = true;
    panel.setAttribute('aria-label', 'Notificaciones');
    const head = C.el('header', 'laqp-bell-head');
    const all = C.button('Marcar todas como leídas', 'laqp-quiet-button', async () => {
      all.disabled = true;
      try { await markRead(null); paintList(); } catch (error) { C.toast(C.errorText(error), true); }
      paintCount();
    });
    all.dataset.readAll = '';
    head.append(C.el('h2', '', 'Notificaciones'), all);
    panel.append(head, C.el('div', 'laqp-bell-body'));
    root.append(trigger, panel);
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) { toggle(false); trigger.focus(); }
    });
    return root;
  }

  // La cabecera de la cuenta se repinta con cada cambio de perfil: la campana se vuelve a colocar, no se rehace.
  function mount() {
    const control = document.querySelector('#laqp-account-control');
    if (!control || !C.user()) {
      state.root?.remove();
      state.root = null; state.items = null; state.unread = 0;
      return;
    }
    if (!state.root) { state.root = build(); void refreshCount(); }
    if (state.root.parentElement !== control) control.prepend(state.root);
    paintCount();
  }

  document.addEventListener('click', event => {
    if (state.root && !state.root.querySelector('.laqp-bell-panel').hidden && !event.composedPath().includes(state.root)) toggle(false);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshCount(); });
  document.addEventListener('laqp-relation-change', () => { if (state.root) void refreshCount(true); });
  document.addEventListener('laqp-header-render', mount);
  window.LAQPNotifications = Object.freeze({ mount, refresh: () => refreshCount(true) });
  mount();
})();
