/**
 * Shootout Cup · competiciones jugables (node --test).
 * Usa la base real (database/penales/equipos.json). Cubre: formatos, participantes, sorteos,
 * simulaciones, progresión, guardado/carga, recuperación y miles de torneos simulados.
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
const { levelFromKey } = await mod('core/difficulty.js');
const comps = await mod('modes/competitions.js');
const formats = await mod('modes/formats.js');
const draw = await mod('modes/draw.js');
const sim = await mod('modes/match-sim.js');
const T = await mod('modes/tournament.js');
const save = await mod('modes/save.js');

const R = buildRoster(JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'penales', 'equipos.json'), 'utf8')));
const rating = (id) => comps.teamRating(R, R.team(id));
const memStorage = () => {
  const mem = new Map();
  return { mem, getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
};
const EXPECTED_SIZE = { mundial: 48, champions: 36, europa: 36, conference: 36, libertadores: 32, sudamericana: 40, 'mundial-clubes': 32,
  'copa-america': 16, euro: 16, 'nations-league': 16 };

function newState(id, userTeamId, seed, level = 'normal') {
  const built = formats.buildCompetition(R, id, { userTeamId, seed });
  const state = { ...built, level, status: 'playing', champion: null, pending: null, lastRound: null, seenIntro: true };
  T.updateStatus(state);
  return state;
}

/** Juega una competición entera; `userWins(step)` decide la tanda del usuario. */
function playOut(state, userWins, rng = createRng(1)) {
  let guard = 0, userTies = 0;
  while (guard++ < 40) {
    const step = T.nextStep(state);
    if (step.type === 'done') break;
    if (step.type === 'play') {
      // Tanda del usuario con un resultado válido (se genera con las reglas oficiales).
      const so = createShootout({ first: 'home' });
      const win = userWins(step);
      while (!so.finished) {
        const side = so.nextSide();
        // Ganar: el usuario convierte todo y el rival falla todo (resultado legal). Perder: al revés.
        const good = (side === 'home') === win;
        so.record(side, good ? 'goal' : 'saved');
      }
      const userWon = so.winner === 'home';
      T.beginUserTie(state, step);
      T.applyUserResult(state, R, { ...step, userWon, kicks: { user: so.kicks.home, rival: so.kicks.away }, score: { user: so.score().home, rival: so.score().away } });
      userTies += 1;
    } else {
      T.simulateNextRound(state, R);
    }
  }
  return { userTies };
}

function checkInvariants(state) {
  const b = state.bracket;
  const ids = new Set(state.participants.map(p => p.id));
  for (const id of ids) assert.ok(R.team(id), `equipo ${id} existe en la base`);
  const first = draw.bracketTeams(b);
  assert.equal(new Set(first).size, first.length, 'sin repetidos en el cuadro');
  for (let r = 0; r < b.rounds.length; r += 1) {
    for (const [i, t] of b.rounds[r].entries()) {
      if (!t.winner) continue;
      assert.ok(t.winner === t.a || t.winner === t.b);
      if (!t.bye) {
        assert.ok(sim.isValidShootout(t.kicks, 'a') || sim.isValidShootout(t.kicks, 'b'), `tanda válida ${r}-${i}: ${JSON.stringify(t.kicks)}`);
        const ga = t.kicks.a.filter(k => k === 'goal').length, gb = t.kicks.b.filter(k => k === 'goal').length;
        assert.deepEqual(t.score, { a: ga, b: gb }, 'marcador = goles de la tanda');
        assert.equal(t.winner, ga > gb ? t.a : t.b, 'gana quien hizo más goles');
      }
      const next = b.rounds[r + 1];
      if (next) assert.equal(i % 2 === 0 ? next[i >> 1].a : next[i >> 1].b, t.winner, 'el ganador avanza a su lugar');
      const loser = t.winner === t.a ? t.b : t.a;
      if (loser) for (const later of b.rounds.slice(r + 1)) assert.ok(!later.some(x => x.a === loser || x.b === loser), 'un eliminado no reaparece');
    }
  }
}

