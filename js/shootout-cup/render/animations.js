import { blendPose, clamp01, mergeLegs, mirrorPose, shiftPose, smooth, turnPose } from './pose.js';

/**
 * Animaciones del pateador por poses clave (esqueleto 2D en metros, pies en y = 0,
 * x positivo = derecha de la pantalla). Las poses están pensadas para un diestro visto
 * de espaldas; `mirrorPose` las adapta a los zurdos.
 *
 * Línea de tiempo del remate (s relativos al contacto con la pelota, t = 0):
 *   llegada  se acomoda detrás de la pelota (`intro` 0 … 1)
 *   espera   t < −runup  (respiración y cambio de peso)
 *   carrera  −runup … −0,22 (ciclo de 4 fases: apoyo, paso, apoyo, paso; braceo opuesto)
 *   apoyo    −0,22 … −0,08 (pie de apoyo junto a la pelota, pierna atrás, brazos abiertos)
 *   golpe    −0,08 … 0     (la pierna baja y golpea: el pie llega a la pelota en t = 0)
 *   acompañamiento 0 … 0,3 (la pierna sigue hacia arriba, el cuerpo se echa atrás)
 *   caída    0,3 … 1       (la pierna baja, da un paso y se queda mirando la jugada)
 *   reacción desde `moodT` = 0, cuando la jugada YA se resolvió: festejo o lamento completos
 * Las posiciones hasta t = 0 no cambian nunca: son las de la física.
 */
const P = (o) => Object.freeze(o);

