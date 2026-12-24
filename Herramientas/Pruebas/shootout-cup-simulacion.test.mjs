/**
 * Shootout Cup: realismo y coherencia a gran escala (sin navegador). Simulaciones masivas con los equipos reales,
 * equilibrio entre potencias y entre los dos modos de un dispositivo, vuelo de la pelota, tandas y animaciones.
 *   node --test Herramientas/Pruebas/shootout-cup-simulacion.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const mod = (p) => import(pathToFileURL(path.join(ROOT, 'js', 'shootout-cup', p)).href);
const { buildRoster } = await mod('data/roster.js');
const { GOAL, POWER_LEVELS } = await mod('core/config.js');
const { createRng } = await mod('core/rng.js');
const shotMod = await mod('core/shot.js');
const { createGloves, keeperSkill } = await mod('core/keeper.js');
const { simulateKeeper } = await mod('core/resolve.js');
const { createFlight, netBackZ } = await mod('core/flight.js');
const { createShootout } = await mod('core/shootout.js');
const ai = await mod('core/ai.js');
const { difficultyParams } = await mod('core/difficulty.js');
const L = await mod('core/lineup.js');
const sim = await mod('modes/match-sim.js');
const comps = await mod('modes/competitions.js');
const formats = await mod('modes/formats.js');
const T = await mod('modes/tournament.js');
const { champion } = await mod('modes/draw.js');
const { createCamera } = await mod('render/camera.js');
const { guessTarget, aimToInput } = await mod('game.js');
const anim = await mod('render/animations.js');
const scenes = await mod('render/cinematics.js');

const R = buildRoster(JSON.parse(fs.readFileSync(path.join(ROOT, 'database/penales/equipos.json'), 'utf8')));
const byName = (n) => R.teams.find(t => t.name === n);
const pct = (n, total) => n / total * 100;

/** Juega `n` torneos completos sin usuario: porcentaje de títulos y finales por equipo. */
function many(id, n) {
  const won = {}, finals = {};
  for (let i = 0; i < n; i += 1) {
    const s = { ...formats.buildCompetition(R, id, { userTeamId: null, seed: i * 7919 + 13 }), level: 'normal', status: 'playing' };
    T.simulateToEnd(s, R);
    const c = champion(s.bracket), f = s.bracket.rounds.at(-1)[0];
    won[c] = (won[c] || 0) + 1;
    for (const t of [f.a, f.b]) finals[t] = (finals[t] || 0) + 1;
  }
  return { won: (t) => pct(won[t.id] || 0, n), final: (t) => pct(finals[t.id] || 0, n) };
}

test('Copa América ×1200: ganan los fuertes, hay sorpresas y Bolivia no es una finalista habitual', () => {
  const c = many('copa-america', 1200), bol = byName('BOLIVIA'), arg = byName('ARGENTINA'), bra = byName('BRASIL');
  assert.ok(c.final(bol) < 2, `Bolivia finalista ${c.final(bol)} %`);
  assert.ok(c.won(arg) + c.won(bra) > 45 && c.won(arg) + c.won(bra) < 80, `Argentina + Brasil ${c.won(arg) + c.won(bra)} %`);
  assert.ok(c.won(byName('URUGUAY')) + c.won(byName('COLOMBIA')) > 8, 'los de atrás también ganan');
});

test('Mundial ×250: ninguna potencia arrasa y los favoritos se reparten los títulos', () => {
  const c = many('mundial', 250), top = [...R.teams].filter(t => t.national).sort((a, b) => comps.teamRating(R, b) - comps.teamRating(R, a));
  const share = top.map(t => c.won(t));
  assert.ok(Math.max(...share) < 30, `el más ganador ${Math.max(...share)} %`);
  assert.ok(share.slice(0, 12).reduce((a, b) => a + b, 0) > 65, 'los 12 mejores concentran los títulos');
});

