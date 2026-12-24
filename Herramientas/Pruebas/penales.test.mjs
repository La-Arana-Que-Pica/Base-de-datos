// Tanda Final (LAqP Arcade · penales): pruebas del núcleo de juego y de los datos.
// Uso: node --test Herramientas/Pruebas/penales.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const mod = (p) => import(pathToFileURL(path.join(ROOT, 'js', 'shootout-cup', p)).href);

const cfg = await mod('core/config.js');
const { GOAL, KEEPER } = cfg;
const bars = await mod('core/bars.js');
const shotMod = await mod('core/shot.js');
const keeperMod = await mod('core/keeper.js');
const resolve = await mod('core/resolve.js');
const ai = await mod('core/ai.js');
const { difficultyParams, progressiveLevel, LEVELS, DEFAULT_LEVEL, migrateLevelKey, levelFromKey } = await mod('core/difficulty.js');
const { createAudio, SOUND_BANK } = await mod('systems/audio.js');
const { createSoundDirector } = await mod('systems/sound-director.js');
const { createShootout } = await mod('core/shootout.js');
const { createRng } = await mod('core/rng.js');
const roster = await mod('data/roster.js');
const { competitionTeams, COMPETITIONS, teamStrength } = await mod('modes/competitions.js');

const KICKER = { st: { pk: 80, fin: 82, kp: 84 } };
const WEAK = { st: { pk: 55, fin: 55, kp: 60 } };
const KEEPER_P = { st: { gk: 82, ref: 84, cat: 80, cov: 80, jmp: 75 } };
const ZERO = { nx: 0, ny: 0 };

function cpuKeeperResult(shot, diff, rng, tendencies = null) {
  const plan = ai.cpuKeeperPlan(KEEPER_P, diff, tendencies, rng);
  const per = ai.cpuPerception(KEEPER_P, rng);
  const gloves = keeperMod.createGloves(KEEPER_P, { speedMul: diff.cpuKeeperSpeed });
  const reaction = diff.cpuReaction * 0.94;
  return resolve.simulateKeeper(shot, gloves, (t) => ai.cpuKeeperTarget(plan, t, shot.target, reaction, per), KEEPER_P).result.result;
}

test('barras: rangos, ida y vuelta y aceleración cerca de los postes', () => {
  for (let ph = 0; ph < 2; ph += 0.01) {
    const u = bars.barValue('dir', ph), v = bars.barValue('height', ph), p = bars.barValue('power', ph);
    assert.ok(u >= -1 && u <= 1 && v >= 0 && v <= 1 && p >= 0 && p <= 1);
  }
  assert.equal(bars.barValue('power', 0.5), 1);
  assert.equal(bars.barValue('power', 1), 0);
  // Mismo Δfase recorre más metros cerca del poste que en el centro.
  const d = 0.01;
  const center = Math.abs(bars.barValue('dir', 0.25 + d) - bars.barValue('dir', 0.25));
  const nearPost = Math.abs(bars.barValue('dir', 0.48) - bars.barValue('dir', 0.48 - d));
  assert.ok(Math.abs(bars.barValue('dir', 0.25)) < 1e-9);
  assert.ok(nearPost > center * 1.05, `${nearPost} vs ${center}`);
  assert.ok(bars.ZONES.dirPost > bars.ZONES.dirCorner && bars.ZONES.dirPost < 1, 'la barra excede los postes');
  assert.ok(bars.ZONES.heightBar < 1, 'la barra de altura excede el travesaño');
});

test('barras: detenerlas congela el valor y la velocidad depende de dificultad y pateador', () => {
  const bar = bars.createBar('power', { hz: 1, startPhase: 0 });
  bar.advance(0.25);
  const v = bar.stop();
  bar.advance(0.3);
  assert.equal(bar.value, v);
  assert.ok(Math.abs(v - 0.5) < 1e-9);
  const easy = bars.barHz('dir', difficultyParams(1), KICKER), hard = bars.barHz('dir', difficultyParams(3), KICKER);
  assert.ok(hard > easy * 1.6, 'la flecha es más rápida en todo el recorrido');
  assert.ok(bars.barHz('power', difficultyParams(3), KICKER) > bars.barHz('power', difficultyParams(1), KICKER) * 1.7);
  // La curva de los extremos es leve: la dificultad no depende sólo de ellos.
  const mid = Math.abs(bars.barValue('dir', 0.26) - bars.barValue('dir', 0.25));
  const edge = Math.abs(bars.barValue('dir', 0.49) - bars.barValue('dir', 0.48));
  assert.ok(edge < mid * 1.4, `${edge} vs ${mid}`);
  assert.ok(bars.barHz('dir', difficultyParams(2), WEAK) > bars.barHz('dir', difficultyParams(2), KICKER));
});

test('remate: la mira de las barras define realmente el destino', () => {
  const rng = createRng(1);
  const a = shotMod.computeShot({ u: 0.4, v: 0.2, p: 0.5 }, KICKER, rng, { noise: ZERO });
  const b = shotMod.computeShot({ u: -0.4, v: 0.2, p: 0.5 }, KICKER, rng, { noise: ZERO });
  assert.ok(Math.abs(a.target.x - 0.4 * 4.3) < 1e-9);
  assert.ok(Math.abs(a.target.x + b.target.x) < 1e-9);
  const end = resolve.STEP && shotMod.ballAt(a, a.T);
  assert.ok(Math.abs(end.x - a.target.x) < 1e-6 && Math.abs(end.y - a.target.y) < 1e-6 && Math.abs(end.z) < 1e-6, 'la trayectoria termina en el destino');
});

