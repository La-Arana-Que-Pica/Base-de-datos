/**
 * Modal reutilizable de Shootout Cup (selector de equipos, camisetas, once…).
 * El contenedor vive dentro de <main>, así también funciona en pantalla completa.
 * Accesible: foco atrapado, Escape y clic en el fondo cierran, devuelve el foco al disparador.
 * Si hay dos abiertos, el teclado es del último.
 */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
const stack = [];

export function createModal(root, { onClose = () => {} } = {}) {
  let opener = null;
  let open = false;

  function close() {
    if (!open) return;
    open = false;
    stack.splice(stack.indexOf(root), 1);
    root.classList.remove('is-open');
    root.hidden = true;
    document.removeEventListener('keydown', onKey, true);
    onClose();
    opener?.focus?.({ preventScroll: true });
  }

  function onKey(e) {
    if (!open || stack[stack.length - 1] !== root) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const items = [...root.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  root.addEventListener('click', (e) => {
    if (e.target === root || e.target.closest('[data-close]')) close();
  });

  return {
    get isOpen() { return open; },
    open(focusEl) {
      if (open) return;
      opener = document.activeElement;
      open = true;
      stack.push(root);
      root.hidden = false;
      requestAnimationFrame(() => root.classList.add('is-open'));
      document.addEventListener('keydown', onKey, true);
      (focusEl || root.querySelector(FOCUSABLE))?.focus({ preventScroll: true });
    },
    close,
  };
}
