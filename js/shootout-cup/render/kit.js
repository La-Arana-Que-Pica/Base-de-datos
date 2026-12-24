/**
 * Camisetas simplificadas: color base + patrón característico (bastones, aros, franja,
 * banda diagonal, mitades). Sin escudos ni sponsors.
 *
 * `paintShirt` recibe una función que traza el contorno de la prenda, la rellena y
 * dibuja el patrón recortado. `mirror` invierte la banda diagonal (vista de espaldas).
 */
export function luminance(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
}

export function contrastInk(hex) {
  return luminance(hex) > 150 ? '#111827' : '#ffffff';
}

export function paintShirt(ctx, tracePath, kit, box, { mirror = false, flat = false, path = null } = {}) {
  ctx.save();
  ctx.fillStyle = kit.base;
  if (path) { ctx.fill(path); ctx.clip(path); } else { tracePath(); ctx.fill(); ctx.clip(); }
  ctx.fillStyle = kit.accent;
  const { x, y, w, h } = box;
  switch (kit.pattern) {
    case 'stripes': {
      const n = Math.max(2, kit.stripes || 3);
      const sw = w / (2 * n + 1);
      for (let i = 0; i < n; i += 1) ctx.fillRect(x + (2 * i + 1) * sw, y - 2, sw, h + 4);
      break;
    }
    case 'hoops': {
      const n = Math.max(2, kit.stripes || 3);
      const sh = h / (2 * n + 1);
      for (let i = 0; i < n; i += 1) ctx.fillRect(x - 2, y + (2 * i + 1) * sh, w + 4, sh);
      break;
    }
    case 'band':
      ctx.fillRect(x - 2, y + h * 0.34, w + 4, h * 0.2);
      break;
    case 'halves':
      ctx.fillRect(mirror ? x + w / 2 : x - 2, y - 2, w / 2 + 2, h + 4);
      break;
    case 'sash': {
      const dir = (kit.sashDir || 1) * (mirror ? -1 : 1);
      const bw = w * 0.24;
      ctx.beginPath();
      if (dir > 0) {
        ctx.moveTo(x - bw * 0.2, y); ctx.lineTo(x + bw, y);
        ctx.lineTo(x + w + bw * 0.2, y + h); ctx.lineTo(x + w - bw, y + h);
      } else {
        ctx.moveTo(x + w + bw * 0.2, y); ctx.lineTo(x + w - bw, y);
        ctx.lineTo(x - bw * 0.2, y + h); ctx.lineTo(x + bw, y + h);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    default:
      // Liso: vivo lateral con el color secundario.
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x - 1, y, Math.max(1, w * 0.06), h);
      ctx.fillRect(x + w - Math.max(1, w * 0.06) + 1, y, Math.max(1, w * 0.06), h);
      ctx.globalAlpha = 1;
  }
  if (flat) { ctx.restore(); return; }   // estilo de colores planos (motor v2)
  // Sombreado suave para dar volumen.
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.22)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.06)');
  g.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = g;
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.restore();
}

/** Muestra plana de un kit (tarjetas de la interfaz). */
export function drawKitSwatch(ctx, kit, w, h) {
  ctx.clearRect(0, 0, w, h);
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(w * 0.3, h * 0.08); ctx.lineTo(w * 0.42, h * 0.04); ctx.quadraticCurveTo(w * 0.5, h * 0.14, w * 0.58, h * 0.04);
    ctx.lineTo(w * 0.7, h * 0.08); ctx.lineTo(w * 0.96, h * 0.3); ctx.lineTo(w * 0.84, h * 0.44); ctx.lineTo(w * 0.76, h * 0.36);
    ctx.lineTo(w * 0.76, h * 0.96); ctx.lineTo(w * 0.24, h * 0.96); ctx.lineTo(w * 0.24, h * 0.36); ctx.lineTo(w * 0.16, h * 0.44);
    ctx.lineTo(w * 0.04, h * 0.3); ctx.closePath();
  };
  paintShirt(ctx, trace, kit, { x: w * 0.24, y: h * 0.04, w: w * 0.52, h: h * 0.92 });
}
