/**
 * Tanda Final · constantes físicas y geométricas (metros, segundos).
 * Todo lo ajustable de la jugabilidad vive acá (física) o en difficulty.js (por nivel).
 *
 * Sistema de coordenadas del mundo:
 *   x → lateral (negativo = izquierda vista desde el pateador), 0 = centro del arco
 *   y → altura sobre el césped
 *   z → distancia al plano de la línea de gol (el arco está en z = 0, el punto penal en z = 11)
 */
export const GOAL = Object.freeze({
  halfWidth: 3.66,      // 7,32 m entre postes (medida interna)
  height: 2.44,
  postRadius: 0.06,
  depth: 2.0,           // profundidad de la red
});

export const BALL = Object.freeze({
  radius: 0.11,
  spotZ: 11,
});

export const PHYSICS = Object.freeze({
  gravity: 9.81,
  minSpeed: 11,          // m/s con potencia 0
  baseMaxSpeed: 21,      // + Kicking Power * maxSpeedPerKp
  maxSpeedPerKp: 0.13,   // KP 90 → 32,7 m/s (≈118 km/h). La velocidad crece LINEAL con la potencia…
  powerSafe: 0.82,       // …hasta acá. Desde acá la potencia es «excesiva»: más rápida, pero cuesta precisión
  excessSpeed: 1.6,      // m/s extra al tope de la zona excesiva
  riseAtMax: 0.7,       // elevación (m) de un tiro a potencia máxima…
  riseHeightGain: 1.1,   // …que crece cuanto más alto se apunta (alto + extremo = por arriba)
});

/**
 * Los cuatro niveles de la barra de potencia (0 … 1). Cada uno tiene un costo y un beneficio:
 *   suave     muy precisa, pero el arquero llega si adivina o si reacciona bien
 *   media     equilibrio entre precisión y velocidad
 *   fuerte    exige al arquero; pierde algo de precisión
 *   excesiva  la más rápida: puede ser inatajable o irse al palo, afuera o por arriba
 */
export const POWER_LEVELS = Object.freeze([
  { id: 'soft', label: 'SUAVE', from: 0, to: 0.34, pick: 0.22 },
  { id: 'medium', label: 'MEDIA', from: 0.34, to: 0.6, pick: 0.48 },
  { id: 'strong', label: 'FUERTE', from: 0.6, to: PHYSICS.powerSafe, pick: 0.72 },
  { id: 'excess', label: 'EXCESIVA', from: PHYSICS.powerSafe, to: 1, pick: 0.93 },
]);

export function powerLevel(p) {
  return POWER_LEVELS.find(l => p < l.to) || POWER_LEVELS[POWER_LEVELS.length - 1];
}

/**
 * Precisión del remate (ver shot.js → dispersion y outwardDrift).
 * Desvío estándar = base(calidad) × factorPotencia × factorÁngulo.
 * factorPotencia = 0,6 + powerGain·p² + excessBase + excessGain·extra  (extra = exceso sobre powerSafe, 0…1;
 * los dos últimos sólo en la zona excesiva y divididos por el control de potencia del pateador).
 */
export const PRECISION = Object.freeze({
  baseX: 0.03,           // m de desvío lateral del mejor pateador posible
  skillX: 0.12,          // + por falta de calidad (Place Kicking / Finishing)
  baseY: 0.025,
  skillY: 0.09,
  powerGain: 1.5,
  excessBase: 2.2,       // pasarse ya se paga, aunque sea por poco…
  excessGain: 4.5,       // …y cuanto más arriba, más
  excessLift: 3.4,       // con potencia excesiva la pelota se escapa mucho más hacia arriba que hacia abajo
  excessControl: 0.48,   // cuánto reduce ese costo un pateador con técnica y pegada
  angleGain: 0.6,        // apuntar cerca del palo (u²) amplifica el error lateral
  heightGain: 1.0,       // apuntar alto amplifica el error vertical
  outwardDrift: 0.8,    // m: con potencia excesiva la pelota «se abre» hacia el palo (determinístico)
  pressureGain: 0.3,     // muerte súbita / remate decisivo
});

/** Mapeo de la flecha al arco. Los extremos exceden los postes: hay margen de error real. */
export const AIM = Object.freeze({
  dirRange: 4.3,         // u = ±1 → apunta a x = ±4,3 m (los postes están en ±3,66)
  heightMin: 0.12,
  heightRange: 2.9,      // v = 1 → apunta a y = 3,02 m (el travesaño está en 2,44)
  // Curva de la flecha: valor = (1−k)·s + k·s³ → velocidad 0,9× en el centro y 1,2× en los
  // extremos (k = 0,1). Sin zona muerta; la dificultad real es la velocidad general.
  dirEdgeBoost: 0.1,
  heightEdgeBoost: 0.08,
  arrowLength: 3.4,      // m de la flecha dibujada (sólo indica dirección, no el punto de impacto)
});

export const KEEPER = Object.freeze({
  lineZ: 0.35,           // el arquero ataja un poco por delante de la línea
  readyGloves: { x: 0, y: 1.05 },
  hipHeight: 0.95,
  bodyRadius: 0.27,
  legRadius: 0.16,
  handRadius: 0.34,      // alcance de las manos (se ajusta por Catching y por la velocidad del tiro: keeper.js → saveMargin)
  marginPerSpeed: 0.05,  // cuánto margen se pierde por cada m/s…
  marginMin: 0.55,       // …sin bajar de acá: también se puede atajar el remate más fuerte
  marginMax: 1.5,
  baseSpeed: 6.0,        // m/s de desplazamiento de los guantes…
  speedPerSkill: 1.6,    // …+ calidad del arquero (0-1): 6,0 a 7,6 m/s. Ayuda, no reemplaza al usuario.
  accel: 26,             // m/s²: una estirada al ángulo tarda ≈0,55 s
  anticipation: 0.12,    // s antes del contacto en que cualquier arquero puede arrancar
  downFactor: 0.85,      // bajar a ras del piso cuesta un poco más
});

export const TIMING = Object.freeze({
  runup: 1.35,           // carrera del pateador (s): saltito (~0,34) + 4 pasos visibles + apoyo y remate
  gkPrepareMin: 0.7,     // espera aleatoria antes de que el rival arranque
  gkPrepareMax: 1.5,
  barCooldown: 0.14,     // evita que un doble toque detenga dos controles
});
