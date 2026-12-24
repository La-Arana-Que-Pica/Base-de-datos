'use strict';

/* Mi cuenta: Mi perfil, Mi actividad y Configuración. Sólo se carga en /account/.
 * Cada apartado pide sus datos al abrirse. */
(function () {
  if (window.LAQPAccountPage) return;
  const C = window.LAQPCommunity;
  const V = window.LAQPProfileView;
  const auth = () => window.LAQPAuth;
  const root = document.querySelector('[data-laqp-account-page]');
  if (!root) return;
  const { el, button } = C;
  const TABS = [['profile', 'Mi perfil'], ['activity', 'Mi actividad'], ['settings', 'Configuración']];
  const state = { owner: undefined, tab: '', panel: null, moderator: false };

  function say(node, text, type = '') {
    node.textContent = text;
    node.className = `laqp-form-message${type ? ` is-${type}` : ''}`;
  }

  const empty = text => el('p', 'laqp-empty', text);

  // ── Estados sin sesión ──────────────────────────────────────────────────
  function signedOut() {
    const box = el('section', 'laqp-page-state');
    const failed = auth().failed;
    box.append(el('h1', '', 'Mi cuenta'), el('p', '', failed
      ? 'No pudimos comprobar tu sesión. Tu cuenta no fue cerrada; revisá la conexión e intentá otra vez.'
      : 'Creá tu perfil futbolero, sumá amigos y seguí tus conversaciones.'));
    box.append(button(failed ? 'Reintentar' : 'Iniciar sesión', 'laqp-primary-button', () => (failed ? auth().retry() : auth().open('login'))));
    root.replaceChildren(box);
  }

  function withoutProfile() {
    const box = el('section', 'laqp-page-state');
    const retry = button('Reintentar', 'laqp-primary-button', async () => { retry.disabled = true; await auth().refreshProfile(); render(true); });
    box.append(el('h1', '', 'Mi cuenta'), el('p', '', 'Tu sesión sigue activa, pero no pudimos cargar los datos de tu perfil.'), retry);
    root.replaceChildren(box);
  }

  // ── Mi perfil ───────────────────────────────────────────────────────────
  async function profilePanel(panel, focus) {
    const profile = await C.rpc('get_profile', { p_id: C.user().id });
    const body = el('div', 'laqp-profile-body');
    const people = friendsPanel(profile);
    panel.replaceChildren(V.hero(profile, {
      own: true, onEdit: () => go('edit'),
      onFriends: () => people.root.scrollIntoView({ behavior: 'smooth' }),
    }), body);
    body.append(people.root);
    if (focus === 'friends') {
      await people.show('incoming');
      people.root.scrollIntoView({ block: 'start' });
    }
    try { body.append(await V.commentsBlock(profile, true)); } catch (error) { console.warn('[LAqP Cuenta]', error); }
  }

  function friendsPanel(profile) {
    const box = el('section', 'laqp-block');
    box.id = 'friends';
    const body = el('div', 'laqp-people');
    const views = [['friends', 'Amigos'], ['incoming', 'Solicitudes'], ['outgoing', 'Enviadas'], ['search', 'Buscar personas']];
    const tabs = el('div', 'laqp-chips');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Amigos');
    const buttons = new Map(views.map(([key, label]) => [key, button(label, 'laqp-chip', () => show(key))]));
    tabs.append(...buttons.values());
    const head = el('header', 'laqp-block-head');
    head.append(el('h2', '', 'Amigos'), tabs);
    box.append(head, body);

    const personRow = (person, relation) => {
      const item = el('li');
      item.append(C.personLink(person), C.relationActions(person, relation));
      return item;
    };
    async function list(key, relation, text) {
      const items = el('ul', 'laqp-lines is-grid is-people');
      const more = button('Ver más', 'laqp-secondary-button', () => load());
      let offset = 0;
      const load = async () => {
        more.disabled = true;
        const rows = await C.rpc('list_people', { p_list: key, p_offset: offset });
        offset += rows.length;
        items.append(...rows.map(person => personRow(person, relation)));
        more.hidden = rows.length < 30;
        more.disabled = false;
      };
      await load();
      body.replaceChildren(...(offset ? [items, more] : [empty(text)]));
    }
    function search() {
      const form = el('form', 'laqp-people-search');
      form.setAttribute('role', 'search');
      const input = el('input');
      input.type = 'search';
      input.maxLength = 60;
      input.placeholder = 'Nombre o @usuario';
      input.setAttribute('aria-label', 'Buscar personas');
      const results = el('ul', 'laqp-lines is-grid is-people');
      const status = el('p', 'laqp-empty', 'Escribí al menos dos letras.');
      status.setAttribute('role', 'status');
      let timer;
      let turn = 0;
      const run = async () => {
        const query = input.value.trim();
        const mine = ++turn;
        if (query.replace('@', '').length < 2) { results.replaceChildren(); status.hidden = false; status.textContent = 'Escribí al menos dos letras.'; return; }
        try {
          const rows = await C.rpc('search_people', { p_query: query });
          if (mine !== turn) return;
          results.replaceChildren(...rows.map(person => personRow(person, person.relation)));
          status.hidden = rows.length > 0;
          status.textContent = 'No encontramos a nadie con ese nombre.';
        } catch (error) { if (mine === turn) { status.hidden = false; status.textContent = C.errorText(error); } }
      };
      input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 300); });
      form.addEventListener('submit', event => { event.preventDefault(); clearTimeout(timer); void run(); });
      form.append(input);
      body.replaceChildren(form, status, results);
      input.focus();
    }
    async function show(key) {
      buttons.forEach((node, name) => node.setAttribute('aria-pressed', String(name === key)));
      if (key === 'search') return search();
      body.replaceChildren(empty('Cargando…'));
      try {
        if (key === 'friends') await list('friends', 'friends', 'Todavía no tenés amigos en LAqP. Buscá a alguien con quien hablar de fútbol.');
        if (key === 'incoming') await list('incoming', 'incoming', 'No tenés solicitudes pendientes.');
        if (key === 'outgoing') await list('outgoing', 'outgoing', 'No tenés solicitudes enviadas.');
      } catch (error) { body.replaceChildren(empty(C.errorText(error))); }
    }
    void show(profile.friend_count ? 'friends' : 'incoming');
    return { root: box, show };
  }

  // ── Editar perfil ───────────────────────────────────────────────────────
  async function teamPicker(form, profile) {
    const teams = [...(await C.teams()).values()];
    const fill = (select, list, value) => {
      const none = el('option', '', 'Ninguno');
      none.value = '';
      select.append(none, ...list.map(team => { const option = el('option', '', team.name); option.value = team.id; return option; }));
      select.value = value || '';
      const holder = select.previousElementSibling;
      const paint = () => { holder.replaceChildren(...(select.value ? [C.crest(select.value, 40)] : [])); };
      select.addEventListener('change', paint);
      paint();
    };
    const clubs = teams.filter(team => !team.national);
    fill(form.club_1, clubs, profile.fan_team_ids?.[0]);
    fill(form.club_2, clubs, profile.fan_team_ids?.[1]);
    fill(form.national, teams.filter(team => team.national), profile.national_team_id);
  }

  function editor(note) {
    const profile = auth().profile;
    const form = el('form', 'laqp-profile-editor');
    form.innerHTML = `
      <section class="laqp-edit-photo">
        <img class="laqp-avatar" data-custom-avatar-preview alt="" width="120" height="120">
        <div>
          <h3>Foto de perfil</h3>
          <p class="laqp-hint">Imagen de hasta 20 MB. Se guarda en WebP, hasta 400 × 400.</p>
          <div class="laqp-inline-actions">
            <input type="file" accept="image/*" class="laqp-file-input-hidden" data-avatar-file-input id="laqp-avatar-file">
            <label for="laqp-avatar-file" class="laqp-secondary-button">Elegir foto</label>
            <button type="button" class="laqp-primary-button" data-avatar-upload-btn hidden>Subir foto</button>
            <button type="button" class="laqp-secondary-button" data-avatar-cancel-btn hidden>Cancelar</button>
            <button type="button" class="laqp-danger-button" data-avatar-remove-btn hidden>Eliminar foto personalizada</button>
          </div>
          <fieldset class="laqp-avatar-crop" data-avatar-crop hidden>
            <legend>Recortar foto</legend>
            <canvas data-avatar-crop-preview role="img" aria-label="Vista previa del recorte"></canvas>
            <div>
              <label>Zoom <input type="range" data-crop-zoom min="1" max="4" step="0.01" value="1"></label>
              <label>Horizontal <input type="range" data-crop-x min="0" max="1" step="0.001" value="0.5"></label>
              <label>Vertical <input type="range" data-crop-y min="0" max="1" step="0.001" value="0.5"></label>
            </div>
          </fieldset>
          <p class="laqp-form-message" data-avatar-custom-message role="status"></p>
          <fieldset class="laqp-avatar-picker"><legend>O elegí un avatar</legend><div data-avatar-options></div><input name="avatar_url" type="hidden"></fieldset>
        </div>
      </section>
      <div class="laqp-fields">
        <label>Nombre visible<input name="display_name" maxlength="60" autocomplete="name"></label>
        <label>Nombre de usuario<input name="username" maxlength="24" autocomplete="username" spellcheck="false" dir="ltr" aria-describedby="laqp-username-cooldown" required><small id="laqp-username-cooldown" class="laqp-username-cooldown"></small></label>
        <label class="is-wide">Biografía<textarea name="bio" maxlength="280" rows="3" dir="auto"></textarea><small><span data-bio-count data-no-i18n>0</span>/280</small></label>
        <fieldset class="is-wide laqp-team-pickers"><legend>Tu identidad futbolera</legend>
          <label>Club del que sos hincha<span class="laqp-team-pick"><i></i><select name="club_1"></select></span></label>
          <label>Segundo club<span class="laqp-team-pick"><i></i><select name="club_2"></select></span></label>
          <label>Selección favorita<span class="laqp-team-pick"><i></i><select name="national"></select></span></label>
        </fieldset>
      </div>
      <div class="laqp-inline-actions"><button class="laqp-primary-button" type="submit">Guardar cambios</button><button class="laqp-secondary-button" type="button" data-back>Volver a mi perfil</button></div>
      <p class="laqp-form-message" data-profile-message role="status"></p>`;
    const $ = selector => form.querySelector(selector);
    const stored = String(profile.avatar_url || '').trim();
    form.username.value = profile.username || '';
    form.display_name.value = profile.display_name || '';
    form.bio.value = profile.bio || '';
    $('[data-back]').addEventListener('click', () => go('profile'));
    $('[data-bio-count]').textContent = String(form.bio.value.length);
    form.bio.addEventListener('input', () => { $('[data-bio-count]').textContent = String(form.bio.value.length); });
    auth().renderUsernameCooldown($('#laqp-username-cooldown'));
    const pickersReady = teamPicker(form, profile);

    // Avatares predeterminados y foto actual.
    const preview = $('[data-custom-avatar-preview]');
    preview.referrerPolicy = 'no-referrer';
    const choices = $('[data-avatar-options]');
    const select = value => {
      form.avatar_url.value = value;
      choices.querySelectorAll('button').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.avatarChoice === value)));
      preview.src = auth().avatarDisplayUrl(value);
    };
    const choice = (value, label) => {
      const option = button('', 'laqp-avatar-option', () => select(value));
      option.dataset.avatarChoice = value;
      option.setAttribute('aria-label', label);
      option.append(C.avatar({ avatar_url: value }, 56));
      choices.append(option);
    };
    if (auth().isStorageAvatar(stored)) choice(stored, 'Foto personalizada');
    if (auth().isGoogleAvatar(stored)) choice(stored, 'Foto de Google');
    auth().localAvatars.forEach((value, index) => choice(value, `Avatar ${index + 1}`));
    select(auth().localAvatars.includes(stored) || auth().isStorageAvatar(stored) || auth().isGoogleAvatar(stored) ? stored : auth().localAvatars[0]);

    // Foto propia: se decodifica, recorta y convierte en el navegador; el original no se sube.
    const file = $('[data-avatar-file-input]');
    const upload = $('[data-avatar-upload-btn]');
    const cancel = $('[data-avatar-cancel-btn]');
    const remove = $('[data-avatar-remove-btn]');
    const crop = $('[data-avatar-crop]');
    const canvas = crop.querySelector('canvas');
    const [zoom, x, y] = ['zoom', 'x', 'y'].map(name => crop.querySelector(`[data-crop-${name}]`));
    const photoMessage = $('[data-avatar-custom-message]');
    let image = null;
    let tools = null;
    let revision = 0;
    const reset = () => {
      revision += 1;
      image = null;
      file.value = '';
      crop.hidden = upload.hidden = cancel.hidden = true;
      canvas.width = canvas.height = 1;
      remove.hidden = !auth().isStorageAvatar(profile.avatar_url);
    };
    reset();
    const draw = () => {
      if (!image) return;
      x.disabled = image.naturalWidth <= image.naturalHeight && zoom.valueAsNumber === 1;
      y.disabled = image.naturalHeight <= image.naturalWidth && zoom.valueAsNumber === 1;
      tools.drawAvatarCrop(image, canvas, { zoom: zoom.valueAsNumber, x: x.valueAsNumber, y: y.valueAsNumber });
    };
    crop.addEventListener('input', draw);
    file.addEventListener('change', async () => {
      const chosen = file.files?.[0];
      if (!chosen) return;
      const mine = ++revision;
      say(photoMessage, 'Preparando imagen…');
      try {
        tools = await auth().avatarTools();
        const decoded = await tools.decodeAvatar(chosen);
        if (mine !== revision || !form.isConnected) return;
        image = decoded;
        zoom.value = '1';
        x.value = y.value = '0.5';
        draw();
        crop.hidden = upload.hidden = cancel.hidden = false;
        remove.hidden = true;
        say(photoMessage, '');
      } catch (error) {
        if (mine !== revision || !form.isConnected) return;
        reset();
        say(photoMessage, error.message || 'No se pudo preparar la imagen.', 'error');
      }
    });
    cancel.addEventListener('click', () => { reset(); say(photoMessage, ''); });
    const change = async source => {
      upload.disabled = cancel.disabled = remove.disabled = file.disabled = crop.disabled = true;
      say(photoMessage, source ? 'Subiendo imagen…' : 'Eliminando foto…');
      try {
        const result = await auth().changeAvatar(source);
        paintEditor({ photo: result.cleanupPending
          ? 'Foto actualizada. La limpieza del archivo anterior quedó pendiente de mantenimiento.' : 'Foto de perfil actualizada.' });
      } catch (error) {
        say(photoMessage, auth().humanError(error, 'No pudimos completar el cambio. Volvé a cargar el perfil antes de reintentar.'), 'error');
      } finally {
        upload.disabled = cancel.disabled = remove.disabled = file.disabled = crop.disabled = false;
      }
    };
    upload.addEventListener('click', () => { if (image) void change(canvas); });
    remove.addEventListener('click', () => {
      if (window.confirm('¿Querés eliminar tu foto personalizada y volver al avatar predeterminado?')) void change(null);
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const message = $('[data-profile-message]');
      const submit = $('[type="submit"]');
      submit.disabled = true;
      say(message, 'Guardando…');
      try {
        await pickersReady;
        const values = Object.fromEntries(new FormData(form));
        await auth().saveProfile({ ...values, fan_team_ids: [values.club_1, values.club_2].filter(Boolean), national_team_id: values.national });
        paintEditor({ profile: auth().cleanupPending
          ? 'Perfil actualizado. La limpieza del avatar anterior quedó pendiente de mantenimiento.' : 'Perfil actualizado.' });
      } catch (error) {
        const direct = /^(Usá |Elegí uno|Ingresá )/.test(error?.message || '');
        say(message, direct ? error.message : auth().humanError(error, 'No pudimos guardar el perfil.'), 'error');
      } finally { submit.disabled = false; }
    });
    if (note?.photo) say(photoMessage, note.photo, 'success');
    if (note?.profile) say($('[data-profile-message]'), note.profile, 'success');
    return form;
  }

  function paintEditor(note) {
    const slot = root.querySelector('[data-editor]');
    if (slot) slot.replaceChildren(editor(note));
  }

  // ── Mi actividad ────────────────────────────────────────────────────────
  const ACTIVITY = [
    ['comments', 'Mis comentarios', 'Todavía no publicaste comentarios.'],
    ['player', 'Jugadores favoritos', 'Todavía no guardaste jugadores.'],
    ['team', 'Equipos favoritos', 'Todavía no guardaste equipos.'],
    ['manager', 'DTs favoritos', 'Todavía no guardaste DTs.'],
    ['tactic', 'Tácticas guardadas', 'Todavía no guardaste tácticas.'],
    ['lineups', 'Alineaciones guardadas', 'Todavía no guardaste alineaciones.'],
    ['ratings', 'Valoraciones', 'Todavía no valoraste contenido.'],
  ];
  const PAGE = 24;

  function activityQuery(key, from) {
    const table = { comments: 'comments', lineups: 'saved_lineups', ratings: 'ratings' }[key] || 'saved_items';
    const fields = { comments: 'id,page_type,page_id,content,status,created_at', saved_lineups: 'id,name,updated_at', ratings: 'item_type,item_id,rating,updated_at', saved_items: 'item_type,item_id,created_at' }[table];
    let query = C.client().from(table).select(fields).eq('user_id', C.user().id);
    if (table === 'saved_items') query = query.eq('item_type', key);
    return query.order(['saved_lineups', 'ratings'].includes(table) ? 'updated_at' : 'created_at', { ascending: false }).range(from, from + PAGE - 1);
  }

  async function activityPanel(panel) {
    const head = el('header', 'laqp-panel-head');
    head.append(el('h1', '', 'Mi actividad'), el('p', '', 'Sólo la ves vos, salvo lo que decidas compartir desde Configuración.'));
    const chips = el('div', 'laqp-chips');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', 'Mi actividad');
    const body = el('div', 'laqp-activity');
    panel.replaceChildren(head, chips, body);
    const counters = new Map();
    const buttons = new Map(ACTIVITY.map(([key, label]) => {
      const chip = button('', 'laqp-chip', () => show(key));
      const count = el('b');
      count.dataset.noI18n = '';
      counters.set(key, count);
      chip.append(el('span', '', label), count);
      return [key, chip];
    }));
    chips.append(...buttons.values());
    void C.rpc('get_activity_counts').then(counts => {
      counters.forEach((node, key) => { node.textContent = String(counts[key] || 0); });
    }).catch(error => console.warn('[LAqP Cuenta]', error));

    let turn = 0;
    async function show(key) {
      const mine = ++turn;
      buttons.forEach((node, name) => node.setAttribute('aria-pressed', String(name === key)));
      body.replaceChildren(empty('Cargando…'));
      const list = el('ul', `laqp-lines${key === 'comments' ? '' : ' is-grid'}`);
      const more = button('Ver más', 'laqp-secondary-button', () => load());
      let offset = 0;
      const discount = () => {
        counters.get(key).textContent = String(Math.max(0, Number(counters.get(key).textContent) - 1));
        if (!list.childElementCount) void show(key);
      };
      const remover = (label, question, run) => {
        const node = button(label, 'laqp-quiet-button is-danger', async () => {
          if (question && !window.confirm(question)) return;
          node.disabled = true;
          const { error } = await run();
          if (error) { C.toast(C.errorText(error, 'No pudimos quitarlo.'), true); node.disabled = false; return; }
          node.closest('li').remove();
          discount();
        });
        return node;
      };
      const paint = row => {
        const mineOnly = query => query.eq('user_id', C.user().id);
        if (key === 'comments') {
          const pill = row.status === 'visible' ? null : el('span', `laqp-status-pill is-${row.status}`, row.status === 'hidden' ? 'Oculto por moderación' : 'Eliminado');
          return V.commentLine(row, pill);
        }
        if (key === 'lineups') return V.savedLine(key, row, remover('Eliminar', `¿Eliminar “${row.name}”?`, () => mineOnly(C.client().from('saved_lineups').delete().eq('id', row.id))));
        const table = key === 'ratings' ? 'ratings' : 'saved_items';
        return V.savedLine(key, row, remover('Quitar', '', () => mineOnly(C.client().from(table).delete()).eq('item_type', row.item_type).eq('item_id', row.item_id)));
      };
      const load = async () => {
        more.disabled = true;
        const { data, error } = await activityQuery(key, offset);
        if (error) throw error;
        const nodes = await Promise.all(data.map(paint));
        if (mine !== turn) return;
        offset += data.length;
        list.append(...nodes);
        more.hidden = data.length < PAGE;
        more.disabled = false;
      };
      try {
        await load();
        if (mine !== turn) return;
        body.replaceChildren(...(offset ? [list, more] : [empty(ACTIVITY.find(([name]) => name === key)[2])]));
      } catch (error) {
        if (mine === turn) body.replaceChildren(empty(C.errorText(error, 'No pudimos cargar tu actividad. Probá de nuevo más tarde.')));
      }
    }
    await show('comments');
  }

  // ── Configuración ───────────────────────────────────────────────────────
  function setting(title, text, ...content) {
    const box = el('section', 'laqp-setting');
    const head = el('header');
    head.append(el('h2', '', title));
    if (text) head.append(el('p', '', text));
    const body = el('div', 'laqp-setting-body');
    body.append(...content);
    box.append(head, body);
    return box;
  }

  const accountUrl = () => new URL(`${window.laqpHomeUrl?.() || '/'}account/`, location.origin).toString();

  function emailForm() {
    const current = C.user().email || '';
    const form = el('form', 'laqp-setting-form');
    const now = C.raw('strong', 'laqp-private-email', current);
    now.dir = 'ltr';
    const label = el('label', '', 'Nuevo email');
    const input = el('input');
    Object.assign(input, { type: 'email', name: 'email', autocomplete: 'email', required: true, dir: 'ltr' });
    label.append(input);
    const submit = el('button', 'laqp-secondary-button', 'Cambiar email');
    const note = el('p', 'laqp-form-message');
    note.setAttribute('role', 'status');
    form.append(now, label, submit, note);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      submit.disabled = true;
      say(note, 'Enviando confirmación…');
      try {
        const { error } = await C.client().auth.updateUser({ email: input.value.trim() }, { emailRedirectTo: accountUrl() });
        if (error) throw error;
        input.value = '';
        say(note, 'Te enviamos una confirmación a tu correo actual y otra al nuevo. Tenés que confirmar los dos mensajes para completar el cambio de correo.', 'success');
      } catch (error) { say(note, auth().humanError(error, 'No pudimos iniciar el cambio de email.'), 'error'); }
      finally { submit.disabled = false; }
    });
    return form;
  }

  function passwordForm() {
    const form = el('form', 'laqp-setting-form');
    const field = (text, name) => {
      const label = el('label', '', text);
      const input = el('input');
      Object.assign(input, { type: 'password', name, minLength: 8, autocomplete: 'new-password', required: true });
      label.append(input);
      return label;
    };
    const submit = el('button', 'laqp-secondary-button', 'Cambiar contraseña');
    const note = el('p', 'laqp-form-message');
    note.setAttribute('role', 'status');
    form.append(field('Nueva contraseña', 'password'), field('Repetir nueva contraseña', 'repeat'), submit, note);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.password.value !== form.repeat.value) return say(note, 'Las contraseñas no coinciden.', 'error');
      submit.disabled = true;
      say(note, 'Guardando…');
      try {
        const { error } = await C.client().auth.updateUser({ password: form.password.value });
        if (error) throw error;
        form.reset();
        say(note, 'Contraseña actualizada.', 'success');
      } catch (error) {
        say(note, /reauth|nonce|recent/i.test(error?.message || '')
          ? 'Por seguridad, cerrá sesión, volvé a entrar y repetí el cambio.'
          : auth().humanError(error, 'No pudimos cambiar la contraseña.'), 'error');
      } finally { submit.disabled = false; }
    });
    return form;
  }

  function accessMethods() {
    const list = el('ul', 'laqp-access-methods');
    const note = el('p', 'laqp-form-message');
    note.setAttribute('role', 'status');
    const box = el('div');
    box.append(list, note);
    const paint = async () => {
      const { data, error } = await C.client().auth.getUserIdentities();
      if (error) { say(note, auth().humanError(error, 'No pudimos consultar las identidades.'), 'error'); return; }
      const identities = data?.identities || [];
      list.replaceChildren(...identities.map(identity => {
        const item = el('li');
        const names = { google: 'Google', email: 'Correo electrónico' };
        item.append(el('strong', '', names[identity.provider] || identity.provider));
        const mail = identity.email || identity.identity_data?.email;
        if (mail) { const small = C.raw('small', '', mail); small.dir = 'ltr'; item.append(small); }
        if (identity.provider === 'google' && identities.length > 1) {
          const unlink = button('Desvincular', 'laqp-quiet-button is-danger', async () => {
            if (!window.confirm('¿Desvincular Google de esta cuenta?')) return;
            unlink.disabled = true;
            const { error: failure } = await C.client().auth.unlinkIdentity(identity);
            if (failure) { say(note, auth().humanError(failure, 'No pudimos desvincular Google.'), 'error'); unlink.disabled = false; return; }
            say(note, 'Google fue desvinculado.', 'success');
            void paint();
          });
          item.append(unlink);
        }
        return item;
      }));
      if (!identities.some(identity => identity.provider === 'google')) {
        const item = el('li');
        const link = button('Vincular Google', 'laqp-secondary-button', async () => {
          link.disabled = true;
          say(note, 'Abriendo Google…');
          const { error: failure } = await C.client().auth.linkIdentity({ provider: 'google', options: { redirectTo: accountUrl() } });
          if (failure) { say(note, auth().humanError(failure, 'No pudimos vincular Google.'), 'error'); link.disabled = false; }
        });
        item.append(link);
        list.append(item);
      }
    };
    void paint();
    return box;
  }

  function sessions() {
    const box = el('div', 'laqp-inline-actions');
    const everywhere = button('Cerrar todas las sesiones', 'laqp-danger-button', async () => {
      if (!window.confirm('¿Cerrar todas tus sesiones, también en otros dispositivos?')) return;
      everywhere.disabled = true;
      const { error } = await C.client().auth.signOut({ scope: 'global' });
      if (!error) { location.assign(window.laqpHomeUrl?.() || '/'); return; }
      C.toast(auth().humanError(error, 'No pudimos cerrar todas las sesiones.'), true);
      everywhere.disabled = false;
    });
    box.append(button('Cerrar sesión', 'laqp-secondary-button', () => auth().signOut()), everywhere);
    return box;
  }

  // Cada cambio se guarda al instante; si falla, el control vuelve a su lugar.
  async function save(values, undo) {
    const { error } = await C.client().from('account_settings').update(values).eq('user_id', C.user().id);
    if (error) { undo(); C.toast(C.errorText(error, 'No pudimos guardar el cambio.'), true); } else C.toast('Cambio guardado.');
  }

  function toggle(text, checked, onChange) {
    const label = el('label', 'laqp-switch');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.setAttribute('role', 'switch');
    input.addEventListener('change', () => onChange(input.checked, () => { input.checked = !input.checked; }));
    label.append(el('span', '', text), input);
    return label;
  }

  function choose(text, options, value, onChange) {
    const label = el('label', 'laqp-choice');
    const select = el('select');
    select.append(...options.map(([key, name]) => { const option = el('option', '', name); option.value = key; return option; }));
    select.value = value;
    let previous = value;
    select.addEventListener('change', () => { const undo = previous; previous = select.value; onChange(select.value, () => { select.value = previous = undo; }); });
    label.append(el('span', '', text), select);
    return label;
  }

  // Un conjunto de casillas guardado como lista (secciones compartidas, avisos silenciados).
  function switches(options, current, column, inverted) {
    const values = new Set(current);
    return options.map(([key, text]) => toggle(text, values.has(key) !== inverted, (on, undo) => {
      const include = on !== inverted;
      if (include) values.add(key); else values.delete(key);
      void save({ [column]: [...values] }, () => { undo(); if (include) values.delete(key); else values.add(key); });
    }));
  }

  function blockedPeople() {
    const box = el('div');
    const paint = async () => {
      try {
        const people = await C.rpc('list_people', { p_list: 'blocked' });
        if (!people.length) return box.replaceChildren(empty('No bloqueaste a nadie.'));
        const list = el('ul', 'laqp-lines is-people');
        list.append(...people.map(person => {
          const item = el('li');
          item.append(C.personLink(person), C.relationActions(person, 'blocked', { onChange: () => void paint() }));
          return item;
        }));
        box.replaceChildren(list);
      } catch (error) { box.replaceChildren(empty(C.errorText(error))); }
    };
    void paint();
    return box;
  }

  // La baja se carga recién al pedirla, o al volver de comprobar la identidad con Google.
  const PENDING = 'laqp-account-deletion';
  const pendingDeletion = () => { try { return Boolean(sessionStorage.getItem(PENDING)); } catch { return false; } };
  function deletion() {
    const box = el('div');
    const start = async () => {
      try {
        const { startDeletion } = await import('/js/account-delete.mjs?v=20261223f');
        startDeletion({ box, key: PENDING, say, accountUrl, restart, farewell });
      } catch (error) { C.toast(C.errorText(error, 'No pudimos cargar esta sección.'), true); }
    };
    const restart = () => box.replaceChildren(button('Eliminar mi cuenta', 'laqp-danger-button', start));
    if (pendingDeletion()) void start(); else restart();
    return box;
  }

  async function farewell() {
    state.deleted = true;
    await auth().signOut();
    const box = el('section', 'laqp-page-state');
    const home = el('a', 'laqp-primary-button', 'Ir al inicio');
    home.href = window.laqpHomeUrl?.() || '/';
    box.append(el('h1', '', 'Tu cuenta fue eliminada'), el('p', '', 'Borramos tus datos personales y cerramos todas tus sesiones. Gracias por haber sido parte de LAqP.'), home);
    root.replaceChildren(box);
    box.tabIndex = -1;
    box.focus();
  }

  async function settingsPanel(panel, focus) {
    const { data, error } = await C.client().from('account_settings')
      .select('shared_sections,show_comments,friend_requests,muted_notifications').eq('user_id', C.user().id).single();
    if (error) throw error;
    const head = el('header', 'laqp-panel-head');
    head.append(el('h1', '', 'Configuración'), el('p', '', 'Tu correo y tus datos de acceso son privados: nunca aparecen en tu perfil.'));
    const slot = el('div');
    slot.dataset.editor = '';
    slot.append(editor());
    const edit = setting('Datos del perfil', 'Es lo que ven las demás personas.', slot);
    edit.id = 'edit';
    const privacy = setting('Privacidad', 'Lo que guardás es privado hasta que lo compartas acá. Tu lista de amigos la ves sólo vos: en tu perfil aparece la cantidad.',
      choose('Quién puede enviarte solicitudes', [['everyone', 'Todas las personas'], ['nobody', 'Nadie']], data.friend_requests, (value, undo) => save({ friend_requests: value }, undo)),
      toggle('Mostrar mis comentarios en mi perfil', data.show_comments, (on, undo) => save({ show_comments: on }, undo)),
      el('h3', '', 'Compartir en mi perfil'),
      ...switches(Object.entries(V.SECTIONS), data.shared_sections, 'shared_sections', false));
    const notices = setting('Notificaciones', 'Elegí de qué querés enterarte.',
      ...switches([['friend_request', 'Solicitudes de amistad'], ['friend_accepted', 'Solicitudes aceptadas'], ['mention', 'Menciones'], ['reply', 'Respuestas a mis comentarios']], data.muted_notifications, 'muted_notifications', true));
    panel.replaceChildren(head, edit,
      setting('Correo electrónico', 'Privado. Lo usás para entrar.', emailForm()),
      setting('Contraseña', 'Usá al menos 8 caracteres.', passwordForm()),
      setting('Métodos de acceso', 'Las identidades vinculadas a tu cuenta.', accessMethods()),
      privacy, notices,
      setting('Personas bloqueadas', 'No pueden enviarte solicitudes, responderte ni mencionarte.', blockedPeople()),
      setting('Sesiones', 'Si entraste desde un dispositivo ajeno, cerrá todas.', sessions()));
    const leave = setting('Eliminar cuenta', 'Borra tu cuenta y tus datos personales para siempre.', deletion());
    leave.id = 'delete-account';
    leave.classList.add('is-danger-zone');
    panel.append(leave);
    if (pendingDeletion()) leave.scrollIntoView({ block: 'start' });
    else if (focus === 'edit') edit.scrollIntoView({ block: 'start' });
  }

  // ── Navegación ──────────────────────────────────────────────────────────
  const ROUTES = { profile: 'profile', friends: 'profile', activity: 'activity', settings: 'settings', edit: 'settings' };
  const route = () => { const name = location.hash.slice(1); return ROUTES[name] ? name : 'profile'; };
  function go(name) {
    if (route() === name) void open(name, true);
    else location.hash = name;
  }

  async function open(name, force = false) {
    const tab = ROUTES[name];
    root.querySelectorAll('[data-account-tab]').forEach(node => {
      if (node.dataset.accountTab === tab) node.setAttribute('aria-current', 'page');
      else node.removeAttribute('aria-current');
    });
    if (state.tab === tab && !force && !['friends', 'edit'].includes(name)) return;
    state.tab = tab;
    const panel = el('div', `laqp-panel is-${tab}`);
    panel.append(empty('Cargando…'));
    state.panel.replaceChildren(panel);
    try {
      await { profile: profilePanel, activity: activityPanel, settings: settingsPanel }[tab](panel, name);
    } catch (error) {
      panel.replaceChildren(empty(C.errorText(error, 'No pudimos cargar esta sección.')), button('Reintentar', 'laqp-secondary-button', () => open(name, true)));
    }
  }

  function render(force = false) {
    if (!auth()?.ready || state.deleted) return;
    const owner = C.user()?.id || '';
    const key = `${owner}|${Boolean(auth().profile)}|${auth().failed}`;
    if (!force && key === state.owner) return; // La renovación de la sesión no reinicia lo que se está editando.
    state.owner = key;
    state.tab = '';
    if (!owner) return signedOut();
    if (!auth().profile) return withoutProfile();
    const nav = el('nav', 'laqp-account-nav');
    nav.setAttribute('aria-label', 'Secciones de Mi cuenta');
    nav.append(...TABS.map(([name, label]) => {
      const link = el('a', '', label);
      link.href = `#${name}`;
      link.dataset.accountTab = name;
      return link;
    }));
    state.panel = el('div', 'laqp-account-panel');
    root.replaceChildren(nav, state.panel);
    void open(pendingDeletion() ? 'settings' : route(), true);
    // Acceso a moderación sólo para el equipo; el permiso real lo verifica la base.
    void C.client().from('staff_roles').select('role').eq('user_id', owner).maybeSingle().then(({ data }) => {
      if (!data?.role || !nav.isConnected) return;
      const link = el('a', 'is-staff', 'Moderación');
      link.href = '/account/comments/';
      nav.append(link);
    });
  }

  window.addEventListener('hashchange', () => { if (state.panel?.isConnected) void open(route()); });
  document.addEventListener('laqp-account-render', () => render());
  document.addEventListener('laqp-auth-change', () => render());
  window.LAQPAccountPage = Object.freeze({ render });
  render();
})();
