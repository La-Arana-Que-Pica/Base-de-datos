'use strict';

/* Comentarios de jugadores, equipos, tácticas, DTs y descargas.
 * Una consulta trae la página completa (autores, likes, menciones y primeras respuestas); después de cada
 * acción se actualiza sólo el hilo afectado. Las reglas las aplica la base: supabase/comunidad/. */
(function () {
  if (window.LAQPComments) return window.LAQPComments.mount();
  const C = window.LAQPCommunity;
  const { el, button } = C;
  const MAX_LENGTH = 1000;
  const TYPES = ['player', 'team', 'tactic', 'download', 'manager'];
  const SORTS = [['recent', 'Más recientes'], ['oldest', 'Más antiguos'], ['likes', 'Con más likes']];
  const state = { host: null, type: '', id: '', sort: 'recent', rows: [], total: 0, more: false, revision: 0, owner: undefined, staff: '' };

  function errorText(error, fallback) {
    const message = String(error?.message || '').toLowerCase();
    if (String(error?.code) === '23505') return 'Ya reportaste este comentario.';
    if (message.includes('demasiado rápido')) return 'Esperá unos segundos antes de volver a publicar.';
    if (message.includes('comentario principal')) return 'No se pudo responder a ese comentario.';
    return C.errorText(error, fallback);
  }

  const hashTarget = () => location.hash.match(/^#comment-([0-9a-f-]{36})$/i)?.[1] || '';
  const findRow = id => state.rows.find(row => row.id === id || row.replies.some(reply => reply.id === id));

  // ── Texto con menciones: siempre texto plano, el vínculo sale del ID guardado ──
  function paintContent(node, row) {
    const byHandle = new Map((row.mentions || []).map(item => [item.handle.toLowerCase(), item]));
    let rest = row.content;
    const pattern = /@([A-Za-z0-9._]{3,24})/g;
    let from = 0;
    for (let match = pattern.exec(rest); match; match = pattern.exec(rest)) {
      let handle = match[1].toLowerCase();
      if (!byHandle.has(handle)) handle = handle.replace(/\.+$/, '');
      const person = byHandle.get(handle);
      if (!person) continue;
      node.append(rest.slice(from, match.index));
      const link = el('a', 'laqp-mention', `@${person.username}`);
      link.href = C.profileUrl(person);
      link.dir = 'ltr';
      node.append(link);
      from = match.index + 1 + handle.length;
    }
    node.append(rest.slice(from));
    return node;
  }

  // ── Selector de personas al escribir @ ──────────────────────────────────
  const found = new Map();
  function mentionPicker(textarea, holder) {
    const list = el('ul', 'laqp-mentions');
    list.id = `laqp-mentions-${Math.random().toString(36).slice(2)}`;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Mencionar a alguien');
    list.hidden = true;
    holder.append(list);
    textarea.setAttribute('aria-autocomplete', 'list');
    textarea.setAttribute('aria-controls', list.id);
    let people = [];
    let active = 0;
    let timer;
    let turn = 0;
    const query = () => textarea.value.slice(0, textarea.selectionStart).match(/(?:^|[^A-Za-z0-9._@])@([A-Za-z0-9._]{0,24})$/)?.[1];
    const close = () => { turn += 1; list.hidden = true; people = []; textarea.removeAttribute('aria-activedescendant'); };
    const mark = index => {
      active = (index + people.length) % people.length;
      [...list.children].forEach((item, position) => item.setAttribute('aria-selected', String(position === active)));
      list.children[active].scrollIntoView({ block: 'nearest' });
      textarea.setAttribute('aria-activedescendant', list.children[active].id);
    };
    const choose = person => {
      const caret = textarea.selectionStart;
      const start = caret - query().length;
      textarea.setRangeText(`${person.username} `, start, caret, 'end');
      close();
      textarea.focus();
      textarea.dispatchEvent(new Event('input'));
    };
    const search = async text => {
      const mine = ++turn;
      const key = text.toLowerCase();
      try {
        if (!found.has(key)) found.set(key, await C.rpc('search_people', { p_query: text, p_mention: true }));
      } catch (error) { console.warn('[LAqP Comentarios]', error); return; }
      if (mine !== turn) return;
      people = found.get(key);
      if (!people.length) return close();
      list.replaceChildren(...people.map((person, index) => {
        const item = el('li');
        item.id = `${list.id}-${index}`;
        item.setAttribute('role', 'option');
        const copy = el('span', 'laqp-person-copy');
        const name = el('span', 'laqp-person-name');
        name.append(C.raw('strong', '', C.displayName(person)));
        const role = C.badge(person.role);
        if (role) name.append(role);
        copy.append(name, C.raw('small', '', `@${person.username}`));
        item.append(C.avatar(person, 32), copy);
        if (person.friend) item.append(el('span', 'laqp-mentions-friend', 'Amigo'));
        // pointerdown: el campo no pierde el foco.
        item.addEventListener('pointerdown', event => { event.preventDefault(); choose(person); });
        return item;
      }));
      list.hidden = false;
      mark(0);
    };
    textarea.addEventListener('input', () => {
      clearTimeout(timer);
      const text = query();
      if (text === undefined) return close();
      timer = setTimeout(() => search(text), found.has(text.toLowerCase()) ? 0 : 220);
    });
    textarea.addEventListener('blur', close);
    textarea.addEventListener('keydown', event => {
      if (list.hidden) return;
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step) { event.preventDefault(); mark(active + step); }
      if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); choose(people[active]); }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    });
  }

  // ── Formulario: comentar, responder o editar ────────────────────────────
  function composer({ label, value = '', submitText, onSubmit, onCancel, focus }) {
    const form = el('form', 'laqp-composer');
    const holder = el('div', 'laqp-composer-field');
    const textarea = el('textarea');
    textarea.name = 'content';
    textarea.maxLength = MAX_LENGTH;
    textarea.rows = 1;
    textarea.dir = 'auto';
    textarea.placeholder = label;
    textarea.setAttribute('aria-label', label);
    textarea.value = value;
    holder.append(textarea);
    const foot = el('div', 'laqp-composer-foot');
    const counter = el('span', 'laqp-composer-count');
    counter.dataset.noI18n = '';
    const submit = el('button', 'laqp-primary-button', submitText);
    const note = el('p', 'laqp-form-message');
    note.setAttribute('role', 'status');
    const grow = () => {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.min(textarea.scrollHeight + 2, 320)}px`;
      counter.textContent = textarea.value.length > MAX_LENGTH * 0.8 ? `${textarea.value.length}/${MAX_LENGTH}` : '';
      form.classList.toggle('is-active', Boolean(textarea.value) || document.activeElement === textarea);
    };
    textarea.addEventListener('input', grow);
    textarea.addEventListener('focus', grow);
    foot.append(counter);
    if (onCancel) foot.append(button('Cancelar', 'laqp-secondary-button', onCancel));
    foot.append(submit);
    form.append(C.avatar(window.LAQPAuth.profile, 40), holder, foot, note);
    mentionPicker(textarea, holder);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const content = textarea.value.trim();
      const fail = text => { note.textContent = text; note.className = 'laqp-form-message is-error'; };
      if (!content) return fail('Escribí un comentario antes de publicar.');
      submit.disabled = true;
      note.textContent = '';
      try {
        await onSubmit(content);
        if (form.isConnected) { textarea.value = ''; textarea.blur(); grow(); }
      } catch (error) { fail(errorText(error, 'No pudimos publicar el comentario.')); }
      finally { submit.disabled = false; }
    });
    if (focus) setTimeout(() => { textarea.focus(); textarea.setSelectionRange(value.length, value.length); grow(); }, 0);
    return form;
  }

  function paintComposer() {
    const slot = state.host.querySelector('[data-comments-composer]');
    if (C.user() && window.LAQPAuth.profile) {
      slot.replaceChildren(composer({
        label: { player: '¿Qué opinás de este jugador?', team: '¿Qué opinás de este equipo?', manager: '¿Qué opinás de este DT?', tactic: '¿Qué te parece esta táctica?' }[state.type] || 'Sumate a la conversación…',
        submitText: 'Publicar', onSubmit: content => publish(content),
      }));
      return;
    }
    const prompt = el('div', 'laqp-comments-login');
    prompt.append(el('p', '', 'Iniciá sesión para sumarte a la conversación.'), button('Iniciar sesión', 'laqp-primary-button', () => window.LAQPAuth?.open('login')));
    slot.replaceChildren(prompt);
  }

  async function publish(content, thread = null, target = null) {
    const { data, error } = await C.client().from('comments').insert({
      user_id: C.user().id, page_type: state.type, page_id: state.id, content,
      parent_id: thread?.id || null,
      ...(target && target.id !== thread.id ? { reply_to_id: target.id } : {}),
    }).select('id').single();
    if (error) throw error;
    state.total += 1;
    await refreshThread(data.id, !thread);
    highlight(data.id);
  }

  // Vuelve a pedir un solo hilo y lo repinta en su lugar.
  async function refreshThread(commentId, prepend = false) {
    const thread = await C.rpc('get_comment_thread', { p_comment: commentId });
    if (!thread || thread.page_type !== state.type || thread.page_id !== state.id) return false;
    const index = state.rows.findIndex(row => row.id === thread.id);
    const node = threadNode(thread);
    const old = document.getElementById(`comment-${thread.id}`)?.closest('.laqp-thread');
    if (index >= 0) state.rows[index] = thread; else state.rows.unshift(thread);
    if (old) old.replaceWith(node);
    else if (prepend || index < 0) list().prepend(node);
    paintHeading();
    return true;
  }

  // ── Un comentario ───────────────────────────────────────────────────────
  function likeButton(row) {
    const node = button('', 'laqp-like', async () => {
      if (!C.user()) return window.LAQPAuth?.open('login');
      node.disabled = true;
      try { Object.assign(row, await C.rpc('set_comment_like', { p_comment: row.id, p_liked: !row.liked })); }
      catch (error) { C.toast(errorText(error), true); }
      node.disabled = false;
      paint();
    });
    const paint = () => {
      node.classList.toggle('is-liked', row.liked);
      node.setAttribute('aria-pressed', String(row.liked));
      node.setAttribute('aria-label', `Me gusta · ${row.like_count}`);
      node.querySelector('span').textContent = row.like_count || '';
    };
    node.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5C5 15.5 3 12 3 8.8A4.8 4.8 0 0 1 12 6.4a4.8 4.8 0 0 1 9 2.4c0 3.200-2 6.700-9 11.700Z"/></svg><span data-no-i18n></span>';
    paint();
    return node;
  }

  function menu(row, thread, article) {
    const own = C.user()?.id === row.author?.id;
    const details = el('details', 'laqp-comment-menu');
    const summary = el('summary');
    summary.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
    summary.setAttribute('aria-label', 'Más opciones');
    const panel = el('div');
    const add = (text, handler, danger) => panel.append(button(text, danger ? 'is-danger' : '', () => { details.open = false; handler(); }));
    if (own) {
      add('Editar', () => edit(row, thread, article));
      add('Eliminar', () => remove(row, thread), true);
    } else {
      add('Reportar', () => report(row));
      if (row.author?.role !== 'admin') add('Bloquear', () => block(row.author));
      if (state.staff && row.author?.role !== 'admin') {
        add('Ocultar (moderación)', () => moderate(row, thread, 'hidden'), true);
        add('Eliminar (moderación)', () => moderate(row, thread, 'deleted'), true);
      }
    }
    details.append(summary, panel);
    details.addEventListener('keydown', event => { if (event.key === 'Escape' && details.open) { details.open = false; summary.focus(); } });
    return details;
  }

  function commentNode(row, thread) {
    const article = el('article', 'laqp-comment');
    article.id = `comment-${row.id}`;
    if (row.author?.role === 'admin') article.classList.add('is-official');
    if (row.status === 'deleted') {
      article.classList.add('is-deleted');
      article.append(el('p', 'laqp-comment-content', 'Comentario eliminado'));
      return article;
    }
    const face = el('a', 'laqp-comment-face');
    face.href = C.profileUrl(row.author);
    face.tabIndex = -1;
    face.setAttribute('aria-hidden', 'true');
    face.append(C.avatar(row.author, row === thread ? 44 : 34));
    const body = el('div', 'laqp-comment-body');
    const head = el('header', 'laqp-comment-head');
    const name = el('a', 'laqp-comment-author');
    name.href = C.profileUrl(row.author);
    name.title = `@${row.author.username}`;
    name.append(C.raw('strong', '', C.displayName(row.author)));
    head.append(name);
    const role = C.badge(row.author.role);
    if (role) head.append(role);
    const permalink = el('a', 'laqp-comment-date');
    permalink.href = `${location.pathname}#comment-${row.id}`;
    permalink.append(C.timeAgo(row.created_at));
    head.append(permalink);
    if (row.edited) head.append(el('small', '', 'editado'));
    body.append(head, paintContent(C.raw('p', 'laqp-comment-content'), row));
    if (row.status === 'hidden') body.append(el('span', 'laqp-status-pill is-hidden', 'Oculto por moderación'));
    else {
      const actions = el('div', 'laqp-comment-actions');
      actions.append(likeButton(row), button('Responder', 'laqp-comment-reply', () => reply(row, thread)));
      if (C.user()) actions.append(menu(row, thread, article));
      body.append(actions);
    }
    article.append(face, body);
    return article;
  }

  function threadNode(thread) {
    const root = el('div', 'laqp-thread');
    root.dataset.thread = thread.id;
    root.append(commentNode(thread, thread));
    const replies = el('div', 'laqp-replies');
    replies.append(...thread.replies.map(row => commentNode(row, thread)));
    const missing = thread.reply_count - thread.replies.length;
    if (missing > 0) {
      const more = button(missing === 1 ? 'Ver 1 respuesta más' : `Ver ${missing} respuestas más`, 'laqp-quiet-button', async () => {
        more.disabled = true;
        try {
          const rows = await C.rpc('get_replies', { p_parent: thread.id, p_offset: thread.replies.length });
          thread.replies.push(...rows);
          if (!rows.length) thread.reply_count = thread.replies.length;
          root.replaceWith(threadNode(thread));
        } catch (error) { C.toast(errorText(error), true); more.disabled = false; }
      });
      replies.append(more);
    }
    root.append(replies, el('div', 'laqp-reply-slot'));
    return root;
  }

  // ── Acciones ────────────────────────────────────────────────────────────
  function reply(row, thread) {
    if (!C.user()) return window.LAQPAuth?.open('login');
    document.querySelectorAll('.laqp-reply-slot').forEach(slot => slot.replaceChildren());
    const slot = list().querySelector(`[data-thread="${thread.id}"] > .laqp-reply-slot`);
    const mention = row !== thread && row.author.id !== C.user().id ? `@${row.author.username} ` : '';
    slot.append(composer({
      label: 'Escribí tu respuesta…', value: mention, submitText: 'Responder', focus: true,
      onCancel: () => slot.replaceChildren(), onSubmit: content => publish(content, thread, row),
    }));
  }

  function edit(row, thread, article) {
    const body = article.querySelector('.laqp-comment-body');
    const restore = () => article.replaceWith(commentNode(row, thread));
    body.replaceChildren(composer({
      label: 'Editá tu comentario', value: row.content, submitText: 'Guardar cambios', focus: true, onCancel: restore,
      onSubmit: async content => {
        const { error } = await C.client().from('comments').update({ content }).eq('id', row.id);
        if (error) throw error;
        await refreshThread(row.id);
      },
    }));
  }

  function forget(row, thread) {
    state.total = Math.max(0, state.total - 1);
    row.status = 'deleted';
    row.content = '';
    if (row === thread && !thread.reply_count) {
      state.rows = state.rows.filter(item => item !== thread);
      list().querySelector(`[data-thread="${thread.id}"]`)?.remove();
      if (!state.rows.length) paintList();
    } else document.getElementById(`comment-${row.id}`)?.replaceWith(commentNode(row, thread));
    paintHeading();
  }

  async function remove(row, thread) {
    if (!window.confirm('¿Querés eliminar este comentario?')) return;
    const { error } = await C.client().from('comments').update({ status: 'deleted' }).eq('id', row.id);
    if (error) return C.toast(errorText(error, 'No pudimos eliminar el comentario.'), true);
    forget(row, thread);
  }

  async function moderate(row, thread, status) {
    if (!window.confirm(status === 'hidden' ? '¿Ocultar este comentario?' : '¿Eliminar este comentario? No se puede deshacer.')) return;
    try { await C.rpc('mod_set_comment', { p_comment: row.id, p_status: status }); forget(row, thread); }
    catch (error) { C.toast(errorText(error), true); }
  }

  async function block(person) {
    if (!window.confirm('¿Querés bloquear a esta persona? Dejarán de ser amigos y no podrá responderte ni mencionarte.')) return;
    try { await C.friendAction(person, 'block'); C.toast('Persona bloqueada.'); found.clear(); await load(); }
    catch (error) { C.toast(errorText(error), true); }
  }

  function report(row) {
    const dialog = el('dialog', 'laqp-report-dialog');
    dialog.setAttribute('aria-labelledby', 'laqp-report-title');
    dialog.innerHTML = `
      <form>
        <h2 id="laqp-report-title">Reportar comentario</h2>
        <p>Elegí el motivo. El autor no verá quién realizó el reporte.</p>
        <label>Motivo<select name="reason" required><option value="spam">Spam</option><option value="harassment">Insultos/acoso</option><option value="inappropriate">Contenido inapropiado</option><option value="other">Otro</option></select></label>
        <div class="laqp-inline-actions"><button class="laqp-primary-button" type="submit">Enviar reporte</button><button class="laqp-secondary-button" type="button" data-close>Cancelar</button></div>
        <p class="laqp-form-message" role="status"></p>
      </form>`;
    dialog.addEventListener('close', () => dialog.remove());
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      const { error } = await C.client().from('comment_reports').insert({ comment_id: row.id, reporter_id: C.user().id, reason: form.reason.value });
      if (!error) { dialog.close(); C.toast('Reporte enviado. Gracias por avisar.'); return; }
      const note = form.querySelector('.laqp-form-message');
      note.textContent = errorText(error, 'No pudimos enviar el reporte.');
      note.className = 'laqp-form-message is-error';
      submit.disabled = false;
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  // ── Lista ───────────────────────────────────────────────────────────────
  const list = () => state.host.querySelector('[data-comments-list]');

  function paintHeading() {
    const count = state.host.querySelector('[data-comments-count]');
    count.textContent = String(state.total);
    state.host.querySelector('.laqp-comments-sort').hidden = state.rows.length < 2;
  }

  function paintList() {
    // Un comentario eliminado sólo se muestra si sostiene una conversación.
    const rows = state.rows.filter(row => row.status !== 'deleted' || row.reply_count > 0);
    list().replaceChildren(...(rows.length ? rows.map(threadNode)
      : [el('p', 'laqp-empty', 'Todavía no hay comentarios. Abrí la conversación.')]));
    paintHeading();
    const more = state.host.querySelector('[data-comments-more]');
    more.hidden = !state.more;
    more.disabled = false;
  }

  async function load(after = null) {
    const revision = after ? state.revision : ++state.revision;
    const more = state.host.querySelector('[data-comments-more]');
    more.disabled = true;
    if (!after) list().replaceChildren(el('p', 'laqp-empty', 'Cargando comentarios…'));
    try {
      const page = await C.rpc('get_comments', { p_page_type: state.type, p_page_id: state.id, p_sort: state.sort, p_after: after });
      if (revision !== state.revision) return;
      const known = new Set(after ? state.rows.map(row => row.id) : []);
      state.rows = [...(after ? state.rows : []), ...page.items.filter(row => !known.has(row.id))];
      state.more = page.more;
      state.cursor = page.items.at(-1)?.id || after;
      if (page.total !== null) state.total = page.total;
      paintList();
      if (!after) void openTarget();
    } catch (error) {
      if (revision !== state.revision) return;
      more.disabled = false;
      if (after) return C.toast(errorText(error, 'No pudimos cargar los comentarios.'), true);
      list().replaceChildren(el('p', 'laqp-empty is-error', errorText(error, 'No pudimos cargar los comentarios.')), button('Reintentar', 'laqp-secondary-button', () => load()));
    }
  }

  function highlight(id) {
    const node = document.getElementById(`comment-${id}`);
    if (!node) return false;
    document.querySelectorAll('.laqp-comment.is-highlighted').forEach(item => item.classList.remove('is-highlighted'));
    node.classList.add('is-highlighted');
    node.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    setTimeout(() => node.classList.remove('is-highlighted'), 4000);
    return true;
  }

  // Enlace directo (#comment-…): si no está en la página cargada, se pide su conversación.
  async function openTarget() {
    const id = hashTarget();
    if (!id || highlight(id)) return;
    try {
      if (await refreshThread(id)) highlight(id);
      else C.toast('Ese comentario ya no está disponible.', true);
    } catch (error) { console.warn('[LAqP Comentarios]', error); }
  }

  function build(host) {
    host.classList.add('laqp-comments');
    host.innerHTML = `
      <header class="laqp-comments-heading">
        <h2>Comentarios <b data-comments-count data-no-i18n></b></h2>
        <label class="laqp-comments-sort" hidden><span>Ordenar por</span><select data-comments-sort></select></label>
      </header>
      <div data-comments-composer></div>
      <div class="laqp-comments-list" data-comments-list></div>
      <button class="laqp-secondary-button laqp-comments-more" type="button" data-comments-more hidden>Cargar más comentarios</button>`;
    const sort = host.querySelector('[data-comments-sort]');
    sort.append(...SORTS.map(([key, name]) => { const option = el('option', '', name); option.value = key; return option; }));
    sort.value = state.sort;
    sort.addEventListener('change', () => { state.sort = sort.value; void load(); });
    host.querySelector('[data-comments-more]').addEventListener('click', () => load(state.cursor));
  }

  function mount() {
    const host = document.querySelector('[data-laqp-comments]');
    if (!host || !C.client()) return;
    const { pageType = '', pageId = '' } = host.dataset;
    if (!TYPES.includes(pageType) || !pageId) return;
    const changed = state.host !== host || state.type !== pageType || state.id !== pageId;
    if (changed) {
      Object.assign(state, { host, type: pageType, id: pageId, rows: [], total: 0, more: false, owner: undefined });
      build(host);
      list().replaceChildren(el('p', 'laqp-empty', 'Cargando comentarios…'));
    }
    // Se espera a conocer la sesión: así los likes propios llegan en la primera y única consulta.
    if (!window.LAQPAuth?.ready) return;
    const owner = `${C.user()?.id || ''}|${Boolean(window.LAQPAuth.profile)}`;
    if (state.owner === owner) return;
    state.owner = owner;
    found.clear();
    paintComposer();
    void load();
    state.staff = '';
    if (C.user()) void C.client().from('staff_roles').select('role').eq('user_id', C.user().id).maybeSingle().then(({ data }) => {
      if (!data?.role) return;
      state.staff = data.role;
      if (state.rows.length) paintList();
    });
  }

  window.LAQPComments = Object.freeze({ mount });
  document.addEventListener('laqp-auth-change', mount);
  document.addEventListener('laqp-social-refresh', mount);
  document.addEventListener('click', event => {
    document.querySelectorAll('.laqp-comment-menu[open]').forEach(node => { if (!node.contains(event.target)) node.open = false; });
  });
  window.addEventListener('hashchange', () => { if (state.host?.isConnected) void openTarget(); });
  mount();
})();
