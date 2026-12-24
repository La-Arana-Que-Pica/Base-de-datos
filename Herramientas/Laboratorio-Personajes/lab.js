/**
 * Laboratorio de personajes (etapa B). Local, no publicado (Herramientas está excluido).
 * Usa el roster real (equipos y uniformes) y las descripciones de personajes.json
 * (Herramientas/Generadores/penales_apariencia.py --lab …).
 */
import { loadRoster } from '/js/shootout-cup/data/roster.js';
import { createRenderer } from '/js/shootout-cup/render/renderer.js';
import { kickerFrame, POSES } from '/js/shootout-cup/render/animations.js';
import { KEEPER } from '/js/shootout-cup/core/config.js';
import { EXPRESSIONS } from '/js/shootout-cup/render/cartoon/look.js';
import { paintHead, clearHeadCache } from '/js/shootout-cup/render/cartoon/head.js';
import { drawCartoonKicker, drawCartoonKeeper, cartoonCharacters } from '/js/shootout-cup/render/cartoon/body.js';
import { lookOf } from '/js/shootout-cup/render/cartoon/look.js';

const $ = (id) => document.getElementById(id);
const { roster } = await loadRoster();
const lab = await (await fetch('./personajes.json', { cache: 'no-cache' })).json();

const teamOf = new Map();
for (const t of roster.teams) for (const id of [...t.kickers, ...t.keepers]) if (!teamOf.has(id)) teamOf.set(id, t);
const players = Object.entries(lab.players).map(([id, d]) => {
  const base = roster.player(id);
  const p = { ...(base || { id, name: d.name, height: d.look.body.h, ap: {} }), look: d.look };
  delete p.__look;
  return { id, data: d, player: p, team: teamOf.get(id) };
});

/* Cámara simple para fichas (sin perspectiva). */
function flatCam(cx, base, S) {
  return { project: (x, y) => ({ x: cx + x * S, y: base - y * S, s: S }), scaleAt: () => S };
}

function kitFor(entry, gk) {
  const t = entry.team;
  return t ? (gk ? t.kits.gk : t.kits.home) : { base: '#888', accent: '#ccc', sleeves: '#888', shorts: '#333', socks: '#888', pattern: 'solid' };
}

function card(entry) {
  const el = document.createElement('article');
  el.className = 'card';
  const scan = entry.data.look.src === 'scan';
  el.innerHTML = `<h3><span>${entry.player.name}</span><span class="badge ${scan ? 'scan' : 'editor'}">${scan ? 'Cara escaneada' : 'Editor'}</span></h3>
    <small>${entry.team ? entry.team.name : ''} · ${entry.data.look.hairStyle.kind} · barba ${entry.data.look.beard.kind}${entry.data.look.revisado ? ` · revisado: ${entry.data.look.revisado}` : ''}</small>
    <canvas width="600" height="560"></canvas>`;
  const c = el.querySelector('canvas');
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  // Primeros planos
  for (const [i, view] of ['front', 'back'].entries()) {
    ctx.save(); ctx.translate(150 + i * 300, 120); paintHead(ctx, 62, lookOf(entry.player), view, view === 'front' ? 'neutral' : 'neutral'); ctx.restore();
  }
  // Cuerpo entero: arquero de frente (buzo) y pateador de espaldas (camiseta).
  const S = 150;
  drawCartoonKeeper(ctx, flatCam(150, 548, S), { gloves: KEEPER.readyGloves, player: entry.player, kit: kitFor(entry, true) });
  drawCartoonKicker(ctx, flatCam(450, 548, S), { frame: { pose: POSES.stand, x: 0, z: 0, lift: 0 }, player: entry.player, kit: kitFor(entry, false), number: entry.team?.numbers?.[entry.id] || 10 });
  return el;
}

/* Galería */
$('gallery').replaceChildren(...players.map(card));

/* Expresiones */
function drawExpressions() {
  const entry = players.find(p => p.id === $('expr-player').value) || players[0];
  const c = $('expr'); const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  EXPRESSIONS.forEach((e, i) => {
    ctx.save(); ctx.translate(100 + i * 200, 110); paintHead(ctx, 66, lookOf(entry.player), 'front', e); ctx.restore();
    ctx.fillStyle = '#fff'; ctx.font = '700 16px Segoe UI'; ctx.textAlign = 'center'; ctx.fillText(e, 100 + i * 200, 222);
  });
}
for (const id of ['kicker', 'keeper', 'expr-player']) {
  $(id).replaceChildren(...players.map(p => Object.assign(document.createElement('option'), { value: p.id, textContent: `${p.player.name} (${p.data.look.src === 'scan' ? 'escaneada' : 'editor'})` })));
}
$('keeper').value = players.find(p => p.player.pos === 0)?.id || players[1].id;
$('expr-player').addEventListener('change', drawExpressions);
drawExpressions();

/* Estadio a escala real: el mismo renderer del juego, con y sin el prototipo. */
const oldR = createRenderer($('stage-old'), { maxDpr: 1 });
const newR = createRenderer($('stage-new'), { maxDpr: 1, characters: cartoonCharacters });
for (const r of [oldR, newR]) r.resize();
let t0 = null;
function view(t) {
  const k = players.find(p => p.id === $('kicker').value) || players[0];
  const g = players.find(p => p.id === $('keeper').value) || players[1];
  const runup = 1.15;
  return {
    now: performance.now() / 1000,
    kicker: { player: k.player, kit: kitFor(k, false), number: k.team?.numbers?.[k.id] || 9, frame: kickerFrame(t, { runup, left: k.player.left, mood: t > 0.6 ? 'celebrate' : null, moodT: Math.max(0, t - 0.6) }) },
    keeper: { player: g.player, kit: kitFor(g, true), gloves: KEEPER.readyGloves, fall: 0 },
  };
}
function frame(ts) {
  const t = t0 === null ? -3 : Math.min(2.2, (ts - t0) / 1000 - 1.3);
  const v = view(t);
  oldR.draw(v); newR.draw(v);
  if (t0 !== null && t >= 2.2) t0 = null;
  requestAnimationFrame(frame);
}
$('animar').addEventListener('click', () => { t0 = performance.now(); });
for (const id of ['kicker', 'keeper']) $(id).addEventListener('change', () => clearHeadCache());
requestAnimationFrame(frame);
window.__lab = { players, ready: true };
