/**
 * Cabezas cartoon 2D (frente y espalda) a partir de un `look` (render/cartoon/look.js).
 *
 * Unidad r = radio de la cabeza (el mismo que usa el juego: 0,118 m × escala). Origen en el
 * centro del cráneo, y hacia abajo. Las dos vistas leen la MISMA descripción del pelo, así un
 * jugador con costados rapados y pelo arriba se ve igual de frente y de espaldas.
 *
 * Estilo: contorno oscuro (INK), colores planos y una sombra de un tono. Expresiones:
 * neutral · focus (concentración) · joy · surprise · sad · effort.
 * `drawCartoonHead` usa una imagen en caché por jugador/vista/expresión/tamaño.
 */
import { lookOf, shade } from './look.js';
import { portraitFor } from './portraits.js';

export const INK = '#1c1a22';
const TAU = Math.PI * 2;

function lw(r, k = 0.07) { return Math.max(1, r * k); }

function outlineFill(ctx, r, fill, k = 0.07) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw(r, k);
  ctx.strokeStyle = INK;
  ctx.stroke();
}

/* ── Formas base ───────────────────────────────────────── */

/** Contorno de la cara de frente (cráneo + mejillas + mandíbula). */
function facePath(ctx, r, jaw) {
  const jw = (0.56 + 0.18 * jaw) * r;
  ctx.beginPath();
  ctx.moveTo(0, -1.0 * r);
  ctx.bezierCurveTo(0.56 * r, -1.0 * r, 0.9 * r, -0.66 * r, 0.9 * r, -0.12 * r);
  ctx.bezierCurveTo(0.9 * r, 0.32 * r, jw + 0.1 * r, 0.62 * r, jw, 0.78 * r);
  ctx.bezierCurveTo(jw - 0.12 * r, 0.98 * r, 0.24 * r, 1.08 * r, 0, 1.08 * r);
  ctx.bezierCurveTo(-0.24 * r, 1.08 * r, -jw + 0.12 * r, 0.98 * r, -jw, 0.78 * r);
  ctx.bezierCurveTo(-jw - 0.1 * r, 0.62 * r, -0.9 * r, 0.32 * r, -0.9 * r, -0.12 * r);
  ctx.bezierCurveTo(-0.9 * r, -0.66 * r, -0.56 * r, -1.0 * r, 0, -1.0 * r);
  ctx.closePath();
}

/** Nuca de espaldas: más redonda arriba, se angosta hacia el cuello. */
function backPath(ctx, r) {
  ctx.beginPath();
  ctx.moveTo(0, -1.0 * r);
  ctx.bezierCurveTo(0.58 * r, -1.0 * r, 0.93 * r, -0.62 * r, 0.92 * r, -0.08 * r);
  ctx.bezierCurveTo(0.9 * r, 0.42 * r, 0.6 * r, 0.82 * r, 0.42 * r, 0.98 * r);
  ctx.lineTo(-0.42 * r, 0.98 * r);
  ctx.bezierCurveTo(-0.6 * r, 0.82 * r, -0.9 * r, 0.42 * r, -0.92 * r, -0.08 * r);
  ctx.bezierCurveTo(-0.93 * r, -0.62 * r, -0.58 * r, -1.0 * r, 0, -1.0 * r);
  ctx.closePath();
}

function ears(ctx, r, skin, back = false) {
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 0.9 * r, 0.06 * r, 0.14 * r, 0.22 * r, s * (back ? -0.15 : 0.15), 0, TAU);
    outlineFill(ctx, r, skin, 0.06);
    if (r > 10 && !back) {
      ctx.beginPath();
      ctx.arc(s * 0.9 * r, 0.06 * r, 0.07 * r, s > 0 ? -1.2 : 1.9, s > 0 ? 1.2 : 4.3);
      ctx.lineWidth = lw(r, 0.035);
      ctx.strokeStyle = shade(skin, -0.35);
      ctx.stroke();
    }
  }
}

