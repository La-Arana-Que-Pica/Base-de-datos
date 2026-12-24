'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const core = require('../../js/hangman/ahorcado-core.js');

const ROOT = path.resolve(__dirname, '..', '..');
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'builder-player-index.json'), 'utf8'));
const shirts = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'ahorcado-camisetas.json'), 'utf8')).shirts;
const db = core.prepareDatabase(index, shirts);

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function sample(filter, difficulty, draws = 15000, seed = 7) {
  const { candidates } = core.eligibleFor(db, filter, difficulty);
  const rng = seeded(seed);
  const counts = new Map();
  let overall = 0;
  for (let i = 0; i < draws; i += 1) {
    const entry = core.pickCandidate(candidates, { rng });
    overall += entry.player.overall;
    counts.set(entry.player.id, (counts.get(entry.player.id) || 0) + 1);
  }
  return { candidates, counts, meanOverall: overall / draws, draws };
}

test('normaliza acentos y letras internacionales a una sola tecla', () => {
  assert.equal(core.baseLetter('ñ'), 'N');
  assert.equal(core.baseLetter('Á'), 'A');
  assert.equal(core.baseLetter('ø'), 'O');
  assert.equal(core.baseLetter('ı'), 'I');
  assert.equal(core.baseLetter('Đ'), 'D');
  assert.equal(core.baseLetter('ć'), 'C');
  assert.equal(core.baseLetter('-'), '');
  assert.equal(core.letterKey('Di María'), 'DIMARIA');
});

test('extrae apellidos compuestos, partículas, apodos y nombres futbolísticos', () => {
  const answer = (...args) => core.extractAnswer(...args);
  assert.equal(answer('Á. Di María').text, 'Di María');
  assert.equal(answer('V. Van Dijk', 'VIRGIL').text, 'Van Dijk');
  assert.equal(answer('H. López Muñoz').text, 'López Muñoz');
  assert.equal(answer('A. Al-Hamadi', 'AL HAMADI').text, 'Al-Hamadi');
  assert.equal(answer('F. González M.').text, 'González');
  assert.equal(answer('S. Oregel Jr.').text, 'Oregel');
  assert.deepEqual([answer('Pedri').text, answer('Pedri').kind], ['Pedri', 'mononym']);
  assert.deepEqual([answer('Rafael Leão', 'RAFAEL LEAO').text, answer('Rafael Leão', 'RAFAEL LEAO').kind], ['Rafael Leão', 'footballName']);
  assert.equal(answer('Mateus Lusuardi', 'M. LUSUARDI').text, 'Lusuardi');
  assert.equal(answer('Diego Llorente', 'LLORENTE R.').text, 'Llorente');
  assert.equal(answer('Dani Ceballos', 'DANI C.', '236').text, 'Ceballos');
  assert.equal(answer('Pau Torres', 'PAU', '236').text, 'Torres');
  assert.equal(answer('Son Heung-Min', 'SON', '16').text, 'Son');
  assert.equal(answer('Malparitti II', 'MALPARITTI').text, 'Malparitti');
});

test('excluye respuestas ambiguas o imposibles con su motivo', () => {
  const reason = (...args) => core.extractAnswer(...args).reason;
  assert.match(reason('Ayrton Lucas', 'AYRTON', '146'), /camiseta/);
  assert.match(reason('Lucas Moura', 'LUCAS', '146'), /camiseta/);
  assert.match(reason('Jair Cunha'), /sin validar/);
  assert.match(reason('M. Weiß'), /equivalente/);
  assert.match(reason('A. Ba'), /corto/);
  assert.equal(core.extractAnswer('Ki Sung-Yeung', 'KI.S.Y', '16').ok, false);
  const excluded = new Set(db.excluded.map(item => item.id));
  assert.ok(db.excluded.every(item => item.reason), 'cada exclusión registra su motivo');
  assert.ok(db.players.every(player => !excluded.has(player.id)));
});

test('la base real produce miles de apellidos válidos y resolubles', () => {
  assert.ok(db.players.length > 6500, `elegibles: ${db.players.length}`);
  assert.ok(db.excluded.length < index.players.length * 0.03, `excluidos: ${db.excluded.length}`);
  for (const player of db.players) {
    assert.equal(core.answerProblem(player.answer), '', `${player.name} → ${player.answer}`);
    const letters = core.buildCells(player.answer).filter(cell => cell.type === 'letter');
    assert.ok(letters.length >= 3 && letters.every(cell => /^[A-Z]$/.test(cell.letter)), player.name);
    assert.ok(core.letterKey(player.name).includes(player.answerKey), `${player.name} contiene ${player.answer}`);
    assert.ok(new Set(letters.map(cell => cell.letter)).size <= 26);
    assert.ok(core.POSITION_GROUPS[player.position]);
  }
  const ids = db.players.map(player => player.id);
  assert.equal(new Set(ids).size, ids.length, 'cada jugador es único');
});

