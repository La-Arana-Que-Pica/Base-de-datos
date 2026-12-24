/**
 * Interfaz dentro del lienzo: flecha de apuntado, barra de potencia vertical, indicador
 * del disparo rival (pelota semitransparente), cursor de guantes y carteles.
 *
 * Flecha: es un objeto 3D (sale de la pelota hacia el destino elegido) con su sombra en el
 * césped. Es corta a propósito: muestra la DIRECCIÓN, no el punto de impacto. Como la
 * proyección conserva las rectas, prolongarla mentalmente lleva a la mira (sin dispersión,
 * elevación por potencia ni efecto), pero eso queda a criterio del usuario.
 */
import { AIM, BALL, GOAL, KEEPER, POWER_LEVELS } from '../core/config.js';
import { ballOrientation, paintBall, spinBall } from './ball.js';

const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
/** Tipografía angosta y pesada de los carteles: usa la primera que tenga el dispositivo. */
const DISPLAY = '"Bahnschrift Condensed", "Barlow Condensed", "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif';
const COL = { track: 'rgba(8,14,24,0.78)', ink: '#f5f8fb' };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// En /en/, /pt/, /it/ y /ar/ traduce los rótulos del canvas (js/page-i18n.js).
const localized = text => (typeof text === 'string' && globalThis.laqpT ? globalThis.laqpT(text) : text);

function label(ctx, text, x, y, align = 'center', size = 13, color = COL.ink, max = 0) {
  text = localized(text);
  ctx.font = `800 ${size}px ${FONT}`;
  if (max) { const w = ctx.measureText(text).width; if (w > max) ctx.font = `800 ${Math.floor(size * max / w)}px ${FONT}`; }
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** Ubicación de la barra de potencia: lado derecho, vertical, sin tapar arco ni pateador. */
export function hudLayout(cam) {
  // En vertical el lienzo de 960 se reduce a menos de la mitad: textos y barra crecen para seguir siendo legibles.
  const unit = Math.max(12, cam.W * (cam.portrait ? 0.03 : 0.018));
  const w = unit * 1.25;
  const x = cam.W - w - unit * 1.6;
  const top = Math.max(unit * 6, cam.H * 0.17);   // debajo de los botones de pausa y sonido
  // En vertical el pateador zurdo arranca contra el borde derecho: la barra termina sobre su cabeza.
  const kickerHead = cam.project(1.3, 2.05, 12.95).y - unit * 1.2;
  const bottom = cam.portrait ? Math.max(top + cam.H * 0.25, Math.min(kickerHead, cam.H * 0.6)) : cam.H * 0.84;
  return { unit, power: { x, y: top, w, h: bottom - top } };
}

/* ── Flecha de apuntado ─────────────────────────────────────────────── */
const ORIGIN = { x: 0, y: BALL.radius + 0.02, z: BALL.spotZ - 0.25 };

function aimPoint(u, v) {
  return { x: u * AIM.dirRange, y: AIM.heightMin + v * AIM.heightRange, z: 0 };
}

export function arrowGeometry(u, v) {
  const A = aimPoint(u, v);
  let dx = A.x - ORIGIN.x, dy = A.y - ORIGIN.y, dz = A.z - ORIGIN.z;
  const len = Math.hypot(dx, dy, dz);
  dx /= len; dy /= len; dz /= len;
  let px = -dz, pz = dx;                       // perpendicular horizontal
  const pl = Math.hypot(px, pz) || 1; px /= pl; pz /= pl;
  const L = AIM.arrowLength, head = 0.75, sw = 0.09, hw = 0.3;
  const at = (s, side) => ({ x: ORIGIN.x + dx * s + px * side, y: ORIGIN.y + dy * s, z: ORIGIN.z + dz * s + pz * side });
  return [at(0.25, sw), at(L - head, sw), at(L - head, hw), at(L, 0), at(L - head, -hw), at(L - head, -sw), at(0.25, -sw)];
}

function tracePoly(ctx, cam, pts, flat = false) {
  ctx.beginPath();
  pts.forEach((p, i) => {
    const s = cam.project(p.x, flat ? 0 : p.y, p.z);
    if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y);
  });
  ctx.closePath();
}