export const POSES = {
  // Espera: listo para patear — rodillas apenas flexionadas, pies escalonados (el derecho un
  // poco más adelante), peso hacia la pelota y brazos sueltos, algo separados del cuerpo.
  stand: P({
    hip: [0, 0.93], hiL: [-0.1, 0.935], hiR: [0.1, 0.922], knL: [-0.13, 0.5], knR: [0.155, 0.515], ftL: [-0.165, 0.04], ftR: [0.17, 0.045],
    neck: [0.005, 1.47], head: [0.01, 1.63], shL: [-0.205, 1.425], shR: [0.205, 1.412], elL: [-0.29, 1.19], elR: [0.292, 1.18], haL: [-0.275, 0.955], haR: [0.262, 0.965],
  }),
  // Flexión antes de saltar / al caer: rodillas dobladas, cadera baja, brazos atrás.
  crouch: P({
    hip: [0, 0.84], hiL: [-0.1, 0.84], hiR: [0.1, 0.84], knL: [-0.15, 0.47], knR: [0.16, 0.47], ftL: [-0.16, 0.04], ftR: [0.17, 0.04],
    neck: [0, 1.38], head: [0, 1.54], shL: [-0.205, 1.33], shR: [0.205, 1.33], elL: [-0.29, 1.1], elR: [0.29, 1.1], haL: [-0.29, 0.87], haR: [0.29, 0.87],
  }),
  // Carrera: apoyo izquierdo (pierna derecha atrás con el talón bien arriba; brazo derecho
  // adelante y cruzado, brazo izquierdo atrás y abierto). Hombros girados.
  runContactL: P({
    hip: [0.02, 0.93], hiL: [-0.08, 0.93], hiR: [0.12, 0.93], knL: [-0.1, 0.5], knR: [0.15, 0.6], ftL: [-0.09, 0.04], ftR: [0.14, 0.58],
    neck: [0.03, 1.47], head: [0.04, 1.64], shL: [-0.19, 1.45], shR: [0.23, 1.41], elL: [-0.34, 1.2], elR: [0.31, 1.2], haL: [-0.38, 0.98], haR: [0.12, 1.36],
  }),
  // Vuelo: las dos piernas flexionadas, el cuerpo arriba.
  runPassL: P({
    hip: [0, 1.03], hiL: [-0.1, 1.03], hiR: [0.1, 1.03], knL: [-0.12, 0.64], knR: [0.12, 0.76], ftL: [-0.11, 0.36], ftR: [0.11, 0.42],
    neck: [0, 1.56], head: [0, 1.73], shL: [-0.21, 1.51], shR: [0.21, 1.51], elL: [-0.31, 1.25], elR: [0.31, 1.25], haL: [-0.27, 1.12], haR: [0.27, 1.14],
  }),
  // Apoyo: pierna de remate bien atrás (talón alto), brazo contrario abierto para equilibrar.
  plant: P({
    hip: [0.02, 0.88], hiL: [-0.08, 0.88], hiR: [0.12, 0.88], knL: [-0.15, 0.45], knR: [0.25, 0.72], ftL: [-0.19, 0.04], ftR: [0.31, 0.95],
    neck: [-0.09, 1.41], head: [-0.12, 1.57], shL: [-0.31, 1.33], shR: [0.14, 1.41], elL: [-0.56, 1.3], elR: [0.4, 1.18], haL: [-0.8, 1.2], haR: [0.56, 0.98],
  }),
  strike: P({
    hip: [0.02, 0.92], hiL: [-0.08, 0.92], hiR: [0.12, 0.92], knL: [-0.14, 0.49], knR: [0.21, 0.48], ftL: [-0.18, 0.04], ftR: [0.27, 0.12],
    neck: [-0.05, 1.45], head: [-0.07, 1.61], shL: [-0.27, 1.38], shR: [0.17, 1.44], elL: [-0.54, 1.3], elR: [0.38, 1.2], haL: [-0.74, 1.26], haR: [0.46, 0.98],
  }),
  // Acompañamiento: la pierna sube cruzada y alta, el cuerpo se echa atrás, en puntas de pie.
  follow: P({
    hip: [0.02, 0.98], hiL: [-0.08, 0.98], hiR: [0.12, 0.98], knL: [-0.13, 0.53], knR: [0.06, 0.98], ftL: [-0.16, 0.1], ftR: [-0.04, 1.22],
    neck: [0.02, 1.52], head: [0.03, 1.69], shL: [-0.2, 1.47], shR: [0.23, 1.47], elL: [-0.44, 1.42], elR: [0.4, 1.28], haL: [-0.62, 1.52], haR: [0.54, 1.1],
  }),
  // Festejo: brazos arriba en V con los codos flexionados y los puños cerrados (grito de gol).
  celebrate: P({
    hip: [0, 1.0], hiL: [-0.1, 1.0], hiR: [0.1, 1.0], knL: [-0.14, 0.55], knR: [0.14, 0.56], ftL: [-0.17, 0.06], ftR: [0.17, 0.06],
    neck: [0, 1.55], head: [0, 1.71], shL: [-0.215, 1.5], shR: [0.215, 1.5], elL: [-0.45, 1.66], elR: [0.45, 1.66], haL: [-0.42, 1.94], haR: [0.42, 1.94],
  }),
  // Festejo alternativo: un puño arriba (codo flexionado) y el otro tirando hacia abajo.
  celebrateFist: P({
    hip: [0, 0.98], hiL: [-0.1, 0.98], hiR: [0.1, 0.98], knL: [-0.14, 0.54], knR: [0.15, 0.56], ftL: [-0.16, 0.06], ftR: [0.18, 0.07],
    neck: [0.01, 1.53], head: [0.02, 1.69], shL: [-0.215, 1.48], shR: [0.22, 1.5], elL: [-0.36, 1.26], elR: [0.43, 1.7], haL: [-0.25, 1.36], haR: [0.36, 1.95],
  }),
  // Festejo «avión»: brazos abiertos en cruz.
  celebratePlane: P({
    hip: [0, 0.97], hiL: [-0.1, 0.97], hiR: [0.1, 0.97], knL: [-0.14, 0.52], knR: [0.14, 0.52], ftL: [-0.18, 0.05], ftR: [0.18, 0.05],
    neck: [0, 1.52], head: [0, 1.69], shL: [-0.21, 1.48], shR: [0.21, 1.48], elL: [-0.5, 1.52], elR: [0.5, 1.52], haL: [-0.8, 1.56], haR: [0.8, 1.56],
  }),
  lament: P({
    hip: [0, 0.94], hiL: [-0.1, 0.94], hiR: [0.1, 0.94], knL: [-0.11, 0.5], knR: [0.11, 0.5], ftL: [-0.13, 0.04], ftR: [0.13, 0.04],
    neck: [0, 1.46], head: [0, 1.6], shL: [-0.21, 1.41], shR: [0.21, 1.41], elL: [-0.36, 1.62], elR: [0.36, 1.62], haL: [-0.1, 1.73], haR: [0.1, 1.73],
  }),
  // Decepción alternativa: manos a la cintura, cabeza baja.
  lamentHips: P({
    hip: [0, 0.94], hiL: [-0.1, 0.94], hiR: [0.1, 0.94], knL: [-0.12, 0.5], knR: [0.12, 0.5], ftL: [-0.14, 0.04], ftR: [0.14, 0.04],
    neck: [0, 1.45], head: [0, 1.57], shL: [-0.22, 1.41], shR: [0.22, 1.41], elL: [-0.36, 1.17], elR: [0.36, 1.17], haL: [-0.18, 0.98], haR: [0.18, 0.98],
  }),
  // Decepción fuerte: de rodillas, las manos en la cara.
  lamentKneel: P({
    hip: [0, 0.56], hiL: [-0.1, 0.56], hiR: [0.1, 0.56], knL: [-0.15, 0.1], knR: [0.15, 0.1], ftL: [-0.16, 0.0], ftR: [0.16, 0.0],
    neck: [0, 1.06], head: [0, 1.18], shL: [-0.2, 1.02], shR: [0.2, 1.02], elL: [-0.3, 0.86], elR: [0.3, 0.86], haL: [-0.07, 1.13], haR: [0.07, 1.13],
  }),
  // Baja la pierna después del remate y da el paso siguiente.
  land: P({
    hip: [0, 0.9], hiL: [-0.1, 0.905], hiR: [0.1, 0.895], knL: [-0.15, 0.48], knR: [0.13, 0.52], ftL: [-0.2, 0.05], ftR: [0.08, 0.05],
    neck: [0.02, 1.43], head: [0.03, 1.59], shL: [-0.2, 1.38], shR: [0.22, 1.39], elL: [-0.42, 1.2], elR: [0.4, 1.17], haL: [-0.56, 1.05], haR: [0.5, 0.96],
  }),
  // Mira la jugada: rodillas flojas, brazos apenas abiertos.
  watch: P({
    hip: [0, 0.92], hiL: [-0.1, 0.92], hiR: [0.1, 0.92], knL: [-0.15, 0.49], knR: [0.15, 0.49], ftL: [-0.18, 0.04], ftR: [0.18, 0.04],
    neck: [0, 1.45], head: [0, 1.61], shL: [-0.205, 1.4], shR: [0.205, 1.4], elL: [-0.34, 1.17], elR: [0.34, 1.17], haL: [-0.36, 0.94], haR: [0.36, 0.94],
  }),
  // Impulso y caída de cada salto.
  squat: P({
    hip: [0, 0.76], hiL: [-0.1, 0.76], hiR: [0.1, 0.76], knL: [-0.2, 0.44], knR: [0.2, 0.44], ftL: [-0.17, 0.04], ftR: [0.17, 0.04],
    neck: [0, 1.29], head: [0, 1.45], shL: [-0.21, 1.24], shR: [0.21, 1.24], elL: [-0.36, 1.04], elR: [0.36, 1.04], haL: [-0.42, 0.82], haR: [0.42, 0.82],
  }),
  // Rodillas al piso, brazos abiertos y pecho afuera (deslizada de festejo).
  slide: P({
    hip: [0, 0.52], hiL: [-0.1, 0.52], hiR: [0.1, 0.52], knL: [-0.2, 0.1], knR: [0.2, 0.1], ftL: [-0.2, 0.02], ftR: [0.2, 0.02],
    neck: [0, 1.03], head: [0, 1.19], shL: [-0.215, 0.99], shR: [0.215, 0.99], elL: [-0.47, 1.12], elR: [0.47, 1.12], haL: [-0.62, 1.36], haR: [0.62, 1.36],
  }),
  // Doblado, manos en las rodillas.
  lamentBent: P({
    hip: [0, 0.82], hiL: [-0.1, 0.82], hiR: [0.1, 0.82], knL: [-0.17, 0.46], knR: [0.17, 0.46], ftL: [-0.17, 0.04], ftR: [0.17, 0.04],
    neck: [0, 1.18], head: [0, 1.27], shL: [-0.21, 1.14], shR: [0.21, 1.14], elL: [-0.31, 0.86], elR: [0.31, 0.86], haL: [-0.2, 0.55], haR: [0.2, 0.55],
  }),
  // Abrazos: brazos por encima de los hombros de los de al lado.
  hug: P({
    hip: [0, 0.94], hiL: [-0.1, 0.94], hiR: [0.1, 0.94], knL: [-0.13, 0.5], knR: [0.13, 0.5], ftL: [-0.15, 0.04], ftR: [0.15, 0.04],
    neck: [0, 1.47], head: [0, 1.63], shL: [-0.21, 1.43], shR: [0.21, 1.43], elL: [-0.45, 1.39], elR: [0.45, 1.39], haL: [-0.68, 1.42], haR: [0.68, 1.42],
  }),
  // Un brazo sobre el compañero (derecha de la pantalla) y el otro puño arriba.
  hugFist: P({
    hip: [0.02, 0.95], hiL: [-0.08, 0.95], hiR: [0.12, 0.95], knL: [-0.12, 0.51], knR: [0.14, 0.51], ftL: [-0.15, 0.04], ftR: [0.16, 0.04],
    neck: [0.05, 1.48], head: [0.07, 1.64], shL: [-0.16, 1.45], shR: [0.25, 1.42], elL: [-0.36, 1.66], elR: [0.49, 1.38], haL: [-0.29, 1.93], haR: [0.71, 1.4],
  }),
  // Consuelo: cabeza gacha y un brazo sobre el hombro del compañero.
  console: P({
    hip: [0.01, 0.93], hiL: [-0.09, 0.93], hiR: [0.11, 0.93], knL: [-0.11, 0.49], knR: [0.12, 0.49], ftL: [-0.13, 0.04], ftR: [0.14, 0.04],
    neck: [0.03, 1.44], head: [0.05, 1.57], shL: [-0.18, 1.39], shR: [0.23, 1.38], elL: [-0.27, 1.15], elR: [0.45, 1.27], haL: [-0.24, 0.92], haR: [0.62, 1.36],
  }),
  // Sentado en el césped, rodillas arriba y cabeza baja.
  sit: P({
    hip: [0, 0.16], hiL: [-0.11, 0.17], hiR: [0.11, 0.17], knL: [-0.17, 0.5], knR: [0.17, 0.5], ftL: [-0.18, 0.05], ftR: [0.18, 0.05],
    neck: [0, 0.68], head: [0, 0.8], shL: [-0.2, 0.63], shR: [0.2, 0.63], elL: [-0.29, 0.47], elR: [0.29, 0.47], haL: [-0.12, 0.52], haR: [0.12, 0.52],
  }),
  // Levanta la copa con las dos manos: de la cintura a lo alto.
  cupLow: P({
    hip: [0, 0.92], hiL: [-0.1, 0.92], hiR: [0.1, 0.92], knL: [-0.15, 0.49], knR: [0.15, 0.49], ftL: [-0.18, 0.04], ftR: [0.18, 0.04],
    neck: [0, 1.44], head: [0, 1.6], shL: [-0.21, 1.4], shR: [0.21, 1.4], elL: [-0.32, 1.16], elR: [0.32, 1.16], haL: [-0.13, 1.02], haR: [0.13, 1.02],
  }),
  cupHigh: P({
    hip: [0, 0.99], hiL: [-0.1, 0.99], hiR: [0.1, 0.99], knL: [-0.13, 0.54], knR: [0.13, 0.54], ftL: [-0.17, 0.06], ftR: [0.17, 0.06],
    neck: [0, 1.53], head: [0, 1.69], shL: [-0.2, 1.51], shR: [0.2, 1.51], elL: [-0.27, 1.78], elR: [0.27, 1.78], haL: [-0.13, 2.02], haR: [0.13, 2.02],
  }),
  // Caída del salto con giro: piernas abiertas, pecho afuera, brazos tensos hacia abajo.
  proud: P({
    hip: [0, 0.88], hiL: [-0.1, 0.88], hiR: [0.1, 0.88], knL: [-0.25, 0.47], knR: [0.25, 0.47], ftL: [-0.34, 0.04], ftR: [0.34, 0.04],
    neck: [0, 1.42], head: [0, 1.59], shL: [-0.22, 1.39], shR: [0.22, 1.39], elL: [-0.42, 1.21], elR: [0.42, 1.21], haL: [-0.56, 0.99], haR: [0.56, 0.99],
  }),
  // Mano en la oreja: escucha a la tribuna.
  ear: P({
    hip: [0.02, 0.94], hiL: [-0.08, 0.94], hiR: [0.12, 0.94], knL: [-0.12, 0.5], knR: [0.16, 0.5], ftL: [-0.16, 0.04], ftR: [0.2, 0.04],
    neck: [0.03, 1.47], head: [0.06, 1.63], shL: [-0.18, 1.42], shR: [0.24, 1.43], elL: [-0.36, 1.24], elR: [0.48, 1.5], haL: [-0.23, 1.02], haR: [0.27, 1.61],
  }),
  // Señala el cielo con los dos brazos.
  sky: P({
    hip: [0, 0.96], hiL: [-0.1, 0.96], hiR: [0.1, 0.96], knL: [-0.12, 0.51], knR: [0.12, 0.51], ftL: [-0.14, 0.04], ftR: [0.14, 0.04],
    neck: [0, 1.49], head: [0, 1.66], shL: [-0.2, 1.46], shR: [0.2, 1.46], elL: [-0.29, 1.71], elR: [0.29, 1.71], haL: [-0.31, 1.98], haR: [0.31, 1.98],
  }),
  // Baile: cadera a un lado, un brazo arriba y el otro cruzado (el otro paso es el espejo).
  dance: P({
    hip: [0.07, 0.9], hiL: [-0.03, 0.91], hiR: [0.17, 0.89], knL: [-0.1, 0.49], knR: [0.24, 0.48], ftL: [-0.18, 0.04], ftR: [0.2, 0.04],
    neck: [-0.02, 1.42], head: [-0.05, 1.58], shL: [-0.23, 1.36], shR: [0.19, 1.4], elL: [-0.36, 1.14], elR: [0.38, 1.58], haL: [-0.12, 1.1], haR: [0.36, 1.84],
  }),
  // Brazos abiertos y bajos, palmas arriba: pide más ruido.
  open: P({
    hip: [0, 0.95], hiL: [-0.1, 0.95], hiR: [0.1, 0.95], knL: [-0.14, 0.5], knR: [0.14, 0.5], ftL: [-0.18, 0.04], ftR: [0.18, 0.04],
    neck: [0, 1.49], head: [0, 1.66], shL: [-0.215, 1.45], shR: [0.215, 1.45], elL: [-0.45, 1.33], elR: [0.45, 1.33], haL: [-0.71, 1.38], haR: [0.71, 1.38],
  }),
  // Puños contra el pecho.
  chest: P({
    hip: [0, 0.94], hiL: [-0.1, 0.94], hiR: [0.1, 0.94], knL: [-0.16, 0.5], knR: [0.16, 0.5], ftL: [-0.21, 0.04], ftR: [0.21, 0.04],
    neck: [0, 1.48], head: [0, 1.64], shL: [-0.215, 1.44], shR: [0.215, 1.44], elL: [-0.42, 1.27], elR: [0.42, 1.27], haL: [-0.17, 1.33], haR: [0.17, 1.33],
  }),
  // En cuclillas, las manos en la cabeza.
  crouchHead: P({
    hip: [0, 0.42], hiL: [-0.1, 0.42], hiR: [0.1, 0.42], knL: [-0.27, 0.56], knR: [0.27, 0.56], ftL: [-0.2, 0.04], ftR: [0.2, 0.04],
    neck: [0, 0.94], head: [0, 1.06], shL: [-0.21, 0.89], shR: [0.21, 0.89], elL: [-0.36, 0.98], elR: [0.36, 0.98], haL: [-0.1, 1.17], haR: [0.1, 1.17],
  }),
  // Se tapa la cara con las dos manos, de pie.
  face: P({
    hip: [0, 0.92], hiL: [-0.1, 0.92], hiR: [0.1, 0.92], knL: [-0.12, 0.49], knR: [0.12, 0.49], ftL: [-0.13, 0.04], ftR: [0.13, 0.04],
    neck: [0, 1.42], head: [0, 1.55], shL: [-0.2, 1.37], shR: [0.2, 1.37], elL: [-0.3, 1.24], elR: [0.3, 1.24], haL: [-0.08, 1.5], haR: [0.08, 1.5],
  }),
  // Brazos caídos y abiertos, mira al cielo: «no puede ser».
  why: P({
    hip: [0, 0.94], hiL: [-0.1, 0.94], hiR: [0.1, 0.94], knL: [-0.12, 0.5], knR: [0.12, 0.5], ftL: [-0.15, 0.04], ftR: [0.15, 0.04],
    neck: [0, 1.47], head: [0, 1.66], shL: [-0.21, 1.42], shR: [0.21, 1.42], elL: [-0.38, 1.22], elR: [0.38, 1.22], haL: [-0.6, 1.14], haR: [0.6, 1.14],
  }),
  // Patea el césped de la bronca: pierna atrás y pierna adelante.
  turfBack: P({
    hip: [0, 0.92], hiL: [-0.1, 0.92], hiR: [0.1, 0.92], knL: [-0.13, 0.48], knR: [0.2, 0.55], ftL: [-0.15, 0.04], ftR: [0.29, 0.36],
    neck: [-0.03, 1.43], head: [-0.04, 1.57], shL: [-0.24, 1.38], shR: [0.18, 1.39], elL: [-0.46, 1.24], elR: [0.32, 1.17], haL: [-0.62, 1.08], haR: [0.28, 0.94],
  }),
  turfKick: P({
    hip: [0, 0.93], hiL: [-0.1, 0.93], hiR: [0.1, 0.93], knL: [-0.13, 0.49], knR: [0.09, 0.56], ftL: [-0.15, 0.04], ftR: [0.0, 0.2],
    neck: [0.02, 1.44], head: [0.03, 1.56], shL: [-0.19, 1.39], shR: [0.23, 1.39], elL: [-0.35, 1.18], elR: [0.42, 1.21], haL: [-0.34, 0.95], haR: [0.58, 1.03],
  }),
  // En andas: sentado sobre los hombros de dos compañeros.
  ride: P({
    hip: [0, 0.98], hiL: [-0.1, 0.98], hiR: [0.1, 0.98], knL: [-0.27, 0.94], knR: [0.27, 0.94], ftL: [-0.25, 0.53], ftR: [0.25, 0.53],
    neck: [0, 1.51], head: [0, 1.68], shL: [-0.21, 1.47], shR: [0.21, 1.47], elL: [-0.43, 1.63], elR: [0.43, 1.63], haL: [-0.42, 1.91], haR: [0.42, 1.91],
  }),
  // Lleva a un compañero en andas (brazo de la derecha sosteniendo, el otro en alto).
  carry: P({
    hip: [0, 0.91], hiL: [-0.1, 0.91], hiR: [0.1, 0.91], knL: [-0.16, 0.49], knR: [0.15, 0.49], ftL: [-0.2, 0.04], ftR: [0.18, 0.04],
    neck: [-0.02, 1.43], head: [-0.05, 1.59], shL: [-0.23, 1.39], shR: [0.19, 1.38], elL: [-0.41, 1.57], elR: [0.36, 1.21], haL: [-0.38, 1.83], haR: [0.25, 1.42],
  }),
  // Se inclina para abrazar al que está en el piso (hacia la derecha).
  huddle: P({
    hip: [-0.04, 0.84], hiL: [-0.14, 0.84], hiR: [0.06, 0.84], knL: [-0.2, 0.47], knR: [0.12, 0.46], ftL: [-0.24, 0.04], ftR: [0.14, 0.04],
    neck: [0.17, 1.24], head: [0.26, 1.35], shL: [-0.03, 1.23], shR: [0.35, 1.13], elL: [0.09, 1.0], elR: [0.5, 0.94], haL: [0.33, 0.95], haR: [0.62, 0.74],
  }),
  // Rodilla al piso y puño en alto (fila de adelante en la foto de campeones).
  kneelFist: P({
    hip: [-0.02, 0.52], hiL: [-0.12, 0.52], hiR: [0.08, 0.52], knL: [-0.25, 0.53], ftL: [-0.25, 0.04], knR: [0.14, 0.1], ftR: [0.16, 0.02],
    neck: [0, 1.04], head: [0, 1.2], shL: [-0.2, 1.0], shR: [0.2, 1.0], elL: [-0.33, 0.78], haL: [-0.23, 0.56], elR: [0.4, 1.18], haR: [0.37, 1.45],
  }),
};

