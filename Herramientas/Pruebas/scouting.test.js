'use strict';
// Motor, datos y lector de partidas de Scouting Master League: node --test Herramientas/Pruebas/scouting.test.js
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { D, M, P, T, ROOT, base, leagues, extra, csv, fakeSave } = require('./fixtures/scouting.cjs'), at = file => path.join(ROOT, file), ctx = M.createContext(base, extra);
const clubs = [...base.clubs.values()], played = clubs.filter(club => club.tactic && club.lineup);
const planOf = (club, tactic = club.tactic) => M.plan(M.analyze(club, tactic, ctx.norms), ctx);
const all = plan => [...plan.needs.flatMap(need => need.options), ...plan.ideas];
const fill = row => row.text.replace(/\{(\w+)\}/g, (_, key) => row.values[key]);
// Ríver, Boca, Athletic, Guadalajara y una muestra repartida por todas las ligas.
const sample = ['138', '109', '258', '4001', ...leagues.flatMap(league => league.clubs.slice(1, 3).map(club => club.id))].map(id => base.clubs.get(id)).filter(club => played.includes(club));
const plans = new Map(sample.map(club => [club, planOf(club)]));

test('todas las ligas y clubes de la base, en su orden', () => {
  const order = csv('leagues').map(row => row.league_id), ids = leagues.map(league => league.id);
  assert.deepEqual(ids, order.filter(id => ids.includes(id)));
  assert.ok(clubs.length > 200 && played.length === clubs.length);
  assert.ok(clubs.every(club => club.squad.length >= 11 && club.level > 40));
});

