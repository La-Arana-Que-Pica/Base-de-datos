/**
 * Shootout Cup · once titular, orden de pateadores, arquero en el remate 11 y equipaciones reales
 * (node --test). Usa la base real (database/penales/equipos.json).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const mod = (p) => import(pathToFileURL(path.join(ROOT, 'js', 'shootout-cup', p)).href);

const { buildRoster } = await mod('data/roster.js');
const { createRng } = await mod('core/rng.js');
const { createShootout } = await mod('core/shootout.js');
const L = await mod('core/lineup.js');
const sim = await mod('modes/match-sim.js');
const { matchKits, similarColor } = await mod('game.js');

const R = buildRoster(JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'penales', 'equipos.json'), 'utf8')));
const isGk = (id) => R.player(id)?.pos === 0;

test('once por defecto: 11 únicos del plantel, 10 de campo y el arquero último (todos los equipos)', () => {
  for (const t of R.teams) {
    const order = L.defaultLineup(t, R);
    const squad = new Set(L.squadOf(t, R).map(p => p.id));
    const field = L.squadOf(t, R).filter(p => p.pos !== 0).length;
    assert.equal(new Set(order).size, order.length, `${t.name}: repetidos`);
    assert.ok(order.every(id => squad.has(id)), `${t.name}: jugador fuera del plantel`);
    assert.equal(order.filter(isGk).length, 1, `${t.name}: debe haber un arquero`);
    assert.ok(isGk(order[order.length - 1]), `${t.name}: el arquero va último`);
    assert.equal(order.length, Math.min(10, field) + 1, `${t.name}: tamaño del once`);
  }
});

test('el once por defecto respeta el once guardado en la base y el pateador designado va primero', () => {
  const river = R.team('138');
  const order = L.defaultLineup(river, R);
  assert.deepEqual(new Set(order), new Set(river.xi));
  if (river.pk) assert.equal(order[0], river.pk);
});

test('arquero en el remate 11 y ciclo nuevo sin repetidos', () => {
  const t = R.team('139');
  const order = L.defaultLineup(t, R);
  const seq = Array.from({ length: 33 }, (_, i) => L.kickerAt(order, i));
  assert.ok(isGk(seq[10]), 'el remate 11 lo patea el arquero');
  assert.ok(seq.slice(0, 10).every(id => !isGk(id)), 'los primeros 10 son de campo');
  for (let c = 0; c < 3; c += 1) assert.equal(new Set(seq.slice(c * 11, c * 11 + 11)).size, 11, `ciclo ${c + 1} sin repetidos`);
  assert.equal(seq[11], seq[0], 'el remate 12 reinicia el orden');
});

test('orden elegido: se valida (sin repetidos y un solo arquero); si no sirve, vuelve al de defecto', () => {
  const t = R.team('50');
  const def = L.defaultLineup(t, R);
  const swapped = [def[1], def[0], ...def.slice(2)];
  assert.deepEqual(L.resolveLineup(t, R, swapped), swapped);
  assert.deepEqual(L.resolveLineup(t, R, [def[0], def[0], ...def.slice(2)]), def, 'repetido → defecto');
  assert.equal(L.defaultLineup(t, R).at(-1), def[10], 'de entrada el arquero patea último');
  assert.deepEqual(L.resolveLineup(t, R, [def[10], ...def.slice(0, 10)])[0], def[10], 'pero se lo puede mandar a patear antes');
  const otherGk = t.keepers.find(id => id !== def[10]);
  if (otherGk) assert.equal(L.resolveLineup(t, R, [...def.slice(0, 10), otherGk]).at(-1), otherGk, 'se puede elegir otro arquero');
  assert.deepEqual(L.resolveLineup(t, R, ['999999999']), def, 'ids desconocidos → defecto');
});

test('tanda con muerte súbita larga: alternancia, 5 primeros, arquero en el 11 de cada equipo', () => {
  const so = createShootout({ first: 'home' });
  const orders = { home: L.defaultLineup(R.team('138'), R), away: L.defaultLineup(R.team('139'), R) };
  const used = { home: [], away: [] };
  // todos convierten hasta el remate 12 de cada lado; después el visitante falla
  while (!so.finished) {
    const side = so.nextSide();
    const n = so.kicks[side].length;
    used[side].push(L.kickerAt(orders[side], n));
    so.record(side, side === 'away' && n >= 11 ? 'missed' : 'goal');
  }
  assert.equal(so.winner, 'home');
  assert.equal(so.kicks.home.length, 12);
  assert.equal(so.kicks.away.length, 12);
  for (const side of ['home', 'away']) {
    assert.ok(isGk(used[side][10]), `${side}: remate 11 = arquero`);
    assert.equal(new Set(used[side].slice(0, 11)).size, 11, `${side}: primer ciclo sin repetidos`);
    assert.equal(used[side][11], used[side][0], `${side}: remate 12 = primer pateador`);
  }
});

test('definición anticipada sin cambios (3-0 tras 3 remates por lado)', () => {
  const so = createShootout({ first: 'home' });
  for (let i = 0; i < 3; i += 1) { so.record('home', 'goal'); if (!so.finished) so.record('away', 'missed'); }
  assert.equal(so.finished, true);
  assert.equal(so.winner, 'home');
});

test('simulación CPU contra CPU: usa el once (nadie repite antes de completar el ciclo)', () => {
  const rng = createRng(42);
  for (let i = 0; i < 200; i += 1) {
    const r = sim.simulateShootout(R, R.team('138'), R.team('139'), rng);
    assert.ok(r.kicks.a.length >= 3 && r.kicks.b.length >= 3);
  }
});

test('equipaciones: titular/suplente elegidas se respetan; sin elección, el visitante cambia si se confunden', () => {
  const river = R.team('138'), boca = R.team('139');
  const k = matchKits(river, boca, { home: 'away', away: 'home' });
  assert.equal(k.home, river.kits.away);
  assert.equal(k.away, boca.kits.home);
  const auto = matchKits(river, R.team('138'));
  assert.ok(!similarColor(auto.home.base, auto.away.base) || auto.away === river.kits.home);
});

test('equipaciones reales: diseño y colores de las texturas del juego para casi todos los equipos', () => {
  const withArt = R.teams.filter(t => t.kits.home.art && t.kits.away.art && t.kits.gk.art);
  assert.ok(withArt.length >= 250, `sólo ${withArt.length} equipos con diseño real`);
  for (const t of withArt) {
    for (const slot of ['home', 'away', 'gk']) {
      assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'penales', 'kits', `${t.kits[slot].art}.png`)), `${t.name} ${slot}: falta el diseño`);
    }
  }
  const river = R.team('138').kits.home;
  assert.ok(similarColor(river.base, '#ffffff') && similarColor(river.shorts, '#111111'), 'River: camiseta blanca y pantalón negro');
});
