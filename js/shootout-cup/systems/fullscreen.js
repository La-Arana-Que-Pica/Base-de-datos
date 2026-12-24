/**
 * Pantalla completa de Shootout Cup (sólo presentación: nunca toca el estado del juego).
 *
 * Misma arquitectura que LAqP Draft (draft/js/ui/fullscreen.js):
 *  - un controlador por documento, con guardia contra doble clic;
 *  - el evento nativo `fullscreenchange` es la única fuente de verdad (incluye Escape);
 *  - errores y rechazos se informan en una región accesible;
 *  - se guarda el desplazamiento al entrar y se restaura al salir.
 * Diferencias: en Draft la página entera es el juego; acá la página tiene el encabezado y el
 * pie de LAqP, así que se pone en pantalla completa sólo el contenedor del juego (<main>): el
 * navegador oculta todo lo demás de forma nativa.
 *
 * Sin Fullscreen API (p. ej. Safari en iPhone): «modo inmersivo» dentro de la página (el juego
 * cubre la ventana y oculta la web). Se rotula como tal, sin decir que es pantalla completa.
 */
const ICON_EXPAND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5v2H6v3Zm11-5h5v5h-2V6h-3ZM6 15v3h3v2H4v-5Zm12 0h2v5h-5v-2h3Z"/></svg>';
const ICON_COMPRESS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h2v5H4V7h3Zm8 0h2v3h3v2h-5ZM4 15h5v5H7v-3H4Zm11 0h5v2h-3v3h-2Z"/></svg>';

const controllers = new WeakMap();

function api(doc, target) {
  const request = target.requestFullscreen || target.webkitRequestFullscreen;
  const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
  const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled;
  return {
    supported: typeof request === 'function' && typeof exit === 'function' && enabled !== false,
    element: () => doc.fullscreenElement || doc.webkitFullscreenElement || null,
    request: () => request.call(target, { navigationUI: 'hide' }),
    exit: () => exit.call(doc),
  };
}

export function initFullscreen({ doc = document, target, buttons = [], status = null, onChange = () => {} } = {}) {
  if (controllers.has(doc)) return controllers.get(doc);
  if (!target) return null;
  const view = doc.defaultView;
  const fs = api(doc, target);
  let pending = false;
  let fallback = false;           // modo inmersivo dentro de la página
  let wasActive = false;
  let entryScroll = null;

  const message = (text) => { if (status) status.textContent = text; };
  const nativeActive = () => fs.element() === target;
  const isActive = () => nativeActive() || fallback;
  const mode = () => (nativeActive() ? 'native' : fallback ? 'immersive' : 'normal');

  function sync() {
    const active = isActive();
    target.classList.toggle('is-immersive', active);
    target.dataset.fullscreen = mode();
    doc.documentElement.classList.toggle('sc-immersive-lock', fallback);
    const label = active
      ? (fallback ? 'Salir del modo inmersivo' : 'Salir de pantalla completa')
      : (fs.supported ? 'Pantalla completa' : 'Modo inmersivo');
    for (const b of buttons) {
      b.innerHTML = active ? ICON_COMPRESS : ICON_EXPAND;
      b.setAttribute('aria-label', label);
      b.title = active ? `${label} (Esc)` : label;
      b.setAttribute('aria-pressed', String(active));
      b.disabled = pending;
    }
    if (active && !wasActive) view?.scrollTo?.({ left: 0, top: 0, behavior: 'instant' });
    if (!active && wasActive && entryScroll) {
      view?.scrollTo?.({ left: entryScroll.x, top: entryScroll.y, behavior: 'instant' });
      entryScroll = null;
    }
    if (active !== wasActive) onChange({ active, mode: mode() });
    wasActive = active;
  }

  function setFallback(on) {
    fallback = on;
    sync();
  }

  const onError = () => {
    message('No se pudo cambiar a pantalla completa. Probá de nuevo desde el botón o revisá los permisos del navegador.');
    pending = false;
    sync();
  };

  async function toggle() {
    if (pending) return isActive();
    message('');
    if (!isActive()) entryScroll = { x: view?.scrollX || 0, y: view?.scrollY || 0 };
    if (!fs.supported) {
      setFallback(!fallback);
      if (fallback) message('Tu navegador no permite pantalla completa: se activó el modo inmersivo dentro de la página.');
      return isActive();
    }
    pending = true;
    sync();
    try {
      if (nativeActive()) await fs.exit();
      else await fs.request();
    } catch {
      onError();
    } finally {
      pending = false;
      sync();
    }
    return isActive();
  }

  // Escape: en pantalla completa nativa lo maneja el navegador (llega como fullscreenchange);
  // en el modo inmersivo lo atendemos acá.
  const onKey = (e) => { if (e.key === 'Escape' && fallback) setFallback(false); };

  for (const b of buttons) b.addEventListener('click', toggle);
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(ev, sync);
  for (const ev of ['fullscreenerror', 'webkitfullscreenerror']) doc.addEventListener(ev, onError);
  doc.addEventListener('keydown', onKey);

  const controller = {
    toggle,
    sync,
    isActive,
    mode,
    get supported() { return fs.supported; },
    destroy() {
      for (const b of buttons) b.removeEventListener('click', toggle);
      for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) doc.removeEventListener(ev, sync);
      for (const ev of ['fullscreenerror', 'webkitfullscreenerror']) doc.removeEventListener(ev, onError);
      doc.removeEventListener('keydown', onKey);
      controllers.delete(doc);
    },
  };
  controllers.set(doc, controller);
  sync();
  return controller;
}
