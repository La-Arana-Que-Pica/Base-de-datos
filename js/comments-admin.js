'use strict';

/* Panel de moderación (/account/comments/). La base decide quién puede usarlo: acá sólo se muestra. */
(function () {
  const root = document.querySelector('#admin-comments-content');
  if (!root) return;
  const VIEWS = [['reports', 'Reportes pendientes'], ['hidden', 'Comentarios ocultos'], ['restricted', 'Cuentas restringidas'], ['log', 'Registro']];
  const EMPTY = { reports: 'No hay reportes pendientes.', hidden: 'No hay comentarios ocultos.', restricted: 'No hay cuentas restringidas.', log: 'Todavía no hay acciones registradas.' };
  const REASONS = { spam: 'Spam', harassment: 'Insultos/acoso', inappropriate: 'Contenido inapropiado', other: 'Otro' };
  const ACTIONS = {
    comment_hidden: 'Ocultó un comentario', comment_deleted: 'Eliminó un comentario', comment_visible: 'Restauró un comentario',
    reports_dismissed: 'Descartó los reportes', user_restricted: 'Restringió la cuenta', user_released: 'Levantó la restricción',
    admin_assigned: 'Cuenta oficial asignada', admin_replaced: 'Cuenta oficial reemplazada',
  };
  let C;
  let owner;
  let body;
  let view = 'reports';

  const note = text => C.el('p', 'laqp-empty', text);

  function act(text, name, args, options = {}) {
    const node = C.button(text, options.danger ? 'laqp-quiet-button is-danger' : 'laqp-quiet-button', async () => {
      if (options.confirm && !window.confirm(options.confirm)) return;
      const extra = options.ask ? options.ask() : {};
      if (!extra) return;
      node.disabled = true;
      try { await C.rpc(name, { ...args, ...extra }); C.toast('Listo.'); await show(view); }
      catch (error) { C.toast(C.errorText(error), true); node.disabled = false; }
    });
    return node;
  }

  function restrict(person) {
    const label = C.el('label', 'laqp-mod-restrict');
    const select = C.el('select');
    select.append(...[['', 'Restringir…'], ['24', '1 día'], ['168', '7 días'], ['720', '30 días'], ['forever', 'Sin vencimiento']]
      .map(([value, text]) => { const option = C.el('option', '', text); option.value = value; return option; }));
    select.setAttribute('aria-label', 'Restringir la cuenta');
    select.addEventListener('change', async () => {
      const hours = select.value === 'forever' ? null : Number(select.value);
      if (!select.value) return;
      const reason = window.prompt('Motivo de la restricción:');
      if (reason === null) { select.value = ''; return; }
      try { await C.rpc('mod_restrict_user', { p_user: person.id, p_hours: hours, p_reason: reason }); C.toast('Cuenta restringida.'); await show(view); }
      catch (error) { C.toast(C.errorText(error), true); select.value = ''; }
    });
    label.append(select);
    return label;
  }

  async function commentRow(row) {
    const item = C.el('li', 'laqp-mod-row');
    const target = await window.LAQPContentIndex.resolve(row.page_type, row.page_id);
    const place = C.el('a', '', target.title);
    if (target.url) place.href = `${target.url}#comment-${row.id}`;
    const meta = C.el('p', 'laqp-mod-meta');
    meta.append(place, C.timeAgo(row.created_at));
    if (row.reports) {
      meta.append(C.el('span', 'laqp-status-pill is-hidden', row.reports === 1 ? '1 reporte' : `${row.reports} reportes`));
      row.reasons.forEach(reason => meta.append(C.el('span', 'laqp-status-pill', REASONS[reason] || reason)));
    }
    const actions = C.el('div', 'laqp-inline-actions');
    if (row.status === 'visible') actions.append(act('Ocultar', 'mod_set_comment', { p_comment: row.id, p_status: 'hidden' }));
    if (row.status === 'hidden') actions.append(act('Restaurar', 'mod_set_comment', { p_comment: row.id, p_status: 'visible' }));
    if (row.status !== 'deleted') actions.append(act('Eliminar', 'mod_set_comment', { p_comment: row.id, p_status: 'deleted' }, { danger: true, confirm: '¿Eliminar este comentario? No se puede deshacer.' }));
    if (row.reports) actions.append(act('Descartar reportes', 'mod_dismiss_reports', { p_comment: row.id }));
    if (row.author && !row.author.role) actions.append(restrict(row.author));
    item.append(C.personLink(row.author), meta, C.raw('p', 'laqp-comment-content', row.content), actions);
    return item;
  }

  function restrictedRow(row) {
    const item = C.el('li', 'laqp-mod-row');
    const meta = C.el('p', 'laqp-mod-meta');
    const until = row.until ? new Intl.DateTimeFormat(window.LAQP_DATE_LOCALE || 'es-AR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.until)) : '';
    meta.append(C.el('span', '', until ? `Hasta el ${until}` : 'Sin vencimiento'));
    item.append(C.personLink(row.author), meta);
    if (row.reason) item.append(C.raw('p', 'laqp-comment-content', row.reason));
    item.append(act('Levantar restricción', 'mod_restrict_user', { p_user: row.author.id, p_hours: 0 }));
    return item;
  }

  function logRow(row) {
    const item = C.el('li', 'laqp-mod-row');
    const meta = C.el('p', 'laqp-mod-meta');
    if (row.moderator) meta.append(C.raw('strong', '', `@${row.moderator.username}`));
    meta.append(C.el('span', '', ACTIONS[row.action] || row.action));
    if (row.author) meta.append(C.raw('span', '', `@${row.author.username}`));
    meta.append(C.timeAgo(row.created_at));
    item.append(meta);
    if (row.note) item.append(C.raw('p', 'laqp-comment-content', row.note));
    return item;
  }

  async function show(next) {
    view = next;
    root.querySelectorAll('.laqp-chip').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.view === view)));
    body.replaceChildren(note('Cargando…'));
    const list = C.el('ul', 'laqp-lines');
    const more = C.button('Ver más', 'laqp-secondary-button', () => load());
    let offset = 0;
    const load = async () => {
      const rows = await C.rpc('mod_list', { p_view: next, p_offset: offset });
      offset += rows.length;
      list.append(...await Promise.all(rows.map({ restricted: restrictedRow, log: logRow }[next] || commentRow)));
      more.hidden = rows.length < 20;
    };
    try { await load(); if (view === next) body.replaceChildren(...(offset ? [list, more] : [note(EMPTY[next])])); }
    catch (error) { body.replaceChildren(note(C.errorText(error, 'No pudimos cargar las herramientas de moderación.'))); }
  }

  async function start() {
    C = window.LAQPCommunity;
    if (!C || !window.LAQPAuth?.ready) return;
    const current = C.user()?.id || '';
    if (current === owner) return;
    owner = current;
    if (!owner) return root.replaceChildren(note('Iniciá sesión para acceder a moderación.'));
    const { data } = await C.client().from('staff_roles').select('role').eq('user_id', owner).maybeSingle();
    if (!data?.role) return root.replaceChildren(note('No tenés permisos de moderación.'));
    const head = C.el('header', 'laqp-panel-head');
    head.append(C.el('h1', '', 'Moderación'));
    const chips = C.el('div', 'laqp-chips');
    chips.setAttribute('role', 'group');
    chips.append(...VIEWS.map(([key, label]) => { const chip = C.button(label, 'laqp-chip', () => show(key)); chip.dataset.view = key; return chip; }));
    body = C.el('div');
    root.replaceChildren(head, chips, body);
    await show('reports');
  }

  document.addEventListener('laqp-auth-change', start);
  void Promise.resolve(window.LAQPAccountReady).then(start);
})();
