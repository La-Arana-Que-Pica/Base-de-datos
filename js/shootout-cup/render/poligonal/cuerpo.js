/**
 * Cuerpo poligonal 2D: extremidades y prendas en facetas planas sobre las articulaciones de siempre (en pantalla).
 * Luz única desde arriba a la izquierda, igual que en la cabeza. Sin degradados ni curvas.
 */
import { poly } from './cabeza.js';
import { garments, rgb, tone } from './datos.js';
import { luminance } from '../kit.js';

const LIGHT = [-0.55, -0.83];
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const xy = p => [p.x, p.y];
const seam = s => Math.min(0.9, 0.012 * s);

/** Medidas del cuerpo (metros) según el editor de PES: hombros, pecho, cintura, muslo, gemelo, brazo. */
export function buildOf(player) {
  const b = player?.ap?.body || [], g = i => (b[i] || 0) / 7;
  const bmi = (player?.weight || player?.wt || 75) / ((player?.height || player?.h || 180) / 100) ** 2;
  const fat = Math.max(-0.08, Math.min(0.14, (bmi - 23) * 0.028));
  return {
    shoulder: 1 + g(0) * 0.09, chest: 1 + g(1) * 0.08 + fat * 0.7, waist: 1 + g(2) * 0.12 + fat,
    thigh: 1 + g(3) * 0.14 + fat * 0.7, calf: 1 + g(4) * 0.14 + fat * 0.4, arm: 1 + g(5) * 0.14 + fat * 0.5,
  };
}

/**
 * Tramo de extremidad: silueta por secciones [t, ancho izq., ancho der.] con una arista interior.
 * El lado que mira a la luz queda claro y el otro oscuro; cada sección cambia apenas de tono.
 */
function limb(ctx, a, b, rows, colour, s, { ridge = -0.12, k = 0.1, from = 0 } = {}) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, nx = dy / len, ny = -dx / len;
  // (nx, ny) = costado «derecho» mirando de a hacia b.
  const side = nx * LIGHT[0] + ny * LIGHT[1];
  const at = (t, w) => [a.x + dx * t + nx * w * s, a.y + dy * t + ny * w * s];
  const points = rows.map(([t, l, r]) => ({ l: at(t, -l), r: at(t, r), m: at(t, ridge * (side > 0 ? -1 : 1) * (l + r) / 2) }));
  // Silueta entera debajo: tapa las costuras entre facetas sin tener que repasar cada una.
  poly(ctx, [...points.map(p => p.l), ...points.slice().reverse().map(p => p.r)], tone(colour, 0), seam(s));
  for (let i = 0; i < points.length - 1; i += 1) {
    const p = points[i], q = points[i + 1], w = 0, v = ((i + from) % 2 ? 0.035 : -0.025);
    if (s < FAR) { poly(ctx, [p.l, p.m, q.m, q.l], tone(colour, -side * k * 0.8), w); poly(ctx, [p.r, p.m, q.m, q.r], tone(colour, side * k * 0.8 + v * 0.4), w); continue; }
    poly(ctx, [p.l, p.m, q.l], tone(colour, -side * k + v), w);
    poly(ctx, [p.m, q.m, q.l], tone(colour, -side * k * 0.6 - v), w);
    poly(ctx, [p.r, p.m, q.r], tone(colour, side * k - v * 0.7), w);
    poly(ctx, [p.m, q.m, q.r], tone(colour, side * k * 0.6 + v), w);
  }
}