/** Compatibilidad: mezcla de poses (ver pose.js). */
export { blendPose as lerpPose, mirrorPose };

const RUN_CONTACT_R = mirrorPose(POSES.runContactL);
const RUN_PASS_R = mirrorPose(POSES.runPassL);
const RUN_CYCLE = [POSES.runContactL, POSES.runPassL, RUN_CONTACT_R, RUN_PASS_R];
const STRIDES_PER_S = 3.4;

/** Pose del ciclo de carrera en la fase `ph` (vueltas; 1 = dos pasos). */
export function runPose(ph) {
  const f = (ph - Math.floor(ph)) * 4;
  const i = Math.floor(f);
  const pose = blendPose(RUN_CYCLE[i], RUN_CYCLE[(i + 1) % 4], smooth(f - i));
  // El pie más bajo siempre pisa: el vuelo entre pasos lo pone runLift, no la mezcla de poses.
  const drop = Math.min(pose.ftL[1], pose.ftR[1]) - 0.045;
  return Object.fromEntries(Object.entries(pose).map(([k, [x, y]]) => [k, [x, y - drop]]));
}
export const runLift = (ph) => Math.abs(Math.sin(ph * Math.PI * 2)) * 0.075;

/** Respiración, cambio de peso y brazos sueltos sobre cualquier pose de pie. */
export function idlePose(base, clock) {
  const breath = Math.sin(clock * 2.4) * 0.016;
  const sway = Math.sin(clock * 1.1) * 0.03;
  const arm = Math.sin(clock * 1.9) * 0.035;
  const out = {};
  for (const [k, [x, y]] of Object.entries(base)) {
    const leg = k.startsWith('kn') || k.startsWith('ft');
    let nx = x + (leg ? (k.startsWith('ft') ? 0 : sway * 0.5) : sway), ny = y;
    if (!leg && k !== 'hip' && !k.startsWith('hi')) ny += breath;
    if (k === 'haL' || k === 'elL') nx += arm * (k === 'haL' ? 1 : 0.5);
    if (k === 'haR' || k === 'elR') nx -= arm * (k === 'haR' ? 1 : 0.5);
    out[k] = [nx, ny];
  }
  return out;
}

