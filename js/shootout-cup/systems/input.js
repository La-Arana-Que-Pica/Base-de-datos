/**
 * Controles unificados: mouse, táctil y teclado.
 *
 *  - Patear: clic / toque en cualquier parte del lienzo, Espacio o Enter detienen la barra.
 *  - Atajar: el puntero indica adónde van los guantes. En táctil, el objetivo queda
 *    TOUCH_OFFSET px por encima del dedo para que la mano no tape la marca.
 *    Flechas / WASD mueven los guantes desde el teclado.
 */
const TOUCH_OFFSET = 64; // px CSS

export function bindInput({ canvas, renderer, getGame, onPause }) {
  const keys = new Set();
  let raf = 0;

  function logical(e, touch) {
    const p = renderer.toLogical(e.clientX, e.clientY - (touch && getGame()?.follows ? TOUCH_OFFSET : 0));
    return p;
  }

  function onDown(e) {
    const game = getGame();
    if (!game) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    const p = logical(e, e.pointerType === 'touch');
    game.pointTo(p.x, p.y, { down: true });
    game.press();
  }
  function onMove(e) {
    const game = getGame();
    if (!game) return;
    if (e.pointerType === 'touch' && e.buttons === 0 && e.pressure === 0) return;
    const p = logical(e, e.pointerType === 'touch');
    game.pointTo(p.x, p.y, { down: e.buttons > 0 });
  }
  function onKey(e) {
    const k = e.key;
    if ((k === 'p' || k === 'P' || k === 'Escape') && canvas.isConnected && canvas.offsetParent) { onPause?.(); return; }
    const game = getGame();
    if (!game) return;
    if (k === ' ' || k === 'Enter') {
      if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      if (!e.repeat) game.press({ key: true });
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's'].includes(k)) {
      e.preventDefault();
      keys.add(k);
      if (!raf) raf = requestAnimationFrame(tick);
    }
  }
  function onKeyUp(e) { keys.delete(e.key); }
  let last = 0;
  function tick(ts) {
    const game = getGame();
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    last = ts;
    if (!game || !keys.size) { raf = 0; last = 0; return; }
    const sp = 7 * dt;
    let dx = 0, dy = 0;
    if (keys.has('ArrowLeft') || keys.has('a')) dx -= sp;
    if (keys.has('ArrowRight') || keys.has('d')) dx += sp;
    if (keys.has('ArrowUp') || keys.has('w')) dy += sp;
    if (keys.has('ArrowDown') || keys.has('s')) dy -= sp;
    game.nudge(dx, dy);
    raf = requestAnimationFrame(tick);
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKeyUp);
    cancelAnimationFrame(raf);
  };
}
