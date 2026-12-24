/**
 * Shootout Cup · máquina de estados del partido.
 *
 * Modos: 'shootout' (tanda), 'practice-kick' (sólo patear), 'practice-save' (sólo atajar) y 'demo' (vista previa del menú:
 * la CPU patea y ataja, sin sonido, estadísticas ni puntero). El usuario maneja al equipo local ('home').
 * Con `settings.local` juegan dos personas en el mismo dispositivo:
 *   'reflex'     uno prepara el remate a escondidas; el otro ataja en vivo, con la marca y sus reflejos.
 *   'intuition'  los dos eligen a escondidas: destino y potencia contra lugar de los guantes. Después miran la jugada.
 *
 * Un remate:  pass* → intro → dir → height → power → pass* → prepare* → shot → flight → result → cortina → el siguiente
 *             (* según el modo; en 'intuition': pass → aim → pass → guess → shot)
 * El resultado se decide en el contacto (física), pero se anuncia recién cuando la pelota lo muestra (`flight`).
 * Al terminar la tanda siguen las escenas (render/cinematics.js) y después el panel final.
 * En 'shot' el tiempo t es relativo al contacto pie-pelota (t < 0 = carrera).
 */
import { AIM, BALL, KEEPER, POWER_LEVELS, TIMING, powerLevel } from './core/config.js';
import { barHz, createBar } from './core/bars.js';
import { difficultyParams } from './core/difficulty.js';
import { ballAt, computeShot, powerRise } from './core/shot.js';
import { createGloves, keeperSkill } from './core/keeper.js';
import { contactTime, evaluateContact, framesAt, outcome, simulateKeeper, STEP } from './core/resolve.js';
import { createFlight, shotSpin } from './core/flight.js';
import { cpuExecute, cpuKeeperPlan, cpuKeeperTarget, cpuKickerIntent, cpuPerception, createTendencies } from './core/ai.js';
import { createShootout } from './core/shootout.js';
import { kickerAt, keeperOf, resolveLineup } from './core/lineup.js';
import { matchKits, similarColor } from './core/kits.js';
import { createRng } from './core/rng.js';
import { CELEBRATION_NAMES, LAMENT_NAMES, kickerFrame } from './render/animations.js';
import { KEEPER_JOY_NAMES, jointsOf, keeperFrame, landing } from './render/keeper-anim.js';
import { pickVariant } from './render/variety.js';
import { ballOrientation, spinBall } from './render/ball.js';
import { cupScene, hugScene, sadScene } from './render/cinematics.js';
import { createEffects } from './render/effects.js';

export { matchKits, similarColor };

const HINT_KICK = 'Detené la flecha y la potencia: clic, toque o Espacio';
const HINT_SAVE = 'Mové los guantes (mouse o dedo). ¡Mirá la marca!';

const INTRO = 0.8;
const WIPE = 0.56;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Modo Intuición: hasta dónde corrige el arquero cuando ve salir la pelota (m). */
export function guessReach(keeper, speed) {
  return (0.55 + 0.5 * keeperSkill(keeper)) * clamp(1.18 - (speed - 18) / 34, 0.62, 1.12);
}
/** Objetivo de los guantes en Intuición: el lugar elegido y, al reaccionar, una corrección corta hacia la pelota. */
export function guessTarget(guess, shot, keeper) {
  const dx = shot.target.x - guess.x, dy = shot.target.y - guess.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, guessReach(keeper, shot.speed) / d);
  const reaction = 0.2 - 0.07 * keeperSkill(keeper);
  return (t) => (t < reaction ? guess : { x: guess.x + dx * k, y: guess.y + dy * k });
}
/** Destino elegido en el arco → flecha (u, v), compensando lo que la potencia levanta la pelota (salvo la excesiva). */
export function aimToInput(aim, p, kicker) {
  const u = clamp(aim.x / AIM.dirRange, -1, 1);
  let v = clamp((aim.y - AIM.heightMin) / AIM.heightRange, 0, 1);
  if (powerLevel(p).id !== 'excess') for (let i = 0; i < 4; i += 1) v = clamp((aim.y - powerRise(v, p, kicker) - AIM.heightMin) / AIM.heightRange, 0, 1);
  return { u, v, p };
}

