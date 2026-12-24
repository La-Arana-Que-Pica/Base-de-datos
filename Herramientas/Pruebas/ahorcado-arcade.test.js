'use strict';
// Ahorcado Futbolero (arcade): plantel derivado y reglas locales con datos reales.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const R = require(path.join(ROOT, 'js/hangman/ahorcado-rules.js'));
const { build } = require(path.join(ROOT, 'Herramientas/Generadores/ahorcado_plantel.cjs'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'database/ahorcado/manifest.json'), 'utf8'));
const data = JSON.parse(fs.readFileSync(path.join(ROOT, manifest.file.slice(1)), 'utf8'));
const cat = R.catalog(data);
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'database/builder-player-index.json'), 'utf8'));
const C = R.ROW;

test('el plantel publicado coincide con una generación nueva de la base actual', () => {
  const { plantel, manifest: fresh } = build(ROOT, { write: false });
  assert.deepEqual(fresh, manifest);
  assert.equal(plantel.rows.length, data.rows.length);
  assert.equal(data.databaseVersion, index.databaseVersion);
});

test('inclusión positiva y exclusión absoluta de equipos especiales y ficticios', () => {
  const ids = data.rows.map(row => row[C.id]);
  assert.equal(new Set(ids).size, ids.length, 'sin IDs repetidos');
  const teams = new Map(index.teams.map(team => [team.id, team]));
  for (const row of data.rows) {
    assert.ok(!['2703', '2704'].includes(row[C.club]));
    assert.ok(!row[C.leagues].includes('9002'));
    if (row[C.club]) assert.equal(teams.get(row[C.club]).type, 0);
  }
  assert.ok(!Object.values(data.clubs).some(name => /metegol|halcones dorados|\bonce\b/i.test(name)));
  // Futbolistas del índice que sólo pertenecen a equipos especiales no entran.
  const special = index.players.filter(p => p.teamIds.length && p.teamIds.every(id => ['2703', '2704'].includes(id)));
  assert.ok(special.length > 0);
  assert.ok(special.every(p => !ids.includes(String(p.id))));
  // Jugadores sin club pero con selección válida siguen disponibles.
  assert.ok(data.rows.some(row => !row[C.club] && row[C.leagues].some(id => data.nationalCompetitions.includes(id))));
});

test('los cuatro niveles cubren el universo sin solaparse y tienen respuestas suficientes', () => {
  const sizes = R.LEVELS.map((_, i) => R.filterRows(data, R.presetFilters(cat, i), cat).length);
  assert.equal(sizes.reduce((a, b) => a + b, 0), data.rows.length);
  assert.deepEqual(sizes, manifest.levels.map(level => level.players));
  const all = R.presetFilters(cat, 0);
  all.min = 40; all.max = 99;
  assert.equal(R.filterRows(data, all, cat).length, data.rows.length, '40–99 abre todo el universo');
  assert.ok(manifest.levels.every(level => level.answers >= 10 && level.answers <= level.players));
});