/** Contorno del casquete de pelo hasta `side` (altura del borde lateral) con volumen `vol`. */
function capPath(ctx, r, vol, side, { bumps = 0, jag = 0, hairline = -0.62, fringe = 'up', part = 0 } = {}) {
  const R = r * (1 + vol);
  const top = -(1 + vol * 1.4) * r;
  ctx.beginPath();
  // Lado izquierdo (de abajo hacia arriba), corona, lado derecho.
  ctx.moveTo(-0.92 * r - vol * 0.5 * r, side * r);
  if (bumps) {
    const n = bumps;
    for (let i = 0; i <= n; i += 1) {
      const a = Math.PI + (i / n) * Math.PI;
      const x = Math.cos(a) * (0.94 * r + vol * 0.7 * r);
      const y = (side < -0.2 ? -0.1 * r : 0) + Math.sin(a) * (R * 1.02 + 0.06 * r) * (top / -R > 1 ? 1 : 1);
      ctx.quadraticCurveTo(x * 1.12, y - 0.04 * r, x, Math.min(y, top + (y - top)));
    }
  } else {
    ctx.bezierCurveTo(-0.98 * r - vol * 0.6 * r, -0.55 * r, -0.62 * r - vol * 0.4 * r, top, 0, top);
    ctx.bezierCurveTo(0.62 * r + vol * 0.4 * r, top, 0.98 * r + vol * 0.6 * r, -0.55 * r, 0.92 * r + vol * 0.5 * r, side * r);
  }
  // Borde frontal (línea del pelo / flequillo), de derecha a izquierda.
  const hl = hairline * r;
  if (fringe === 'down') {
    const low = -0.36 * r;
    const n = jag || 4;
    ctx.lineTo(0.84 * r, -0.2 * r);
    for (let i = 0; i <= n; i += 1) {
      const x = 0.78 * r - (i / n) * 1.56 * r;
      ctx.lineTo(x + 0.1 * r, low - (i % 2 ? 0.1 * r : 0));
    }
    ctx.lineTo(-0.84 * r, -0.2 * r);
  } else if (fringe === 'side') {
    const s = part || 1;
    ctx.lineTo(0.86 * r, -0.28 * r);
    ctx.quadraticCurveTo(s * 0.2 * r, -0.26 * r - (s > 0 ? 0 : 0.18 * r), -0.4 * s * r, hl + 0.06 * r);
    ctx.quadraticCurveTo(-0.7 * r, hl + 0.2 * r, -0.86 * r, -0.28 * r);
  } else {
    ctx.lineTo(0.84 * r, -0.3 * r);
    ctx.quadraticCurveTo(0.72 * r, hl + 0.05 * r, 0.42 * r, hl);
    ctx.quadraticCurveTo(0, hl - 0.06 * r, -0.42 * r, hl);
    ctx.quadraticCurveTo(-0.72 * r, hl + 0.05 * r, -0.84 * r, -0.3 * r);
  }
  ctx.closePath();
}

/** Contorno ondulado (rulos, afro): circunferencia con lóbulos. */
function lumpyPath(ctx, cx, cy, rx, ry, lobes, from = Math.PI * 0.95, to = Math.PI * 2.05, close = true, base = null) {
  ctx.beginPath();
  const step = (to - from) / lobes;
  ctx.moveTo(cx + Math.cos(from) * rx, cy + Math.sin(from) * ry);
  for (let i = 0; i < lobes; i += 1) {
    const a1 = from + (i + 0.5) * step, a2 = from + (i + 1) * step;
    ctx.quadraticCurveTo(cx + Math.cos(a1) * rx * 1.13, cy + Math.sin(a1) * ry * 1.13, cx + Math.cos(a2) * rx, cy + Math.sin(a2) * ry);
  }
  if (base) base();
  if (close) ctx.closePath();
}

/* ── Pelo ─────────────────────────────────────────────── */

const SIDE_Y = [0.12, -0.08, -0.32, -0.46]; // borde lateral del pelo según «sides»

function shavedSides(ctx, r, look, view) {
  const h = look.hairStyle;
  if (h.sides < 2 || h.kind === 'bald') return;
  // Rapado: sombra del color del pelo sobre la piel (degradé).
  ctx.save();
  if (view === 'front') facePath(ctx, r, look.head.jaw); else backPath(ctx, r);
  ctx.clip();
  ctx.globalAlpha = h.sides === 3 ? 0.35 : 0.5;
  ctx.fillStyle = look.hair;
  ctx.beginPath();
  if (view === 'front') {
    ctx.rect(-r, -r, 0.32 * r, 1.0 * r);
    ctx.rect(0.68 * r, -r, 0.32 * r, 1.0 * r);
  } else {
    ctx.rect(-r, -r, 2 * r, (h.back === 0 ? 1.55 : 1.2) * r);
  }
  ctx.fill();
  ctx.restore();
}

