/**
 * Apariencias: cabeza, pelo y barba dibujados a partir de los datos reales de PES 2018
 * (normalizados en data/roster.js):
 *   skin  → color de piel (presets 1-6 del juego)
 *   hair  → color de pelo (preset o RGB propio)
 *   hs    → estilo: normal | mohawk | afro | dreads | braids
 *   hl    → largo: 0 rapado · 1 muy corto · 2 corto · 3 mediano · 4 largo
 *   beard → none | stubble | goatee | beard | full  (+ must = bigote)
 *   bc/bt → color y espesura del vello facial
 * Vista 'front' (arquero, tarjetas) o 'back' (pateador de espaldas).
 */
export function tint(hex, k) {
  const n = parseInt(String(hex).slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }

/** Pelo detrás de la cabeza (largo, rastas, afro): se dibuja antes que la cara. */
function hairBehind(ctx, x, y, r, ap) {
  ctx.fillStyle = ap.hair;
  if (ap.hs === 'afro') { circle(ctx, x, y - r * 0.25, r * 1.42); ctx.fill(); return; }
  if (ap.hs === 'dreads' || ap.hs === 'braids') {
    const n = ap.hs === 'dreads' ? 9 : 7;
    ctx.strokeStyle = ap.hair;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, r * (ap.hs === 'dreads' ? 0.22 : 0.16));
    const len = ap.hl >= 4 ? 2.0 : ap.hl >= 3 ? 1.5 : 1.0;
    for (let i = 0; i < n; i += 1) {
      const a = Math.PI * (0.05 + 0.9 * (i / (n - 1)));
      const sx = x - Math.cos(a) * r * 0.95;
      ctx.beginPath(); ctx.moveTo(sx, y - Math.sin(a) * r * 0.5); ctx.lineTo(sx * 1 + (sx - x) * 0.15, y + r * len); ctx.stroke();
    }
    return;
  }
  if (ap.hl >= 4) {
    ctx.beginPath();
    ctx.moveTo(x - r * 1.08, y - r * 0.2);
    ctx.quadraticCurveTo(x - r * 1.25, y + r * 1.5, x - r * 0.6, y + r * 1.75);
    ctx.lineTo(x + r * 0.6, y + r * 1.75);
    ctx.quadraticCurveTo(x + r * 1.25, y + r * 1.5, x + r * 1.08, y - r * 0.2);
    ctx.closePath();
    ctx.fill();
  }
}

/** Casquete de pelo sobre la cabeza (vista frontal). */
function hairFront(ctx, x, y, r, ap) {
  ctx.fillStyle = ap.hair;
  if (ap.hs === 'mohawk') {
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.85, r * 0.28, r * (0.35 + 0.12 * ap.hl), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.beginPath(); ctx.arc(x, y, r * 1.0, Math.PI * 1.08, Math.PI * 1.92); ctx.lineTo(x, y - r * 0.4); ctx.fill();
    ctx.globalAlpha = 1;
    return;
  }
  if (ap.hs === 'afro') {
    ctx.beginPath(); ctx.arc(x, y - r * 0.15, r * 1.12, Math.PI * 1.02, Math.PI * 1.98); ctx.quadraticCurveTo(x, y - r * 0.55, x - r * 1.1, y - r * 0.2); ctx.fill();
    return;
  }
  if (ap.hl === 0) {
    ctx.globalAlpha = 0.28;
    ctx.beginPath(); ctx.arc(x, y, r * 1.0, Math.PI * 1.05, Math.PI * 1.95); ctx.quadraticCurveTo(x, y - r * 0.55, x - r, y - r * 0.15); ctx.fill();
    ctx.globalAlpha = 1;
    return;
  }
  const cover = [0, 0.5, 0.42, 0.3, 0.25][ap.hl] ?? 0.4;   // cuánto baja el flequillo
  const vol = [0, 1.02, 1.08, 1.14, 1.14][ap.hl] ?? 1.08;
  ctx.beginPath();
  ctx.arc(x, y - r * (vol - 1), r * vol, Math.PI * 1.0, Math.PI * 2.0);
  // Flequillo
  ctx.lineTo(x + r * vol, y - r * cover * 0.6);
  ctx.quadraticCurveTo(x + r * 0.4, y - r * (cover + 0.25), x, y - r * cover);
  ctx.quadraticCurveTo(x - r * 0.5, y - r * (cover + 0.1), x - r * vol, y - r * cover * 0.4);
  ctx.closePath();
  ctx.fill();
  if (ap.hl >= 3) { // patillas / costados
    ctx.fillRect(x - r * 1.04, y - r * 0.3, r * 0.2, r * 0.75);
    ctx.fillRect(x + r * 0.84, y - r * 0.3, r * 0.2, r * 0.75);
  }
}

