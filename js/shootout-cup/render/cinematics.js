/**
 * Escenas breves con los once que jugaron: abrazo al héroe de la tanda, la tristeza del rival, la eliminación y la copa.
 * Usan los mismos personajes, camisetas y estadio del partido: no hay videos ni recursos aparte.
 *
 * Una escena es { duration, hides, noGoal, tint, frame(t, cam) → { actors, zoom, cup } }. Un actor es
 * { player, kit, number, gk, pose, x, z, lift, view: 'front' | 'back', expr }. El juego marca el tiempo (game.js).
 *
 * Cada momento tiene variantes de la misma duración (`variant`: posiciones, gestos y cámara). Las elige render/variety.js;
 * agregar una es sumar su nombre a la lista y su caso acá. Nunca se agregan escenas: varía cómo se ven las que hay.
 */
import { LAMENTS, POSES, idlePose, runLift, runPose } from './animations.js';
import { blendPose, clamp01, mirrorPose, smooth, turnPose } from './pose.js';

const RUN = 6.2;                              // m/s de los compañeros
const flipX = (pose, x) => (x > 0 ? mirrorPose(pose) : pose);

/** Encuadre: distancia y zoom para que entren `half` metros a cada lado, en horizontal o en vertical. */
export function framing(cam, half, { k = 1.15, tall = 2.3 } = {}) {
  const need = Math.min(0.46 * cam.W / half, 0.62 * cam.H / tall) / k;
  return { z: Math.max(-4, Math.min(12.6, cam.camZ - cam.f / need)), k };
}
/** Zoom centrado en un punto del campo, sin mostrar nunca fuera del estadio dibujado. */
export function zoomAt(cam, x, y, z, k) {
  const p = cam.project(x, y, z), hw = cam.W / 2 / k, hh = cam.H / 2 / k;
  return { k, x: Math.max(hw, Math.min(cam.W - hw, p.x)), y: Math.max(hh, Math.min(cam.H - hh, p.y - cam.H * 0.05 / k)) };
}

/** Media vuelta: se angosta, cambia de vista a mitad de camino y se abre. */
function turning(pose, t, from, to) {
  if (from === to || t >= 1) return { pose, view: to };
  if (t <= 0) return { pose, view: from };
  return { pose: turnPose(pose, Math.max(0.16, Math.abs(Math.cos(Math.PI * t)))), view: t < 0.5 ? from : to };
}

/** Corre desde `a` hasta `b` y queda en `rest(t)`. Mira hacia donde corre y termina en `view`. */
function runner(a, b, start, rest, view, cadence = 1.95) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), time = d / RUN, moving = b.z < a.z ? 'back' : 'front';
  return (t) => {
    const k = t - start;
    if (k < 0) return null;
    if (k < time) {
      const e = k / time, s = e < 0.75 ? e * 1.08 : 0.81 + (1 - (1 - (e - 0.75) / 0.25) ** 2) * 0.19, ph = k * cadence;
      const stop = smooth((e - 0.86) / 0.14);
      return { x: a.x + (b.x - a.x) * s, z: a.z + (b.z - a.z) * s, pose: blendPose(runPose(ph), rest(0).pose, stop), lift: runLift(ph) * (1 - stop), view: moving };
    }
    const r = rest(k - time), turn = turning(r.pose, (k - time) / 0.34, moving, view);
    return { x: b.x, z: b.z, pose: turn.pose, lift: r.lift || 0, view: turn.view };
  };
}

const hop = (t, phase = 0, h = 0.15) => Math.max(0, Math.sin(t * 9.2 + phase)) * h;
/** Un compañero a cada lado: los de la izquierda se inclinan hacia el centro (espejo de los de la derecha). */
const inward = (pose, x) => (x > 0 ? mirrorPose(pose) : pose);

/**
 * Abrazos. `spots`: lugares alrededor del héroe [x, z, vista final]; los primeros van a los que llegan antes.
 * `solo`: también sirve cuando nadie es el héroe (el rival la erró) y no hay que abrir el centro.
 */