/** Pinta un diseño (coordenadas 0-100) sobre cualquier superficie `map(u, v)`; los lados largos se subdividen para seguir su forma. */
function paint(ctx, layers, map) {
  for (const [colour, ...shapes] of layers) {
    ctx.fillStyle = `#${colour}`;
    ctx.beginPath();
    for (const shape of shapes) {
      const n = shape.length;
      for (let i = 0; i < n; i += 2) {
        const x = shape[i], y = shape[i + 1], x2 = shape[(i + 2) % n], y2 = shape[(i + 3) % n], steps = Math.max(1, Math.ceil(Math.abs(y2 - y) / 22));
        for (let k = 0; k < steps; k += 1) { const p = map((x + (x2 - x) * k / steps) / 100, (y + (y2 - y) * k / steps) / 100); ctx[i || k ? 'lineTo' : 'moveTo'](p[0], p[1]); }
      }
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }
}
const veils = Array.from({ length: 111 }, (_, i) => { const k = (i - 60) / 100; return k > 0 ? `rgba(255,250,240,${k})` : `rgba(12,16,32,${-k})`; });
const veil = k => veils[Math.round(Math.max(-0.6, Math.min(0.5, k)) * 100) + 60];
const FAR = 110;                             // píxeles por metro: más chico que esto, cada tramo lleva dos planos en vez de cuatro

/** Tramo de extremidad vestido con el diseño real de la prenda. `flip` lo espeja (lado derecho); [v0, v1] = parte del diseño que se ve. */
function dressed(ctx, a, b, rows, art, s, { flip = false, k = 0.1, v = [0, 1], ridge = -0.12 } = {}) {
  const [base, ...layers] = art;
  if (!layers.length) { limb(ctx, a, b, rows, `#${base}`, s, { k, ridge }); return; }
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, nx = dy / len, ny = -dx / len, side = nx * LIGHT[0] + ny * LIGHT[1], t0 = rows[0][0], t1 = rows[rows.length - 1][0];
  const at = (t, w) => [a.x + dx * t + nx * w * s, a.y + dy * t + ny * w * s];
  const edge = (t) => { let i = 0; while (i < rows.length - 2 && t > rows[i + 1][0]) i += 1; const [p, l, r] = rows[i], [q, l2, r2] = rows[i + 1], f = Math.max(0, Math.min(1, (t - p) / (q - p || 1))); return [-(l + (l2 - l) * f), r + (r2 - r) * f]; };
  const outline = [...rows.map(([t, l]) => at(t, -l)), ...rows.slice().reverse().map(([t, , r]) => at(t, r))];
  poly(ctx, outline, `#${base}`, seam(s));
  ctx.save();
  ctx.beginPath(); outline.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1])); ctx.closePath(); ctx.clip();
  paint(ctx, layers, (u, y) => { const t = t0 + (y - v[0]) / (v[1] - v[0]) * (t1 - t0), [l, r] = edge(t), q = flip ? 1 - u : u; return at(t, l + (r - l) * q); });
  const points = rows.map(([t, l, r]) => ({ l: at(t, -l * 1.05), r: at(t, r * 1.05), m: at(t, ridge * (side > 0 ? -1 : 1) * (l + r) / 2) }));
  for (let i = 0; i < points.length - 1; i += 1) {
    const p = points[i], q = points[i + 1], j = i % 2 ? 0.03 : -0.02;
    if (s < FAR) { poly(ctx, [p.l, p.m, q.m, q.l], veil(-side * k * 0.8), 0); poly(ctx, [p.r, p.m, q.m, q.r], veil(side * k * 0.8), 0); continue; }
    poly(ctx, [p.l, p.m, q.l], veil(-side * k + j), 0); poly(ctx, [p.m, q.m, q.l], veil(-side * k * 0.6 - j), 0);
    poly(ctx, [p.r, p.m, q.r], veil(side * k - j * 0.7), 0); poly(ctx, [p.m, q.m, q.r], veil(side * k * 0.6 + j), 0);
  }
  ctx.restore();
}

function leg(ctx, hip, knee, foot, s, { kit, wear, skin, B, view, l }) {
  const T = B.thigh, C = B.calf, cut = 0.44;
  limb(ctx, mix(hip, knee, 0.3), knee, [[0, 0.078 * T, 0.078 * T], [0.6, 0.068 * T, 0.066 * T], [1, 0.052, 0.052]], skin, s);
  const top = mix(knee, foot, 0.13);
  limb(ctx, knee, top, [[0, 0.052, 0.052], [1, 0.05, 0.05]], tone(skin, -0.06), s);
  // Hueco de la rodilla (espalda) o rótula (frente).
  const kx = 0.03 * s, ky = 0.032 * s;
  poly(ctx, [[knee.x - kx, knee.y - ky * 0.2], [knee.x, knee.y - ky], [knee.x + kx, knee.y - ky * 0.1], [knee.x + kx * 0.4, knee.y + ky], [knee.x - kx * 0.5, knee.y + ky]], tone(skin, view === 'back' ? -0.16 : 0.1), 0);
  // Media: gemelo marcado y vuelta de color.
  const cl = l < 0 ? 0.066 : 0.058, cr = l < 0 ? 0.058 : 0.066, end = mix(foot, knee, 0.03);
  const sock = [[0, 0.056 * C, 0.056 * C], [0.32, cl * C, cr * C], [0.68, 0.05 * C, 0.05 * C], [1, 0.037, 0.037]], bands = wear?.s;
  if (bands) {                                // franjas y vuelta reales de la media
    let from = 0;
    dressed(ctx, top, end, sock, [bands[bands.length - 1][1], ...bands.slice(0, -1).map(([to, c]) => { const y = from; from = to; return [c, [-6, y ? y : -4, 106, y ? y : -4, 106, to, -6, to]]; })], s);
  } else limb(ctx, top, end, sock, kit.socks, s);
  if (!bands && kit.sockBand) limb(ctx, top, mix(top, end, 0.15), [[0, 0.058 * C, 0.058 * C], [1, 0.061 * C, 0.061 * C]], kit.sockBand, s);
  return cut;
}

