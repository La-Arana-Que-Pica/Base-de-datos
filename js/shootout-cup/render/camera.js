/**
 * Cámara 2.5D detrás del pateador. Proyección en perspectiva simple (sin rotación):
 *   sx = W/2 + f·(x − camX)/d,   sy = horizon + f·(camY − y)/d,   d = camZ − z
 * El encuadre se adapta al formato: en vertical (celulares) el arco ocupa más ancho y
 * queda espacio abajo para las barras.
 */
import { GOAL, KEEPER } from '../core/config.js';

export const LOGICAL_WIDTH = 960;

export function createCamera(W, H) {
  const camZ = 19.5;
  const aspect = W / H;
  // En vertical la cámara sube: se ve más césped y la tribuna ocupa menos pantalla.
  const camY = aspect < 0.8 ? 3.2 : 2.0;
  const goalFrac = aspect >= 1.25 ? 0.5 : aspect >= 0.8 ? 0.62 : 0.76;
  let f = goalFrac * W * camZ / (GOAL.halfWidth * 2);
  f = Math.min(f, 2.1 * H);                   // pantallas muy anchas
  const feetOffset = f * camY / 6.4;          // pies del pateador al iniciar la carrera (z ≈ 12,95)
  const horizon = Math.max(H * 0.12, Math.min(H * (aspect < 0.8 ? 0.46 : 0.4), H * 0.965 - feetOffset));
  const cam = {
    W, H, f, camZ, camY, horizon, portrait: aspect < 0.8,
    depth: (z) => camZ - z,
    scaleAt: (z) => f / (camZ - z),
    project(x, y, z) {
      const d = Math.max(0.05, camZ - z);
      return { x: W / 2 + f * x / d, y: horizon + f * (camY - y) / d, s: f / d };
    },
    /** Pantalla → plano vertical de profundidad z (por defecto, el del arquero). */
    unproject(sx, sy, z = KEEPER.lineZ) {
      const d = camZ - z;
      return { x: (sx - W / 2) * d / f, y: camY - (sy - horizon) * d / f };
    },
  };
  return cam;
}