/* ── Participantes y formatos ─────────────────────────────────────────────── */

test('se pueden iniciar las 20 competiciones con participantes reales, sin repetidos y en cantidad válida', () => {
  assert.deepEqual(comps.PLAYABLE.map(c => c.id), ['mundial', 'copa-america', 'euro', 'nations-league', 'champions', 'europa', 'conference',
    'libertadores', 'sudamericana', 'mundial-clubes', 'leagues-cup', 'copa-argentina', 'copa-brasil', 'copa-chile', 'fa-cup',
    'copa-del-rey', 'coppa-italia', 'coupe-de-france', 'dfb-pokal', 'kings-cup']);
  for (const c of comps.playableWith(R)) {
    const elig = comps.eligibleTeams(R, c);
    // Usuario fuerte, débil y del medio.
    const sorted = [...elig].sort((a, b) => rating(b.id) - rating(a.id));
    for (const user of [sorted[0], sorted[sorted.length >> 1], sorted[sorted.length - 1]]) {
      for (const seed of [1, 2, 3]) {
        const s = formats.buildCompetition(R, c.id, { userTeamId: user.id, seed: seed * 1009 });
        const ids = s.participants.map(p => p.id);
        assert.equal(new Set(ids).size, ids.length, `${c.id}: sin repetidos`);
        assert.ok(ids.includes(user.id), `${c.id}: el usuario participa`);
        assert.ok(ids.every(id => elig.some(t => t.id === id)), `${c.id}: sólo elegibles de la base`);
        assert.equal(ids.length, EXPECTED_SIZE[c.id] ?? elig.length, `${c.id}: cantidad`);
        assert.equal(s.stages.length, s.bracket.rounds.length);
        assert.ok(draw.isAlive(s.bracket, user.id) && draw.userTie(s.bracket, user.id), `${c.id}: el usuario llega a la eliminatoria`);
        checkInvariants({ ...s });
      }
    }
  }
});

test('mismo torneo y misma semilla → mismo sorteo (el cuadro queda fijado)', () => {
  for (const c of comps.playableWith(R)) {
    const user = comps.eligibleTeams(R, c)[0].id;
    assert.deepEqual(formats.buildCompetition(R, c.id, { userTeamId: user, seed: 77 }), formats.buildCompetition(R, c.id, { userTeamId: user, seed: 77 }));
  }
});

test('Copa Argentina y Copa de Brasil: todos los clubes del país (primera + ascenso) y pases directos', () => {
  for (const [id, country, total, ascenso] of [['copa-argentina', 'ARG', 37, 9], ['copa-brasil', 'BRA', 24, 4]]) {
    const s = formats.buildCompetition(R, id, { userTeamId: comps.eligibleTeams(R, id)[0].id, seed: 5 });
    assert.equal(s.participants.length, total);
    assert.ok(s.participants.every(p => R.team(p.id).country === country && !R.team(p.id).national));
    assert.equal(s.participants.filter(p => R.team(p.id).div === 2).length, ascenso, 'incluye el ascenso de «Otros latinoamericanos»');
    const byes = s.bracket.rounds[0].filter(t => t.bye);
    assert.equal(s.bracket.size - total, byes.length, 'pases directos = lugares vacíos');
    // Los pases directos son para primera división.
    assert.ok(byes.every(t => R.team(t.a).div === 1));
  }
  const ar = formats.buildCompetition(R, 'copa-argentina', { userTeamId: '138', seed: 1 });
  assert.deepEqual(ar.stages, ['32avos de final', '16avos de final', 'Octavos de final', 'Cuartos de final', 'Semifinal', 'Final']);
  const br = formats.buildCompetition(R, 'copa-brasil', { userTeamId: '1248', seed: 1 });
  assert.equal(br.stages[0], 'Quinta fase');
});