const BOOTS = ['#1b1e26', '#e9ecef', '#e8542b', '#12b5a6', '#d6e23c', '#2a4fd0'];
function boot(ctx, knee, foot, s, view, l, seed) {
  const colour = BOOTS[seed % BOOTS.length], sole = luminance(colour) > 120 ? '#232733' : '#d9dde3';
  const dx = foot.x - knee.x, dy = foot.y - knee.y, len = Math.hypot(dx, dy) || 1, back = dy / len;
  // En el aire (talón arriba) se ve la suela; apoyado, el talón (de espaldas) o la puntera (de frente).
  const turn = Math.abs(dx / len) > 0.4 ? Math.atan2(-dx, dy) : 0, cs = Math.cos(turn), sn = Math.sin(turn);
  const X = (x, y) => [foot.x + (x * cs - y * sn) * s, foot.y + (x * sn + y * cs) * s], w = seam(s);
  if (back < (view === 'front' ? -0.4 : 0.35)) {
    const ux = dx / len, uy = dy / len, px = -uy, py = ux, U = (a, b) => [foot.x + (ux * a + px * b) * s, foot.y + (uy * a + py * b) * s];
    poly(ctx, [U(-0.04, -0.042), U(0.03, -0.05), U(0.15, -0.045), U(0.19, 0), U(0.15, 0.045), U(0.03, 0.05), U(-0.04, 0.042)], sole, w);
    poly(ctx, [U(-0.04, 0), U(0.19, 0), U(0.15, 0.045), U(0.03, 0.05), U(-0.04, 0.042)], tone(sole, -0.18), w);
    for (const [a, b] of [[0.01, -0.025], [0.01, 0.025], [0.09, -0.028], [0.09, 0.028], [0.145, 0]]) poly(ctx, [U(a - 0.013, b), U(a, b - 0.013), U(a + 0.013, b), U(a, b + 0.013)], colour, 0);
    return;
  }
  const lean = l * 0.022, drop = view === 'front' ? 0.038 : 0.02;
  poly(ctx, [X(-0.042, -0.055), X(0.042, -0.055), X(0.06 + lean, drop), X(0.045 + lean, drop + 0.024), X(-0.045 + lean, drop + 0.024), X(-0.06 + lean, drop)], colour, w);
  poly(ctx, [X(-0.042, -0.055), X(0.006, -0.055), X(0.01 + lean, drop), X(-0.06 + lean, drop)], tone(colour, 0.13), w);
  poly(ctx, [X(0.01, -0.02), X(0.042, -0.055), X(0.06 + lean, drop), X(0.01 + lean, drop)], tone(colour, -0.16), w);
  poly(ctx, [X(-0.06 + lean, drop), X(0.06 + lean, drop), X(0.045 + lean, drop + 0.024), X(-0.045 + lean, drop + 0.024)], sole, w);
}

function shorts(ctx, J, s, kit, B, wear) {
  const T = B.thigh, W = B.waist, art = wear?.p, c = art ? `#${art[0]}` : kit.shorts, w = seam(s), mid = mix(J.hiL, J.hiR, 0.5);
  const waistL = { x: J.hiL.x - (0.045 * W) * s, y: J.hiL.y - 0.1 * s }, waistR = { x: J.hiR.x + (0.045 * W) * s, y: J.hiR.y - 0.1 * s };
  for (const [hip, knee] of [[J.hiL, J.knL], [J.hiR, J.knR]]) {
    const rows = [[0, 0.1 * T, 0.1 * T], [0.5, 0.102 * T, 0.102 * T], [1, 0.108 * T, 0.108 * T]];
    if (art) { dressed(ctx, hip, mix(hip, knee, 0.6), rows, art, s, { k: 0.12, flip: hip === J.hiR, v: [0.3, 1] }); continue; }
    limb(ctx, hip, mix(hip, knee, 0.6), rows, c, s, { k: 0.12 });
    if (kit.shortsTrim) limb(ctx, mix(hip, knee, 0.555), mix(hip, knee, 0.6), [[0, 0.108 * T, 0.108 * T], [1, 0.109 * T, 0.109 * T]], kit.shortsTrim, s);
  }
  const L = [J.hiL.x - 0.1 * T * s, J.hiL.y + 0.02 * s], R = [J.hiR.x + 0.1 * T * s, J.hiR.y + 0.02 * s], F = [mid.x, mid.y + 0.13 * s];
  poly(ctx, [xy(waistL), xy(mix(waistL, waistR, 0.45)), L], tone(c, 0.13), w);
  poly(ctx, [xy(mix(waistL, waistR, 0.45)), F, L], tone(c, 0.05), w);
  poly(ctx, [xy(mix(waistL, waistR, 0.45)), xy(waistR), R], tone(c, -0.08), w);
  poly(ctx, [xy(mix(waistL, waistR, 0.45)), R, F], tone(c, -0.13), w);
}

/* ── Camiseta ── */
const fallbackArt = (kit, back) => {
  const base = kit.base.slice(1), a = kit.accent.slice(1), n = Math.max(2, kit.stripes || 3), out = [];
  if (kit.pattern === 'stripes') for (let i = 0; i < n; i += 1) { const w = 100 / (2 * n + 1), x = (2 * i + 1) * w; out.push([x, -2, x + w, -2, x + w, 102, x, 102]); }
  else if (kit.pattern === 'hoops') for (let i = 0; i < n; i += 1) { const h = 100 / (2 * n + 1), y = (2 * i + 1) * h; out.push([-2, y, 102, y, 102, y + h, -2, y + h]); }
  else if (kit.pattern === 'band') out.push([-2, 34, 102, 34, 102, 54, -2, 54]);
  else if (kit.pattern === 'halves') out.push(back ? [50, -2, 102, -2, 102, 102, 50, 102] : [-2, -2, 50, -2, 50, 102, -2, 102]);
  else if (kit.pattern === 'sash') { const d = (kit.sashDir || 1) * (back ? -1 : 1); const p = [-5, 0, 24, 0, 105, 100, 76, 100]; out.push(d > 0 ? p : p.map((v, i) => (i % 2 ? v : 100 - v))); }
  return [base, [a, ...out]];
};