const straight = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, [a[k][0] + (b[k][0] - a[k][0]) * t, a[k][1] + (b[k][1] - a[k][1]) * t]]));
const nowSeconds = () => (globalThis.performance?.now?.() ?? Date.now()) / 1000;

/**
 * Saltos de festejo: impulso, vuelo parabólico y caída con las rodillas flojas, `count` veces (cada uno un poco más
 * bajo); al final queda con los pies en el piso. Devuelve { pose, lift, done }.
 */
export function jumps(t, air, { count = 3, height = 0.3, down = POSES.squat, dip = 0.16 } = {}) {
  let start = 0;
  for (let i = 0; i < count; i += 1) {
    const h = height * (1 - i * 0.16), fly = 2 * Math.sqrt(2 * h / 9.81), k = t - start;
    if (k < dip) return { pose: blendPose(air, down, smooth(k / dip)), lift: 0, done: false };
    if (k < dip + fly) {
      const f = (k - dip) / fly;
      return { pose: blendPose(down, air, smooth(f / 0.4)), lift: 4 * h * f * (1 - f), done: false };
    }
    start += dip + fly;
  }
  const rest = clamp01((t - start) / 0.34);      // última caída: amortigua con las rodillas y se endereza
  return { pose: blendPose(air, down, 0.5 * Math.sin(Math.PI * rest)), lift: 0, done: rest >= 1 };
}

