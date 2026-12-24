/**
 * Cuerpos cartoon 2D con contorno, sobre el MISMO esqueleto del juego:
 *   pateador → poses de render/animations.js (kickerFrame) proyectadas igual que antes
 *   arquero  → keeperSkeleton (render/characters.js), que también usa la lógica para la
 *              pelota atrapada: las manos quedan exactamente donde el juego las espera.
 * Sólo cambia el dibujo; ninguna posición, tiempo ni zona de atajada.
 *
 * Proporciones: altura real (ya escalaba el esqueleto) y contextura moderada (look.body).
 */
import { KEEPER } from '../../core/config.js';
import { keeperSkeleton } from '../characters.js';
import { contrastInk, paintShirt } from '../kit.js';
import { lookOf, shade } from './look.js';
import { INK, drawCartoonHead } from './head.js';

const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/**
 * Proporciones de historieta: cabeza grande (≈ 1/5 de la altura) y cuerpo atlético fino.
 * Sólo cambian anchos y el tamaño de la cabeza; las articulaciones son las del juego.
 */
const HEAD_R = 0.175;     // radio de la cabeza en metros (antes 0.118, realista)
const LIMB = { thigh: 0.115, shin: 0.095, arm: 0.074, forearm: 0.064, sleeve: 0.1, shorts: 0.17 };

/** Centro de la cabeza: sobre el cuello, en la dirección cuello→cabeza (nunca despegada). */
function headCenter(J, s, r) {
  const dx = J.head.x - J.neck.x, dy = J.head.y - J.neck.y;
  const len = Math.hypot(dx, dy) || 1;
  const d = r * 0.82 + 0.012 * s;
  return { x: J.neck.x + (dx / len) * d, y: J.neck.y + (dy / len) * d };
}