function drawHairBehindFront(ctx, r, look) {
  const h = look.hairStyle;
  const c = look.hair;
  if (h.kind === 'afro') {
    lumpyPath(ctx, 0, -0.32 * r, (1.12 + 0.3 * h.top) * r, (1.0 + 0.28 * h.top) * r, 11, Math.PI * 0.7, Math.PI * 2.3);
    outlineFill(ctx, r, c);
    return;
  }
  if (h.bun) {
    ctx.beginPath(); ctx.ellipse(0, -1.12 * r, 0.3 * r, 0.24 * r, 0, 0, TAU); outlineFill(ctx, r, c);
  }
  if ((h.kind === 'long' || h.kind === 'dreads' || h.kind === 'braids') && h.back >= 2 && h.sides <= 1) {
    const bottom = h.back === 3 ? 1.35 * r : 0.85 * r;
    ctx.beginPath();
    ctx.moveTo(-1.02 * r, -0.4 * r);
    ctx.quadraticCurveTo(-1.12 * r, bottom * 0.7, -0.86 * r, bottom);
    ctx.lineTo(0.86 * r, bottom);
    ctx.quadraticCurveTo(1.12 * r, bottom * 0.7, 1.02 * r, -0.4 * r);
    ctx.closePath();
    outlineFill(ctx, r, shade(c, -0.18));
  }
}

function strands(ctx, r, c, xs, y0, y1, w) {
  for (const x of xs) {
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x * 1.04, y1);
    ctx.lineCap = 'round';
    ctx.lineWidth = w + lw(r) * 2;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    ctx.stroke();
  }
}

function drawHairFront(ctx, r, look) {
  const h = look.hairStyle;
  const c = look.hair;
  const hl = -0.62 - 0.1 * h.recede;
  shavedSides(ctx, r, look, 'front');
  if (h.kind === 'bald') {
    ctx.beginPath(); ctx.ellipse(-0.3 * r, -0.72 * r, 0.22 * r, 0.1 * r, -0.5, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fill();
    return;
  }
  if (h.kind === 'buzz') {
    capPath(ctx, r, 0.02, SIDE_Y[Math.max(1, h.sides)], { hairline: hl });
    ctx.globalAlpha = 0.9; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineWidth = lw(r, 0.04); ctx.strokeStyle = INK; ctx.stroke();
    return;
  }
  if (h.kind === 'mohawk') {
    const H = (1.05 + 0.55 * h.top) * r;
    ctx.beginPath();
    ctx.moveTo(-0.22 * r, hl * r);
    for (let i = 0; i <= 4; i += 1) {
      const x = -0.22 * r + (i / 4) * 0.44 * r;
      ctx.lineTo(x - 0.03 * r, -H + (i % 2 ? 0.12 * r : 0) - (i === 2 ? 0.12 * r : 0));
      ctx.lineTo(x + 0.05 * r, -H * 0.88);
    }
    ctx.lineTo(0.22 * r, hl * r);
    ctx.closePath();
    outlineFill(ctx, r, c);
    return;
  }
  if (h.kind === 'afro') {
    lumpyPath(ctx, 0, -0.32 * r, (1.0 + 0.24 * h.top) * r, (0.86 + 0.22 * h.top) * r, 9, Math.PI * 1.02, Math.PI * 1.98, false, () => {
      ctx.quadraticCurveTo(0.7 * r, -0.36 * r, 0, hl * r);
      ctx.quadraticCurveTo(-0.7 * r, -0.36 * r, -(1.0 + 0.24 * h.top) * r * Math.cos(Math.PI * 0.02), -0.32 * r);
    });
    ctx.closePath();
    outlineFill(ctx, r, c);
    curlTexture(ctx, r, c, -0.6, 0.6, -1.1, -0.6);
    return;
  }
  const vol = h.kind === 'curly' ? 0.06 + 0.22 * h.top : 0.04 + 0.2 * h.top;
  const side = SIDE_Y[h.sides];
  const fringe = h.kind === 'dreads' ? 'down' : h.kind === 'braids' ? 'back' : h.fringe;
  if (h.kind === 'curly') {
    const top = -(1 + vol * 1.4) * r;
    lumpyPath(ctx, 0, -0.18 * r, (0.92 + vol * 0.5) * r, (-top - 0.18 * r), 8, Math.PI * (side > 0 ? 0.92 : 1.0), Math.PI * (side > 0 ? 2.08 : 2.0), false, () => {
      ctx.quadraticCurveTo(0.5 * r, (hl + 0.08) * r, 0, hl * r);
      ctx.quadraticCurveTo(-0.5 * r, (hl + 0.08) * r, -(0.92 + vol * 0.5) * r, -0.18 * r);
    });
    ctx.closePath();
    outlineFill(ctx, r, c);
    curlTexture(ctx, r, c, -0.55, 0.55, -1.0, hl + 0.1);
  } else {
    capPath(ctx, r, vol, side, { hairline: hl, fringe, part: h.part, jag: h.shaggy ? 6 : 4 });
    outlineFill(ctx, r, c);
    // Brillo y raya
    ctx.save();
    ctx.beginPath(); ctx.ellipse(-0.25 * r, -(0.82 + vol) * r, 0.28 * r, 0.08 * r, -0.35, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    ctx.restore();
    if (h.part && fringe !== 'down' && r > 10) {
      ctx.beginPath(); ctx.moveTo(h.part * 0.32 * r, hl * r); ctx.lineTo(h.part * 0.22 * r, -(0.95 + vol) * r);
      ctx.lineWidth = lw(r, 0.03); ctx.strokeStyle = shade(c, -0.5); ctx.stroke();
    }
    if (h.fringe === 'up' && fringe === 'up' && h.top > 0.2) {
      // Jopo
      ctx.beginPath();
      ctx.moveTo(-0.3 * r, (hl - 0.02) * r);
      ctx.quadraticCurveTo(-0.1 * r, -(1.12 + vol * 1.6) * r, 0.38 * r, -(1.0 + vol * 1.2) * r);
      ctx.quadraticCurveTo(0.2 * r, (hl - 0.1) * r, 0.3 * r, (hl - 0.02) * r);
      outlineFill(ctx, r, c);
    }
  }
  if (h.kind === 'braids') {
    ctx.save();
    ctx.lineWidth = lw(r, 0.04); ctx.strokeStyle = shade(c, -0.55);
    for (const k of [-0.5, -0.17, 0.17, 0.5]) {
      ctx.beginPath(); ctx.moveTo(k * r, hl * r); ctx.quadraticCurveTo(k * 1.2 * r, -0.85 * r, k * 0.6 * r, -(1 + vol) * r); ctx.stroke();
    }
    ctx.restore();
  }
  if (h.kind === 'dreads') {
    const n = 5;
    const xs = Array.from({ length: n }, (_, i) => (-0.6 + (1.2 * i) / (n - 1)) * r);
    strands(ctx, r, c, xs, (hl + 0.05) * r, -0.3 * r, 0.11 * r);
    if (h.sides <= 1) strands(ctx, r, c, [-0.9 * r, 0.9 * r], -0.3 * r, (0.2 + 0.25 * h.back) * r, 0.12 * r);
  }
  if (h.kind === 'long' && h.sides <= 1) {
    // Mechones laterales que caen delante de las orejas.
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 0.92 * r, -0.4 * r);
      ctx.quadraticCurveTo(s * 1.04 * r, 0.2 * r, s * 0.84 * r, (0.25 + 0.2 * h.back) * r);
      ctx.lineTo(s * 0.7 * r, 0.05 * r);
      ctx.quadraticCurveTo(s * 0.74 * r, -0.3 * r, s * 0.6 * r, -0.5 * r);
      ctx.closePath();
      outlineFill(ctx, r, c);
    }
  }
  if (h.band) band(ctx, r, (hl - 0.06) * r, 'front');
}