const DIGITS = {
  0: [[[.25, 0], [.75, 0], [1, .25], [1, 1.35], [.75, 1.6], [.25, 1.6], [0, 1.35], [0, .25], [.25, 0], [.75, 0]]],
  1: [[[.2, .3], [.58, 0], [.58, 1.75]]],
  2: [[[0, .3], [.25, 0], [.75, 0], [1, .25], [1, .62], [.02, 1.6], [1.1, 1.6]]],
  3: [[[0, 0], [.75, 0], [1, .25], [1, .55], [.75, .78], [1, 1], [1, 1.35], [.75, 1.6], [0, 1.6]], [[.3, .78], [.8, .78]]],
  4: [[[.8, 1.75], [.8, 0], [.62, 0], [0, 1.1], [1.12, 1.1]]],
  5: [[[1, 0], [.05, 0], [.05, .68], [.75, .68], [1, .92], [1, 1.35], [.75, 1.6], [0, 1.6]]],
  6: [[[1, 0], [.25, 0], [0, .25], [0, 1.35], [.25, 1.6], [.75, 1.6], [1, 1.35], [1, .95], [.75, .72], [.05, .72]]],
  7: [[[-.1, 0], [1, 0], [.38, 1.75]]],
  8: [[[.25, 0], [.75, 0], [1, .22], [1, .55], [.75, .78], [.25, .78], [0, .55], [0, .22], [.25, 0], [.75, 0]], [[.25, .78], [0, 1], [0, 1.38], [.25, 1.6], [.75, 1.6], [1, 1.38], [1, 1], [.75, .78]]],
  9: [[[0, 1.6], [.75, 1.6], [1, 1.35], [1, .25], [.75, 0], [.25, 0], [0, .25], [0, .65], [.25, .88], [.95, .88]]],
};

/** Dorsal de trazos achaflanados, centrado en (0, 0), de alto `h`. */
export function drawNumber(ctx, number, h, colour, outline) {
  const text = String(number).slice(0, 2), u = h / 1.9, w = u * (text.length > 1 ? 0.78 : 0.95), gap = u * 0.46, total = text.length * w + (text.length - 1) * gap;
  ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.miterLimit = 3;
  for (const [c, line] of [[outline, u * 0.46], [colour, u * 0.3]]) {
    if (!c) continue;
    ctx.strokeStyle = c; ctx.lineWidth = line;
    ctx.beginPath();
    [...text].forEach((d, i) => {
      const x0 = -total / 2 + i * (w + gap);
      for (const path of DIGITS[d] || []) path.forEach(([x, y], n) => ctx[n ? 'lineTo' : 'moveTo'](x0 + x * w, (y - 0.8) * u));
    });
    ctx.stroke();
  }
}

