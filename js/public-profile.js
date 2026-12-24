'use strict';

/* Perfil de una persona. El mismo diseño sirve para /profile/ y para «Mi perfil» en /account/.
 * Lo que se ve ya llega filtrado por la base según la privacidad de su dueño. */
(function () {
  if (window.LAQPProfileView) return;
  const C = window.LAQPCommunity;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const SECTIONS = { player: 'Jugadores favoritos', team: 'Equipos favoritos', manager: 'DTs favoritos', tactic: 'Tácticas guardadas', lineups: 'Alineaciones', ratings: 'Valoraciones' };
  const page = document.querySelector('[data-laqp-public-profile]');

  function memberSince(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Miembro de LAqP';
    return `Miembro desde ${new Intl.DateTimeFormat(window.LAQP_DATE_LOCALE || 'es-AR', { month: 'long', year: 'numeric' }).format(date)}`;
  }

  async function identity(profile) {
    const ids = [...(profile.fan_team_ids || []), profile.national_team_id].filter(Boolean);
    if (!ids.length) return null;
    const teams = await C.teams();
    const box = C.el('div', 'laqp-colours');
    const group = (label, list) => {
      const known = list.map(id => teams.get(id)).filter(Boolean);
      if (!known.length) return;
      const item = C.el('div', 'laqp-colours-group');
      item.append(C.el('span', 'laqp-colours-label', label));
      known.forEach(team => {
        const link = C.el('a', 'laqp-colours-team');
        link.href = team.url;
        const name = C.el('strong', '', team.name);
        name.dir = 'auto';
        link.append(C.crest(team.id, 40), name);
        item.append(link);
      });
      box.append(item);
    };
    group('Hincha de', profile.fan_team_ids || []);
    group('Selección', [profile.national_team_id].filter(Boolean));
    return box.childElementCount ? box : null;
  }

  async function shareProfile(profile) {
    const production = ['laqp.website', 'www.laqp.website'].includes(location.hostname);
    const url = `${production ? 'https://laqp.website' : location.origin}${C.profileUrl(profile)}`;
    try {
      await navigator.clipboard.writeText(url);
      C.toast('Enlace copiado');
    } catch { window.prompt('Copiá el enlace del perfil:', url); }
  }

  function hero(profile, options) {
    const root = C.el('header', `laqp-hero${profile.role === 'admin' ? ' is-official' : ''}`);
    const face = C.avatar(profile, 148);
    face.loading = 'eager';
    face.classList.add('laqp-hero-avatar');
    const copy = C.el('div', 'laqp-hero-copy');
    const title = C.el('div', 'laqp-hero-title');
    title.append(C.raw('h1', '', C.displayName(profile)));
    const role = C.badge(profile.role);
    if (role) title.append(role);
    copy.append(title, C.raw('p', 'laqp-hero-user', `@${profile.username}`));
    copy.append(profile.bio ? C.raw('p', 'laqp-hero-bio', profile.bio)
      : C.el('p', 'laqp-hero-bio is-empty', options.own ? 'Contá en pocas palabras de qué cuadro sos y qué te gusta del fútbol.' : 'Todavía no escribió su biografía.'));
    const facts = C.el('ul', 'laqp-hero-facts');
    const friends = C.el('li');
    const label = profile.friend_count === 1 ? '1 amigo' : `${profile.friend_count} amigos`;
    // La lista es privada: sólo su dueño tiene adónde ir. De los demás se ve la cantidad.
    if (options.own) friends.append(C.button(label, 'laqp-hero-friends', options.onFriends));
    else friends.textContent = label;
    facts.append(friends);
    facts.append(C.el('li', '', memberSince(profile.created_at)));
    copy.append(facts);
    const actions = C.el('div', 'laqp-hero-actions');
    if (options.own) actions.append(C.button('Editar perfil', 'laqp-primary-button', options.onEdit));
    else actions.append(C.relationActions(profile, profile.relation, { canRequest: profile.can_request, block: true, onChange: options.onRelation }));
    actions.append(C.button('Compartir perfil', 'laqp-secondary-button', () => shareProfile(profile)));
    root.append(face, copy, actions);
    void identity(profile).then(colours => {
      if (colours) copy.after(colours);
      // Los colores del club principal, de fondo.
      if (profile.fan_team_ids?.[0]) {
        const mark = C.crest(profile.fan_team_ids[0], 300);
        mark.className = 'laqp-hero-mark';
        root.prepend(mark);
      }
    });
    return root;
  }

  async function contentLink(type, id, commentId = '') {
    const item = await window.LAQPContentIndex.resolve(type, id);
    const kind = window.LAQPContentIndex.labels[type] || 'Publicación';
    return { title: item.title, kind, url: item.url && commentId ? `${item.url}#comment-${commentId}` : item.url };
  }

  // Miniatura de lo guardado: la cara del jugador, el escudo o una letra.
  function thumb(type, id, title) {
    if (type === 'team') return C.crest(id, 44);
    if (type === 'player') {
      const image = C.el('img', 'laqp-crest is-face');
      image.width = image.height = 44;
      image.alt = '';
      image.loading = 'lazy';
      image.src = `/img/players/player_${encodeURIComponent(id)}.webp`;
      image.addEventListener('error', () => { image.src = '/img/players/default.webp'; }, { once: true });
      return image;
    }
    const mark = C.el('span', 'laqp-crest is-letter', (title || '?').trim().charAt(0).toUpperCase());
    mark.dataset.noI18n = '';
    mark.setAttribute('aria-hidden', 'true');
    return mark;
  }

  // Fila compacta común a comentarios, guardados y valoraciones.
  function line({ media, title, url, note, extra, content }) {
    const item = C.el('li', 'laqp-line');
    if (media) item.append(media);
    const copy = C.el('div', 'laqp-line-copy');
    const heading = url ? C.el('a', '', title) : C.el('strong', '', title);
    if (url) heading.href = url;
    copy.append(heading);
    if (content) copy.append(content);
    if (note) copy.append(note);
    item.append(copy);
    if (extra) item.append(extra);
    return item;
  }

  function stars(value) {
    const node = C.el('span', 'laqp-stars', '★'.repeat(value) + '☆'.repeat(5 - value));
    node.dataset.noI18n = '';
    return node;
  }

  async function commentLine(comment, extra) {
    const target = await contentLink(comment.page_type, comment.page_id, comment.id);
    const visible = !comment.status || comment.status === 'visible';
    return line({
      media: thumb(comment.page_type, comment.page_id, target.title),
      title: `${target.kind} · ${target.title}`, url: visible ? target.url : '',
      content: comment.content ? C.raw('p', '', comment.content) : C.el('p', 'is-muted', 'Comentario eliminado'),
      note: C.timeAgo(comment.created_at), extra,
    });
  }

  async function savedLine(section, row, extra) {
    if (section === 'lineups') {
      return line({ media: thumb('lineup', '', row.name), title: row.name, url: `/tools/football-lineup-builder/?lineup=${encodeURIComponent(row.id)}`, note: C.timeAgo(row.updated_at), extra });
    }
    const target = await contentLink(row.item_type, row.item_id);
    return line({ media: thumb(row.item_type, row.item_id, target.title), title: target.title, url: target.url,
      note: row.rating ? stars(row.rating) : C.timeAgo(row.created_at), extra });
  }

  function block(title) {
    const root = C.el('section', 'laqp-block');
    const list = C.el('ul', 'laqp-lines');
    root.append(C.el('h2', '', title), list);
    return { root, list };
  }

  // Comentarios paginados de a diez.
  async function commentsBlock(profile, own) {
    const { root, list } = block('Últimos comentarios');
    const more = C.button('Ver más comentarios', 'laqp-secondary-button', () => load());
    let last = null;
    const load = async () => {
      more.disabled = true;
      const rows = await C.rpc('get_profile_comments', { p_user: profile.id, p_before: last });
      last = rows.at(-1)?.created_at || last;
      list.append(...await Promise.all(rows.map(row => commentLine(row))));
      more.hidden = rows.length < 10;
      more.disabled = false;
      if (!list.childElementCount) list.replaceWith(C.el('p', 'laqp-empty', own ? 'Todavía no publicaste comentarios.' : 'Todavía no publicó comentarios.'));
    };
    await load();
    root.append(more);
    return root;
  }

  async function sharedBlock(profile, section) {
    const { root, list } = block(SECTIONS[section]);
    const rows = await C.rpc('get_shared_section', { p_user: profile.id, p_section: section });
    if (!rows.length) return null;
    list.classList.add('is-grid');
    list.append(...await Promise.all(rows.map(row => savedLine(section, row))));
    return root;
  }

  function message(title, text) {
    const root = C.el('section', 'laqp-page-state');
    root.setAttribute('role', 'status');
    root.append(C.el('h1', '', title), C.el('p', '', text));
    return root;
  }

  async function load() {
    const params = new URLSearchParams(location.search);
    const id = params.get('id')?.trim() || '';
    const username = params.get('u')?.trim() || '';
    if (!UUID_RE.test(id) && !/^[A-Za-z0-9._]{3,24}$/.test(username)) {
      page.replaceChildren(message('Perfil inválido', 'El enlace de perfil no contiene un identificador válido.'));
      return;
    }
    try {
      const profile = await C.rpc('get_profile', UUID_RE.test(id) ? { p_id: id } : { p_username: username });
      if (!profile) {
        page.replaceChildren(message('No encontramos este perfil.', 'Es posible que la cuenta ya no exista o que el enlace sea incorrecto.'));
        return;
      }
      const own = profile.relation === 'self';
      const body = C.el('div', 'laqp-profile-body');
      const root = C.el('div', 'laqp-profile');
      root.append(hero(profile, {
        own, onEdit: () => location.assign(`${window.laqpHomeUrl?.() || '/'}account/#edit`), onRelation: () => load(),
        onFriends: () => location.assign(`${window.laqpHomeUrl?.() || '/'}account/#friends`),
      }), body);
      page.replaceChildren(root);
      document.title = `@${profile.username} | LAqP.website`;
      const parts = [
        ...(profile.shared_sections || []).map(section => sharedBlock(profile, section)),
        profile.show_comments ? commentsBlock(profile, own) : null,
      ].filter(Boolean);
      for (const part of parts) {
        const node = await part.catch(error => { console.warn('[LAqP Perfil]', error); return null; });
        if (node) body.append(node);
      }
      if (!body.childElementCount) body.append(C.el('p', 'laqp-empty', 'Esta persona prefiere no mostrar su actividad.'));
    } catch (error) {
      page.replaceChildren(message('No pudimos cargar este perfil.', C.errorText(error, 'Probá de nuevo más tarde.')));
    }
  }

  window.LAQPProfileView = Object.freeze({ hero, line, commentLine, savedLine, commentsBlock, SECTIONS });
  if (page) {
    // La relación depende de la sesión: se espera a conocerla para pedir el perfil una sola vez.
    let owner;
    const start = () => {
      const current = C.user()?.id || '';
      if (!window.LAQPAuth?.ready || owner === current) return;
      owner = current;
      void load();
    };
    document.addEventListener('laqp-auth-change', start);
    start();
  }
})();