function curlTexture(ctx, r, c, x0, x1, y0, y1) {
  if (r < 12) return;
  ctx.save();
  ctx.strokeStyle = shade(c, -0.45);
  ctx.lineWidth = lw(r, 0.03);
  for (let y = y0 + 0.12; y < y1; y += 0.22) {
    for (let x = x0 + ((Math.round(y * 10) % 2) * 0.1); x < x1; x += 0.24) {
      ctx.beginPath(); ctx.arc(x * r, y * r, 0.06 * r, 0.3, 2.6); ctx.stroke();
    }
  }
  ctx.restore();
}

function band(ctx, r, y, view) {
  // Vincha fina sobre el pelo, a la altura de la línea del pelo.
  ctx.beginPath();
  ctx.moveTo(-0.9 * r, y + 0.16 * r);
  ctx.quadraticCurveTo(0, y - (view === 'front' ? 0.06 : 0.02) * r, 0.9 * r, y + 0.16 * r);
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.075 * r + lw(r, 0.045) * 2; ctx.strokeStyle = INK; ctx.stroke();
  ctx.lineWidth = 0.075 * r; ctx.strokeStyle = '#ededed'; ctx.stroke();
}

function drawHairBack(ctx, r, look) {
  const h = look.hairStyle;
  const c = look.hair;
  shavedSides(ctx, r, look, 'back');
  if (h.kind === 'bald') {
    ctx.beginPath(); ctx.ellipse(0.25 * r, -0.66 * r, 0.24 * r, 0.1 * r, 0.4, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill();
    return;
  }
  const vol = h.kind === 'buzz' ? 0.02 : h.kind === 'afro' ? 0.18 + 0.3 * h.top : h.kind === 'curly' ? 0.06 + 0.22 * h.top : h.kind === 'braids' ? 0.03 : 0.04 + 0.18 * h.top;
  // Altura a la que termina el pelo atrás (con costados rapados: más arriba, el resto degradé).
  const bottomByBack = [0.3, 0.62, 0.92, 1.38];
  let bottom = bottomByBack[h.back];
  if (h.sides >= 2 && h.back === 0) bottom = h.sides === 3 ? -0.12 : 0.08;
  if (h.kind === 'mohawk') {
    ctx.beginPath();
    ctx.moveTo(-0.22 * r, -(1.05 + 0.5 * h.top) * r);
    ctx.quadraticCurveTo(0, -(1.25 + 0.55 * h.top) * r, 0.22 * r, -(1.05 + 0.5 * h.top) * r);
    ctx.lineTo(0.16 * r, 0.35 * r);
    ctx.lineTo(-0.16 * r, 0.35 * r);
    ctx.closePath();
    outlineFill(ctx, r, c);
    return;
  }
  const w = (0.94 + vol * 0.6) * r;
  const top = -(1 + vol * 1.4) * r;
  const wide = h.back === 3 ? 1.08 * r : w;
  if (h.kind === 'curly' || h.kind === 'afro') {
    lumpyPath(ctx, 0, -0.2 * r, w * (h.kind === 'afro' ? 1.12 : 1), -top - 0.2 * r, h.kind === 'afro' ? 12 : 9, Math.PI * 0.85, Math.PI * 2.15, false, () => {
      ctx.lineTo(0.5 * r, bottom * r);
      ctx.quadraticCurveTo(0, (bottom + 0.08) * r, -0.5 * r, bottom * r);
    });
    ctx.closePath();
    outlineFill(ctx, r, c);
    curlTexture(ctx, r, c, -0.7, 0.7, -0.95, Math.min(0.4, bottom));
  } else {
    ctx.beginPath();
    ctx.moveTo(-w, -0.1 * r);
    ctx.bezierCurveTo(-w, -0.62 * r, -0.62 * r, top, 0, top);
    ctx.bezierCurveTo(0.62 * r, top, w, -0.62 * r, w, -0.1 * r);
    ctx.quadraticCurveTo(wide, bottom * 0.6 * r, wide * 0.72, bottom * r);
    if (h.shaggy || h.back >= 2) {
      const n = 5;
      for (let i = 1; i <= n; i += 1) ctx.lineTo(wide * 0.72 - (i / n) * wide * 1.44, (bottom + (i % 2 ? 0.08 : -0.02)) * r);
    } else {
      ctx.quadraticCurveTo(0, (bottom + 0.06) * r, -wide * 0.72, bottom * r);
    }
    ctx.quadraticCurveTo(-wide, bottom * 0.6 * r, -w, -0.1 * r);
    ctx.closePath();
    outlineFill(ctx, r, c);
    if (h.kind !== 'buzz' && h.kind !== 'braids') {
      // Mechones: un par de trazos para dar dirección
      ctx.save(); ctx.strokeStyle = shade(c, -0.4); ctx.lineWidth = lw(r, 0.03);
      for (const k of [-0.4, 0, 0.4]) { ctx.beginPath(); ctx.moveTo(k * r, top + 0.15 * r); ctx.quadraticCurveTo(k * 1.15 * r, -0.2 * r, k * 0.9 * r, (Math.min(bottom, 0.5) - 0.05) * r); ctx.stroke(); }
      ctx.restore();
    }
  }
  if (h.kind === 'braids') {
    ctx.save(); ctx.strokeStyle = shade(c, -0.55); ctx.lineWidth = lw(r, 0.04);
    for (const k of [-0.62, -0.31, 0, 0.31, 0.62]) { ctx.beginPath(); ctx.moveTo(k * 0.7 * r, top + 0.05 * r); ctx.quadraticCurveTo(k * 1.25 * r, -0.3 * r, k * r, bottom * r); ctx.stroke(); }
    ctx.restore();
    if (h.back >= 1) strands(ctx, r, c, [-0.5, -0.25, 0, 0.25, 0.5].map(k => k * r), bottom * r, (bottom + 0.25 + 0.2 * h.back) * r, 0.07 * r);
  }
  if (h.kind === 'dreads' && !h.tail) strands(ctx, r, c, [-0.7, -0.35, 0, 0.35, 0.7].map(k => k * r), (bottom - 0.2) * r, (bottom + 0.3) * r, 0.12 * r);
  if (h.tail) {
    const thick = h.kind === 'dreads' ? 0.3 : 0.22;
    ctx.beginPath();
    ctx.moveTo(-thick * 0.5 * r, -0.2 * r);
    ctx.quadraticCurveTo(-thick * r, 0.5 * r, 0, 0.95 * r);
    ctx.quadraticCurveTo(thick * r, 0.5 * r, thick * 0.5 * r, -0.2 * r);
    ctx.closePath();
    outlineFill(ctx, r, shade(c, -0.08));
    ctx.beginPath(); ctx.ellipse(0, -0.2 * r, 0.12 * r, 0.06 * r, 0, 0, TAU); outlineFill(ctx, r, '#3a3a44');
  }
  if (h.bun) { ctx.beginPath(); ctx.ellipse(0, -0.86 * r, 0.3 * r, 0.25 * r, 0, 0, TAU); outlineFill(ctx, r, c); }
  if (h.band) band(ctx, r, -0.58 * r, 'back');
}

/* ── Cara ─────────────────────────────────────────────── */

function beardShape(ctx, r, look) {
  const b = look.beard;
  if (b.kind === 'none' && !b.must) return;
  const jw = (0.56 + 0.18 * look.head.jaw) * r;
  ctx.save();
  facePath(ctx, r, look.head.jaw);
  ctx.clip();
  const dens = Math.max(0.25, b.density);
  ctx.fillStyle = look.beardColor;
  ctx.globalAlpha = b.kind === 'stubble' ? 0.32 * dens + 0.12 : 0.3 + 0.62 * dens;
  ctx.beginPath();
  switch (b.kind) {
    case 'full':
    case 'stubble':
      ctx.moveTo(-0.92 * r, 0.0);
      ctx.quadraticCurveTo(-0.6 * r, 0.42 * r, -0.26 * r, 0.44 * r);
      ctx.lineTo(0.26 * r, 0.44 * r);
      ctx.quadraticCurveTo(0.6 * r, 0.42 * r, 0.92 * r, 0.0);
      ctx.lineTo(r, 1.3 * r); ctx.lineTo(-r, 1.3 * r); ctx.closePath();
      break;
    case 'goatee':
      ctx.ellipse(0, 0.86 * r, 0.3 * r, 0.26 * r, 0, 0, TAU);
      break;
    case 'chin':
      ctx.ellipse(0, 0.9 * r, 0.18 * r, 0.16 * r, 0, 0, TAU);
      break;
    case 'strap':
      ctx.moveTo(-0.9 * r, 0.05 * r);
      ctx.bezierCurveTo(-0.85 * r, 0.6 * r, -jw * 0.6, 1.1 * r, 0, 1.12 * r);
      ctx.bezierCurveTo(jw * 0.6, 1.1 * r, 0.85 * r, 0.6 * r, 0.9 * r, 0.05 * r);
      ctx.lineTo(0.78 * r, 0.05 * r);
      ctx.bezierCurveTo(0.72 * r, 0.55 * r, jw * 0.5, 0.94 * r, 0, 0.96 * r);
      ctx.bezierCurveTo(-jw * 0.5, 0.94 * r, -0.72 * r, 0.55 * r, -0.78 * r, 0.05 * r);
      ctx.closePath();
      break;
    default:
      break;
  }
  ctx.fill();
  if (b.must) {
    ctx.beginPath();
    ctx.moveTo(-0.27 * r, 0.6 * r);
    ctx.quadraticCurveTo(0, 0.42 * r, 0.27 * r, 0.6 * r);
    ctx.quadraticCurveTo(0, 0.52 * r, -0.27 * r, 0.6 * r);
    ctx.lineWidth = 0.09 * r * (b.must === 2 ? 1.4 : 1);
    ctx.strokeStyle = look.beardColor;
    ctx.stroke();
  }
  ctx.restore();
}

function eye(ctx, r, x, look, expr, side) {
  const y = -0.05 * r;
  const small = r < 11;
  if (expr === 'joy') {
    ctx.beginPath(); ctx.arc(x, y + 0.04 * r, 0.12 * r, Math.PI * 1.1, Math.PI * 1.9);
    ctx.lineWidth = lw(r, 0.07); ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.stroke();
    return;
  }
  if (expr === 'effort') {
    ctx.beginPath(); ctx.moveTo(x - side * 0.12 * r, y - 0.07 * r); ctx.lineTo(x + side * 0.08 * r, y); ctx.lineTo(x - side * 0.12 * r, y + 0.07 * r);
    ctx.lineWidth = lw(r, 0.07); ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
    return;
  }
  const ry = { focus: 0.08, surprise: 0.16, sad: 0.1 }[expr] ?? 0.12;
  const rx = expr === 'surprise' ? 0.15 : 0.16;
  if (small) {
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.8, 0.09 * r), Math.max(0.8, ry * 0.8 * r), 0, 0, TAU);
    ctx.fillStyle = INK; ctx.fill();
    return;
  }
  ctx.beginPath(); ctx.ellipse(x, y, rx * r, ry * r, 0, 0, TAU);
  ctx.fillStyle = '#fbfbf6'; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.beginPath(); ctx.arc(x + side * 0.01 * r, y + 0.01 * r, 0.085 * r, 0, TAU); ctx.fillStyle = look.eyes; ctx.fill();
  ctx.beginPath(); ctx.arc(x + side * 0.01 * r, y + 0.01 * r, 0.042 * r, 0, TAU); ctx.fillStyle = '#111'; ctx.fill();
  ctx.beginPath(); ctx.arc(x - 0.03 * r, y - 0.03 * r, 0.022 * r, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
  if (expr === 'sad' || expr === 'focus') { ctx.fillStyle = shade(look.skin, -0.12); ctx.fillRect(x - rx * r, y - ry * r - 1, rx * 2 * r, ry * 0.9 * r); }
  ctx.restore();
  ctx.beginPath(); ctx.ellipse(x, y, rx * r, ry * r, 0, 0, TAU);
  ctx.lineWidth = lw(r, 0.045); ctx.strokeStyle = INK; ctx.stroke();
}