/**
 * Color de la dirección elegida, según cuánto falta para el borde del arco (m; negativo = ya está afuera):
 * verde bien adentro → amarillo cerca del palo o el travesaño → naranja en el límite → rojo afuera.
 * Sólo habla de la dirección: la potencia, la precisión del pateador y el arquero pueden cambiar el final.
 */
const AIM_STOPS = [[-0.16, [255, 59, 48]], [0.1, [255, 138, 31]], [0.45, [255, 216, 46]], [0.95, [74, 235, 104]]];
export function aimMargin(u, v) {
  const { x, y } = aimPoint(u, v);
  return Math.min(GOAL.halfWidth - Math.abs(x), GOAL.height - y);
}
export function aimColour(u, v) {
  const m = aimMargin(u, v), last = AIM_STOPS.length - 1;
  let rgb = AIM_STOPS[m <= AIM_STOPS[0][0] ? 0 : last][1];
  for (let i = 0; i < last; i += 1) {
    const [a, from] = AIM_STOPS[i], [b, to] = AIM_STOPS[i + 1];
    if (m > a && m < b) { const k = (m - a) / (b - a); rgb = from.map((c, n) => Math.round(c + (to[n] - c) * k)); }
  }
  return `rgb(${rgb.join(',')})`;
}

/**
 * stage: 'dir' (oscila horizontal, apoyada en el césped) · 'height' (oscila en altura) ·
 * 'locked' (ya elegida, durante la potencia y la carrera).
 */
