/**
 * Arquero completo: espera, impulso, estirada, caída, incorporación y reacción.
 *
 * Desde que puede moverse hasta el contacto, los guantes, el torso y las piernas son los de la física (keeperSkeleton):
 * lo que se ve es lo que ataja. Antes y después la animación es sólo visual y termina siempre: nadie queda en el aire.
 */
import { KEEPER } from '../core/config.js';
import { keeperSkeleton } from './characters.js';
import { CELEBRATIONS, LAMENTS, POSES, idlePose, jumps } from './animations.js';
import { blendPose, clamp01, mirrorPose, shiftPose, smooth } from './pose.js';

const P = (o) => Object.freeze(o);

/** Poses propias (hacia la derecha de la pantalla; para el otro lado se espejan). */
export const KEEPER_POSES = {
  // Espera: rodillas flexionadas, brazos abiertos a media altura.
  ready: P({
    hip: [0, 0.82], hiL: [-0.11, 0.82], hiR: [0.11, 0.82], knL: [-0.23, 0.46], knR: [0.23, 0.46], ftL: [-0.25, 0.04], ftR: [0.25, 0.04],
    neck: [0, 1.32], head: [0, 1.48], shL: [-0.21, 1.27], shR: [0.21, 1.27], elL: [-0.42, 1.08], elR: [0.42, 1.08], haL: [-0.5, 0.86], haR: [0.5, 0.86],
  }),
  // Carga antes de salir.
  load: P({
    hip: [0, 0.7], hiL: [-0.11, 0.7], hiR: [0.11, 0.7], knL: [-0.26, 0.42], knR: [0.26, 0.42], ftL: [-0.25, 0.04], ftR: [0.25, 0.04],
    neck: [0, 1.18], head: [0, 1.34], shL: [-0.21, 1.13], shR: [0.21, 1.13], elL: [-0.36, 0.94], elR: [0.36, 0.94], haL: [-0.3, 0.86], haR: [0.3, 0.86],
  }),
  // Tirado de costado, brazos estirados.
  lie: P({
    hip: [0, 0.17], hiL: [0, 0.27], hiR: [0.02, 0.08], knL: [-0.36, 0.36], ftL: [-0.7, 0.2], knR: [-0.41, 0.09], ftR: [-0.82, 0.06],
    neck: [0.56, 0.2], head: [0.73, 0.26], shL: [0.5, 0.35], shR: [0.5, 0.09], elL: [0.76, 0.42], haL: [0.98, 0.3], elR: [0.78, 0.1], haR: [1.03, 0.11],
  }),
  // Tirado, con la pelota contra el pecho.
  lieBall: P({
    hip: [0, 0.17], hiL: [0, 0.27], hiR: [0.02, 0.08], knL: [-0.2, 0.44], ftL: [-0.52, 0.26], knR: [-0.38, 0.12], ftR: [-0.76, 0.06],
    neck: [0.54, 0.22], head: [0.7, 0.3], shL: [0.48, 0.36], shR: [0.48, 0.1], elL: [0.7, 0.46], haL: [0.86, 0.28], elR: [0.72, 0.08], haR: [0.9, 0.16],
  }),
  // Se incorpora apoyado en una mano.
  push: P({
    hip: [-0.06, 0.36], hiL: [-0.15, 0.43], hiR: [0.02, 0.29], knL: [-0.3, 0.6], ftL: [-0.36, 0.06], knR: [-0.34, 0.1], ftR: [-0.74, 0.06],
    neck: [0.26, 0.79], head: [0.33, 0.95], shL: [0.1, 0.8], shR: [0.38, 0.65], elL: [-0.02, 0.62], haL: [-0.16, 0.5], elR: [0.5, 0.37], haR: [0.53, 0.05],
  }),
  // Una rodilla en el piso.
  knee: P({
    hip: [-0.02, 0.52], hiL: [-0.12, 0.52], hiR: [0.08, 0.52], knL: [-0.24, 0.52], ftL: [-0.24, 0.04], knR: [0.14, 0.1], ftR: [0.16, 0.02],
    neck: [0.03, 1.03], head: [0.04, 1.19], shL: [-0.17, 0.99], shR: [0.24, 0.98], elL: [-0.28, 0.75], haL: [-0.2, 0.54], elR: [0.33, 0.73], haR: [0.24, 0.5],
  }),
  // De pie con la pelota contra el pecho.
  hold: P({
    hip: [0, 0.93], hiL: [-0.1, 0.93], hiR: [0.1, 0.93], knL: [-0.13, 0.49], knR: [0.13, 0.49], ftL: [-0.16, 0.04], ftR: [0.16, 0.04],
    neck: [0, 1.46], head: [0, 1.63], shL: [-0.21, 1.41], shR: [0.21, 1.41], elL: [-0.31, 1.17], elR: [0.31, 1.17], haL: [-0.1, 1.17], haR: [0.1, 1.17],
  }),
  // Pelota en alto con las dos manos.
  holdUp: P({
    hip: [0, 0.98], hiL: [-0.1, 0.98], hiR: [0.1, 0.98], knL: [-0.13, 0.53], knR: [0.13, 0.53], ftL: [-0.17, 0.05], ftR: [0.17, 0.05],
    neck: [0, 1.51], head: [0, 1.67], shL: [-0.2, 1.49], shR: [0.2, 1.49], elL: [-0.29, 1.74], elR: [0.29, 1.74], haL: [-0.1, 1.98], haR: [0.1, 1.98],
  }),
  // Golpe al césped, de rodillas.
  pound: P({
    hip: [0, 0.5], hiL: [-0.1, 0.5], hiR: [0.1, 0.5], knL: [-0.18, 0.1], knR: [0.18, 0.1], ftL: [-0.18, 0], ftR: [0.18, 0],
    neck: [0.02, 0.86], head: [0.03, 0.95], shL: [-0.2, 0.83], shR: [0.22, 0.8], elL: [-0.33, 0.6], haL: [-0.3, 0.34], elR: [0.36, 0.5], haR: [0.33, 0.12],
  }),
};

