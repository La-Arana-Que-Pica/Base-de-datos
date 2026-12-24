/**
 * Mezcla de poses por ángulos: cada hueso gira y conserva su largo, así un brazo que sube describe un arco en vez de
 * encogerse. Es la base de todas las transiciones (pateador, arquero y festejos): ninguna pose se cambia de golpe.
 */
export const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
export const clamp01 = (t) => Math.max(0, Math.min(1, t));

const FIXED = ['hiL', 'hiR', 'shL', 'shR'];
const BONES = [['neck', 'hip'], ['head', 'neck'], ['knL', 'hiL'], ['ftL', 'knL'], ['knR', 'hiR'], ['ftR', 'knR'], ['elL', 'shL'], ['haL', 'elL'], ['elR', 'shR'], ['haR', 'elR']];
const PARENT = { hiL: 'hip', hiR: 'hip', shL: 'neck', shR: 'neck' };
const ORDER = ['neck', 'head', 'hiL', 'hiR', 'shL', 'shR', 'knL', 'ftL', 'knR', 'ftR', 'elL', 'haL', 'elR', 'haR'];
const parentOf = { ...Object.fromEntries(BONES), ...PARENT };

export function blendPose(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out = { hip: [a.hip[0] + (b.hip[0] - a.hip[0]) * t, a.hip[1] + (b.hip[1] - a.hip[1]) * t] };
  for (const k of ORDER) {
    const p = parentOf[k], ax = a[k][0] - a[p][0], ay = a[k][1] - a[p][1], bx = b[k][0] - b[p][0], by = b[k][1] - b[p][1];
    if (FIXED.includes(k)) {
      out[k] = [out[p][0] + ax + (bx - ax) * t, out[p][1] + ay + (by - ay) * t];
      continue;
    }
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), A = Math.atan2(ay, ax);
    let d = Math.atan2(by, bx) - A;
    if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
    const l = la + (lb - la) * t, w = A + d * t;
    out[k] = [out[p][0] + Math.cos(w) * l, out[p][1] + Math.sin(w) * l];
  }
  return out;
}

export const shiftPose = (pose, dx, dy = 0) => Object.fromEntries(Object.entries(pose).map(([k, [x, y]]) => [k, [x + dx, y + dy]]));
export function mirrorPose(pose) {
  const out = {};
  for (const [k, [x, y]] of Object.entries(pose)) out[k.endsWith('L') ? `${k.slice(0, -1)}R` : k.endsWith('R') ? `${k.slice(0, -1)}L` : k] = [-x, y];
  return out;
}
/** Giro sobre su eje: aplasta la pose a lo ancho (1 de frente, 0 de perfil). */
export const turnPose = (pose, k) => { const c = pose.hip[0]; return Object.fromEntries(Object.entries(pose).map(([n, [x, y]]) => [n, [c + (x - c) * k, y]])); };
/** Mitad de arriba de una pose con las piernas de otra (correr con los brazos abiertos, por ejemplo). */
export function mergeLegs(upper, legs) {
  const dx = legs.hip[0] - upper.hip[0], dy = legs.hip[1] - upper.hip[1], out = {};
  for (const k of Object.keys(legs)) out[k] = /^(ft|kn|hi)/.test(k) ? legs[k] : [upper[k][0] + dx, upper[k][1] + dy];
  return out;
}
