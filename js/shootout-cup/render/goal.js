/**
 * Arco: red en perspectiva (fondo, techo y laterales) con deformación cuando entra la
 * pelota, más postes y travesaño. La red se dibuja cada cuadro (son pocas líneas).
 */
import { GOAL } from '../core/config.js';

const W = GOAL.halfWidth, H = GOAL.height;
const BACK_TOP_Z = -1.0, BACK_BOTTOM_Z = -GOAL.depth;

/** Estado de la onda de la red: { x, y, t0, power } (coordenadas del arco). */
export function netOffset(ripple, x, y, now) {
  if (!ripple) return 0;
  const age = now - ripple.t0;
  if (age < 0 || age > 1.6) return 0;
  const d2 = (x - ripple.x) ** 2 + (y - ripple.y) ** 2;
  const fall = Math.exp(-d2 / 0.9);
  return -ripple.power * fall * Math.exp(-age * 3.2) * Math.cos(age * 16);
}

function backZ(y) { return BACK_BOTTOM_Z + (BACK_TOP_Z - BACK_BOTTOM_Z) * (y / H); }

export function drawNet(ctx, cam, ripple, now) {
  ctx.save();
  ctx.strokeStyle = 'rgba(240,244,250,0.42)';
  ctx.lineWidth = 1;
  const step = 0.3;
  const pt = (x, y, z, bulge = true) => {
    const off = bulge ? netOffset(ripple, x, y, now) : 0;
    return cam.project(x, y, z + off);
  };
  // Fondo: verticales y horizontales.
  for (let x = -W; x <= W + 1e-6; x += step) {
    ctx.beginPath();
    for (let y = 0; y <= H + 1e-6; y += step / 2) {
      const p = pt(x, y, backZ(y));
      if (y === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  for (let y = 0; y <= H + 1e-6; y += step) {
    ctx.beginPath();
    for (let x = -W; x <= W + 1e-6; x += step / 2) {
      const p = pt(x, y, backZ(y));
      if (x === -W) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  // Techo.
  for (let x = -W; x <= W + 1e-6; x += step) {
    const a = cam.project(x, H, 0), b = pt(x, H, BACK_TOP_Z);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // Laterales.
  for (const sx of [-W, W]) {
    for (let y = 0; y <= H + 1e-6; y += step) {
      const a = cam.project(sx, y, 0), b = cam.project(sx, y, backZ(y));
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (let z = 0; z >= BACK_BOTTOM_Z; z -= step) {
      const yTop = z >= BACK_TOP_Z ? H : H * (z - BACK_BOTTOM_Z) / (BACK_TOP_Z - BACK_BOTTOM_Z);
      const a = cam.project(sx, 0, z), b = cam.project(sx, yTop, z);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // Soportes traseros.
  ctx.strokeStyle = 'rgba(220,226,235,0.7)';
  ctx.lineWidth = 1.5;
  for (const sx of [-W, W]) {
    const a = cam.project(sx, H, 0), b = cam.project(sx, H, BACK_TOP_Z), c = cam.project(sx, 0, BACK_BOTTOM_Z);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.stroke();
  }
  ctx.restore();
}

export function drawFrame(ctx, cam, shake = 0) {
  const pr = GOAL.postRadius;
  const off = shake ? Math.sin(performance.now() / 18) * shake : 0;
  const L0 = cam.project(-W - pr, 0, 0), L1 = cam.project(-W - pr, H + pr, 0);
  const R0 = cam.project(W + pr, 0, 0), R1 = cam.project(W + pr, H + pr, 0);
  const w = Math.max(2, pr * 2 * L0.s);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = w + 2;
  ctx.beginPath(); ctx.moveTo(L0.x + off, L0.y); ctx.lineTo(L1.x + off, L1.y); ctx.lineTo(R1.x + off, R1.y); ctx.lineTo(R0.x + off, R0.y); ctx.stroke();
  ctx.strokeStyle = '#f7f9fb';
  ctx.lineWidth = w;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,175,190,0.6)';
  ctx.lineWidth = Math.max(1, w * 0.3);
  ctx.beginPath(); ctx.moveTo(L0.x + w * 0.25 + off, L0.y); ctx.lineTo(L1.x + w * 0.25 + off, L1.y + w * 0.3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(R0.x + w * 0.25 + off, R0.y); ctx.lineTo(R1.x + w * 0.25 + off, R1.y + w * 0.3); ctx.stroke();
  ctx.restore();
}