const DANCE_IN = { ...POSES.watch, elR: POSES.open.elR, haR: POSES.open.haR };   // los brazos entran al baile sin cruzarse

/** Festejos y lamentos completos. Devuelven { pose, x, z, lift } relativos al lugar donde estaba el jugador. */
export const CELEBRATIONS = [
  // Saltos con los brazos arriba.
  (t) => ({ ...jumps(t, POSES.celebrate, { count: 3 }), x: 0, z: 0 }),
  // Puño: tres golpes al aire con todo el cuerpo.
  (t) => {
    const END = 1.51, k = t < END ? Math.abs(Math.sin(t * 5.2)) : 1, low = { ...POSES.celebrateFist, elR: [0.38, 1.22], haR: [0.3, 1.42] };
    return { pose: blendPose(blendPose(low, POSES.squat, 0.25), POSES.celebrateFist, smooth(k)), lift: Math.max(0, k - 0.8) * 0.3 * (1 - smooth((t - END) / 0.12)), x: 0, z: 0 };
  },
  // Avión: corre hacia el banderín con los brazos abiertos y termina saltando.
  (t, side) => {
    const run = Math.min(t, 1.5), e = run / 1.5, d = 5.4 * (e - 0.22 * e * e) / 0.78, ph = run * 2.1;
    const tilt = Math.sin(t * 3.4) * 0.1, wings = Object.fromEntries(Object.entries(POSES.celebratePlane).map(([k, [x, y]]) => [k, [x, y + (y > 1.2 ? x * tilt : 0)]]));
    if (t < 1.5) return { pose: blendPose(mergeLegs(wings, runPose(ph)), wings, smooth((t - 1.3) / 0.2)), lift: runLift(ph) * (1 - smooth((t - 1.2) / 0.3)), x: side * d * 0.62, z: -d * 0.78 };
    const end = jumps(t - 1.5, POSES.celebrate, { count: 2 });
    return { ...end, pose: blendPose(wings, end.pose, smooth((t - 1.5) / 0.3)), x: side * 5.4 * 0.62, z: -5.4 * 0.78 };
  },
  // Corre y se desliza de rodillas.
  (t, side) => {
    const e = Math.min(1, t / 0.62), s = clamp01((t - 0.62) / 0.75), d = 2.1 * e + 2.2 * (1 - (1 - s) ** 2), ph = Math.min(t, 0.62) * 2.2;
    const pose = t < 0.62 ? runPose(ph) : blendPose(blendPose(runPose(1.364), POSES.squat, smooth((t - 0.62) / 0.12)), POSES.slide, smooth((t - 0.72) / 0.2));
    const shout = t > 1.4 ? Math.sin((t - 1.4) * 9) * 0.03 * Math.max(0, 1 - (t - 1.4) / 1.2) : 0;
    return { pose: shout ? shiftUpper(pose, shout) : pose, lift: t < 0.62 ? runLift(ph) : 0, x: side * d * 0.42, z: -d * 0.9 };
  },
  // Carrera corta, salto con giro completo y caída plantada.
  (t, side) => {
    const RUN = 0.7, H = 0.44, fly = 2 * Math.sqrt(2 * H / 9.81), e = Math.min(1, t / RUN), d = 2.5 * (e - 0.12 * e * e) / 0.88, ph = Math.min(t, RUN) * 2.1, at = { x: side * d * 0.75, z: -d * 0.66 }, k = t - RUN;
    if (k < 0) return { pose: runPose(ph), lift: runLift(ph), ...at };
    if (k < 0.15) return { pose: blendPose(runPose(RUN * 2.1), POSES.squat, smooth(k / 0.15)), lift: runLift(RUN * 2.1) * (1 - smooth(k / 0.06)), ...at };
    const f = (k - 0.15) / fly;
    if (f < 1) { const air = blendPose(blendPose(POSES.squat, POSES.sky, smooth(f / 0.35)), POSES.proud, smooth((f - 0.55) / 0.45)); return { pose: turnPose(air, Math.max(0.16, Math.abs(Math.cos(Math.PI * 2 * smooth(f))))), lift: 4 * H * f * (1 - f), ...at }; }
    const rest = clamp01((k - 0.15 - fly) / 0.32);
    return { pose: shiftUpper(blendPose(POSES.proud, POSES.squat, 0.4 * Math.sin(Math.PI * rest)), Math.sin(k * 11) * 0.012 * clamp01(k - 1) * clamp01(3 - k)), lift: 0, ...at };
  },
  // Trota de costado y escucha a la tribuna: primero de un lado, después del otro.
  (t, side) => {
    const run = Math.min(t, 0.95), e = run / 0.95, d = 2.6 * (e - 0.3 * e * e) / 0.7, ph = run * 1.8, at = { x: side * d * 0.86, z: -d * 0.4 };
    const other = mirrorPose(POSES.ear), hold = blendPose(blendPose(POSES.ear, POSES.open, smooth((t - 1.85) / 0.22)), other, smooth((t - 2.05) / 0.25));
    return { pose: blendPose(runPose(ph), shiftUpper(hold, Math.sin(Math.max(0, t - 1.2) * 5) * 0.012 * clamp01(t - 1.2)), smooth((t - 0.75) / 0.3)), lift: runLift(ph) * (1 - smooth((t - 0.7) / 0.25)), ...at };
  },
  // Se queda quieto, levanta los dos brazos y dedica el gol mirando al cielo.
  (t) => ({ pose: shiftUpper(blendPose(POSES.watch, POSES.sky, smooth((t - 0.1) / 0.5)), Math.sin(t * 2.6) * 0.008), lift: 0, x: 0, z: -0.5 * smooth(t / 0.9) }),
  // Baile: pasos de un lado al otro.
  (t) => {
    const beat = Math.max(0, t - 0.32) * 6.4, k = smooth(Math.cos(beat) * 0.75 + 0.5);
    return { pose: blendPose(DANCE_IN, blendPose(mirrorPose(POSES.dance), POSES.dance, k), smooth(t / 0.42)), lift: Math.abs(Math.sin(beat)) * 0.045 * smooth(t / 0.3), x: Math.sin(t * 3.2) * 0.1 * smooth(t / 0.4), z: 0 };
  },
  // Corre con los brazos abiertos, se planta y le pide más ruido a la tribuna.
  (t, side) => {
    const run = Math.min(t, 1.15), e = run / 1.15, d = 3.6 * (e - 0.26 * e * e) / 0.74, ph = run * 2, up = Math.max(0, t - 1.3), ask = Math.sin(up * 5.4 - Math.PI / 2) * 0.5 + 0.5;
    const stay = blendPose(POSES.open, POSES.celebrate, 0.62 * smooth(ask) * clamp01(up / 0.15) * clamp01((3.4 - t) / 0.4)), at = { x: -side * d * 0.7, z: -d * 0.7 };
    if (t < 1.15) return { pose: blendPose(mergeLegs(POSES.open, runPose(ph)), POSES.open, smooth((t - 0.92) / 0.23)), lift: runLift(ph) * (1 - smooth((t - 0.85) / 0.3)), ...at };
    return { pose: stay, lift: 0, ...at };
  },
];
/** Nombres de los festejos, en el mismo orden (los usa la elección por contexto). */
export const CELEBRATION_NAMES = ['saltos', 'golpe', 'avion', 'rodillas', 'giro', 'oreja', 'cielo', 'baile', 'ruido'];
const shiftUpper = (pose, dy) => Object.fromEntries(Object.entries(pose).map(([k, [x, y]]) => [k, /^(ha|el)/.test(k) ? [x, y + dy * 2] : /^(sh|ne|he)/.test(k) ? [x, y + dy] : [x, y]]));

