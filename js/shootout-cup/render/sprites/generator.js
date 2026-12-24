import { hairAtlas, sampleHair } from './hair-atlas.js';
/**
 * Generador de pateadores: arma a CUALQUIER jugador con el estilo aprobado a partir de la
 * plantilla compartida (Herramientas/Generadores/generar_plantilla_pateador.py).
 *
 * Cada pose de la plantilla trae, por píxel, la capa (piel, pelo, camiseta, banda, vivos, short,
 * medias, franjas, botines) y su tono. Acá se pintan con los datos del jugador y de su equipo:
 *   piel y pelo        → player.ap.skin / player.ap.hair (presets del editor de PES)
 *   peinado            → player.ap.hs (normal, afro, rastas, trenzas, cresta) y ap.hl (largo 0–4)
 *   contextura         → peso/altura y medidas del editor (ap.body): ancho del cuerpo
 *   uniforme           → kit del equipo (patrón, base, acento, short, medias)
 *   botines            → color estable por jugador (la base no trae el color real)
 *   apellido y número  → player.shirt y el dorsal del equipo
 * Todo es determinista: el mismo jugador se ve siempre igual. Se arma sólo lo que se dibuja
 * (pose por pose, la primera vez) y se guarda en caché.
 */
import { recortado3, pielPorAltura, normalFor } from './recortado-edit.js';

const BASE = '/assets/penales/pateadores/plantilla/';
const POSES = ['idle'];
const L = { skin: 1, hair: 2, shirt: 3, sash: 4, trim: 5, shorts: 6, shortsTrim: 7, socks: 8, sockBand: 9, boots: 10, other: 11 };
const BOOTS = ['#e3242f', '#1b1d24', '#f4f6f8', '#1e6fe8', '#f2c230', '#13b39a', '#ff6b1a', '#7a3cf0'];

let tplJob = null;
let tpl = null;
const cache = new Map();           // clave jugador+kit → { poses: Map, parts }

