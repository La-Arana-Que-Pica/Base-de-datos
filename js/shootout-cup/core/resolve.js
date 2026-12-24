/**
 * Resolución de un remate: integra el movimiento del arquero con paso fijo y decide
 * gol / atajada / error. Lo usan el bucle del juego (en vivo) y las pruebas/simulaciones.
 */
import { KEEPER } from './config.js';
import { ballAt, timeAtZ } from './shot.js';
import { keeperBody, resolveSave } from './keeper.js';

export const STEP = 1 / 120;

export function contactTime(shot) {
  return timeAtZ(shot, KEEPER.lineZ);
}

/** Evalúa el contacto con el cuerpo del arquero en la posición actual de los guantes. */
export function evaluateContact(shot, gloves, keeper) {
  const tc = contactTime(shot);
  const ball = ballAt(shot, tc);
  const body = keeperBody(gloves);
  const save = shot.crossing === 'over' || shot.crossing === 'wide' ? null : resolveSave(body, ball, shot.speed, keeper);
  return { tc, ball, body, save };
}

/** Resultado final del remate a partir del contacto. */
export function outcome(shot, contact) {
  if (contact.save) return { result: 'saved', detail: contact.save.kind };
  if (shot.goalBound) return { result: 'goal', detail: shot.crossing };
  return { result: 'missed', detail: shot.crossing };
}

/**
 * Simula el arquero de principio a fin con un objetivo dependiente del tiempo.
 * Devuelve la trayectoria (para dibujar) y el contacto.
 */
export function simulateKeeper(shot, gloves, targetAt, keeper, dt = STEP) {
  gloves.reset();
  const tc = contactTime(shot);
  let t = -KEEPER.anticipation;
  const frames = [{ t, x: gloves.pos.x, y: gloves.pos.y }];
  while (t + dt <= tc) {
    gloves.step(dt, targetAt(t));
    t += dt;
    frames.push({ t, x: gloves.pos.x, y: gloves.pos.y });
  }
  const rest = tc - t;
  if (rest > 1e-6) { gloves.step(rest, targetAt(t)); frames.push({ t: tc, x: gloves.pos.x, y: gloves.pos.y }); }
  const contact = evaluateContact(shot, gloves.pos, keeper);
  return { frames, contact, result: outcome(shot, contact) };
}

/** Interpola la trayectoria pre-calculada del arquero CPU. */
export function framesAt(frames, t) {
  if (!frames.length) return { ...KEEPER.readyGloves };
  if (t <= frames[0].t) return { x: frames[0].x, y: frames[0].y };
  const last = frames[frames.length - 1];
  if (t >= last.t) return { x: last.x, y: last.y };
  let lo = 0, hi = frames.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid; }
  const a = frames[lo], b = frames[hi];
  const k = (t - a.t) / (b.t - a.t || 1);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}