const prints = new Map();
/** Nombre y dorsal estampados una sola vez por jugador y tamaño (el texto es lo más caro de cada cuadro). */
function shirtPrint(name, number, s, max, [ink, edge], [nameInk, nameEdge], ctx) {
  const m = ctx.getTransform ? ctx.getTransform() : { a: 1, b: 0 }, px = Math.ceil(0.5 * s * Math.hypot(m.a, m.b) * 1.1 / 8) * 8;
  const key = `${name}|${number}|${ink}|${edge}|${nameInk}|${nameEdge}|${px}`;
  let image = prints.get(key);
  if (image) return image;
  image = document.createElement('canvas'); image.width = image.height = px;
  const g = image.getContext('2d'), k = px / 0.5;
  g.translate(px / 2, px / 2);
  if (name) {
    g.font = `800 ${(0.066 * k).toFixed(1)}px "Barlow Condensed", "Arial Narrow", "Segoe UI", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 0.012 * k; g.strokeStyle = nameEdge;
    const limit = Math.min(0.46 * k, max * k / s), y = -0.115 * k;
    g.strokeText(name, 0, y, limit); g.fillStyle = nameInk; g.fillText(name, 0, y, limit);
  }
  if (number) { g.translate(0, 0.1 * k); drawNumber(g, number, 0.25 * k, ink, edge); }
  if (prints.size > 40) prints.delete(prints.keys().next().value);
  prints.set(key, image);
  return image;
}

const apart = (a, b) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
/** Tinta y contorno que se leen sobre la camiseta: respeta los colores reales salvo que se confundan con la tela. */
function legible(ink, edge, cloth) {
  const contrast = luminance(cloth) > 135 ? '#161b28' : '#f4f5f7';
  if (apart(ink, cloth) > 75) return [ink, edge && Math.abs(luminance(edge) - luminance(ink)) > 90 ? edge : luminance(ink) > 135 ? '#1b2130' : '#f4f5f7'];
  return edge && apart(edge, cloth) > 75 ? [ink, edge] : [contrast, cloth];
}

const NAPE = -0.15;                          // borde de la camiseta en la nuca, en fracción del torso
function torso(ctx, J, s, { kit, wear, B, view, number, name }) {
  const back = view === 'back';
  const mS = mix(J.shL, J.shR, 0.5), mH = mix(J.hiL, J.hiR, 0.5);
  const ax = mH.x - mS.x, ay = mH.y - mS.y, h = Math.hypot(ax, ay) || 1, dn = [ax / h, ay / h];
  let rx = J.shR.x - J.shL.x, ry = J.shR.y - J.shL.y;
  const half = Math.hypot(rx, ry) / 2 || 1; rx /= half * 2; ry /= half * 2;
  const top = half * B.shoulder + 0.012 * s, hip = (Math.hypot(J.hiR.x - J.hiL.x, J.hiR.y - J.hiL.y) / 2) * 0.95 + 0.068 * s * B.waist;
  // Filas: [v, media anchura]. La cintura se angosta y el ruedo cae suelto.
  // De espaldas el trapecio sube en pendiente desde el hombro hasta la nuca.
  const yoke = back ? [[NAPE, 0.076 * s], [-0.115, top * 0.62], [-0.075, top * 0.9], [0.025, top]] : [[-0.1, top * 0.42], [-0.035, top * 0.84], [0.05, top]], v0 = back ? NAPE : -0.075;
  const rows = [...yoke, [0.2, top * 0.93 * B.chest], [0.5, (top * 0.42 + hip * 0.5) * B.chest], [0.8, hip * 0.99], [1.05, hip * 1.07]];
  const width = v => { let i = 0; while (i < rows.length - 2 && v > rows[i + 1][0]) i += 1; const [a, wa] = rows[i], [b, wb] = rows[i + 1]; return wa + (wb - wa) * Math.max(0, Math.min(1, (v - a) / (b - a))); };
  const M = (u, v) => { const w = width(v), k = (u - 0.5) * 2 * w; return [mS.x + ax * v + rx * k, mS.y + ay * v + ry * k]; };
  const outline = [...rows.map(([v]) => M(0, v)), ...rows.slice().reverse().map(([v]) => M(1, v))];
  const [base, ...layers] = (back ? wear?.b : wear?.f) || fallbackArt(kit, back);
  poly(ctx, outline, `#${base}`, seam(s));
  ctx.save();
  ctx.beginPath(); outline.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1])); ctx.closePath(); ctx.clip();
  paint(ctx, layers, (u, y) => M(u, v0 + y * (1.055 - v0)));
  // Facetas: planos de luz y sombra por encima del diseño real.
  const U = [0, 0.26, 0.54, 0.8, 1], V = [v0, 0.2, 0.5, 0.78, 1.06], light = luminance(`#${base}`);
  const kL = light < 60 ? 1.5 : 1, kD = light > 200 ? 0.75 : 1;
  const grid = V.map((v, j) => U.map((u, i) => M(i && i < 4 ? u + (j % 2 ? 0.05 : -0.03) : u, v + (i % 2 ? 0.05 : 0))));
  const face = [[0.12, 0.16, 0.05, -0.02, -0.05, -0.1, -0.15, -0.21], [0.08, 0.02, 0.1, 0.03, -0.02, -0.07, -0.12, -0.2], [0.02, 0.09, -0.02, 0.05, -0.08, -0.03, -0.2, -0.14], [0.05, -0.04, 0.03, -0.06, -0.05, -0.12, -0.16, -0.24]];
  for (let j = 0; j < 4; j += 1) for (let i = 0; i < 4; i += 1) {
    const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i], d = grid[j + 1][i + 1], tris = (i + j) % 2 ? [[a, b, c], [b, d, c]] : [[a, b, d], [a, d, c]];
    tris.forEach((t, n) => { const k = face[j][i * 2 + n]; poly(ctx, t, veil(k * (k > 0 ? kL : kD)), 0); });
  }
  ctx.restore();

  // Nombre y dorsal, alineados con el torso.
  const angle = Math.atan2(ry, rx) * 0.5 + Math.atan2(-dn[0], dn[1]) * 0.5, lum = luminance(`#${base}`);
  const cloth = `#${base}`, ink = kit.numColor || (lum > 150 ? '#111827' : '#ffffff'), edge = kit.numOutline || null;
  if (back) {
    const print = shirtPrint(name && s > 40 ? name.slice(0, 15) : '', number, s, width(0.1) * 1.5, legible(ink, edge, cloth), legible(kit.nameColor || ink, edge, cloth), ctx), c = [mS.x + dn[0] * 0.163 * s, mS.y + dn[1] * 0.163 * s];
    // El estampado sigue el plano de la espalda: se inclina con los hombros y la columna, y se angosta si el torso gira.
    const turn = Math.max(0.82, Math.min(1.04, half / (0.205 * s)));
    ctx.save(); ctx.transform(rx * turn, ry * turn, dn[0], dn[1], c[0], c[1]); ctx.drawImage(print, -0.25 * s, -0.25 * s, 0.5 * s, 0.5 * s); ctx.restore();
  } else if (number) {
    const c = M(0.5, 0.36); ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(angle); drawNumber(ctx, number, 0.12 * s, ...legible(ink, edge, cloth)); ctx.restore();
  }
  return { M, dn };
}

/**
 * Cuello del pateador: une el plano de los hombros con la base del cráneo tal como quedó girada la cabeza,
 * así no se corta ni se corre en ninguna pose. Va debajo de la camiseta y de la cabeza.
 */
