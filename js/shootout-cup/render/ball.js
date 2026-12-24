/**
 * Pelota clásica: icosaedro truncado de verdad (12 pentágonos negros y 20 hexágonos blancos sobre una esfera).
 * Cada panel se parte en facetas planas con luz propia (arriba a la izquierda, como los jugadores). La orientación es
 * una matriz que el juego va girando según el movimiento (`spinBall`), así los paneles nunca saltan ni se deforman.
 */
import { BALL } from '../core/config.js';

const norm = ([x, y, z]) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const LIGHT = norm([-0.5, 0.72, 0.62]);
export const BALL_VISUAL = 1.14;             // apenas más grande que la real: se lee mejor en movimiento

/** Paneles: { black, tris: [[a, b, c]…], n } con vértices sobre la esfera unidad. */
export const PANELS = (() => {
  const g = (1 + Math.sqrt(5)) / 2, V = [];
  for (const a of [-1, 1]) for (const b of [-g, g]) V.push([0, a, b], [a, b, 0], [b, 0, a]);
  const near = (p, q) => Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - 2) < 1e-6;
  const cut = (p, q) => norm(p.map((v, k) => (2 * v + q[k]) / 3));       // corte a un tercio de cada arista
  const ring = (points, axis) => {                                        // ordena los vértices alrededor del eje
    const n = norm(axis), u = norm(points[0].map((v, k) => v - n[k] * points[0].reduce((s, w, i) => s + w * n[i], 0)));
    const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const angle = p => Math.atan2(p[0] * w[0] + p[1] * w[1] + p[2] * w[2], p[0] * u[0] + p[1] * u[1] + p[2] * u[2]);
    return [...points].sort((p, q) => angle(p) - angle(q));
  };
  const panel = (points, axis, black) => {
    const r = ring(points, axis), n = norm(axis);
    return { black, n, ring: r, tris: r.map((p, i) => { const q = r[(i + 1) % r.length]; return { p, q, n: norm([0, 1, 2].map(k => p[k] + q[k] + n[k])) }; }) };
  };
  const out = V.map(v => panel(V.filter(w => near(v, w)).map(w => cut(v, w)), v, true));
  for (let i = 0; i < 12; i += 1) for (let j = i + 1; j < 12; j += 1) for (let k = j + 1; k < 12; k += 1) {
    const [a, b, c] = [V[i], V[j], V[k]];
    if (near(a, b) && near(b, c) && near(a, c)) out.push(panel([cut(a, b), cut(b, a), cut(b, c), cut(c, b), cut(c, a), cut(a, c)], a.map((v, n) => v + b[n] + c[n]), false));
  }
  return out;
})();


/** Gira la orientación `R` (matriz 3×3 por filas) con velocidad angular `w` (rad/s) durante `dt`. */
export function spinBall(R, w, dt) {
  const a = Math.hypot(...w) * dt;
  if (a < 1e-6) return R;
  const [x, y, z] = norm(w), c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  const Q = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
  const M = [0, 1, 2].flatMap(i => [0, 1, 2].map(j => Q[i * 3] * R[j] + Q[i * 3 + 1] * R[3 + j] + Q[i * 3 + 2] * R[6 + j]));
  // Reortonormaliza: miles de giros chicos no acumulan deformación.
  const r0 = norm(M.slice(0, 3)), d = r0[0] * M[3] + r0[1] * M[4] + r0[2] * M[5];
  const r1 = norm([M[3] - d * r0[0], M[4] - d * r0[1], M[5] - d * r0[2]]);
  return [...r0, ...r1, r0[1] * r1[2] - r0[2] * r1[1], r0[2] * r1[0] - r0[0] * r1[2], r0[0] * r1[1] - r0[1] * r1[0]];
}

/** Orientación inicial: un pentágono casi de frente, apenas girado. */
export const ballOrientation = () => spinBall([1, 0, 0, 0, 1, 0, 0, 0, 1], [0.34, 0.28, 0.3], 1);

const INK = [[13, 16, 24], [66, 75, 92]], PAPER = [[126, 138, 156], [255, 255, 255]];
const ramp = ([a, b]) => Array.from({ length: 33 }, (_, i) => `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * i / 32)).join(',')})`);
const INK_RAMP = ramp(INK), PAPER_RAMP = ramp(PAPER);