function beard(ctx, x, y, r, ap) {
  if (ap.beard === 'none' && !ap.must) return;
  const alpha = [0.55, 0.7, 0.85, 0.95][ap.bt] ?? 0.75;
  ctx.fillStyle = ap.bc || ap.hair;
  ctx.globalAlpha = ap.beard === 'stubble' ? alpha * 0.55 : alpha;
  ctx.beginPath();
  switch (ap.beard) {
    case 'full':
      ctx.moveTo(x - r * 0.98, y - r * 0.05);
      ctx.quadraticCurveTo(x - r * 0.95, y + r * 1.15, x, y + r * 1.22);
      ctx.quadraticCurveTo(x + r * 0.95, y + r * 1.15, x + r * 0.98, y - r * 0.05);
      ctx.lineTo(x + r * 0.62, y + r * 0.42); ctx.lineTo(x - r * 0.62, y + r * 0.42);
      break;
    case 'beard':
    case 'stubble':
      ctx.moveTo(x - r * 0.95, y + r * 0.05);
      ctx.quadraticCurveTo(x - r * 0.85, y + r * 1.0, x, y + r * 1.05);
      ctx.quadraticCurveTo(x + r * 0.85, y + r * 1.0, x + r * 0.95, y + r * 0.05);
      ctx.lineTo(x + r * 0.55, y + r * 0.5); ctx.lineTo(x - r * 0.55, y + r * 0.5);
      break;
    case 'goatee':
      ctx.ellipse(x, y + r * 0.82, r * 0.3, r * 0.26, 0, 0, Math.PI * 2);
      break;
    default:
      break;
  }
  ctx.closePath();
  ctx.fill();
  if (ap.must) {
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.4, r * 0.36, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * Dibuja la cabeza centrada en (x, y) con radio r.
 * `detail` = cantidad de detalle facial (se omite en tamaños muy chicos).
 */
export function drawHead(ctx, x, y, r, ap, view = 'front') {
  if (view === 'back') {
    hairBehind(ctx, x, y, r, ap);
    ctx.fillStyle = ap.skin;
    circle(ctx, x, y, r); ctx.fill();
    // Orejas
    circle(ctx, x - r * 0.98, y + r * 0.05, r * 0.2); ctx.fill();
    circle(ctx, x + r * 0.98, y + r * 0.05, r * 0.2); ctx.fill();
    ctx.fillStyle = ap.hair;
    if (ap.hs === 'afro') { circle(ctx, x, y - r * 0.2, r * 1.35); ctx.fill(); return; }
    if (ap.hs === 'mohawk') {
      ctx.globalAlpha = 0.3; circle(ctx, x, y, r * 1.0); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillRect(x - r * 0.22, y - r * 1.25, r * 0.44, r * 1.6); return;
    }
    if (ap.hl === 0) { ctx.globalAlpha = 0.3; circle(ctx, x, y - r * 0.05, r * 0.98); ctx.fill(); ctx.globalAlpha = 1; return; }
    const down = [0, 0.35, 0.55, 0.75, 0.95][ap.hl] ?? 0.55;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.04, Math.PI * 0.92 - down * 0.25, Math.PI * 2.08 + down * 0.25, false);
    ctx.lineTo(x + r * 0.8, y + r * down);
    ctx.quadraticCurveTo(x, y + r * (down + 0.18), x - r * 0.8, y + r * down);
    ctx.closePath();
    ctx.fill();
    if (ap.hs === 'dreads' || ap.hs === 'braids') hairBehind(ctx, x, y + r * 0.2, r, ap);
    return;
  }
  hairBehind(ctx, x, y, r, ap);
  ctx.fillStyle = ap.skin;
  circle(ctx, x - r * 0.98, y + r * 0.05, r * 0.2); ctx.fill();
  circle(ctx, x + r * 0.98, y + r * 0.05, r * 0.2); ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.05, r, r * 1.06, 0, 0, Math.PI * 2);
  ctx.fill();
  if (r >= 6) {
    // Rasgos: cejas, ojos, nariz, boca.
    const ink = tint(ap.skin, -0.7);
    ctx.fillStyle = tint(ap.hair, 0.05);
    ctx.fillRect(x - r * 0.55, y - r * 0.28, r * 0.36, Math.max(1, r * 0.08));
    ctx.fillRect(x + r * 0.19, y - r * 0.28, r * 0.36, Math.max(1, r * 0.08));
    ctx.fillStyle = '#1b1b1b';
    circle(ctx, x - r * 0.36, y - r * 0.08, Math.max(0.8, r * 0.09)); ctx.fill();
    circle(ctx, x + r * 0.36, y - r * 0.08, Math.max(0.8, r * 0.09)); ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(0.8, r * 0.06);
    ctx.beginPath(); ctx.moveTo(x, y - r * 0.02); ctx.lineTo(x - r * 0.07, y + r * 0.22); ctx.lineTo(x + r * 0.05, y + r * 0.25); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - r * 0.24, y + r * 0.55); ctx.quadraticCurveTo(x, y + r * 0.62, x + r * 0.24, y + r * 0.55); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x - r * 0.45, y - r * 0.12, r * 0.25, r * 0.2);
    ctx.fillRect(x + r * 0.2, y - r * 0.12, r * 0.25, r * 0.2);
  }
  beard(ctx, x, y, r, ap);
  hairFront(ctx, x, y, r, ap);
}

