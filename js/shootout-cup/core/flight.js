/**
 * La pelota después de llegar al arquero: red, rebotes en guantes, cuerpo, postes y travesaño, carteles y césped.
 *
 * Es sólo la continuación visible de un resultado ya decidido por la física (resolve.js) y nunca lo contradice: un
 * rebote del arquero sale hacia la cancha, por arriba o por afuera del palo, jamás adentro. `resolved` marca el momento
 * en que cualquiera que mira ya sabe cómo terminó: recién ahí el juego lo anuncia.
 */
import { BALL, GOAL, KEEPER, PHYSICS } from './config.js';
import { ballAt, ballVelocityAt } from './shot.js';
import { contactTime } from './resolve.js';

const BOARD_Z = -8.35;                        // carteles detrás del arco
const FRICTION = 2.6;                         // m/s² rodando sobre el césped
const MAX_SPIN = 17;                          // rad/s: más rápido no se lee
const R = BALL.radius;
export const netBackZ = (y) => -GOAL.depth + (GOAL.depth - 1) * Math.min(1, Math.max(0, y) / GOAL.height);

export function createFlight(shot, contact, result, rng) {
  const tc = contactTime(shot), v = ballVelocityAt(shot, tc), saved = result.result === 'saved', goal = result.result === 'goal';
  const hitsFrame = !saved && ['post', 'bar', 'post-in', 'bar-in'].includes(shot.crossing);
  const f = {
    pos: { ...ballAt(shot, tc) }, vel: { ...v }, caught: saved && contact.save.kind === 'catch', inNet: false, stopped: false,
    resolved: false, t: 0, events: [], spin: [0, 0, 0],
    side: saved ? 'field' : null,
  };
  const emit = (type, extra = {}) => f.events.push({ type, t: f.t, ...extra });

  if (saved && !f.caught) {
    // Manotazo o rebote en el cuerpo: según dónde la tocó, al costado, por arriba o hacia la cancha.
    const p = f.pos, soft = contact.save.kind === 'block' ? 0.7 : 1, dx = p.x - contact.body.gloves.x, out = Math.sign(Math.abs(p.x) > 0.8 ? p.x : dx) || (rng.chance(0.5) ? 1 : -1);
    if (Math.abs(p.x) > 2.75 && contact.save.kind === 'parry') { f.vel = { x: out * rng.range(6.6, 8.2), y: rng.range(1.2, 3), z: -rng.range(0.5, 0.9) }; f.side = 'wide'; }
    else if (p.y > 1.95 && contact.save.kind === 'parry') { f.vel = { x: out * rng.range(0.5, 2), y: rng.range(5.6, 6.8), z: -rng.range(0.55, 0.85) }; f.side = 'over'; }
    else f.vel = { x: out * rng.range(1.8, 4.6), y: rng.range(1.2, 3.6), z: rng.range(3.2, 6.6) * soft };
  }

  /** La pelota llega al plano de los postes: pega y sale desde ese punto. */
  function meetFrame() {
    const c = shot.crossing, p = f.pos, s = Math.sign(p.x) || 1;
    emit(c.startsWith('post') ? 'post' : 'bar');
    if (c === 'post') f.vel = rng.chance(0.4) ? { x: s * rng.range(3, 5), y: v.y * 0.4, z: v.z * 0.35 } : { x: s * rng.range(-3.4, 2), y: v.y * 0.5 + 0.6, z: -v.z * rng.range(0.28, 0.42) };
    else if (c === 'bar') f.vel = p.y > GOAL.height + 0.05 ? { x: v.x * 0.5, y: rng.range(3.4, 5.4), z: v.z * 0.4 } : { x: v.x * 0.4, y: -rng.range(1.5, 4), z: -v.z * rng.range(0.24, 0.36) };
    else if (c === 'post-in') f.vel = { x: -s * rng.range(3, 5), y: v.y * 0.5, z: v.z * 0.6 };
    else f.vel = { x: v.x * 0.5, y: -rng.range(3, 6), z: v.z * 0.6 };
    if (f.vel.z < 0 && !goal && p.x * f.vel.x < 0) f.vel.x *= -1;      // errado: por afuera
  }

  let met = false;
  f.step = (dt) => {
    f.t += dt;
    if (f.stopped || f.caught) { if (f.caught && f.t > 0.22) f.resolved = true; return f; }
    const p = f.pos, w = f.vel, before = p.z;
    w.y -= PHYSICS.gravity * dt;
    p.x += w.x * dt; p.y += w.y * dt; p.z += w.z * dt;
    if (!met && !saved && before > 0 && p.z <= 0) {
      met = true;
      const k = before / (before - p.z);                                // vuelve al punto exacto del plano de gol
      p.x -= w.x * dt * (1 - k); p.y = shot.target.y; p.z = 0; p.x = shot.target.x;
      if (hitsFrame) meetFrame();
      if (goal) f.inNet = true;
    }
    if (p.y < R) {
      if (w.y < -1.2) emit('ground', { speed: -w.y });
      p.y = R;
      w.y = Math.abs(w.y) > 0.9 ? -w.y * 0.46 : 0;
      if (w.y) { w.x *= 0.82; w.z *= 0.82; }
    }
    const ground = p.y <= R + 1e-3 && w.y === 0, h = Math.hypot(w.x, w.z);
    if (ground && h) { const k = Math.max(0, h - FRICTION * dt) / h; w.x *= k; w.z *= k; }
    if (f.inNet) {
      const back = netBackZ(p.y) + R;
      if (p.z < back) {
        if (!f.net) { f.net = { x: p.x, y: p.y, speed: Math.hypot(w.x, w.y, w.z) }; emit('net', f.net); }
        p.z = back; w.z = Math.abs(w.z) * 0.1; w.x *= 0.3; w.y *= 0.4;
      }
      const lim = GOAL.halfWidth - R;
      if (Math.abs(p.x) > lim) { if (!f.net) { f.net = { x: p.x, y: p.y, speed: Math.abs(w.x) }; emit('net', f.net); } p.x = Math.sign(p.x) * lim; w.x *= -0.2; }
      if (p.y > GOAL.height - R && p.z < -0.05) { p.y = GOAL.height - R; w.y = -Math.abs(w.y) * 0.3; }
      if (p.z > -0.15 && w.z > 0) w.z = 0;                              // no vuelve a salir del arco
    } else {
      if (p.z < BOARD_Z && p.y < 1) { p.z = BOARD_Z; w.z = Math.abs(w.z) * 0.25; w.x *= 0.6; emit('board'); }
      else if (p.z < -13 && w.z < 0) { p.z = -13; w.z = 0; w.x *= 0.3; w.y = Math.min(0, w.y); f.lost = true; }
      // Red por afuera: la pelota errada no puede meterse por detrás ni por el costado.
      const W = GOAL.halfWidth + R;
      if (p.z < 0 && p.z > netBackZ(p.y) && Math.abs(p.x) < W && p.y < GOAL.height + R) {
        if (Math.abs(p.x) > W - 0.5) { p.x = Math.sign(p.x) * W; w.x = Math.sign(p.x) * Math.max(0.6, Math.abs(w.x) * 0.3); } else { p.y = GOAL.height + R; w.y = Math.max(0.6, Math.abs(w.y) * 0.25); }
      }
    }
    // Rodando gira según su avance; en el aire conserva un giro más suave.
    const spin = (vx, vz, k) => { const s = Math.hypot(vx, vz) / R * k, c = Math.min(1, MAX_SPIN / (s || 1)); return [vz / R * k * c, 0, -vx / R * k * c]; };
    f.spin = spin(w.x, w.z, ground ? 1 : 0.32);
    if (ground && Math.hypot(w.x, w.z) < 0.08) { f.stopped = true; f.spin = [0, 0, 0]; }
    if (!f.resolved) {
      if (goal) f.resolved = !!f.net || f.t > 0.7;
      else if (saved) f.resolved = f.t > 0.24;
      else f.resolved = hitsFrame ? met && f.t > 0.3 : p.z < -1.1 || f.t > 0.6;
    }
    return f;
  };
  return f;
}

/** Giro de la pelota en el aire antes de llegar (rad/s, limitado para que se lea). */
export function shotSpin(shot) {
  const k = Math.min(MAX_SPIN, 6 + shot.speed * 0.36);
  return [-k, shot.bend * 14, -(shot.target.x / 11) * k * 0.6];
}
export { KEEPER };