export const HUGS = {
  // Se le tiran encima en ronda y saltan.
  ronda: {
    spots: [[-0.62, -0.12, 'front'], [0.62, -0.12, 'front'], [-1.12, 0.42, 'back'], [1.12, 0.42, 'back'], [-0.32, -0.62, 'front'], [0.34, -0.66, 'front'], [-1.0, -0.7, 'front'], [1.02, -0.72, 'front'], [0.02, -1.15, 'front'], [-1.55, -0.15, 'front'], [1.56, -0.2, 'front']],
  },
  // Dos lo suben en andas y los demás saltan alrededor.
  andas: {
    spots: [[-0.33, -0.06, 'front'], [0.33, -0.06, 'front'], [-1.02, 0.1, 'front'], [1.02, 0.1, 'front'], [-0.72, -0.62, 'front'], [0.74, -0.64, 'front'], [-1.5, 0.45, 'back'], [1.5, 0.45, 'back'], [-1.42, -0.6, 'front'], [1.44, -0.62, 'front'], [0.02, -1.1, 'front']], tall: 2.7,
  },
  // Todos en fila, brazos sobre los hombros, saltando al mismo tiempo.
  fila: {
    spots: [[-0.64, 0, 'front'], [0.64, 0, 'front'], [-1.27, 0.03, 'front'], [1.27, 0.03, 'front'], [-1.9, 0.08, 'front'], [1.9, 0.08, 'front'], [-0.34, -0.62, 'front'], [0.34, -0.62, 'front'], [-1.0, -0.6, 'front'], [1.0, -0.6, 'front'], [1.62, -0.55, 'front']], solo: true, half: 2.5,
  },
  // El héroe se deja caer de rodillas y se le vienen encima.
  piso: {
    spots: [[-0.52, 0.02, 'front'], [0.54, 0.02, 'front'], [-0.36, -0.42, 'front'], [0.4, -0.44, 'front'], [-1.05, -0.3, 'front'], [1.08, -0.3, 'front'], [0.02, -0.72, 'front'], [-0.78, -0.86, 'front'], [0.8, -0.88, 'front'], [-1.6, 0.1, 'front'], [1.62, 0.08, 'front']],
  },
  // Sale corriendo hacia el costado con los brazos abiertos y lo persiguen hasta alcanzarlo.
  corrida: {
    spots: [[0.62, -0.1, 'front'], [-0.62, -0.1, 'front'], [1.15, 0.3, 'back'], [-1.12, -0.3, 'front'], [0.32, -0.62, 'front'], [-0.34, -0.64, 'front'], [1.6, -0.25, 'front'], [-1.62, 0.12, 'front'], [0.98, -0.74, 'front'], [-1.02, -0.86, 'front'], [0.0, -1.15, 'front']],
  },
  // Sin héroe: tres grupos que se abrazan por separado.
  grupos: {
    spots: [[-0.32, 0.12, 'front'], [0.32, 0.12, 'front'], [-1.72, -0.3, 'front'], [-1.1, -0.34, 'front'], [1.1, -0.3, 'front'], [1.72, -0.34, 'front'], [0.0, -0.75, 'front'], [-1.45, 0.62, 'front'], [1.45, 0.6, 'front'], [-0.72, -0.95, 'front'], [0.76, -0.98, 'front']], solo: true, half: 2.5,
  },
};

/** Qué hace un compañero cuando llega, según el abrazo: (segundos desde que llegó, segundos de la escena) → { pose, lift }. */
function mateRest(style, i, [rx], hero) {
  const cheer = i % 3 === 0 ? POSES.hugFist : i % 3 === 1 ? POSES.hug : POSES.celebrate;
  const party = (t) => ({ pose: blendPose(flipX(cheer, rx), i % 3 === 1 ? POSES.hug : flipX(POSES.hugFist, rx), smooth(Math.sin(t * 2 + i))), lift: hop(t, hero ? i * 0.5 : 0) * smooth(t / 0.4) });
  if (style === 'andas' && i < 2) return (t, clock) => ({ pose: blendPose(inward(POSES.hugFist, rx), blendPose(inward(POSES.carry, rx), POSES.squat, 0.35 * Math.sin(Math.PI * clamp01((clock - 1.5) / 0.6))), smooth((clock - 1.35) / 0.3)), lift: 0 });
  if (style === 'fila') return (t, clock) => { const edge = Math.abs(rx) > 1.5; return { pose: blendPose(POSES.hug, edge ? flipX(POSES.hugFist, rx) : POSES.hug, smooth(t / 0.3)), lift: hop(clock, 0, 0.17) * smooth((t - 0.15) / 0.4) }; };
  if (style === 'piso' && i < 6) return (t) => ({ pose: blendPose(inward(POSES.huddle, rx), inward(POSES.hugFist, rx), 0.16 + 0.14 * Math.sin(t * 3 + i)), lift: 0 });
  if (style === 'grupos') {
    if (i > 6) return (t) => ({ pose: blendPose(POSES.celebrate, i % 2 ? POSES.sky : POSES.open, smooth(Math.sin(t * 2.6 + i) * 0.5 + 0.5)), lift: hop(t, i) * smooth(t / 0.4) });
    return (t) => ({ pose: blendPose(inward(POSES.hugFist, i % 2 ? 1 : -1), POSES.hug, smooth(Math.sin(t * 2.2 + (i >> 1)) * 0.5 + 0.5)), lift: hop(t, (i >> 1) * 1.6) * smooth(t / 0.4) });
  }
  return party;
}