test('remate: bajo y a máxima potencia entra; alto y a máxima potencia se va por arriba', () => {
  const rng = createRng(2);
  const low = shotMod.computeShot({ u: 0.5, v: 0.08, p: 1 }, KICKER, rng, { noise: ZERO });
  assert.equal(low.crossing, 'in');
  const high = shotMod.computeShot({ u: 0.5, v: 0.66, p: 1 }, KICKER, rng, { noise: ZERO });
  assert.equal(high.crossing, 'over');
  const highSoft = shotMod.computeShot({ u: 0.5, v: 0.66, p: 0.6 }, KICKER, rng, { noise: ZERO });
  assert.equal(highSoft.crossing, 'in');
  assert.ok(low.speed > highSoft.speed);
});

test('potencia ↔ precisión: compensación continua, sin errores exagerados', () => {
  const d = (p, k = KICKER, u = 0.2) => shotMod.dispersion({ u, v: 0.2, p }, k).sx;
  assert.ok(d(0.3) < d(0.6) && d(0.6) < d(0.75) && d(0.75) < d(1), 'más potencia, menos precisión en todo el recorrido');
  assert.ok(d(1) > d(0.6) * 2.5, 'la zona extrema cuesta mucho más');
  assert.ok(d(0.75) < 0.12 && d(0.4) < 0.06, 'el buen pateador es preciso con potencia normal');
  assert.ok(d(0.6, WEAK) > d(0.6) * 1.5, 'el pateador impreciso dispersa más');
  assert.ok(shotMod.dispersion({ u: 0.8, v: 0.2, p: 0.6 }, KICKER).sx > d(0.6), 'cerca del palo, más error lateral');
  // Velocidad lineal: suave da tiempo al arquero.
  const slow = shotMod.shotSpeed(0.4, KICKER), fast = shotMod.shotSpeed(1, KICKER);
  assert.ok(fast / slow > 1.5);
  // Apertura determinística sólo en la zona extrema y hacia el palo elegido.
  assert.equal(shotMod.outwardDrift(0.7, 0.7, KICKER), 0);
  assert.ok(shotMod.outwardDrift(0.7, 1, KICKER) > 0.15 && shotMod.outwardDrift(-0.7, 1, KICKER) < -0.15);
  assert.ok(shotMod.outwardDrift(0.7, 1, WEAK) > shotMod.outwardDrift(0.7, 1, KICKER));
});

test('potencia: cuatro niveles; más fuerza es menos precisión, sin que la excesiva sea un error seguro', () => {
  const rate = (u, v, p) => { const rng = createRng(9); let ok = 0; for (let i = 0; i < 2000; i += 1) if (shotMod.computeShot({ u, v, p }, KICKER, rng).goalBound) ok += 1; return ok / 2000; };
  const picks = cfg.POWER_LEVELS.map(l => l.pick);
  assert.deepEqual(cfg.POWER_LEVELS.map(l => l.id), ['soft', 'medium', 'strong', 'excess']);
  assert.equal(cfg.POWER_LEVELS[0].from, 0);
  assert.equal(cfg.POWER_LEVELS.at(-1).to, 1);
  const wide = picks.map(p => rate(0.72, 0.15, p));
  assert.ok(wide[0] > 0.97 && wide[1] > 0.95, `suave y media, colocadas: ${wide}`);
  assert.ok(wide[3] < wide[2] && wide[2] <= wide[1] + 0.01, `cada nivel arriesga más: ${wide}`);
  assert.ok(rate(0.3, 0.05, picks[3]) > 0.75, 'excesiva y bien elegida casi siempre va al arco');
  assert.ok(rate(0.3, 0.05, 1) > 0.5, 'ni a tope es un error automático');
  assert.ok(rate(0.7, 0.62, 1) < 0.4, 'a tope y arriba, mayormente afuera');
});

test('cruce del arco: gol, palo, palo y adentro, travesaño, afuera y por arriba', () => {
  const W = GOAL.halfWidth, H = GOAL.height;
  assert.equal(shotMod.classifyCrossing(0, 1), 'in');
  assert.equal(shotMod.classifyCrossing(W + 0.5, 1), 'wide');
  assert.equal(shotMod.classifyCrossing(1, H + 0.5), 'over');
  assert.equal(shotMod.classifyCrossing(W - 0.05, 1), 'post-in');
  assert.equal(shotMod.classifyCrossing(W + 0.05, 1), 'post');
  assert.equal(shotMod.classifyCrossing(0, H + 0.05), 'bar');
  assert.equal(shotMod.classifyCrossing(0, H - 0.05), 'bar-in');
});

test('arquero: parado ataja el tiro al cuerpo y no llega a un ángulo potente sin adivinar', () => {
  const rng = createRng(3);
  const center = shotMod.computeShot({ u: 0.02, v: 0.15, p: 0.5 }, KICKER, rng, { noise: ZERO });
  const still = resolve.simulateKeeper(center, keeperMod.createGloves(KEEPER_P), () => ({ ...KEEPER.readyGloves }), KEEPER_P);
  assert.equal(still.result.result, 'saved');
  const corner = shotMod.computeShot({ u: 0.74, v: 0.1, p: 0.9 }, KICKER, rng, { noise: ZERO });
  assert.equal(corner.crossing, 'in');
  const stay = resolve.simulateKeeper(corner, keeperMod.createGloves(KEEPER_P), () => ({ ...KEEPER.readyGloves }), KEEPER_P);
  assert.equal(stay.result.result, 'goal');
  // Potencia extrema al ángulo: ni adivinando llega (por eso es tan riesgoso de ejecutar).
  const dive = resolve.simulateKeeper(corner, keeperMod.createGloves(KEEPER_P), () => corner.target, KEEPER_P);
  assert.equal(dive.result.result, 'goal');
  // Colocado con potencia media: si se tira bien, llega.
  const soft = shotMod.computeShot({ u: 0.7, v: 0.1, p: 0.55 }, KICKER, rng, { noise: ZERO });
  const diveSoft = resolve.simulateKeeper(soft, keeperMod.createGloves(KEEPER_P), () => soft.target, KEEPER_P);
  assert.equal(diveSoft.result.result, 'saved');
});

