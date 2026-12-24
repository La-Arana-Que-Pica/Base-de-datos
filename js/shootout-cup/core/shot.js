/**
 * Física del remate. Convierte flecha (u, v) + potencia (p) + pateador en una trayectoria.
 *
 * Compensación potencia ↔ precisión (todas las reglas son continuas):
 *  - Velocidad: lineal con la potencia (y Kicking Power). Suave = el arquero tiene tiempo.
 *  - Dispersión aleatoria: pequeña y proporcional a la potencia en TODO el recorrido;
 *    en la zona excesiva crece rápido, menos en quien tiene técnica y pegada.
 *  - Efectos determinísticos (aprendibles, no azar): la potencia levanta la pelota
 *    (más si se apunta alto) y, en la zona excesiva, la «abre» hacia el palo elegido.
 *    La excesiva nunca falla porque sí: puede ser un golazo inatajable o irse afuera.
 */
import { AIM, BALL, GOAL, PHYSICS, PRECISION } from './config.js';
import { aimFromBars } from './bars.js';
import { penaltyRating } from './penalty-rating.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Calidad del pateador (0 … 1): su estadística «Penales». Da algo más de precisión y control; no decide el remate. */
export function kickerSkill(kicker) {
  return clamp((penaltyRating(kicker) - 45) / 50, 0, 1);
}

/** Control de la potencia (0 … 1): técnica a balón parado y pegada. Decide cuánto se paga pasarse. */
export function powerControl(kicker) {
  const st = kicker?.st || {};
  return clamp((0.65 * penaltyRating(kicker) + 0.35 * (st.kp ?? 75) - 50) / 45, 0, 1);
}

export function maxShotSpeed(kicker) {
  return PHYSICS.baseMaxSpeed + (kicker?.st?.kp ?? 75) * PHYSICS.maxSpeedPerKp;
}

export function shotSpeed(p, kicker) {
  return PHYSICS.minSpeed + (maxShotSpeed(kicker) - PHYSICS.minSpeed) * clamp(p, 0, 1) + PHYSICS.excessSpeed * overPower(p);
}

/** Cuánto se excede la zona segura de potencia (0 … 1). */
export function overPower(p) {
  return Math.max(0, clamp(p, 0, 1) - PHYSICS.powerSafe) / (1 - PHYSICS.powerSafe);
}

/** Dispersión esperada (desvío estándar en metros) — también sirve para la interfaz. */
export function powerFactor(p, kicker) {
  const over = overPower(p);
  const excess = over > 0 ? (PRECISION.excessBase + PRECISION.excessGain * over) * (1.35 - PRECISION.excessControl * powerControl(kicker)) : 0;
  return 0.6 + PRECISION.powerGain * clamp(p, 0, 1) ** 2 + excess;
}

export function dispersion({ u, v, p }, kicker, pressure = 0) {
  const skill = kickerSkill(kicker);
  const k = powerFactor(p, kicker) * (1 + PRECISION.pressureGain * pressure);
  const sx = (PRECISION.baseX + PRECISION.skillX * (1 - skill)) * k * (1 + PRECISION.angleGain * u * u);
  const sy = (PRECISION.baseY + PRECISION.skillY * (1 - skill)) * k * (1 + PRECISION.heightGain * clamp(v, 0, 1));
  return { sx, sy };
}

/** Apertura determinística hacia el palo con potencia excesiva (menor en buenos pateadores). */
export function outwardDrift(u, p, kicker) {
  const over = overPower(p);
  return Math.sign(u) * PRECISION.outwardDrift * over * over * Math.abs(u) * (1.2 - 0.4 * kickerSkill(kicker));
}

/** Elevación determinística provocada por la potencia. */
export function powerRise(v, p, kicker) {
  const kpSkill = clamp(((kicker?.st?.kp ?? 75) - 55) / 40, 0, 1);
  return PHYSICS.riseAtMax * clamp(p, 0, 1) ** 3 * (0.35 + PHYSICS.riseHeightGain * clamp(v, 0, 1)) * (1.2 - 0.4 * kpSkill);
}

/** Clasifica el cruce por el plano del arco (sin arquero). */
export function classifyCrossing(x, y) {
  const r = BALL.radius, W = GOAL.halfWidth, H = GOAL.height, pr = GOAL.postRadius;
  const ax = Math.abs(x);
  if (y > H + r + pr) return 'over';
  if (ax > W + r + pr) return 'wide';
  if (ax >= W - r - pr && y <= H + pr) return ax < W ? 'post-in' : 'post';
  if (y >= H - r - pr) return y < H ? 'bar-in' : 'bar';
  return 'in';
}

export const GOAL_BOUND = new Set(['in', 'post-in', 'bar-in']);

/**
 * Crea el disparo. `rng` debe exponer gauss(). `noise` permite fijar la dispersión
 * (pruebas o repeticiones): { nx, ny } en desvíos estándar.
 */
export function computeShot({ u, v, p }, kicker, rng, { pressure = 0, noise = null, left = false } = {}) {
  u = clamp(u, -1, 1); v = clamp(v, 0, 1); p = clamp(p, 0, 1);
  const aim = aimFromBars(u, v);
  const { sx, sy } = dispersion({ u, v, p }, kicker, pressure);
  const nx = noise ? noise.nx : rng.gauss();
  const ny = noise ? noise.ny : rng.gauss();
  const rise = powerRise(v, p, kicker);
  const target = {
    x: aim.x + outwardDrift(u, p, kicker) + nx * sx,
    y: Math.max(BALL.radius, aim.y + rise + ny * sy * (ny > 0 && overPower(p) > 0 ? PRECISION.excessLift : 1)),
  };
  const speed = shotSpeed(p, kicker);
  const start = { x: 0, y: BALL.radius, z: BALL.spotZ };
  const horizontal = Math.hypot(target.x - start.x, BALL.spotZ);
  const T = horizontal / speed;
  const g = PHYSICS.gravity;
  const vy = (target.y - start.y + 0.5 * g * T * T) / T;
  // Comba leve: el pie hábil curva hacia afuera; nunca cambia el punto de cruce.
  const bend = (left ? 1 : -1) * 0.18 * Math.abs(u) * (1 - p * 0.6);
  const crossing = classifyCrossing(target.x, target.y);
  return {
    input: { u, v, p },
    aim, target, speed, T, start, vy, bend, rise, sx, sy,
    crossing,
    goalBound: GOAL_BOUND.has(crossing),
  };
}

/** Posición de la pelota en el tiempo t (0 = remate). Válida hasta el cruce (t ≤ T). */
export function ballAt(shot, t) {
  const s = t / shot.T;
  return {
    x: shot.start.x + (shot.target.x - shot.start.x) * s + shot.bend * Math.sin(Math.PI * Math.min(1, s)),
    y: Math.max(BALL.radius, shot.start.y + shot.vy * t - 0.5 * PHYSICS.gravity * t * t),
    z: shot.start.z * (1 - s),
  };
}

/** Velocidad aproximada al cruzar el arco (para rebotes y efecto en la red). */
export function ballVelocityAt(shot, t) {
  const h = 1e-3;
  const a = ballAt(shot, t - h), b = ballAt(shot, t);
  return { x: (b.x - a.x) / h, y: (b.y - a.y) / h, z: (b.z - a.z) / h };
}

/** Momento en que la pelota llega al plano del arquero. */
export function timeAtZ(shot, z) {
  return shot.T * (1 - z / shot.start.z);
}

export { AIM };