/**
 * Los compañeros corren hacia el héroe (`hero`: { x, z, view, pose, player, gk… }) y lo abrazan.
 * Sin héroe (el rival la erró), todos corren a juntarse: nadie se lleva un mérito ajeno.
 * `hero.from`: de dónde viene corriendo si el abrazo es en otro lado.
 */
export function hugScene({ mates, hero = null, center, beaten = null, variant = 'ronda' }) {
  const style = HUGS[variant] ? variant : 'ronda', def = HUGS[style], ringed = !hero && !def.solo;
  const C = center, list = mates.map((m, i) => {
    const spot = ringed ? ring(i, mates.length) : def.spots[i % def.spots.length], [rx, rz, view] = spot;
    const b = { x: C.x + rx, z: C.z + rz };
    // Entran desde la mitad de la cancha, detrás de la cámara; el arquero, desde su arco.
    const side = i % 2 ? 1 : -1, a = m.start || { x: C.x + side * (3.4 + (i % 5) * 0.55), z: Math.min(15.4, C.z + 5.2 + (i % 4) * 0.55) };
    const start = (m.start ? 0.05 : 0.1) + i * 0.07, arrive = start + Math.hypot(b.x - a.x, b.z - a.z) / RUN, rest = mateRest(style, i, spot, !!hero);
    return { ...m, move: runner(a, b, start, (t) => rest(t, t + arrive), view) };
  });
  const far = hero && hero.from ? Math.hypot(hero.from.x - C.x, hero.from.z - C.z) / 5 : 0;
  // Cómo festeja el héroe `k` segundos después de quedarse en su lugar.
  const up = 1.55, joy = (k, t) => {
    const base = { pose: blendPose(POSES.celebrate, POSES.celebrateFist, smooth(Math.sin(k * 3) * 0.5 + 0.5)), lift: hop(k, 1.2) };
    if (style === 'andas') { const w = smooth((t - up) / 0.5), sit = blendPose(POSES.ride, { ...POSES.ride, elR: [0.29, 1.73], haR: [0.31, 2.0] }, smooth(Math.sin(t * 3.4) * 0.5 + 0.5)); return { pose: blendPose(base.pose, sit, w), lift: base.lift * (1 - smooth((t - up + 0.3) / 0.25)) + 0.53 * w + Math.sin(t * 5.6) * 0.018 * w }; }
    if (style === 'fila') return { pose: blendPose(base.pose, POSES.hug, smooth((k - 0.55) / 0.35)), lift: blend(base.lift, hop(t, 0, 0.17), smooth((k - 0.55) / 0.35)) };
    if (style === 'piso') { const w = smooth(k / 0.4); return { pose: blendPose(blendPose(base.pose, POSES.squat, smooth(k / 0.2)), shake(POSES.slide, t), smooth((k - 0.16) / 0.3)), lift: base.lift * (1 - w) }; }
    return base;
  };
  return {
    variant: style, duration: hero && far > 0.4 ? 5.2 : 4.7,
    frame(t, cam) {
      const actors = [];
      if (hero) {
        const base = { ...hero, x: C.x, z: C.z, expr: 'joy' };
        if (far > 0.1) {                    // corre a encontrarse con los suyos
          const s = clamp01(t / far), e = smooth(s) * 0.4 + s * 0.6, j = joy(Math.max(0, t - far), t);
          const run = t < far ? { pose: blendPose(hero.pose, blendPose(runPose(t * 2), POSES.celebratePlane, 0.25), smooth(t / 0.25)), lift: runLift(t * 2) } : { pose: blendPose(runPose(far * 2), j.pose, smooth((t - far) / 0.25)), lift: j.lift * smooth((t - far) / 0.3) };
          const turn = turning(run.pose, t / 0.34, hero.view || 'front', 'front');
          actors.push({ ...base, x: hero.from.x + (C.x - hero.from.x) * e, z: hero.from.z + (C.z - hero.from.z) * e, lift: run.lift, ...turn });
        } else {
          const j = joy(t, t), turn = turning(blendPose(hero.pose, j.pose, smooth(t / 0.4)), (t - 0.15) / 0.36, hero.view || 'back', 'front');
          actors.push({ ...base, lift: j.lift * smooth((t - 0.3) / 0.4) + (hero.lift || 0) * (1 - smooth(t / 0.2)), pose: turn.pose, view: turn.view });
        }
      }
      if (beaten) {                         // el que falló se aparta caminando, sin tapar el festejo ajeno
        const side = C.x >= beaten.x ? -1 : 1, w = Math.max(0, t - 0.25), gone = 3.6, x = Math.min(gone, w * w * 0.7 + w * 0.7);
        const walk = blendPose(beaten.pose, blendPose(POSES.watch, runPose(w * 1.15), 0.5), smooth(t / 0.6));
        if (x < gone) actors.push({ ...beaten, x: beaten.x + side * x, z: beaten.z - x * 0.1, pose: walk, lift: 0, view: 'back' });
      }
      for (const m of list) { const s = m.move(t); if (s) actors.push({ ...m, ...s, expr: 'joy' }); }
      // La cámara siempre parte del encuadre del partido (la escena es continua) y cambia cómo se acerca.
      const near = framing(cam, def.half || 2.35, { tall: def.tall || 2.3 }), close = Math.max(0.12, Math.min(0.95, cam.depth(C.z) / cam.depth(near.z) * near.k - 1));
      const late = style === 'corrida' || style === 'piso', k = 1 + smooth((t - (late ? 0.7 : 0)) / (late ? 1.7 : 1.5)) * close + Math.max(0, t - 2.4) * (style === 'piso' ? 0.035 : style === 'fila' ? -0.02 : 0.008);
      const drift = style === 'andas' ? 0.28 * smooth((t - 1.6) / 3) : style === 'grupos' ? 0.8 * (smooth((t - 1.4) / 3) - 0.5) * smooth(t / 1.4) : 0;
      return { actors, zoom: zoomAt(cam, C.x * smooth(t / 1.1) + drift, style === 'andas' ? 1.25 : style === 'piso' ? 0.85 : 1, C.z, Math.max(1, k)) };
    },
  };
}
const blend = (a, b, t) => a + (b - a) * t;
const shake = (pose, t) => Object.fromEntries(Object.entries(pose).map(([k, [x, y]]) => [k, /^(ha|el)/.test(k) ? [x, y + Math.sin(t * 8) * 0.03] : [x, y]]));
function ring(i, n) {
  const a = Math.PI / 2 + (i + 0.5) / n * Math.PI * 2, z = Math.sin(a) * 0.8;
  return [Math.cos(a) * 1.45, z, z > 0.25 ? 'back' : 'front'];
}