function brows(ctx, r, look, expr) {
  const t = [0.05, 0.075, 0.1][look.brows.thick] * r;
  const tilt = { focus: 0.09, effort: 0.11, sad: -0.1, surprise: 0, joy: -0.02 }[expr] ?? 0;
  const lift = { surprise: -0.1, joy: -0.04, sad: -0.02 }[expr] ?? 0;
  const arch = [0, 0.05, 0.02][look.brows.shape] * r;
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    const yIn = (-0.3 + lift + tilt) * r, yOut = (-0.3 + lift - tilt * 0.4) * r;
    ctx.beginPath();
    ctx.moveTo(s * 0.18 * r, yIn);
    ctx.quadraticCurveTo(s * 0.34 * r, Math.min(yIn, yOut) - arch, s * 0.52 * r, yOut + (look.brows.shape === 2 ? 0.04 * r : 0));
    ctx.lineWidth = t; ctx.strokeStyle = look.brow; ctx.stroke();
  }
}

function mouth(ctx, r, look, expr) {
  const y = 0.62 * r;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw(r, 0.055);
  if (expr === 'joy') {
    ctx.beginPath(); ctx.moveTo(-0.28 * r, y - 0.04 * r); ctx.quadraticCurveTo(0, y + 0.42 * r, 0.28 * r, y - 0.04 * r); ctx.closePath();
    ctx.fillStyle = '#6e1d1d'; ctx.fill(); ctx.stroke();
    if (r > 10) { ctx.beginPath(); ctx.rect(-0.2 * r, y - 0.02 * r, 0.4 * r, 0.07 * r); ctx.fillStyle = '#fff'; ctx.fill(); }
    return;
  }
  if (expr === 'surprise') { ctx.beginPath(); ctx.ellipse(0, y + 0.04 * r, 0.1 * r, 0.14 * r, 0, 0, TAU); ctx.fillStyle = '#5a1818'; ctx.fill(); ctx.stroke(); return; }
  if (expr === 'effort') {
    ctx.beginPath(); ctx.rect(-0.22 * r, y - 0.04 * r, 0.44 * r, 0.12 * r); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
    if (r > 10) { ctx.beginPath(); ctx.moveTo(-0.22 * r, y + 0.02 * r); ctx.lineTo(0.22 * r, y + 0.02 * r); ctx.lineWidth = lw(r, 0.025); ctx.stroke(); }
    return;
  }
  ctx.beginPath();
  if (expr === 'sad') { ctx.moveTo(-0.2 * r, y + 0.07 * r); ctx.quadraticCurveTo(0, y - 0.07 * r, 0.2 * r, y + 0.07 * r); }
  else if (expr === 'focus') { ctx.moveTo(-0.16 * r, y + 0.02 * r); ctx.lineTo(0.16 * r, y + 0.02 * r); }
  else { ctx.moveTo(-0.2 * r, y); ctx.quadraticCurveTo(0, y + 0.1 * r, 0.2 * r, y); }
  ctx.stroke();
}

