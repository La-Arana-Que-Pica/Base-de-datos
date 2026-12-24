/**
 * Progresión del usuario dentro de una competición (independiente de la interfaz).
 *
 * Estado = guardado de save.js (schemaVersion 2). Flujo de cada ronda:
 *   1. `nextStep(state)` dice qué toca: jugar la tanda del usuario, simular la ronda (si el
 *      usuario tiene pase directo o ya quedó eliminado) o nada (terminó).
 *   2. `beginUserTie` marca la tanda como «en juego» (para recuperar con seguridad).
 *   3. `applyUserResult` registra la tanda REAL del usuario y simula el resto de esa ronda.
 *   4. Si el usuario queda eliminado, `simulateNextRound` / `simulateToEnd` muestran cómo sigue.
 * Las tandas de la CPU se simulan remate por remate (match-sim.js) con una semilla derivada
 * de la competición y la ronda: resultados reproducibles y nunca reescritos.
 */
import { createRng } from '../core/rng.js';
import { difficultyParams, levelFromKey, LEVELS } from '../core/difficulty.js';
import { champion, currentRound, isAlive, recordTie, userTie } from './draw.js';
import { simulateShootout } from './match-sim.js';
import { teamRating } from './competitions.js';

/**
 * Dificultad progresiva (todo configurable):
 *  - La referencia es SIEMPRE la dificultad elegida por el usuario.
 *  - En las rondas finales se suma un poco de nivel (en unidades de la tabla de dificultad:
 *    1 = de Fácil a Normal) y un poco de «presión» (dispersión de los remates, igual para
 *    ambos equipos). Ambos efectos se escalan con la calidad del rival: un equipo débil no
 *    se vuelve una potencia por llegar a la final.
 *  - Difícil ya es el techo de la tabla: ahí la progresión llega sólo por la presión.
 */
export const PROGRESSION = Object.freeze({
  levelBoost: { quarter: 0.08, semi: 0.16, final: 0.25 },
  pressure: { quarter: 0.04, semi: 0.08, final: 0.12 },
  // Presión al patear: las flechas y la barra de potencia se mueven más rápido ronda a ronda
  // (de la primera ronda a la final, lineal). Sólo el remate del usuario; el arquero no cambia.
  barSpeedFinal: 0.2,
  rivalRange: [64, 82],      // calidad del rival → factor 0.35 … 1
  rivalMinFactor: 0.35,
});

/** Etapa «de presión» según las rondas que faltan (la última ronda es la final). */
export function pressureStage(round, totalRounds) {
  const left = totalRounds - 1 - round;
  return left === 0 ? 'final' : left === 1 ? 'semi' : left === 2 ? 'quarter' : null;
}

/** Nivel efectivo (fraccionario) y presión extra para la tanda del usuario. */
export function tieDifficulty(levelKey, round, totalRounds, rivalRating) {
  const base = levelFromKey(levelKey);
  const stage = pressureStage(round, totalRounds);
  const [lo, hi] = PROGRESSION.rivalRange;
  const q = Math.max(0, Math.min(1, (rivalRating - lo) / (hi - lo)));
  const factor = PROGRESSION.rivalMinFactor + (1 - PROGRESSION.rivalMinFactor) * q;
  const boost = stage ? PROGRESSION.levelBoost[stage] * factor : 0;
  const pressureBonus = stage ? PROGRESSION.pressure[stage] * factor : 0;
  const difficulty = Math.min(LEVELS.length, base + boost);
  const barSpeedBonus = totalRounds > 1 ? PROGRESSION.barSpeedFinal * Math.max(0, Math.min(1, round / (totalRounds - 1))) : 0;
  return { difficulty, pressureBonus, barSpeedBonus, stage, factor, params: difficultyParams(difficulty) };
}

const roundRng = (state, round, salt = 0) => createRng(((state.seed >>> 0) ^ Math.imul(round + 1 + salt * 31, 0x9e3779b1)) >>> 0);

