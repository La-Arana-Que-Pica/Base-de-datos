/**
 * Cabeza poligonal 2D: facetas planas pintadas de atrás hacia adelante. Unidad = distancia ojos → boca; origen entre los ojos.
 * `paintFront` y `paintBack` dibujan en esas unidades; `drawPolyHead` las guarda en un lienzo chico por jugador y tamaño.
 */
import { CARA, FILAS, PELO } from './malla.js';
import { ARCO, IX, blend, dataRevision, headOf, tone } from './datos.js';

export const HEAD_UNIT = 0.0905;              // metros por unidad (cabeza apenas más grande que la real, se lee mejor)

export function poly(g, points, colour, seam = 0.014) {
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) g.lineTo(points[i][0], points[i][1]);
  g.closePath();
  g.fillStyle = colour;
  g.fill();
  if (seam) { g.strokeStyle = colour; g.lineWidth = seam; g.lineJoin = 'round'; g.stroke(); }   // tapa la costura entre facetas
}

function mane(g, head, flip = 1) {
  if (!head.long) return;
  head.long.forEach((side, s) => {
    const l = (s ? 1 : -1) * flip;
    if (!side[3]) return;
    const start = head.v[IX[s ? `A${ARCO - 1}` : 'A0']];
    let previous = [start[0] * flip, start[1]], top = start[1];
    for (let i = 3; i >= 0 && side[i]; i -= 1) {
      const [w, colour] = side[i], y = FILAS[i] + 0.24, outer = [l * w * (i % 2 ? 1 : 0.95), y - 0.12];
      poly(g, [previous, outer, [l * 0.35, y], [l * 0.35, top]], colour);
      poly(g, [previous, outer, [l * (w * 0.55 + 0.2), (top + y) / 2]], tone(colour, 0.07));
      previous = outer; top = y;
    }
  });
}

/** Rastas o trenzas sueltas que caen detrás de las orejas, con el largo que tienen en la foto. */
function locks(g, head, flip = 1) {
  if (!head.locks) return;
  const w = Math.abs(head.v[IX.CkL][0]);
  head.locks.forEach((end, s) => {
    if (!end) return;
    const l = (s ? 1 : -1) * flip;
    for (let i = 0; i < 4; i += 1) {
      const x = l * (w * 0.86 + i * 0.105), y = end - (i % 2 ? 0.16 : 0) - i * 0.03, k = [0.05, -0.07, 0.1, -0.03][i] * (l < 0 ? 1 : 0.7);
      poly(g, [[x - 0.07, -0.25], [x + 0.07, -0.25], [x + 0.075, y * 0.55], [x + 0.05, y], [x - 0.02, y + 0.07], [x - 0.065, y * 0.6]], tone(head.hairTone, k));
      poly(g, [[x + 0.01, -0.2], [x + 0.07, -0.25], [x + 0.075, y * 0.55], [x + 0.05, y]], tone(head.hairTone, k - 0.13), 0);
    }
  });
}

function eye(g, head, s, mood) {
  const l = s ? 1 : -1, [x, y0] = head.eyes[s], y = y0 + 0.01, wide = mood === 'joy' ? 0.82 : mood === 'effort' ? 0.75 : 1, k = 1.16;
  const at = (dx, dy) => [x + l * dx * k, y + dy * k * (dy < 0 ? wide : 1)];
  poly(g, [at(-0.24, 0.03), at(-0.1, -0.1), at(0.12, -0.11), at(0.27, -0.01), at(0.1, 0.09), at(-0.1, 0.09)], tone(head.skin, -0.32));
  poly(g, [at(-0.2, 0.03), at(-0.08, -0.06), at(0.1, -0.07), at(0.22, 0), at(0.08, 0.065), at(-0.08, 0.07)], '#ebe6e0');
  const r = 0.08 * k;
  poly(g, [0, 1, 2, 3, 4, 5].map(a => [x + Math.cos(a * Math.PI / 3) * r, y - 0.004 + Math.sin(a * Math.PI / 3) * r * Math.max(0.8, wide)]), blend(head.iris, '#17100c', 0.35));
  poly(g, [at(-0.22, 0.02), at(-0.09, -0.08), at(0.11, -0.09), at(0.24, -0.01), at(0.1, -0.045), at(-0.08, -0.035)], '#1b1210');
  poly(g, [[x - 0.045, y - 0.045], [x - 0.008, y - 0.055], [x - 0.012, y - 0.018]], '#ffffff', 0);
}

