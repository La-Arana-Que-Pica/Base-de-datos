/**
 * Datos del estilo poligonal: cabezas y camisetas de facetas por equipo
 * (assets/penales/poligonal/<equipo>.json, de Herramientas/Generadores/penales_poligonal.py).
 * Se bajan sólo los dos equipos del partido y nunca se los espera: mientras tanto —o si un jugador no tiene
 * miniface— la cabeza se arma con la misma malla y los datos de apariencia de la base (o el `look` del generador).
 */
import { lookOf } from '../cartoon/look.js';
import { CARA, MEDIA, NOMBRES, PELO } from './malla.js';

const BASE = '/assets/penales/poligonal/';
export const IX = Object.freeze(Object.fromEntries(NOMBRES.map((n, i) => [n, i])));
export const ARCO = 11;                       // vértices del contorno del pelo
const LIGHT = [-0.55, -0.83];                 // luz única: desde arriba a la izquierda

const heads = new Map();                      // jugador → cabeza lista para dibujar
const kits = new Map();                       // equipo:prenda → polígonos
const requests = new Map();
const generic = new WeakMap();
let revision = 0;

export const dataRevision = () => revision;

const rgbCache = new Map();
export function rgb(hex) {
  let c = rgbCache.get(hex);
  if (!c) { const n = parseInt(hex.slice(1), 16); c = [n >> 16, (n >> 8) & 255, n & 255]; rgbCache.set(hex, c); }
  return c;
}
const toneCache = new Map();                  // color → tonos ya calculados (se piden miles por cuadro)
/** Tono de faceta: k > 0 aclara hacia un blanco cálido, k < 0 oscurece hacia un azul noche. */
export function tone(hex, k) {
  const step = Math.max(-50, Math.min(50, Math.round(k * 50)));
  let row = toneCache.get(hex);
  if (!row) { if (toneCache.size > 600) toneCache.clear(); row = new Array(101); toneCache.set(hex, row); }
  let c = row[step + 50];
  if (!c) {
    const to = step > 0 ? [255, 246, 232] : [10, 14, 26], t = Math.abs(step) / 50;
    c = `#${rgb(hex).map((v, i) => Math.round(v + (to[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
    row[step + 50] = c;
  }
  return c;
}
export function blend(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

// Facetas vecinas (comparten un lado): sirven para apagar una mancha aislada de la foto sin borrar una barba.
const NEXT = CARA.map((t, i) => CARA.map((o, j) => (i !== j && t.filter(v => o.includes(v)).length === 2 ? j : -1)).filter(j => j >= 0));
const light = hex => { const c = rgb(hex); return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; };
const average = list => `#${[0, 1, 2].map(k => Math.round(list.reduce((n, c) => n + rgb(c)[k], 0) / list.length).toString(16).padStart(2, '0')).join('')}`;
function calm(colours, shaved) {
  return colours.map((c, i) => {
    const around = average(NEXT[i].map(j => colours[j])), gap = light(around) - light(c);
    if (shaved && gap > 7) return blend(c, around, 0.9);        // sin barba, una faceta oscura suelta es una sombra de la foto
    return Math.abs(gap) > 14 ? blend(c, around, 0.62) : c;
  });
}
/** Un mechón del mismo color que la piel no se lee como pelo: lo acerca al color real del cabello. */
function separate(hair, skin, hairTone) {
  const a = rgb(skin);
  return hair.map(c => { const b = rgb(c), gap = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); return gap < 62 ? blend(c, hairTone, 0.7) : c; });
}

function decode(raw) {
  const palette = raw.p.match(/.{6}/g).map(c => `#${c}`), colour = i => palette[raw.t.charCodeAt(i) - 97];
  const points = [];
  for (let i = 0; i < raw.v.length; i += 2) points.push([raw.v[i] / 100, raw.v[i + 1] / 100]);
  return {
    v: points,
    face: calm(CARA.map((_, i) => colour(i)), !raw.m), real: true,
    hair: raw.t.length > CARA.length ? separate(PELO.map((_, i) => colour(CARA.length + i)), `#${raw.s}`, `#${raw.h}`) : null,
    skin: `#${raw.s}`, hairTone: `#${raw.h}`,
    eyes: [[raw.e[0] / 100, raw.e[1] / 100], [raw.e[2] / 100, raw.e[3] / 100]], iris: '#2b1c14',
    mouth: { teeth: raw.b[0], c: `#${raw.b[1]}` },
    ears: raw.o.map(o => o && [o[0] / 100, `#${o[1]}`]),
    brows: raw.c ? raw.c.map(c => ({ p: [0, 3, 6, 9].map(i => [c[i] / 100, c[i + 1] / 100, c[i + 2] / 100]), c: `#${c[12]}` })) : null,
    beard: raw.m ? { moustache: raw.m[0] / 100, chin: raw.m[1] / 100, jaw: raw.m[2] / 100, side: raw.m[3] / 100, c: `#${raw.m[4]}` } : null,
    nape: raw.k ? { low: raw.k.slice(0, 5).map(n => n / 100), skin: [...raw.k[5]].map(c => (c.charCodeAt(0) - 97) / 20), light: [...raw.k[6]].map(c => (c.charCodeAt(0) - 97) / 50) } : null,
    locks: raw.d ? raw.d.map(n => n / 100) : null,
    long: raw.l && raw.l.every(side => side[3] && side[2]) ? raw.l.map(side => side.map(f => f && [f[0] / 100, `#${f[1]}`])) : null,
  };
}

/** Pide los datos de los equipos (en segundo plano). */
export function preloadTeams(ids, fetchImpl = globalThis.fetch?.bind(globalThis)) {
  return Promise.all((ids || []).filter(Boolean).map((id) => {
    const key = String(id);
    if (!requests.has(key)) {
      requests.set(key, fetchImpl(`${BASE}${encodeURIComponent(key)}.json`).then(r => (r.ok ? r.json() : null)).then((data) => {
        if (!data || data.v > 3) return;
        for (const [player, raw] of Object.entries(data.h || {})) heads.set(player, decode(raw));
        for (const [name, art] of Object.entries(data.k || {})) kits.set(`${key}:${name}`, art);
        revision += 1;
      }).catch(() => { requests.delete(key); }));
    }
    return requests.get(key);
  }));
}

/**
 * Prendas de un uniforme (el identificador real, `art`, es «equipo-prenda»): b espalda, f frente, m manga, n antebrazo,
 * p pantalón, c colores del cuello y s franjas de las medias. Null mientras no llegaron los datos.
 */
export function garments(kit) {
  const [team, piece] = String(kit?.art || '').split('-');
  return team && piece ? kits.get(`${team}:${piece}`) || null : null;
}

const jitter = i => (((i * 37) % 11) - 5) / 5;
const centre = (points, t) => [(points[t[0]][0] + points[t[1]][0] + points[t[2]][0]) / 3, (points[t[0]][1] + points[t[1]][1] + points[t[2]][1]) / 3];
const lit = (c, k, i) => (c[0] * LIGHT[0] + (c[1] - 0.2) * LIGHT[1]) * k + jitter(i) * 0.025;

/** Cabeza armada con la apariencia de la base sobre la malla media. */
function build(player) {
  const look = lookOf(player), ap = player?.ap || {}, style = look.hairStyle;
  const v = [];
  for (let i = 0; i < MEDIA.length; i += 2) v.push([MEDIA[i] / 100, MEDIA[i + 1] / 100]);
  const jaw = 0.9 + look.head.jaw * 0.2;
  for (const n of ['J1L', 'J1R', 'J2L', 'J2R', 'ChL', 'ChR']) v[IX[n]] = [v[IX[n]][0] * jaw, v[IX[n]][1]];
  const kind = style.kind, bald = kind === 'bald';
  const volume = { buzz: 0.05, short: 0.2, medium: 0.32, long: 0.3, mohawk: 0.12, curly: 0.38, afro: 0.6, dreads: 0.34, braids: 0.16 }[kind] ?? 0.2;
  for (let i = 0; i < ARCO; i += 1) {
    const L = v[IX[`L${i}`]], r = Math.hypot(...L) || 1, u = [L[0] / r, L[1] / r], side = Math.abs(i - 5) / 5;
    let add = volume * (kind === 'afro' ? 1 : 1 - side * 0.55);
    if (kind === 'mohawk') add = side < 0.35 ? 0.42 : 0.04;
    if (['curly', 'afro', 'dreads'].includes(kind)) add *= i % 2 ? 1.12 : 0.92;
    v[IX[`A${i}`]] = [u[0] * (r + add), u[1] * (r + add)];
    v[IX[`M${i}`]] = [u[0] * (r + add * (i % 2 ? 0.62 : 0.42)), u[1] * (r + add * (i % 2 ? 0.62 : 0.42))];
  }
  const density = look.beard.density, beard = look.beard.kind;
  const beardLine = { none: 9, stubble: 0.78, goatee: 0.98, chin: 1.2, strap: 0.9, full: 0.7 }[beard] ?? 9;
  const face = CARA.map((t, i) => {
    const c = centre(v, t);
    const narrow = ['goatee', 'chin'].includes(beard) && Math.abs(c[0]) > 0.36;
    const hairy = (c[1] > beardLine && !narrow) || (look.beard.must && c[1] > 0.66 && c[1] < 0.98 && Math.abs(c[0]) < 0.42);
    return tone(hairy ? blend(look.skin, look.beardColor, beard === 'stubble' ? 0.34 : 0.45 + density * 0.4) : look.skin, lit(c, 0.12, i));
  });
  const faded = kind === 'buzz' ? blend(look.hair, look.skin, 0.4) : look.hair;
  const hair = bald ? null : PELO.map((t, i) => {
    const c = centre(v, t), low = style.sides <= 0 || kind === 'mohawk' ? Math.abs(c[0]) > 0.62 : false;
    return tone(low ? blend(look.hair, look.skin, 0.35) : faded, lit(c, 0.16, i) * 1.2);
  });
  const reach = (style.back >= 3 || (ap.hl ?? 0) >= 4 || kind === 'long') && !bald ? [0.98, 1.06, 1.06, 1.02] : null;
  const brow = l => [[l * 0.18, -0.24, 0.05], [l * 0.36, -0.3, 0.06], [l * 0.55, -0.31, 0.05], [l * 0.74, -0.24, 0.03]];
  return {
    v, face, hair, skin: look.skin, hairTone: look.hair, iris: look.eyes, eyes: [[-0.44, 0], [0.44, 0]],
    mouth: { teeth: 0, c: blend(look.skin, '#a8433f', 0.4) },
    ears: reach ? [0, 0] : [-1, 1].map(() => [1.06, tone(look.skin, -0.08)]),
    brows: [-1, 1].map(l => ({ c: look.brow, p: l < 0 ? brow(l).reverse() : brow(l) })),
    long: reach ? [0, 1].map(s => reach.map((w, i) => [w, tone(look.hair, (s ? -0.1 : 0.04) + jitter(i) * 0.04)])) : null,
  };
}

/** Cabeza de un jugador (la de su miniface si ya llegó). */
export function headOf(player) {
  const own = heads.get(String(player?.id));
  if (own) return own;
  const key = player || headOf;
  if (!generic.has(key)) generic.set(key, build(player));
  return generic.get(key);
}