/** Festejos del arquero, en su lugar y de frente: { pose, lift } a los `t` segundos de estar de pie. */
const leap = (pose) => (t) => jumps(t, pose, { count: 3, height: 0.24 });
export const KEEPER_JOY = [
  leap(POSES.celebrate),
  (t) => CELEBRATIONS[1](t, 1),
  leap(POSES.celebratePlane),
  leap(POSES.celebrateFist),
  (t) => { const k = t < 2.02 ? Math.abs(Math.sin(t * 7)) : 1; return { pose: blendPose(POSES.open, POSES.chest, t < 0.25 ? smooth(t / 0.25) : 0.8 + 0.2 * k), lift: 0 }; },   // se golpea el pecho
  (t) => ({ pose: blendPose(POSES.watch, POSES.sky, smooth(t / 0.45)), lift: 0 }),
  (t) => { const ask = smooth(Math.sin(t * 5.4 - 1.2) * 0.5 + 0.5); return { pose: blendPose(POSES.open, POSES.celebrate, 0.6 * ask * clamp01((2.8 - t) / 0.4)), lift: 0 }; },   // pide ruido
  (t) => ({ pose: blendPose(POSES.ear, mirrorPose(POSES.ear), smooth((t - 1.15) / 0.4)), lift: 0 }),
];
export const KEEPER_JOY_NAMES = ['saltos', 'golpe', 'avion', 'salto-y-golpe', 'pecho', 'cielo', 'ruido', 'oreja'];

const toPose = (sk) => Object.fromEntries(Object.keys(KEEPER_POSES.ready).map(k => [k, [sk[k].x, sk[k].y]]));

/** La pierna de arriba se flexiona en la estirada: vuela con naturalidad en vez de ir rígida. */
function tuck(pose, w, dir) {
  if (w < 0.05) return pose;
  const top = dir > 0 ? 'L' : 'R', k = w * 0.55, hip = pose[`hi${top}`], kn = pose[`kn${top}`], ft = pose[`ft${top}`];
  const ax = pose.neck[0] - pose.hip[0], ay = pose.neck[1] - pose.hip[1], l = Math.hypot(ax, ay) || 1, up = [-ay / l * dir, ax / l * dir];
  const knee = [kn[0] + (ax / l * 0.2 + up[0] * 0.12) * k, Math.max(0.09, kn[1] + (ay / l * 0.2 + up[1] * 0.12) * k)];
  void hip;
  return { ...pose, [`kn${top}`]: knee, [`ft${top}`]: [ft[0] + ax / l * 0.24 * k, Math.max(0.05, ft[1] + (ay / l * 0.24 + 0.1) * k)] };
}