test('tanda simulada: la diferencia de nivel pesa, sin que nadie quede sin chances', () => {
  const rng = createRng(5), strong = byName('REAL MADRID'), rating = (t) => comps.teamRating(R, t);
  const at = (gap) => [...R.teams].filter(t => t !== strong).sort((a, b) => Math.abs(rating(strong) - gap - rating(a)) - Math.abs(rating(strong) - gap - rating(b)))[0];
  const wins = [0, 5, 10, 25].map(g => { let w = 0; const rival = at(g); for (let i = 0; i < 2500; i += 1) if (sim.simulateShootout(R, strong, rival, rng).winner === strong.id) w += 1; return pct(w, 2500); });
  assert.ok(Math.abs(wins[0] - 50) < 9, `parejos ${wins[0]} %`);
  assert.ok(wins[1] > 55 && wins[2] > wins[1] + 5 && wins[3] > wins[2], `crece con la diferencia: ${wins}`);
  assert.ok(wins[3] < 96, `el más chico también puede: ${wins[3]} %`);
});

test('la tanda simulada se parece a la jugada: CPU contra CPU en Normal, con los mismos pateadores', () => {
  const diff = difficultyParams(2), rng = createRng(21), keepers = R.teams.map(t => R.player(t.keepers[0])).filter(k => k.st.gk > 78);
  for (const pk of [55, 72, 88]) {
    const st = { pk, fin: pk, kp: pk };
    let engine = 0, model = 0;
    const N = 2500;
    for (let i = 0; i < N; i += 1) {
      const keeper = keepers[i % keepers.length], kicker = { st };
      const shot = shotMod.computeShot(ai.cpuExecute(ai.cpuKickerIntent(kicker, diff, rng), kicker, diff, rng), kicker, rng);
      const plan = ai.cpuKeeperPlan(keeper, diff, null, rng), per = ai.cpuPerception(keeper, rng), reaction = diff.cpuReaction * (1.12 - 0.24 * keeperSkill(keeper));
      const r = simulateKeeper(shot, createGloves(keeper, { speedMul: diff.cpuKeeperSpeed }), t => ai.cpuKeeperTarget(plan, t, shot.target, reaction, per), keeper);
      if (r.result.result === 'goal') engine += 1;
      model += sim.goalProbability(kicker, keeper);
    }
    assert.ok(Math.abs(pct(engine, N) - pct(model, N)) < 9, `pateador ${pk}: jugada ${pct(engine, N).toFixed(1)} % · simulada ${pct(model, N).toFixed(1)} %`);
  }
});

test('Finalissima ×500 por lado: siempre el campeón de Europa contra el de América', () => {
  for (const [from, other, champ] of [['euro', 'copa-america', 'BRASIL'], ['copa-america', 'euro', 'FRANCIA']]) {
    const user = byName(from === 'euro' ? 'ESPAÑA' : 'ARGENTINA'), allowed = new Set(comps.eligibleTeams(R, comps.competitionById(other)).map(t => t.id)), seen = new Set();
    for (let i = 0; i < 500; i += 1) {
      const r = formats.finalissimaRival(R, from, i * 977, user.id);
      assert.equal(r.otherId, other);
      assert.ok(allowed.has(r.rivalId) && r.rivalId !== user.id, `${from}: rival ${R.team(r.rivalId)?.name}`);
      seen.add(r.rivalId);
    }
    assert.ok(seen.size > 3, 'el campeón del otro torneo varía');
    // Si ese torneo ya se jugó, el rival es su campeón de verdad.
    const known = byName(champ).id;
    assert.equal(formats.finalissimaRival(R, from, 5, user.id, { teamId: known }).rivalId, known);
  }
});