function nose(ctx, r, look) {
  if (r < 9) return;
  ctx.beginPath();
  ctx.moveTo(0.02 * r, 0.06 * r);
  ctx.quadraticCurveTo(0.1 * r, 0.32 * r, 0.06 * r, 0.38 * r);
  ctx.quadraticCurveTo(0, 0.43 * r, -0.08 * r, 0.38 * r);
  ctx.lineWidth = lw(r, 0.045); ctx.strokeStyle = shade(look.skin, -0.5); ctx.lineCap = 'round'; ctx.stroke();
}

/* ── Cabeza completa ─────────────────────────────────── */

/** Dibuja la cabeza centrada en (0, 0) con radio r. view 'front' | 'back'. */
export function paintHead(ctx, r, look, view = 'front', expr = 'neutral') {
  ctx.save();
  ctx.lineJoin = 'round';
  if (view === 'back') {
    if (look.hairStyle.back === 3 || look.hairStyle.kind === 'afro') { /* el pelo tapa las orejas por detrás */ }
    ears(ctx, r, look.skin, true);
    backPath(ctx, r);
    outlineFill(ctx, r, look.skin);
    // Sombra de un tono
    ctx.save(); backPath(ctx, r); ctx.clip();
    ctx.fillStyle = shade(look.skin, -0.16); ctx.beginPath(); ctx.ellipse(0.62 * r, 0.1 * r, 0.5 * r, 1.2 * r, 0, 0, TAU); ctx.fill();
    ctx.restore();
    backPath(ctx, r); ctx.lineWidth = lw(r); ctx.strokeStyle = INK; ctx.stroke();
    drawHairBack(ctx, r, look);
    ctx.restore();
    return;
  }
  drawHairBehindFront(ctx, r, look);
  ears(ctx, r, look.skin);
  facePath(ctx, r, look.head.jaw);
  ctx.fillStyle = look.skin; ctx.fill();
  ctx.save(); facePath(ctx, r, look.head.jaw); ctx.clip();
  ctx.fillStyle = shade(look.skin, -0.14); ctx.beginPath(); ctx.ellipse(0.78 * r, 0.25 * r, 0.42 * r, 1.25 * r, 0, 0, TAU); ctx.fill();
  if (r > 10) { ctx.fillStyle = 'rgba(255,120,110,0.16)'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 0.5 * r, 0.3 * r, 0.16 * r, 0.09 * r, 0, 0, TAU); ctx.fill(); } }
  ctx.restore();
  beardShape(ctx, r, look);
  facePath(ctx, r, look.head.jaw); ctx.lineWidth = lw(r); ctx.strokeStyle = INK; ctx.stroke();
  for (const s of [-1, 1]) eye(ctx, r, s * 0.34 * r, look, expr, s);
  brows(ctx, r, look, expr);
  nose(ctx, r, look);
  mouth(ctx, r, look, expr);
  drawHairFront(ctx, r, look);
  ctx.restore();
}