/** Pose durante la acción (de la física). */
export function divePose(gloves) {
  const sk = keeperSkeleton(gloves), dir = Math.sign(gloves.x) || 1;
  return { pose: tuck(toPose(sk), sk.stretch, dir), stretch: sk.stretch, dir };
}

/**
 * Plan de lo que pasa después del contacto. `gloves` y `velocity` son los del instante del contacto.
 * Devuelve la caída (duración, lugar) y cuándo vuelve a estar de pie.
 */
export function landing(gloves, velocity = { x: 0, y: 0 }) {
  const { pose, stretch, dir } = divePose(gloves);
  if (stretch < 0.42) return { from: pose, stretch, dir, dive: false, up: 0.45, x: pose.hip[0] };
  const fall = Math.max(0.14, Math.min(0.44, Math.sqrt(2 * Math.max(0, pose.hip[1] - 0.17) / 9.81)));
  const x = pose.hip[0] + dir * Math.min(0.55, Math.abs(velocity.x) * fall * 0.3 + 0.08);
  return { from: pose, stretch, dir, dive: true, fall, slide: 0.24, x, up: fall + 1.42 };
}

/**
 * Pose del arquero.
 * phase 'wait' (t = tiempo hasta el remate) · 'dive' · 'after' (t = segundos desde el contacto).
 */