/** Papeles de los que perdieron: pose(t, reloj). Alguien consuela, otro se arrodilla, otro se sienta. */
const SAD = {
  hands: (t, c) => LAMENTS[0](t, c), hips: (t, c) => LAMENTS[1](t, c), kneel: () => POSES.lamentKneel, bent: (t, c) => LAMENTS[3](t % 5.2, c),
  sit: (t) => ({ ...POSES.sit, head: [Math.sin(t * 1.3) * 0.02, POSES.sit.head[1] - 0.02] }), console: (t, c) => idlePose(POSES.console, c), low: (t, c) => ({ ...idlePose(POSES.watch, c), head: [0, 1.555] }),
  why: (t, c) => LAMENTS[5](t % 6, c), crouch: (t) => LAMENTS[6](t + 2), face: (t, c) => LAMENTS[7](t + 1, c),
  // En fila, abrazados, con la cabeza baja.
  row: (t, c) => { const p = idlePose(POSES.hug, c * 0.7); return { ...p, head: [p.head[0], p.head[1] - 0.05] }; },
};
/** Ubicaciones [x, z, papel, espejo?]. `few`: el que perdió la tanda; `all`: el equipo eliminado o subcampeón. */
export const SADS = {
  few: {
    disperso: { cam: 'push', spots: [[-2.0, 0.55, 'sit'], [-0.98, 0.1, 'console'], [-0.32, 0.0, 'hips'], [0.62, -0.15, 'hands'], [1.62, 0.5, 'kneel'], [-1.75, -0.75, 'low'], [1.45, -0.8, 'bent']] },
    fila: { cam: 'pan', spots: [[-1.92, 0, 'row'], [-1.28, 0.02, 'row'], [-0.64, 0, 'row'], [0, 0.02, 'row'], [0.64, 0, 'row'], [1.28, 0.02, 'row'], [1.92, 0, 'row']] },
    solos: { cam: 'pull', spots: [[-1.7, 0.4, 'crouch'], [-0.7, -0.5, 'why'], [0.25, 0.7, 'kneel'], [1.05, -0.2, 'face'], [1.95, 0.35, 'sit'], [-2.3, -0.8, 'hips'], [2.2, -0.9, 'low']] },
    consuelo: { cam: 'push', spots: [[-0.36, 0.55, 'console'], [0.28, 0.6, 'face'], [-1.75, 0.2, 'hands'], [1.65, 0.25, 'crouch'], [-1.1, -0.7, 'low'], [1.0, -0.75, 'hips'], [2.35, -0.4, 'bent']] },
  },
  all: {
    disperso: { cam: 'push', spots: [[-2.55, -0.35, 'hips'], [-1.72, 0.05, 'console'], [-1.08, -0.02, 'low'], [-0.42, -0.45, 'hands'], [0.36, -0.4, 'bent'], [1.1, 0.02, 'hips'], [1.75, 0.06, 'console', 1], [2.6, -0.3, 'hands'], [-2.1, 0.95, 'kneel'], [0.0, 0.8, 'sit'], [2.05, 1.0, 'sit']] },
    fila: { cam: 'pan', spots: [[-2.24, 0, 'row'], [-1.6, 0.02, 'row'], [-0.96, 0, 'row'], [-0.32, 0.02, 'row'], [0.32, 0, 'row'], [0.96, 0.02, 'row'], [1.6, 0, 'row'], [2.24, 0.02, 'row'], [-1.5, 0.95, 'sit'], [0.1, 1.0, 'kneel'], [1.55, 0.95, 'crouch']] },
    solos: { cam: 'pull', spots: [[-2.3, 0.35, 'sit'], [-1.85, -0.6, 'why'], [-1.25, 0.75, 'kneel'], [-0.7, -0.3, 'face'], [0.05, 0.55, 'crouch'], [0.6, -0.7, 'hips'], [1.25, 0.1, 'hands'], [1.8, 0.95, 'sit'], [2.35, -0.35, 'bent'], [-0.1, -1.1, 'low'], [1.75, -1.1, 'low']] },
    consuelo: { cam: 'push', spots: [[-0.36, 0.7, 'console'], [0.28, 0.75, 'face'], [-1.95, 0.35, 'console'], [-1.3, 0.4, 'crouch'], [1.35, 0.35, 'hands'], [1.95, 0.4, 'console', 1], [-0.95, -0.55, 'hips'], [0.9, -0.5, 'low'], [0.0, -0.75, 'why'], [-2.6, -0.5, 'low'], [2.6, -0.45, 'bent']] },
  },
};

