/**
 * Director de sonido: traduce los momentos de la tanda en sonidos y en la intensidad del
 * ambiente. El juego sólo avisa qué pasó (game.js); acá se decide cómo suena.
 *
 * Perspectiva: la hinchada que «escuchamos» es la del usuario (equipo local).
 *   Patea el usuario → gol: red + grito de gol · atajado/errado: decepción.
 *   Patea el rival   → gol: red + decepción · atajada/errado: sube el ambiente (no hay todavía
 *                      un audio de ovación de atajada; nunca se usa el grito de gol).
 * Sincronía:
 *   kick      → contacto pie-pelota (t = 0 de la animación)
 *   contact   → la pelota llega al arquero/arco: guantes, poste o travesaño
 *   net       → la pelota toca el fondo de la red: recién ahí se confirma el gol
 *   result    → reacción de no-gol (con una pausa breve si antes sonó el poste)
 *   turnStart → apaga con fundido las reacciones del penal anterior + silbato
 * Capas en bucle: crowd-ambience (siempre) y crowd-tension (opcional, remates con presión).
 */
const AMBIENT_BASE = 0.5;
const REACTIONS = ['crowd-goal', 'crowd-miss', 'crowd-save', 'win', 'lose'];

export function createSoundDirector(audio) {
  const noop = !audio;
  const ambient = (level, opts) => audio?.setLayer('crowd-ambience', level, opts);
  const tension = (level, opts) => audio?.setLayer('crowd-tension', level, opts);
  let pressure = 0;
  let pendingGoal = null;      // { userKicks } hasta que la pelota toque la red
  let lastContact = null;      // 'post' | 'bar' | 'save' | null

  const swell = (level, hold = 1.6) => {
    ambient(Math.min(1, level), { ramp: 0.12 });
    ambient(AMBIENT_BASE, { ramp: 1.2, at: hold });
  };

  return {
    /** Arranca el partido (después de un gesto del usuario). */
    matchStart() {
      if (noop) return;
      ambient(AMBIENT_BASE, { ramp: 1.2 });
      tension(0, { ramp: 0.2 });
    },
    /** Nuevo turno: corta lo que quede del penal anterior, silbato y ambiente según la importancia. */
    turnStart({ pressure: p = 0 } = {}) {
      pressure = p;
      pendingGoal = null;
      lastContact = null;
      audio?.fadeOut(REACTIONS, 0.45);
      ambient(AMBIENT_BASE + 0.25 * pressure, { ramp: 0.8 });
      audio?.play('whistle', { volume: 0.8, delay: 0.15 });
    },
    /** Comienza la carrera del pateador: la hinchada contiene el aliento. */
    runup() {
      audio?.fadeOut(REACTIONS, 0.3);
      ambient(AMBIENT_BASE + 0.15 + 0.35 * pressure, { ramp: 0.5 });
      if (pressure > 0) tension(Math.min(1, 0.4 + pressure), { ramp: 0.4 });
    },
    /** Pie contra pelota (sincronizado con t = 0 de la animación). */
    kick(speed = 25) {
      const k = Math.min(1, speed / 32);
      audio?.play('kick', { volume: 0.65 + 0.35 * k, rate: 0.95 + 0.1 * k });
    },
    /** La pelota llega al arco: guantes, poste o travesaño (instante del contacto). */
    contact({ crossing, save } = {}) {
      if (save) {
        lastContact = 'save';
        audio?.play(save === 'catch' ? 'glove-catch' : 'glove-parry');
        return;
      }
      if (crossing === 'post' || crossing === 'post-in') { lastContact = 'post'; audio?.play('post'); }
      else if (crossing === 'bar' || crossing === 'bar-in') { lastContact = 'bar'; audio?.play('crossbar'); }
    },
    /**
     * Resultado decidido. Los goles NO reaccionan acá: esperan a la red (`net`), así un
     * «palo y adentro» primero suena el poste y después el festejo.
     */
    result({ result, userKicks = true } = {}) {
      tension(0, { ramp: 0.15 });
      const boost = 1 + 0.25 * pressure;
      if (result === 'goal') { pendingGoal = { userKicks }; return; }
      const delay = lastContact === 'post' || lastContact === 'bar' ? 0.3 : 0.05;
      if (userKicks) {
        // Nos atajaron o erramos: decepción de nuestra hinchada.
        audio?.play('crowd-miss', { volume: boost, delay });
        swell(AMBIENT_BASE + 0.15);
      } else {
        // Atajamos o el rival erró: festejo propio. Sin audio de ovación todavía → sólo ambiente.
        if (result === 'saved') audio?.play('crowd-save', { volume: boost, delay });
        swell(AMBIENT_BASE + 0.45, 2.0);
      }
    },
    /** La pelota toca el fondo de la red: confirma el gol. */
    net(speed = 25) {
      audio?.play('net', { volume: 0.6 + 0.4 * Math.min(1, speed / 32) });
      this.goalConfirmed();
    },
    /** Reacción al gol (desde la red o, si la pelota no llega a tocarla, por respaldo del juego). */
    goalConfirmed() {
      if (!pendingGoal) return;
      const boost = 1 + 0.25 * pressure;
      if (pendingGoal.userKicks) { audio?.play('crowd-goal', { volume: boost }); swell(AMBIENT_BASE + 0.45, 2.0); }
      else { audio?.play('crowd-miss', { volume: 0.75 * boost }); swell(AMBIENT_BASE + 0.15); }
      pendingGoal = null;
    },
    /** Final de la tanda (la reacción del último penal ya sonó). */
    finish({ userWon } = {}) {
      audio?.play('whistle-end', { delay: 0.4 });
      if (userWon) audio?.play('win', { delay: 0.6 });
      else audio?.play('lose', { delay: 0.6 });
      ambient(userWon ? 0.85 : 0.35, { ramp: 0.6, at: 0.4 });
    },
    /**
     * Título de una competición: la hinchada festeja (mismo sonido que un gol propio) y el
     * festejo es puntual (no deja capas de ambiente sonando en los menús). Si más adelante
     * se agrega «champion» al manifiesto, suena encima.
     */
    celebrate() {
      audio?.play('crowd-goal', { volume: 1.2 });
      audio?.play('champion', { delay: 0.3 });
    },
    /** Al detener la flecha o la potencia (muy discreto). */
    uiTick() { audio?.play('ui-tick'); },
    pause() { audio?.suspend(); },
    resume() { audio?.resume(); },
    stop() { pendingGoal = null; audio?.fadeOut(REACTIONS, 0.2); audio?.stopLayers(); },
  };
}