export const LAMENTS = [
  // Manos a la cabeza, niega.
  (t, clock) => { const p = idlePose(POSES.lament, clock), sh = Math.sin(t * 4.6) * 0.03 * clamp01(t) * clamp01((2.6 - t) / 0.6); return { ...p, head: [p.head[0] + sh, p.head[1]] }; },
  // Manos a la cintura, cabeza baja.
  (t, clock) => idlePose(POSES.lamentHips, clock),
  // Se cae de rodillas y se tapa la cara.
  (t) => (t < 0.3 ? blendPose(POSES.watch, POSES.squat, smooth(t / 0.3)) : blendPose(POSES.squat, POSES.lamentKneel, smooth((t - 0.3) / 0.35))),
  // Se dobla, manos en las rodillas, y se incorpora.
  (t, clock) => (t < 1.7 ? blendPose(POSES.watch, POSES.lamentBent, smooth(t / 0.45)) : blendPose(POSES.lamentBent, idlePose(POSES.lamentHips, clock), smooth((t - 1.7) / 0.5))),
  // Patea el césped de la bronca y se lleva las manos a la cintura.
  (t, clock) => {
    if (t < 0.32) return blendPose(POSES.watch, POSES.turfBack, smooth(t / 0.32));
    if (t < 0.5) return blendPose(POSES.turfBack, POSES.turfKick, ((t - 0.32) / 0.18) ** 2);
    return blendPose(POSES.turfKick, idlePose(POSES.lamentHips, clock), smooth((t - 0.62) / 0.5));
  },
  // Mira al cielo con los brazos caídos y después baja la cabeza.
  (t, clock) => blendPose(blendPose(POSES.watch, idlePose(POSES.why, clock), smooth(t / 0.4)), idlePose(POSES.lamentHips, clock), smooth((t - 1.9) / 0.55)),
  // Se agacha y se agarra la cabeza.
  (t) => { const p = blendPose(blendPose(POSES.watch, POSES.lament, smooth(t / 0.35)), POSES.crouchHead, smooth((t - 0.45) / 0.55)), sh = Math.sin(t * 3.4) * 0.018 * clamp01(t - 1); return { ...p, head: [p.head[0] + sh, p.head[1]] }; },
  // Se tapa la cara.
  (t, clock) => blendPose(POSES.watch, idlePose(POSES.face, clock), smooth(t / 0.45)),
];
export const LAMENT_NAMES = ['cabeza', 'cintura', 'rodillas', 'doblado', 'cesped', 'porque', 'cuclillas', 'cara'];