function napeOf(ctx, J, s, skin, angle) {
  const mS = mix(J.shL, J.shR, 0.5), hx = J.head.x, hy = J.head.y - 0.012 * s, cs = Math.cos(angle), sn = Math.sin(angle), w = seam(s);
  const H = (x, y) => [hx + (x * cs - y * sn) * s, hy + (x * sn + y * cs) * s];
  let rx = J.shR.x - J.shL.x, ry = J.shR.y - J.shL.y; const l = Math.hypot(rx, ry) || 1; rx /= l; ry /= l;
  const c = mix(mS, J.neck, 0.6), S = (x, y) => [c.x + (rx * x - ry * y) * s, c.y + (ry * x + rx * y) * s];
  const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const tl = H(-0.057, 0.07), tr = H(0.057, 0.07), bl = S(-0.09, 0.03), br = S(0.09, 0.03);
  const inward = (p, q, k) => { const m = between(p, q, 0.55); return [m[0] + rx * k * s, m[1] + ry * k * s]; };
  const ml = inward(tl, bl, 0.009), mr = inward(tr, br, -0.009), t1 = H(-0.016, 0.07), t2 = H(0.022, 0.07), b1 = S(-0.02, 0.03), b2 = S(0.03, 0.03);
  poly(ctx, [tl, tr, mr, br, bl, ml], tone(skin, -0.1), w);
  poly(ctx, [tl, t1, ml], tone(skin, 0.02), 0); poly(ctx, [t1, b1, bl, ml], tone(skin, -0.04), 0);
  poly(ctx, [t2, tr, mr], tone(skin, -0.2), 0); poly(ctx, [t2, mr, br, b2], tone(skin, -0.25), 0);
}

/** Cuello de la prenda visto de atrás: una tira que abraza la nuca, más alta en el centro. */
function collarBack(ctx, M, s, colour, trim) {
  const at = (u, v, up) => { const p = M(0.5, v), q = M(1, v), h = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0] + (q[0] - p[0]) / h * u * s, p[1] + (q[1] - p[1]) / h * u * s - up * s]; };
  const top = [at(-0.078, NAPE, -0.012), at(-0.04, NAPE, 0.004), at(0, NAPE, 0.009), at(0.04, NAPE, 0.004), at(0.078, NAPE, -0.012)], low = [at(-0.09, NAPE, -0.032), at(-0.045, NAPE, -0.02), at(0, NAPE, -0.015), at(0.045, NAPE, -0.02), at(0.09, NAPE, -0.032)];
  poly(ctx, [...top, ...low.slice().reverse()], colour, seam(s));
  [0.12, 0.04, -0.08, -0.18].forEach((k, i) => poly(ctx, [top[i], top[i + 1], low[i + 1], low[i]], tone(colour, k), 0));
  if (trim) low.slice(0, -1).forEach((p, i) => { const q = low[i + 1], up = (a, b) => [a[0] + (b[0] - a[0]) * 0.36, a[1] + (b[1] - a[1]) * 0.36]; poly(ctx, [p, q, up(q, top[i + 1]), up(p, top[i])], tone(trim, [0.1, 0.03, -0.06, -0.14][i]), 0); });
}

function neck(ctx, J, s, skin, kit, view, wear) {
  const a = mix(J.neck, J.head, -0.02), b = mix(J.neck, J.head, 0.62);
  limb(ctx, a, b, [[0, 0.068, 0.068], [0.45, 0.057, 0.057], [1, 0.054, 0.054]], tone(skin, view === 'back' ? -0.04 : -0.16), s);
  // Cuello de la camiseta: tira de dos planos.
  const dx = J.head.x - J.neck.x, dy = J.head.y - J.neck.y, len = Math.hypot(dx, dy) || 1, u = [dx / len, dy / len], n = [-u[1], u[0]];
  const at = (x, y) => [J.neck.x + (n[0] * x - u[0] * y) * s, J.neck.y + (n[1] * x - u[1] * y) * s], c = wear ? `#${wear.c[0]}` : kit.sleeves || kit.base, trim = wear?.c[1];
  const dip = view === 'front' ? 0.06 : 0.02;
  if (view === 'front') poly(ctx, [at(-0.062, -0.02), at(0.062, -0.02), at(0, dip)], tone(skin, -0.1), seam(s));
  poly(ctx, [at(-0.075, -0.018), at(0, dip - 0.022), at(0, dip + 0.012), at(-0.03, dip * 0.6 + 0.034), at(-0.088, 0.03)], tone(c, 0.1), seam(s));
  poly(ctx, [at(0.075, -0.018), at(0, dip - 0.022), at(0, dip + 0.012), at(0.03, dip * 0.6 + 0.034), at(0.088, 0.03)], tone(c, -0.14), seam(s));
  if (trim) for (const l of [-1, 1]) poly(ctx, [at(l * 0.088, 0.03), at(l * 0.03, dip * 0.6 + 0.034), at(0, dip + 0.012), at(0, dip + 0.001), at(l * 0.032, dip * 0.6 + 0.022), at(l * 0.085, 0.017)], tone(`#${trim}`, l < 0 ? 0.05 : -0.12), 0);
}