test('cada pedido trae opciones válidas y explicadas', () => {
  for (const [club, plan] of plans) {
    assert.ok(plan.needs.length >= 1 && plan.needs.length <= 4, club.name);
    assert.ok(plan.ideas.length > 0, club.name);
    const banned = new Set([club.id, ...club.rivals]), options = all(plan);
    assert.equal(new Set(options.map(item => item.player.id)).size, options.length, `${club.name}: jugador repetido`);
    for (const need of plan.needs) assert.ok(need.reasons.length, `${club.name}: pedido sin motivo`);
    for (const item of options) {
      assert.ok(!banned.has(item.player.club.id), `${club.name}: ${item.player.name} es propio o de un rival`);
      assert.ok(M.canPlay(item.player, item.pos));
      assert.ok(item.real.score > 0 && item.why.sport.length >= 1 && item.why.real);
      for (const text of [...item.why.sport, item.why.real].map(fill)) assert.doesNotMatch(text, /\b(undefined|NaN|null)\b|\{|: *$| (de|en) *$|€|\$|sueldo|precio|potencial/i, `${club.name}: ${text}`);
    }
  }
});

test('hay variedad: clubes distintos reciben nombres distintos', () => {
  const seen = {};
  for (const plan of plans.values()) for (const item of all(plan)) seen[item.player.id] = (seen[item.player.id] || 0) + 1;
  assert.ok(Object.keys(seen).length > plans.size * 7);
  assert.ok(Math.max(...Object.values(seen)) <= plans.size * (clubs.length > 300 ? .2 : .25)); // con los datos de la V4 hay un tercio menos de candidatos
  const names = id => all(plans.get(base.clubs.get(id))).map(item => item.player.id);
  assert.ok(names('138').filter(id => names('109').includes(id)).length <= 3);
});

test('la táctica cambia lo que se busca', () => {
  // Un club que no juega con extremos ni los tiene en el plantel.
  const club = played.find(row => !row.tactic.slots.some(slot => /WF/.test(slot.pos)) && !row.squad.some(player => /WF/.test(player.pos) && player.overall > row.level - 4)), shape = { slots: [['GK', 50, 92], ['LB', 12, 72], ['CB', 37, 78], ['CB', 63, 78], ['RB', 88, 72], ['DMF', 50, 58], ['CMF', 32, 48], ['CMF', 68, 48], ['LWF', 14, 24], ['CF', 50, 14], ['RWF', 86, 24]].map(([pos, x, y]) => ({ pos, x, y })) };
  const wide = { ...club.tactic, slots: shape.slots.map(slot => ({ ...slot, alt: '' })), formation: '4-3-3' };
  const before = planOf(club).needs.map(need => need.pos), after = planOf(club, wide).needs.map(need => need.pos);
  assert.ok(!before.some(pos => /WF/.test(pos)) && after.some(pos => /WF/.test(pos)), `${before} → ${after}`);
  // Mismo puesto, otra idea de juego: cambia el orden de los candidatos.
  const list = estilo => { const tactic = { ...T.neutral(), slots: wide.slots, formation: '4-3-3', original: false, ...estilo }; return M.search(M.analyze(club, tactic, ctx.norms), { pos: 'CF', goal: 'titular' }, ctx).items.slice(0, 15).map(item => item.player.id).join(); };
  assert.notEqual(list({ estilo: 0, creacion: 0, zona: 0 }), list({ estilo: 1, creacion: 1, zona: 1 }));
});

/** Copia de un club con el plantel cambiado, para armar situaciones sin depender de los planteles de hoy. */
function altered(club, change) {
  const squad = club.squad.map(player => ({ ...player, cache: {}, ...change(player) }));
  return { ...club, squad, lineup: club.lineup && club.lineup.map(player => player && squad.find(row => row.id === player.id)), market: undefined };
}

test('un titular veterano sin recambio pide sucesor; con recambio a la altura, no', () => {
  const club = base.clubs.get('138'), analysis = M.analyze(club, club.tactic, ctx.norms), spot = analysis.places.find(row => row.slot.pos === 'CB');
  const at36 = weak => altered(club, player => player.id === spot.starter.id ? { age: 36, overall: 84 } : M.canPlay(player, 'CB') && !analysis.places.some(row => row.starter?.id === player.id) ? { age: 22, overall: weak ? 58 : 82, pos: 'CB' } : {});
  const asks = team => M.plan(M.analyze(team, team.tactic, ctx.norms), ctx).needs.some(need => need.pos === 'CB' && need.reasons.some(row => /tiene \{edad\} años/.test(row.text)));
  assert.equal(asks(at36(true)), true);
  assert.equal(asks(at36(false)), false);
});

test('las políticas de mercado comprobadas son estrictas', () => {
  const chivas = base.clubs.get('4001');
  for (const item of all(plans.get(chivas))) assert.ok(item.player.country === '124' && !extra.identidad.clubes[4001].excluidos.includes(item.player.id), item.player.name);
  const athletic = base.clubs.get('258'), foreign = base.players.find(player => player.country === '146' && player.overall > 80);
  assert.equal(M.realism(foreign, athletic, ctx).blocked, true);
  for (const rule of Object.values(extra.identidad.clubes)) assert.ok(rule.fuentes.length && rule.verificado && base.clubs.has(rule.club));
});

test('un club sin fichajes medidos usa su zona, no un perfil inventado', () => {
  const own = clubs.filter(club => extra.mercado.clubes[club.id]), rest = clubs.filter(club => !extra.mercado.clubes[club.id]);
  assert.ok(own.length > 150 && rest.length > 0);
  assert.ok(own.every(club => M.marketOf(club, extra.mercado, base).scope === 'club'));
  assert.ok(rest.every(club => ['pais', 'region', 'ninguno'].includes(M.marketOf(club, extra.mercado, base).scope)));
});

test('el realismo respeta niveles: una figura mundial no va a un club chico', () => {
  const star = [...base.players].sort((a, b) => b.overall - a.overall).find(player => player.age < 28), small = [...played].sort((a, b) => a.level - b.level)[0];
  const big = played.find(club => club.level > 85), good = base.players.find(player => player.age === 25 && player.club.country === big.country && player.overall < big.level - 2 && player.overall > big.level - 5 && player.club.level < big.level - 4 && !extra.vinculos[player.id]?.u);
  assert.ok(M.realism(star, small, ctx).score < 30);
  assert.ok(M.realism(good, big, ctx).score > M.realism(good, small, ctx).score + 40);
});

test('promesas: menores de 21 por media, iguales a las escritas en la página', () => {
  const list = M.prospects(base);
  assert.equal(list.length, 12);
  assert.ok(list.every((player, index) => player.age < 21 && (!index || list[index - 1].overall >= player.overall)));
  const block = fs.readFileSync(at('tools/scouting-master-league/index.html'), 'utf8').split('<!-- promesas:inicio')[1].split('promesas:fin')[0];
  let from = 0;
  for (const player of list) { from = block.indexOf(D.rankEscape(player.name), from); assert.ok(from >= 0, `${player.name}: correr scouting_promesas.cjs`); }
});

test('un plan completo se calcula rápido', () => {
  const started = performance.now();
  for (const club of sample.slice(0, 10)) planOf(club);
  assert.ok((performance.now() - started) / 10 < 1500);
});

/* ---------- Partida: archivo sintético con el mismo formato (las partidas reales son privadas y no van al repositorio) ---------- */

test('partida de Spider Patch: vincula por ID y nombre, y usa la edad y el plantel del archivo', async () => {
  const river = base.clubs.get('138'), player = river.squad[0], buffer = fakeSave({ change: row => row.id === player.id ? { ...row, age: row.age + 1 } : row }), copy = Buffer.from(buffer.slice(0));
  const partida = await P.read(buffer);
  assert.ok(copy.equals(Buffer.from(buffer)), 'el archivo no se modifica');
  assert.deepEqual([partida.clubId, partida.date], ['138', { day: 1, month: 2, year: 2027 }]);
  const save = D.buildSave(partida, base), club = save.clubs.get('138');
  assert.equal(save.spider, true);
  assert.equal(club.squad.length, river.squad.length);
  assert.equal(club.squad.find(row => row.id === player.id).age, player.age + 1);
  const context = M.createContext(base, extra, save), plan = M.plan(M.analyze(club, river.tactic, context.norms), context);
  assert.ok(plan.needs.length && all(plan).every(item => save.clubs.has(item.player.club.id)));
});

test('partida de otro parche: los IDs repetidos no se confunden con jugadores de Spider Patch', async () => {
  const save = D.buildSave(await P.read(fakeSave({ change: row => ({ ...row, name: `Otro Apellido${row.id}`, country: '1' }) })), base);
  assert.equal(save.spider, false);
  assert.ok([...save.clubs.values()].every(club => club.squad.every(player => !player.linked)));
});

test('archivos que no son una Liga Master de PES 2018 se rechazan con su motivo', async () => {
  const reject = (buffer, code) => assert.rejects(P.read(buffer), error => error.code === code);
  await reject(new ArrayBuffer(64), 'no-es-partida');
  await reject(new Uint8Array(1 << 21).fill(9).buffer, 'no-es-partida');
  await reject(fakeSave({ kind: 'EDIT' }), 'no-es-ml');
  await reject(fakeSave({ game: 'PES 2019' }), 'otra-version');
  await reject(fakeSave({ change: row => ({ ...row, age: 3 }) }), 'formato');
});