export function drawAimArrow(ctx, cam, { u, v, stage, now = 0 }) {
  const vv = stage === 'dir' ? 0 : v;
  const pts = arrowGeometry(u, vv);
  ctx.save();
  // Recorrido posible (guía tenue): muestra el rango, no el destino.
  if (stage !== 'locked') {
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.setLineDash([3, 7]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 24; i += 1) {
      const k = i / 24;
      const g = stage === 'dir' ? arrowGeometry(-1 + 2 * k, 0)[3] : arrowGeometry(u, k)[3];
      const s = cam.project(g.x, g.y, g.z);
      if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Sombra en el césped: da la lectura de altura.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  tracePoly(ctx, cam, pts, true);
  ctx.fill();
  // Cuerpo de la flecha.
  const tail = cam.project(pts[0].x, pts[0].y, pts[0].z), tip = cam.project(pts[3].x, pts[3].y, pts[3].z);
  const grad = ctx.createLinearGradient(tail.x, tail.y, tip.x, tip.y);
  const hot = aimColour(u, vv);
  grad.addColorStop(0, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.45, hot);
  grad.addColorStop(1, hot);
  const pulse = stage === 'locked' ? 0 : 0.5 + 0.5 * Math.sin(now * 9);
  ctx.shadowColor = hot;
  ctx.shadowBlur = 6 + pulse * 8;
  tracePoly(ctx, cam, pts);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(6,12,20,0.9)';
  ctx.stroke();
  ctx.restore();
}

/* ── Potencia (vertical, lado derecho) ──────────────────────────────── */
const LEVEL_COLOURS = { soft: '#2fc6b4', medium: '#5fd07a', strong: '#f5b63f', excess: '#f0523d' };
export const POWER_ZONES = Object.freeze(POWER_LEVELS.map(l => ({ ...l, color: LEVEL_COLOURS[l.id] })));

export function drawPowerBar(ctx, cam, L, value, state) {
  const b = L.power;
  const yAt = (p) => b.y + b.h * (1 - p);
  const base = state === 'idle' ? 0.55 : 1;
  ctx.save();
  ctx.globalAlpha = base;
  const side = L.unit * 1.15;                     // el fondo abarca los rótulos: sobre la tribuna no se leían
  roundRect(ctx, b.x - side, b.y - 5, b.w + side + 5, b.h + 10, 9); ctx.fillStyle = COL.track; ctx.fill();
  for (const z of POWER_ZONES) {
    ctx.fillStyle = z.color;
    ctx.globalAlpha = base * 0.28;
    ctx.fillRect(b.x, yAt(z.to), b.w, yAt(z.from) - yAt(z.to));
  }
  ctx.globalAlpha = base;
  const now = POWER_ZONES.find(z => value < z.to) || POWER_ZONES[POWER_ZONES.length - 1];
  if (state !== 'idle') {                          // cada tramo se llena con su color: se ve en qué nivel está
    for (const z of POWER_ZONES) {
      if (value <= z.from) break;
      ctx.fillStyle = z.color;
      ctx.fillRect(b.x, yAt(Math.min(value, z.to)), b.w, yAt(z.from) - yAt(Math.min(value, z.to)));
    }
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ctx.fillRect(b.x, yAt(value), b.w * 0.36, b.h * value);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(b.x - 7, yAt(value) - 2.5, b.w + 14, 5);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const size = Math.round(L.unit * (cam.portrait ? 0.74 : 0.58));
  for (const z of POWER_ZONES) {
    if (z.from > 0) ctx.fillRect(b.x - 3, yAt(z.from) - 1, b.w + 6, 2);
    ctx.save();
    ctx.translate(b.x - L.unit * 0.6, (yAt(z.from) + yAt(z.to)) / 2);
    ctx.rotate(-Math.PI / 2);
    label(ctx, z.label, 0, 0, 'center', size, state !== 'idle' && z === now ? '#ffffff' : z.color, (yAt(z.from) - yAt(z.to)) * 0.9);
    ctx.restore();
  }
  label(ctx, state === 'done' ? 'POTENCIA ✓' : 'POTENCIA', b.x + b.w + 4, b.y - L.unit * 1.05, 'right', Math.round(L.unit * 0.85), state === 'active' ? COL.ink : 'rgba(245,248,251,0.7)');
  ctx.restore();
}

/* ── Atajar ─────────────────────────────────────────────────────────── */
function easeOutBack(t) {
  const c = 1.7;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}

const MARK = ballOrientation();

/**
 * Indicador del disparo rival: pequeño balón semitransparente.
 * age/duration en segundos (los tiempos los define difficulty.js; acá sólo cambia el aspecto).
 * Aparece con un «pop» breve y se desvanece encogiéndose apenas.
 */
export function drawShotMarker(ctx, cam, target, age, duration, alpha = 0.75) {
  if (age < 0 || age > duration) return;
  const p = cam.project(target.x, target.y, 0);
  const r = Math.max(7, BALL.radius * 1.35 * p.s);
  const k = age / duration;
  const appear = Math.min(1, age / 0.09);
  const fade = k > 0.72 ? 1 - (k - 0.72) / 0.28 : 1;
  const scale = (appear < 1 ? 0.55 + 0.45 * easeOutBack(appear) : 1) * (k > 0.72 ? 0.85 + 0.15 * fade : 1);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, appear * 1.4) * fade) * alpha;
  // Halo oscuro: separa el balón de la red blanca y del público.
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = r * 0.6;
  ctx.fillStyle = 'rgba(10,16,26,0.55)';
  ctx.beginPath(); ctx.arc(p.x, p.y, r * scale * 1.12, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  paintBall(ctx, p.x, p.y, r * scale, spinBall(MARK, [0.4, -2.2, 0.3], age));
  ctx.strokeStyle = 'rgba(12,18,28,0.9)';
  ctx.lineWidth = Math.max(1.2, r * 0.1);
  ctx.beginPath(); ctx.arc(p.x, p.y, r * scale, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

/**
 * Guante de baja poligonización visto de frente (la palma). Unidad = alto de la mano; el pulgar va hacia adentro (x > 0).
 * Luz desde arriba a la izquierda, igual que en los personajes: cada dedo tiene cara clara, cara oscura y yema.
 */
const FINGERS = [[-0.4, 0.33, 0.07], [-0.19, 0.46, 0], [0.03, 0.47, 0], [0.25, 0.38, -0.05]];   // [x, punta, inclinación]
const GLOVE = (() => {
  const out = [], w = 0.105;
  const add = (tone, ...pts) => out.push({ tone, pts });
  add('strapDark', [-0.33, -0.36], [0.31, -0.36], [0.36, -0.62], [-0.38, -0.62]);        // puño
  add('strap', [-0.33, -0.36], [-0.02, -0.36], [-0.05, -0.62], [-0.38, -0.62]);
  add('band', [-0.345, -0.43], [0.33, -0.43], [0.345, -0.53], [-0.365, -0.53]);
  add('dark', [0.3, -0.24], [0.4, 0.04], [0.66, 0.2], [0.72, 0.08], [0.5, -0.2], [0.31, -0.37]);   // pulgar
  add('light', [0.38, 0.0], [0.6, 0.24], [0.7, 0.2], [0.72, 0.08], [0.5, -0.04]);
  for (const [x, top, lean] of FINGERS) {
    const tx = x - lean, base = 0.02;
    add('light', [x - w, base], [tx - w, top - 0.08], [tx - w * 0.4, top], [tx, top], [x + 0.01, base]);
    add('mid', [x + 0.01, base], [tx, top], [tx + w * 0.5, top - 0.01], [tx + w, top - 0.09], [x + w, base]);
    add('tip', [tx - w, top - 0.08], [tx - w * 0.4, top], [tx + w * 0.5, top - 0.01], [tx + w, top - 0.09], [tx, top - 0.13]);
  }
  add('light', [-0.5, 0.06], [-0.07, 0.09], [-0.1, -0.16], [-0.42, -0.2]);               // palma: cuatro planos
  add('mid', [-0.07, 0.09], [0.36, 0.05], [0.37, -0.14], [-0.1, -0.16]);
  add('mid', [-0.42, -0.2], [-0.1, -0.16], [-0.04, -0.37], [-0.34, -0.37]);
  add('dark', [-0.1, -0.16], [0.37, -0.14], [0.32, -0.37], [-0.04, -0.37]);
  add('tip', [-0.36, -0.02], [-0.1, 0.02], [-0.13, -0.11], [-0.34, -0.12]);              // refuerzo de látex
  return out;
})();
const GLOVE_TONES = {
  live: { tip: '#fbffe2', light: '#dcff62', mid: '#b2dd33', dark: '#7ea51d', strap: '#2b3c50', strapDark: '#17222f', band: '#22cdbb' },
  wait: { tip: '#ffffff', light: '#e4ebf1', mid: '#c0cbd5', dark: '#8d9aa7', strap: '#465463', strapDark: '#2b3642', band: '#7fa9a5' },
};

/** Ancho total del par de guantes (m). Es la zona que cubren: ahí adentro se ataja un remate de media a fuerte potencia. */
export const GLOVE_SPAN = 0.92;

/**
 * Los guantes del usuario en modo arquero: son su único cursor. Están centrados en el punto adonde van las manos y miden,
 * en el arco, lo que cubren (core/keeper.js → handReach). `lean` (−1 … 1): se inclinan hacia donde se mueven.
 */
export function drawGloveCursor(ctx, cam, target, locked, lean = 0) {
  const p = cam.project(target.x, target.y, KEEPER.lineZ), s = Math.max(17, GLOVE_SPAN * p.s / 2.02), tone = locked ? GLOVE_TONES.wait : GLOVE_TONES.live;
  const hand = (side, paint) => {
    ctx.save();
    ctx.translate(p.x + side * s * 0.5, p.y + side * lean * s * 0.1);
    ctx.rotate(side * -0.1 + lean * 0.3);
    ctx.scale(side * -0.86, -1);
    paint();
    ctx.restore();
  };
  const trace = () => { ctx.beginPath(); for (const { pts } of GLOVE) { pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * s, y * s)); ctx.closePath(); } };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.globalAlpha = locked ? 0.85 : 1;
  ctx.save();                                    // sombra sobre la red: separa los guantes del fondo
  ctx.translate(s * 0.1, s * 0.16);
  ctx.fillStyle = 'rgba(3,7,13,.38)';
  for (const side of [-1, 1]) hand(side, () => { trace(); ctx.fill('nonzero'); });
  ctx.restore();
  for (const side of [-1, 1]) {
    hand(side, () => {
      trace();
      ctx.lineWidth = Math.max(3, s * 0.13);
      ctx.strokeStyle = '#0a121c';
      ctx.stroke();
      for (const { tone: name, pts } of GLOVE) {
        ctx.fillStyle = ctx.strokeStyle = tone[name];
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * s, y * s));
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(20,34,20,.55)';    // separación entre los dedos
      ctx.lineWidth = Math.max(1, s * 0.035);
      ctx.beginPath();
      for (let i = 0; i < 3; i += 1) { const [x, top, a] = FINGERS[i], [x2, top2, b] = FINGERS[i + 1]; ctx.moveTo((x + x2) / 2 * s, 0.05 * s); ctx.lineTo(((x - a) + (x2 - b)) / 2 * s, (Math.min(top, top2) - 0.08) * s); }
      ctx.stroke();
    });
  }
  ctx.restore();
}

/* ── Carteles ───────────────────────────────────────────────────────── */
export const BANNER_TIME = 2.1;
const TONES = { goal: ['#ffd166', '#ff9f3d'], save: ['#8ff5e6', '#22cdbb'], miss: ['#ffffff', '#ff7a59'], drama: ['#ffffff', '#ffb238'], win: ['#fff3c4', '#ffb238'], sad: ['#dbe6f2', '#7f93ab'] };
const DARK = 'rgba(9,14,24,.93)';

/** Dónde va el cartel: entre el borde de arriba y el travesaño, sin tapar arco, arquero ni pelota. */
export function bannerBox(cam, top = false) {
  const bar = cam.project(0, 2.75, 0).y, room = Math.max(60, bar - 14), h = Math.min(cam.W * (cam.portrait ? 0.15 : 0.092), room * 0.74, 128);
  return { h, y: top ? cam.H * (cam.portrait ? 0.14 : 0.13) : Math.max(h * 0.62 + 6, bar - h * 0.72) };
}

/**
 * Cinta inclinada: entra desde la izquierda, el texto llega un instante después y sale hacia la derecha.
 * tone: goal · save · miss · drama · win · sad. `team`: color del equipo que se beneficia (canto de la cinta).
 */
export function drawBanner(ctx, cam, { title, subtitle, tone = 'goal', team = null, age = 0, time = BANNER_TIME, top = false }) {
  if (age < 0 || age > time) return;
  const { h, y } = bannerBox(cam, top), [light, main] = TONES[tone] || TONES.goal, ease = (t) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;
  const enter = ease(age / 0.26), text = ease((age - 0.09) / 0.28), leave = Math.max(0, Math.min(1, (age - time + 0.24) / 0.24)) ** 2;
  const heading = String(localized(title)).toUpperCase(), rtl = globalThis.document?.documentElement?.dir === 'rtl', arabic = /[\u0600-\u06ff]/.test(heading);
  const face = (size, weight) => `${arabic ? '' : 'italic '}${weight} ${Math.round(size)}px ${DISPLAY}`;
  let size = h * (subtitle ? 0.58 : 0.66);
  ctx.save();
  ctx.font = face(size, 900);
  let w = ctx.measureText(heading).width;
  const max = cam.W * 0.8;
  if (w > max) { size *= max / w; ctx.font = face(size, 900); w = max; }
  const half = Math.max(w / 2 + h * 0.62, cam.W * 0.16), skew = h * 0.24, cx = cam.W / 2, up = y - h / 2;
  const dir = rtl ? -1 : 1, X = (x) => (rtl ? cam.W - x : x);
  const slab = (x0, x1, y0, y1, colour) => {      // paralelogramo que se descubre de un lado al otro
    const L = x0 + (x1 - x0) * leave, R = x0 + (x1 - x0) * enter; if (R <= L) return;
    const k = (v) => -skew * ((v - up) / h - 0.5);
    ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(X(L + k(y0)), y0); ctx.lineTo(X(R + k(y0)), y0); ctx.lineTo(X(R + k(y1)), y1); ctx.lineTo(X(L + k(y1)), y1); ctx.closePath(); ctx.fill();
  };
  slab(0, cam.W, y - h * 0.06, y + h * 0.13, 'rgba(9,14,24,.4)');                         // hilo que cruza la pantalla
  slab(cx - half, cx + half, up, up + h, DARK);
  slab(cx - half - h * 0.2, cx - half - h * 0.04, up, up + h, team || main);
  slab(cx + half + h * 0.04, cx + half + h * 0.12, up, up + h, main);
  slab(cx - half, cx + half, up + h * 0.93, up + h, main);
  ctx.globalAlpha = Math.max(0, text * (1 - leave * 1.4));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const slide = (1 - text) * -h * 0.5 * dir + leave * h * 0.7 * dir, ty = y - h * (subtitle ? 0.09 : -0.02);
  const g = ctx.createLinearGradient(0, ty - size / 2, 0, ty + size / 2);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, light); g.addColorStop(1, main);
  ctx.fillStyle = g;
  ctx.font = face(size, 900);
  ctx.fillText(heading, cx + slide, ty + size * 0.04, max);
  if (subtitle) {
    ctx.font = face(h * 0.2, 700).replace('italic ', ''); ctx.fillStyle = '#e9eff8';
    ctx.fillText(String(localized(subtitle)), cx + slide * 0.6, y + h * 0.31, half * 1.7);
  }
  ctx.restore();
}

