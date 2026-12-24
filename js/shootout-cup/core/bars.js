/**
 * Controles oscilantes del remate: FLECHA horizontal (dir) → FLECHA vertical (height) →
 * barra de POTENCIA (power).
 *
 * Cada uno es un oscilador de ida y vuelta. El valor ya está en unidades de la física
 * (u ∈ [-1, 1], v ∈ [0, 1], p ∈ [0, 1]). La flecha apunta hacia ese destino pero es corta:
 * el usuario interpreta la dirección, no ve el punto de impacto.
 *
 * La dificultad sube la velocidad en TODO el recorrido (difficulty.aimSpeed / powerSpeed);
 * la curva de los extremos es leve (AIM.dirEdgeBoost) para que siga siendo controlable.
 */
import { AIM, BALL, GOAL } from './config.js';
import { penaltyRating } from './penalty-rating.js';

const BASE_HZ = { dir: 0.585, height: 0.65, power: 0.78 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Onda triangular 0 → 1 → 0 con período 1. */
export function triangle(phase) {
  const f = phase - Math.floor(phase);
  return 1 - Math.abs(2 * f - 1);
}

/** Valor de cada barra en función de la fase. */
export function barValue(kind, phase) {
  const tri = triangle(phase);
  if (kind === 'dir') {
    const s = 2 * tri - 1;
    return (1 - AIM.dirEdgeBoost) * s + AIM.dirEdgeBoost * s * s * s;
  }
  if (kind === 'height') return (1 - AIM.heightEdgeBoost) * tri + AIM.heightEdgeBoost * tri * tri * tri;
  return tri;
}

/**
 * Velocidad (ciclos/s) de una barra según dificultad y pateador.
 * Un buen ejecutante («Penales» alto) tiene barras algo más lentas.
 */
export function barHz(kind, difficulty, kicker) {
  const skill = clamp((penaltyRating(kicker) - 50) / 45, 0, 1);
  const statFactor = 1.08 - 0.16 * skill;
  const levelFactor = kind === 'power' ? (difficulty?.powerSpeed ?? 1) : (difficulty?.aimSpeed ?? 1);
  return BASE_HZ[kind] * levelFactor * statFactor;
}

/** Barra activa: arranca en una fase aleatoria para que no se pueda «memorizar» el tiempo. */
export function createBar(kind, { hz, startPhase = 0 } = {}) {
  let elapsed = 0;
  let stopped = null;
  return {
    kind,
    hz,
    advance(dt) { if (stopped === null) elapsed += dt; },
    get phase() { return startPhase + elapsed * hz; },
    get value() { return stopped ?? barValue(kind, startPhase + elapsed * hz); },
    get stopped() { return stopped !== null; },
    stop() { if (stopped === null) stopped = barValue(kind, startPhase + elapsed * hz); return stopped; },
  };
}

/** Conversión de la barra a la mira (antes de dispersión y efecto de la potencia). */
export function aimFromBars(u, v) {
  return { x: u * AIM.dirRange, y: AIM.heightMin + v * AIM.heightRange };
}

/** Límites útiles para dibujar zonas en las barras. */
export const ZONES = Object.freeze({
  dirPost: GOAL.halfWidth / AIM.dirRange,                  // |u| desde donde la pelota sale
  dirCorner: (GOAL.halfWidth - 1.1) / AIM.dirRange,        // zona de ángulo
  heightBar: (GOAL.height - BALL.radius - AIM.heightMin) / AIM.heightRange,
  heightHigh: (1.6 - AIM.heightMin) / AIM.heightRange,
  heightLow: (0.75 - AIM.heightMin) / AIM.heightRange,
});