export function createGame({ renderer, roster, sound = null, settings, callbacks = {} }) {
  const rng = createRng(settings.seed ?? (Date.now() & 0xffffffff));
  const look = createRng((settings.seed ?? Date.now()) ^ 0x51ed27);   // sólo para lo visual: no altera el azar del partido
  const effects = createEffects();
  const demo = settings.mode === 'demo';
  const local = settings.mode === 'shootout' && ['reflex', 'intuition'].includes(settings.local) ? settings.local : null;
  const diff = difficultyParams(settings.difficulty);
  const home = roster.team(settings.homeId);
  const away = roster.team(settings.awayId);
  const teams = { home, away };
  const worn = matchKits(home, away, settings.kits);
  const kits = { home: worn.home, away: worn.away };
  const gkKits = { home: worn.homeGk, away: worn.awayGk };
  // Once y orden de cada equipo: los primeros cinco patean primero, después el resto y se vuelve a empezar.
  const orders = { home: resolveLineup(home, roster, settings.lineups?.home), away: resolveLineup(away, roster, settings.lineups?.away) };
  const keepers = {
    home: roster.player(keeperOf(orders.home, roster) || home.keepers[0]),
    away: roster.player(keeperOf(orders.away, roster) || away.keepers[0]),
  };
  const tendencies = createTendencies();
  const shootout = settings.mode === 'shootout' ? createShootout({ first: settings.first || (rng.chance(0.5) ? 'home' : 'away') }) : null;
  const practice = { kicks: 0, goals: 0, saves: 0, misses: 0, conceded: 0, faced: 0 };
  const turnIndex = { home: 0, away: 0 };

  let turn = null;
  let paused = false;
  let destroyed = false;
  let now = 0;
  let pointer = { ...KEEPER.readyGloves };
  let raf = 0;
  let lastTs = 0;
  let lastPress = -1;
  let wipe = null;                 // { t, run, done }
  let show = null;                 // escenas del final: { list, index, t, next }
  let lastBanner = '';

  renderer.setColors([[kits.home.base, kits.home.accent, kits.home.shorts], [kits.away.base, kits.away.accent, kits.away.shorts]]);

  const other = (side) => (side === 'home' ? 'away' : 'home');
  const numberOf = (team, pid, index) => team.numbers?.[pid] || (index % 11) + 1;
  const canvasTeam = (side) => String(teams[side].name || '').toUpperCase();

  function nextTurnSide() {
    if (shootout) return shootout.nextSide();
    if (demo) return (turnIndex.home + turnIndex.away) % 2 ? 'home' : 'away';
    return settings.mode === 'practice-save' ? 'away' : 'home';
  }

  function pressure() {
    if (!shootout) return 0;
    const sc = shootout.score();
    const k = shootout.kicks;
    const late = Math.max(k.home.length, k.away.length) >= 4;
    const base = shootout.suddenDeath ? 0.6 : late && Math.abs(sc.home - sc.away) <= 1 ? 0.35 : 0;
    // Competiciones: presión leve de las rondas finales (igual para ambos equipos; 0 en entrenamiento).
    return Math.min(1, base + (Number(settings.pressureBonus) || 0));
  }

  /** Cortina: tapa la pantalla, ejecuta `run` con todo tapado y se abre. */
  function cover(run) {
    if (wipe) return;
    wipe = { t: 0, run, done: false };
  }

  function startTurn() {
    if (destroyed) return;
    const side = nextTurnSide();
    if (!side) return;
    const decides = shootout ? shootout.decides() : { goal: null, miss: null };
    const suddenStart = shootout?.suddenDeath && shootout.kicks.home.length === shootout.kicks.away.length && shootout.kicks.home.length === shootout.rounds;
    const idx = turnIndex[side]++;
    const kickerId = kickerAt(orders[side], idx);
    const kicker = roster.player(kickerId);
    const keeperSide = other(side);
    const keeper = keepers[keeperSide];
    turn = {
      side,
      userKicks: !demo && (!!local || side === 'home'),
      userSaves: !demo && (!!local || side === 'away'),
      kicker,
      keeper,
      kickerKit: kicker?.pos === 0 ? gkKits[side] : kits[side],       // el arquero patea con su buzo
      keeperKit: gkKits[keeperSide],
      number: numberOf(teams[side], kickerId, idx),
      phase: 'intro',
      phaseT: 0,
      t: -10,
      runup: TIMING.runup * rng.range(0.92, 1.1),
      bars: null,
      shot: null,
      gloves: createGloves(keeper, { speedMul: !local && side === 'home' ? diff.cpuKeeperSpeed : 1 }),
      keeperFrames: null,
      kt: -KEEPER.anticipation,
      contact: null,
      result: null,
      flight: null,
      plan: null,
      spinR: spinBall(ballOrientation(), [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)], rng.range(0, 3)),
      trail: [],
      mood: null,
      moodT: 0,
      after: 0,
      pressure: pressure(),
      decisive: !!(decides.goal || decides.miss),
      prepare: rng.range(TIMING.gkPrepareMin, TIMING.gkPrepareMax),
      aim: { x: 0, y: 1.1 },
      level: 'medium',
      banner: null,
    };
    pointer = { ...KEEPER.readyGloves };
    if (turn.userKicks && local !== 'intuition') {
      // presión de la ronda (competiciones): flechas y potencia más rápidas; el arquero no cambia
      const barMul = 1 + Math.max(0, Number(settings.barSpeedBonus) || 0);
      turn.bars = {
        dir: createBar('dir', { hz: barHz('dir', diff, kicker) * barMul, startPhase: rng.next() }),
        height: createBar('height', { hz: barHz('height', diff, kicker) * barMul, startPhase: rng.next() }),
        power: createBar('power', { hz: barHz('power', diff, kicker) * barMul, startPhase: rng.next() * 0.5 }),
      };
    }
    if (shootout && turn.decisive) say({ title: '¡PENAL DECISIVO!', subtitle: decides.goal ? 'SI LO CONVIERTE, GANA' : 'SI LO ERRA, PIERDE', tone: 'drama', team: kits[side].base, time: 1.7 });
    else if (suddenStart) say({ title: '¡MUERTE SÚBITA!', subtitle: 'EL QUE FALLA, PIERDE', tone: 'drama', team: null, time: 1.7 });
    callbacks.onTurn?.(turnInfo());
    sound?.turnStart({ pressure: turn.pressure });
    if (local) handOver('kick');
  }

  const say = (banner) => { turn.banner = { ...banner, t0: now }; };

  function turnInfo() {
    return {
      side: turn.side,
      userKicks: turn.userKicks,
      userSaves: turn.userSaves,
      local,
      kicker: turn.kicker,
      keeper: turn.keeper,
      kickerKit: turn.kickerKit,
      keeperKit: turn.keeperKit,
      kickerTeam: teams[turn.side],
      keeperTeam: teams[other(turn.side)],
      number: turn.number,
      pressure: turn.pressure,
      kickNumber: shootout ? shootout.kickNumber(turn.side) : null,
      suddenDeath: shootout ? shootout.suddenDeath : false,
    };
  }

  /* ── Dos jugadores: pasar el dispositivo sin mostrar nada ── */
  function handOver(step) {
    turn.phase = 'pass';
    turn.phaseT = 0;
    turn.pass = step;
    pointer = { ...KEEPER.readyGloves };       // nada de lo que hizo el otro queda a la vista
    callbacks.onPass?.({ step, mode: local, ...turnInfo() });
  }
  /** El que recibió el dispositivo avisa que está listo. */
  function ready() {
    if (turn?.phase !== 'pass') return;
    const step = turn.pass;
    turn.pass = null;
    turn.phaseT = 0;
    if (step === 'kick') turn.phase = 'intro';
    else if (local === 'reflex') turn.phase = 'prepare';
    else { turn.phase = 'guess'; turn.guess = { x: 0, y: 1.05 }; callbacks.onChoice?.({ step: 'guess', ...turnInfo() }); }
  }
  function choose({ level }) {
    if (turn?.phase === 'aim' && POWER_LEVELS.some(l => l.id === level)) { turn.level = level; sound?.uiTick(); }
  }
  function confirm() {
    if (!turn || turn.phaseT < 0.25) return;
    if (turn.phase === 'aim') {
      const p = POWER_LEVELS.find(l => l.id === turn.level).pick + rng.range(-0.025, 0.025);
      turn.shot = computeShot(aimToInput(turn.aim, p, turn.kicker), turn.kicker, rng, { pressure: turn.pressure, left: turn.kicker.left });
      callbacks.onChoice?.({ step: null });
      handOver('save');
    } else if (turn.phase === 'guess') {
      const sim = simulateKeeper(turn.shot, turn.gloves, guessTarget(turn.guess, turn.shot, turn.keeper), turn.keeper);
      turn.keeperFrames = sim.frames;
      turn.precomputed = sim;
      turn.gloves.reset();
      callbacks.onChoice?.({ step: null });
      runShot();
    }
  }

  function runShot() {
    turn.phase = 'shot';
    turn.phaseT = 0;
    turn.t = -turn.runup;
    sound?.runup();
  }

  /** Barras detenidas → física. Contra la CPU, el plan del arquero se decide sin conocer el destino. */
  function launchUserShot() {
    const b = turn.bars;
    turn.shot = computeShot({ u: b.dir.value, v: b.height.value, p: b.power.value }, turn.kicker, rng, { pressure: turn.pressure, left: turn.kicker.left });
    if (local) { markShot(); handOver('save'); return; }
    const plan = cpuKeeperPlan(turn.keeper, diff, tendencies, rng);
    const perception = cpuPerception(turn.keeper, rng);
    const reaction = diff.cpuReaction * (1.12 - 0.24 * keeperSkill(turn.keeper));
    const sim = simulateKeeper(turn.shot, turn.gloves, (t) => cpuKeeperTarget(plan, t, turn.shot.target, reaction, perception), turn.keeper);
    turn.gloves.reset();
    tendencies.record(turn.shot.target);
    turn.keeperFrames = sim.frames;
    turn.precomputed = sim;
    runShot();
  }

  /** Indicador «aproximado»: en niveles altos se corre unos centímetros del destino real. */
  function markShot() {
    turn.markerPos = { x: turn.shot.target.x + rng.gauss() * diff.markerJitter, y: turn.shot.target.y + rng.gauss() * diff.markerJitter };
  }

  /** Disparo de la CPU: intención + error de ejecución → misma física. */
  function prepareCpuShot() {
    if (!local) {
      const intent = cpuKickerIntent(turn.kicker, diff, rng);
      turn.shot = computeShot(cpuExecute(intent, turn.kicker, diff, rng), turn.kicker, rng, { pressure: turn.pressure, left: turn.kicker.left });
      markShot();
    }
    turn.gloves.reset();
    turn.kt = -KEEPER.anticipation;
    if (demo) {
      // En la demostración el arquero es la CPU (decide sin conocer el destino, igual que siempre).
      const plan = cpuKeeperPlan(turn.keeper, diff, null, rng);
      const perception = cpuPerception(turn.keeper, rng);
      const reaction = diff.cpuReaction * (1.12 - 0.24 * keeperSkill(turn.keeper));
      turn.demoKeeper = (t) => cpuKeeperTarget(plan, t, turn.shot.target, reaction, perception);
    }
    runShot();
  }

  /** La pelota llegó al arquero: el resultado ya está decidido, pero todavía no se anuncia. */
  function finishContact(contact) {
    turn.contact = contact;
    turn.result = outcome(turn.shot, contact);
    const v = turn.keeperFrames ? lastVelocity(turn.keeperFrames) : { ...turn.gloves.vel };
    turn.plan = landing(turn.gloves.pos, v);
    turn.flight = createFlight(turn.shot, contact, turn.result, rng);
    turn.after = 0;
    turn.phase = 'flight';
    turn.phaseT = 0;
    if (contact.save) sound?.contact({ crossing: turn.shot.crossing, save: contact.save.kind });
  }
  function lastVelocity(frames) {
    const b = frames[frames.length - 1], a = frames[Math.max(0, frames.length - 4)], dt = b.t - a.t || 1;
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
  }

  function stepFlight(dt) {
    const f = turn.flight;
    for (let left = dt; left > 1e-6; left -= 1 / 120) f.step(Math.min(left, 1 / 120));
    for (const e of f.events.splice(0)) {
      if (e.type === 'post' || e.type === 'bar') { effects.hitPost(5); sound?.contact({ crossing: turn.shot.crossing, save: null }); }
      if (e.type === 'net') { turn.ripple = { x: e.x, y: e.y, t0: now, power: Math.min(0.9, 0.25 + e.speed / 45) }; sound?.net(turn.shot.speed); }
    }
    turn.spinR = spinBall(turn.spinR, f.spin, dt);
  }

  /** Cartel según lo que pasó de verdad. Varía entre frases equivalentes y nunca repite la anterior. */
  function resultBanner() {
    const r = turn.result, shot = turn.shot, { x, y } = shot.target, level = powerLevel(shot.input.p).id;
    const corner = Math.abs(x) > 2.65 && y > 1.5, low = Math.abs(x) > 2.9 && y < 0.7;
    const pick = (...list) => { const free = list.filter(t => t !== lastBanner); lastBanner = rng.pick(free.length ? free : list); return lastBanner; };
    const kicker = String(turn.kicker.name).toUpperCase(), keeper = String(turn.keeper.name).toUpperCase(), team = kits[turn.side].base, foe = gkKits[other(turn.side)].base;
    if (r.result === 'goal') {
      const title = r.detail === 'post-in' ? '¡PALO Y ADENTRO!' : r.detail === 'bar-in' ? '¡TRAVESAÑO Y ADENTRO!' : corner ? pick('¡AL ÁNGULO!', '¡GOLAZO!')
        : level === 'soft' && Math.abs(x) < 1 ? pick('¡LA PICÓ!', '¡QUÉ FRIALDAD!') : level === 'excess' ? pick('¡BOMBAZO!', '¡GOLAZO!') : low ? pick('¡CONTRA EL PALO!', '¡GOL!') : pick('¡GOL!', '¡GOOOL!', '¡ADENTRO!');
      return { title, subtitle: kicker, tone: 'goal', team };
    }
    if (r.result === 'saved') {
      const far = turn.plan.dive && (Math.abs(x) > 2.4 || y > 1.8);
      const title = r.detail === 'catch' ? pick('¡LA CONTUVO!', '¡SE LA QUEDÓ!') : r.detail === 'block' ? pick('¡LO DETUVO!', '¡TAPÓ EL ARQUERO!') : far ? pick('¡ATAJADÓN!', '¡VOLÓ EL ARQUERO!') : pick('¡ATAJADA!', '¡LO DETUVO!');
      return { title, subtitle: keeper, tone: 'save', team: foe };
    }
    const title = { over: y > 3.3 ? '¡A LAS NUBES!' : pick('¡POR ENCIMA!', '¡SE FUE ALTA!'), post: '¡AL PALO!', bar: '¡AL TRAVESAÑO!' }[r.detail] || pick('¡AFUERA!', '¡DESVIADO!');
    return { title, subtitle: kicker, tone: 'miss', team };
  }

  function reportResult() {
    const r = turn.result;
    const good = local ? r.result === 'goal' || r.result === 'saved' : turn.side === 'home' ? r.result === 'goal' : r.result !== 'goal';
    turn.reported = true;
    say(resultBanner());
    turn.mood = r.result === 'goal' ? 'celebrate' : 'lament';
    turn.moodT = 0;
    chooseReactions();
    sound?.result({ result: r.result, userKicks: local ? true : turn.userKicks });
    if (good && !demo) effects.flash(0.4);
    const winners = r.result === 'goal' ? kits[turn.side] : kits[other(turn.side)];
    if (demo ? r.result === 'goal' : good) effects.confetti(renderer.camera, [winners.base, winners.accent, '#ffffff', '#ffd166'], r.result === 'goal' ? 80 : 45);
    if (shootout) shootout.record(turn.side, r.result);
    else if (!demo) {
      if (turn.side === 'home') { practice.kicks += 1; if (r.result === 'goal') practice.goals += 1; else if (r.result === 'saved') practice.saves += 1; else practice.misses += 1; }
      else { practice.faced += 1; if (r.result === 'goal') practice.conceded += 1; else if (r.result === 'saved') practice.saves += 1; else practice.misses += 1; }
    }
    turn.crowd = r.result === 'goal' ? turn.side : (r.result === 'saved' ? other(turn.side) : null);
    callbacks.onResult?.({ ...turnInfo(), result: r.result, detail: r.detail, target: turn.shot.target, power: powerLevel(turn.shot.input.p).id, score: scoreState() });
    turn.phase = 'result';
    turn.phaseT = 0;
    // El guardado se actualiza ya: cerrar la página durante el festejo no cambia lo que pasó.
    if (shootout?.finished) callbacks.onDecided?.(finalState());
  }

  /** Estilo propio de cada jugador (siempre el mismo para él): inclina la elección, no la decide. */
  function signature(p, n) {
    const k = String(p?.id ?? p?.name ?? '');
    let h = 0;
    for (let i = 0; i < k.length; i += 1) h = (h * 31 + k.charCodeAt(i)) >>> 0;
    return (h >>> 3) % n;
  }
  /** Festejo y lamento de esta jugada, según cómo fue el remate y lo que estaba en juego (sólo visual). */
  function chooseReactions() {
    const { result, detail } = turn.result, { x, y } = turn.shot.target, level = powerLevel(turn.shot.input.p).id;
    const score = shootout?.score(), behind = !!score && score[turn.side] + (result === 'goal' ? 1 : 0) < score[other(turn.side)];
    const golazo = result === 'goal' && (level === 'excess' || (Math.abs(x) > 2.65 && y > 1.5)), cool = level === 'soft', big = turn.decisive || turn.pressure >= 0.6;
    const weigh = (names, base, who) => Object.fromEntries(names.map((n, i) => [n, (base[n] ?? 1) * (signature(who, names.length) === i ? 2.2 : 1)]));
    const act = (kind, names, base, who) => names.indexOf(pickVariant(kind, weigh(names, base, who), look));
    if (result === 'goal') {
      const mood = behind ? { baile: 0, cielo: 0.4, oreja: 0.3, giro: 0.5, avion: 0.4, golpe: 3, saltos: 1.4 }
        : cool ? { oreja: 2.4, cielo: 2, baile: 2.2, ruido: 1.4, rodillas: 0.4, giro: 0.6 }
          : big || golazo ? { giro: 2.4, rodillas: 2.2, avion: 1.8, ruido: 1.8, baile: 0.5, cielo: 0.8 } : {};
      turn.kickerAct = act('festejo', CELEBRATION_NAMES, mood, turn.kicker);
      turn.keeperAct = act('lamento-arquero', LAMENT_NAMES, { cesped: 0.7, cuclillas: big ? 1.6 : 0.6, porque: 0.8 }, turn.keeper);
    } else {
      const off = result === 'missed', mood = off ? { cesped: detail === 'over' ? 1.8 : 1.3, porque: detail === 'post' || detail === 'bar' ? 2.4 : 1.1, cabeza: 1.8 } : { cara: 1.6, cintura: 1.4, doblado: 1.4, cesped: 0.6 };
      turn.kickerAct = act('lamento', LAMENT_NAMES, { ...mood, ...(big ? { rodillas: 2.6, cuclillas: 2.2, cintura: 0.4 } : { rodillas: 0.7, cuclillas: 0.7 }) }, turn.kicker);
      turn.keeperAct = act('festejo-arquero', KEEPER_JOY_NAMES, off ? { pecho: 0.5, cielo: 1.6, oreja: 0.5 } : { pecho: 1.7, ruido: 1.5 }, turn.keeper);
    }
  }

  const finalState = () => ({ winner: shootout.winner, userWon: shootout.winner === 'home', local, score: shootout.score(), kicks: scoreState().kicks });

  function scoreState() {
    if (shootout) return { mode: 'shootout', kicks: { home: [...shootout.kicks.home], away: [...shootout.kicks.away] }, score: shootout.score(), finished: shootout.finished, winner: shootout.winner, suddenDeath: shootout.suddenDeath, order: shootout.order };
    return { mode: settings.mode, practice: { ...practice } };
  }

  /* ── Escenas del final ── */
  function cast(side) {
    const ids = orders[side].slice(0, 11);      // el orden incluye a los once
    return ids.map((id, i) => { const player = roster.player(id), gk = player?.pos === 0; return { player, gk, kit: gk ? gkKits[side] : kits[side], number: numberOf(teams[side], id, i) }; }).filter(a => a.player);
  }
  const keeperNow = () => keeperFrame({ gloves: turn.gloves.pos, t: turn.after, plan: turn.plan, caught: turn.flight?.caught, mood: turn.keeperMood, moodT: turn.moodT, clock: now, variant: turn.keeperAct || 0 });

  function startShow() {
    const win = shootout.winner, lose = other(win), r = turn.result.result, userWon = win === 'home', cup = settings.competition, list = [];
    const squad = cast(win), k = kickerView().frame, away1 = k.x <= 0 ? 1 : -1;
    // Qué versión de cada momento toca: depende de cómo se ganó y de la importancia, y nunca se repite la anterior.
    const final = !!cup?.final;
    const hug = pickVariant('abrazo', r === 'goal' ? { ronda: 1, andas: final ? 2 : 0.9, fila: 0.9, piso: 1.2, corrida: 1.3 } : r === 'saved' ? { ronda: 1, andas: final ? 2 : 1.4, fila: 0.9, piso: 0.9 } : { ronda: 1, fila: 1.2, grupos: 1.2 }, look);
    const sorrow = pickVariant('derrota', { disperso: 1, fila: final ? 1.8 : 1, solos: 1, consuelo: r === 'goal' ? 0.8 : 1.4 }, look);
    const room = renderer.camera?.portrait ? 0.7 : 3;      // en vertical el grupo se junta cerca del medio: a los costados quedaría cortado
    let hero = null, center, mates;
    if (r === 'goal') {
      hero = { ...squad.find(a => a.player === turn.kicker) || { player: turn.kicker, kit: turn.kickerKit, number: turn.number }, x: k.x, z: k.z, pose: k.pose, lift: k.lift, view: 'back' };
      center = { x: k.x, z: k.z };
      if (hug === 'corrida') { center = { x: clamp(k.x + away1 * 3, -room, room), z: Math.max(7.6, k.z - 1.2) }; hero.from = { x: k.x, z: k.z }; }
      else if (Math.abs(k.x) > room) { center.x = Math.sign(k.x) * room; hero.from = { x: k.x, z: k.z }; }
      mates = squad.filter(a => a.player !== turn.kicker);
    } else {
      const f = keeperNow(), me = squad.find(a => a.player === turn.keeper), at = { x: f.x ?? 0, z: KEEPER.lineZ + 0.3 };
      if (r === 'saved') {
        const pose = Object.fromEntries(Object.entries(f.pose).map(([n, [x, y]]) => [n, [x - at.x, y]]));
        hero = { ...me, pose, from: at };
        center = { x: at.x * 0.25 + away1 * 1.1, z: 5.4 };
        mates = squad.filter(a => a !== me);
      } else {
        center = { x: away1 * 1.2, z: 6.2 };
        mates = squad.map(a => (a === me ? { ...a, start: at } : a));
      }
    }
    center.x = clamp(center.x, -room, room);
    const beaten = r === 'goal' ? null : { player: turn.kicker, kit: turn.kickerKit, number: turn.number, x: k.x, z: k.z, pose: k.pose };
    list.push({ ...hugScene({ mates, hero, center, beaten, variant: hug }), hides: r === 'goal' ? ['kicker'] : ['kicker', 'keeper'], cheer: true, live: true,
      caption: { title: '¡VICTORIA!', subtitle: canvasTeam(win), tone: 'win', team: kits[win].base, at: 0.7, time: 3 }, party: local || userWon ? win : null });
    if (cup && !local && userWon && cup.final) list.push({ ...cupScene({ team: squad, star: r === 'goal' ? turn.kicker : r === 'saved' ? turn.keeper : null, variant: pickVariant('copa', { frente: 1, andas: 1, relevo: r === 'missed' ? 0.6 : 1.3, foto: 1 }, look) }), party: win, cheer: true, title: true, caption: { title: '¡CAMPEONES!', subtitle: canvasTeam(win), tone: 'win', team: kits[win].base, at: 2, time: 5 } });
    else if (cup && !local && !userWon) list.push({ ...sadScene({ team: cast(lose), all: true, variant: sorrow }), caption: { title: cup.final ? 'SUBCAMPEONES' : 'ELIMINADOS', subtitle: canvasTeam(lose), tone: 'sad', team: kits[lose].base, at: 0.6, time: 4.2 } });
    else list.push(sadScene({ team: cast(lose).filter(a => !a.gk || r === 'goal'), variant: sorrow }));
    show = { list, index: 0, t: 0, burst: 0 };
    turn.phase = 'scene';
    turn.phaseT = 0;
    sound?.finish({ userWon: local ? true : userWon });
    callbacks.onScene?.({ active: true });
  }

  function nextScene() {
    if (show.index + 1 < show.list.length) cover(() => { show.index += 1; show.t = 0; show.burst = 0; effects.clear(); if (show.list[show.index].title) sound?.celebrate?.(); });
    else endShow();
  }
  function endShow() {
    if (!show || show.over) return;
    show.over = true;                        // la última escena sigue viva detrás del panel
    callbacks.onScene?.({ active: false });
    callbacks.onFinish?.(finalState());
  }

  function updateShow(dt) {
    const s = show.list[show.index];
    show.t += dt;
    if (s.party) {
      show.burst -= dt;
      const from = s.lift || 0;
      if (show.t > from && show.burst <= 0 && !show.over) { const c = kits[s.party]; effects.confetti(renderer.camera, [c.base, c.accent, '#ffffff', '#ffd166', '#22cdbb'], s.title ? 70 : 45); if (s.title && show.t < from + 0.1) effects.flash(0.7); show.burst = s.title ? 0.9 : 1.3; }
    }
    if (!show.over && !wipe && show.t > s.duration) nextScene();
  }

  /** Tiempo que necesita la jugada para terminar de contarse: el arquero en pie y las reacciones completas. */
  const holdTime = () => (demo ? 2.4 : Math.max(2.45, turn.plan.up + 0.95 - 0.1));

  function afterResult() {
    if (shootout?.finished) return;
    cover(() => startTurn());
  }

  function update(dt) {
    now += dt;
    effects.update(dt);
    if (wipe) {
      wipe.t += dt;
      if (!wipe.done && wipe.t >= WIPE / 2) { wipe.done = true; wipe.run(); }
      if (wipe.t >= WIPE) wipe = null;
    }
    if (!turn) return;
    turn.phaseT += dt;
    const ph = turn.phase;
    if (ph === 'pass') return;
    if (ph === 'intro') {
      if (turn.phaseT > INTRO) {
        turn.phase = local === 'intuition' ? 'aim' : turn.userKicks ? 'dir' : 'prepare';
        turn.phaseT = 0;
        if (turn.phase === 'aim') callbacks.onChoice?.({ step: 'aim', ...turnInfo() });
      }
      return;
    }
    if (ph === 'dir' || ph === 'height' || ph === 'power') { turn.bars[ph].advance(dt); return; }
    if (ph === 'prepare') { if (turn.phaseT > turn.prepare) prepareCpuShot(); return; }
    if (ph === 'shot') {
      turn.t += dt;
      const tc = contactTime(turn.shot);
      if (turn.t >= 0 && !turn.kicked) { turn.kicked = true; turn.spinW = shotSpin(turn.shot); sound?.kick(turn.shot.speed); }
      if (turn.keeperFrames) {
        turn.gloves.pos = framesAt(turn.keeperFrames, turn.t);
        if (turn.t >= tc && !turn.contact) finishContact(turn.precomputed.contact);
      } else {
        // Arquero en vivo: paso fijo, sólo se mueve desde la anticipación.
        const limit = Math.min(turn.t, tc);
        const aim = () => (turn.demoKeeper ? turn.demoKeeper(turn.kt) : pointer);
        while (turn.kt + STEP <= limit) { turn.gloves.step(STEP, aim()); turn.kt += STEP; }
        if (turn.t >= tc && !turn.contact) {
          if (tc - turn.kt > 1e-6) { turn.gloves.step(tc - turn.kt, aim()); turn.kt = tc; }
          finishContact(evaluateContact(turn.shot, turn.gloves.pos, turn.keeper));
        }
      }
      if (turn.t >= 0) {
        turn.spinR = spinBall(turn.spinR, turn.spinW, dt);
        turn.trail.push(ballAt(turn.shot, Math.min(turn.t, tc)));
        if (turn.trail.length > 9) turn.trail.shift();
      }
      if (turn.phase === 'shot') return;
      dt = Math.max(0, turn.t - tc);           // lo que sobró del cuadro sigue con el vuelo
    } else if (turn.phase !== 'shot') turn.t += dt;
    if (turn.flight) {
      turn.after += dt;
      stepFlight(dt);
      if (turn.trail.length) turn.trail.shift();
    }
    if (turn.phase === 'flight') { if (turn.flight.resolved) reportResult(); return; }
    turn.moodT += dt;
    if (turn.phase === 'result') {
      // Respaldo de sonido: si un gol no llegara a tocar la red, el festejo se confirma igual.
      if (turn.result.result === 'goal' && !turn.flight.net && !turn.goalHeard && turn.phaseT > 0.6) { turn.goalHeard = true; sound?.goalConfirmed?.(); }
      if (shootout?.finished) {
        // El héroe termina su primera reacción (el arquero, ya de pie) y llegan los compañeros.
        const at = turn.result.result === 'goal' ? 1.25 : Math.max(1.4, turn.plan.up + 0.45);
        if (turn.phaseT > at) startShow();
      } else if (turn.phaseT > holdTime()) afterResult();
    } else if (turn.phase === 'scene') updateShow(dt);
  }

  function ballView() {
    const base = { spin: turn?.spinR };
    if (!turn) return { pos: { x: 0, y: BALL.radius, z: BALL.spotZ }, ...base };
    if (turn.flight) {
      if (turn.flight.caught) return null;    // la dibuja junto con las manos
      return turn.flight.lost ? null : { pos: turn.flight.pos, inNet: turn.flight.inNet, trail: turn.trail.length > 1 ? turn.trail : null, ...base };
    }
    if (turn.phase === 'shot' && turn.t >= 0) return { pos: ballAt(turn.shot, Math.min(turn.t, contactTime(turn.shot))), trail: turn.trail, ...base };
    return { pos: { x: 0, y: BALL.radius, z: BALL.spotZ }, ...base };
  }

  function kickerView() {
    const moving = ['shot', 'flight', 'result', 'scene'].includes(turn.phase);
    return {
      player: turn.kicker, kit: turn.kickerKit, number: turn.number,
      frame: kickerFrame(moving ? turn.t : -turn.runup - 1, { runup: turn.runup, left: turn.kicker.left, mood: turn.mood, moodT: turn.moodT, variant: turn.kickerAct || 0, clock: now, intro: turn.phase === 'intro' ? turn.phaseT / INTRO : turn.phase === 'pass' && turn.pass === 'kick' ? 0 : 1 }),
    };
  }

  function buildView() {
    const view = { now, crowdJump: false, wipe: wipe ? wipe.t / WIPE : 0 };
    if (!turn) return view;
    const scene = show?.list[show.index];
    if (turn.mood) turn.keeperMood = turn.mood === 'celebrate' ? 'lament' : 'celebrate';
    if (!scene || scene.live) {
      view.kicker = kickerView();
      const f = turn.plan ? keeperNow() : keeperFrame({ gloves: turn.gloves.pos, clock: now, kickT: turn.phase === 'shot' ? turn.t : -10 });
      const joints = jointsOf(f.pose, f.lift || 0);
      view.keeper = { player: turn.keeper, kit: turn.keeperKit, number: numberOf(teams[other(turn.side)], turn.keeper.id, 0), gloves: turn.gloves.pos, joints: { ...joints, stretch: f.stretch }, z: KEEPER.lineZ, expr: f.expr, shotT: turn.t };
      view.ball = ballView();
      if (turn.flight?.caught && !scene) view.ball = { pos: { x: (joints.haL.x + joints.haR.x) / 2, y: Math.max(BALL.radius, (joints.haL.y + joints.haR.y) / 2), z: KEEPER.lineZ }, spin: turn.spinR, held: true };
      view.ripple = turn.ripple || null;
    }
    if (scene) {
      const s = scene.frame(show.t, renderer.camera);
      Object.assign(view, { actors: s.actors, zoom: s.zoom, noGoal: scene.noGoal, tint: scene.tint, beams: s.beams, crowdJump: !!scene.cheer, scene: true });
      for (const who of scene.hides || []) view[who] = null;
      if (scene.caption && !show.over) view.banner = { ...scene.caption, age: show.t - scene.caption.at, top: true };
      return view;
    }
    const ph = turn.phase;
    if (turn.bars && ['intro', 'dir', 'height', 'power'].includes(ph) || (turn.bars && !local && ph === 'shot' && turn.t < -0.25)) {
      const order = ['dir', 'height', 'power'], active = order.indexOf(ph);
      const stateOf = (k) => { const i = order.indexOf(k); return active === -1 ? (ph === 'intro' ? 'idle' : 'done') : i < active ? 'done' : i === active ? 'active' : 'idle'; };
      view.power = { value: turn.bars.power.value, state: stateOf('power') };
      if (ph !== 'intro') view.aim = { u: turn.bars.dir.value, v: turn.bars.height.value, stage: ph === 'dir' ? 'dir' : ph === 'height' ? 'height' : 'locked', now };
      view.stageLabel = { dir: 'DIRECCIÓN', height: 'ALTURA', power: 'POTENCIA' }[ph] || null;
      if (ph === 'dir' || ph === 'intro') view.hint = HINT_KICK;
    }
    if (ph === 'aim') { view.reticle = { ...turn.aim, now }; }
    if (ph === 'guess') { view.cursor = { target: turn.guess, locked: false, placed: true }; }
    const live = turn.userSaves && (local ? local === 'reflex' : true);
    if (live && (!local || ph !== 'intro')) {
      if (ph === 'shot') view.marker = { target: turn.markerPos, age: turn.t + diff.markerLeadMs / 1000, duration: diff.markerMs / 1000, alpha: diff.markerAlpha };
      if (['intro', 'prepare', 'shot'].includes(ph)) view.cursor = { target: turn.gloves.clampTarget(pointer), locked: ph !== 'shot' || turn.t < -KEEPER.anticipation };
      if (ph === 'intro' || ph === 'prepare') view.hint = HINT_SAVE;
    }
    if (turn.banner && ph !== 'pass') view.banner = { ...turn.banner, age: now - turn.banner.t0 };
    view.crowdJump = ph === 'result' && turn.crowd !== null && turn.moodT < 2.2;
    return view;
  }

  /** Si el equipo no llega a unos 38 cuadros por segundo de forma sostenida, se dibuja con menos resolución. */
  const pace = { last: 0, sum: 0, n: 0 };
  function watchPace(ts) {
    const gap = ts - pace.last;
    pace.last = ts;
    if (demo || !(gap > 0 && gap < 200)) return;      // pestaña en segundo plano o pausa: no cuenta
    pace.sum += gap; pace.n += 1;
    if (pace.n < 75) return;
    if (pace.sum / pace.n > 26) renderer.lighten?.();
    pace.sum = pace.n = 0;
  }

  function frame(ts) {
    if (destroyed) return;
    raf = requestAnimationFrame(frame);
    let dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    // Penal decisivo: un instante de cámara lenta cuando la pelota ya llegó (nunca mientras se decide).
    if (turn?.decisive && turn.flight && turn.after < 0.32) dt *= 0.42;
    if (!paused) update(dt);
    watchPace(ts);
    renderer.draw(buildView(), effects);
  }

  return {
    start() {
      sound?.matchStart();
      startTurn();
      lastTs = 0;
      raf = requestAnimationFrame(frame);
      callbacks.onScore?.(scoreState());
    },
    destroy() { destroyed = true; cancelAnimationFrame(raf); sound?.stop(); },
    pause() { paused = true; sound?.pause(); },
    resume() { paused = false; lastTs = 0; sound?.resume(); },
    get paused() { return paused; },
    get difficulty() { return diff; },
    get local() { return local; },
    get teams() { return { home, away, kits, gkKits, orders }; },
    get show() { return show; },
    score: scoreState,
    ready, choose, confirm,
    /** Salta las escenas del final. */
    skip() { if (show) endShow(); },
    /** Clic / toque / Espacio. */
    press({ key = false } = {}) {
      if (paused || !turn) return;
      if (now - lastPress < TIMING.barCooldown) return;
      const ph = turn.phase;
      if (ph === 'dir' || ph === 'height' || ph === 'power') {
        lastPress = now;
        turn.bars[ph].stop();
        sound?.uiTick();
        if (ph === 'dir') turn.phase = 'height';
        else if (ph === 'height') turn.phase = 'power';
        else launchUserShot();
        turn.phaseT = 0;
      } else if (key && (ph === 'aim' || ph === 'guess')) { lastPress = now; confirm(); }
      else if (ph === 'result' && !demo && !shootout?.finished && turn.phaseT > 0.9) { lastPress = now; afterResult(); }
      else if (ph === 'scene' && !show.over && show.t > 0.9) { lastPress = now; nextScene(); }
    },
    /** ¿El dedo tapa lo que hay que ver? (sólo al atajar en vivo) */
    get follows() { return !['aim', 'guess'].includes(turn?.phase); },
    /** Puntero en coordenadas lógicas del lienzo → objetivo de los guantes (o destino elegido) en el arco. */
    pointTo(lx, ly, { down = false } = {}) {
      const cam = renderer.camera;
      if (!cam || !turn) return;
      if (turn.phase === 'aim' || turn.phase === 'guess') { if (down) setChoice(cam.unproject(lx, ly, turn.phase === 'aim' ? 0 : KEEPER.lineZ)); return; }
      pointer = cam.unproject(lx, ly, KEEPER.lineZ);
    },
    nudge(dx, dy) {
      if (turn?.phase === 'aim') setChoice({ x: turn.aim.x + dx * 0.6, y: turn.aim.y + dy * 0.6 });
      else if (turn?.phase === 'guess') setChoice({ x: turn.guess.x + dx * 0.6, y: turn.guess.y + dy * 0.6 });
      else pointer = { x: clamp(pointer.x + dx, -4, 4), y: clamp(pointer.y + dy, 0.1, 2.8) };
    },
    get pointer() { return pointer; },
    get turn() { return turn; },
  };

  function setChoice({ x, y }) {
    const p = { x: clamp(x, -3.5, 3.5), y: clamp(y, 0.14, 2.3) };
    if (turn.phase === 'aim') turn.aim = p; else turn.guess = p;
  }
}