export function sadScene({ team, all = false, variant = 'disperso' }) {
  const set = all ? SADS.all : SADS.few, name = set[variant] ? variant : 'disperso', { spots, cam: move } = set[name];
  const cast = spots.map(([x, z, role, mirror], i) => ({ ...team[i % team.length], x, dz: z, role, mirror })).slice(0, team.length), duration = all ? 5.4 : 3;
  return {
    variant: name, duration, noGoal: true, tint: 'rgba(9,18,38,.34)',
    frame(t, cam) {
      const f = framing(cam, all ? 3.15 : 2.6), run = Math.min(1.4, t / duration);
      const actors = cast.map((a, i) => {
        const pose = SAD[a.role](t + 0.6, t + i * 1.7);
        return { ...a, z: f.z + a.dz, pose: a.mirror ? mirrorPose(pose) : pose, lift: 0, view: 'front', expr: 'sad' };
      });
      // Acercamiento, paneo por la fila o plano que se abre.
      const k = move === 'pull' ? f.k * (1.2 - 0.18 * smooth(run)) : move === 'pan' ? f.k * 1.06 : f.k + t * 0.018;
      return { actors, zoom: zoomAt(cam, move === 'pan' ? (run - 0.5) * 0.9 : 0, all ? 0.95 : 1, f.z, k) };
    },
  };
}