test('un club del ascenso puede eliminar a uno de primera (y llegar lejos)', () => {
  let upsets = 0, deepRuns = 0;
  for (let s = 1; s <= 120; s += 1) {
    const st = newState('copa-argentina', '138', s * 31);
    // El usuario como un equipo más: también se simula su cruce.
    for (let r = draw.currentRound(st.bracket); r !== null; r = draw.currentRound(st.bracket)) T.simulateRound(st, R, r, { includeUser: true });
    for (const round of st.bracket.rounds) for (const t of round) {
      if (!t.winner || t.bye) continue;
      const w = R.team(t.winner), l = R.team(t.winner === t.a ? t.b : t.a);
      if (w.div === 2 && l.div === 1) upsets += 1;
    }
    const cuartos = st.bracket.rounds[3].flatMap(t => [t.a, t.b]);
    if (cuartos.some(id => R.team(id).div === 2)) deepRuns += 1;
  }
  assert.ok(upsets > 10, `batacazos: ${upsets}`);
  assert.ok(deepRuns > 0, 'algún club del ascenso llegó a cuartos');
});

test('Libertadores: 10 países, cupos parecidos a los reales, grupos sin compatriotas y primeros vs segundos', () => {
  const counts = {};
  for (let s = 1; s <= 60; s += 1) {
    const st = formats.buildCompetition(R, 'libertadores', { userTeamId: '138', seed: s * 97 });
    const per = {};
    for (const p of st.participants) per[R.team(p.id).country] = (per[R.team(p.id).country] || 0) + 1;
    assert.deepEqual(Object.keys(per).sort(), [...comps.CONMEBOL].sort(), 'los diez países representados');
    assert.ok(per.ARG >= 5 && per.ARG <= 8 && per.BRA >= 5 && per.BRA <= 9, JSON.stringify(per));
    for (const c of Object.keys(per)) counts[c] = (counts[c] || 0) + per[c];
    assert.ok(st.participants.every(p => R.team(p.id).div === 1));
    // Grupos: 8 de 4; compatriotas sólo si alguno viene de la fase previa.
    assert.equal(st.pre.groups.length, 8);
    const via = Object.fromEntries(st.participants.map(p => [p.id, p.via]));
    for (const g of st.pre.groups) {
      assert.equal(g.table.length, 4);
      const direct = g.table.filter(r => via[r.id] !== 'qualifier').map(r => R.team(r.id).country);
      assert.equal(new Set(direct).size, direct.length, `${g.name}: sin compatriotas`);
      for (const r of g.table) assert.equal(r.pj, 6, 'ida y vuelta');
    }
    const winners = new Set(st.pre.groups.map(g => g.table[0].id));
    const runners = new Set(st.pre.groups.map(g => g.table[1].id));
    for (const t of st.bracket.rounds[0]) assert.ok(winners.has(t.a) && runners.has(t.b), 'octavos: primero vs segundo');
    assert.ok(st.pre.user.position <= 2);
  }
  assert.ok(counts.BRA / 60 > 6 && counts.ARG / 60 > 5.5, `promedios ${JSON.stringify(counts)}`);
});

test('Mundial 2026: 12 grupos con reparto por confederación, 32 clasificados y cuadro FIFA', () => {
  const st = formats.buildCompetition(R, 'mundial', { userTeamId: '1141', seed: 11 }); // Nueva Zelanda (de las más débiles)
  assert.equal(st.pre.groups.length, 12);
  for (const g of st.pre.groups) {
    const confs = g.table.map(r => R.team(r.id).conf);
    for (const c of new Set(confs)) assert.ok(confs.filter(x => x === c).length <= (c === 'UEFA' ? 2 : 1), `${g.name}: ${confs}`);
    for (const r of g.table) assert.equal(r.pj, 3);
  }
  const qualified = draw.bracketTeams(st.bracket);
  assert.equal(qualified.length, 32);
  assert.equal(st.pre.thirds.length, 8);
  const tops = st.pre.groups.flatMap(g => [g.table[0].id, g.table[1].id]);
  assert.deepEqual([...qualified].sort(), [...tops, ...st.pre.thirds].sort());
  assert.ok(st.participants.some(p => R.team(p.id).country === 'MEX') && st.pre.groups[0].table.some(r => R.team(r.id).country === 'MEX'), 'México en el grupo A');
  assert.ok(st.pre.groups[3].table.some(r => R.team(r.id).country === 'USA'), 'Estados Unidos en el grupo D');
  assert.ok(qualified.includes('1141'));
  // Las 495 combinaciones de terceros tienen asignación válida (nunca un tercero contra su propio grupo).
  const letters = 'ABCDEFGHIJKL'.split('');
  let combos = 0;
  const rec = (start, chosen) => {
    if (chosen.length === 8) {
      combos += 1;
      const a = formats.assignThirds(chosen);
      assert.ok(a, `sin asignación: ${chosen.join('')}`);
      for (const s of a) assert.notEqual(formats.WC_R32[s.i][1 - s.side].slice(1), s.group);
      return;
    }
    for (let i = start; i < letters.length; i += 1) rec(i + 1, [...chosen, letters[i]]);
  };
  rec(0, []);
  assert.equal(combos, 495);
});

