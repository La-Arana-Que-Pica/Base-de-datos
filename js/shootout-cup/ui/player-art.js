/** Retrato y figura de un jugador para los menús, con el estilo de personajes elegido en Ajustes. */
import { drawPortrait } from '../render/appearance.js';
import { drawKitSwatch } from '../render/kit.js';

/** `own()` devuelve los personajes con retrato propio (poligonal) o nada. Se dibuja ya y otra vez al llegar el rostro. */
export function portraitInto(canvas, own, team, player, kit) {
  const g = canvas.getContext('2d'), chars = own?.();
  if (!chars?.portrait) { drawPortrait(g, canvas.width, canvas.height, player.ap, kit); return; }
  const draw = () => { g.clearRect(0, 0, canvas.width, canvas.height); chars.portrait(g, canvas.width, canvas.height, player, kit); };
  draw();
  chars.preload([team.id]).then(() => { if (canvas.isConnected) draw(); });
}

/** Cuerpo entero de espaldas, con nombre y número: se ve la camiseta tal como sale a la cancha. */
export function figureInto(canvas, own, team, player, kit) {
  const g = canvas.getContext('2d'), chars = own?.(), number = team.numbers?.[player.id] || 10;
  if (chars?.preview) {
    const draw = () => { g.clearRect(0, 0, canvas.width, canvas.height); chars.preview(g, canvas.width, canvas.height, player, kit, number); };
    draw();
    chars.preload([team.id]).then(() => { if (canvas.isConnected) draw(); });
    return;
  }
  drawKitSwatch(g, kit, canvas.width, canvas.height);
  // El generador pesa 1,7 MB: sólo lo descargan los estilos sin figura propia.
  Promise.all([import('../render/sprites/preview.js'), import('../render/sprites/generator.js')]).then(async ([{ drawPlayerPreview }, gen]) => {
    const [ok] = await Promise.all([gen.loadTemplate(), gen.preloadKitArt(kit)]);
    if (!ok || !canvas.isConnected) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    drawPlayerPreview(g, { player, kit, number }, 'idle', canvas.width / 2, canvas.height - 6, canvas.height * 0.92);
  }).catch(() => {});   // queda la muestra de la camiseta
}