/** Lugares de los compañeros en la copa. `low`: rodilla al piso. */
export const CUPS = {
  // El capitán al frente, los demás abrazados detrás.
  frente: { spots: [[-0.72, 0.5], [0.72, 0.5], [-1.45, 0.42], [1.45, 0.42], [-0.38, -0.32], [0.4, -0.3], [-1.12, -0.36], [1.14, -0.34], [-1.95, -0.3], [1.96, -0.28]], half: 2.7, tall: 2.9 },
  // Dos lo llevan en andas y levanta la copa desde arriba.
  andas: { spots: [[-0.34, 0.92], [0.34, 0.92], [-1.0, 0.7], [1.0, 0.7], [-1.62, 0.5], [1.62, 0.5], [-0.72, -0.1], [0.74, -0.12], [-1.36, -0.2], [1.38, -0.22]], half: 2.9, tall: 3.5, k: 1.5 },
  // La levanta el capitán y se la pasa a la figura de la tanda, que la vuelve a levantar.
  relevo: { spots: [[-1.02, 0.55], [1.02, 0.55], [-1.68, 0.45], [1.68, 0.45], [0, -0.1], [-0.68, -0.25], [0.7, -0.27], [-1.35, -0.35], [1.37, -0.33]], half: 2.6, tall: 2.9 },
  // Foto de campeones: una fila con la rodilla en el piso y otra de pie.
  foto: { spots: [[-0.62, 1.15, 1], [0.62, 1.15, 1], [-1.3, 1.1, 1], [1.3, 1.1, 1], [-0.66, 0.05], [0.66, 0.05], [-1.3, 0], [1.3, 0], [-1.94, 0], [1.94, 0]], half: 2.5, tall: 2.8 },
};

