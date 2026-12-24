/* Eliminar la propia cuenta: consecuencias → identidad → confirmación. Se carga sólo desde Configuración.
 * La decisión es del servidor (supabase/functions/account-delete): acá no se comprueba nada que importe para la seguridad. */
const C = window.LAQPCommunity;
const { el, button } = C;
const ERRORS = {
  reauth_required: 'Pasó demasiado tiempo desde que comprobaste tu identidad. Volvé a hacerlo.',
  confirmation_mismatch: 'El nombre de usuario no coincide con el de esta cuenta.',
  official_admin_protected: 'La cuenta oficial no se puede eliminar.',
  rate_limited: 'Hubo demasiados intentos. Esperá un rato y probá de nuevo.',
};
// Cada ingreso abre una sesión nueva: si el identificador cambió, la persona volvió a entrar.
const sessionId = token => { try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).session_id || ''; } catch { return ''; } };
const list = (title, items) => {
  const box = el('div');
  const ul = el('ul');
  ul.append(...items.map(text => el('li', '', text)));
  box.append(el('h3', '', title), ul);
  return box;
};

export async function startDeletion({ box, key, say, accountUrl, restart, farewell }) {
  const auth = C.client().auth;
  const account = C.user();
  let pending = null;
  try { pending = JSON.parse(sessionStorage.getItem(key)); } catch { /* sin almacenamiento */ }
  const forget = () => { try { sessionStorage.removeItem(key); } catch { /* sin almacenamiento */ } };
  const cancel = () => { forget(); restart(); box.querySelector('button').focus(); };
  forget();

  // Muestra un paso y lleva el foco a su título, para quien usa teclado o lector de pantalla.
  function step(title, ...content) {
    const note = el('p', 'laqp-form-message');
    note.setAttribute('role', 'status');
    const heading = el('h3', '', title);
    heading.tabIndex = -1;
    const panel = el('div', 'laqp-deletion');
    panel.append(heading, ...content, note);
    box.replaceChildren(panel);
    heading.focus({ preventScroll: true });
    return note;
  }
  const actions = (...nodes) => { const row = el('div', 'laqp-inline-actions'); row.append(...nodes, button('Cancelar', 'laqp-secondary-button', cancel)); return row; };

  function consequences() {
    step('Esta acción no se puede deshacer',
      list('Se borra para siempre', ['Tu perfil, tu correo, tu foto y tus formas de ingreso.', 'Tus amigos, solicitudes, bloqueos, likes y notificaciones.',
        'Tus favoritos, alineaciones y valoraciones, y el progreso de juegos guardado en tu cuenta.', 'Tus comentarios sin respuestas de otras personas.']),
      list('Qué queda', ['Donde otras personas te respondieron se verá «Comentario eliminado», sin tu nombre ni tu texto.',
        'Lo que escribieron las demás personas no cambia, incluidas las menciones a tu nombre.', 'Lo que guardaste sólo en este navegador, sin cuenta.']),
      el('p', '', 'No hay forma de recuperarla. Tu nombre de usuario queda libre para otra persona.'),
      actions(button('Continuar', 'laqp-danger-button', () => identity())));
  }

  async function identity(message = '') {
    const wait = step('Comprobá que sos vos', el('p', '', 'Cargando…'));
    const { data, error } = await auth.getUserIdentities();
    if (error) { say(wait, window.LAQPAuth.humanError(error, 'No pudimos consultar las identidades.'), 'error'); wait.before(actions(button('Reintentar', 'laqp-secondary-button', () => identity()))); return; }
    const identities = data?.identities || [];
    const content = [];
    let note;
    if (identities.some(item => item.provider === 'email')) {
      const form = el('form', 'laqp-setting-form');
      const label = el('label', '', 'Tu contraseña');
      const input = el('input');
      Object.assign(input, { type: 'password', name: 'current', autocomplete: 'current-password', required: true });
      label.append(input);
      const submit = el('button', 'laqp-danger-button', 'Comprobar contraseña');
      form.append(label, submit);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        submit.disabled = true;
        say(note, 'Comprobando…');
        const { error: failure } = await auth.signInWithPassword({ email: account.email, password: input.value });
        if (!failure) return confirmation();
        submit.disabled = false;
        say(note, /invalid/i.test(`${failure.code} ${failure.message}`) ? 'La contraseña no es correcta.' : window.LAQPAuth.humanError(failure), 'error');
        input.select();
      });
      content.push(form);
    }
    const google = identities.find(item => item.provider === 'google');
    if (google) {
      const go = button('Comprobar con Google', 'laqp-danger-button', async () => {
        go.disabled = true;
        say(note, 'Abriendo Google…');
        const { data: current } = await auth.getSession();
        try { sessionStorage.setItem(key, JSON.stringify({ id: account.id, session: sessionId(current.session?.access_token || '') })); }
        catch { say(note, 'Tu navegador no permite completar este paso. Activá el almacenamiento del sitio e intentá otra vez.', 'error'); go.disabled = false; return; }
        const hint = google.identity_data?.email;
        const { error: failure } = await auth.signInWithOAuth({ provider: 'google', options: { redirectTo: accountUrl(), queryParams: { prompt: 'select_account', ...(hint ? { login_hint: hint } : {}) } } });
        if (failure) { forget(); say(note, window.LAQPAuth.humanError(failure, 'No pudimos iniciar sesión con Google.'), 'error'); go.disabled = false; }
      });
      content.push(el('p', '', 'Elegí la misma cuenta de Google con la que entrás a LAqP. Después volvés a esta página.'), go);
    }
    note = step('Comprobá que sos vos', ...content, actions());
    if (message) say(note, message, 'error');
    box.querySelector('input')?.focus({ preventScroll: true });
  }

  function confirmation() {
    const username = window.LAQPAuth.profile.username;
    const form = el('form', 'laqp-setting-form');
    const label = el('label', '', 'Escribí tu nombre de usuario para confirmar');
    const input = el('input');
    Object.assign(input, { type: 'text', name: 'confirm', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, required: true, dir: 'ltr' });
    label.append(input);
    const accept = el('label', 'laqp-deletion-accept');
    const check = el('input');
    Object.assign(check, { type: 'checkbox', required: true });
    accept.append(check, el('span', '', 'Entiendo que mi cuenta y mis datos no se pueden recuperar.'));
    const submit = el('button', 'laqp-danger-button is-final', 'Eliminar mi cuenta para siempre');
    submit.disabled = true;
    const typed = () => input.value.trim().replace(/^@/, '');
    form.addEventListener('input', () => { submit.disabled = !(check.checked && typed().toLowerCase() === username.toLowerCase()); });
    const row = actions();
    row.prepend(submit);
    form.append(C.raw('strong', 'laqp-private-email', `@${username}`), label, accept, row);
    const note = step('Última confirmación', form);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      form.querySelectorAll('button, input').forEach(node => { node.disabled = true; });
      say(note, 'Eliminando tu cuenta…');
      const { error } = await C.client().functions.invoke('account-delete', { body: { username: typed() } });
      if (!error || await gone(error)) return finish();
      const reason = (await error.context?.json?.().catch(() => null))?.message;
      if (reason === 'reauth_required') return identity(ERRORS.reauth_required);
      form.querySelectorAll('button, input').forEach(node => { node.disabled = false; });
      say(note, ERRORS[reason] || 'No pudimos completar la eliminación. No se borró nada: probá de nuevo en unos minutos.', 'error');
    });
  }

  // Si se cortó la conexión después de borrar, la cuenta ya no existe aunque no haya llegado la respuesta.
  async function gone(error) {
    if (error.context?.status >= 400 && ![401, 503, 504].includes(error.context.status)) return false;
    const { error: failure } = await auth.getUser();
    return failure?.code === 'user_not_found';
  }

  async function finish() {
    // También lo que este navegador guardaba de la cuenta (contadores y copias de la sesión).
    for (const store of [localStorage, sessionStorage]) {
      try { Object.keys(store).filter(name => name.includes(account.id)).forEach(name => store.removeItem(name)); } catch { /* sin almacenamiento */ }
    }
    await farewell();
  }

  if (!pending) return consequences();
  if (pending.id !== account.id) {
    step('Entraste con otra cuenta', el('p', '', 'No eliminamos nada. Cerrá sesión y volvé a entrar con la cuenta que querías eliminar.'), actions());
    return;
  }
  const { data } = await auth.getSession();
  return sessionId(data.session?.access_token || '') !== pending.session ? confirmation() : identity('No se completó la comprobación con Google.');
}