function hand(ctx, el, ha, s, skin, open) {
  const dx = ha.x - el.x, dy = ha.y - el.y, len = Math.hypot(dx, dy) || 1, u = [dx / len, dy / len], n = [-u[1], u[0]], w = seam(s);
  const at = (a, b) => [ha.x + (u[0] * a + n[0] * b) * s, ha.y + (u[1] * a + n[1] * b) * s];
  if (open) {
    poly(ctx, [at(-0.035, -0.03), at(0.03, -0.04), at(0.1, -0.022), at(0.105, 0.012), at(0.03, 0.036), at(-0.035, 0.03)], tone(skin, 0.05), w);
    poly(ctx, [at(-0.035, 0.03), at(0.03, 0.036), at(0.105, 0.012), at(0, 0)], tone(skin, -0.12), w);
    poly(ctx, [at(-0.01, -0.03), at(0.03, -0.068), at(0.05, -0.055), at(0.03, -0.03)], tone(skin, -0.02), w);
    return;
  }
  poly(ctx, [at(-0.035, -0.03), at(0.005, -0.046), at(0.05, -0.036), at(0.058, 0.02), at(0.02, 0.044), at(-0.035, 0.03)], tone(skin, 0.04), w);
  poly(ctx, [at(-0.035, 0.03), at(0.02, 0.044), at(0.058, 0.02), at(0.005, -0.004)], tone(skin, -0.14), w);
}

function glove(ctx, el, ha, s, colour, cuff, l) {
  const dx = ha.x - el.x, dy = ha.y - el.y, len = Math.hypot(dx, dy) || 1, u = [dx / len, dy / len], n = [-u[1] * l, u[0] * l], w = seam(s);
  const at = (a, b) => [ha.x + (u[0] * a + n[0] * b) * s, ha.y + (u[1] * a + n[1] * b) * s];
  poly(ctx, [at(-0.12, -0.05), at(-0.05, -0.058), at(-0.05, 0.058), at(-0.12, 0.05)], cuff, w);
  poly(ctx, [at(-0.05, -0.062), at(0.03, -0.075), at(0.05, 0.062), at(-0.05, 0.062)], colour, w);
  poly(ctx, [at(-0.05, 0.062), at(-0.01, 0), at(0.05, 0.062)], tone(colour, -0.16), w);
  for (let i = 0; i < 4; i += 1) {           // dedos
    const b = -0.056 + i * 0.036, long = [0.12, 0.142, 0.138, 0.112][i];
    poly(ctx, [at(0.02, b - 0.017), at(long - 0.02, b - 0.018), at(long, b), at(long - 0.02, b + 0.017), at(0.02, b + 0.017)], tone(colour, i % 2 ? -0.09 : 0.06), w);
  }
  poly(ctx, [at(-0.03, 0.055), at(0.02, 0.1), at(0.055, 0.1), at(0.05, 0.075), at(0.02, 0.045)], tone(colour, -0.05), w);
  poly(ctx, [at(-0.03, -0.035), at(0.015, -0.045), at(0.02, 0.03), at(-0.03, 0.03)], cuff, 0);
}

function upperArm(ctx, sh, el, s, { kit, wear, skin, B, long, view }, l = -1) {
  const A = B.arm, art = wear?.m, c = art ? `#${art[0]}` : kit.sleeves || kit.base;
  if (view === 'back') {                      // deltoide: nace debajo de la espalda y acompaña al brazo, sin escalón en la costura
    const dx = el.x - sh.x, dy = el.y - sh.y, len = Math.hypot(dx, dy) || 1, r = 0.055 * A * s;
    poly(ctx, [0, 1, 2, 3, 4, 5, 6].map(i => { const a = Math.atan2(dy, dx) + Math.PI / 2 + i * Math.PI / 6; return [sh.x + dx / len * 0.03 * s + Math.cos(a) * r, sh.y + dy / len * 0.03 * s + Math.sin(a) * r]; }), tone(c, 0.05), seam(s));
  }
  if (!long) limb(ctx, mix(sh, el, 0.4), el, [[0, 0.05 * A, 0.05 * A], [0.5, 0.05 * A, 0.048 * A], [1, 0.038, 0.038]], skin, s);
  const end = long ? 1 : 0.74;
  const rows = long ? [[-0.1, 0.036, 0.036], [0.12, 0.056 * A, 0.056 * A], [0.6, 0.058 * A, 0.058 * A], [1, 0.05, 0.05]] : [view === 'back' ? [0.04, 0.054 * A, 0.054 * A] : [-0.1, 0.036, 0.036], [0.12, 0.056 * A, 0.056 * A], [0.55, 0.062 * A, 0.062 * A], [1, 0.066 * A, 0.066 * A]];
  if (art) { dressed(ctx, sh, mix(sh, el, end), rows, art, s, { k: 0.12, flip: l > 0, v: long ? [0, 0.86] : [0, 1] }); return; }
  limb(ctx, sh, mix(sh, el, end), rows, c, s, { k: 0.12 });
  if (!long && kit.accent && kit.accent !== c) limb(ctx, mix(sh, el, end - 0.07), mix(sh, el, end), [[0, 0.0665 * A, 0.0665 * A], [1, 0.067 * A, 0.067 * A]], kit.accent, s);
}
function foreArm(ctx, el, ha, s, { kit, wear, skin, B, long }, l = -1) {
  const A = B.arm, art = long && wear?.n, c = long ? kit.sleeves || kit.base : skin;
  const rows = [[-0.06, 0.03, 0.03], [0.08, (long ? 0.05 : 0.04) * A, (long ? 0.05 : 0.04) * A], [0.35, (long ? 0.05 : 0.045) * A, (long ? 0.05 : 0.043) * A], [1, long ? 0.037 : 0.028, long ? 0.037 : 0.028]];
  if (art) dressed(ctx, el, ha, rows, art, s, { flip: l > 0 }); else limb(ctx, el, ha, rows, c, s, { from: 1 });
}

