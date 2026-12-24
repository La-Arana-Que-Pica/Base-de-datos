'use strict';

(function () {
  const USERNAME_RE = /^[A-Za-z0-9._]{3,24}$/;
  const DEFAULT_AVATAR = '/assets/avatars/avatar-1.webp';
  const LOCAL_AVATARS = Object.freeze([
    '/assets/avatars/avatar-1.svg',
    '/assets/avatars/avatar-2.svg',
    '/assets/avatars/avatar-3.svg',
    '/assets/avatars/avatar-4.svg',
  ]);
  const GOOGLE_AVATAR_RE = /^https:\/\/lh3\.googleusercontent\.com\//i;
  const USERNAME_COOLDOWN_DAYS = 30;
  const USERNAME_COOLDOWN_MS = USERNAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  const state = {
    session: null,
    profile: null,
    profileError: null,
    authError: null,
    avatarCleanupPending: false,
    ready: false,
    mode: 'login',
  };
  let authSubscription = null;
  let recoveryModeActive = false;
  let recoveryExitPromise = null;

  function client() {
    if (window.LAQP_SUPABASE) return window.LAQP_SUPABASE;
    return window.LAQPCreateSupabaseClient?.() || null;
  }

  // The private Draft staging project has Auth but no website social profiles.
  // This capability changes form fields only; Supabase still verifies Auth.
  function stagingEmailAuth() {
    const c = window.LAQP_DRAFT_STAGING_AUTH_CONFIG;
    return ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
      && c?.enabled === true && c.contractVerified === true && c.webProfiles === false
      && c.projectRef === 'niyqnkoqngyoogpwkegl'
      && client()?.supabaseUrl === 'https://niyqnkoqngyoogpwkegl.supabase.co';
  }

  async function waitForClient() {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const instance = client();
      if (instance) return instance;
      await new Promise(resolve => window.setTimeout(resolve, 25));
    }
    return null;
  }
  const user = () => state.session?.user || null;
  const profile = () => state.profile;

  function emit(name, detail) {
    document.dispatchEvent(new CustomEvent(name, { detail }));
  }

  function siteRootUrl() {
    if (window.location.hostname === 'laqp.website' || window.location.hostname === 'www.laqp.website') {
      return 'https://laqp.website/';
    }
    return `${window.location.origin}/`;
  }

  function authRedirectUrl() {
    const target = new URL(window.location.href);
    target.hash = '';
    target.searchParams.delete('laqp-recovery');
    if (target.origin !== window.location.origin || !['http:', 'https:'].includes(target.protocol)) {
      return siteRootUrl();
    }
    return target.toString();
  }

  function passwordRedirectUrl() {
    return `${siteRootUrl()}?laqp-recovery=1`;
  }

  function hasPasswordRecoveryParam() {
    return new URLSearchParams(window.location.search).get('laqp-recovery') === '1';
  }

  function clearPasswordRecoveryParam() {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('laqp-recovery')) return;
    url.searchParams.delete('laqp-recovery');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }

  function enterPasswordRecovery(session = state.session) {
    if (!session) return false;
    const wasActive = recoveryModeActive;
    recoveryModeActive = true;
    state.session = null;
    state.profile = null;
    state.profileError = null;
    state.authError = null;
    state.ready = true;
    renderHeader();
    renderAccountPage();
    if (!wasActive) openModal('update-password');
    clearPasswordRecoveryParam();
    if (!wasActive) emit('laqp-auth-change', { event: 'PASSWORD_RECOVERY', session: null, profile: null, recovery: true });
    return true;
  }

  function normalizeUsername(value) {
    return String(value || '').trim();
  }

  function validateUsername(value) {
    const normalized = normalizeUsername(value);
    if (!normalized) return { ok: false, message: 'Ingresá un nombre de usuario.' };
    if (!USERNAME_RE.test(normalized)) {
      return { ok: false, message: 'Usá entre 3 y 24 letras, números, punto o guion bajo.' };
    }
    return { ok: true, value: normalized };
  }

  function projectStoragePrefix() {
    const projectUrl = window.LAQP_SUPABASE_CONFIG?.url || 'https://npyvbqzgcdoujfxefsdr.supabase.co';
    return `${projectUrl}/storage/v1/object/public/avatars/`;
  }

  function isStorageAvatar(value) {
    const raw = String(value || '').trim();
    return raw.startsWith(projectStoragePrefix());
  }

  function safeAvatarUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return DEFAULT_AVATAR;
    if (LOCAL_AVATARS.includes(raw) || GOOGLE_AVATAR_RE.test(raw) || isStorageAvatar(raw)) return raw;
    return DEFAULT_AVATAR;
  }

  // Each upload has its own immutable URL; rendering must never change it.
  // Los predeterminados se guardan como .svg (1,5 MB) y se muestran en su versión .webp (20 KB).
  function avatarDisplayUrl(value) { return safeAvatarUrl(value).replace(/^(\/assets\/avatars\/avatar-[1-4])\.svg$/, '$1.webp'); }
  const avatarTools = () => import('/js/avatar.mjs?v=20261223d');
  let avatarMutationBusy = false;

  function isGoogleAvatar(value) {
    return GOOGLE_AVATAR_RE.test(String(value || '').trim());
  }

  function humanError(error, fallback = 'No pudimos completar la operación.') {
    if (error) console.warn('[LAqP Auth]', error);
    const message = String(error?.message || '').toLowerCase();
    const code = String(error?.code || '').toLowerCase();
    if (message.includes('invalid login') || message.includes('invalid credentials')) return 'El correo o la contraseña no son correctos.';
    if (message.includes('email not confirmed')) return 'Primero confirmá tu correo desde el mensaje que te enviamos.';
    if (message.includes('already registered') || message.includes('user already registered')) return 'Ese correo ya tiene una cuenta.';
    if (message.includes('password') && (message.includes('weak') || message.includes('least'))) return 'La contraseña no cumple los requisitos mínimos.';
    if (message.includes('rate limit') || message.includes('too many')) return 'Hubo demasiados intentos. Esperá unos minutos y probá de nuevo.';
    if (message.includes('username_reserved')) return 'Ese nombre está reservado para el equipo de LAqP.';
    if (message.includes('username_change_cooldown')) return 'No podés volver a cambiar tu nombre de usuario todavía.';
    if (code === '23505' || message.includes('duplicate') || message.includes('unique')) return 'Ese nombre de usuario ya está utilizado.';
    if (message.includes('fetch') || message.includes('network')) return 'No pudimos conectarnos. Revisá tu conexión e intentá otra vez.';
    return fallback;
  }

  // Los avisos de sesión llegan juntos al entrar: comparten el mismo pedido.
  let profileRequest = null;
  function loadProfile() {
    const owner = user()?.id || '';
    if (profileRequest?.owner !== owner) {
      const request = { owner, promise: fetchProfile().finally(() => { if (profileRequest === request) profileRequest = null; }) };
      profileRequest = request;
    }
    return profileRequest.promise;
  }

  async function fetchProfile() {
    if (stagingEmailAuth()) { state.profile = null; state.profileError = null; return null; }
    if (!client() || !user()) {
      state.profile = null;
      state.profileError = null;
      return null;
    }
    const { data, error } = await client()
      .from('profiles')
      .select('id,username,display_name,avatar_url,bio,created_at,fan_team_ids,national_team_id')
      .eq('id', user().id)
      .maybeSingle();
    if (error) throw error;
    if (data && document.querySelector('[data-laqp-account-page]')) {
      data.username_changed_at = await loadOwnUsernameChangedAt();
    }
    state.profile = data || null;
    state.profileError = data ? null : new Error('profile_not_found');
    return state.profile;
  }

  async function loadOwnUsernameChangedAt() {
    const { data, error } = await client()
      .from('account_settings')
      .select('username_changed_at')
      .eq('user_id', user().id)
      .maybeSingle();
    if (error) throw error;
    return data?.username_changed_at || null;
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function usernameCooldownState(currentProfile = state.profile) {
    const changedAt = currentProfile?.username_changed_at ? new Date(currentProfile.username_changed_at) : null;
    if (!changedAt || Number.isNaN(changedAt.getTime())) return { available: true, nextChangeAt: null };
    const nextChangeAt = new Date(changedAt.getTime() + USERNAME_COOLDOWN_MS);
    return { available: Date.now() >= nextChangeAt.getTime(), nextChangeAt };
  }

  function renderUsernameCooldown(node, currentProfile = state.profile) {
    if (!node) return;
    const cooldown = usernameCooldownState(currentProfile);
    node.classList.toggle('is-blocked', !cooldown.available);
    if (cooldown.available) {
      node.textContent = 'Podés cambiar tu nombre de usuario.';
      return;
    }
    const formatted = new Intl.DateTimeFormat(window.LAQP_DATE_LOCALE || 'es-AR', { dateStyle: 'long' }).format(cooldown.nextChangeAt);
    node.textContent = `Podrás volver a cambiar tu nombre de usuario el ${formatted}. Los cambios sólo de mayúsculas/minúsculas siguen permitidos.`;
  }

  function renderHeader() {
    const header = document.querySelector('#header');
    if (!header) return;
    let root = header.querySelector('#laqp-account-control');
    if (!root) {
      root = element('div', 'laqp-account-control');
      root.id = 'laqp-account-control';
      header.appendChild(root);
    }
    root.replaceChildren();

    if (!state.ready) {
      root.classList.add('is-loading');
      root.setAttribute('aria-hidden', 'true');
      return;
    }
    root.classList.remove('is-loading');
    root.removeAttribute('aria-hidden');

    if (!user()) {
      const sessionUnavailable = Boolean(state.authError);
      const button = element('button', 'laqp-login-button', sessionUnavailable ? 'Reintentar' : 'Iniciar sesión');
      button.type = 'button';
      if (sessionUnavailable) button.addEventListener('click', () => refreshAuth('SESSION_RETRY'));
      else button.addEventListener('click', () => openModal('login'));
      root.appendChild(button);
      emit('laqp-header-render');
      return;
    }

    const details = element('details', 'laqp-user-menu');
    const summary = element('summary', 'laqp-user-summary');
    const image = element('img');
    image.src = avatarDisplayUrl(state.profile?.avatar_url);
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => { image.src = DEFAULT_AVATAR; }, { once: true });
    const label = element('span', '', state.profile?.display_name || state.profile?.username || 'Mi cuenta');
    summary.append(image, label);
    const menu = element('div', 'laqp-user-menu-panel');
    const accountLink = element('a', '', 'Mi cuenta');
    accountLink.href = `${window.laqpHomeUrl?.() || '/'}account/`;
    const activityLink = element('a', '', 'Mi actividad');
    activityLink.href = `${accountLink.href}#activity`;
    const settingsLink = element('a', '', 'Configuración');
    settingsLink.href = `${accountLink.href}#settings`;
    const logout = element('button', '', 'Cerrar sesión');
    logout.type = 'button';
    logout.addEventListener('click', signOut);
    menu.append(accountLink, activityLink, settingsLink, logout);
    details.append(summary, menu);
    root.appendChild(details);
    emit('laqp-header-render');
  }

  function ensureModal() {
    let modal = document.querySelector('#laqp-auth-modal');
    if (modal) return modal;
    modal = element('div', 'laqp-auth-modal');
    modal.id = 'laqp-auth-modal';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `
      <button class="laqp-auth-backdrop" type="button" aria-label="Cerrar"></button>
      <section class="laqp-auth-dialog" role="dialog" aria-modal="true" aria-labelledby="laqp-auth-title">
        <button class="laqp-auth-close" type="button" aria-label="Cerrar">×</button>
        <div class="laqp-auth-brand">LAqP.website</div>
        <h2 id="laqp-auth-title"></h2>
        <p id="laqp-auth-intro" class="laqp-auth-intro"></p>
        <button id="laqp-google-login" class="laqp-google-button" type="button"><span aria-hidden="true">G</span> Continuar con Google</button>
        <div id="laqp-auth-separator" class="laqp-auth-separator"><span>o con email</span></div>
        <form id="laqp-auth-form" class="laqp-auth-form" novalidate>
          <label id="laqp-auth-username-row">Nombre de usuario<input id="laqp-auth-username" name="username" maxlength="24"></label>
          <label id="laqp-auth-email-row">Correo electrónico<input id="laqp-auth-email" name="email" type="email"></label>
          <label id="laqp-auth-password-row"><span id="laqp-auth-password-label">Contraseña</span><input id="laqp-auth-password" name="password" type="password" minlength="8"></label>
          <label id="laqp-auth-repeat-row"><span id="laqp-auth-repeat-label">Repetir contraseña</span><input id="laqp-auth-repeat" name="repeat" type="password" minlength="8"></label>
          <button id="laqp-auth-submit" class="laqp-primary-button" type="submit"></button>
        </form>
        <p id="laqp-auth-message" class="laqp-form-message" role="status" aria-live="polite"></p>
        <div id="laqp-auth-links" class="laqp-auth-links"></div>
      </section>`;
    document.body.appendChild(modal);
    modal.querySelector('.laqp-auth-backdrop').addEventListener('click', closeModal);
    modal.querySelector('.laqp-auth-close').addEventListener('click', closeModal);
    modal.querySelector('#laqp-auth-form').addEventListener('submit', submitAuth);
    modal.querySelector('#laqp-google-login').addEventListener('click', signInGoogle);
    modal.querySelector('#laqp-auth-links').addEventListener('click', event => {
      const target = event.target.closest('button[data-auth-mode]');
      if (target) openModal(target.dataset.authMode);
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !recoveryModeActive || state.mode !== 'update-password') return;
      if (!modal.classList.contains('is-open')) return;
      event.preventDefault();
      closeModal();
    });
    return modal;
  }

  function modeCopy() {
    if (stagingEmailAuth() && state.mode === 'register') return ['Crear cuenta de staging', 'Usá el correo descartable autorizado. Confirmalo antes de conservar tu progreso.', 'Crear cuenta'];
    if (stagingEmailAuth() && state.mode === 'login') return ['Iniciar sesión en staging', 'Esta cuenta de prueba conserva tu progreso de Draft. No usa el perfil público de LAqP.', 'Iniciar sesión'];
    if (state.mode === 'register') return ['Crear cuenta', 'Elegí tu nombre público. El correo nunca se muestra en tu perfil.', 'Crear cuenta'];
    if (state.mode === 'recover') return ['Recuperar contraseña', 'Te enviaremos un enlace seguro para elegir una contraseña nueva.', 'Enviar enlace'];
    if (state.mode === 'update-password') return ['Nueva contraseña', 'Elegí una contraseña nueva para tu cuenta.', 'Guardar contraseña'];
    return ['Iniciar sesión', 'Entrá para comentar y responder en LAqP.', 'Iniciar sesión'];
  }

  function addModeLink(container, text, mode) {
    const button = element('button', '', text);
    button.type = 'button';
    button.dataset.authMode = mode;
    container.appendChild(button);
  }

  function configureAuthField(modal, name, { visible, required = false, autocomplete = 'off', clear = false }) {
    const row = modal.querySelector(`#laqp-auth-${name}-row`);
    const input = modal.querySelector(`#laqp-auth-${name}`);
    row.hidden = !visible;
    input.disabled = !visible;
    input.required = visible && required;
    input.autocomplete = visible ? autocomplete : 'off';
    if (!visible || clear) input.value = '';
  }

  function renderModal() {
    const modal = ensureModal();
    const [title, intro, submit] = modeCopy();
    modal.querySelector('#laqp-auth-title').textContent = title;
    modal.querySelector('#laqp-auth-intro').textContent = intro;
    modal.querySelector('#laqp-auth-submit').textContent = submit;
    modal.querySelector('#laqp-auth-message').textContent = '';
    modal.querySelector('#laqp-auth-message').className = 'laqp-form-message';
    const isRegister = state.mode === 'register';
    const isRecover = state.mode === 'recover';
    const isUpdate = state.mode === 'update-password';
    const isLogin = state.mode === 'login';
    configureAuthField(modal, 'username', {
      visible: isRegister && !stagingEmailAuth(),
      required: isRegister && !stagingEmailAuth(),
      autocomplete: 'username',
    });
    configureAuthField(modal, 'email', {
      visible: isLogin || isRegister || isRecover,
      required: isLogin || isRegister || isRecover,
      autocomplete: 'email',
    });
    configureAuthField(modal, 'password', {
      visible: isLogin || isRegister || isUpdate,
      required: isLogin || isRegister || isUpdate,
      autocomplete: isLogin ? 'current-password' : 'new-password',
      clear: true,
    });
    configureAuthField(modal, 'repeat', {
      visible: isRegister || isUpdate,
      required: isRegister || isUpdate,
      autocomplete: 'new-password',
      clear: true,
    });
    modal.querySelector('#laqp-auth-password-label').textContent = isUpdate ? 'Nueva contraseña' : 'Contraseña';
    modal.querySelector('#laqp-auth-repeat-label').textContent = isUpdate ? 'Repetir nueva contraseña' : 'Repetir contraseña';
    modal.querySelector('#laqp-google-login').hidden = isRecover || isUpdate || stagingEmailAuth();
    modal.querySelector('#laqp-auth-separator').hidden = isRecover || isUpdate || stagingEmailAuth();
    const links = modal.querySelector('#laqp-auth-links');
    links.replaceChildren();
    links.hidden = isUpdate;
    if (state.mode !== 'login' && !isUpdate) addModeLink(links, 'Ya tengo cuenta', 'login');
    if (state.mode !== 'register' && !isUpdate) addModeLink(links, 'Crear cuenta', 'register');
    if (!isRecover && !isUpdate && !stagingEmailAuth()) addModeLink(links, 'Olvidé mi contraseña', 'recover');
  }

  function openModal(mode = 'login') {
    state.mode = recoveryModeActive ? 'update-password' : mode;
    renderModal();
    const modal = ensureModal();
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('laqp-modal-open');
    setTimeout(() => modal.querySelector('input:not(:disabled)')?.focus(), 0);
  }

  function hideModal() {
    const modal = document.querySelector('#laqp-auth-modal');
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('laqp-modal-open');
  }

  function closeModal() {
    if (recoveryModeActive && state.mode === 'update-password') {
      void endPasswordRecovery();
      return;
    }
    hideModal();
  }

  async function endPasswordRecovery({ openLogin = false, successMessage = '' } = {}) {
    if (recoveryExitPromise) return recoveryExitPromise;
    hideModal();
    recoveryExitPromise = (async () => {
      try {
        const { error } = await client().auth.signOut({ scope: 'local' });
        if (error) throw error;
      } catch (error) {
        console.warn('[LAqP Auth] No se pudo cerrar limpiamente la sesión de recuperación.', error);
      } finally {
        hideModal();
        recoveryModeActive = false;
        clearPasswordRecoveryParam();
        state.session = null;
        state.profile = null;
        state.profileError = null;
        state.authError = null;
        state.ready = true;
        state.mode = 'login';
        renderHeader();
        renderAccountPage();
        emit('laqp-auth-change', { event: 'RECOVERY_ENDED', session: null, profile: null });
        if (openLogin) {
          openModal('login');
          if (successMessage) setMessage(successMessage, 'success');
        }
      }
    })();
    try {
      await recoveryExitPromise;
    } finally {
      recoveryExitPromise = null;
    }
  }

  function setMessage(text, type = '') {
    const node = document.querySelector('#laqp-auth-message');
    if (!node) return;
    node.textContent = text;
    node.className = `laqp-form-message${type ? ` is-${type}` : ''}`;
  }

  async function usernameAvailable(username) {
    const { data, error } = await client().from('profiles').select('id').eq('username', username).limit(1);
    if (error) throw error;
    return !data?.length;
  }

  async function submitAuth(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    const email = form.email.value.trim();
    const password = form.password.value;
    const repeat = form.repeat.value;
    submit.disabled = true;
    setMessage('Procesando…');
    try {
      if (state.mode === 'register') {
        const check = stagingEmailAuth() ? { ok: true, value: null } : validateUsername(form.username.value);
        if (!check.ok) throw new Error(check.message);
        if (password.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
        if (password !== repeat) throw new Error('Las contraseñas no coinciden.');
        if (!stagingEmailAuth() && !(await usernameAvailable(check.value))) throw Object.assign(new Error('username_taken'), { code: '23505' });
        const { data, error } = await client().auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: authRedirectUrl(),
            data: stagingEmailAuth() ? {} : { username: check.value, display_name: check.value },
          },
        });
        if (error) throw error;
        setMessage(data.session ? 'Cuenta creada. Ya podés participar.' : 'Revisá tu correo para confirmar la cuenta.', 'success');
        return;
      }
      if (state.mode === 'recover') {
        const { error } = await client().auth.resetPasswordForEmail(email, { redirectTo: passwordRedirectUrl() });
        if (error) throw error;
        setMessage('Revisá tu correo para continuar con la recuperación.', 'success');
        return;
      }
      if (state.mode === 'update-password') {
        if (password.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
        if (password !== repeat) throw new Error('Las contraseñas no coinciden.');
        const { error } = await client().auth.updateUser({ password });
        if (error) throw error;
        await endPasswordRecovery({
          openLogin: true,
          successMessage: 'Contraseña actualizada. Iniciá sesión con tu nueva contraseña.',
        });
        return;
      }
      const { error } = await client().auth.signInWithPassword({ email, password });
      if (error) throw error;
      setMessage('Sesión iniciada.', 'success');
      setTimeout(closeModal, 500);
    } catch (error) {
      const direct = ['Las contraseñas no coinciden.', 'La contraseña debe tener al menos 8 caracteres.'].includes(error?.message) || error?.message?.startsWith('Usá entre');
      setMessage(direct ? error.message : humanError(error), 'error');
    } finally {
      submit.disabled = false;
    }
  }

  async function signInGoogle() {
    setMessage('Abriendo Google…');
    const { error } = await client().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: authRedirectUrl() },
    });
    if (error) setMessage(humanError(error, 'No pudimos iniciar sesión con Google.'), 'error');
  }

  async function signOut() {
    try {
      const { error } = await client().auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch (error) {
      console.warn('[LAqP Auth] No se pudo cerrar la sesión remota.', error);
    } finally {
      state.session = null;
      state.profile = null;
      state.profileError = null;
      state.authError = null;
      renderHeader();
      renderAccountPage();
      emit('laqp-auth-change', { session: null, profile: null });
    }
  }

  async function saveProfile(values) {
    const check = validateUsername(values.username);
    if (!check.ok) throw new Error(check.message);
    const displayName = String(values.display_name || '').trim().slice(0, 60);
    const bio = String(values.bio || '').trim().slice(0, 280);
    const avatar = String(values.avatar_url || LOCAL_AVATARS[0]).trim();
    const fanTeams = [...new Set((values.fan_team_ids || []).filter(id => /^\d{1,9}$/.test(id)))].slice(0, 2);
    const nationalTeam = /^\d{1,9}$/.test(values.national_team_id || '') ? values.national_team_id : null;
    const currentAvatar = String(state.profile?.avatar_url || '').trim();
    const keepsGoogleAvatar = isGoogleAvatar(currentAvatar) && avatar === currentAvatar;
    const keepsStorageAvatar = isStorageAvatar(currentAvatar) && avatar === currentAvatar;
    if (!LOCAL_AVATARS.includes(avatar) && !keepsGoogleAvatar && !keepsStorageAvatar) {
      throw new Error('Elegí uno de los avatares de LAqP disponibles o subí una foto de perfil.');
    }
    if (avatarMutationBusy) throw new Error('Esperá a que termine el cambio de foto.');
    const owner = user().id;
    avatarMutationBusy = true;
    let data;
    try {
      const tools = await avatarTools();
      const result = await tools.updateProfileAvatar(client(), owner, state.profile?.avatar_url ?? null,
        { username: check.value, display_name: displayName || null, avatar_url: avatar || null, bio: bio || null, fan_team_ids: fanTeams, national_team_id: nationalTeam });
      data = result.profile;
      state.avatarCleanupPending = result.cleanupPending;
      if (result.cleanupPending) console.warn('[LAqP Avatar] Limpieza pendiente de mantenimiento.');
    } finally { avatarMutationBusy = false; }
    if (user()?.id !== owner) throw new Error('La sesión cambió. Volvé a ingresar.');
    if (document.querySelector('[data-laqp-account-page]')) {
      data.username_changed_at = await loadOwnUsernameChangedAt();
    }
    applyProfile(data);
    return data;
  }

  // La página de cuenta vive en js/account-page.js: acá sólo se le avisa que cambió la sesión.
  function renderAccountPage() {
    if (document.querySelector('[data-laqp-account-page]')) emit('laqp-account-render', { user: user(), profile: state.profile });
  }

  function applyProfile(data) {
    state.profile = data;
    state.profileError = null;
    renderHeader();
    emit('laqp-profile-change', { profile: data });
  }

  // Una sola mutación de foto por vez. canvas nulo: vuelve al avatar predeterminado.
  async function changeAvatar(canvas) {
    if (avatarMutationBusy || !client() || !user()) throw new Error('Esperá a que termine el cambio de foto.');
    avatarMutationBusy = true;
    try {
      const tools = await avatarTools();
      const owner = user().id;
      const expected = state.profile?.avatar_url ?? null;
      const result = canvas
        ? await tools.uploadAvatar(client(), owner, await tools.encodeAvatar(canvas))
        : await tools.updateProfileAvatar(client(), owner, expected, { avatar_url: LOCAL_AVATARS[0] });
      if (user()?.id !== owner) throw new Error('La sesión cambió. Volvé a ingresar.');
      applyProfile({ ...state.profile, ...result.profile });
      return result;
    } finally { avatarMutationBusy = false; }
  }

  async function refreshAuth(eventName = 'INITIAL_SESSION') {
    const recoveryRequested = hasPasswordRecoveryParam();
    try {
      const { data, error } = await client().auth.getSession();
      if (error) throw error;
      state.authError = null;
      if (data.session && (recoveryRequested || recoveryModeActive)) {
        enterPasswordRecovery(data.session);
        return;
      }
      state.session = data.session || null;
      if (!state.session) {
        state.profile = null;
        state.profileError = null;
      } else {
        try {
          await loadProfile();
        } catch (error) {
          console.warn('[LAqP Auth] La sesión sigue activa, pero no se pudo cargar el perfil.', error);
          state.profile = null;
          state.profileError = error;
        }
      }
    } catch (error) {
      console.warn('[LAqP Auth] No se pudo comprobar la sesión. Se conserva el estado local actual.', error);
      state.authError = error;
    } finally {
      state.ready = true;
      renderHeader();
      renderAccountPage();
      emit('laqp-auth-change', { event: eventName, session: state.session, profile: state.profile });
    }
  }

  function handleAuthChange(event, session) {
    window.setTimeout(async () => {
      state.authError = null;
      if (session && (event === 'PASSWORD_RECOVERY' || recoveryModeActive || hasPasswordRecoveryParam())) {
        enterPasswordRecovery(session);
        return;
      }
      state.session = session || null;
      try {
        // Renovar la sesión o volver a la pestaña no cambia el perfil: no se vuelve a pedir.
        const known = session && state.profile?.id === session.user.id && ['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED'].includes(event);
        if (!known) state.profile = session ? await loadProfile() : null;
        if (!session) state.profileError = null;
      } catch (error) {
        console.warn('[LAqP Auth] No se pudo cargar el perfil.', error);
        state.profile = null;
        state.profileError = error;
      }
      state.ready = true;
      renderHeader();
      renderAccountPage();
      emit('laqp-auth-change', { event, session: state.session, profile: state.profile });
    }, 0);
  }

  async function init() {
    ensureModal();
    renderHeader();
    const authClient = await waitForClient();
    if (!authClient) {
      const error = new Error('No se pudo inicializar el cliente de Supabase.');
      console.error('[LAqP Auth]', error);
      state.authError = error;
      state.ready = true;
      renderHeader();
      renderAccountPage();
      emit('laqp-auth-change', { event: 'CLIENT_UNAVAILABLE', session: state.session, profile: state.profile, error: true });
      return;
    }
    const result = authClient.auth.onAuthStateChange(handleAuthChange);
    authSubscription = result.data.subscription;
    await refreshAuth();
    if (hasPasswordRecoveryParam()) enterPasswordRecovery(state.session);
  }

  window.LAQPAuth = Object.freeze({
    get user() { return user(); },
    get profile() { return profile(); },
    get ready() { return state.ready; },
    avatarURL: () => avatarDisplayUrl(state.profile?.avatar_url),
    open: openModal,
    close: closeModal,
    signOut,
    refreshProfile: async () => {
      try {
        await loadProfile();
      } catch (error) {
        console.warn('[LAqP Auth] No se pudo cargar el perfil.', error);
        state.profile = null;
        state.profileError = error;
      }
      renderHeader();
      renderAccountPage();
    },
    saveProfile,
    validateUsername,
    // Para js/account-page.js.
    get failed() { return Boolean(state.authError); },
    get cleanupPending() { return state.avatarCleanupPending; },
    retry: () => refreshAuth('SESSION_RETRY'),
    changeAvatar,
    avatarTools,
    avatarDisplayUrl,
    localAvatars: LOCAL_AVATARS,
    isStorageAvatar,
    isGoogleAvatar,
    renderUsernameCooldown,
    humanError,
  });
  window.laqpAuthOpen = openModal;
  window.laqpCurrentUser = user;
  window.laqpCurrentProfile = profile;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  window.addEventListener('pagehide', () => authSubscription?.unsubscribe?.(), { once: true });
})();
