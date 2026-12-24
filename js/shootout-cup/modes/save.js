/**
 * Guardado local de competiciones (navegador, sin cuentas ni sincronización).
 *
 * Un único espacio de guardado («Continuar competición»). Estructura (schemaVersion 2):
 * {
 *   schemaVersion: 2,
 *   competitionId, userTeamId, level ('facil'|'normal'|'dificil'), seed,
 *   participants: [{ id, rating, via?, group?, country?, conf?, pot? }],
 *   pre: { type: 'none' | 'groups' | 'league', … },   fase previa simulada (tablas)
 *   stages: ['Octavos de final', …],                  nombre de cada ronda del cuadro
 *   bracket: { size, rounds: [[{ a, b, winner, score, kicks, bye, by }]] },
 *   status: 'playing' | 'champion' | 'eliminated',
 *   champion: id | null,
 *   pending: null | { round, index, startedAt },      tanda del usuario empezada y no terminada
 *   lineup: { xi: [11 ids], order: [11 ids] } | null,  once y orden de pateadores de toda la copa
 *   lastRound, seenIntro, createdAt, updatedAt
 * }
 *
 * Política de recuperación: el resultado de una tanda del usuario se guarda recién al
 * terminarla, en un solo paso junto con la simulación del resto de la ronda. Si el navegador
 * se cierra a mitad de una tanda, `pending` queda marcado: al volver, ese cruce sigue sin
 * resultado y la tanda se juega de nuevo desde 0-0 (nunca hay resultados duplicados ni a
 * medias). El cuadro jamás se vuelve a sortear al cargar.
 *
 * Si el guardado está dañado (o es de un formato viejo sin migración posible), se aparta a
 * una clave de respaldo y se ignora: nunca rompe el juego.
 */
export const SAVE_KEY = 'laqp-shootout-cup-save-v1';
export const SAVE_SCHEMA = 2;
const LEVEL_KEYS = ['facil', 'normal', 'dificil'];
const STATUS = ['playing', 'champion', 'eliminated'];
const RESULTS = ['goal', 'saved', 'missed'];

function defaultStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

const isId = (v) => typeof v === 'string' && v.length > 0 && v.length < 40;
const isKicks = (k) => k === null || (k && ['a', 'b'].every(s => Array.isArray(k[s]) && k[s].length <= 60 && k[s].every(r => RESULTS.includes(r))));

/** Valida la forma del guardado (no consulta la base de equipos). */
export function validateSave(s) {
  if (!s || typeof s !== 'object' || s.schemaVersion !== SAVE_SCHEMA) return false;
  if (!isId(s.competitionId) || !isId(s.userTeamId) || !LEVEL_KEYS.includes(s.level)) return false;
  if (!STATUS.includes(s.status) || !Number.isFinite(s.seed)) return false;
  if (!Array.isArray(s.participants) || !s.participants.every(p => isId(p?.id) && Number.isFinite(p?.rating))) return false;
  const ids = new Set(s.participants.map(p => p.id));
  if (ids.size !== s.participants.length || !ids.has(s.userTeamId)) return false;
  const b = s.bracket;
  if (!b || !Array.isArray(b.rounds) || !Array.isArray(s.stages) || s.stages.length !== b.rounds.length) return false;
  let expected = b.size / 2;
  const inBracket = new Set();
  for (let r = 0; r < b.rounds.length; r += 1) {
    const round = b.rounds[r];
    if (!Array.isArray(round) || round.length !== expected) return false;
    for (const t of round) {
      if (!t || typeof t !== 'object') return false;
      for (const k of ['a', 'b', 'winner']) if (t[k] !== null && !ids.has(t[k])) return false;
      if (t.winner && t.winner !== t.a && t.winner !== t.b) return false;
      if (t.bye && (r !== 0 || t.b !== null || t.winner !== t.a)) return false;
      if (!isKicks(t.kicks ?? null)) return false;
      if (r === 0) for (const id of [t.a, t.b]) if (id) { if (inBracket.has(id)) return false; inBracket.add(id); }
    }
    expected /= 2;
  }
  if (expected !== 0.5) return false;
  if (!inBracket.has(s.userTeamId)) return false;
  if (s.pending !== null && s.pending !== undefined && !(Number.isInteger(s.pending.round) && Number.isInteger(s.pending.index))) return false;
  return true;
}

const migrations = {
  // v1 (etapa sin competiciones jugables): no hay forma segura de convertirla → respaldo.
};

export function loadCompetition(storage = defaultStorage()) {
  if (!storage) return null;
  let raw;
  try { raw = storage.getItem(SAVE_KEY); } catch { return null; }
  if (!raw) return null;
  let data;
  try { data = JSON.parse(raw); } catch { data = null; }
  while (data && data.schemaVersion < SAVE_SCHEMA && migrations[data.schemaVersion + 1]) data = migrations[data.schemaVersion + 1](data);
  if (validateSave(data)) return data;
  try { storage.setItem(`${SAVE_KEY}-danado`, raw); storage.removeItem(SAVE_KEY); } catch { /* sin storage */ }
  return null;
}

export function saveCompetition(state, storage = defaultStorage()) {
  const data = { ...state, schemaVersion: SAVE_SCHEMA, updatedAt: new Date().toISOString() };
  if (!data.createdAt) data.createdAt = data.updatedAt;
  if (data.pending === undefined) data.pending = null;
  if (!validateSave(data)) throw new Error('Estado de competición inválido: no se guarda.');
  try { storage?.setItem(SAVE_KEY, JSON.stringify(data)); return true; } catch { return false; }
}

export function clearCompetition(storage = defaultStorage()) {
  try { storage?.removeItem(SAVE_KEY); } catch { /* sin storage */ }
}

/** Para el menú: hay una competición guardada (en curso o terminada) para ver o continuar. */
export function hasSavedCompetition(storage = defaultStorage()) {
  return !!loadCompetition(storage);
}

/**
 * Campeones de los torneos que alimentan a otro (Eurocopa y Copa América → Finalissima): el último
 * campeón real de este dispositivo, lo haya ganado el usuario o la CPU.
 */
export const CHAMPIONS_KEY = 'laqp-shootout-cup-champions-v1';

export function loadChampions(storage = defaultStorage()) {
  try {
    const data = JSON.parse(storage?.getItem(CHAMPIONS_KEY) || '{}');
    return Object.fromEntries(Object.entries(data && typeof data === 'object' ? data : {}).filter(([, v]) => isId(v?.teamId)));
  } catch { return {}; }
}

export function saveChampion(competitionId, teamId, storage = defaultStorage()) {
  if (!isId(teamId)) return;
  try { storage?.setItem(CHAMPIONS_KEY, JSON.stringify({ ...loadChampions(storage), [competitionId]: { teamId, at: new Date().toISOString() } })); } catch { /* sin storage */ }
}