/** Pinta la pelota centrada en (x, y) con radio r (px) y orientación R. */
export function paintBall(ctx, x, y, r, R) {
  const rot = ([a, b, c]) => [R[0] * a + R[1] * b + R[2] * c, R[3] * a + R[4] * b + R[5] * c, R[6] * a + R[7] * b + R[8] * c];
  const lit = n => Math.max(0, Math.min(1, 0.34 + 0.72 * (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])));
  // Silueta: círculo en el tono de sombra; las facetas la cubren casi entera y el borde queda redondo.
  ctx.fillStyle = PAPER_RAMP[7];
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  const small = r < 7, seam = r > 12;
  ctx.lineJoin = 'round';
  for (const panel of PANELS) {
    const n = rot(panel.n);
    if (n[2] < -0.36) continue;
    const table = panel.black ? INK_RAMP : PAPER_RAMP;
    if (small) {
      if (n[2] < 0.02) continue;
      ctx.fillStyle = table[Math.round(lit(n) * 32)];
      ctx.beginPath();
      panel.ring.forEach((p, i) => { const q = rot(p); ctx[i ? 'lineTo' : 'moveTo'](x + q[0] * r, y - q[1] * r); });
      ctx.closePath(); ctx.fill();
      continue;
    }
    const cx = x + n[0] * r, cy = y - n[1] * r;
    for (const t of panel.tris) {
      const m = rot(t.n);
      if (m[2] < 0) continue;
      const p = rot(t.p), q = rot(t.q), colour = table[Math.round(lit(m) * 32)];
      // Los vértices que caen detrás se llevan al borde: el panel llega justo hasta la silueta.
      const edge = v => { if (v[2] >= 0) return [x + v[0] * r, y - v[1] * r]; const l = Math.hypot(v[0], v[1]) || 1; return [x + v[0] / l * r, y - v[1] / l * r]; };
      const a = edge(p), b = edge(q), c = n[2] >= 0 ? [cx, cy] : edge(n);
      ctx.fillStyle = ctx.strokeStyle = colour; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (seam && !panel.black && n[2] > -0.1) {        // costura fina entre paneles blancos
      ctx.strokeStyle = 'rgba(40,48,62,.42)'; ctx.lineWidth = Math.max(0.7, r * 0.035);
      ctx.beginPath();
      panel.ring.forEach((p, i) => { const q = rot(p), w = panel.ring[(i + 1) % 6], e = rot(w); if (q[2] < 0 || e[2] < 0) return; ctx.moveTo(x + q[0] * r, y - q[1] * r); ctx.lineTo(x + e[0] * r, y - e[1] * r); });
      ctx.stroke();
    }
  }
}

/** Sombra facetada en el césped: se separa y se aclara cuando la pelota sube. */
export function ballShadow(ctx, cam, pos) {
  const lift = Math.max(0, pos.y - BALL.radius), sh = cam.project(pos.x + lift * 0.16, 0, pos.z), w = BALL.radius * BALL_VISUAL * sh.s * (1.08 + lift * 0.22);
  ctx.fillStyle = `rgba(6,16,14,${Math.max(0.1, 0.42 - lift * 0.13)})`;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) { const a = (i + 0.5) * Math.PI / 4; ctx[i ? 'lineTo' : 'moveTo'](sh.x + Math.cos(a) * w, sh.y + Math.sin(a) * w * 0.32); }
  ctx.closePath(); ctx.fill();
}

const STILL = ballOrientation();
export function drawBall(ctx, cam, pos, { spin = STILL, trail = null, shadow = true } = {}) {
  if (shadow) ballShadow(ctx, cam, pos);
  if (trail && trail.length > 1) {                     // estela: una sola cuña que se afina hacia atrás
    const pts = trail.map(q => { const c = cam.project(q.x, q.y, q.z); return [c.x, c.y, BALL.radius * c.s]; }), n = pts.length;
    const head = pts[n - 1], tail = pts[0], dx = head[0] - tail[0], dy = head[1] - tail[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const g = ctx.createLinearGradient(tail[0], tail[1], head[0], head[1]);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.34)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(tail[0], tail[1]);
    pts.forEach((p, i) => ctx.lineTo(p[0] + nx * p[2] * 0.85 * i / (n - 1), p[1] + ny * p[2] * 0.85 * i / (n - 1)));
    [...pts].reverse().forEach((p, i) => { const k = (n - 1 - i) / (n - 1); ctx.lineTo(p[0] - nx * p[2] * 0.85 * k, p[1] - ny * p[2] * 0.85 * k); });
    ctx.closePath(); ctx.fill();
  }
  const p = cam.project(pos.x, pos.y, pos.z);
  paintBall(ctx, p.x, p.y, Math.max(3, BALL.radius * BALL_VISUAL * p.s), spin);
  return p;
}