test('arquero: velocidad y aceleración limitadas; no puede moverse antes de la anticipación', () => {
  const g = keeperMod.createGloves(KEEPER_P);
  for (let i = 0; i < 12; i += 1) g.step(1 / 120, { x: 3.4, y: 0.5 });
  const moved = Math.hypot(g.pos.x - KEEPER.readyGloves.x, g.pos.y - KEEPER.readyGloves.y);
  assert.ok(moved < 0.5, `en 0,1 s no puede recorrer ${moved} m`);
  assert.ok(Math.hypot(g.vel.x, g.vel.y) <= g.vmax + 1e-9);
  const rng = createRng(4);
  const shot = shotMod.computeShot({ u: 0.6, v: 0.2, p: 0.7 }, KICKER, rng, { noise: ZERO });
  const sim = resolve.simulateKeeper(shot, keeperMod.createGloves(KEEPER_P), () => shot.target, KEEPER_P);
  assert.ok(Math.abs(sim.frames[0].t + KEEPER.anticipation) < 1e-9, 'la simulación arranca en −anticipación');
});

test('CPU sin trampa: antes de su reacción el arquero no usa el destino real', () => {
  const diff = difficultyParams(3);
  const plan = { side: 1, guess: { x: 2.2, y: 1 } };
  const per = { x: 0, y: 0 };
  const a = ai.cpuKeeperTarget(plan, 0.05, { x: -3, y: 0.3 }, 0.2, per);
  const b = ai.cpuKeeperTarget(plan, 0.05, { x: 3, y: 2 }, 0.2, per);
  assert.deepEqual(a, b);
  // Comprometido al lado equivocado: no vuelve en x.
  const late = ai.cpuKeeperTarget(plan, 0.3, { x: -3, y: 0.3 }, 0.2, per);
  assert.equal(late.x, plan.guess.x);
  // Plan decidido sin conocer el remate: la firma no recibe destino.
  assert.equal(ai.cpuKeeperPlan.length, 4);
  void diff;
});

test('CPU sin trampa: el pateador rival usa la misma física y también puede errar', () => {
  const rng = createRng(5);
  const diff = difficultyParams(2);
  let misses = 0;
  for (let i = 0; i < 600; i += 1) {
    const exec = ai.cpuExecute(ai.cpuKickerIntent(KICKER, diff, rng), KICKER, diff, rng);
    const s = shotMod.computeShot(exec, KICKER, rng);
    if (!s.goalBound) misses += 1;
  }
  assert.ok(misses > 0 && misses < 120, `errores ${misses}`);
});

test('dificultad: progresión monótona y niveles fraccionarios', () => {
  const lv = [1, 2, 3].map(difficultyParams);
  for (let i = 1; i < lv.length; i += 1) {
    assert.ok(lv[i].aimSpeed > lv[i - 1].aimSpeed && lv[i].powerSpeed > lv[i - 1].powerSpeed);
    assert.ok(lv[i].markerMs < lv[i - 1].markerMs);
    assert.ok(lv[i].markerLeadMs < lv[i - 1].markerLeadMs);
    assert.ok(lv[i].markerAlpha < lv[i - 1].markerAlpha);
    assert.ok(lv[i].cpuReaction < lv[i - 1].cpuReaction);
    assert.ok(lv[i].cpuAmbition > lv[i - 1].cpuAmbition);
  }
  const mid = difficultyParams(2.5);
  assert.ok(mid.markerMs < lv[1].markerMs && mid.markerMs > lv[2].markerMs);
  assert.ok(lv[2].markerMs >= 200 && lv[2].markerAlpha >= 0.5, 'el indicador sigue siendo perceptible');
  assert.ok(lv[2].markerLeadMs >= 300, 'siempre hay tiempo para reaccionar');
  assert.equal(progressiveLevel(2, 0, 4), 2);
  assert.ok(Math.abs(progressiveLevel(1, 3, 4) - 1.6) < 1e-9);
  assert.equal(progressiveLevel(3, 3, 4), 3);
});