/** Campeones: el equipo reunido, alguien levanta la copa y todos festejan. `star`: la figura de la tanda. */
export function cupScene({ team, star = null, variant = 'frente' }) {
  const captain = team.reduce((best, a) => (!a.gk && (a.player.overall || 0) > (best?.player.overall || 0) ? a : best), null) || team[0];
  const second = team.find(a => a.player === star && a !== captain) || team.find(a => a !== captain);
  const name = CUPS[variant] && (variant !== 'relevo' || second) ? variant : 'frente', def = CUPS[name], relay = name === 'relevo';
  const others = team.filter(a => a !== captain && !(relay && a === second)), LIFT = 1.5, PASS = 3.7;
  return {
    variant: name, duration: 8.2, noGoal: true, lift: LIFT, beams: true,
    frame(t, cam) {
      const f = framing(cam, def.half, { tall: def.tall, k: def.k }), k = Math.max(0, t - LIFT - 0.3), party = smooth(k / 0.4);
      const actors = others.map((a, i) => {
        const [x, z, kneeling] = def.spots[i % def.spots.length], edge = Math.abs(x) > 1.8, at = { ...a, x, z: f.z + z, view: 'front', expr: 'joy' };
        if (kneeling) { const w = smooth(Math.sin(k * 3.1 + i) * 0.5 + 0.5) * party; return { ...at, pose: blendPose(flipX(KNEE, x), flipX(POSES.kneelFist, x), Math.max(party * 0.55, w)), lift: 0 }; }
        if (name === 'andas' && i < 2) return { ...at, pose: shakeUp(inward(POSES.carry, x), Math.sin(t * 4) * 0.012), lift: 0 };
        const low = idlePose(edge ? flipX(POSES.hugFist, x) : POSES.hug, t * 1.5 + i);   // los de las puntas, puño en alto
        const cheer = i % 3 === 0 ? POSES.celebrate : i % 3 === 1 ? flipX(POSES.hugFist, x) : POSES.celebrateFist;
        const swing = blendPose(cheer, i % 2 ? POSES.celebrate : flipX(POSES.hugFist, x), smooth(Math.sin(k * 2.4 + i) * 0.5 + 0.5));
        // En la foto saltan todos juntos; en el resto, cada uno a su tiempo.
        return { ...at, pose: blendPose(low, swing, party), lift: hop(k, name === 'foto' ? 0 : i * 0.7, 0.19) * party };
      });
      const up = smooth((t - LIFT) / 0.42), pump = Math.max(0, Math.sin(k * 5.2)) * 0.5 * party * clamp01((5 - k) / 1);
      const raise = (w) => blendPose(blendPose(POSES.cupLow, POSES.squat, smooth((t - LIFT + 0.45) / 0.4) * (1 - up) * 0.35), POSES.cupHigh, w);
      if (relay) {
        // El capitán la baja, se la acerca al compañero y éste la levanta.
        const down = smooth((t - PASS + 0.75) / 0.5), again = smooth((t - PASS - 0.35) / 0.42), given = t >= PASS, free = smooth((t - PASS - 0.1) / 0.45);
        const reach = (pose, dx, w) => ({ ...pose, elL: [pose.elL[0] + dx * 0.4 * w, pose.elL[1]], elR: [pose.elR[0] + dx * 0.4 * w, pose.elR[1]], haL: [pose.haL[0] + dx * w, pose.haL[1]], haR: [pose.haR[0] + dx * w, pose.haR[1]] });
        const near = smooth((t - PASS + 0.35) / 0.3), away = smooth((t - PASS - 0.06) / 0.3), k2 = Math.max(0, t - PASS - 0.75);
        const first = blendPose(reach(raise(up * (1 - down)), 0.3, near), blendPose(POSES.celebrate, flipX(POSES.hugFist, -1), smooth(Math.sin(k * 2.2) * 0.5 + 0.5)), free);
        const next = blendPose(blendPose(flipX(POSES.hugFist, 1), POSES.cupLow, smooth((t - PASS + 0.8) / 0.4)), POSES.cupLow, smooth((t - PASS + 0.8) / 0.4));
        const other = again > 0 ? blendPose(POSES.cupLow, POSES.cupHigh, again) : reach(next, -0.3, near * (1 - away));
        actors.push({ ...captain, x: -0.32, z: f.z + 1, pose: first, lift: given ? hop(k2, 0, 0.16) * smooth(k2 / 0.4) : pump * 0.24 * (1 - down), view: 'front', expr: 'joy', cup: !given });
        actors.push({ ...second, x: 0.32, z: f.z + 1.02, pose: other, lift: Math.max(0, Math.sin(k2 * 5.2)) * 0.12 * smooth(k2 / 0.4) * clamp01((3.2 - k2) / 1), view: 'front', expr: 'joy', cup: given });
      } else if (name === 'andas') {
        const legs = (pose) => ({ ...POSES.ride, ...Object.fromEntries(['elL', 'elR', 'haL', 'haR', 'head', 'neck', 'shL', 'shR'].map(n => [n, [pose[n][0], pose[n][1] + (POSES.ride.neck[1] - pose.neck[1])]])) });
        actors.push({ ...captain, x: 0, z: f.z + 1, pose: blendPose(legs(POSES.cupLow), legs(POSES.cupHigh), up), lift: 0.53 + Math.sin(t * 4) * 0.012 + pump * 0.06, view: 'front', expr: 'joy', cup: true });
      } else actors.push({ ...captain, x: 0, z: f.z + (name === 'foto' ? 0.6 : 1), pose: raise(up), lift: pump * 0.24, view: 'front', expr: 'joy', cup: true });
      // Cámara: acercamiento lento, plano que se abre desde la copa o paneo hacia el que la recibe.
      const open = smooth(t / 3.2), zoom = name === 'foto' ? f.k * (1.4 - 0.36 * open) : name === 'andas' ? f.k * (1 + 0.05 * smooth((t - 1) / 5)) : f.k + smooth(t / 6) * 0.06;
      const x = relay ? -0.25 + 0.5 * smooth((t - PASS + 0.4) / 1.2) : name === 'andas' ? 0.3 * Math.sin(t * 0.5) : 0;
      return { actors, zoom: zoomAt(cam, x, name === 'andas' ? 2.3 : 1.25, f.z, zoom), beams: party };
    },
  };
}
const KNEE = { ...POSES.kneelFist, elR: [0.33, 0.78], haR: [0.22, 0.56] };
const shakeUp = (pose, dy) => Object.fromEntries(Object.entries(pose).map(([k, [x, y]]) => [k, /^(ha|el|sh|ne|he)/.test(k) ? [x, y + dy] : [x, y]]));