/** Retrato para tarjetas de la interfaz (cabeza + hombros con la camiseta). */
export function drawPortrait(ctx, w, h, ap, kit) {
  ctx.clearRect(0, 0, w, h);
  const r = Math.min(w, h) * 0.24;
  const cx = w / 2, cy = h * 0.44;
  ctx.fillStyle = kit?.base || '#888';
  ctx.beginPath();
  ctx.moveTo(cx - r * 1.9, h); ctx.quadraticCurveTo(cx - r * 1.8, cy + r * 1.35, cx - r * 0.5, cy + r * 1.2);
  ctx.lineTo(cx + r * 0.5, cy + r * 1.2); ctx.quadraticCurveTo(cx + r * 1.8, cy + r * 1.35, cx + r * 1.9, h); ctx.closePath();
  ctx.fill();
  if (kit && kit.pattern !== 'solid') {
    ctx.save(); ctx.clip();
    ctx.fillStyle = kit.accent;
    if (kit.pattern === 'stripes') for (let i = -2; i <= 2; i += 2) ctx.fillRect(cx + i * r * 0.45 - r * 0.2, cy, r * 0.4, h);
    else if (kit.pattern === 'sash') { ctx.beginPath(); ctx.moveTo(cx - r * 1.4, cy + r); ctx.lineTo(cx - r * 0.7, cy + r); ctx.lineTo(cx + r * 1.4, h); ctx.lineTo(cx + r * 0.5, h); ctx.fill(); }
    else ctx.fillRect(0, cy + r * 1.7, w, r * 0.5);
    ctx.restore();
  }
  ctx.fillStyle = ap.skin;
  ctx.fillRect(cx - r * 0.38, cy + r * 0.7, r * 0.76, r * 0.6);
  drawHead(ctx, cx, cy, r, ap, 'front');
}