test('una versión incompatible de camisetas detiene la generación y conserva el corte anterior', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TEMP || os.tmpdir(), 'ahorcado-plantel-'));
  try {
    for (const rel of ['js/hangman/ahorcado-core.js', 'js/country-filter.js', 'js/i18n.js', 'js/spider-patch-db-i18n.js', 'database/builder-player-index.json', 'database/spdb/routes.json', 'Herramientas/Recursos/Ahorcado/curaduria.json']) {
      fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, rel), path.join(tmp, rel));
    }
    const shirts = JSON.parse(fs.readFileSync(path.join(ROOT, 'database/ahorcado-camisetas.json'), 'utf8'));
    fs.writeFileSync(path.join(tmp, 'database/ahorcado-camisetas.json'), JSON.stringify({ ...shirts, databaseVersion: 'deadbeef0000' }));
    fs.mkdirSync(path.join(tmp, 'database/ahorcado'));
    fs.writeFileSync(path.join(tmp, 'database/ahorcado/manifest.json'), '{"previo":true}');
    assert.throws(() => build(tmp), /Corte incompatible/);
    assert.equal(fs.readFileSync(path.join(tmp, 'database/ahorcado/manifest.json'), 'utf8'), '{"previo":true}');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('filtros combinados: campos que se intersectan, opciones que se suman y vías de inclusión', () => {
  const f = R.presetFilters(cat, 0);
  f.min = 40; f.max = 99;
  f.leagues = new Set(['204']);
  const premier = R.filterRows(data, f, cat);
  assert.ok(premier.length > 100 && premier.every(row => row[C.leagues].includes('204')));
  f.countries = new Set(['204']);
  const english = R.filterRows(data, f, cat);
  assert.ok(english.length && english.every(row => row[C.country] === '204'));
  f.clubs = new Set();
  assert.equal(R.filterRows(data, f, cat).length, 0, 'Ninguno club da cero');
  // Un internacional de otra liga entra por su selección si ésta sigue activa.
  const g = R.presetFilters(cat, 0);
  g.min = 40; g.max = 99;
  g.leagues = new Set(['9009']);
  const viaNational = R.filterRows(data, g, cat);
  assert.ok(viaNational.some(row => row[C.leagues].includes('236')));
  assert.ok(R.isCustom(g, cat));
  g.zones = new Set();
  assert.equal(R.filterRows(data, g, cat).length, 0);
  assert.ok(!R.isCustom(R.presetFilters(cat, 2), cat));
  const bad = R.presetFilters(cat, 0);
  bad.min = 90; bad.max = 80;
  assert.equal(R.validRange(bad), false);
  assert.equal(R.filterRows(data, bad, cat).length, 0);
});

test('acentos, letras internacionales, separadores, repeticiones, pistas y siete errores', () => {
  assert.equal(R.answerKey('Mbappé'), 'MBAPPE');
  assert.equal(R.answerKey('Ødegaard'), 'ODEGAARD');
  assert.equal(R.answerKey('Lewandowski'), 'LEWANDOWSKI');
  assert.equal(R.answerKey("N'Golo-Đuric Peña"), 'NGOLODURICPENA');
  const round = R.newRound(['1', 'X', "Mac Allister-Ñúñez", 80, 'CMF', '144', '', ['144'], 25]);
  const cells = R.cells(round);
  assert.deepEqual(cells.filter(c => c.separator).map(c => c.char), [' ', '-'], 'separadores visibles desde el inicio');
  let r = R.guess(round, 'n');
  assert.equal(r.hit, true);
  assert.equal(r.count, 2, 'Ñ y N son la misma tecla y se revelan todas');
  assert.equal(R.guess(round, 'N').changed, false, 'repetir no penaliza');
  assert.equal(R.guess(round, '1').changed, false);
  for (const l of 'BDFGHJK') R.guess(round, l);
  assert.equal(round.errors, 7);
  assert.equal(round.over, true);
  assert.equal(round.won, false);
  assert.equal(R.hintLevel(4, false), 0);
  assert.equal(R.hintLevel(5, false), 1);
  assert.equal(R.hintLevel(6, false), 2);
  assert.equal(R.hintLevel(6, true), 0, 'Hardcore oculta ambas pistas');
});

test('puntaje individual y Versus según el plan', () => {
  assert.equal(R.individualPoints(0, 5, false, true), 55, 'cinco fallos en Fácil');
  assert.equal(R.individualPoints(3, 0, true, true), 540);
  assert.equal(R.individualPoints(1, 2, false, false), 0, 'derrota vale cero');
  assert.deepEqual(R.LEVELS.map((_, i) => R.versusPoints(i, true)), [1, 2, 3, 4]);
  assert.equal(R.versusPoints(3, false), 0);
  // Diez rondas: errores 0..6 ganadas, 7 perdida, 1 y 2 ganadas.
  const total = [0, 1, 2, 3, 4, 5, 6, 7, 1, 2].reduce((sum, e) => sum + R.individualPoints(0, e, false, e < 7), 0);
  assert.equal(total, 100 + 91 + 82 + 73 + 64 + 55 + 46 + 0 + 91 + 82);
});

test('el sorteo nunca repite una respuesta dentro de la partida', () => {
  const pool = R.filterRows(data, R.presetFilters(cat, 0), cat);
  const used = new Set();
  let seed = 7;
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  for (let i = 0; i < R.distinctAnswers(pool); i += 1) {
    const row = R.pick(pool, used, random);
    const key = R.answerKey(row[C.answer]);
    assert.ok(!used.has(key));
    used.add(key);
  }
  assert.equal(R.pick(pool, used, random), null);
});
