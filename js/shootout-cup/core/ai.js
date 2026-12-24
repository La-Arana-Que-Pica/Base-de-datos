/**
 * Inteligencia de la CPU. Regla de oro: la CPU no hace trampa.
 *
 *  - Pateador rival: decide una intención (u, v, p) y «detiene» sus barras con un error
 *    de tiempo que depende de la dificultad y de su calidad. Después se aplica la MISMA
 *    física que al usuario (dispersión, elevación por potencia, postes).
 *  - Arquero rival: antes del remate sólo conoce tus tendencias (lados y alturas que ya
 *    elegiste en la tanda). Puede jugarse a un lado al momento del remate; recién
 *    después de su tiempo de reacción «ve» la pelota y corrige, si no se comprometió al
 *    lado equivocado.
 */
import { KEEPER } from './config.js';
import { kickerSkill, powerControl } from './shot.js';
import { keeperSkill } from './keeper.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Arquero de la CPU: alcance de las estiradas que elige sin ver la pelota y peso de su memoria. */
export const KEEPER_AI = Object.freeze({ dive: [1.1, 2.7], memory: 0.12 });

/** Intención del pateador CPU (antes del error de ejecución). */
export function cpuKickerIntent(kicker, diff, rng) {
  const skill = kickerSkill(kicker);
  // Un gran pateador busca más los ángulos; uno impreciso, menos (y aun así erra más).
  const ambition = clamp(diff.cpuAmbition + (skill - 0.5) * 0.35, 0.1, 0.95);
  // Panenka ocasional: sólo pateadores de calidad en niveles altos.
  if (diff.level >= 3 && skill > 0.6 && rng.chance(0.03)) {
    return { u: rng.range(-0.08, 0.08), v: rng.range(0.32, 0.45), p: rng.range(0.22, 0.32), style: 'panenka' };
  }
  // Lado natural: el diestro tiende a abrir hacia su izquierda.
  const natural = kicker?.left ? 1 : -1;
  const side = rng.chance(0.58) ? natural : -natural;
  const corner = rng.chance(ambition);
  const absU = corner ? rng.range(0.56, 0.78) : rng.range(0.08, 0.5);
  const r = rng.next();
  let v;
  if (r < 0.5 - ambition * 0.15) v = rng.range(0.0, 0.18);
  else if (r < 0.78) v = rng.range(0.22, 0.45);
  else v = rng.range(0.5, 0.68);
  // Misma compensación que el usuario: colocado = potencia media; al medio/bajo = más fuerte.
  let p = clamp(diff.cpuPower + rng.range(-0.12, 0.12) + (corner ? -0.05 : 0.08), 0.3, 1);
  // Pasarse de potencia es una decisión: pocos lo intentan, casi nunca apuntando alto.
  p = v < 0.5 && rng.chance(0.06 + 0.1 * powerControl(kicker)) ? rng.range(0.85, 0.95) : Math.min(p, v > 0.5 ? 0.72 : 0.78);
  return { u: side * absU, v, p, style: corner ? 'corner' : 'placed' };
}

/** Error al detener las barras: mismo sistema que el usuario, con otra mano. */
export function cpuExecute(intent, kicker, diff, rng) {
  const skill = kickerSkill(kicker);
  const s = diff.cpuTimingSigma * (1.15 - 0.35 * skill);
  return {
    u: clamp(intent.u + rng.gauss() * s, -1, 1),
    v: clamp(intent.v + rng.gauss() * s * 0.8, 0, 1),
    p: clamp(intent.p + rng.gauss() * s * 0.7, 0, 1),
  };
}

/** Historial de remates del usuario (para que el arquero rival «lea» tendencias). */
export function createTendencies() {
  const counts = { side: { '-1': 0, 0: 0, 1: 0 }, high: 0, low: 0, total: 0, targets: [] };
  return {
    counts,
    record(target) {
      const side = Math.abs(target.x) < 1.0 ? 0 : Math.sign(target.x);
      counts.side[side] += 1;
      if (target.y > 1.3) counts.high += 1; else counts.low += 1;
      counts.total += 1;
      counts.targets.push({ x: target.x, y: target.y });
    },
  };
}

/** Plan del arquero CPU, decidido ANTES del remate (no conoce el destino). */
export function cpuKeeperPlan(keeper, diff, tendencies, rng) {
  const c = tendencies?.counts;
  const total = c?.total || 0;
  // Memoria: cuanto más patea el usuario, más se la juega el arquero al lugar de un remate anterior.
  const memory = clamp(diff.cpuReadWeight * KEEPER_AI.memory * Math.min(4, total), 0, 0.7);
  if (total && rng.chance(memory)) {
    const past = c.targets[Math.floor(rng.next() * total)];
    const x = clamp(past.x + rng.gauss() * 0.3, -3.2, 3.2);
    return { side: Math.abs(x) < 0.6 ? 0 : Math.sign(x), guess: { x, y: clamp(past.y + rng.gauss() * 0.2, 0.25, 2.3) }, read: true };
  }
  const freq = (s) => (1 + (c?.side[s] || 0)) / (3 + total);
  const w = (s) => Math.max(0.1, 1 + diff.cpuReadWeight * (freq(s) - 1 / 3) * 3);
  const wL = w(-1), wC = w(0), wR = w(1);
  // Si el usuario patea mucho al medio, el arquero se queda más seguido.
  const stayBias = clamp((wC - 1) * 0.25, -0.2, 0.3);
  const commits = rng.chance(clamp(diff.cpuGuessRate - stayBias, 0.2, 0.95));
  if (!commits) return { side: 0, guess: { ...KEEPER.readyGloves } };
  const side = rng.next() * (wL + wR) < wL ? -1 : 1;
  const highRate = total ? (c.high + 1) / (total + 2) : 0.5;
  const y = rng.chance(highRate) ? rng.range(1.45, 2.05) : rng.range(0.35, 1.0);
  return { side, guess: { x: side * rng.range(...KEEPER_AI.dive), y } };
}

/** Error de percepción del arquero CPU (fijo por remate). */
export function cpuPerception(keeper, rng) {
  const s = 0.06 + 0.16 * (1 - keeperSkill(keeper));
  return { x: rng.gauss() * s, y: rng.gauss() * s * 0.7 };
}

/**
 * Objetivo de los guantes del arquero CPU en el instante t (0 = remate).
 * Sólo usa el destino real de la pelota cuando t ≥ reacción (ya la vio salir).
 */
export function cpuKeeperTarget(plan, t, shotTarget, reaction, perception) {
  if (t < -KEEPER.anticipation) return { ...KEEPER.readyGloves };
  if (t < reaction) return plan.side || plan.read ? plan.guess : { ...KEEPER.readyGloves };
  const seen = { x: shotTarget.x + perception.x, y: shotTarget.y + perception.y };
  if (plan.side && seen.x * plan.side < 0.5) {
    // Ya se tiró: no puede volver al medio ni al otro palo. Sólo corrige la altura.
    return { x: plan.guess.x, y: seen.y };
  }
  return seen;
}