export function keeperFrame({ gloves, t, plan = null, caught = false, mood = null, moodT = 0, clock = 0, variant = 0, kickT = -10 }) {
  if (!plan) {
    const live = divePose(gloves), start = -KEEPER.anticipation;
    if (kickT >= start + 0.1) return { pose: live.pose, expr: live.stretch > 0.35 ? 'effort' : 'focus', stretch: live.stretch };
    // Espera: pasitos de un lado al otro; antes del remate se agacha y se impulsa.
    const w = Math.sin(clock * 2.1), hop = Math.abs(Math.sin(clock * 4.2)) * 0.025;
    const calm = 1 - smooth((kickT + 0.55) / 0.3);
    const base = shiftPose(KEEPER_POSES.ready, w * 0.05 * calm, 0), ready = Object.fromEntries(Object.entries(base).map(([k, [x, y]]) => [k, /^ft/.test(k) ? [x, y + (k === 'ftL' ? Math.max(0, w) : Math.max(0, -w)) * 0.03 * calm] : [x, y + hop * calm]]));
    const loaded = blendPose(ready, KEEPER_POSES.load, smooth((kickT + 0.42) / 0.26));
    return { pose: blendPose(loaded, live.pose, smooth((kickT - start + 0.06) / 0.16)), expr: 'focus', stretch: 0 };
  }

  const v = variant, flip = (p) => (plan.dir < 0 ? mirrorPose(p) : p), at = (p, x) => shiftPose(p, x);
  let pose, expr = 'effort', x = plan.x, lift = 0;
  const floor = flip(caught ? KEEPER_POSES.lieBall : KEEPER_POSES.lie), rest = caught ? KEEPER_POSES.hold : POSES.watch;
  const kneelStay = plan.dive && mood === 'lament' && (v === 0 || v === 2);
  if (!plan.dive) {
    // De pie: amortigua y se acomoda.
    const back = blendPose(plan.from, at(caught ? KEEPER_POSES.hold : KEEPER_POSES.ready, x), smooth(t / 0.22));
    pose = blendPose(back, at(idlePose(rest, clock), x), smooth((t - 0.2) / 0.3));
    expr = 'focus';
  } else if (t < plan.fall) {
    const k = t / plan.fall, y = plan.from.hip[1] + (0.17 - plan.from.hip[1]) * k * k, hx = plan.from.hip[0] + (x - plan.from.hip[0]) * smooth(k * 0.9 + 0.1);
    const mid = blendPose(at(plan.from, -plan.from.hip[0]), floor, smooth(k) * 0.9);
    pose = shiftPose(mid, hx - mid.hip[0], y - mid.hip[1]);
    lift = 0;
  } else {
    // Impacto con un rebote mínimo, se desliza, se apoya, pone una rodilla y se levanta.
    const g = t - plan.fall, slide = plan.dir * 0.16 * (1 - (1 - clamp01(g / plan.slide)) ** 2), px = x + slide;
    x = px;
    const bounce = g < 0.16 ? Math.sin(g / 0.16 * Math.PI) * 0.035 : 0;
    const on = blendPose(shiftPose(blendPose(at(plan.from, -plan.from.hip[0]), floor, 0.9), 0), floor, smooth(g / 0.12));
    const down = shiftPose(on, px - on.hip[0], bounce + (0.17 - on.hip[1]));
    const up = g - 0.42;
    const push = at(flip(KEEPER_POSES.push), px + plan.dir * 0.12), knee = at(flip(KEEPER_POSES.knee), px + plan.dir * 0.22);
    if (up <= 0) pose = down;
    else if (up < 0.34) pose = blendPose(down, push, smooth(up / 0.34));
    else if (up < 0.64) pose = blendPose(push, knee, smooth((up - 0.34) / 0.3));
    else if (kneelStay) {
      const k = up - 0.64, base = at(POSES.lamentKneel, px + plan.dir * 0.22), pound = at(KEEPER_POSES.pound, px + plan.dir * 0.22);
      const hits = k > 0.3 && k < 1.3 ? Math.max(0, Math.sin((k - 0.3) * Math.PI * 2)) : 0;
      pose = blendPose(knee, v === 0 ? blendPose(shiftUp(pound, 0.22), pound, hits) : base, smooth(k / 0.3));
      if (v === 0 && k > 1.3) pose = blendPose(shiftUp(pound, 0.22), base, smooth((k - 1.3) / 0.35));
      expr = 'sad';
    } else pose = blendPose(knee, at(idlePose(rest, clock), px + plan.dir * 0.22), smooth((up - 0.64) / 0.36));
    if (up >= 0.64) x = px + plan.dir * 0.22;
    if (up > 0.3 && expr !== 'sad') expr = 'focus';
  }
  // La reacción empieza de pie: después de una estirada, recién cuando se levantó.
  const m = Math.min(moodT, t - plan.up);
  if (mood && m > 0 && !kneelStay) {
    const ease = smooth(m / 0.3);
    if (mood === 'celebrate') {
      let c;
      if (caught && v % 2) c = jumps(m, KEEPER_POSES.hold, { count: 3, height: 0.2 });      // salta abrazado a la pelota
      else if (caught) { const pump = m < 0.45 ? 0 : 1; c = { pose: blendPose(KEEPER_POSES.hold, KEEPER_POSES.holdUp, smooth((m - 0.1) / 0.35)), lift: pump * Math.max(0, Math.sin((m - 0.45) * 6)) * 0.1 * clamp01((2.4 - m) / 0.5) }; }
      else c = KEEPER_JOY[v % KEEPER_JOY.length](m);
      pose = blendPose(pose, at(c.pose, x), ease); lift = c.lift * ease; expr = 'joy';
    } else { pose = blendPose(pose, at(LAMENTS[v === 2 ? 1 : v % LAMENTS.length](m, clock), x), ease); expr = 'sad'; }
  } else if (mood === 'celebrate') expr = 'joy';
  return { pose, expr, stretch: plan.dive && t < plan.fall + 0.5 ? 1 : 0, lift, x, standing: t > plan.up };
}
const shiftUp = (pose, dy) => Object.fromEntries(Object.entries(pose).map(([k, [x, y]]) => [k, k === 'haR' || k === 'elR' ? [x, y + dy * (k === 'haR' ? 1.6 : 1)] : [x, y]]));

/** Pose → articulaciones del mundo ({ x, y }) para dibujar. */
export const jointsOf = (pose, lift = 0) => Object.fromEntries(Object.entries(pose).map(([k, [x, y]]) => [k, { x, y: y + lift }]));