test('vuelo ×8000: la pelota termina siempre donde dice el resultado', () => {
  const rng = createRng(5), kicker = { st: { pk: 75, fin: 75, kp: 80 } }, keeper = { st: { ref: 85, cov: 85, gk: 85, cat: 85, jmp: 80 } }, bad = {};
  for (let i = 0; i < 8000; i += 1) {
    const shot = shotMod.computeShot({ u: rng.range(-1, 1), v: rng.range(0, 1), p: rng.range(0.1, 1) }, kicker, rng);
    const aim = { x: shot.target.x + rng.gauss() * 0.8, y: shot.target.y + rng.gauss() * 0.4 };
    const { contact, result } = simulateKeeper(shot, createGloves(keeper), () => aim, keeper), f = createFlight(shot, contact, result, rng);
    let inside = false;
    for (let t = 0; t < 4; t += 1 / 60) {
      f.step(1 / 60);
      if (!f.caught && f.pos.z < -0.05 && Math.abs(f.pos.x) < GOAL.halfWidth - 0.05 && f.pos.y < GOAL.height - 0.05 && f.pos.z > netBackZ(f.pos.y) + 0.05) inside = true;
    }
    if ((result.result === 'goal') !== inside) bad[`${result.result}:${result.detail}`] = (bad[`${result.result}:${result.detail}`] || 0) + 1;
    assert.ok(f.resolved, 'el resultado se llega a anunciar');
  }
  assert.deepEqual(bad, {});
});

test('Intuición: ninguna potencia conviene siempre y adivinar el lugar da una atajada probable', () => {
  const kicker = { st: { pk: 80, fin: 80, kp: 80 } }, keeper = { st: { gk: 80, ref: 82, cat: 78, cov: 80, jmp: 75 } }, zones = [[-2.9, 0.5], [-2.7, 1.8], [0, 0.5], [0, 1.8], [2.7, 1.8], [2.9, 0.5]], rng = createRng(5), goals = [];
  let hit = 0, saved = 0;
  for (const level of POWER_LEVELS) {
    let g = 0;
    for (let i = 0; i < 2500; i += 1) {
      const a = rng.pick(zones), b = rng.pick(zones), aim = { x: a[0] + rng.gauss() * 0.15, y: a[1] + rng.gauss() * 0.1 }, guess = { x: b[0] * 0.95 + rng.gauss() * 0.15, y: b[1] + rng.gauss() * 0.1 };
      const shot = shotMod.computeShot(aimToInput(aim, level.pick, kicker), kicker, rng), r = simulateKeeper(shot, createGloves(keeper), guessTarget(guess, shot, keeper), keeper).result.result;
      if (r === 'goal') g += 1;
      if (a === b && level.id !== 'excess') { hit += 1; if (r === 'saved') saved += 1; }
    }
    goals.push(pct(g, 2500));
  }
  assert.ok(Math.max(...goals) - Math.min(...goals) < 25 && Math.min(...goals) > 45, `goles por potencia: ${goals.map(x => x.toFixed(0))}`);
  assert.ok(saved / hit > 0.6, `adivinó el lugar: ataja ${pct(saved, hit).toFixed(0)} %`);
});

test('penal decisivo: se anuncia sólo cuando ese remate puede terminar la tanda', () => {
  const rng = createRng(8);
  let seen = 0;
  for (let i = 0; i < 1500; i += 1) {
    const so = createShootout({ first: 'home' });
    while (!so.finished) {
      const side = so.nextSide(), d = so.decides(), result = rng.chance(0.72) ? 'goal' : 'saved';
      so.record(side, result);
      const announced = result === 'goal' ? d.goal : d.miss;
      assert.equal(so.finished, !!announced);
      if (so.finished) { seen += 1; assert.equal(so.winner === side, result === 'goal'); }
    }
  }
  assert.equal(seen, 1500);
});

