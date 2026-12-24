/**
 * Elige entre las variantes de un mismo momento (un festejo, un lamento, un abrazo, la copa…).
 * Recuerda las últimas de cada tipo mientras la página esté abierta, también entre partidos y torneos: nunca repite la
 * anterior y prefiere las que hace más tiempo que no salen. El contexto inclina la elección con pesos, no la decide.
 */
const recent = new Map();

/** `weights`: { variante: peso }. Un peso 0 la descarta. Devuelve el nombre elegido. */
export function pickVariant(kind, weights, rng) {
  const past = recent.get(kind) || [], options = Object.entries(weights).filter(([, w]) => w > 0);
  const last = past[past.length - 1], free = options.length > 1 ? options.filter(([id]) => id !== last) : options;
  const scored = free.map(([id, w]) => { const at = past.lastIndexOf(id); return [id, at < 0 ? w * 1.6 : w * Math.min(1, 0.12 + (past.length - at) * 0.16)]; });
  let roll = rng.next() * scored.reduce((sum, [, w]) => sum + w, 0), id = scored[scored.length - 1][0];
  for (const [name, w] of scored) { roll -= w; if (roll <= 0) { id = name; break; } }
  recent.set(kind, [...past, id].slice(-10));
  return id;
}
export const forgetVariants = () => recent.clear();