function mouth(g, head, mood) {
  const a = head.v[IX.bL], b = head.v[IX.bR], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], c = head.mouth.c;
  const smile = mood === 'joy' || (mood === 'portrait' && head.mouth.teeth > 0.22);
  if (mood === 'effort') {
    poly(g, [[a[0] + 0.06, a[1]], [m[0] - 0.1, m[1] - 0.1], [m[0] + 0.1, m[1] - 0.1], [b[0] - 0.06, b[1]], [m[0] + 0.12, m[1] + 0.13], [m[0] - 0.12, m[1] + 0.13]], tone(c, -0.72));
    poly(g, [[m[0] - 0.14, m[1] - 0.06], [m[0] + 0.14, m[1] - 0.06], [m[0] + 0.1, m[1] - 0.01], [m[0] - 0.1, m[1] - 0.01]], '#ece7e1');
    return;
  }
  if (smile) {
    const up = mood === 'joy' ? 0.05 : 0, L = [a[0] - up, a[1] - up], R = [b[0] + up, b[1] - up];
    poly(g, [L, [m[0] - 0.12, m[1] - 0.1], [m[0], m[1] - 0.075], [m[0] + 0.12, m[1] - 0.1], R, [m[0] + 0.16, m[1] + 0.15], [m[0] - 0.16, m[1] + 0.15]], c);
    poly(g, [[L[0] + 0.05, L[1] + 0.005], [m[0] - 0.1, m[1] - 0.045], [m[0] + 0.1, m[1] - 0.045], [R[0] - 0.05, R[1] + 0.005], [m[0] + 0.14, m[1] + 0.09], [m[0] - 0.14, m[1] + 0.09]], '#f0ebe5');
    poly(g, [[L[0] + 0.04, L[1]], [m[0] - 0.1, m[1] - 0.05], [m[0] + 0.1, m[1] - 0.05], [R[0] - 0.04, R[1]], [m[0] + 0.1, m[1] - 0.02], [m[0] - 0.1, m[1] - 0.02]], tone(c, -0.6));
    return;
  }
  poly(g, [a, [m[0] - 0.1, m[1] - 0.075], [m[0], m[1] - 0.05], [m[0] + 0.1, m[1] - 0.075], b, [m[0], m[1] + 0.015]], tone(c, -0.22));
  poly(g, [a, [m[0], m[1] + 0.01], b, [m[0] + 0.13, m[1] + 0.1], [m[0] - 0.13, m[1] + 0.1]], tone(c, 0.1));
  poly(g, [a, [m[0], m[1] - 0.012], b, [m[0], m[1] + 0.022]], tone(c, -0.68));
}

/** Barba por zonas (patilla, mandíbula, mentón, bigote): facetas que siguen los huesos de la cara; cada una con su densidad. */
function beard(g, head) {
  const b = head.beard;
  if (!b) return;
  const V = n => head.v[IX[n]], ink = (d, k) => tone(blend(head.skin, b.c, Math.min(0.94, 0.3 + d * 0.7)), k), N = V('N'), Lw = V('Lw'), bL = V('bL'), bR = V('bR'), my = (bL[1] + bR[1]) / 2, mx = (bL[0] + bR[0]) / 2;
  for (const l of [-1, 1]) {
    const S = l < 0 ? 'L' : 'R', ck = V(`Ck${S}`), j1 = V(`J1${S}`), j2 = V(`J2${S}`), ch = V(`Ch${S}`), m = l < 0 ? bL : bR, sh = l < 0 ? 0.05 : -0.09;
    const in0 = [ck[0] * 0.86, 0.62], in1 = [j1[0] * 0.78, 1.0], in2 = [m[0] + l * 0.1, my + 0.2];
    if (b.side > 0) { poly(g, [[ck[0] * 0.99, 0.3], [ck[0] * 0.88, 0.32], in0, [ck[0] * 0.97 + j1[0] * 0.02, 0.7]], ink(b.side, sh)); poly(g, [[ck[0] * 0.98, 0.68], in0, in1, j1], ink(b.side, sh - 0.05)); }
    if (b.jaw > 0) {
      poly(g, [j1, in1, [(in1[0] + in2[0]) / 2, my + 0.16]], ink(b.jaw, sh + 0.03));
      poly(g, [j1, [(in1[0] + in2[0]) / 2, my + 0.16], in2, j2], ink(b.jaw, sh - 0.02));
      poly(g, [j2, in2, ch], ink(b.jaw, sh - 0.07));
    }
    if (b.chin > 0) { const side = b.jaw > 0 ? in2 : [m[0] + l * 0.02, my + 0.26]; poly(g, [side, [Lw[0], Lw[1] + 0.05], [(V('ChL')[0] + V('ChR')[0]) / 2, ch[1]], ch], ink(b.chin, sh * 0.7)); if (b.jaw <= 0) poly(g, [side, ch, [(ch[0] + side[0]) / 2 + l * 0.06, (ch[1] + side[1]) / 2]], ink(b.chin, sh - 0.05)); }
    if (b.moustache > 0) {
      poly(g, [[mx, N[1] + 0.2], [N[0] + l * 0.17, N[1] + 0.17], [m[0] + l * 0.05, my - 0.03], [m[0] - l * 0.05, my - 0.055], [mx, my - 0.1]], ink(b.moustache, sh * 0.8));
      if (b.chin > 0.25 && b.moustache > 0.25) poly(g, [[m[0] + l * 0.05, my - 0.03], [m[0] + l * 0.13, my + 0.05], b.jaw > 0 ? in2 : [m[0] + l * 0.06, my + 0.28], [m[0] + l * 0.0, my + 0.13]], ink(Math.min(b.chin, b.moustache), sh - 0.03));
    }
  }
}