function hex(c) { const n = parseInt(String(c || '#888888').slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function toHex([r, g, b]) { return `#${[r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`; }
function mixRgb(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function lum([r, g, b]) { return 0.299 * r + 0.587 * g + 0.114 * b; }
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

function canvas(w, h) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

async function loadPose(name) {
  const res = await fetch(`${BASE}${name}.png?v=${tpl.version}`);
  const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = canvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  return { w: bmp.width, h: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data };
}

/* ───────── diseños reales de las camisetas (generar_penales_kits.py) ───────── */

const KIT_BASE = '/assets/penales/kits/';
const arts = new Map();            // nombre → { w, h, data } | null (no existe) | Promise (cargando)

/** Diseño plano de la espalda de un kit: lo devuelve si ya está cargado; si no, empieza a cargarlo. */
function kitArt(name) {
  if (!name) return null;
  const a = arts.get(name);
  if (a && !(a instanceof Promise)) return a;
  if (!a) arts.set(name, loadKitArt(name));
  return null;
}

async function loadKitArt(name) {
  try {
    const res = await fetch(`${KIT_BASE}${name}.png`);
    if (!res.ok) throw new Error(res.status);
    const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = canvas(bmp.width, bmp.height);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const art = { w: bmp.width, h: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data };
    arts.set(name, art);
    return art;
  } catch {
    arts.set(name, false);     // sin diseño: se usa el patrón simple
    return false;
  }
}

/** Precarga los diseños de los kits de un partido (antes de que salga el primer pateador). */
export function preloadKitArt(...kits) {
  return Promise.all(kits.filter(k => k?.art).map(k => { kitArt(k.art); return arts.get(k.art); }));
}

/** Carga la plantilla (una vez). Resuelve con true si está disponible. */
export function loadTemplate() {
  if (!tplJob) {
    tplJob = (async () => {
      try {
        const res = await fetch(`${BASE}rig.json`, { cache: 'no-cache' });
        if (!res.ok) return false;
        const rig = await res.json();
        tpl = { rig, version: rig.version || 1, poses: {} };
        const loaded = await Promise.all(POSES.map(loadPose));
        POSES.forEach((p, i) => { tpl.poses[p] = loaded[i]; });
        return true;
      } catch (e) {
        console.warn('[Shootout Cup] No se pudo cargar la plantilla del pateador.', e);
        tpl = null;
        return false;
      }
    })();
  }
  return tplJob;
}

export function templateReady() { return !!tpl && Object.keys(tpl.poses).length === POSES.length; }

/* ───────── apariencia del jugador ───────── */

/** Colores y rasgos del jugador (deterministas). */
export function lookFor(player, kit, number) {
  const ap = player?.ap || {};
  const base = String(player?.id) === String(tpl?.rig.base);
  const bc = tpl?.rig.poses.idle.baseColors || {};
  const fromTpl = (layer, fallback) => (bc[layer] ? bc[layer] : hex(fallback));
  const k = kit || {};
  const shirt = hex(k.base || '#ffffff'), accent = hex(k.accent || '#c11b21');
  const shorts = hex(k.shorts || '#111111'), socks = hex(k.socks || k.base || '#ffffff');
  // cuello y puños: mangas de otro color (p. ej. Arsenal) → ese color; si no, el acento
  const sleeves = k.sleeves ? hex(k.sleeves) : shirt;
  const trim = dist(sleeves, shirt) > 60 ? sleeves : dist(accent, shirt) > 60 ? accent : mixRgb(shirt, [0, 0, 0], 0.35);
  const shortsTrim = k.shortsTrim && dist(hex(k.shortsTrim), shorts) > 40 ? hex(k.shortsTrim)
    : dist(shirt, shorts) > 60 ? shirt : (dist(accent, shorts) > 60 ? accent : [255, 255, 255]);
  const sockBand = k.sockBand && dist(hex(k.sockBand), socks) > 40 ? hex(k.sockBand)
    : dist(accent, socks) > 60 ? accent : (dist(shorts, socks) > 60 ? shorts : mixRgb(socks, [0, 0, 0], 0.35));
  const art = kitArt(k.art);
  const skin = base ? fromTpl(L.skin) : hex(ap.skin || '#c19572');
  let hair = base ? fromTpl(L.hair) : hex(ap.hair || '#2f2620');
  // Contextura: índice de masa corporal + ancho de hombros/pecho del editor → ancho del dibujo.
  const h = (player?.height || 180) / 100, wt = player?.weight || 75;
  const bmi = wt / (h * h);
  const b = ap.body || [0, 0, 0, 0, 0, 0, 0];
  const width = Math.max(0.93, Math.min(1.09, 1 + (bmi - 23) * 0.011 + (b[0] + b[1]) * 0.002));
  return {
    key: `${player?.id}|${k.art || ''}${art ? '+' : ''}|${k.base}|${k.accent}|${k.pattern}|${k.shorts}|${k.socks}|${number}`,
    art: art || null,
    numColor: k.numColor ? hex(k.numColor) : null, numOutline: k.numOutline ? hex(k.numOutline) : null,
    nameColor: k.nameColor ? hex(k.nameColor) : null,
    base, skin, hair, normal: normalFor(player?.id), recortado: recortado3.has(Number(player?.id)),
    hairStyle: base ? 'normal' : (ap.hs || 'normal'), hairLength: base ? 2 : (Number.isInteger(ap.hl) ? ap.hl : 2),
    shirt, accent, trim, shorts, shortsTrim, socks, sockBand,
    pattern: k.pattern || 'solid', stripes: k.stripes || 3, sashDir: k.sashDir || 1,
    boots: base ? fromTpl(L.boots) : hex(BOOTS[hash(player?.id) % BOOTS.length]),
    name: String(player?.shirt || '').toUpperCase(), number: number == null ? '' : String(number),
    width,
  };
}

/* ───────── composición ───────── */

function shirtColor(look, layer, u, v) {
  const { pattern } = look;
  let acc = false;
  // banda diagonal (de espaldas: del hombro izquierdo de la pantalla a la cadera derecha)
  if (pattern === 'sash') { const d = look.sashDir < 0 ? 1 - u : u; acc = Math.abs(v - (d * 1.02 - 0.04)) < 0.15; }
  if (pattern === 'stripes') { const n = Math.max(2, look.stripes); acc = Math.floor(u * (2 * n + 1)) % 2 === 1; }
  else if (pattern === 'hoops') { const n = Math.max(2, look.stripes); acc = Math.floor(v * (2 * n + 1)) % 2 === 1; }
  else if (pattern === 'band') acc = v > 0.34 && v < 0.54;
  else if (pattern === 'halves') acc = u < 0.5;
  return acc ? look.accent : look.shirt;
}

/** Color del diseño real en (u, v) del torso (fuera del torso: el borde más cercano). */
function artColor(art, u, v) {
  const x = Math.min(art.w - 1, Math.max(0, Math.floor(u * art.w)));
  const y = Math.min(art.h - 1, Math.max(0, Math.floor(v * art.h)));
  const i = (y * art.w + x) * 4;
  return [art.data[i], art.data[i + 1], art.data[i + 2]];
}

/**
 * Pinta una pose. Devuelve { img, meta, parts? } (parts: tronco, brazos y cabeza recortables,
 * sólo en la espera). mirror = zurdos (el texto se escribe al derecho).
 */
function compose(pose, look, mirror) {
  const src = tpl.poses[pose];
  const meta0 = tpl.rig.poses[pose];
  const { w, h, data } = src;
  const wantParts = pose === 'idle';
  const nParts = wantParts ? 4 : 1;
  const outs = Array.from({ length: nParts }, () => new ImageData(w, h));
  const shirtMask = new ImageData(w, h);          // dónde puede quedar estampado el dorsal
  const [sx0, sy0, sx1, sy1] = meta0.torso || meta0.shirt;
  const buzz = look.hairLength === 0 || look.hairStyle === 'mohawk';
  const hairCol = buzz ? mixRgb(look.hair, look.skin, 0.55) : look.hair;
  const turned = ['plant','kick','follow'].includes(pose);
  const atlas = meta0.hair && hairAtlas(look,turned ? 'tres_cuartos' : 'espalda');
  const cropPalette = (look.recortado || look.normal) && meta0.hair
    ? (look.normal?.views.skin || pielPorAltura).map(percent => mixRgb(look.hair, look.skin, percent / 100)) : null;
  const colors = {
    [L.skin]: look.skin, [L.hair]: hairCol, [L.trim]: look.trim, [L.shorts]: look.shorts, [L.shortsTrim]: look.shortsTrim,
    [L.socks]: look.socks, [L.sockBand]: look.sockBand, [L.boots]: look.boots, [L.other]: [52, 52, 58],
  };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const a = data[i + 2];
      if (!a) continue;
      const layer = data[i] >> 4, part = data[i] & 15;
      let tone = (data[i + 1] / 255) * 1.6;
      let col;
      if (layer === L.shirt || layer === L.sash) {
        // patrón en coordenadas de pantalla: espejado (zurdos) no invierte bandas ni mitades
        const u0 = (x - sx0) / Math.max(1, sx1 - sx0);
        const v0 = (y - sy0) / Math.max(1, sy1 - sy0);
        col = look.art ? artColor(look.art, mirror ? 1 - u0 : u0, v0) : shirtColor(look, layer, mirror ? 1 - u0 : u0, v0);
      }
      else if (atlas && layer === L.hair) {
        const [left,top,right,bottom] = meta0.hair;
        const u=(x-left)/Math.max(1,right-left), v=(y-top)/Math.max(1,bottom-top);
        const code=sampleHair(atlas,u,v,(look.normal.direction<0)!==mirror);
        if (!code && v<.45) continue;
        col=atlas.color(code);
        tone=.98-.07*Math.abs(2*u-1);
      }
      else if (layer === L.hair && cropPalette) {
        const [, top, , bottom] = meta0.hair;
        const v = Math.max(0, Math.min(1, (y - top) / Math.max(1, bottom - top)));
        col = cropPalette[Math.round(v * (cropPalette.length - 1))];
        if (look.normal) {
          const [left, , right] = meta0.hair;
          const u = clampN((x-left)/Math.max(1,right-left), 0, 1);
          const flip = (look.normal.direction < 0) !== mirror;
          const texture = pose === 'plant' || pose === 'kick' ? look.normal.views.tres_cuartos : look.normal.views.espalda;
          tone += texture[Math.round(v*31)*32 + Math.round((flip ? 1-u : u)*31)] / 180;
        }
      } else col = colors[layer] || colors[L.other];
      // tono: sombras multiplican; luces (tono > 1) aclaran hacia blanco
      let r, g, b;
      if (tone <= 1) { r = col[0] * tone; g = col[1] * tone; b = col[2] * tone; }
      else { const t = Math.min(1, tone - 1); r = col[0] + (255 - col[0]) * t; g = col[1] + (255 - col[1]) * t; b = col[2] + (255 - col[2]) * t; }
      const ox = mirror ? w - 1 - x : x;
      const o = (y * w + ox) * 4;
      const tgt = outs[wantParts ? Math.min(3, part) : 0].data;
      tgt[o] = r; tgt[o + 1] = g; tgt[o + 2] = b; tgt[o + 3] = a;
      if (layer === L.shirt || layer === L.sash) shirtMask.data[o + 3] = a;
    }
  }
  const mx = (px) => (mirror ? w - 1 - px : px);
  // superficie del dorsal espejada: el eje horizontal se invierte para que el texto se lea al derecho
  const msurf = (sf) => (sf && mirror ? { ...sf, c: [w - 1 - sf.c[0], sf.c[1]], h: [sf.h[0], -sf.h[1]], v: [-sf.v[0], sf.v[1]] } : sf);
  const mbox = (bx) => (bx ? (mirror ? [w - 1 - bx[2], bx[1], w - 1 - bx[0], bx[3]] : bx) : null);
  const meta = {
    ...meta0,
    anchor: [mx(meta0.anchor[0]), meta0.anchor[1]],
    support: meta0.support ? [mx(meta0.support[0]), meta0.support[1]] : null,
    contact: meta0.contact ? [mx(meta0.contact[0]), meta0.contact[1]] : null,
    number: mbox(meta0.number), name: mbox(meta0.name), hair: mbox(meta0.hair), head: mbox(meta0.head),
    numberSurface: msurf(meta0.numberSurface), nameSurface: msurf(meta0.nameSurface),
    pivots: Object.fromEntries(Object.entries(meta0.pivots || {}).map(([k, p]) => [mirror ? (k === 'L' ? 'R' : 'L') : k, [mx(p[0]), p[1]]])),
  };
  const toCanvas = (img) => { const c = canvas(w, h); c.getContext('2d').putImageData(img, 0, 0); return c; };
  const layers = outs.map(toCanvas);
  // pelo (peinados del editor) y texto: sobre el tronco/cabeza
  const headC = wantParts ? layers[3] : layers[0];
  drawHair(headC.getContext('2d'), meta, look);
  drawText(layers[0].getContext('2d'), meta, look, toCanvas(shirtMask));
  if (!wantParts) return { img: layers[0], meta };
  const full = canvas(w, h);
  const fg = full.getContext('2d');
  for (const c of [layers[0], layers[1], layers[2], layers[3]]) fg.drawImage(c, 0, 0);
  // espejado (zurdos): el brazo izquierdo de la plantilla queda a la derecha de la pantalla
  return { img: full, meta, parts: { trunk: layers[0], armL: mirror ? layers[2] : layers[1], armR: mirror ? layers[1] : layers[2], head: layers[3] } };
}

/**
 * Medidas del dorsal comunes a TODAS las poses (proporcionales a la altura del personaje): así el
 * apellido y el número no cambian de tamaño de un cuadro a otro. De cada pose sólo se usa la
 * posición (centro de la caja que ocupaba el dorsal del dibujo base).
 */
let textScale = null;
function dorsalScale() {
  if (textScale) return textScale;
  const med = (arr) => { const v = arr.filter(Number.isFinite).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const ps = Object.values(tpl.rig.poses);
  const r = (key, i, j) => med(ps.map(p => (p[key] ? (p[key][i] - p[key][j]) / p.heightPx : NaN)));
  // separación entre el apellido y el número (centro del apellido sobre el borde superior del número)
  const gap = med(ps.map(p => (p.name && p.number && (p.name[3] - p.name[1]) / p.heightPx < 0.06 ? (p.number[1] - (p.name[1] + p.name[3]) / 2) / p.heightPx : NaN)));
  textScale = { numH: r('number', 3, 1) || 0.1, numW: r('number', 2, 0) || 0.11, nameH: med(ps.map(p => (p.name && (p.name[3] - p.name[1]) / p.heightPx < 0.06 ? (p.name[3] - p.name[1]) / p.heightPx : NaN))) || 0.04, nameW: r('name', 2, 0) || 0.13, gap: gap || 0.03 };
  return textScale;
}

/** Ángulo (rad) de un vector. */
const angOf = (vx, vy) => Math.atan2(vy, vx);
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Marco afín de una superficie de la pose, con deformación moderada: giro del renglón e
 * inclinación de los trazos limitados, compresión horizontal relativa a la espera (girar la
 * espalda angosta el dorsal) y alto común a todas las poses (el tamaño no salta entre cuadros).
 */
function surfaceFrame(sf, ref) {
  const rot = clampN(angOf(sf.h[0], sf.h[1]), -0.4, 0.4);                  // ≤ 23°
  // inclinación de los trazos respecto de la perpendicular al renglón (cizalla), ≤ 0,35
  const perp = rot + Math.PI / 2;
  let shear = angOf(sf.v[0], sf.v[1]) - perp;
  shear = clampN(-Math.tan(shear), -0.35, 0.35);           // v = perpendicular + cizalla·renglón
  const squeeze = clampN((sf.w / sf.hgt) / ref, 0.72, 1.06);
  const c = Math.cos(rot), s = Math.sin(rot);
  // x local → renglón (comprimido); y local → hacia abajo, inclinado con la cizalla
  return { a: c * squeeze, b: s * squeeze, c: -s + c * shear, d: c + s * shear, e: sf.c[0], f: sf.c[1] };
}

let surfRef = null;
function surfaceRefs() {
  if (surfRef) return surfRef;
  const med = (arr) => { const v = arr.filter(Number.isFinite).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : 1; };
  const ps = Object.values(tpl.rig.poses);
  const idle = tpl.rig.poses.idle;
  const ratio = (k) => (idle?.[k] ? idle[k].w / idle[k].hgt : med(ps.map(p => (p[k] ? p[k].w / p[k].hgt : NaN))));
  surfRef = { num: ratio('numberSurface'), name: ratio('nameSurface') };
  return surfRef;
}

/** Colores del dorsal: los del kit real si se distinguen de la camiseta; si no, por contraste. */
function textInk(look) {
  const auto = lum(look.shirt) > 150 ? [17, 24, 39] : [255, 255, 255];
  const ok = (c) => c && dist(c, look.shirt) > 70;
  const num = ok(look.numColor) ? look.numColor : auto;
  const name = ok(look.nameColor) ? look.nameColor : num;
  const outline = look.numOutline && dist(look.numOutline, num) > 70 ? look.numOutline : look.shirt;
  return { num: toHex(num), name: toHex(name), outline: toHex(outline) };
}

function drawText(g0, meta, look, mask) {
  const inks = textInk(look);
  const ink = inks.num;
  const outline = inks.outline;
  const S = dorsalScale(), H = meta.heightPx;
  const NS = meta.numberSurface, MS = meta.nameSurface;
  if (!NS) return drawTextFlat(g0, meta, look);
  const R = surfaceRefs();
  // el estampado se arma aparte y se recorta con la camiseta (no sobresale ni tapa un brazo)
  const cv = canvas(g0.canvas.width, g0.canvas.height);
  const g = cv.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  function stamp(text, surface, ref, height, weight, color) {
    if (!text || !surface) return;
    const frame = surfaceFrame(surface, ref);
    const width = surface.w / Math.hypot(frame.a, frame.b);
    g.save();
    g.transform(frame.a, frame.b, frame.c, frame.d, frame.e, frame.f);
    const font = size => weight + ' ' + size + 'px "Arial Narrow", "Segoe UI", sans-serif';
    g.font = font(100);
    const metrics = g.measureText(text);
    const ascent = metrics.actualBoundingBoxAscent, descent = metrics.actualBoundingBoxDescent;
    const size = Math.min(width * .94 / Math.max(1, metrics.width),
      Math.min(height, surface.hgt * .92) / Math.max(1, ascent + descent)) * 100;
    g.font = font(size);
    g.textBaseline = 'alphabetic';
    const actual = g.measureText(text);
    const y = (actual.actualBoundingBoxAscent - actual.actualBoundingBoxDescent) / 2;
    g.lineWidth = Math.max(1, size * .055);
    g.strokeStyle = outline;
    g.strokeText(text, 0, y);
    g.fillStyle = color;
    g.fillText(text, 0, y);
    g.restore();
  }
  stamp(look.number, NS, R.num, S.numH*H, 900, ink);
  if (MS) stamp(look.name, MS, R.name, S.nameH*H, 800, inks.name);
  else if (meta.name) {
    const [x,y,right,bottom] = meta.name;
    stamp(look.name, {c:[(x+right)/2,(y+bottom)/2], h:[1,0], v:[0,1],
      w:right-x,hgt:bottom-y}, (right-x)/Math.max(1,bottom-y), S.nameH*H, 800, inks.name);
  }
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(mask, 0, 0);
  g0.drawImage(cv, 0, 0);
}

/** Dorsal plano (plantillas viejas sin superficie medida). */
function drawTextFlat(g, meta, look) {
  const ink = lum(look.shirt) > 150 ? '#111827' : '#ffffff';
  const outline = toHex(look.shirt);
  const S = dorsalScale(), H = meta.heightPx;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (meta.number && look.number) {
    const [x0, y0, x1, y1] = meta.number;
    const hgt = S.numH * H;
    g.font = `900 ${Math.round(hgt / 0.72)}px "Arial Narrow", "Roboto Condensed", "Segoe UI", sans-serif`;
    g.lineWidth = Math.max(1.5, hgt * 0.1); g.strokeStyle = outline;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + hgt * 0.04;
    const maxW = S.numW * H * (look.number.length > 1 ? 1.05 : 0.6);
    g.strokeText(look.number, cx, cy, maxW);
    g.fillStyle = ink; g.fillText(look.number, cx, cy, maxW);
  }
  if (meta.number && look.name) {
    // el apellido se ubica siempre respecto del número (misma separación en todas las poses)
    const [x0, y0, x1] = meta.number;
    const hgt = S.nameH * H;
    const name = look.name.slice(0, 14);
    g.font = `800 ${Math.round(hgt / 0.72)}px "Arial Narrow", "Roboto Condensed", "Segoe UI", sans-serif`;
    const cx = (x0 + x1) / 2, cy = y0 - S.gap * H;
    const maxW = S.nameW * H * 1.3;                    // mismo ancho máximo en todas las poses
    g.lineWidth = Math.max(1, hgt * 0.08); g.strokeStyle = outline; g.strokeText(name, cx, cy, maxW);
    g.fillStyle = ink; g.fillText(name, cx, cy, maxW);
  }
}

/**
 * Peinados del editor (afro, rastas, largo, cresta): por ahora NO se dibujan formas agregadas.
 * Las formas geométricas quedaban como un «casco» de otro color, con bordes rectos, y tapaban la
 * mano en el lamento. Se usa el pelo del dibujo recoloreado (rapado/cresta: más claro) hasta tener
 * ilustraciones de cada peinado. Devuelve false: no hay nada que superponer.
 */
// eslint-disable-next-line no-unused-vars
function drawHair(g, meta, look) {
  return false;
}

/** Poses armadas de un jugador (se arman de a una, la primera vez que se dibujan). */
export function generatedFor(player, kit, number) {
  if (!templateReady()) return null;
  const look = lookFor(player, kit, number);
  const mirror = !!player?.left;
  const key = `${look.key}|${mirror ? 'L' : 'R'}`;
  let entry = cache.get(key);
  if (!entry) {
    entry = { look, mirror, poses: new Map() };
    cache.set(key, entry);
    if (cache.size > 40) cache.delete(cache.keys().next().value);
  }
  return {
    look,
    heightPx: tpl.rig.poses.idle.heightPx,
    pose(name) {
      if (!entry.poses.has(name)) entry.poses.set(name, compose(name, look, mirror));
      return entry.poses.get(name);
    },
  };
}