test('Champions y Europa: 36 clubes, fase de liga, 1-8 a octavos, play-offs 9-24 y cuadro fijo', () => {
  for (const id of ['champions', 'europa']) {
    for (let s = 1; s <= 25; s += 1) {
      const st = formats.buildCompetition(R, id, { userTeamId: id === 'champions' ? '109' : '101', seed: s * 131 });
      const table = st.pre.table;
      assert.equal(table.length, 36);
      for (const row of table) assert.equal(row.pj, 8, 'ocho partidos por club');
      const pos = Object.fromEntries(table.map((r, i) => [r.id, i + 1]));
      const r0 = st.bracket.rounds[0];
      // Pares de primera ronda: [pase directo (1-8), play-off] por cada cruce de octavos.
      for (let k = 0; k < 8; k += 1) {
        const seeded = r0[2 * k], po = r0[2 * k + 1];
        assert.ok(seeded.bye && pos[seeded.a] <= 8);
        assert.ok(!po.bye && pos[po.a] >= 9 && pos[po.a] <= 16 && pos[po.b] >= 17 && pos[po.b] <= 24);
        assert.equal(pos[po.a] + pos[po.b] >= 32 && pos[po.a] + pos[po.b] <= 34, true, `play-off ${pos[po.a]} vs ${pos[po.b]}`);
        const group = Math.ceil(pos[seeded.a] / 2); // 1-2 → 1 … 7-8 → 4
        const poGroup = { 1: [15, 16], 2: [13, 14], 3: [11, 12], 4: [9, 10] }[group];
        assert.ok(poGroup.includes(pos[po.a]), `cabeza ${pos[seeded.a]} contra el play-off de ${pos[po.a]}`);
      }
      const half = (p) => r0.findIndex(t => pos[t.a] === p) < 8;
      for (const [x, y] of [[1, 2], [3, 4], [5, 6], [7, 8]]) assert.notEqual(half(x), half(y), `${x} y ${y} en mitades opuestas`);
      assert.ok(st.pre.user.position <= 24);
      assert.ok(st.participants.every(p => comps.UEFA_CLUB_COUNTRIES.includes(R.team(p.id).country) && R.team(p.id).div === 1));
    }
  }
  // Misma temporada ficticia (misma semilla): Champions y Europa no comparten clubes.
  for (let s = 1; s <= 20; s += 1) {
    const ucl = formats.buildCompetition(R, 'champions', { userTeamId: '109', seed: s });
    const uel = formats.buildCompetition(R, 'europa', { userTeamId: '109', seed: s });
    const a = new Set(ucl.participants.map(p => p.id).filter(id => id !== '109'));
    const shared = uel.participants.filter(p => a.has(p.id));
    assert.equal(shared.length, 0, `compartidos: ${shared.map(p => p.id)}`);
  }
});

