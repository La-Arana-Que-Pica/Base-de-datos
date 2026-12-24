/**
 * Arquero: cuerpo, movimiento de los guantes y resolución de atajadas.
 *
 * El mismo modelo sirve para el arquero del usuario (los guantes persiguen al puntero)
 * y para el arquero de la CPU (persiguen el objetivo que decide la IA). El dibujo usa
 * exactamente la geometría de `keeperBody`, así que lo que se ve es lo que ataja.
 */
import { BALL, GOAL, KEEPER } from './config.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function keeperSkill(keeper) {
  const st = keeper?.st || {};
  return clamp((0.4 * (st.ref ?? 70) + 0.3 * (st.cov ?? 70) + 0.3 * (st.gk ?? 70) - 50) / 45, 0, 1);
}

export function keeperLimits(keeper) {
  const jmp = clamp(((keeper?.st?.jmp ?? 70) - 50) / 45, 0, 1);
  return { maxX: 3.4, minY: 0.18, maxY: 2.32 + 0.25 * jmp };
}

/** Geometría del cuerpo para una posición de guantes. Coordenadas del plano del arco. */
export function keeperBody(gloves) {
  const gx = gloves.x, gy = gloves.y;
  const f = clamp(Math.abs(gx) / 3.0, 0, 1);              // 0 parado … 1 estirado
  const hip = {
    x: gx * 0.5,
    y: KEEPER.hipHeight + (Math.max(0.35, gy * 0.5) - KEEPER.hipHeight) * f,
  };
  let dx = gx - hip.x, dy = gy - hip.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const feetCenter = f < 0.18
    ? { x: hip.x * 0.6, y: 0.05 }
    : { x: hip.x - dx * 0.95, y: Math.max(0.08, hip.y - dy * 0.95 - 0.25 * (1 - f)) };
  const shoulder = { x: hip.x + (gx - hip.x) * 0.55, y: hip.y + (gy - hip.y) * 0.55 };
  return { gloves: { x: gx, y: gy }, hip, shoulder, feetCenter, stretch: f, axis: { x: dx, y: dy } };
}

/** Distancia de un punto a un segmento y en qué parte del segmento cae (0 = a … 1 = b). */
function nearSegment(p, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y;
  const L = vx * vx + vy * vy || 1e-9;
  const t = clamp(((p.x - a.x) * vx + (p.y - a.y) * vy) / L, 0, 1);
  return { d: Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy)), t };
}

/**
 * Cuánto perdona el remate según su velocidad: es lo que hace que la potencia pese en la atajada.
 * Suave (≈15 m/s) ×1,45: alcanza con adivinar el lado y acercarse · media (≈21) ×1,15 · fuerte (≈26) ×0,9: hay que llegar
 * cerca · excesiva (≈32) ×0,6: casi al punto exacto. Es continuo y nunca llega a cero: no hay remates inatajables.
 */
export function saveMargin(speed) {
  return clamp(1.45 - (speed - 15) * KEEPER.marginPerSpeed, KEEPER.marginMin, KEEPER.marginMax);
}

/** Alcance efectivo de las manos (m): mejor con Catching alto, menor cuanto más fuerte viene la pelota. */
export function handReach(keeper, speed) {
  const cat = clamp(((keeper?.st?.cat ?? 70) - 50) / 45, 0, 1);
  return KEEPER.handRadius * (0.9 + 0.22 * cat) * saveMargin(speed);
}

/**
 * ¿El arquero intercepta la pelota en (x, y)?
 * Devuelve null o { kind: 'catch' | 'parry' | 'block', part }.
 */
export function resolveSave(body, ball, speed, keeper) {
  const r = BALL.radius;
  const reach = handReach(keeper, speed);
  const dHands = Math.hypot(ball.x - body.gloves.x, ball.y - body.gloves.y);
  if (dHands < reach + r) {
    const clean = dHands < reach * 0.55 && speed < 21;
    return { kind: clean ? 'catch' : 'parry', part: 'hands', margin: reach + r - dHands };
  }
  if (nearSegment(ball, body.hip, body.shoulder).d < KEEPER.bodyRadius + r) return { kind: 'block', part: 'body' };
  // Los brazos: del ancho del torso en el hombro al alcance de las manos en la punta.
  const arm = nearSegment(ball, body.shoulder, body.gloves);
  if (arm.d < KEEPER.bodyRadius + (Math.min(reach, KEEPER.bodyRadius) - KEEPER.bodyRadius) * arm.t + r) return { kind: 'block', part: 'arms' };
  if (nearSegment(ball, body.hip, body.feetCenter).d < KEEPER.legRadius + r) return { kind: 'block', part: 'legs' };
  return null;
}

/**
 * Controlador de los guantes: persigue un objetivo con velocidad y aceleración limitadas.
 * `locked` = el arquero todavía no puede moverse (antes del remate).
 */
export function createGloves(keeper, { speedMul = 1 } = {}) {
  const skill = keeperSkill(keeper);
  const vmax = (KEEPER.baseSpeed + KEEPER.speedPerSkill * skill) * speedMul;
  const limits = keeperLimits(keeper);
  const state = {
    pos: { ...KEEPER.readyGloves },
    vel: { x: 0, y: 0 },
    vmax,
    limits,
    reset() {
      state.pos = { ...KEEPER.readyGloves };
      state.vel = { x: 0, y: 0 };
    },
    clampTarget(t) {
      return { x: clamp(t.x, -limits.maxX, limits.maxX), y: clamp(t.y, limits.minY, limits.maxY) };
    },
    step(dt, target) {
      const tg = state.clampTarget(target);
      let dvx = (tg.x - state.pos.x) * 14, dvy = (tg.y - state.pos.y) * 14;
      const sp = Math.hypot(dvx, dvy);
      const cap = dvy < 0 ? vmax * KEEPER.downFactor : vmax;
      if (sp > cap) { dvx *= cap / sp; dvy *= cap / sp; }
      let ax = dvx - state.vel.x, ay = dvy - state.vel.y;
      const amax = KEEPER.accel * dt;
      const am = Math.hypot(ax, ay);
      if (am > amax) { ax *= amax / am; ay *= amax / am; }
      state.vel.x += ax; state.vel.y += ay;
      state.pos.x = clamp(state.pos.x + state.vel.x * dt, -limits.maxX, limits.maxX);
      state.pos.y = clamp(state.pos.y + state.vel.y * dt, limits.minY, limits.maxY);
      return state.pos;
    },
  };
  return state;
}

export { GOAL };