/** mood: 'portrait' (como en su foto) · 'focus' · 'joy' · 'effort' · 'sad'. */
export function paintFront(g, head, mood = 'focus') {
  const V = head.v;
  mane(g, head);
  locks(g, head);
  head.ears.forEach((ear, s) => {
    if (!ear) return;
    const l = s ? 1 : -1, w = ear[0], b = Math.abs(V[IX[s ? 'CkR' : 'CkL']][0]);
    poly(g, [[l * b * 0.94, -0.12], [l * (w - 0.02), -0.12], [l * (w + 0.03), 0.08], [l * (w - 0.04), 0.34], [l * b * 0.94, 0.5]], ear[1]);
    poly(g, [[l * b * 0.98, -0.02], [l * (w - 0.05), 0], [l * (w - 0.07), 0.24]], tone(ear[1], -0.22));
  });
  CARA.forEach((t, i) => poly(g, [V[t[0]], V[t[1]], V[t[2]]], head.face[i]));
  if (head.hair) PELO.forEach((t, i) => poly(g, [V[t[0]], V[t[1]], V[t[2]]], head.hair[i]));
  beard(g, head);
  const N = V[IX.N], G = V[IX.G], nl = V[IX.NlL], nr = V[IX.NlR];
  poly(g, [G, [N[0] - 0.1, N[1] - 0.06], N], tone(head.skin, 0.17));
  poly(g, [G, N, [N[0] + 0.13, N[1]]], tone(head.skin, -0.17));
  poly(g, [[nl[0] + 0.05, nl[1]], N, [nr[0] - 0.05, nr[1]], [N[0], N[1] + 0.13]], tone(head.skin, -0.34));
  eye(g, head, 0, mood); eye(g, head, 1, mood);
  head.brows?.forEach((brow, s) => {
    const inner = s ? 0 : 3, bend = mood === 'sad' ? -0.09 : mood === 'effort' || mood === 'focus' ? 0.045 : mood === 'joy' ? -0.03 : 0;
    const p = brow.p.map((q, i) => [q[0], q[1] + bend * (Math.abs(i - inner) === 0 ? 1 : Math.abs(i - inner) === 1 ? 0.5 : mood === 'joy' ? 0.8 : 0), q[2]]);
    poly(g, [...p.map(q => [q[0], q[1] - q[2]]), ...p.slice().reverse().map(q => [q[0], q[1] + q[2]])], brow.c);
  });
  mouth(g, head, mood);
}