/** Sombra en el piso: polígono achatado de ocho lados. */
export function groundShadow(ctx, p, width, alpha) {
  const w = width * p.s, h = width * 0.19 * p.s;
  ctx.fillStyle = `rgba(10,20,22,${alpha})`;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) { const a = (i + 0.5) * Math.PI / 4; ctx[i ? 'lineTo' : 'moveTo'](p.x + Math.cos(a) * w, p.y + Math.sin(a) * h); }
  ctx.closePath(); ctx.fill();
}

/**
 * Dibuja el jugador completo. `head(ctx)` pinta la cabeza en su lugar del orden de capas.
 * view: 'back' (pateador) o 'front' (arquero).
 */
export function drawBody(ctx, J, s, { player, kit, view, number, name, gloveColor, long, skin, head, openHands = false, headAngle = 0 }) {
  const wear = garments(kit), B = buildOf(player), o = { kit, wear, skin, B, view, long }, seed = Number(String(player?.id ?? 0).slice(-3)) || 0;
  const legs = [[J.hiL, J.knL, J.ftL, -1], [J.hiR, J.knR, J.ftR, 1]];
  for (const [a, b, c, l] of legs) {
    const kneeling = Math.abs(c.y - b.y) < 0.2 * s && Math.abs(a.y - b.y) > 0.25 * s && b.y > a.y;   // de rodillas: la pierna se va hacia el fondo
    if (kneeling) { limb(ctx, mix(a, b, 0.3), b, [[0, 0.078 * B.thigh, 0.078 * B.thigh], [1, 0.06, 0.06]], skin, s); limb(ctx, b, { x: c.x, y: c.y + 0.03 * s }, [[-0.3, 0.05, 0.05], [0.5, 0.066, 0.066], [1, 0.05, 0.05]], wear ? `#${wear.s[wear.s.length - 1][1]}` : kit.socks, s); boot(ctx, { x: c.x, y: c.y - s }, { x: c.x, y: c.y + 0.03 * s }, s, 'back', l, seed); } else {
      const up = c.y < b.y - 0.02 * s;
      if (up && view === 'back') { boot(ctx, b, c, s, view, l, seed); leg(ctx, a, b, c, s, { ...o, l }); } else { leg(ctx, a, b, c, s, { ...o, l }); boot(ctx, b, c, s, view, l, seed); }
    }
  }
  const arms = [[J.shL, J.elL, J.haL, -1], [J.shR, J.elR, J.haR, 1]];
  const x0 = Math.min(J.shL.x, J.hiL.x) + 0.05 * s, x1 = Math.max(J.shR.x, J.hiR.x) - 0.05 * s, shY = (J.shL.y + J.shR.y) / 2;
  // De espaldas: la mano que cruza por delante del pecho queda tapada por el cuerpo.
  const ahead = ([, , h]) => view === 'back' && h.x > x0 && h.x < x1 && h.y > shY - 0.16 * s && h.y < J.hip.y - 0.12 * s;
  const lower = ([, e, h, l]) => { foreArm(ctx, e, h, s, o, l); if (gloveColor) glove(ctx, e, h, s, gloveColor, tone(gloveColor, -0.45), l); else hand(ctx, e, h, s, skin, openHands); };
  const drawn = arms.filter(ahead);
  drawn.forEach(lower);
  shorts(ctx, J, s, kit, B, wear);
  if (view === 'front') neck(ctx, J, s, skin, kit, view, wear);
  else { napeOf(ctx, J, s, skin, headAngle); for (const a of arms) upperArm(ctx, a[0], a[1], s, o, a[3]); }
  const { M } = torso(ctx, J, s, { kit, wear, B, view, number, name });
  if (view === 'front') neck(ctx, J, s, skin, kit, view, wear); else collarBack(ctx, M, s, wear ? `#${wear.c[0]}` : kit.sleeves || kit.base, wear?.c[1] && `#${wear.c[1]}`);
  const over = arms.some(([, , h]) => h.y < shY - 0.1 * s && Math.hypot(h.x - J.head.x, h.y - J.head.y) < 0.24 * s);
  if (!gloveColor && over && view === 'back') { head(ctx); for (const a of arms) if (!drawn.includes(a)) lower(a); return; }
  if (view === 'front') for (const a of arms) upperArm(ctx, a[0], a[1], s, o, a[3]);
  if (view === 'back') { for (const a of arms) if (!drawn.includes(a)) lower(a); head(ctx); } else { head(ctx); for (const a of arms) lower(a); }
}