/* ── Caché ────────────────────────────────────────────── */
const cache = new Map();
const MAX_CACHE = 400;

/**
 * Cabeza de `player` en (x, y) con radio r (px de pantalla). Se dibuja una vez por
 * jugador/vista/expresión/tamaño en un lienzo auxiliar y después sólo se copia.
 */
export function drawCartoonHead(ctx, x, y, r, player, view = 'front', expr = 'neutral', { cacheable = true, angle = 0, portraits = true } = {}) {
  // Retrato fiel (cara real del juego) si ya está cargado; si no, la cabeza simple.
  const pt = portraits && player ? portraitFor(player.id, view) : null;
  if (pt) {
    const s = r / 0.118;                       // px por metro a esa profundidad
    const size = pt.span * s;
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    ctx.drawImage(pt.img, pt.sx, pt.sy, pt.size, pt.size, -size / 2, -size / 2 - pt.offsetY * s, size, size);
    ctx.restore();
    return;
  }
  const look = lookOf(player);
  const scale = ctx.getTransform ? Math.hypot(ctx.getTransform().a, ctx.getTransform().b) : 1;
  const px = r * scale;
  if (!cacheable || typeof OffscreenCanvas === 'undefined' && typeof document === 'undefined' || px < 3 || px > 140) {
    ctx.save(); ctx.translate(x, y); paintHead(ctx, r, look, view, expr); ctx.restore();
    return;
  }
  const bucket = Math.max(3, Math.round(px));
  const key = `${player.id}|${view}|${expr}|${bucket}`;
  let img = cache.get(key);
  if (!img) {
    const size = Math.ceil(bucket * 3.6);
    img = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
    const c = img.getContext('2d');
    c.translate(size / 2, size * 0.55);
    paintHead(c, bucket, look, view, expr);
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(key, img);
  }
  const k = r / bucket;
  ctx.drawImage(img, x - img.width * 0.5 * k, y - img.height * 0.55 * k, img.width * k, img.height * k);
}