/** Vista de espaldas: usa la silueta y los tonos reales del pelo, espejados. */
export function paintBack(g, head, ap = {}) {
  const w = Math.abs(head.v[IX.CkR][0]) * 0.97, hair = head.hair, base = hair ? head.hairTone : head.skin, length = !hair ? -1 : head.real ? Math.min(head.long ? 4 : 2, ap.hl ?? 2) : (ap.hl ?? 2);
  const outline = [];
  for (let i = ARCO - 1; i >= 0; i -= 1) { const p = head.v[IX[`A${i}`]]; outline.push([-p[0], p[1]]); }   // de izquierda a derecha
  // Piel: base del cráneo y mandíbula. El cuello lo dibuja el cuerpo, que sabe dónde están los hombros.
  const skin = head.skin;
  poly(g, [[-w, -0.2], [w, -0.2], [w * 0.95, 0.55], [w * 0.74, 1.0], [w * 0.5, 1.26], [-w * 0.5, 1.26], [-w * 0.74, 1.0], [-w * 0.95, 0.55]], tone(skin, -0.1));
  poly(g, [[-w, 0], [0, 0.4], [-0.08, 1.26], [-w * 0.5, 1.26], [-w * 0.74, 1.0], [-w * 0.95, 0.55]], tone(skin, 0));
  poly(g, [[w * 0.95, 0.55], [w * 0.74, 1.0], [w * 0.5, 1.26], [0.2, 0.9]], tone(skin, -0.2));
  head.ears.forEach((ear, s) => {
    if (!ear) return;
    const l = s ? -1 : 1, e = ear[0];
    poly(g, [[l * w * 0.9, -0.12], [l * (e - 0.02), -0.14], [l * (e + 0.03), 0.08], [l * (e - 0.05), 0.36], [l * w * 0.9, 0.46]], tone(skin, l < 0 ? -0.02 : -0.2));
    poly(g, [[l * w * 0.96, 0.02], [l * (e - 0.05), -0.02], [l * (e - 0.08), 0.26]], tone(skin, -0.3));
  });
  const real = head.nape;                     // nuca medida (escaneo propio o del peinado más parecido)
  const nape = real ? real.low[2] : length < 0 ? 0.3 : [0.5, 0.72, 0.9, 1.16, 1.3][length] ?? 0.9;
  const left = outline[0], right = outline[outline.length - 1], crown = [0.06, Math.min(-0.45, outline[5][1] * 0.52)];
  const low = real ? [1, 0.66, 0.06, -0.62, -1].map((x, i) => [x * w, Math.min(1.3, real.low[i])]) : [[w * 1.0, Math.max(0.28, nape * 0.55)], [w * 0.66, nape], [0.06, nape + 0.1], [-w * 0.62, nape * 0.98], [-w * 1.0, Math.max(0.28, nape * 0.55)]];
  const ring = [...outline, ...low], n = ring.length;
  const sector = i => {                       // color real de ese costado en la foto
    if (!hair) return base;
    if (i < ARCO - 1) { const k = (ARCO - 2 - i) * 4; return hair[k + 2]; }
    const side = hair[i < ARCO + 2 ? 2 : (ARCO - 2) * 4 + 2];
    return length <= 1 ? blend(side, skin, 0.3) : length === 2 ? blend(side, skin, 0.1) : side;
  };
  const shade = p => (p[0] * -0.55 + (p[1] - 0.1) * -0.83) * 0.13;
  const inner = ring.map((p, i) => { const t = i % 2 ? 0.6 : 0.46; return [crown[0] + (p[0] - crown[0]) * t, crown[1] + (p[1] - crown[1]) * t + 0.03]; });
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n, a = ring[i], b = ring[j], c = inner[i], d = inner[j], tint = real && hair ? hair[i < ARCO - 1 ? (ARCO - 2 - i) * 4 + 2 : 2] : sector(i), top = hair ? blend(base, tint, 0.5) : base;
    const f1 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], f2 = [(b[0] + c[0] + d[0]) / 3, (b[1] + c[1] + d[1]) / 3];
    // Degradé: cada faceta muestra tanta piel como en la nuca real.
    const fade = (colour, k) => (real && hair ? tone(blend(colour, skin, real.skin[i * 3 + k] > 0.86 ? 1 : real.skin[i * 3 + k] * 0.85), real.light[i * 3 + k] * -0.35) : colour);
    poly(g, [a, b, c], tone(fade(tint, 0), shade(f1) + (i % 3 - 1) * 0.022));
    poly(g, [b, d, c], tone(fade(tint, 1), shade(f2) + (i % 2 ? 0.03 : -0.02)));
    poly(g, [c, d, crown], tone(fade(top, 2), shade([(c[0] + d[0]) / 2, (c[1] + d[1]) / 2]) + (i % 2 ? 0.035 : -0.01)));
  }
  if (head.long || (length >= 4 && !head.real)) {             // melena: cae sobre la espalda
    const sides = head.long || [[1, base], [1, base]].map(([q]) => FILAS.map(() => [q, base]));
    const last = side => { let i = 3; while (i > 0 && side[i - 1]) i -= 1; return i; };
    const wl = i => (sides[1][i] || sides[1][3] || [1])[0], wr = i => (sides[0][i] || sides[0][3] || [1])[0];
    const end = Math.min(last(sides[0]), last(sides[1]));
    let row = [left, [-0.35, -0.1], [0.35, -0.15], right];
    for (let i = 3; i >= end; i -= 1) {
      const y = FILAS[i] + 0.2, q = i === end ? 0.86 : 1;
      const next = [[-wl(i) * q, y - 0.1], [-0.38, y + (i === end ? 0.14 : 0.05)], [0.33, y + (i === end ? 0.08 : -0.03)], [wr(i) * q, y - 0.12]];
      for (let k = 0; k < 3; k += 1) {
        const c = k === 0 ? (sides[1][i] || [0, base])[1] : k === 2 ? (sides[0][i] || [0, base])[1] : base, s = [0.05, 0, -0.1][k] - (3 - i) * 0.02;
        poly(g, [row[k], row[k + 1], next[k]], tone(c, s + 0.03));
        poly(g, [row[k + 1], next[k + 1], next[k]], tone(c, s - 0.03));
      }
      row = next;
    }
  } else if (hair && head.locks) {                 // rastas largas: caen sobre la nuca y los hombros
    locks(g, head, -1);
    const end = Math.max(...head.locks);
    for (let i = 0; i < 7; i += 1) {
      const x = (i - 3) / 3 * w * 0.8, y = end + (i % 2 ? 0.02 : 0.16) - Math.abs(i - 3) * 0.03;
      poly(g, [[x - 0.12, -0.1], [x + 0.12, -0.1], [x + 0.1, y * 0.7], [x + 0.03, y], [x - 0.04, y], [x - 0.1, y * 0.7]], tone(base, (3 - i) * 0.03 + (i % 2 ? 0.07 : -0.05)));
    }
  } else if (hair && ap.hs === 'braids' && real && (ap.hl ?? 2) < 4) {   // trenzas cosidas: surcos de piel que van a la coronilla
    for (let i = 0; i < 6; i += 1) {
      const x = (i - 2.5) / 2.5 * w * 0.82, y = nape - 0.06 - Math.abs(i - 2.5) * 0.07, tx = crown[0] + x * 0.5, ty = outline[5][1] * 0.86;
      poly(g, [[x - 0.03, y], [x + 0.03, y], [(x + tx) / 2 * 1.06 + 0.022, (y + ty) / 2], [tx + 0.012, ty], [tx - 0.012, ty], [(x + tx) / 2 * 1.06 - 0.022, (y + ty) / 2]], blend(base, skin, 0.55), 0);
    }
  } else if (['dreads', 'braids'].includes(ap.hs)) {
    for (let i = 0; i < 7; i += 1) {
      const x = (i - 3) / 3 * w * 0.88, y = nape - 0.15 + (i % 2) * 0.12, len = ap.hl >= 3 ? 0.75 : 0.4;
      poly(g, [[x - 0.11, y - 0.35], [x + 0.11, y - 0.35], [x + 0.07, y + len * 0.8], [x, y + len], [x - 0.07, y + len * 0.8]], tone(base, (3 - i) * 0.025 + (i % 2 ? 0.05 : -0.03)));
    }
  }
}