/** Cortina entre penales: tres bandas inclinadas cruzan la pantalla. k: 0 … 1 (a 0,5 está todo tapado). */
export function drawWipe(ctx, cam, k) {
  const W = cam.W, H = cam.H, skew = Math.min(W, H) * 0.35, reach = W + skew * 2;
  const band = (from, to, colour) => {
    const a = -skew + reach * from, b = -skew + reach * to; if (b <= a) return;
    ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(a + skew / 2, 0); ctx.lineTo(b + skew / 2, 0); ctx.lineTo(b - skew / 2, H); ctx.lineTo(a - skew / 2, H); ctx.closePath(); ctx.fill();
  };
  const e = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
  const head = e(k / 0.5), tail = e((k - 0.5) / 0.5);
  band(tail, Math.min(1, head * 1.0), '#171c26');
  if (head < 1) { band(head, Math.min(1, head + 0.06), '#ff8a2b'); band(Math.min(1, head + 0.06), Math.min(1, head + 0.085), '#22cdbb'); }
  if (tail > 0) { band(tail - 0.06, tail, '#ff8a2b'); band(tail - 0.085, tail - 0.06, '#22cdbb'); }
}

/** Mira del modo Intuición: el punto elegido para patear. */
export function drawReticle(ctx, cam, { x, y, now = 0 }) {
  const p = cam.project(x, y, 0), r = Math.max(13, cam.W * (cam.portrait ? 0.03 : 0.018)) * (1 + Math.sin(now * 5) * 0.04);
  ctx.save();
  for (const [c, w] of [['rgba(5,10,20,.85)', r * 0.34], ['#ff9f3d', r * 0.16]]) {
    ctx.strokeStyle = c; ctx.lineWidth = w;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
  }
  paintBall(ctx, p.x, p.y, r * 0.62, MARK);
  ctx.restore();
}

export function drawHint(ctx, cam, text, y) {
  label(ctx, text, cam.W / 2, y ?? cam.H - 18, 'center', Math.round(Math.max(13, cam.W * (cam.portrait ? 0.034 : 0.017))), 'rgba(245,248,251,0.92)', cam.W * 0.94);
}

/** Nombre del control activo, debajo de la pelota. */
export function drawStageLabel(ctx, cam, text) {
  const b = cam.project(0, 0, BALL.spotZ);
  label(ctx, text, b.x, b.y + Math.max(26, cam.W * (cam.portrait ? 0.05 : 0.034)), 'center', Math.round(Math.max(13, cam.W * (cam.portrait ? 0.038 : 0.019))), '#7dffe0');
}
