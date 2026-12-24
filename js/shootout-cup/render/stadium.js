/**
 * Estadio: cielo nocturno, torres de iluminación, tribunas con público, carteles,
 * césped con cortes y líneas reglamentarias. Todo se pre-renderiza en lienzos fuera de
 * pantalla cuando cambia el tamaño (o los colores de los equipos) y luego se copia.
 *
 * El público tiene dos cuadros (normal / saltando) para las celebraciones.
 */
import { GOAL } from '../core/config.js';
import { createRng } from '../core/rng.js';

const NEUTRAL_CLOTHES = ['#2b2f3a', '#3c4250', '#1f2229', '#5a5f6b', '#e5e5e5', '#7a2f2f', '#2f4a7a', '#30302e'];

function makeCanvas(cam, scale) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(cam.W * scale));
  c.height = Math.max(1, Math.round(cam.H * scale));
  const ctx = c.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { c, ctx };
}

function poly(ctx, cam, pts) {
  ctx.beginPath();
  pts.forEach(([x, y, z], i) => {
    const p = cam.project(x, y, z);
    if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
  });
  ctx.closePath();
}

/** Línea pintada sobre el césped, con ancho real en metros. */
function groundLine(ctx, cam, x1, z1, x2, z2, w = 0.12) {
  const dx = x2 - x1, dz = z2 - z1;
  const len = Math.hypot(dx, dz) || 1;
  const nx = (-dz / len) * w / 2, nz = (dx / len) * w / 2;
  const zMax = cam.camZ - 0.6;
  const cz1 = Math.min(z1, zMax), cz2 = Math.min(z2, zMax);
  poly(ctx, cam, [[x1 + nx, 0, cz1 + nz], [x2 + nx, 0, cz2 + nz], [x2 - nx, 0, cz2 - nz], [x1 - nx, 0, cz1 - nz]]);
  ctx.fill();
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

const STAND = { boardZ: -8.5, lowerZ0: -11, lowerZ1: -29, lowerY0: 1.3, lowerY1: 11.5, upperZ0: -30, upperZ1: -44, upperY0: 13.5, upperY1: 24 };

function standY(z, z0, z1, y0, y1) { return y0 + (y1 - y0) * ((z - z0) / (z1 - z0)); }

function drawSky(ctx, cam) {
  const g = ctx.createLinearGradient(0, 0, 0, cam.horizon);
  g.addColorStop(0, '#050a16');
  g.addColorStop(1, '#16233d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cam.W, cam.H);
}

function drawStandStructure(ctx, cam) {
  const { lowerZ0, lowerZ1, lowerY0, lowerY1, upperZ0, upperZ1, upperY0, upperY1 } = STAND;
  // Grada superior y techo.
  ctx.fillStyle = '#101a2c';
  poly(ctx, cam, [[-80, upperY0, upperZ0], [80, upperY0, upperZ0], [80, upperY1, upperZ1], [-80, upperY1, upperZ1]]);
  ctx.fill();
  ctx.fillStyle = '#0a0f1a';
  poly(ctx, cam, [[-80, upperY1, upperZ1], [80, upperY1, upperZ1], [80, upperY1 + 30, upperZ1 - 4], [-80, upperY1 + 30, upperZ1 - 4]]);
  ctx.fill();
  // Bandeja intermedia (palcos).
  ctx.fillStyle = '#1b2436';
  poly(ctx, cam, [[-80, lowerY1, lowerZ1], [80, lowerY1, lowerZ1], [80, upperY0, upperZ0], [-80, upperY0, upperZ0]]);
  ctx.fill();
  const palco = cam.project(0, (lowerY1 + upperY0) / 2, (lowerZ1 + upperZ0) / 2);
  ctx.fillStyle = 'rgba(255, 214, 140, 0.22)';
  for (let x = -60; x <= 60; x += 4) {
    const a = cam.project(x, lowerY1 + 0.7, lowerZ1 - 0.5);
    const b = cam.project(x + 2.6, lowerY1 + 1.6, lowerZ1 - 0.5);
    ctx.fillRect(a.x, b.y, b.x - a.x, a.y - b.y);
  }
  void palco;
  // Grada inferior.
  ctx.fillStyle = '#18233a';
  poly(ctx, cam, [[-80, lowerY0, lowerZ0], [80, lowerY0, lowerZ0], [80, lowerY1, lowerZ1], [-80, lowerY1, lowerZ1]]);
  ctx.fill();
  // Escalones.
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  for (let z = lowerZ0; z >= lowerZ1; z -= 0.85) {
    const y = standY(z, lowerZ0, lowerZ1, lowerY0, lowerY1);
    const a = cam.project(-80, y, z), b = cam.project(80, y, z);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // Muro y vallas delante de la grada.
  ctx.fillStyle = '#0d1422';
  poly(ctx, cam, [[-80, 0, lowerZ0 + 0.4], [80, 0, lowerZ0 + 0.4], [80, lowerY0, lowerZ0], [-80, lowerY0, lowerZ0]]);
  ctx.fill();
}

function drawPerson(ctx, x, y, s, body, head, jump) {
  const w = Math.max(1.2, 0.42 * s), h = Math.max(1.6, 0.55 * s);
  const top = y - h - (jump ? 0.22 * s : 0);
  ctx.fillStyle = body;
  ctx.fillRect(x - w / 2, top, w, h);
  ctx.fillStyle = head;
  const r = Math.max(0.7, 0.13 * s);
  ctx.beginPath(); ctx.arc(x, top - r * 0.9, r, 0, Math.PI * 2); ctx.fill();
  if (jump && s > 5) {
    ctx.strokeStyle = body;
    ctx.lineWidth = Math.max(1, 0.1 * s);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, top + 1); ctx.lineTo(x - w * 0.9, top - h * 0.6);
    ctx.moveTo(x + w / 2, top + 1); ctx.lineTo(x + w * 0.9, top - h * 0.6);
    ctx.stroke();
  }
}

const SKIN_TONES = ['#f1c7a5', '#d9a87f', '#b98760', '#8d5e3f', '#5e3d29'];

function drawCrowd(ctx, cam, colors, jump, seed) {
  const rng = createRng(seed);
  const [home, away] = colors;
  const tiers = [
    { z0: STAND.lowerZ0 - 0.4, z1: STAND.lowerZ1, y0: STAND.lowerY0, y1: STAND.lowerY1 },
    { z0: STAND.upperZ0 - 0.4, z1: STAND.upperZ1, y0: STAND.upperY0, y1: STAND.upperY1 },
  ];
  for (const tier of tiers) {
    for (let z = tier.z1; z <= tier.z0; z += 0.85) { // de atrás hacia adelante
      const y = standY(z, tier.z0 + 0.4, tier.z1, tier.y0, tier.y1);
      const s = cam.scaleAt(z);
      const halfVisible = (cam.W / 2) / s + 2;
      for (let x = -halfVisible; x <= halfVisible; x += 0.62) {
        if (rng.chance(0.08)) continue; // asientos vacíos
        const side = x < 0 ? 0 : 1;
        const r = rng.next();
        let body;
        if (r < 0.62) {
          const team = rng.chance(0.82) ? (side === 0 ? home : away) : (side === 0 ? away : home);
          body = rng.pick(team);
        } else body = rng.pick(NEUTRAL_CLOTHES);
        const p = cam.project(x + rng.range(-0.12, 0.12), y, z);
        const j = jump && rng.chance(0.7);
        drawPerson(ctx, p.x, p.y, s, shade(body, rng.range(-0.35, 0.05)), rng.pick(SKIN_TONES), j);
      }
    }
  }
}

function drawBoards(ctx, cam) {
  const z = STAND.boardZ;
  const texts = ['LAqP', 'PES 2018', 'laqp.website', 'SHOOTOUT CUP', 'ARCADE'];
  const colors = ['#0d3b3a', '#1a2740', '#123a2c', '#2a1f3d', '#0f2f45'];
  let i = 0;
  for (let x = -40; x < 40; x += 6, i += 1) {
    const a = cam.project(x, 0.8, z), b = cam.project(x + 6, 0, z);
    const bg = colors[i % colors.length];
    ctx.fillStyle = bg;
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.55)' : 'rgba(34,205,187,0.7)';
    const size = Math.max(6, (b.y - a.y) * 0.42);
    ctx.font = `800 ${size}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texts[i % texts.length], (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  const l = cam.project(-60, 0, z), r = cam.project(60, 0, z);
  ctx.fillRect(l.x, l.y, r.x - l.x, 2);
}

function drawPitch(ctx, cam) {
  const zFar = STAND.boardZ;
  const zNear = cam.camZ - 0.6;
  const greens = ['#2f8a3c', '#2a7d36'];
  let k = 0;
  for (let z = zFar; z < zNear; z += 2.75, k += 1) {
    ctx.fillStyle = greens[k % 2];
    const z2 = Math.min(zNear, z + 2.75);
    poly(ctx, cam, [[-120, 0, z], [120, 0, z], [120, 0, z2], [-120, 0, z2]]);
    ctx.fill();
  }
  // Iluminación: foco sobre el área y bordes más oscuros.
  const c = cam.project(0, 0, 3);
  const glow = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, cam.W * 0.75);
  glow.addColorStop(0, 'rgba(255,255,230,0.10)');
  glow.addColorStop(1, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = glow;
  const top = cam.project(0, 0, zFar).y;
  ctx.fillRect(0, top, cam.W, cam.H - top);

  // Líneas.
  ctx.fillStyle = 'rgba(245,250,245,0.88)';
  groundLine(ctx, cam, -40, 0, 40, 0);                       // línea de meta
  groundLine(ctx, cam, -9.16, 0, -9.16, 5.5);                // área chica
  groundLine(ctx, cam, 9.16, 0, 9.16, 5.5);
  groundLine(ctx, cam, -9.16, 5.5, 9.16, 5.5);
  groundLine(ctx, cam, -20.16, 0, -20.16, 16.5);             // área grande
  groundLine(ctx, cam, 20.16, 0, 20.16, 16.5);
  groundLine(ctx, cam, -20.16, 16.5, 20.16, 16.5);
  // Punto penal.
  const spot = cam.project(0, 0, 11);
  ctx.beginPath();
  ctx.ellipse(spot.x, spot.y, 0.13 * spot.s, 0.05 * spot.s, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawLights(ctx, cam) {
  for (const side of [-1, 1]) {
    const x = cam.W / 2 + side * cam.W * 0.42;
    const y = Math.max(18, cam.horizon * 0.12);
    const g = ctx.createRadialGradient(x, y, 2, x, y, cam.W * 0.35);
    g.addColorStop(0, 'rgba(255,255,240,0.55)');
    g.addColorStop(0.15, 'rgba(255,250,220,0.18)');
    g.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cam.W, cam.horizon + 40);
    ctx.fillStyle = '#fffbe6';
    for (let i = 0; i < 4; i += 1) for (let j = 0; j < 2; j += 1) {
      ctx.fillRect(x - 16 + i * 8, y - 6 + j * 7, 6, 5);
    }
  }
}

/** Sombras de los postes sobre el césped (parte del fondo fijo). */
function drawGoalShadow(ctx, cam) {
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  poly(ctx, cam, [[-GOAL.halfWidth, 0, 0], [GOAL.halfWidth, 0, 0], [GOAL.halfWidth + 0.6, 0, -2.2], [-GOAL.halfWidth - 0.6, 0, -2.2]]);
  ctx.fill();
}

export function buildStadium(cam, { colors = [['#75aadb', '#ffffff'], ['#d1202f', '#ffffff']], scale = 1, seed = 7 } = {}) {
  const base = makeCanvas(cam, scale);
  drawSky(base.ctx, cam);
  drawStandStructure(base.ctx, cam);
  drawLights(base.ctx, cam);
  drawPitch(base.ctx, cam);
  drawBoards(base.ctx, cam);
  drawGoalShadow(base.ctx, cam);
  const crowdA = makeCanvas(cam, scale);
  drawCrowd(crowdA.ctx, cam, colors, false, seed);
  const crowdB = makeCanvas(cam, scale);
  drawCrowd(crowdB.ctx, cam, colors, true, seed);
  return { base: base.c, crowd: [crowdA.c, crowdB.c] };
}

export { shade };