const cache = new Map();
const LIMIT = 140, BOX = [2.9, 2.5, 5.8, 5.2];   // origen y tamaño del lienzo, en unidades

/** Dibuja la cabeza con los ojos en (x, y). `unit` = píxeles lógicos por unidad. */
export function drawPolyHead(ctx, x, y, unit, player, view, { mood = 'focus', angle = 0 } = {}) {
  const scale = ctx.getTransform ? Math.hypot(ctx.getTransform().a, ctx.getTransform().b) : 1;
  // Escalones de 30 %: al acercarse la cámara o correr el jugador se reutiliza la misma imagen en vez de pintarla en cada cuadro.
  const size = Math.max(6, Math.ceil(1.3 ** Math.ceil(Math.log(unit * scale * 1.05) / Math.log(1.3))));
  const key = `${player?.id}|${view}|${mood}|${size}|${dataRevision()}`;
  let image = cache.get(key);
  if (!image) {
    image = document.createElement('canvas');
    image.width = Math.ceil(BOX[2] * size); image.height = Math.ceil(BOX[3] * size);
    const g = image.getContext('2d');
    g.setTransform(size, 0, 0, size, BOX[0] * size, BOX[1] * size);
    if (view === 'back') paintBack(g, headOf(player), player?.ap); else paintFront(g, headOf(player), mood);
    if (cache.size >= LIMIT) cache.delete(cache.keys().next().value);
    cache.set(key, image);
  }
  ctx.save();
  ctx.translate(x, y);
  if (angle) ctx.rotate(angle);
  ctx.drawImage(image, -BOX[0] * unit, -BOX[1] * unit, BOX[2] * unit, BOX[3] * unit);
  ctx.restore();
}