test('V3: tres dificultades con los valores EXACTOS de la V2 (Amateur, Clase mundial, Mito)', () => {
  assert.deepEqual(LEVELS.map(l => [l.id, l.key, l.label]), [[1, 'facil', 'Fácil'], [2, 'normal', 'Normal'], [3, 'dificil', 'Difícil']]);
  assert.equal(DEFAULT_LEVEL, 2);
  assert.equal(difficultyParams().key, 'normal');
  const V2 = {
    facil:   { aimSpeed: 0.8, powerSpeed: 0.8, cpuReaction: 0.30, cpuReadWeight: 0, cpuGuessRate: 0.55, cpuKeeperSpeed: 0.88, markerLeadMs: 500, markerMs: 520, markerAlpha: 0.85, markerJitter: 0, cpuAmbition: 0.38, cpuTimingSigma: 0.12, cpuPower: 0.58 },
    normal:  { aimSpeed: 1.05, powerSpeed: 1.1, cpuReaction: 0.22, cpuReadWeight: 1.2, cpuGuessRate: 0.7, cpuKeeperSpeed: 1.0, markerLeadMs: 380, markerMs: 360, markerAlpha: 0.7, markerJitter: 0.04, cpuAmbition: 0.64, cpuTimingSigma: 0.085, cpuPower: 0.7 },
    dificil: { aimSpeed: 1.36, powerSpeed: 1.45, cpuReaction: 0.165, cpuReadWeight: 2.4, cpuGuessRate: 0.82, cpuKeeperSpeed: 1.08, markerLeadMs: 330, markerMs: 250, markerAlpha: 0.55, markerJitter: 0.1, cpuAmbition: 0.86, cpuTimingSigma: 0.062, cpuPower: 0.8 },
  };
  for (const l of LEVELS) {
    const p = difficultyParams(l.id);
    for (const [k, v] of Object.entries(V2[l.key])) assert.equal(p[k], v, `${l.key}.${k}`);
  }
});

test('V3: migración segura de configuraciones guardadas', () => {
  assert.equal(migrateLevelKey({ level: 'dificil' }), 'dificil');
  assert.equal(migrateLevelKey({ difficulty: 1 }), 'facil');      // Amateur
  assert.equal(migrateLevelKey({ difficulty: 2 }), 'normal');     // Profesional (eliminado)
  assert.equal(migrateLevelKey({ difficulty: '3' }), 'normal');   // Clase mundial
  assert.equal(migrateLevelKey({ difficulty: 4 }), 'dificil');    // Leyenda (eliminado)
  assert.equal(migrateLevelKey({ difficulty: 5 }), 'dificil');    // Mito
  for (const bad of [null, undefined, {}, { difficulty: 9 }, { level: 'leyenda' }, { difficulty: 'x' }]) assert.equal(migrateLevelKey(bad), 'normal');
  assert.equal(levelFromKey('facil'), 1);
  assert.equal(levelFromKey('desconocido'), 2);
});

test('balance: la dificultad del arquero rival sube de forma coherente', () => {
  const rng = createRng(6);
  const rate = (level) => {
    const diff = difficultyParams(level);
    let goals = 0;
    const N = 1200;
    for (let i = 0; i < N; i += 1) {
      const s = shotMod.computeShot({ u: (i % 2 ? 1 : -1) * 0.45, v: 0.25, p: 0.7 }, KICKER, rng);
      if (cpuKeeperResult(s, diff, rng) === 'goal') goals += 1;
    }
    return goals / N;
  };
  const easy = rate(1), hard = rate(3);
  assert.ok(easy > hard + 0.1, `${easy} vs ${hard}`);
  assert.ok(easy < 0.97 && hard > 0.3, 'ni regalado ni imposible');
});

test('tanda: definición anticipada, muerte súbita y turnos', () => {
  let s = createShootout({ first: 'home' });
  const seq = [['home', 'goal'], ['away', 'saved'], ['home', 'goal'], ['away', 'saved'], ['home', 'goal'], ['away', 'saved']];
  for (const [side, r] of seq) s.record(side, r);
  assert.equal(s.finished, true);
  assert.equal(s.winner, 'home');
  assert.throws(() => s.record('home', 'goal'));

  s = createShootout({ first: 'away' });
  assert.equal(s.nextSide(), 'away');
  for (let i = 0; i < 5; i += 1) { s.record('away', 'goal'); s.record('home', 'goal'); }
  assert.equal(s.finished, false);
  assert.equal(s.suddenDeath, true);
  s.record('away', 'missed');
  assert.equal(s.finished, false, 'en muerte súbita se completa la ronda');
  s.record('home', 'goal');
  assert.equal(s.finished, true);
  assert.equal(s.winner, 'home');
  assert.throws(() => createShootout().record('away', 'goal'), /turno/);
});

test('datos: el archivo generado es válido y trae apariencias, kits y dorsales', () => {
  const file = path.join(ROOT, 'database', 'penales', 'equipos.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(data.schemaVersion, 1);
  const r = roster.buildRoster(data);
  assert.ok(r.teams.length >= 100);
  const hex = /^#[0-9a-f]{6}$/i;
  for (const t of r.teams) {
    assert.ok(t.kickers.length >= 5 && t.keepers.length >= 1, t.name);
    for (const k of Object.values(t.kits)) for (const c of [k.base, k.accent, k.sleeves, k.shorts, k.socks]) assert.match(c, hex);
  }
  const arg = r.team('50'), river = r.team('138'), boca = r.team('139');
  assert.equal(arg.kits.home.pattern, 'stripes');
  assert.equal(river.kits.home.pattern, 'sash');
  assert.equal(boca.kits.home.pattern, 'band');
  const messi = r.player(arg.kickers[0]);
  assert.equal(messi.name, 'L. Messi');
  assert.equal(messi.left, true);
  assert.equal(arg.numbers[messi.id], 10);
  assert.notEqual(messi.ap.beard, 'none');
  assert.ok(r.player(arg.keepers[0]).st.ref > 80);
});

test('datos: apariencias y kits faltantes caen en valores genéricos', () => {
  const p = roster.normalizePlayer('x', { n: 'Sin datos' });
  assert.equal(p.ap.generic, true);
  assert.equal(p.ap.beard, 'none');
  const k = roster.normalizeKit({ pattern: 'raro', base: 'rojo' }, { base: '#123456', accent: '#654321' });
  assert.equal(k.pattern, 'solid');
  assert.equal(k.base, '#123456');
  const demo = roster.buildRoster(roster.demoData());
  assert.equal(demo.teams.length, 2);
});

test('competiciones: equipos elegibles por país y división reales', () => {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'penales', 'equipos.json'), 'utf8'));
  const r = roster.buildRoster(data);
  const mundial = competitionTeams(r, COMPETITIONS.find(c => c.id === 'mundial'));
  assert.ok(mundial.length === 48 && mundial.every(t => t.national && t.conf));
  const lib = competitionTeams(r, COMPETITIONS.find(c => c.id === 'libertadores'));
  assert.ok(lib.some(t => t.id === '138') && lib.every(t => t.div === 1));
  assert.ok(teamStrength(r, r.team('50')) > 60);
});

