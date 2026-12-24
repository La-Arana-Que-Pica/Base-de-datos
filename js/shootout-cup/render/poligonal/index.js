/**
 * Personajes poligonales 2D: mismo contrato que characters.js (drawKicker / drawKeeper), mismas articulaciones y misma proyección.
 * Sólo cambia el dibujo: ninguna posición, tiempo ni zona de atajada.
 */
import { KEEPER } from '../../core/config.js';
import { POSES } from '../animations.js';
import { keeperSkeleton } from '../characters.js';
import { drawPolyHead, HEAD_UNIT } from './cabeza.js';
import { drawBody, groundShadow } from './cuerpo.js';
import { headOf, preloadTeams } from './datos.js';

const clampHeight = p => Math.max(0.9, Math.min(1.1, (p?.height || 180) / 180));
const tilt = J => Math.atan2(J.head.x - (J.shL.x + J.shR.x) / 2, (J.shL.y + J.shR.y) / 2 - J.head.y);
const isLong = (player, kit) => !!(player?.ap?.ls || kit?.ls);

export function drawPolyKicker(ctx, cam, { frame, player, kit, number }) {
  const hs = clampHeight(player), J = {};
  for (const [k, [x, y]] of Object.entries(frame.pose)) J[k] = cam.project(frame.x + x * hs, (y + frame.lift) * hs, frame.z);
  const s = cam.scaleAt(frame.z) * hs, angle = tilt(J) * 0.6;
  groundShadow(ctx, cam.project(frame.x + 0.05, 0, frame.z), 0.4 * hs, 0.3);
  drawBody(ctx, J, s, {
    player, kit, view: 'back', headAngle: angle, number, name: player?.shirt || '', skin: headOf(player).skin, long: isLong(player, kit), openHands: frame.mood === 'lament' || frame.phase === 'plant' || frame.phase === 'kick',
    head: c => drawPolyHead(c, J.head.x, J.head.y - 0.012 * s, HEAD_UNIT * s, player, 'back', { angle }),
  });
  return J;
}

export function drawPolyKeeper(ctx, cam, { gloves, joints = null, z = KEEPER.lineZ, scale = 1, player, kit, fall = 0, gloveColor = '#f4f7f2', expr = 'focus', number = 1, long = true, alpha = 0.26 }) {
  const sk = joints || keeperSkeleton(gloves, fall), J = {}, s = cam.scaleAt(z) * scale;
  for (const [k, v] of Object.entries(sk)) if (v && typeof v === 'object') J[k] = cam.project(v.x, v.y, z);
  groundShadow(ctx, cam.project(sk.hip.x, 0, z), 0.45 * scale + (sk.stretch || 0) * 0.5, alpha);
  drawBody(ctx, J, s, {
    player, kit, view: 'front', number, gloveColor, long: long || isLong(player, kit), openHands: expr === 'sad', skin: headOf(player).skin,
    head: c => drawPolyHead(c, J.head.x, J.head.y - 0.012 * s, HEAD_UNIT * s, player, 'front', { mood: !joints && sk.stretch > 0.35 ? 'effort' : expr, angle: tilt(J) }),
  });
  return J;
}

/** Retrato de busto para las tarjetas de la interfaz. */
export function drawPolyPortrait(ctx, w, h, player, kit) {
  ctx.clearRect(0, 0, w, h);
  const s = w * 2.35, x = w / 2, y = h * 0.47, at = (dx, dy) => ({ x: x + dx * s, y: y + dy * s });
  const J = { head: at(0, 0), neck: at(0, 0.17), shL: at(-0.2, 0.215), shR: at(0.2, 0.215), hip: at(0, 0.72), hiL: at(-0.1, 0.72), hiR: at(0.1, 0.72), knL: at(-0.12, 1.2), knR: at(0.12, 1.2), ftL: at(-0.13, 1.6), ftR: at(0.13, 1.6), elL: at(-0.27, 0.48), elR: at(0.27, 0.48), haL: at(-0.27, 0.75), haR: at(0.27, 0.75) };
  drawBody(ctx, J, s, { player, kit, view: 'front', skin: headOf(player).skin, long: isLong(player, kit), head: c => drawPolyHead(c, J.head.x, J.head.y, HEAD_UNIT * s, player, 'front', { mood: 'portrait' }) });
}

/** Jugador de espaldas y de cuerpo entero (elección de camiseta en la previa del partido). */
export function drawPolyPreview(ctx, w, h, player, kit, number) {
  ctx.clearRect(0, 0, w, h);
  const s = h * 0.92 / (1.86 * clampHeight(player));
  drawPolyKicker(ctx, { scaleAt: () => s, project: (x, y) => ({ x: w / 2 + x * s, y: h * 0.955 - y * s, s }) }, { frame: { pose: POSES.stand, x: 0, z: 0, lift: 0 }, player, kit, number });
}

export { preloadTeams };
export const polyCharacters = Object.freeze({ drawKicker: drawPolyKicker, drawKeeper: drawPolyKeeper, portrait: drawPolyPortrait, preview: drawPolyPreview, preload: preloadTeams, style: 'poligonal' });
