// Shootout Cup: color de la flecha, peso de la potencia en la atajada, estadística «Penales» y variedad de escenas.
// Uso: node --test Herramientas/Pruebas/shootout-cup-pulido.test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const mod = (p) => import(pathToFileURL(path.join(ROOT, 'js', 'shootout-cup', p)).href);
const { KEEPER, BALL } = await mod('core/config.js');
const { penaltyRating, finishingBonus, PENALTY } = await mod('core/penalty-rating.js');
const keeper = await mod('core/keeper.js');
const { kickScore } = await mod('core/lineup.js');
const { createRng } = await mod('core/rng.js');
const hud = await mod('render/hud.js');
const { pickVariant, forgetVariants } = await mod('render/variety.js');
const { HUGS, SADS, CUPS, hugScene, sadScene, cupScene } = await mod('render/cinematics.js');
const { createCamera } = await mod('render/camera.js');
const { CELEBRATIONS, CELEBRATION_NAMES, LAMENTS, LAMENT_NAMES, kickerFrame, POSES } = await mod('render/animations.js');
const { KEEPER_JOY, KEEPER_JOY_NAMES } = await mod('render/keeper-anim.js');

const rgb = (s) => s.match(/\d+/g).map(Number);
const player = (pk, fin, kp = 75) => ({ st: { pk, fin, kp } });

test('flecha: verde adentro, amarillo cerca, naranja en el límite y rojo afuera, en los dos ejes y sin saltos', () => {
  const tone = (u, v) => { const [r, g] = rgb(hud.aimColour(u, v)); return r < 160 && g > 200 ? 'verde' : g < 90 ? 'rojo' : g < 175 ? 'naranja' : 'amarillo'; };
  const sweep = (f) => { const seen = []; let prev = null; for (let i = 0; i <= 1000; i += 1) { const [u, v] = f(i / 1000), c = tone(u, v), now = rgb(hud.aimColour(u, v)); if (prev) assert.ok(Math.max(...now.map((n, k) => Math.abs(n - prev[k]))) < 9, 'cambio brusco de color'); prev = now; if (seen.at(-1) !== c) seen.push(c); } return seen; };
  assert.deepEqual(sweep((k) => [k, 0.4]), ['verde', 'amarillo', 'naranja', 'rojo'], 'hacia el palo derecho');
  assert.deepEqual(sweep((k) => [-k, 0.4]), ['verde', 'amarillo', 'naranja', 'rojo'], 'hacia el palo izquierdo');
  assert.deepEqual(sweep((k) => [0, 0.4 + k * 0.6]), ['verde', 'amarillo', 'naranja', 'rojo'], 'hacia el travesaño');
  // El color coincide con el arco de verdad: rojo pleno sólo afuera; verde sólo con aire de sobra.
  for (let u = -1; u <= 1; u += 0.02) for (let v = 0; v <= 1; v += 0.02) {
    const m = hud.aimMargin(u, v), t = tone(u, v);
    if (t === 'rojo') assert.ok(m < 0.03, `rojo adentro (${m.toFixed(2)} m)`);
    if (t === 'verde') assert.ok(m > 0.5, `verde pegado al borde (${m.toFixed(2)} m)`);
  }
});

test('potencia y atajada: cada nivel exige más precisión, de forma progresiva, y ninguno es imparable', () => {
  const K = { st: { gk: 78, ref: 78, cat: 78, cov: 78, jmp: 76 } };
  let prev = Infinity;
  for (let s = 13; s <= 36; s += 0.5) { const m = keeper.saveMargin(s); assert.ok(m <= prev && m > 0.5, `margen ${m} a ${s} m/s`); assert.ok(prev === Infinity || prev - m < 0.05, 'sin escalones'); prev = m; }
  const [soft, medium, strong, excess] = [15.5, 20.8, 25.7, 30.9].map((s) => keeper.handReach(K, s));
  assert.ok(soft > medium * 1.12 && medium > strong * 1.12 && strong > excess * 1.12, 'los cuatro niveles se distinguen');
  // Con las manos en el punto exacto se ataja siempre, también lo más fuerte posible y con un arquero flojo.
  for (const st of [K.st, { gk: 45, ref: 45, cat: 45, cov: 45, jmp: 45 }]) for (const [x, y] of [[0, 1.2], [2.4, 0.4], [-2.6, 1.7]]) {
    const gloves = { x, y }, body = keeper.keeperBody(gloves);
    assert.ok(keeper.resolveSave(body, { x: body.gloves.x, y: body.gloves.y }, 36, { st }), `imparable en ${x}, ${y}`);
  }
  assert.ok(KEEPER.marginMin > 0 && BALL.radius > 0);
});