/** Segmentos con contorno: primero todos los contornos del grupo, después los rellenos. */
function limbs(ctx, segs, s) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const o = Math.max(1, 0.022 * s);
  for (const [a, b, w] of segs) { ctx.lineWidth = w * s + 2 * o; ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  for (const [a, b, w, c] of segs) { ctx.lineWidth = w * s; ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
}

function shadow(ctx, cam, x, z, width, alpha = 0.3) {
  const p = cam.project(x, 0, z);
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, width * p.s, width * 0.26 * p.s, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Botín: capellada con puntera redondeada, suela con tapones, cordones (de frente) o talón con
 * contrafuerte (de espaldas). Se orienta según la pierna (rodilla → pie).
 */
function boot(ctx, foot, knee, s, color, front) {
  const dx = foot.x - knee.x;
  const o = Math.max(1, 0.02 * s);
  const u = s;                       // px por metro
  ctx.save();
  ctx.translate(foot.x, foot.y + 0.01 * u);
  ctx.rotate(Math.max(-0.5, Math.min(0.5, dx / (0.4 * u))) * 0.6);
  ctx.lineJoin = 'round';
  const W = front ? 0.062 : 0.056, T = front ? 0.06 : 0.05;   // medio ancho, alto de la capellada
  // Capellada.
  ctx.beginPath();
  ctx.moveTo(-W * u, 0.02 * u);
  ctx.lineTo(-W * u, -T * 0.35 * u);
  ctx.bezierCurveTo(-W * u, -T * u, W * u, -T * u, W * u, -T * 0.35 * u);
  ctx.lineTo(W * u, 0.02 * u);
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = o; ctx.strokeStyle = INK; ctx.stroke();
  if (u > 30) {
    ctx.save(); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';            // brillo
    ctx.beginPath(); ctx.ellipse(-W * 0.35 * u, -T * 0.6 * u, W * 0.4 * u, T * 0.2 * u, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (front) {                                          // cordones
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1, 0.008 * u);
      for (let i = 0; i < 3; i += 1) { const y = (-T * 0.75 + i * 0.016) * u; ctx.beginPath(); ctx.moveTo(-0.018 * u, y); ctx.lineTo(0.018 * u, y); ctx.stroke(); }
    } else {                                              // contrafuerte del talón
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.ellipse(0, -T * 0.25 * u, W * 0.55 * u, T * 0.45 * u, 0, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = Math.max(1, 0.008 * u);
      ctx.beginPath(); ctx.moveTo(0, -T * 0.85 * u); ctx.lineTo(0, -T * 0.35 * u); ctx.stroke();
    }
  }
  // Suela y tapones.
  const sh = 0.016 * u;
  ctx.fillStyle = '#f1f3f5';
  ctx.beginPath(); ctx.rect(-W * 1.04 * u, 0.012 * u, W * 2.08 * u, sh); ctx.fill();
  ctx.lineWidth = Math.max(1, 0.012 * u); ctx.strokeStyle = INK; ctx.stroke();
  if (u > 40) {
    ctx.fillStyle = INK;
    for (const k of [-0.7, -0.2, 0.3, 0.75]) ctx.fillRect((k * W - 0.006) * u, 0.012 * u + sh, 0.012 * u, 0.008 * u);
  }
  ctx.restore();
}

/**
 * Mano (o guante de arquero) orientada según el antebrazo: palma, cuatro dedos y pulgar.
 * open = dedos separados (arquero / festejo); el pulgar va del lado del cuerpo.
 */
function hand(ctx, p, el, s, color, glove, thumbSide = 1) {
  const ang = Math.atan2(p.y - el.y, p.x - el.x) - Math.PI / 2;   // eje local +y = hacia los dedos
  const k = glove ? 1.45 : 1;
  const o = Math.max(1, 0.016 * s);
  if (s < 26) {                                     // muy lejos: forma simple
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.04 * k * s, 0.05 * k * s, ang, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = o; ctx.strokeStyle = INK; ctx.stroke();
    return;
  }
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(ang);
  ctx.scale(k * s, k * s);                          // de acá en adelante, metros
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const fingers = [[-0.021, 0.05], [-0.007, 0.056], [0.007, 0.054], [0.02, 0.046]];
  const trace = () => {
    ctx.beginPath();
    // Palma.
    ctx.moveTo(-0.028, -0.012);
    ctx.quadraticCurveTo(-0.03, 0.03, -0.026, 0.035);
    ctx.lineTo(0.026, 0.035);
    ctx.quadraticCurveTo(0.03, 0.03, 0.028, -0.012);
    ctx.quadraticCurveTo(0, -0.022, -0.028, -0.012);
  };
  const lw = o / (k * s);
  // Contorno de dedos y pulgar (trazos gruesos en tinta, luego relleno).
  const strokes = (w, c) => {
    ctx.strokeStyle = c; ctx.lineWidth = w;
    for (const [fx, len] of fingers) { ctx.beginPath(); ctx.moveTo(fx * (glove ? 1.15 : 1), 0.028); ctx.lineTo(fx * (glove ? 1.3 : 1.1), len + 0.02); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(thumbSide * 0.022, 0.0); ctx.lineTo(thumbSide * 0.045, 0.03); ctx.stroke();
  };
  const fw = glove ? 0.017 : 0.0125;
  strokes(fw + lw * 2, INK);
  trace(); ctx.fillStyle = INK; ctx.lineWidth = lw * 2; ctx.strokeStyle = INK; ctx.stroke(); ctx.fill();
  strokes(fw, color);
  trace(); ctx.fillStyle = color; ctx.fill();
  if (glove) {
    // Muñequera y palma de látex.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-0.03, -0.022, 0.06, 0.016);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-0.03, -0.006, 0.06, 0.005);
  } else {
    ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = lw;      // nudillos
    ctx.beginPath(); ctx.moveTo(-0.02, 0.03); ctx.lineTo(0.02, 0.03); ctx.stroke();
  }
  ctx.restore();
}

function torso(ctx, J, s, kit, look, mirror) {
  const w = 1 + 0.1 * look.body.build;
  const sh = 1 + 0.07 * look.body.shoulders;
  const shL = { x: J.shL.x - 0.012 * s * sh, y: J.shL.y - 0.01 * s }, shR = { x: J.shR.x + 0.012 * s * sh, y: J.shR.y - 0.01 * s };
  // La camiseta baja un poco sobre la cadera (cubre el comienzo del pantalón).
  const hiL = { x: J.hiL.x - 0.03 * s * w, y: J.hiL.y + 0.07 * s }, hiR = { x: J.hiR.x + 0.03 * s * w, y: J.hiR.y + 0.07 * s };
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(shL.x, shL.y + 0.03 * s);
    ctx.quadraticCurveTo(shL.x, shL.y - 0.04 * s, (shL.x + shR.x) / 2, Math.min(shL.y, shR.y) - 0.045 * s);
    ctx.quadraticCurveTo(shR.x, shR.y - 0.04 * s, shR.x, shR.y + 0.03 * s);
    ctx.quadraticCurveTo(shR.x - 0.05 * s, (shR.y + hiR.y) / 2, hiR.x, hiR.y);
    ctx.lineTo(hiL.x, hiL.y);
    ctx.quadraticCurveTo(shL.x + 0.05 * s, (shL.y + hiL.y) / 2, shL.x, shL.y + 0.03 * s);
    ctx.closePath();
  };
  const xs = [shL.x, shR.x, hiL.x, hiR.x], ys = [shL.y, shR.y, hiL.y, hiR.y];
  const box = { x: Math.min(...xs) - 4, y: Math.min(...ys) - 0.06 * s, w: Math.max(...xs) - Math.min(...xs) + 8, h: Math.max(...ys) - Math.min(...ys) + 0.1 * s };
  paintShirt(ctx, trace, kit, box, { mirror });
  ctx.save(); trace(); ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,0.13)';
  ctx.fillRect((shL.x + shR.x) / 2 + 0.08 * s, box.y, box.w, box.h);   // sombra de un tono
  ctx.restore();
  trace(); ctx.lineWidth = Math.max(1, 0.022 * s); ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke();
  return { shL, shR, box };
}

function shorts(ctx, J, s, kit, look) {
  const w = 1 + 0.1 * look.body.build;
  const a = mix(J.hiL, J.knL, 0.4), b = mix(J.hiR, J.knR, 0.4);
  limbs(ctx, [[J.hiL, a, LIMB.shorts * w, kit.shorts], [J.hiR, b, LIMB.shorts * w, kit.shorts]], s);
  ctx.beginPath();
  ctx.moveTo(J.hiL.x - 0.075 * s * w, J.hiL.y - 0.05 * s);
  ctx.lineTo(J.hiR.x + 0.075 * s * w, J.hiR.y - 0.05 * s);
  ctx.lineTo(J.hiR.x + 0.04 * s, J.hiR.y + 0.1 * s);
  ctx.lineTo(J.hiL.x - 0.04 * s, J.hiL.y + 0.1 * s);
  ctx.closePath();
  ctx.fillStyle = kit.shorts; ctx.fill();
}

function legs(ctx, J, s, kit, look, front, bootColor) {
  const k = 1 + 0.08 * look.body.build;
  const segs = [];
  for (const side of ['L', 'R']) {
    const hip = J[`hi${side}`], knee = J[`kn${side}`], foot = J[`ft${side}`];
    segs.push([hip, knee, LIMB.thigh * k, look.skin], [mix(knee, hip, 0.1), foot, LIMB.shin * k, kit.socks]);
  }
  limbs(ctx, segs, s);
  for (const side of ['L', 'R']) boot(ctx, J[`ft${side}`], J[`kn${side}`], s, bootColor, front);
}

function arms(ctx, J, s, kit, look, longSleeves, glove) {
  const k = 1 + 0.08 * look.body.build;
  const segs = [];
  for (const side of ['L', 'R']) {
    const sh = J[`sh${side}`], el = J[`el${side}`], ha = J[`ha${side}`];
    segs.push([sh, el, LIMB.arm * k, longSleeves ? kit.sleeves : look.skin], [el, ha, LIMB.forearm * k, longSleeves ? kit.sleeves : look.skin]);
    if (!longSleeves) segs.push([sh, mix(sh, el, 0.6), LIMB.sleeve * k, kit.sleeves]);
  }
  limbs(ctx, segs, s);
  for (const side of ['L', 'R']) hand(ctx, J[`ha${side}`], J[`el${side}`], s, glove || look.skin, !!glove, side === 'L' ? 1 : -1);
}

function neck(ctx, J, s, look) {
  limbs(ctx, [[mix(J.neck, J.head, -0.15), mix(J.neck, J.head, 0.5), 0.085, shade(look.skin, -0.1)]], s);
}

/** Inclinación del torso (rad): de la mitad de los hombros a la cabeza, respecto de la vertical. */
function tilt(J) {
  const mx = (J.shL.x + J.shR.x) / 2, my = (J.shL.y + J.shR.y) / 2;
  return Math.atan2(J.head.x - mx, my - J.head.y);
}

/** Pateador de espaldas (mismo frame que characters.js → drawKicker). */
export function drawCartoonKicker(ctx, cam, { frame, player, kit, number }) {
  const look = lookOf(player);
  const hs = Math.max(0.9, Math.min(1.1, (player?.height || 180) / 180));
  const J = {};
  for (const [k, [x, y]] of Object.entries(frame.pose)) J[k] = cam.project(frame.x + x * hs, (y + frame.lift) * hs, frame.z);
  const s = cam.scaleAt(frame.z) * hs;
  shadow(ctx, cam, frame.x, frame.z, 0.42 * hs);
  legs(ctx, J, s, kit, look, false, player.bootColor || '#1b1d24');
  shorts(ctx, J, s, kit, look);
  const { box } = torso(ctx, J, s, kit, look, true);
  const ink = contrastInk(kit.base);
  const cx = (J.shL.x + J.shR.x + J.hiL.x + J.hiR.x) / 4;
  const top = (J.shL.y + J.shR.y) / 2;
  ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  if (player.shirt && s > 40) {
    ctx.font = `800 ${Math.max(6, 0.05 * s)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(player.shirt.slice(0, 14), cx, top + 0.07 * s, box.w * 0.85);
  }
  if (number) {
    ctx.font = `900 ${Math.max(8, 0.17 * s)}px "Segoe UI", system-ui, sans-serif`;
    ctx.lineWidth = Math.max(1, 0.014 * s);
    ctx.strokeStyle = ink === '#ffffff' ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.45)';
    ctx.strokeText(String(number), cx, top + 0.15 * s);
    ctx.fillText(String(number), cx, top + 0.15 * s);
  }
  arms(ctx, J, s, kit, look, !!player.ap?.ls, null);
  neck(ctx, J, s, look);
  const hc = headCenter(J, s, HEAD_R * s);
  drawCartoonHead(ctx, hc.x, hc.y, HEAD_R * s, player, 'back', 'neutral', { angle: tilt(J) * 0.6 });
}

/** Arquero de frente (mismo esqueleto que characters.js → drawKeeper). Devuelve las articulaciones. */
export function drawCartoonKeeper(ctx, cam, { gloves, joints = null, z = KEEPER.lineZ, scale = 1, player, kit, fall = 0, gloveColor = '#f4f7f2', expr = 'focus' }) {
  const look = lookOf(player);
  const sk = joints || keeperSkeleton(gloves, fall);
  const J = {};
  for (const [k, v] of Object.entries(sk)) if (v && typeof v === 'object') J[k] = cam.project(v.x, v.y, z);
  const s = cam.scaleAt(z) * scale;
  // Espera: rebote leve sobre las piernas (sólo visual). Pies y manos quedan fijos: las manos
  // siguen donde las pone la física (la pelota atrapada usa esas mismas posiciones).
  if (!joints && sk.stretch < 0.05 && !fall) {
    const b = Math.sin(((globalThis.performance?.now?.() ?? 0) / 1000) * 5.2) * 0.012 * s;
    for (const k of ['hip', 'hiL', 'hiR', 'shL', 'shR', 'neck', 'head', 'elL', 'elR']) if (J[k]) J[k] = { ...J[k], y: J[k].y + b };
    for (const k of ['knL', 'knR']) J[k] = { ...J[k], y: J[k].y + b * 0.5 };
  }
  shadow(ctx, cam, sk.hip.x, z, 0.45 + (sk.stretch || 0) * 0.5, 0.26);
  legs(ctx, J, s, kit, look, true, player.bootColor || '#1b1d24');
  shorts(ctx, J, s, kit, look);
  torso(ctx, J, s, kit, look, false);
  neck(ctx, J, s, look);
  const hc = headCenter(J, s, HEAD_R * s);
  drawCartoonHead(ctx, hc.x, hc.y, HEAD_R * s, player, 'front', sk.stretch > 0.35 ? 'effort' : expr, { angle: tilt(J) });
  arms(ctx, J, s, kit, look, true, gloveColor);
  return J;
}

/** Juego de funciones para el renderer (`createRenderer(canvas, { characters })`). */
export const cartoonCharacters = Object.freeze({ drawKicker: drawCartoonKicker, drawKeeper: drawCartoonKeeper, scene: 'cartoon' });
