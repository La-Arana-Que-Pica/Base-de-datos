/**
 * Reglas de la tanda: 5 remates por equipo alternados, definición anticipada cuando
 * un equipo ya no puede alcanzar al otro y muerte súbita por rondas.
 *
 * Resultados por remate: 'goal' | 'saved' | 'missed'.
 * `sides` = ['home', 'away']; `first` indica quién patea primero.
 */
export function createShootout({ rounds = 5, first = 'home' } = {}) {
  const order = first === 'home' ? ['home', 'away'] : ['away', 'home'];
  const kicks = { home: [], away: [] };
  let finished = false;
  let winner = null;

  const goals = (side) => kicks[side].filter(r => r === 'goal').length;

  function evaluate() {
    const [a, b] = order;
    const na = kicks[a].length, nb = kicks[b].length;
    const ga = goals(a), gb = goals(b);
    if (na <= rounds && nb <= rounds) {
      const remA = rounds - na, remB = rounds - nb;
      if (ga > gb + remB) { finished = true; winner = a; }
      else if (gb > ga + remA) { finished = true; winner = b; }
      else if (na === rounds && nb === rounds && ga !== gb) { finished = true; winner = ga > gb ? a : b; }
      return;
    }
    // Muerte súbita: se define al completar cada ronda.
    if (na === nb && ga !== gb) { finished = true; winner = ga > gb ? a : b; }
  }

  return {
    rounds,
    order,
    kicks,
    get finished() { return finished; },
    get winner() { return winner; },
    get suddenDeath() { return Math.max(kicks.home.length, kicks.away.length) > rounds || (kicks[order[0]].length === rounds && kicks[order[1]].length === rounds && !finished); },
    score: () => ({ home: goals('home'), away: goals('away') }),
    nextSide() {
      if (finished) return null;
      return kicks[order[0]].length <= kicks[order[1]].length ? order[0] : order[1];
    },
    /** Número de remate (1-based) del equipo que patea ahora. */
    kickNumber(side) { return kicks[side].length + 1; },
    /** Qué pasaría con el próximo remate: ganador si es gol y si no lo es (null = la tanda sigue). */
    decides() {
      const next = this.nextSide();
      if (!next) return { goal: null, miss: null };
      const other = next === 'home' ? 'away' : 'home', after = (gain) => {
        const g = { [next]: goals(next) + gain, [other]: goals(other) }, n = { [next]: kicks[next].length + 1, [other]: kicks[other].length };
        if (n[next] > rounds || n[other] > rounds) return n[next] === n[other] && g[next] !== g[other] ? (g[next] > g[other] ? next : other) : null;
        if (g[next] > g[other] + rounds - n[other]) return next;
        return g[other] > g[next] + rounds - n[next] ? other : null;
      };
      return { goal: after(1), miss: after(0) };
    },
    record(side, result) {
      if (finished) throw new Error('La tanda ya terminó.');
      if (side !== this.nextSide()) throw new Error(`No es el turno de ${side}.`);
      if (!['goal', 'saved', 'missed'].includes(result)) throw new Error(`Resultado inválido: ${result}`);
      kicks[side].push(result);
      evaluate();
      return { finished, winner };
    },
  };
}
