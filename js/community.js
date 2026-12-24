'use strict';

/* Piezas compartidas de la comunidad: personas, amistad, errores y fechas.
 * Lo cargan comentarios, perfiles, cuenta y campana. Todo texto de usuarios entra por textContent. */
(function () {
  if (window.LAQPCommunity) return;
  const client = () => window.LAQP_SUPABASE || window.LAQPCreateSupabaseClient?.() || null;
  const user = () => window.LAQPAuth?.user || null;
  const DEFAULT_AVATAR = '/assets/avatars/avatar-1.webp';
  let teamsPromise = null;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  // Texto que escribió una persona: nunca se traduce.
  function raw(tag, className, text) {
    const node = el(tag, className, text);
    node.dataset.noI18n = '';
    node.dir = 'auto';
    return node;
  }

  function button(text, className, handler) {
    const node = el('button', className, text);
    node.type = 'button';
    if (handler) node.addEventListener('click', handler);
    return node;
  }

  async function rpc(name, args) {
    const { data, error } = await client().rpc(name, args);
    if (error) throw error;
    return data;
  }

  // Los avatares predeterminados se guardan como .svg (1,5 MB); se muestran en su versión WebP de 20 KB.
  function avatarUrl(value) {
    const url = String(value || '').trim();
    const local = url.match(/^\/assets\/avatars\/(avatar-[1-4])\.svg$/);
    if (local) return `/assets/avatars/${local[1]}.webp`;
    if (/^https:\/\/lh3\.googleusercontent\.com\//i.test(url)) return url;
    const project = window.LAQP_SUPABASE_CONFIG?.url || 'https://npyvbqzgcdoujfxefsdr.supabase.co';
    return url.startsWith(`${project}/storage/v1/object/public/avatars/`) ? url : DEFAULT_AVATAR;
  }

  function avatar(person, size) {
    const image = el('img', 'laqp-avatar');
    image.width = image.height = size;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => { image.src = DEFAULT_AVATAR; }, { once: true });
    image.src = avatarUrl(person?.avatar_url);
    return image;
  }

  const displayName = person => person?.display_name || person?.username || 'Usuario de LAqP';
  const profileUrl = person => `/profile/?id=${encodeURIComponent(person.id)}`;

  // Distinción de la administración. El rol siempre viene de la base (staff_roles).
  function badge(role) {
    if (role !== 'admin' && role !== 'moderator') return null;
    const node = el('span', `laqp-role-badge is-${role}`, role === 'admin' ? 'Administrador' : 'Moderador');
    if (role === 'admin') node.title = 'Cuenta oficial de LAqP';
    return node;
  }

  function personLink(person) {
    const link = el('a', 'laqp-person');
    link.href = profileUrl(person);
    const copy = el('span', 'laqp-person-copy');
    const name = el('span', 'laqp-person-name');
    name.append(raw('strong', '', displayName(person)));
    const role = badge(person.role);
    if (role) name.append(role);
    copy.append(name, raw('small', '', `@${person.username}`));
    link.append(avatar(person, 44), copy);
    return link;
  }

  const UNITS = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  function timeAgo(value) {
    const date = new Date(value);
    const node = el('time');
    node.dataset.noI18n = '';
    if (Number.isNaN(date.getTime())) return node;
    const locale = window.LAQP_DATE_LOCALE || 'es-AR';
    const seconds = Math.round((date.getTime() - Date.now()) / 1000);
    const [unit, size] = UNITS.find(([, length]) => Math.abs(seconds) >= length) || ['second', 1];
    node.dateTime = date.toISOString();
    node.title = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(date);
    node.textContent = unit === 'second'
      ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(0, 'second')
      : new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'long' }).format(Math.trunc(seconds / size), unit);
    return node;
  }

  const ERRORS = {
    login_required: 'Iniciá sesión para continuar.',
    account_restricted: 'Tu cuenta tiene una restricción temporal para participar.',
    rate_limited: 'Hiciste muchas acciones seguidas. Esperá un rato y probá de nuevo.',
    relation_unavailable: 'No podés interactuar con esta persona.',
    requests_closed: 'Esta persona no recibe solicitudes de amistad.',
    request_not_found: 'Esa solicitud ya no está disponible.',
    comment_unavailable: 'Ese comentario ya no está disponible.',
    username_reserved: 'Ese nombre está reservado para el equipo de LAqP.',
    cannot_block_admin: 'No se puede bloquear a la cuenta oficial.',
    cannot_restrict_staff: 'No se puede restringir a una persona del equipo.',
  };
  function errorText(error, fallback) {
    console.warn('[LAqP Comunidad]', error);
    const message = String(error?.message || '');
    const known = Object.keys(ERRORS).find(key => message.includes(key));
    if (known) return ERRORS[known];
    if (/fetch|network/i.test(message)) return 'No pudimos conectarnos. Revisá tu conexión e intentá otra vez.';
    return fallback || 'No pudimos completar la operación.';
  }

  // Aviso breve, igual en todas las pantallas.
  function toast(text, isError = false) {
    let node = document.querySelector('.laqp-toast');
    if (!node) {
      node = el('div', 'laqp-toast');
      node.setAttribute('role', 'status');
      document.body.append(node);
    }
    node.textContent = text;
    node.classList.toggle('is-error', isError);
    node.classList.add('is-visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('is-visible'), 3600);
  }

  async function friendAction(person, action) {
    const relation = await rpc('friend_action', { p_user: person.id, p_action: action });
    document.dispatchEvent(new CustomEvent('laqp-relation-change', { detail: { id: person.id, relation, action } }));
    return relation;
  }

  // Botones según la relación. Se repintan solos después de cada acción.
  function relationActions(person, relation, options = {}) {
    const root = el('div', 'laqp-relation');
    const run = async (action, confirmText) => {
      if (confirmText && !window.confirm(confirmText)) return;
      root.querySelectorAll('button').forEach(node => { node.disabled = true; });
      try {
        paint(await friendAction(person, action));
        options.onChange?.(action);
      } catch (error) {
        toast(errorText(error), true);
        paint(relation);
      }
    };
    const paint = next => {
      relation = next;
      const nodes = {
        guest: () => [button('Agregar a amigos', 'laqp-primary-button', () => window.LAQPAuth?.open('login'))],
        none: () => options.canRequest === false ? [] : [button('Agregar a amigos', 'laqp-primary-button', () => run('request'))],
        outgoing: () => [button('Cancelar solicitud', 'laqp-secondary-button', () => run('cancel'))],
        incoming: () => [button('Aceptar', 'laqp-primary-button', () => run('accept')), button('Rechazar', 'laqp-secondary-button', () => run('decline'))],
        friends: () => [button('Eliminar amistad', 'laqp-secondary-button', () => run('remove', '¿Querés eliminar esta amistad?'))],
        blocked: () => [button('Desbloquear', 'laqp-secondary-button', () => run('unblock'))],
        self: () => [],
      }[relation]?.() || [];
      if (options.block && ['none', 'outgoing', 'incoming', 'friends'].includes(relation) && person.role !== 'admin') {
        nodes.push(button('Bloquear', 'laqp-quiet-button', () => run('block', '¿Querés bloquear a esta persona? Dejarán de ser amigos y no podrá responderte ni mencionarte.')));
      }
      root.replaceChildren(...nodes);
    };
    paint(relation);
    return root;
  }

  // Clubes y selecciones (19 KB): sólo se pide al mostrar o editar un perfil que los usa.
  function teams() {
    teamsPromise ||= fetch('/database/community-teams.json')
      .then(response => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
      .then(rows => new Map(rows.map(([id, name, slug, national]) => [id, { id, name, url: `/spider-patch-db/teams/${slug}/`, national: Boolean(national) }])))
      .catch(error => { teamsPromise = null; console.warn('[LAqP Comunidad]', error); return new Map(); });
    return teamsPromise;
  }

  function crest(teamId, size) {
    const image = el('img', 'laqp-crest');
    image.width = image.height = size;
    image.alt = '';
    image.loading = 'lazy';
    image.src = `/img/teams/${encodeURIComponent(teamId)}.webp`;
    image.addEventListener('error', () => { image.src = '/img/teams/default.webp'; }, { once: true });
    return image;
  }

  window.LAQPCommunity = Object.freeze({
    client, user, el, raw, button, rpc, avatarUrl, avatar, displayName, profileUrl, badge, personLink,
    timeAgo, errorText, toast, friendAction, relationActions, teams, crest,
  });
})();