test('Penales: el balón parado manda y la finalización sólo puede sumar, con tope', () => {
  for (let pk = 40; pk <= 99; pk += 1) for (let fin = 40; fin <= 99; fin += 1) {
    const r = penaltyRating(player(pk, fin));
    assert.ok(r >= pk && r <= pk + PENALTY.maxBonus, `pk ${pk}, fin ${fin} → ${r}`);
    assert.ok(r <= Math.max(pk, fin), 'nunca supera al mejor de los dos');
    if (fin <= pk || fin <= PENALTY.floor) assert.equal(r, pk);
    if (fin < 99) assert.ok(penaltyRating(player(pk, fin + 1)) >= r, 'más finalización nunca resta');
  }
  assert.equal(finishingBonus({ pk: 50, fin: 99 }), PENALTY.maxBonus);
  assert.equal(penaltyRating(player(70, 90)), 75);
  assert.equal(penaltyRating({}), 70);
});

test('Penales ordena a los pateadores', () => {
  assert.ok(kickScore(player(70, 90)) > kickScore(player(73, 60)), 'el goleador sube');
  assert.ok(kickScore(player(82, 60)) > kickScore(player(70, 95)), 'el especialista sigue adelante');
});

test('variedad: nunca se repite la anterior, salen todas y el contexto inclina', () => {
  forgetVariants();
  const rng = createRng(11), weights = { a: 1, b: 1, c: 3, d: 1, no: 0 }, count = {};
  let last = null;
  for (let i = 0; i < 4000; i += 1) { const v = pickVariant('prueba', weights, rng); assert.notEqual(v, last); last = v; count[v] = (count[v] || 0) + 1; }
  assert.deepEqual(Object.keys(count).sort(), ['a', 'b', 'c', 'd']);
  assert.ok(count.c > count.a * 1.3 && count.a > 300);
  assert.equal(pickVariant('sola', { x: 1 }, rng), 'x'); assert.equal(pickVariant('sola', { x: 1 }, rng), 'x');
  assert.equal(CELEBRATIONS.length, CELEBRATION_NAMES.length); assert.equal(LAMENTS.length, LAMENT_NAMES.length); assert.equal(KEEPER_JOY.length, KEEPER_JOY_NAMES.length);
});

test('escenas: todas las versiones duran lo mismo que antes, no se cortan y nadie salta de lugar', () => {
  const cam = createCamera(1200, 675), team = Array.from({ length: 11 }, (_, i) => ({ player: { id: i, overall: 90 - i, height: 180 }, gk: i === 10, kit: {}, number: i + 1 }));
  const hero = { ...team[0], pose: POSES.celebrate, view: 'back' }, mates = team.slice(1), center = { x: 0, z: 11 };
  const list = [];
  for (const variant of Object.keys(HUGS)) { if (HUGS[variant].solo) list.push([`abrazo ${variant} sin héroe`, hugScene({ mates: team, center, variant }), [4.7]]); if (variant !== 'grupos') { list.push([`abrazo ${variant}`, hugScene({ mates, hero, center, variant }), [4.7]]); list.push([`abrazo ${variant} corriendo`, hugScene({ mates, hero: { ...hero, from: { x: 1, z: 11 } }, center: { x: -2, z: 11 }, variant }), [4.7, 5.2]]); } }
  for (const all of [false, true]) for (const variant of Object.keys(all ? SADS.all : SADS.few)) list.push([`derrota ${variant} ${all}`, sadScene({ team, all, variant }), [all ? 5.4 : 3]]);
  for (const variant of Object.keys(CUPS)) list.push([`copa ${variant}`, cupScene({ team, star: team[2].player, variant }), [8.2]]);
  assert.ok(list.length >= 20);
  for (const [name, s, durations] of list) {
    assert.ok(durations.includes(s.duration), `${name} dura ${s.duration}`);
    let prev = new Map(), pz = null;
    for (let t = 0; t <= s.duration; t += 1 / 60) {
      const f = s.frame(t, cam), now = new Map();
      for (const v of Object.values(f.zoom)) assert.ok(typeof v !== 'number' || Number.isFinite(v), `${name}: cámara inválida`);
      for (const a of f.actors) {
        for (const [x, y] of Object.values(a.pose)) assert.ok(Number.isFinite(x) && Number.isFinite(y), `${name}: pose inválida`);
        assert.ok((a.lift || 0) > -0.3, `${name}: bajo el piso`);
        const p = prev.get(a.number); if (p) assert.ok(Math.hypot(a.x - p.x, a.z - p.z) < 0.25, `${name}: ${a.number} salta en t=${t.toFixed(2)}`);
        now.set(a.number, { x: a.x, z: a.z });
      }
      if (pz && Number.isFinite(f.zoom.k)) assert.ok(Math.abs(f.zoom.k - pz.k) < 0.2, `${name}: salto de cámara`);
      prev = now; pz = f.zoom;
    }
  }
});

test('festejos y lamentos nuevos: sin poses inválidas ni pies bajo el piso', () => {
  for (const [mood, all] of [['celebrate', CELEBRATIONS], ['lament', LAMENTS]]) for (let variant = 0; variant < all.length; variant += 1) for (const left of [false, true]) for (let t = 0; t < 6; t += 1 / 40) {
    const f = kickerFrame(0.7 + t, { runup: 1.2, left, mood, moodT: t, clock: t, variant });
    for (const [x, y] of Object.values(f.pose)) assert.ok(Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 2.2 && y > -0.25 && y < 2.6, `${mood} ${variant} t=${t.toFixed(2)}`);
  }
});