test('balance atajar: aviso anticipado, dominable pero no regalado y escalonado', () => {
  // Usuario modelado: detecta el indicador, reacciona y mueve los guantes con error.
  const rng = createRng(11);
  const rate = (level, react, move, err) => {
    const diff = difficultyParams(level);
    let saves = 0;
    const N = 1500;
    for (let i = 0; i < N; i += 1) {
      const s = shotMod.computeShot(ai.cpuExecute(ai.cpuKickerIntent(KICKER, diff, rng), KICKER, diff, rng), KICKER, rng);
      const aim = { x: s.target.x + rng.gauss() * (err + diff.markerJitter), y: s.target.y + rng.gauss() * err * 0.7 };
      const t0 = -diff.markerLeadMs / 1000 + react;
      const target = (t) => (t < t0 ? { ...KEEPER.readyGloves } : t < t0 + move
        ? { x: aim.x * (t - t0) / move, y: 1.05 + (aim.y - 1.05) * (t - t0) / move } : aim);
      if (resolve.simulateKeeper(s, keeperMod.createGloves(KEEPER_P), target, KEEPER_P).result.result === 'saved') saves += 1;
    }
    return saves / N;
  };
  const typical = [1, 2, 3].map(l => rate(l, 0.34, 0.42, 0.32));
  assert.ok(typical[0] > 0.7 && typical[0] < 0.97, `Amateur ${typical[0]}`);
  assert.ok(typical[1] > 0.35 && typical[1] < 0.8, `Normal ${typical[1]}`);
  assert.ok(typical[2] > 0.05 && typical[2] < 0.4, `Difícil ${typical[2]}`);
  assert.ok(typical[0] > typical[1] && typical[1] > typical[2]);
  assert.ok(rate(3, 0.24, 0.24, 0.15) > 0.45, 'en Difícil un usuario rápido todavía ataja');
  // Sin moverse casi no ataja: la habilidad decide.
  assert.ok(rate(2, 9, 0.3, 0) < 0.35);
});

test('balance patear: varias estrategias viables contra el arquero CPU', () => {
  const rng = createRng(12);
  const diff = difficultyParams(2);
  const rate = (u, v, p) => {
    let goals = 0;
    for (let i = 0; i < 1500; i += 1) {
      const s = shotMod.computeShot({ u: (i % 2 ? 1 : -1) * u, v, p }, KICKER, rng);
      if (cpuKeeperResult(s, diff, rng) === 'goal') goals += 1;
    }
    return goals / 1500;
  };
  const placed = rate(0.65, 0.12, 0.45), strong = rate(0.4, 0.25, 0.75), maxLow = rate(0.45, 0.08, 1), maxHigh = rate(0.7, 0.6, 1);
  for (const r of [placed, strong, maxLow]) assert.ok(r > 0.5 && r < 0.92, String(r));
  assert.ok(maxHigh < placed, 'alto y al máximo no conviene');
  assert.ok(Math.max(placed, strong, maxLow) - Math.min(placed, strong, maxLow) < 0.2, 'ninguna estrategia domina');
});

// ── Sonido: AudioContext simulado (Node no tiene Web Audio) ──────────────────
function fakeAudioContext(log) {
  const param = (v = 1) => ({ value: v, setTargetAtTime(x) { this.value = x; }, setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime(x) { this.value = x; } });
  const node = () => ({ connect(n) { return n; } });
  return class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = node(); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    createGain() { return { ...node(), gain: param() }; }
    createDynamicsCompressor() { return { ...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }; }
    createBufferSource() {
      return { ...node(), buffer: null, loop: false, playbackRate: param(), start(at, offset, dur) { log.push(['start', this.buffer.name, at, offset, dur]); }, stop() { log.push(['stop', this.buffer.name]); } };
    }
    decodeAudioData(buf) { return Promise.resolve({ name: buf.name, duration: buf.name.startsWith('amb') ? 26 : 2 }); }
  };
}
function fakeFetch(files, present) {
  return async (url) => {
    if (url.endsWith('sonidos.json')) return { ok: true, json: async () => ({ files }) };
    const name = url.split('/').pop();
    if (!present.includes(name)) return { ok: false, status: 404 };
    return { ok: true, arrayBuffer: async () => ({ name }) };
  };
}

test('sonido: sin manifiesto ni archivos el juego sigue (silencio, sin errores)', async () => {
  const log = [];
  const audio = createAudio({ AudioContextImpl: fakeAudioContext(log), fetchImpl: async () => ({ ok: false, status: 404 }), storage: null });
  const director = createSoundDirector(audio);
  assert.equal(await audio.unlock(), 0);
  assert.equal(audio.status, 'unavailable');
  director.matchStart(); director.turnStart({ pressure: 0.6 }); director.runup(); director.kick(30);
  director.contact({ crossing: 'post' }); director.net(); director.result({ result: 'goal' }); director.finish({ userWon: true });
  director.pause(); director.resume(); director.stop();
  assert.equal(log.length, 0);
  const none = createAudio({ AudioContextImpl: undefined, storage: null });
  assert.equal(await none.unlock(), 0);
  assert.equal(none.play('kick'), false);
  assert.doesNotThrow(() => createSoundDirector(null).kick());
});