test('los filtros calculan la dificultad sobre el conjunto filtrado', () => {
  const lpf = core.filterPlayers(db, { type: 'league', value: '144' });
  assert.ok(lpf.length > 300 && lpf.every(player => player.leagueIds.includes('144')));
  const easy = core.eligibleFor(db, { type: 'league', value: '144' }, 'easy');
  assert.equal(easy.poolSize, lpf.length);
  const share = easy.candidates.length / lpf.length;
  assert.ok(share > 0.12 && share < 0.22, `Fácil LPF ${share}`);
  const minEasy = Math.min(...easy.candidates.map(entry => entry.player.overall));
  const lpfSorted = lpf.map(player => player.overall).sort((a, b) => b - a);
  assert.ok(minEasy >= lpfSorted[Math.floor(lpf.length * 0.25)], 'Fácil usa las mayores medias de la liga, no del mundo');
  const counts = core.availability(db, { type: 'global' }).counts;
  assert.ok(counts.easy < counts.medium && counts.medium < counts.hard && counts.hard < counts.impossible);
  assert.equal(counts.impossible, db.players.length);
  const argentines = core.filterPlayers(db, { type: 'country', value: '144' });
  assert.ok(argentines.length > 500 && argentines.every(player => player.countryId === '144'));
  const boca = core.filterPlayers(db, { type: 'club', value: '139' });
  assert.ok(boca.length > 15 && boca.every(player => player.clubId === '139'));
});

test('las dificultades forman desafíos progresivos con datos reales', () => {
  for (const filter of [{ type: 'global' }, { type: 'league', value: '144' }, { type: 'league', value: '204' }, { type: 'country', value: '144' }]) {
    const means = core.DIFFICULTY_ORDER.map(difficulty => sample(filter, difficulty).meanOverall);
    for (let i = 1; i < means.length; i += 1) assert.ok(means[i] < means[i - 1] - 2, `${JSON.stringify(filter)}: ${means.map(m => m.toFixed(1))}`);
  }
  // Las estrellas son raras en Imposible y los desconocidos, raros en Fácil.
  const impossible = sample({ type: 'global' }, 'impossible');
  const starShare = [...impossible.counts].filter(([id]) => impossible.candidates.find(entry => entry.player.id === id).percentile <= 0.1)
    .reduce((sum, [, count]) => sum + count, 0) / impossible.draws;
  assert.ok(starShare < 0.02, `estrellas en Imposible: ${starShare}`);
  const easy = core.eligibleFor(db, { type: 'global' }, 'easy');
  assert.ok(easy.candidates.every(entry => entry.percentile <= core.DIFFICULTIES.easy.cutoff + 1e-9));
});

test('un futbolista muy conocido casi no aparece en Difícil dentro de su liga', () => {
  const paredes = db.players.find(player => player.name === 'L. Paredes' && player.leagueIds.includes('144'));
  assert.ok(paredes, 'Leandro Paredes está en la Liga Argentina');
  const hard = sample({ type: 'league', value: '144' }, 'hard', 40000, 11);
  const uniform = 1 / hard.candidates.length;
  const observed = (hard.counts.get(paredes.id) || 0) / hard.draws;
  assert.ok(observed < uniform / 5, `Paredes ${observed} vs uniforme ${uniform}`);
  const easy = sample({ type: 'league', value: '144' }, 'easy', 40000, 11);
  assert.ok((easy.counts.get(paredes.id) || 0) / easy.draws > 1 / easy.candidates.length, 'en Fácil es más probable que el promedio');
});

test('evita repetir jugadores y apellidos dentro de la partida', () => {
  const { candidates } = core.eligibleFor(db, { type: 'league', value: '204' }, 'medium');
  const rng = seeded(3);
  const exclude = new Set();
  const keys = new Set();
  for (let i = 0; i < core.ROUNDS_PER_MATCH; i += 1) {
    const entry = core.pickCandidate(candidates, { rng, exclude, excludeKeys: keys });
    assert.ok(!exclude.has(entry.player.id) && !keys.has(entry.player.answerKey));
    exclude.add(entry.player.id);
    keys.add(entry.player.answerKey);
  }
  const recent = new Set(candidates.slice(0, 50).map(entry => entry.player.id));
  let hits = 0;
  for (let i = 0; i < 2000; i += 1) if (recent.has(core.pickCandidate(candidates, { rng, recent }).player.id)) hits += 1;
  const baseline = candidates.slice(0, 50).reduce((sum, entry) => sum + entry.weight, 0) / candidates.reduce((sum, entry) => sum + entry.weight, 0);
  assert.ok(hits / 2000 < baseline / 3, 'los vistos recientemente se penalizan');
});

function playerWith(overrides) {
  return { id: 'x', answer: 'Di María', answerKey: 'DIMARIA', answerKind: 'surname', positionGroup: 'Delantero', clubName: 'CA Rosario Central', countryId: '144', age: 37, ...overrides };
}

