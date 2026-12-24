/**
 * Shootout Cup · ampliación a 20 competiciones + Finalissima: reglas de cada formato nuevo.
 * (Las pruebas comunes a todas —participantes, ganar, perder, simulación masiva, guardado—
 * están en shootout-cup-competiciones.test.mjs y recorren las 20.)
 *
 * node --test Herramientas/Pruebas/shootout-cup-ampliacion.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const mod = (rel) => import(pathToFileURL(path.join(ROOT, 'js', 'shootout-cup', rel)).href);
const { buildRoster } = await mod('data/roster.js');
const comps = await mod('modes/competitions.js');
const F = await mod('modes/formats.js');
const draw = await mod('modes/draw.js');
const T = await mod('modes/tournament.js');
const save = await mod('modes/save.js');
const { createShootout } = await mod('core/shootout.js');

const R = buildRoster(JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'penales', 'equipos.json'), 'utf8')));
const rating = (id) => comps.teamRating(R, R.team(id));
const elig = (id) => comps.eligibleTeams(R, id);
const strongest = (id) => [...elig(id)].sort((a, b) => rating(b.id) - rating(a.id));
const memStorage = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const country = (id) => R.team(id).country;

function newState(id, userTeamId, seed) {
  const state = { ...F.buildCompetition(R, id, { userTeamId, seed }), level: 'normal', status: 'playing', champion: null, pending: null, lastRound: null, seenIntro: true };
  T.updateStatus(state);
  return state;
}
function playOut(state, win) {
  for (let guard = 0; guard < 40; guard += 1) {
    const step = T.nextStep(state);
    if (step.type === 'done') return;
    if (step.type !== 'play') { T.simulateNextRound(state, R); continue; }
    const so = createShootout({ first: 'home' });
    while (!so.finished) { const side = so.nextSide(); so.record(side, (side === 'home') === win ? 'goal' : 'saved'); }
    T.beginUserTie(state, step);
    T.applyUserResult(state, R, { ...step, userWon: so.winner === 'home', kicks: { user: so.kicks.home, rival: so.kicks.away }, score: { user: so.score().home, rival: so.score().away } });
  }
}
const V5 = R.teams.length > 350; // la versión pública sale con los datos de la V4: menos clubes y ligas
const groupOf = (state, id) => state.pre.groups.findIndex(g => g.table.some(r => r.id === id));

test('selector: 20 competiciones en Selecciones (4), Copas internacionales (7) y Copas nacionales (9)', () => {
  const by = (cat) => comps.PLAYABLE.filter(c => c.category === cat).map(c => c.id);
  assert.deepEqual(by('national'), ['mundial', 'copa-america', 'euro', 'nations-league']);
  assert.deepEqual(by('international'), ['champions', 'europa', 'conference', 'libertadores', 'sudamericana', 'mundial-clubes', 'leagues-cup']);
  assert.deepEqual(by('domestic'), ['copa-argentina', 'copa-brasil', 'copa-chile', 'fa-cup', 'copa-del-rey', 'coppa-italia', 'coupe-de-france', 'dfb-pokal', 'kings-cup']);
  assert.ok(comps.competitionById('finalissima').hidden, 'la Finalissima no está en el selector');
  for (const c of comps.playableWith(R)) {
    const fp = F.formatPreview(R, c.id);
    assert.ok(fp && fp.stages.length >= 3 && fp.participants >= 14, c.id);
    assert.ok(comps.competitionAvailability(R, c).ok, `${c.id}: equipos suficientes`);
  }
});

test('copas nacionales: todos los clubes del país (cualquier liga y división), dinámico', () => {
  const expected = { 'copa-chile': ['CHI', 17], 'fa-cup': ['ENG', 44], 'copa-del-rey': ['ESP', 42], 'coppa-italia': ['ITA', 37], 'coupe-de-france': ['FRA', 27], 'dfb-pokal': ['GER', 18] };
  for (const [id, [c, n]] of Object.entries(expected)) {
    const all = R.teams.filter(t => !t.national && t.country === c);
    assert.equal(elig(id).length, all.length, `${id}: todos los clubes de ${c}`);
    if (V5) assert.equal(all.length, n, `${id}: ${n} en la base actual`);
    if (V5) assert.ok(all.some(t => t.div === 2) === ['CHI', 'ENG', 'ESP', 'ITA', 'FRA'].includes(c), `${id}: ascenso incluido si existe`);
  }
  // Dinámico: un club nuevo de la segunda inglesa entra solo a la FA Cup.
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'penales', 'equipos.json'), 'utf8'));
  const clone = structuredClone(data.teams.find(t => t.country === 'ENG' && t.div === 2));
  data.teams.push({ ...clone, id: 'test-eng-2', name: 'CLUB DE PRUEBA' });
  const R2 = buildRoster(data);
  assert.ok(comps.eligibleTeams(R2, 'fa-cup').some(t => t.id === 'test-eng-2'));
  assert.ok(!comps.eligibleTeams(R2, 'champions').some(t => t.id === 'test-eng-2'), 'el ascenso no juega copas europeas');
});

test('copas nacionales: cada una con su sorteo (cabezas de serie, cuadro fijo, abierto)', () => {
  const firstRoundTopClash = (id) => {
    let clashes = 0;
    const top = strongest(id).slice(0, 2).map(t => t.id);
    for (let s = 1; s <= 120; s += 1) {
      const st = F.buildCompetition(R, id, { userTeamId: top[0], seed: s * 7919 });
      const r = st.bracket.rounds;
      for (const round of [r[0], r[1]]) for (const t of round) if (!t.bye && top.includes(t.a) && top.includes(t.b)) clashes += 1;
    }
    return clashes;
  };
  assert.equal(firstRoundTopClash('copa-del-rey'), 0, 'Copa del Rey: los dos favoritos nunca se cruzan en las dos primeras rondas');
  assert.ok(firstRoundTopClash('fa-cup') > 0, 'FA Cup: sorteo abierto, los grandes pueden cruzarse temprano');
  assert.ok(firstRoundTopClash('coupe-de-france') > 0, 'Coupe de France: sorteo abierto');
  // Coppa Italia: cuadro fijo por ranking → pases directos a los mejores; mismo ranking, mismo cuadro.
  const it = F.buildCompetition(R, 'coppa-italia', { userTeamId: strongest('coppa-italia')[5].id, seed: 5 });
  const byes = it.bracket.rounds[0].filter(t => t.bye).map(t => t.a);
  assert.equal(byes.length, 64 - strongest('coppa-italia').length > 32 ? 32 - strongest('coppa-italia').length : 64 - strongest('coppa-italia').length);
  const ranking = strongest('coppa-italia').map(t => t.id);
  assert.ok(ranking.slice(0, Math.min(16, Math.floor(byes.length * 0.7))).every(id => byes.includes(id)), 'pase directo: los mejores del ranking');
  assert.equal(it.pre.draw, 'fixed');
  // Copa del Rey: con 42 clubes, la ronda inicial es de los de menor categoría y los de primera entran después.
  const cdr = F.buildCompetition(R, 'copa-del-rey', { userTeamId: strongest('copa-del-rey')[0].id, seed: 9 });
  const second = cdr.bracket.rounds[0].filter(t => !t.bye && (R.team(t.a).div === 2 || R.team(t.b).div === 2));
  assert.ok(second.length >= 2);
  const directos = cdr.bracket.rounds[0].filter(t => t.bye).map(t => R.team(t.a).div);
  if (V5) assert.ok(directos.filter(d => d === 1).length >= 18, 'los de primera pasan directo');
});

test('Copa Chile: grupos ida y vuelta con todos los clubes chilenos y eliminación directa', () => {
  const user = strongest('copa-chile')[8].id;
  const st = newState('copa-chile', user, 31);
  assert.equal(st.participants.length, 17);
  assert.equal(st.pre.groups.length, 4);
  assert.deepEqual(st.pre.groups.map(g => g.table.length).sort(), [4, 4, 4, 5]);
  for (const g of st.pre.groups) for (const r of g.table) assert.equal(r.pj, 2 * (g.table.length - 1), 'ida y vuelta');
  assert.deepEqual(st.stages, ['Cuartos de final', 'Semifinal', 'Final']);
  const first = st.bracket.rounds[0];
  for (const t of first) assert.notEqual(groupOf(st, t.a), groupOf(st, t.b), 'cuartos entre grupos distintos');
});

test('Copa América: 10 de CONMEBOL + invitados reales, como mucho 2 invitados por grupo, cuartos 1A-2B…', () => {
  for (const s of [1, 2, 3, 4, 5]) {
    const user = s % 2 ? strongest('copa-america')[0].id : elig('copa-america').find(t => t.conf === 'AFC').id;
    const st = F.buildCompetition(R, 'copa-america', { userTeamId: user, seed: s });
    const conf = (id) => R.team(id).conf;
    assert.equal(st.participants.filter(p => conf(p.id) === 'CONMEBOL').length, 10);
    assert.equal(st.participants.filter(p => conf(p.id) === 'CONCACAF').length, 3, 'los 3 de CONCACAF que tiene la base');
    assert.equal(st.participants.length, 16);
    for (const g of st.pre.groups) assert.ok(g.table.filter(r => conf(r.id) !== 'CONMEBOL').length <= 2, 'máx. 2 invitados por grupo');
    const [qf1] = st.bracket.rounds[0];
    assert.equal(qf1.a, st.pre.groups[0].table[0].id); assert.equal(qf1.b, st.pre.groups[1].table[1].id);
    assert.deepEqual(st.stages, ['Cuartos de final', 'Semifinal', 'Final']);
  }
});

test('Eurocopa: 16 de la UEFA (formato 1996-2012), la que queda afuera nunca es la del usuario', () => {
  const uefa = elig('euro');
  assert.equal(uefa.length, 17);
  const out = new Map();
  for (let s = 1; s <= 60; s += 1) {
    const user = uefa[s % uefa.length].id;
    const st = F.buildCompetition(R, 'euro', { userTeamId: user, seed: s * 13 });
    assert.equal(st.participants.length, 16);
    const missing = uefa.find(t => !st.participants.some(p => p.id === t.id));
    assert.notEqual(missing.id, user);
    out.set(missing.id, (out.get(missing.id) || 0) + 1);
    // Cuartos de la Euro 2012: 1A-2B, 1C-2D, 1B-2A, 1D-2C (semis QF1-QF3 / QF2-QF4).
    const g = st.pre.groups;
    assert.deepEqual(st.bracket.rounds[0].map(t => [t.a, t.b]), [[g[0].table[0].id, g[1].table[1].id], [g[2].table[0].id, g[3].table[1].id], [g[1].table[0].id, g[0].table[1].id], [g[3].table[0].id, g[2].table[1].id]]);
  }
  const avgOut = [...out].reduce((s, [id, n]) => s + rating(id) * n, 0) / 60;
  const avgAll = uefa.reduce((s, t) => s + rating(t.id), 0) / uefa.length;
  assert.ok(avgOut < avgAll, 'las más débiles tienen más riesgo de quedar afuera');
});

test('Nations League (Liga A): 16 mejores de la UEFA, grupos ida y vuelta, cuartos 1.º vs 2.º de otro grupo', () => {
  for (const s of [1, 2, 3]) {
    const weakest = strongest('nations-league').at(-1).id;
    const st = F.buildCompetition(R, 'nations-league', { userTeamId: weakest, seed: s });
    assert.equal(st.participants.length, 16);
    assert.ok(st.participants.some(p => p.id === weakest), 'el usuario de la Liga B juega «ascendido»');
    for (const g of st.pre.groups) for (const r of g.table) assert.equal(r.pj, 6, 'ida y vuelta');
    const winners = st.pre.groups.map(g => g.table[0].id);
    for (const t of st.bracket.rounds[0]) {
      assert.ok(winners.includes(t.a) && !winners.includes(t.b));
      assert.notEqual(groupOf(st, t.a), groupOf(st, t.b));
    }
  }
});

test('Mundial de Clubes: 32 clubes, reparto por confederación con la base real y grupos sin compatriotas', () => {
  for (const s of [1, 2, 3, 4]) {
    const user = s === 4 ? elig('mundial-clubes').find(t => t.country === 'KSA').id : strongest('mundial-clubes')[s * 10].id;
    const st = F.buildCompetition(R, 'mundial-clubes', { userTeamId: user, seed: s });
    const conf = (id) => comps.clubConf(country(id));
    const count = (c) => st.participants.filter(p => conf(p.id) === c).length;
    assert.equal(st.participants.length, 32);
    assert.deepEqual([count('UEFA'), count('CONMEBOL'), count('CONCACAF'), count('AFC')], [16, 9, 5, 2]);
    const per = {};
    for (const p of st.participants) per[country(p.id)] = (per[country(p.id)] || 0) + 1;
    for (const [c, n] of Object.entries(per)) assert.ok(n <= (['MEX', 'USA'].includes(c) ? 3 : 2), `${c}: ${n}`);
    for (const g of st.pre.groups) {
      const cs = g.table.map(r => country(r.id));
      assert.equal(new Set(cs).size, cs.length, 'sin compatriotas en un grupo');
      assert.ok(g.table.filter(r => conf(r.id) === 'UEFA').length <= 2);
    }
    assert.deepEqual(st.stages, ['Octavos de final', 'Cuartos de final', 'Semifinal', 'Final']);
  }
});

test('Sudamericana: 32 sin clubes de la Libertadores de esa temporada; 2.º vs 3.º de Libertadores en play-offs', () => {
  for (const s of [1, 2, 3, 4, 5, 6]) {
    const user = strongest('sudamericana')[s].id;   // incluso un grande: juega la Sudamericana
    const st = F.buildCompetition(R, 'sudamericana', { userTeamId: user, seed: s * 101 });
    const thirds = st.participants.filter(p => p.via === 'libertadores-3').map(p => p.id);
    const own = st.participants.filter(p => p.via !== 'libertadores-3').map(p => p.id);
    assert.equal(own.length, 32); assert.equal(thirds.length, 8);
    assert.ok(own.includes(user) && !thirds.includes(user));
    assert.equal(new Set([...own, ...thirds]).size, 40, 'sin repetidos en la edición');
    const winners = st.pre.groups.map(g => g.table[0].id), runners = st.pre.groups.map(g => g.table[1].id);
    const r0 = st.bracket.rounds[0];
    assert.equal(r0.filter(t => t.bye).length, 8);
    assert.ok(r0.filter(t => t.bye).every(t => winners.includes(t.a)), 'los primeros van directo a octavos');
    for (const t of r0.filter(t => !t.bye)) assert.ok(runners.includes(t.a) && thirds.includes(t.b), 'play-off: 2.º vs 3.º de Libertadores');
    const per = {};
    for (const id of own) per[country(id)] = (per[country(id)] || 0) + 1;
    for (const g of st.pre.groups) {
      const cs = g.table.map(r => country(r.id));
      for (const c of new Set(cs)) assert.ok(cs.filter(x => x === c).length <= (per[c] > 8 ? 2 : 1), `${c} en un grupo`);
    }
    assert.ok([1, 2].includes(st.pre.user.position));
  }
});

test('Conference League: 36 clubes, 6 partidos (uno por bombo), sin clubes de Champions ni Europa de la temporada', () => {
  for (const s of [1, 2, 3]) {
    const user = strongest('conference')[60].id;
    const st = F.buildCompetition(R, 'conference', { userTeamId: user, seed: s });
    assert.equal(st.participants.length, 36);
    assert.equal(st.pre.matchesPerTeam, 6);
    for (const r of st.pre.table) assert.equal(r.pj, 6);
    assert.equal(new Set(st.participants.map(p => p.pot)).size, 6);
    // Los clubes más fuertes de la base no juegan la Conference (están en Champions/Europa).
    const top10 = strongest('conference').slice(0, 10).map(t => t.id);
    assert.ok(st.participants.filter(p => top10.includes(p.id)).length <= 1);
    assert.equal(st.bracket.rounds[0].filter(t => t.bye).length, 8, '1-8 directo a octavos');
  }
});

test('Leagues Cup: tablas separadas, 3 partidos MLS vs Liga MX y cuartos 4 contra 4', () => {
  for (const s of [1, 2, 3]) {
    const st = newState('leagues-cup', elig('leagues-cup')[s].id, s);
    const [mls, mx] = st.pre.groups;
    assert.ok(mls.table.every(r => country(r.id) === 'USA') && mx.table.every(r => country(r.id) === 'MEX'));
    for (const r of [...mls.table, ...mx.table]) assert.equal(r.pj, 3);
    for (const t of st.bracket.rounds[0]) assert.notEqual(country(t.a), country(t.b), 'cuartos: MLS vs Liga MX');
    const qualified = draw.bracketTeams(st.bracket);
    assert.deepEqual(qualified.filter(id => country(id) === 'USA').sort(), mls.table.slice(0, 4).map(r => r.id).sort());
    playOut(st, true);
    assert.equal(st.status, 'champion');
  }
});

test('Finalissima: rival = campeón simulado del otro torneo; opcional, se guarda y se juega una tanda', () => {
  for (const [from, conf] of [['euro', 'CONMEBOL'], ['copa-america', 'UEFA']]) {
    const user = strongest(from)[0].id;
    const st = newState(from, user, 77);
    playOut(st, true);
    assert.equal(st.status, 'champion');
    const offer = F.finalissimaRival(R, from, st.seed, user);
    assert.ok(offer && R.team(offer.rivalId).national && offer.rivalId !== user);
    assert.ok(conf === 'CONMEBOL' ? comps.eligibleTeams(R, 'copa-america').some(t => t.id === offer.rivalId) : R.team(offer.rivalId).conf === 'UEFA');
    assert.deepEqual(F.finalissimaRival(R, from, st.seed, user), offer, 'determinístico: misma temporada, mismo rival');
    // La oferta se guarda en la competición terminada (opcional: puede rechazarse).
    st.finalissima = { ...offer, status: 'declined' };
    const storage = memStorage();
    assert.ok(save.saveCompetition(st, storage));
    assert.equal(save.loadCompetition(storage).finalissima.rivalId, offer.rivalId);
    // Aceptarla: competición de una sola tanda, guardable y con ganador.
    for (const win of [true, false]) {
      const fin = { ...F.buildFinalissima(R, { userTeamId: user, rivalId: offer.rivalId, fromId: from, seed: st.seed }), level: 'normal', status: 'playing', champion: null, pending: null, lastRound: null };
      T.updateStatus(fin);
      assert.deepEqual(fin.stages, ['Finalissima']);
      assert.ok(save.saveCompetition(fin, storage));
      const step = T.nextStep(fin);
      assert.equal(step.type, 'play'); assert.equal(step.rivalId, offer.rivalId);
      playOut(fin, win);
      assert.equal(fin.status, win ? 'champion' : 'eliminated');
      assert.equal(fin.champion, win ? user : offer.rivalId);
      assert.ok(save.saveCompetition(fin, storage));
    }
  }
  assert.equal(F.finalissimaRival(R, 'champions', 1, '108'), null, 'sólo desde la Eurocopa o la Copa América');
});

test('interfaz: selector por ligas y Finalissima conectados', () => {
  const app = fs.readFileSync(path.join(ROOT, 'js', 'shootout-cup', 'app.js'), 'utf8');
  assert.ok(app.includes('createTeamPicker(') && app.includes('createLineupEditor('));
  assert.ok(app.includes('data-fin-play') && app.includes('data-fin-no') && app.includes('finalissimaRival('));
  assert.ok(!/Próximamente/.test(app));
});