test('Europa League: composición distinta a la Champions y con ligas fuera de las cinco grandes', () => {
  let other = 0, top = 0;
  for (let s = 1; s <= 30; s += 1) {
    const ucl = formats.buildCompetition(R, 'champions', { userTeamId: '109', seed: s * 7 });
    const uel = formats.buildCompetition(R, 'europa', { userTeamId: '101', seed: s * 7 });
    other += uel.participants.filter(p => !comps.BIG_FIVE.includes(R.team(p.id).country)).length;
    const avg = (x) => x.participants.reduce((n, p) => n + p.rating, 0) / x.participants.length;
    if (avg(ucl) > avg(uel)) top += 1;
  }
  assert.ok(other / 30 >= 3, `clubes de otras ligas por Europa League: ${other / 30}`);
  assert.ok(top >= 28, 'la Champions es de mayor jerarquía');
});

/* ── Simulación de tandas ─────────────────────────────────────────────────── */

test('tandas simuladas: resultados posibles, favorito con ventaja pero sin garantía', () => {
  const rng = createRng(3);
  const scores = new Set();
  let favWins = 0, sudden = 0;
  const N = 3000;
  for (let i = 0; i < N; i += 1) {
    const s = sim.simulateShootout(R, R.team('109'), R.team('4999'), rng); // Real Madrid vs Guillermo Brown
    assert.ok(sim.isValidShootout(s.kicks, s.first));
    assert.ok(s.kicks.a.length <= 5 || s.kicks.a.length === s.kicks.b.length, 'muerte súbita por rondas completas');
    if (s.winner === '109') favWins += 1;
    if (s.kicks.a.length > 5) sudden += 1;
    scores.add(`${Math.max(s.score.a, s.score.b)}-${Math.min(s.score.a, s.score.b)}`);
    assert.notEqual(s.score.a, s.score.b);
  }
  assert.ok(favWins / N > 0.65 && favWins / N < 0.95, `favorito ${favWins / N}`);
  assert.ok(sudden > 0 && ['4-3', '5-4', '3-2'].every(x => scores.has(x)), [...scores].join(' '));
  // Parejos ≈ 50 %.
  let a = 0;
  for (let i = 0; i < N; i += 1) if (sim.simulateShootout(R, R.team('138'), R.team('139'), rng).winner === '138') a += 1;
  assert.ok(Math.abs(a / N - 0.5) < 0.08, `clásico parejo: ${a / N}`);
  // Las tandas imposibles se rechazan.
  assert.equal(sim.isValidShootout({ a: ['goal', 'goal', 'goal', 'goal', 'goal'], b: ['saved', 'saved', 'saved', 'saved', 'saved'] }, 'a'), false);
  assert.equal(sim.isValidShootout({ a: ['goal', 'goal', 'goal', 'goal'], b: ['saved', 'saved', 'saved', 'saved'] }, 'a'), false, 'se define antes (3-0)');
  assert.equal(sim.isValidShootout({ a: ['goal', 'goal', 'goal'], b: ['saved', 'saved', 'saved'] }, 'a'), true);
});

/* ── Progresión, victoria, derrota y simulaciones masivas ─────────────────── */

test('se puede ganar una competición completa de punta a punta (las 19)', () => {
  for (const c of comps.playableWith(R)) {
    const user = comps.eligibleTeams(R, c)[3].id;
    const st = newState(c.id, user, 4242);
    const entry = draw.entryRound(st.bracket, user);
    const { userTies } = playOut(st, () => true);
    assert.equal(st.status, 'champion', c.id);
    assert.equal(st.champion, user);
    assert.equal(userTies, st.bracket.rounds.length - entry, `${c.id}: juega todas sus rondas`);
    assert.deepEqual(T.nextStep(st), { type: 'done', champion: user });
    checkInvariants(st);
  }
});

test('se puede perder sin bloquear el juego: el torneo sigue hasta conocer al campeón', () => {
  for (const c of comps.playableWith(R)) {
    const st = newState(c.id, comps.eligibleTeams(R, c)[1].id, 99);
    playOut(st, (step) => step.round > draw.entryRound(st.bracket, st.userTeamId)); // pierde su primera tanda
    assert.equal(st.status, 'eliminated');
    assert.ok(st.champion && st.champion !== st.userTeamId);
    assert.equal(T.nextStep(st).type, 'done');
    checkInvariants(st);
  }
});