test('errores, aciertos, letras repetidas, pistas y derrota a los siete errores', () => {
  const round = core.createRound({ player: playerWith(), percentile: 0.2 }, { filterType: 'global' });
  assert.deepEqual(round.cells.map(cell => cell.type), ['letter', 'letter', 'space', 'letter', 'letter', 'letter', 'letter', 'letter']);
  assert.equal(core.applyGuess(round, 'a'), 'hit');
  assert.equal(core.applyGuess(round, 'á'), 'repeat');
  assert.equal(core.applyGuess(round, '1'), 'invalid');
  for (const letter of ['Z', 'X', 'Q', 'W']) assert.equal(core.applyGuess(round, letter), 'miss');
  assert.equal(core.applyGuess(round, 'Z'), 'repeat');
  assert.equal(round.wrong.length, 4);
  assert.equal(core.visibleHints(round).length, 0);
  core.applyGuess(round, 'K');
  assert.deepEqual(core.visibleHints(round).map(hint => [hint.key, hint.value]), [['position', 'Delantero']]);
  core.applyGuess(round, 'J');
  assert.deepEqual(core.visibleHints(round).map(hint => [hint.key, hint.value]), [['position', 'Delantero'], ['club', 'CA Rosario Central']]);
  assert.equal(round.status, 'playing');
  core.applyGuess(round, 'V');
  assert.equal(round.status, 'lost');
  assert.equal(core.applyGuess(round, 'D'), 'over');

  const win = core.createRound({ player: playerWith(), percentile: 0.2 }, {});
  for (const letter of 'DIMAR') core.applyGuess(win, letter);
  assert.equal(win.status, 'won');
});

test('Hardcore no muestra pistas y los filtros cambian la pista del club', () => {
  const hardcore = core.createRound({ player: playerWith(), percentile: 0.2 }, { hardcore: true });
  for (const letter of 'ZXQWKJ') core.applyGuess(hardcore, letter);
  assert.deepEqual(core.visibleHints(hardcore), []);
  const byClub = core.buildHints(playerWith(), { filterType: 'club' });
  assert.deepEqual(byClub.map(hint => hint.key), ['position', 'country']);
  assert.equal(byClub[1].value, 'Argentina');
  const noClubByCountry = core.buildHints(playerWith({ clubName: '' }), { filterType: 'country' });
  assert.deepEqual(noClubByCountry.map(hint => hint.key), ['position', 'age']);
});

test('el puntaje premia dificultad, rareza, precisión, amplitud y Hardcore', () => {
  const score = input => core.scoreRound({ won: true, difficulty: 'medium', percentile: 0.3, errors: 2, eligibleCount: 500, hardcore: false, ...input }).total;
  assert.equal(core.scoreRound({ won: false, difficulty: 'impossible', percentile: 1, errors: 0, eligibleCount: 7000 }).total, 0);
  assert.ok(score({ errors: 0 }) > score({ errors: 3 }) && score({ errors: 3 }) > score({ errors: 6 }));
  assert.ok(score({ percentile: 0.45 }) > score({ percentile: 0.05 }), 'menor media → más puntos');
  assert.ok(score({ difficulty: 'easy' }) < score({ difficulty: 'medium' }) && score({ difficulty: 'hard' }) < score({ difficulty: 'impossible' }));
  assert.ok(score({ eligibleCount: 1000 }) > score({ eligibleCount: 50 }) && score({ eligibleCount: 50 }) > score({ eligibleCount: 3 }));
  assert.ok(score({ hardcore: true }) > score({}));
  // Difícil/Imposible con seis errores valen más que una estrella rápida en Fácil.
  const quickStar = score({ difficulty: 'easy', percentile: 0, errors: 0, eligibleCount: 1100 });
  assert.ok(score({ difficulty: 'hard', percentile: 0.47, errors: 6, eligibleCount: 5000 }) > quickStar);
  assert.ok(score({ difficulty: 'impossible', percentile: 0.8, errors: 6, eligibleCount: 7000 }) > quickStar);
  // Filtrar a tres conocidos no supera jugar en un universo amplio.
  assert.ok(score({ difficulty: 'impossible', percentile: 1, errors: 0, eligibleCount: 3 }) < score({ difficulty: 'medium', percentile: 0.2, errors: 0, eligibleCount: 3000 }));
  const breakdown = core.scoreRound({ won: true, difficulty: 'hard', percentile: 0.5, errors: 1, eligibleCount: 400, hardcore: true }).breakdown;
  assert.deepEqual(breakdown.map(item => item.key), ['base', 'rarity', 'errors', 'breadth', 'hardcore']);
});

test('el buscador aproximado tolera parciales, mayúsculas y errores leves', () => {
  const text = 'Ahorcado Futbolero Minijuego Conocimiento apellidos futbolistas';
  assert.ok(core.fuzzyScore('ahorc', text) > 0);
  assert.ok(core.fuzzyScore('AHORCADO', text) > 0);
  assert.ok(core.fuzzyScore('ahorcdo', text) > 0);
  assert.ok(core.fuzzyScore('futbolro', text) > 0);
  assert.ok(core.fuzzyScore('tier', 'Rankings y Tier Lists') > 0);
  assert.ok(core.fuzzyScore('drfat', 'LAqP Draft estrategia') > 0);
  assert.equal(core.fuzzyScore('zzzz', text), 0);
  assert.ok(core.fuzzyScore('ahorcado', text) > core.fuzzyScore('ahorcdo', text));
});