test('selección automática: 388 equipos con once válido, un arquero y nadie fuera de su puesto', () => {
  for (const t of R.teams) {
    const { xi, order } = L.autoLineup(t, R), used = xi.filter(Boolean), size = L.usualLineup(t, R).order.length;
    assert.equal(new Set(used).size, used.length, t.name);
    assert.equal(used.length, size, `${t.name}: ${used.length} de ${size}`);
    assert.equal(used.filter(id => R.player(id).pos === 0).length, 1, `${t.name}: un arquero`);
    assert.deepEqual([...order].sort(), [...used].sort());
    assert.deepEqual(L.normalizeLineup(t, R, { xi, order }), { xi, order }, `${t.name}: se guarda y vuelve igual`);
    const score = (ids) => ids.map(id => R.player(id)).filter(p => p.pos !== 0).map(L.kickScore).reduce((a, b) => a + b, 0);
    assert.ok(score(used) >= score(L.usualLineup(t, R).xi.filter(Boolean)) - 5, `${t.name}: patean mejor que los habituales (o igual, con cada uno en su puesto)`);
  }
});

const jump = (a, b) => Math.max(...Object.keys(a).map(k => Math.hypot(a[k][0] - b[k][0], a[k][1] - b[k][1])));
test('animaciones: el remate es continuo, con los pies en el piso y sin piernas estiradas', () => {
  for (const left of [false, true]) for (const mood of [null, 'celebrate', 'lament']) for (let variant = 0; variant < 4; variant += 1) {
    let prev = null;
    for (let t = -1.2; t < 3; t += 1 / 60) {
      const f = anim.kickerFrame(t, { runup: 1.2, left, mood: mood && t > 0.7 ? mood : null, moodT: Math.max(0, t - 0.7), clock: t, variant });
      const low = Math.min(f.pose.ftL[1], f.pose.ftR[1]) + f.lift;
      assert.ok(low > -0.12, `pie bajo el piso ${low.toFixed(2)} en t=${t.toFixed(2)} ${mood} ${variant}`);
      if (prev) assert.ok(jump(prev.pose, f.pose) < 0.5, `salto de ${jump(prev.pose, f.pose).toFixed(2)} m en t=${t.toFixed(2)} ${mood} ${variant}`);
      prev = f;
    }
  }
});

test('escenas finales: todos los jugadores en cancha, sin saltos entre cuadros', () => {
  const team = R.team('50').xi.map((id, i) => ({ player: R.player(id), number: i + 1, gk: R.player(id).pos === 0, kit: {} })), cam = createCamera(1280, 720);
  for (const [name, s] of Object.entries({ abrazo: scenes.hugScene({ mates: team.slice(1), hero: { ...team[0], pose: anim.kickerFrame(1, { runup: 1.2, clock: 1 }).pose, view: 'back' }, center: { x: 0, z: 11 } }), derrota: scenes.sadScene({ team, all: true }), copa: scenes.cupScene({ team }) })) {
    let prev = null, most = 0;
    for (let t = 0; t < 8; t += 1 / 60) {
      const actors = s.frame(t, cam).actors;
      most = Math.max(most, actors.length);
      for (const [i, a] of actors.entries()) for (const k of ['x', 'z']) {
        assert.ok(Number.isFinite(a[k]), `${name}: ${k} sin valor`);
        const before = prev?.find(p => p.player === a.player);
        if (before) assert.ok(Math.abs(before[k] - a[k]) < 0.25, `${name}: jugador ${i} salta ${Math.abs(before[k] - a[k]).toFixed(2)} m en t=${t.toFixed(2)}`);
      }
      prev = actors.map(a => ({ ...a }));
    }
    assert.ok(most >= 10, `${name}: ${most} jugadores`);
  }
});

test('datos: el archivo del juego está al día con la base del sitio', () => {
  const env = { ...process.env, PYTHONUTF8: '1' };
  for (const python of ['python', 'python3', 'py']) {
    try { execFileSync(python, [path.join(ROOT, 'Herramientas/Generadores/generar_penales_datos.py'), '--check'], { env, stdio: 'pipe' }); return; }
    catch (e) { if (e.code !== 'ENOENT') assert.fail(`Regenerá con generar_penales_datos.py: ${e.stdout || ''}${e.stderr || ''}`); }
  }
});