test('simulación masiva: cientos de torneos completos sin estados inválidos', () => {
  const rng = createRng(2026);
  let n = 0;
  for (const c of comps.playableWith(R)) {
    const elig = comps.eligibleTeams(R, c);
    for (let k = 0; k < 40; k += 1) {
      const user = elig[Math.floor(rng.next() * elig.length)].id;
      const st = newState(c.id, user, Math.floor(rng.next() * 2 ** 31), ['facil', 'normal', 'dificil'][k % 3]);
      const storage = memStorage();
      playOut(st, () => rng.chance(0.6), rng);
      assert.ok(save.saveCompetition(st, storage), 'el estado final se puede guardar');
      const back = save.loadCompetition(storage);
      assert.deepEqual(back.bracket, st.bracket);
      assert.ok(['champion', 'eliminated'].includes(st.status));
      assert.ok(st.champion && draw.isAlive(st.bracket, st.champion));
      checkInvariants(st);
      n += 1;
    }
  }
  assert.equal(n, comps.playableWith(R).length * 40);
});

test('dificultad progresiva: la elegida manda, sube poco en rondas finales y menos contra rivales débiles', () => {
  const total = 5;
  for (const level of ['facil', 'normal', 'dificil']) {
    const base = levelFromKey(level);
    const seq = [0, 1, 2, 3, 4].map(r => T.tieDifficulty(level, r, total, 82));
    assert.equal(seq[0].difficulty, base, 'primeras rondas = dificultad elegida');
    assert.equal(seq[1].difficulty, base);
    for (let i = 1; i < seq.length; i += 1) {
      assert.ok(seq[i].difficulty >= seq[i - 1].difficulty);
      assert.ok(seq[i].pressureBonus >= seq[i - 1].pressureBonus);
    }
    assert.ok(seq[4].difficulty - base <= 0.25 + 1e-9, 'subida leve');
    assert.ok(seq[4].difficulty <= 3);
    assert.ok(seq[4].pressureBonus > 0 && seq[4].pressureBonus <= 0.12 + 1e-9);
    // Rival débil en la final: mucho menos exigente que uno fuerte.
    const weak = T.tieDifficulty(level, 4, total, 60);
    assert.ok(weak.pressureBonus < seq[4].pressureBonus * 0.5);
    // Velocidad de la flecha: cambio moderado entre octavos y final (< 10 %).
    assert.ok(seq[4].params.aimSpeed / seq[0].params.aimSpeed < 1.1);
  }
  // Partido de competición: el motor recibe dificultad y presión; el entrenamiento no cambia.
  const st = newState('libertadores', '138', 5);
  const step = T.nextStep(st);
  const ms = T.matchSettings(st, R, step);
  assert.equal(ms.mode, 'shootout');
  assert.equal(ms.homeId, '138');
  assert.equal(ms.awayId, step.rivalId);
  assert.ok(ms.competition && ms.competition.round === step.round);
  const src = fs.readFileSync(path.join(ROOT, 'js', 'shootout-cup', 'game.js'), 'utf8');
  assert.match(src, /Number\(settings\.pressureBonus\) \|\| 0/, 'sin pressureBonus (entrenamiento) la presión no cambia');
});

/* ── Guardado, carga y recuperación ───────────────────────────────────────── */