test('sonido: manifiesto, archivos faltantes, variantes, reemplazos, voces y silencio', async () => {
  const log = [];
  const warn = console.warn; console.warn = () => {};
  const files = { kick: ['kick-1.mp3', 'kick-2.mp3'], post: ['post-1.mp3'], 'crowd-goal': ['goal-1.mp3'], net: ['falta.mp3'], 'no-existe': ['x.mp3'], 'crowd-ambience': ['amb.ogg'] };
  const audio = createAudio({ AudioContextImpl: fakeAudioContext(log), fetchImpl: fakeFetch(files, ['kick-1.mp3', 'kick-2.mp3', 'post-1.mp3', 'goal-1.mp3', 'amb.ogg']), storage: null, random: () => 0.99 });
  audio.setLayer('crowd-ambience', 0.5);          // pedido antes de cargar: arranca al terminar
  assert.equal(await audio.unlock(), 4);
  console.warn = warn;
  assert.equal(audio.status, 'ready');
  assert.ok(log.some(e => e[0] === 'start' && e[1] === 'amb.ogg'), 'el ambiente arranca en bucle');
  assert.equal(audio.has('net'), false, 'archivo listado pero faltante → se omite');
  assert.equal(audio.play('net'), false);
  assert.equal(audio.has('crossbar'), true, 'travesaño usa el poste como reemplazo');
  assert.ok(audio.play('crossbar'));
  assert.equal(audio.play('crowd-save'), false, 'una atajada NUNCA usa el grito de gol como reemplazo');
  assert.equal(audio.has('win'), false, 'el festejo final tampoco');
  audio.play('kick'); audio.play('kick'); audio.play('kick');
  assert.ok(log.filter(e => e[0] === 'stop').length >= 1, 'límite de voces: corta la más vieja');
  audio.setMuted(true);
  assert.equal(audio.play('kick'), false);
  audio.setMuted(false);
  audio.setVolume(5);
  assert.equal(audio.volume, 1);
  assert.ok(Object.values(SOUND_BANK).filter(d => d.essential).length <= 10, 'lista esencial acotada');
  audio.stopLayers();
});

test('sonido: tramos, ganancia, fundidos, bucle con fundido cruzado y archivos sólo locales', async () => {
  const log = [];
  const files = {
    kick: [{ file: 'kick.mp3', start: 0.065, end: 0.76, gain: 2.4 }],
    'crowd-goal': [{ file: 'local/goal.mp3', start: 0.7, end: 9.5, fadeOut: 2.5, localOnly: true }],
    'crowd-ambience': [{ file: 'amb.mp3', start: 0.75, end: 25.95, crossfade: 2.5 }],
    net: [{ file: '../fuera.mp3' }],
  };
  const make = (allowLocalOnly) => createAudio({ AudioContextImpl: fakeAudioContext(log), fetchImpl: fakeFetch(files, ['kick.mp3', 'goal.mp3', 'amb.mp3']), storage: null, allowLocalOnly });
  const pub = make(false);
  assert.equal(await pub.unlock(), 2, 'publicado: el audio sin licencia verificada no se carga');
  assert.equal(pub.has('crowd-goal'), false);
  assert.equal(pub.has('net'), false, 'rutas fuera de la carpeta se rechazan');
  pub.play('kick');
  const k = log.find(e => e[1] === 'kick.mp3');
  assert.ok(Math.abs(k[3] - 0.065) < 1e-9 && Math.abs(k[4] - 0.695) < 1e-9, 'se reproduce sólo el tramo útil');
  pub.setLayer('crowd-ambience', 0.5);
  const loops = log.filter(e => e[1] === 'amb.mp3');
  assert.ok(loops.length >= 1 && Math.abs(loops[0][3] - 0.75) < 1e-9, 'el bucle arranca en el tramo útil');
  pub.stopLayers();
  const local = make(true);
  assert.equal(await local.unlock(), 3, 'en localhost sí se carga para pruebas');
  assert.equal(local.has('crowd-goal'), true);
  local.stopLayers();
});

test('sonido: el manifiesto real apunta a archivos existentes y protege el audio sin licencia', () => {
  const dir = path.join(ROOT, 'assets', 'audio', 'penales');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'sonidos.json'), 'utf8'));
  const names = Object.keys(manifest.files);
  for (const req of ['crowd-ambience', 'whistle', 'kick', 'net', 'post', 'glove-catch', 'crowd-goal', 'crowd-miss']) assert.ok(names.includes(req), req);
  for (const [name, list] of Object.entries(manifest.files)) {
    assert.ok(SOUND_BANK[name], `sonido desconocido: ${name}`);
    for (const e of list) {
      const entry = typeof e === 'string' ? { file: e } : e;
      assert.ok(fs.existsSync(path.join(dir, entry.file)), `falta ${entry.file}`);
      if (entry.end !== undefined) assert.ok(entry.end > (entry.start || 0), entry.file);
      if (entry.file.startsWith('local/')) assert.equal(entry.localOnly, true, `${entry.file} debe ser localOnly`);
    }
  }
  const config = fs.readFileSync(path.join(ROOT, '_config.yml'), 'utf8');
  assert.match(config, /assets\/audio\/penales\/local/, 'la carpeta local no se publica');
});