/** Qué toca ahora. */
export function nextStep(state) {
  const b = state.bracket;
  const r = currentRound(b);
  if (r === null) return { type: 'done', champion: champion(b) };
  const mine = userTie(b, state.userTeamId);
  if (mine && mine.round === r && mine.tie.a && mine.tie.b) {
    const rivalId = mine.tie.a === state.userTeamId ? mine.tie.b : mine.tie.a;
    return { type: 'play', round: r, index: mine.index, rivalId };
  }
  return { type: 'simulate', round: r, userAlive: isAlive(b, state.userTeamId) };
}

/** Simula todos los cruces pendientes de la ronda `round` (excepto el del usuario si sigue vivo). */
export function simulateRound(state, roster, round, { includeUser = false } = {}) {
  const rng = roundRng(state, round);
  const results = [];
  state.bracket.rounds[round].forEach((tie, index) => {
    if (tie.winner || !tie.a || !tie.b) return;
    if (!includeUser && (tie.a === state.userTeamId || tie.b === state.userTeamId)) return;
    const sim = simulateShootout(roster, roster.team(tie.a), roster.team(tie.b), rng);
    recordTie(state.bracket, round, index, { winner: sim.winner, score: sim.score, kicks: sim.kicks, by: 'sim' });
    results.push({ round, index, ...sim });
  });
  return results;
}

/** El usuario empieza su tanda: se marca para la política de recuperación. */
export function beginUserTie(state, step) {
  state.pending = { round: step.round, index: step.index, startedAt: new Date().toISOString() };
  return state;
}

/**
 * Registra la tanda del usuario (kicks: { user: [...], rival: [...] }) y simula el resto de la
 * ronda. No acepta resultados duplicados: si el cruce ya tiene ganador, lanza error.
 */
export function applyUserResult(state, roster, { round, index, userWon, kicks, score }) {
  const tie = state.bracket.rounds[round][index];
  const userIsA = tie.a === state.userTeamId;
  if (!userIsA && tie.b !== state.userTeamId) throw new Error('Ese cruce no es del usuario.');
  const rivalId = userIsA ? tie.b : tie.a;
  recordTie(state.bracket, round, index, {
    winner: userWon ? state.userTeamId : rivalId,
    score: userIsA ? { a: score.user, b: score.rival } : { a: score.rival, b: score.user },
    kicks: userIsA ? { a: kicks.user, b: kicks.rival } : { a: kicks.rival, b: kicks.user },
    by: 'user',
  });
  state.pending = null;
  const others = simulateRound(state, roster, round);
  updateStatus(state);
  state.lastRound = round;
  return { others };
}

/** Simula la ronda actual completa (pase directo del usuario o usuario eliminado). */
export function simulateNextRound(state, roster) {
  const r = currentRound(state.bracket);
  if (r === null) return [];
  const step = nextStep(state);
  if (step.type === 'play') throw new Error('Esa ronda la juega el usuario.');
  const results = simulateRound(state, roster, r, { includeUser: true });
  updateStatus(state);
  state.lastRound = r;
  return results;
}

/** Usuario eliminado: simula hasta conocer al campeón. */
export function simulateToEnd(state, roster) {
  let guard = 0;
  while (currentRound(state.bracket) !== null && guard < 12) {
    if (nextStep(state).type === 'play') break;
    simulateNextRound(state, roster);
    guard += 1;
  }
  return state;
}

export function updateStatus(state) {
  const b = state.bracket;
  if (!isAlive(b, state.userTeamId)) state.status = 'eliminated';
  else if (champion(b) === state.userTeamId) state.status = 'champion';
  else state.status = 'playing';
  state.champion = champion(b) || null;
  return state.status;
}

/** Datos de la próxima tanda del usuario para el motor de juego. */
export function matchSettings(state, roster, step) {
  const rival = roster.team(step.rivalId);
  const total = state.bracket.rounds.length;
  const d = tieDifficulty(state.level, step.round, total, teamRating(roster, rival));
  return {
    mode: 'shootout',
    homeId: state.userTeamId,
    awayId: step.rivalId,
    level: state.level,
    difficulty: d.difficulty,
    pressureBonus: d.pressureBonus,
    barSpeedBonus: d.barSpeedBonus,
    competition: { id: state.competitionId, round: step.round, index: step.index, stage: state.stages[step.round] },
  };
}