/**
 * Pose y posición del pateador.
 * t = tiempo relativo al remate; runup = duración de la carrera; left = zurdo; intro 0 … 1 = llegada a la pelota.
 * mood = null | 'celebrate' | 'lament'; moodT = tiempo desde que se resolvió la jugada; variant = estilo de cada jugador.
 * clock = reloj de la respiración.
 */
export function kickerFrame(t, { runup, left = false, mood = null, moodT = 0, clock = nowSeconds(), variant = 0, intro = 1 }) {
  const side = left ? 1 : -1;              // los diestros arrancan desde la izquierda
  const start = { x: side * 1.3, z: 12.95 };
  const plant = { x: side * 0.29, z: 11.38 };
  let pose, x, z, lift = 0, yaw = 0.38, phase = 'idle', phaseT = 0, runK = 0;   // yaw, phase…: para los motores de personajes de prueba
  if (t < -runup) {
    pose = idlePose(POSES.stand, clock); x = start.x; z = start.z;
    phaseT = clock;
    if (intro < 1) {                       // toma distancia: tres pasos hacia atrás mirando el arco
      const k = 1 - intro, w = smooth(Math.min(1, k * 3)), ph = -intro * 1.5;
      pose = blendPose(pose, blendPose(POSES.watch, runPose(ph), 0.55), w);
      x -= side * 0.62 * smooth(k); z -= 0.95 * smooth(k); lift = runLift(ph) * 0.35 * w;
    }
  } else if (t < -0.22) {
    const k = (t + runup) / (runup - 0.22);
    const e = smooth(Math.min(1, k));
    x = start.x + (plant.x - start.x) * e;
    z = start.z + (plant.z - start.z) * e;
    const cycle = (t + runup) * STRIDES_PER_S / 2 * 1.25;
    // Arranque suave: los primeros pasos pasan de la espera a la carrera.
    const ramp = smooth(Math.min(1, (t + runup) / 0.2));
    yaw = 0.38 + (0.14 - 0.38) * e;
    phase = t + runup < 0.12 ? 'runStart' : 'run'; phaseT = t + runup; runK = Math.min(1, k);
    pose = blendPose(idlePose(POSES.stand, clock), runPose(cycle), ramp);
    lift = runLift(cycle) * ramp;
  } else if (t < -0.08) {
    x = plant.x; z = plant.z;
    const cycle = (runup - 0.22) * STRIDES_PER_S / 2 * 1.25, k = smooth((t + 0.22) / 0.14);
    pose = blendPose(runPose(cycle), POSES.plant, k);
    lift = runLift(cycle) * (1 - k);
    yaw = 0.14 * (1 - k);
    phase = 'plant'; phaseT = t + 0.22;
  } else if (t < 0) {
    x = plant.x; z = plant.z;
    const k = (t + 0.08) / 0.08;           // el golpe acelera hacia la pelota
    pose = blendPose(POSES.plant, POSES.strike, k * k);
    yaw = 0;
    phase = 'kick'; phaseT = t + 0.08;
  } else {
    // Acompañamiento, caída de la pierna y un paso adelante: siempre completos, pase lo que pase con la jugada.
    const step = smooth((t - 0.12) / 0.75);
    x = plant.x * (1 - step * 0.35); z = plant.z - 0.62 * step;
    if (t < 0.24) pose = blendPose(POSES.strike, POSES.follow, smooth(t / 0.22));
    else if (t < 0.62) pose = straight(POSES.follow, POSES.land, smooth((t - 0.24) / 0.38));   // la pierna baja por delante, sin barrer de costado
    else pose = blendPose(POSES.land, idlePose(POSES.watch, clock), smooth((t - 0.62) / 0.35));
    yaw = 0.12 * smooth(Math.min(1, t / 0.3));
    phase = t < 0.06 ? 'kick' : 'follow'; phaseT = t;
  }
  let away = 0;
  if (mood && t > 0) {
    phase = mood === 'celebrate' ? 'celebrate' : 'lament'; phaseT = moodT;
    yaw = 0.12 + 0.12 * smooth(moodT / 0.5);
    const ease = smooth(moodT / 0.32);
    if (mood === 'celebrate') {
      const m = CELEBRATIONS[variant % CELEBRATIONS.length](moodT, side);
      pose = blendPose(pose, m.pose, ease);
      lift = m.lift * ease; x += m.x; z += m.z; away = m.z;
    } else pose = blendPose(pose, LAMENTS[variant % LAMENTS.length](moodT, clock), ease);
  }
  if (left) pose = mirrorPose(pose);
  return { pose, x, z, lift, yaw: left ? -yaw : yaw, phase, phaseT, runK, t, runup, mood, moodT, away };
}

export { blendPose, mergeLegs, shiftPose, turnPose };