// ── Shootout Cup: competiciones, sorteo y guardado ──────────────────────────
const comps = await mod('modes/competitions.js');
const draw = await mod('modes/draw.js');
const save = await mod('modes/save.js');

function realRoster() {
  return roster.buildRoster(JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'penales', 'equipos.json'), 'utf8')));
}

test('sorteo: ~95 % fuerte contra débil, favoritos repartidos, cuadro fijo y resultados intocables', () => {
  const parts = Array.from({ length: 16 }, (_, i) => ({ id: `t${i}`, strength: 90 - i }));
  const strong = new Set(parts.slice(0, 8).map(p => p.id));
  let mixed = 0, total = 0, sameHalf = 0;
  for (let s = 1; s <= 600; s += 1) {
    const b = draw.createBracket(parts, { rng: createRng(s) });
    for (const t of b.rounds[0]) { total += 1; if (strong.has(t.a) !== strong.has(t.b)) mixed += 1; }
    const half = (id) => b.rounds[0].findIndex(t => t.a === id || t.b === id) < 4;
    if (half('t0') === half('t1')) sameHalf += 1;
  }
  const rate = mixed / total;
  assert.ok(rate > 0.92 && rate < 0.99, `fuerte vs débil: ${rate}`);
  assert.equal(sameHalf, 0, 'los dos favoritos sólo pueden cruzarse en la final');
  assert.deepEqual(draw.createBracket(parts, { rng: createRng(7) }), draw.createBracket(parts, { rng: createRng(7) }));
  const b = draw.createBracket(parts, { rng: createRng(8) });
  const rng = createRng(9);
  while (draw.currentRound(b) !== null) {
    const r = draw.currentRound(b);
    b.rounds[r].forEach((t, i) => { if (!t.winner) draw.recordTie(b, r, i, { winner: rng.chance(0.5) ? t.a : t.b }); });
  }
  const champ = draw.champion(b);
  assert.ok(champ && draw.isAlive(b, champ));
  const loser = b.rounds[0][0].a === b.rounds[0][0].winner ? b.rounds[0][0].b : b.rounds[0][0].a;
  assert.equal(draw.isAlive(b, loser), false);
  assert.ok(!b.rounds.slice(1).some(r => r.some(t => t.a === loser || t.b === loser)), 'un eliminado no reaparece');
  assert.throws(() => draw.recordTie(b, 0, 0, { winner: b.rounds[0][0].a }), /ya tiene resultado/);
  // Cantidades que no son potencia de 2: pases directos para los mejores, sin rivales inventados.
  const b12 = draw.createBracket(parts.slice(0, 12), { rng });
  assert.equal(b12.size, 16);
  assert.deepEqual(b12.rounds[0].filter(t => t.bye).map(t => t.a).sort(), ['t0', 't1', 't2', 't3']);
});

test('sonido: reemplazos sólo entre sonidos con el mismo significado', () => {
  for (const [name, def] of Object.entries(SOUND_BANK)) {
    if (!def.fallback) continue;
    const pair = [name, def.fallback].sort().join('>');
    assert.ok(['crossbar>post', 'glove-catch>glove-parry', 'whistle>whistle-end'].includes(pair), `reemplazo no permitido: ${name} → ${def.fallback}`);
  }
  for (const r of ['crowd-goal', 'crowd-miss', 'crowd-save', 'win', 'lose']) assert.equal(SOUND_BANK[r].fallback, undefined, r);
});

test('sonido: cada situación suena como corresponde (sin festejos equivocados)', () => {
  const calls = [];
  const fake = { play: (n, o = {}) => { calls.push(['play', n, o.delay || 0]); return true; }, setLayer: () => {}, fadeOut: (names) => calls.push(['fade', names.join(',')]), suspend() {}, resume() {}, stopLayers() {} };
  const d = createSoundDirector(fake);
  const run = (fn) => { calls.length = 0; fn(); return calls.filter(c => c[0] === 'play').map(c => c[1]); };
  // Gol propio: la reacción espera a la red.
  assert.deepEqual(run(() => { d.turnStart(); d.kick(30); d.result({ result: 'goal', userKicks: true }); }), ['whistle', 'kick']);
  assert.deepEqual(run(() => d.net(30)), ['net', 'crowd-goal']);
  // Nos atajan: guantes + decepción, jamás grito de gol.
  assert.deepEqual(run(() => { d.turnStart(); d.contact({ save: 'catch' }); d.result({ result: 'saved', userKicks: true }); }), ['whistle', 'glove-catch', 'crowd-miss']);
  // Atajamos nosotros: guantes y (si existiera) ovación de atajada; nunca grito de gol ni decepción.
  const ours = run(() => { d.turnStart(); d.contact({ save: 'parry' }); d.result({ result: 'saved', userKicks: false }); });
  assert.deepEqual(ours, ['whistle', 'glove-parry', 'crowd-save']);
  // Gol del rival: red + decepción de nuestra hinchada.
  assert.deepEqual(run(() => { d.turnStart(); d.result({ result: 'goal', userKicks: false }); d.net(); }), ['whistle', 'net', 'crowd-miss']);
  // Rival erra: sin grito de gol ni decepción.
  assert.deepEqual(run(() => { d.turnStart(); d.result({ result: 'missed', userKicks: false }); }), ['whistle']);
  // Palo y adentro propio: poste en el contacto; el festejo recién con la red.
  assert.deepEqual(run(() => { d.turnStart(); d.contact({ crossing: 'post-in' }); d.result({ result: 'goal', userKicks: true }); }), ['whistle', 'post']);
  assert.deepEqual(run(() => d.net()), ['net', 'crowd-goal']);
  // Travesaño y afuera: impacto y luego decepción (con pausa breve).
  calls.length = 0; d.turnStart(); d.contact({ crossing: 'bar' }); d.result({ result: 'missed', userKicks: true });
  assert.deepEqual(calls.filter(c => c[0] === 'play').map(c => c[1]), ['whistle', 'crossbar', 'crowd-miss']);
  assert.equal(calls.find(c => c[1] === 'crowd-miss')[2], 0.3);
  // Respaldo: un gol sin red confirma una sola vez.
  assert.deepEqual(run(() => { d.turnStart(); d.result({ result: 'goal', userKicks: true }); d.goalConfirmed(); d.goalConfirmed(); d.net(); }), ['whistle', 'crowd-goal', 'net']);
  // Cada turno nuevo apaga las reacciones del anterior.
  calls.length = 0; d.turnStart();
  assert.ok(calls.some(c => c[0] === 'fade' && c[1].includes('crowd-goal') && c[1].includes('crowd-miss')));
});