/** Copa genérica facetada (0,46 m de alto), con las asas a la altura de las manos. */
export function drawCup(ctx, x, y, s) {
  const G = { a: '#fff2b8', b: '#f7cf58', c: '#dba12c', d: '#a86d1a', e: '#5b3a14' };
  const f = (colour, ...pts) => { ctx.fillStyle = ctx.strokeStyle = colour; ctx.lineWidth = 0.6; ctx.beginPath(); pts.forEach(([a, b], i) => ctx[i ? 'lineTo' : 'moveTo'](x + a * s, y - b * s)); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  for (const l of [-1, 1]) {                 // asas
    f(l < 0 ? G.b : G.d, [l * 0.11, 0.17], [l * 0.2, 0.17], [l * 0.21, 0.06], [l * 0.09, -0.06], [l * 0.085, -0.025], [l * 0.17, 0.065], [l * 0.165, 0.135], [l * 0.11, 0.135]);
  }
  f(G.b, [-0.125, 0.22], [-0.04, 0.22], [-0.035, -0.09], [-0.085, -0.02]);
  f(G.a, [-0.04, 0.22], [0.035, 0.22], [0.02, -0.09], [-0.035, -0.09]);
  f(G.c, [0.035, 0.22], [0.09, 0.22], [0.05, -0.05], [0.02, -0.09]);
  f(G.d, [0.09, 0.22], [0.125, 0.22], [0.085, -0.02], [0.05, -0.05]);
  f(G.e, [-0.125, 0.22], [0, 0.245], [0.125, 0.22], [0, 0.2]);
  f(G.c, [-0.03, -0.085], [0.03, -0.085], [0.02, -0.15], [-0.02, -0.15]);
  f(G.a, [-0.03, -0.085], [-0.005, -0.085], [-0.008, -0.15], [-0.02, -0.15]);
  f(G.b, [-0.06, -0.15], [0, -0.15], [0.01, -0.18], [-0.075, -0.18]);
  f(G.d, [0, -0.15], [0.06, -0.15], [0.075, -0.18], [0.01, -0.18]);
  f('#232b38', [-0.085, -0.18], [0.085, -0.18], [0.095, -0.24], [-0.095, -0.24]);
  f('#12b5a6', [-0.05, -0.198], [0.05, -0.198], [0.052, -0.222], [-0.052, -0.222]);
}

/** Dibuja un actor con el estilo de personajes elegido. */
export function drawActor(ctx, cam, chars, a) {
  if (a.view === 'back') chars.drawKicker(ctx, cam, { frame: { pose: a.pose, x: a.x, z: a.z, lift: a.lift || 0 }, player: a.player, kit: a.kit, number: a.number });
  else {
    const hs = Math.max(0.9, Math.min(1.1, (a.player?.height || 180) / 180));
    const joints = Object.fromEntries(Object.entries(a.pose).map(([k, [x, y]]) => [k, { x: a.x + x * hs, y: (y + (a.lift || 0)) * hs }]));
    chars.drawKeeper(ctx, cam, { joints, z: a.z, scale: hs, player: a.player, kit: a.kit, number: a.number, gloveColor: a.gk ? undefined : null, long: !!a.gk, expr: a.expr || 'focus' });
    if (a.cup) {                             // en alto la sostiene por la base: no le tapa la cara
      const hand = (joints.haL.y + joints.haR.y) / 2, p = cam.project((joints.haL.x + joints.haR.x) / 2, hand + 0.2 * smooth((hand - 1.25) / 0.7), a.z);
      drawCup(ctx, p.x, p.y, cam.scaleAt(a.z) * 1.25);
    }
  }
}
