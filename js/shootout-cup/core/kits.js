/**
 * Camisetas del partido: qué juegos tiene cada equipo, cuáles contrastan y la combinación automática.
 * Compara la prenda entera (base, vivos, mangas y pantalón) con diferencia de color percibida, no sólo la base.
 */
const lab = (() => {
  const cache = new Map();
  return (hex) => {
    if (cache.has(hex)) return cache.get(hex);
    const n = parseInt(String(hex).slice(1), 16), f = (v) => { const c = v / 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
    const [r, g, b] = [f(n >> 16), f((n >> 8) & 255), f(n & 255)];
    const q = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = q((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = q(0.2126 * r + 0.7152 * g + 0.0722 * b), z = q((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    const out = [116 * y - 16, 500 * (x - y), 200 * (y - z)];
    cache.set(hex, out);
    return out;
  };
})();

/** Diferencia percibida entre dos colores (0 iguales … 100 negro/blanco). */
export function colorDistance(a, b) {
  const p = lab(a), q = lab(b);
  return Math.hypot((p[0] - q[0]) * 0.9, p[1] - q[1], p[2] - q[2]);
}

/** Colores de la camiseta con su peso visual. */
function palette(kit) {
  const share = { stripes: 0.42, hoops: 0.42, halves: 0.48, band: 0.2, sash: 0.24 }[kit.pattern] ?? 0;
  return [[kit.base, 1 - share], ...(share ? [[kit.accent, share]] : [])];
}

/** Contraste entre dos camisetas: cuánto se distinguen a simple vista. */
export function kitContrast(a, b) {
  let sum = 0;
  for (const [c, w] of palette(a)) for (const [d, v] of palette(b)) sum += colorDistance(c, d) * w * v;
  return sum + Math.min(12, colorDistance(a.shorts || a.base, b.shorts || b.base) * 0.12);
}
export const KIT_CLASH = 36;                  // por debajo de esto se confunden
export const similarColor = (a, b) => colorDistance(a, b) < 30;

/** Juegos disponibles: titular, suplente (si existe). */
export const fieldKits = (team) => ['home', 'away'].filter(slot => team.kits[slot]);
export const keeperKits = (team) => ['gk', 'gk2'].filter(slot => team.kits[slot]);

/**
 * Combinación recomendada: respeta la titular de los dos si se distinguen; si no, cambia el visitante, después el
 * local y, si ninguna alcanza, la de mayor contraste. Los arqueros se eligen contra las dos camisetas de campo.
 */
export function autoKits(home, away) {
  const options = fieldKits(home).flatMap(h => fieldKits(away).map(a => ({ home: h, away: a, contrast: kitContrast(home.kits[h], away.kits[a]) })));
  const order = [['home', 'home'], ['home', 'away'], ['away', 'home'], ['away', 'away']];
  const good = order.map(([h, a]) => options.find(o => o.home === h && o.away === a)).find(o => o && o.contrast >= KIT_CLASH);
  const pick = good || options.sort((x, y) => y.contrast - x.contrast)[0];
  return withKeepers(home, away, { home: pick.home, away: pick.away });
}

/** Buzo de un tono parecido a la piel: a la distancia el arquero parece sin camiseta. */
const bare = (kit) => ['#f0b08c', '#c98a62'].some(skin => colorDistance(kit.base, skin) < 22);

/** Completa la elección con los buzos de arquero que mejor se distinguen (primero, de los pateadores que enfrentan). */
export function withKeepers(home, away, choice) {
  const h = home.kits[choice.home] || home.kits.home, a = away.kits[choice.away] || away.kits.home;
  const best = (team, facing, own) => {
    const list = keeperKits(team).map(slot => ({ slot, foe: kitContrast(team.kits[slot], facing), mate: kitContrast(team.kits[slot], own) }));
    return (list.find(o => !bare(team.kits[o.slot]) && o.foe >= KIT_CLASH && o.mate >= KIT_CLASH * 0.6) || list.sort((x, y) => (y.foe + y.mate * 0.4 - bare(team.kits[y.slot]) * 40) - (x.foe + x.mate * 0.4 - bare(team.kits[x.slot]) * 40))[0]).slot;
  };
  return { ...choice, homeGk: choice.homeGk || best(home, a, h), awayGk: choice.awayGk || best(away, h, a) };
}

/** Camisetas del partido según la elección (incompleta o vacía: se completa sola). */
export function matchKits(home, away, choice = null) {
  const c = choice?.home || choice?.away ? withKeepers(home, away, { ...choice, home: home.kits[choice.home] ? choice.home : 'home', away: away.kits[choice.away] ? choice.away : 'home' }) : autoKits(home, away);
  return { home: home.kits[c.home], away: away.kits[c.away], homeGk: home.kits[c.homeGk] || home.kits.gk, awayGk: away.kits[c.awayGk] || away.kits.gk, choice: c };
}