test('sonido: los clips optimizados existen y son breves', () => {
  const dir = path.join(ROOT, 'assets', 'audio', 'penales');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'sonidos.json'), 'utf8'));
  const files = Object.values(manifest.files).flat().map(e => (typeof e === 'string' ? e : e.file));
  for (const f of files) assert.ok(fs.existsSync(path.join(dir, f)), f);
  const kb = (f) => fs.statSync(path.join(dir, f)).size / 1024;
  for (const f of ['kick.mp3', 'post.mp3', 'glove-catch-1.mp3']) assert.ok(kb(f) < 12, `${f} debería ser un clip corto`);
  assert.ok(!fs.existsSync(path.join(ROOT, 'kick.mp3')), 'sin audios en la raíz');
  const originals = path.join(ROOT, 'Herramientas', 'Recursos', 'Audio-Penales', 'originales');
  for (const o of ['kick', 'net', 'post', 'glove-catch', 'whistle', 'crowd-ambience', 'crowd-miss']) assert.ok(fs.existsSync(path.join(originals, `${o}.mp3`)), `original ${o}`);
});

// ── Selector de equipos por ligas ───────────────────────────────────────────
const cats = await mod('ui/team-categories.js');

test('selector: las ligas de la base, en su orden, cada equipo una sola vez y sin grupos vacíos', () => {
  const r = realRoster();
  const list = cats.teamGroups(r);
  const ids = list.flatMap(g => g.teams.map(t => t.id));
  assert.equal(ids.length, r.teams.length, 'están todos los equipos');
  assert.equal(new Set(ids).size, ids.length, 'ninguno repetido');
  assert.ok(list.every(g => g.teams.length && g.label));
  assert.deepEqual(list.map(g => g.id), r.leagues.map(l => String(l.id)).filter(id => list.some(g => g.id === id)), 'el orden es el de la base');
  assert.ok(list.every(g => g.teams.every(t => !!t.national === g.national)), 'clubes y selecciones no se mezclan');
  assert.ok(list.some(g => g.label === 'Sudamérica' && g.teams.some(t => t.id === '50')));
});

test('selector: búsqueda sin tildes, por sigla y con filtro de competición', () => {
  const r = realRoster();
  const list = cats.teamGroups(r);
  const names = (q) => cats.searchTeams(list, q).map(x => x.team.id);
  assert.ok(names('river')[0] === '138', 'River primero');
  assert.ok(names('sao paulo').length >= 1, 'sin tilde encuentra São Paulo');
  assert.ok(names('mexico').length === 1 && names('MÉXICO').length === 1);
  assert.ok(names('real madrid').includes('109'));
  assert.ok(names('ARG').includes('50'), 'por sigla');
  assert.deepEqual(names('zzzz'), []);
  const lib = comps.competitionById('copa-argentina');
  const allowed = new Set(comps.competitionTeams(r, lib).map(t => t.id));
  const filtered = cats.teamGroups(r, t => allowed.has(t.id));
  assert.equal(filtered.flatMap(g => g.teams).length, allowed.size, 'sólo los participantes admitidos');
  assert.ok(filtered.every(g => g.teams.every(t => t.country === 'ARG')));
  for (const [raw, nice] of [['CA RIVER PLATE', 'CA River Plate'], ['PARIS SAINT-GERMAIN', 'Paris Saint-Germain'], ["NEWELL'S OLD BOYS", "Newell's Old Boys"]]) assert.equal(cats.teamDisplayName(raw), nice);
});

test('selector: los clásicos rápidos usan ids reales de la base', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'shootout-cup', 'app.js'), 'utf8');
  const quick = [...src.matchAll(/\['(\d+)', '(\d+)', '([^']+)'\]/g)].map(m => m.slice(1));
  const r = realRoster();
  const expect = { 'Argentina – Brasil': ['ARGENTINA', 'BRASIL'], 'River – Boca': ['CA RIVER PLATE', 'CA BOCA JUNIORS'], 'Real Madrid – Barcelona': ['REAL MADRID', 'FC BARCELONA'], 'Francia – Inglaterra': ['FRANCIA', 'INGLATERRA'] };
  assert.equal(quick.length, 4);
  for (const [a, b, label] of quick) assert.deepEqual([r.team(a).name, r.team(b).name], expect[label], label);
});