test('guardado: se guarda, se carga sin volver a sortear y valida estructura', () => {
  const storage = memStorage();
  assert.equal(save.loadCompetition(storage), null);
  const st = newState('champions', '173', 321);
  // Jugar una ronda y guardar.
  const step = T.nextStep(st);
  if (step.type === 'play') {
    T.beginUserTie(st, step);
    T.applyUserResult(st, R, { ...step, userWon: true, kicks: { user: ['goal', 'goal', 'goal'], rival: ['saved', 'saved', 'saved'] }, score: { user: 3, rival: 0 } });
  } else T.simulateNextRound(st, R);
  assert.ok(save.saveCompetition(st, storage));
  const back = save.loadCompetition(storage);
  assert.deepEqual(back.bracket, st.bracket, 'mismo cuadro y resultados');
  assert.deepEqual(back.participants, st.participants);
  assert.deepEqual(back.pre, st.pre);
  assert.equal(back.schemaVersion, 2);
  assert.ok(save.hasSavedCompetition(storage));
  // Continuar desde lo cargado lleva al mismo paso que el original.
  assert.deepEqual(T.nextStep(back), T.nextStep(st));
  // Validación.
  assert.throws(() => save.saveCompetition({ ...st, level: 'leyenda' }, storage), /inválido/);
  const dup = structuredClone(st);
  dup.bracket.rounds[0][1].a = dup.bracket.rounds[0][0].a;
  assert.throws(() => save.saveCompetition(dup, storage), /inválido/, 'equipo repetido');
  const badKicks = structuredClone(st);
  badKicks.bracket.rounds[0].find(t => t.kicks).kicks.a.push('gol');
  assert.throws(() => save.saveCompetition(badKicks, storage), /inválido/);
});

test('guardado: formato viejo o dañado se aparta sin romper', () => {
  const storage = memStorage();
  storage.setItem(save.SAVE_KEY, JSON.stringify({ schemaVersion: 1, competitionId: 'mundial', bracket: { size: 2, rounds: [] } }));
  assert.equal(save.loadCompetition(storage), null);
  assert.ok(storage.mem.has(`${save.SAVE_KEY}-danado`));
  assert.equal(storage.getItem(save.SAVE_KEY), null);
  storage.setItem(save.SAVE_KEY, 'no es json');
  assert.equal(save.loadCompetition(storage), null);
  assert.equal(save.loadCompetition(null), null);
});

test('recuperación: tanda interrumpida no cuenta, no hay resultados duplicados', () => {
  const storage = memStorage();
  const st = newState('mundial', '50', 8);
  const step = T.nextStep(st);
  assert.equal(step.type, 'play');
  T.beginUserTie(st, step);
  save.saveCompetition(st, storage);
  // «Se cerró el navegador» a mitad de la tanda.
  const back = save.loadCompetition(storage);
  assert.deepEqual(back.pending && [back.pending.round, back.pending.index], [step.round, step.index]);
  const tie = back.bracket.rounds[step.round][step.index];
  assert.equal(tie.winner, null, 'el cruce sigue sin resultado');
  assert.deepEqual(T.nextStep(back), step, 'se vuelve a jugar el mismo cruce, contra el mismo rival');
  // Registrar dos veces el mismo cruce es imposible.
  T.applyUserResult(back, R, { ...step, userWon: true, kicks: { user: ['goal', 'goal', 'goal'], rival: ['saved', 'saved', 'saved'] }, score: { user: 3, rival: 0 } });
  assert.equal(back.pending, null);
  assert.throws(() => T.applyUserResult(back, R, { ...step, userWon: false, kicks: { user: [], rival: [] }, score: { user: 0, rival: 0 } }), /ya tiene resultado/);
  // Los demás cruces de esa ronda quedaron simulados en el mismo paso.
  assert.ok(back.bracket.rounds[step.round].every(t => t.winner));
});

/* ── Integración con la interfaz (estática) ───────────────────────────────── */

test('interfaz: sin botones «Próximamente», pantalla de torneo y continuar habilitado', () => {
  const html = fs.readFileSync(path.join(ROOT, 'games/shootout-cup/index.html'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'js', 'shootout-cup', 'app.js'), 'utf8');
  assert.ok(!/Próximamente/.test(app), 'nada se muestra como «Próximamente»');
  assert.ok(!/se habilitan en la próxima etapa/.test(app));
  for (const id of ['sc-cup', 'sc-cup-next', 'sc-cup-view', 'sc-cup-modal', 'tf-final-cup', 'tf-pause-note']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(app, /cup: '#torneo'/);
});
