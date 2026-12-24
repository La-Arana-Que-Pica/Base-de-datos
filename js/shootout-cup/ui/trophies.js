/**
 * Trofeos de las competiciones: siluetas propias, facetadas como el resto del juego (ningún trofeo oficial).
 * Cada torneo combina una silueta, un metal y los colores de su tema en la base.
 */
const METAL = {
  gold: ['#fff3bd', '#fbd661', '#e0a62f', '#a9701c'],
  silver: ['#ffffff', '#dfe7ef', '#a9b8c8', '#6d7d91'],
  rose: ['#ffe4cf', '#f0b48c', '#c98258', '#8a5133'],
};
/** Torneo → [silueta, metal]. Uno nuevo sin entrada usa la copa de asas dorada. */
const STYLE = {
  mundial: ['globe', 'gold'], 'copa-america': ['urn', 'silver'], euro: ['vase', 'silver'], 'nations-league': ['flame', 'silver'],
  champions: ['ears', 'silver'], europa: ['vase', 'gold'], conference: ['flame', 'rose'], libertadores: ['urn', 'gold'], sudamericana: ['bowl', 'silver'],
  'mundial-clubes': ['globe', 'rose'], 'leagues-cup': ['bowl', 'gold'],
  'copa-argentina': ['ears', 'gold'], 'copa-brasil': ['flame', 'gold'], 'copa-chile': ['bowl', 'rose'], 'fa-cup': ['urn', 'silver'], 'copa-del-rey': ['ears', 'rose'],
  'coppa-italia': ['bowl', 'gold'], 'coupe-de-france': ['vase', 'rose'], 'dfb-pokal': ['chalice', 'gold'], 'kings-cup': ['crown', 'gold'], finalissima: ['ears', 'gold'],
};

const poly = (fill, points) => `<path d="M${points.replace(/ /g, 'L').replace(/,/g, ' ')}Z" fill="${fill}" stroke="${fill}" stroke-width=".7" stroke-linejoin="round"/>`;
const mirror = (points) => points.split(' ').map(p => { const [x, y] = p.split(',').map(Number); return `${120 - x},${y}`; }).join(' ');

/** Cuerpo de revolución facetado: perfil [y, semiancho] de arriba abajo, en cinco gajos de luz. */
function lathe(profile, [a, b, c, d]) {
  const cuts = [-1, -0.62, -0.12, 0.42, 0.78, 1], tone = [b, a, b, c, d];
  let out = '';
  for (let i = 0; i + 1 < profile.length; i += 1) {
    const [y0, w0] = profile[i], [y1, w1] = profile[i + 1];
    for (let k = 0; k < 5; k += 1) out += poly((i + k) % 7 === 3 ? (tone[k] === a ? b : tone[k]) : tone[k], `${60 + cuts[k] * w0},${y0} ${60 + cuts[k + 1] * w0},${y0} ${60 + cuts[k + 1] * w1},${y1} ${60 + cuts[k] * w1},${y1}`);
  }
  return out;
}
const handles = (points, [, b, , d]) => poly(b, points) + poly(d, mirror(points));

const SHAPES = {
  ears: (m) => handles('41,26 24,20 14,30 16,47 30,62 44,68 44,61 32,55 23,44 22,33 28,28 41,33', m) + lathe([[18, 23], [24, 21], [46, 19], [62, 12], [70, 5], [82, 4], [88, 11]], m),
  urn: (m) => lathe([[8, 1], [13, 4], [17, 3], [21, 9], [25, 17]], m) + handles('42,34 28,30 22,38 26,50 42,56 42,50 31,46 28,39 32,36 42,39', m) + lathe([[27, 19], [33, 17], [52, 18], [66, 10], [72, 5], [80, 5], [86, 13]], m),
  vase: (m) => lathe([[14, 21], [20, 18], [38, 13], [56, 17], [68, 13], [78, 6], [87, 13]], m) + poly(m[0], '44,20 48,20 53,38 51,38') + poly(m[3], '39,54 81,54 80,59 40,59'),
  bowl: (m) => handles('30,34 14,30 10,40 20,52 36,56 36,50 24,46 19,39 22,36 31,39', m) + lathe([[28, 33], [34, 31], [46, 25], [56, 13], [62, 5], [78, 5], [87, 15]], m),
  chalice: (m) => lathe([[14, 22], [19, 20], [32, 21], [44, 15], [52, 6], [58, 9], [63, 5], [78, 6], [87, 17]], m) + ['44,27', '54,30', '66,30', '76,27'].map((p, i) => { const [x, y] = p.split(',').map(Number); return poly(['#2fbf71', '#ef4c5a', '#3ec3ff', '#2fbf71'][i], `${x},${y - 3} ${x + 3},${y} ${x},${y + 3} ${x - 3},${y}`); }).join(''),
  flame: (m) => poly(m[1], '44,10 53,22 52,50 58,84 50,86 38,52 34,30') + poly(m[0], '44,10 53,22 51,40 40,34') + poly(m[2], '76,10 67,22 68,50 62,84 70,86 82,52 86,30') + poly(m[3], '76,10 86,30 82,52 74,40') + poly(m[0], '60,18 66,30 60,46 54,30') + poly(m[2], '60,18 66,30 60,46') + lathe([[80, 9], [87, 15]], m),
  globe: (m) => lathe([[46, 17], [58, 11], [72, 8], [82, 10], [88, 16]], m) + poly(m[0], '43,46 50,46 56,70 52,82 49,72') + poly(m[3], '77,46 71,46 66,64 70,82 72,70')
    + poly(m[1], '60,8 78,15 84,31 77,47 60,54 43,47 36,31 42,15') + poly(m[0], '60,8 42,15 36,31 52,26') + poly(m[0], '60,8 52,26 68,24') + poly(m[2], '60,8 68,24 78,15') + poly(m[2], '84,31 68,24 72,40') + poly(m[3], '84,31 72,40 77,47')
    + poly(m[1], '36,31 52,26 48,42') + poly(m[2], '48,42 60,54 43,47') + poly(m[2], '72,40 60,54 77,47') + poly(m[1], '52,26 68,24 72,40 60,54 48,42'),
  crown: (m) => poly(m[1], '40,30 36,10 48,20 54,6 60,18 60,30') + poly(m[2], '80,30 84,10 72,20 66,6 60,18 60,30') + poly(m[0], '40,30 36,10 48,20 49,30') + ['36,9', '54,5', '66,5', '84,9'].map(p => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="2.8" fill="#fff6c9"/>`).join('')
    + handles('42,40 28,37 23,45 28,56 43,61 43,55 33,51 30,45 33,43 42,45', m) + lathe([[30, 20], [36, 18], [54, 17], [66, 10], [72, 5], [80, 5], [87, 14]], m),
};

/** Trofeo de una competición, listo para insertar (decorativo). */
export function trophyArt(c) {
  const [shape, metal] = STYLE[c.id] || ['ears', 'gold'], m = METAL[metal];
  return `<svg class="sc-trophy" viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="60" cy="112" rx="36" ry="5" fill="#0006"/>${SHAPES[shape](m)}`
    + poly('#1b2434', '43,87 77,87 81,99 39,99') + poly('#0d1420', '60,87 77,87 81,99 60,99') + poly(c.theme.accent, '42.6,91 77.6,91 78.9,95 41.2,95') + poly('#1b2434', '36,99 84,99 88,109 32,109') + poly('#0d1420', '60,99 84,99 88,109 60,109') + '</svg>';
}
