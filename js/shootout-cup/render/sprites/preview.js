/** Figura quieta de un jugador para los menús (estilos clásico e historieta). Se carga sólo cuando hace falta. */
import { generatedFor, templateReady } from './generator.js';

/** Ubica una pose: `pt` (punto de la imagen) va al punto de pantalla `at`. */
function place(ctx, P, at, pt, k, width, lift = 0, sy = 1) {
  const { img, meta } = P;
  const w = meta.size?.[0] ?? img.width, h = meta.size?.[1] ?? img.height;
  ctx.save();
  ctx.translate(at.x, at.y - lift);
  if (width !== 1 || sy !== 1) ctx.scale(width, sy);
  ctx.drawImage(img, -pt[0] * k, -pt[1] * k, w * k, h * k);
  ctx.restore();
}

/** Vista previa de una pose generada : pies en (x, y), alto en px. */
export function drawPlayerPreview(ctx, { player, kit, number }, kind, x, y, heightPx) {
  if (!templateReady()) return;
  const gen = generatedFor(player, kit, number);
  ctx.fillStyle = 'rgba(14,30,18,0.3)';
  ctx.beginPath(); ctx.ellipse(x, y, heightPx * 0.19, heightPx * 0.04, 0, 0, Math.PI * 2); ctx.fill();
  const P = gen.pose(kind);
  place(ctx, P, { x, y }, P.meta.anchor, (heightPx * ((player.height || 178) / 180)) / P.meta.heightPx, gen.look.width);
}
