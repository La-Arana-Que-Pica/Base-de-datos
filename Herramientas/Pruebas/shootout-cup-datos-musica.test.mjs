/**
 * Shootout Cup · datos de la base (Option File) y música de los menús.
 *
 * Datos: compara database/penales/equipos.json con las exportaciones actuales de la base
 * (All squads / players / formations exported.csv): planteles, arqueros, atributos,
 * apariencias, uniformes de arquero, versión de caché y lectura centralizada.
 * Música: motor de audio con AudioContext, <audio> y temporizadores simulados.
 *
 * node --test Herramientas/Pruebas/shootout-cup-datos-musica.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const mod = (rel) => import(pathToFileURL(path.join(ROOT, 'js', 'shootout-cup', rel)).href);
const { buildRoster, normalizeAppearance, DATA_URL } = await mod('data/roster.js');
const { createAudio, MUSIC_FILE, MUSIC_FADE } = await mod('systems/audio.js');
const kitsMod = await mod('core/kits.js');

const DB = path.join(ROOT, 'database');
const DATA = JSON.parse(fs.readFileSync(path.join(DB, 'penales', 'equipos.json'), 'utf8'));
const R = buildRoster(DATA);

function readCsv(name) {
  const text = fs.readFileSync(path.join(DB, name), 'utf8').replace(/^﻿/, '');
  return text.split(/\r?\n/).filter(Boolean).map(line => line.split(';'));
}
const squadRows = readCsv('All squads exported.csv').slice(1);
const SLOTS = new Map(squadRows.map(r => [r[0], r.slice(1, 33).map(s => s.trim())]));
const SQUAD = new Map([...SLOTS].map(([id, ids]) => [id, new Set(ids.filter(x => x && x !== '0'))]));
const playerRows = readCsv('All players exported.csv');
const PH = playerRows[0];
const col = (name) => PH.indexOf(name);
const PLAYERS = new Map(playerRows.slice(1).map(r => [r[0], r]));

test('datos: cada pateador y arquero pertenece al plantel ACTUAL de su equipo en la base', () => {
  assert.ok(R.teams.length >= 280, `equipos: ${R.teams.length}`);
  for (const t of R.teams) {
    const squad = SQUAD.get(t.id);
    assert.ok(squad, `${t.name}: sin plantel en All squads exported.csv`);
    for (const id of [...t.kickers, ...t.keepers]) assert.ok(squad.has(id), `${t.name}: ${R.player(id).name} no está en su plantel actual`);
    const all = [...t.kickers, ...t.keepers];
    assert.equal(new Set(all).size, all.length, `${t.name}: jugador repetido`);
    assert.ok(t.kickers.length >= 5 && t.keepers.length >= 1, `${t.name}: plantel incompleto`);
  }
});

test('datos: clubes y selecciones conocidos usan su plantel y sus convocados', () => {
  const names = (id) => [...R.team(id).kickers, ...R.team(id).keepers].map(p => R.player(p).name);
  assert.ok(names('50').includes('L. Messi') && names('50').includes('E. Martínez'), 'Argentina: convocados de la base');
  assert.ok(!names('139').includes('E. Cavani'), 'Boca: sin jugadores que ya no están en el plantel');
  assert.ok(!names('108').includes('R. Lewandowski'), 'Barcelona: Lewandowski ya figura en otro club');
  assert.ok(names('108').includes('Raphinha'));
  // El mismo jugador puede estar en su club y en su selección (Raphinha: Barcelona y Brasil).
  const raph = R.team('108').kickers.find(id => R.player(id).name === 'Raphinha');
  assert.ok(R.team('45').kickers.includes(raph));
});

test('datos: arqueros reales (titular de la formación guardada) y pateadores de campo', () => {
  const pos = col('POS');
  const formations = readCsv('All formations exported.csv');
  const fh = formations[0];
  let checked = 0;
  for (const row of formations.slice(1)) {
    const team = R.team(row[0]);
    if (!team) continue;
    const slots = SLOTS.get(row[0]);
    let starter = null;
    for (let n = 1; n <= 11 && !starter; n += 1) {
      const k = Number(row[fh.indexOf(`Indice Jugador ${n}`)]);
      const pid = slots?.[k];
      if (pid && PLAYERS.get(pid)?.[pos] === '0') starter = pid;
    }
    if (!starter) continue;
    assert.equal(team.keepers[0], starter, `${team.name}: el arquero titular es el de la formación`);
    checked += 1;
  }
  assert.ok(checked >= 250, `formaciones verificadas: ${checked}`);
  for (const t of R.teams) {
    for (const id of t.keepers) assert.equal(R.player(id).pos, 0, `${t.name}: ${R.player(id).name} no es arquero`);
    for (const id of t.kickers) assert.notEqual(R.player(id).pos, 0, `${t.name}: un arquero no patea en la lista`);
  }
});

test('datos: los atributos son los de la base y varían entre jugadores', () => {
  const idx = { pk: col('Place Kicking'), fin: col('Finishing'), kp: col('Kicking Power'), ref: col('Reflexes'), cat: col('Catching'), cov: col('Coverage'), gk: col('Goalkeeping') };
  for (const t of R.teams.slice(0, 120)) {
    for (const id of [...t.kickers, ...t.keepers]) {
      const row = PLAYERS.get(id);
      const p = R.player(id);
      for (const [k, i] of Object.entries(idx)) assert.equal(p.st[k], Number(row[i]), `${p.name}.${k}`);
    }
    // Orden de ejecución: mejores pateadores primero (precisión a balón parado + definición + potencia).
    const score = (id) => { const s = R.player(id).st; return 0.45 * s.pk + 0.3 * s.fin + 0.15 * s.kp; };
    const first5 = t.kickers.slice(0, 5).map(score);
    const rest = t.kickers.slice(5).map(score);
    if (rest.length) assert.ok(Math.min(...first5) + 12 >= Math.max(...rest), `${t.name}: los cinco primeros son de los mejores`);
  }
  const pks = new Set(R.teams.flatMap(t => t.kickers.slice(0, 5).map(id => R.player(id).st.pk)));
  const refs = new Set(R.teams.map(t => R.player(t.keepers[0]).st.ref));
  assert.ok(pks.size > 25 && refs.size > 15, 'no todos tienen la misma habilidad');
});

test('datos: apariencias de la base aplicadas y genéricas cuando faltan', () => {
  const players = Object.values(DATA.players);
  assert.ok(players.every(p => p.ap && /^#[0-9a-f]{6}$/i.test(p.ap.skin) && /^#[0-9a-f]{6}$/i.test(p.ap.hair)));
  const styles = new Set(players.map(p => p.ap.hs));
  const beards = new Set(players.map(p => p.ap.beard));
  for (const s of ['normal', 'afro', 'dreads']) assert.ok(styles.has(s), `estilo ${s}`);
  for (const b of ['none', 'stubble', 'goatee', 'beard', 'full']) assert.ok(beards.has(b), `barba ${b}`);
  assert.ok(new Set(players.map(p => p.ap.hl)).size >= 4, 'largos de pelo distintos (rapado → largo)');
  // Messi: barba (dato real de la base) y piel/pelo propios, no genéricos.
  const messi = R.player(R.team('50').kickers.find(id => R.player(id).name === 'L. Messi'));
  assert.ok(!messi.ap.generic && messi.ap.beard !== 'none');
  assert.equal(normalizeAppearance(null).generic, true, 'sin datos: apariencia genérica, el juego sigue');
});

test('datos: uniformes reconocibles y arqueros diferenciados del pateador rival', () => {
  let pairs = 0, clash = 0, keepers = 0;
  for (const a of R.teams) {
    assert.ok(a.kits.home && a.kits.away && a.kits.gk, a.name);
    for (const b of R.teams) {
      if (a === b || (Number(a.id) + Number(b.id)) % 7) continue;
      pairs += 1;
      const k = kitsMod.matchKits(a, b);
      if (kitsMod.kitContrast(k.home, k.away) < kitsMod.KIT_CLASH) clash += 1;
      if (kitsMod.kitContrast(k.homeGk, k.away) < 25) keepers += 1;
    }
  }
  assert.ok(R.teams.filter(t => t.kits.gk2).length >= 270, 'casi todos tienen buzo alternativo de arquero');
  assert.ok(clash / pairs < 0.001, `camisetas que se confunden: ${clash} de ${pairs}`);
  assert.ok(keepers / pairs < 0.005, `arqueros parecidos al rival: ${keepers} de ${pairs}`);
});

test('datos: lectura centralizada y versión de caché ligada al contenido', () => {
  const v = DATA.source.version;
  assert.match(v, /^[0-9a-f]{10}$/);
  assert.ok(DATA_URL.endsWith(`?v=${v}`), 'roster.js pide la versión generada');
  const html = fs.readFileSync(path.join(ROOT, 'games/shootout-cup/index.html'), 'utf8');
  assert.ok(html.includes(`equipos.json?v=${v}`), 'la precarga del HTML coincide');
  // Ningún otro módulo del juego lee la base: entrenamiento, amistosos, competiciones, IA y vista previa usan el mismo roster.
  const files = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
  walk(path.join(ROOT, 'js', 'shootout-cup'));
  // Sólo código (cadenas), no comentarios que mencionan el archivo.
  const readers = files.filter(f => /['"`][^'"`\n]*(equipos\.json|All (players|squads) exported)/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(readers.map(f => path.relative(ROOT, f).replace(/\\/g, '/')), ['js/shootout-cup/data/roster.js']);
  assert.equal((fs.readFileSync(path.join(ROOT, 'js', 'shootout-cup', 'app.js'), 'utf8').match(/loadRoster\(/g) || []).length, 1, 'una sola carga por sesión');
  // Un jugador puede figurar en dos planteles de la base: el generador lo avisa, no lo oculta.
  const clubs = new Map();
  for (const t of DATA.teams) if (!t.national && t.league !== '9002') for (const id of t.squadIds) clubs.set(id, (clubs.get(id) || 0) + 1);
  for (const [id, n] of clubs) if (n > 1) assert.ok(DATA.issues.duplicatedClubPlayers[id], `${id} está en dos clubes y el generador no lo avisó`);
  assert.ok(DATA.issues.squads.every(i => !i.excluded), 'ningún equipo publicado quedó excluido por plantel incompleto');
});

// ── Música ───────────────────────────────────────────────────────────────────
function fakeCtx(log) {
  const param = (v = 1) => ({ value: v, setTargetAtTime(x) { this.value = x; }, setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime(x) { this.value = x; }, cancelScheduledValues() {} });
  const node = () => ({ connect(n) { return n; } });
  return class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = node(); log.push(['ctx']); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    createGain() { return { ...node(), gain: param() }; }
    createDynamicsCompressor() { return { ...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }; }
    createBufferSource() { return { ...node(), playbackRate: param(), start() {}, stop() {} }; }
    createMediaElementSource(el) { log.push(['source', el.src]); return node(); }
    decodeAudioData() { return Promise.resolve({ duration: 1 }); }
  };
}
function fakeMedia(log, { fail = false } = {}) {
  return () => {
    const handlers = {};
    const el = {
      paused: true, currentTime: 0, volume: 1, loop: false, src: '',
      addEventListener(type, fn) { handlers[type] = fn; },
      play() {
        log.push(['play', el.src]);
        if (fail) { handlers.error?.(); return Promise.reject(new Error('404')); }
        el.paused = false; return Promise.resolve();
      },
      pause() { log.push(['pause']); el.paused = true; },
    };
    log.push(['element']);
    return el;
  };
}
function timers() {
  const q = new Map(); let n = 0;
  return { set: (fn) => { n += 1; q.set(n, fn); return n; }, clear: (id) => q.delete(id), flush() { for (const [id, fn] of [...q]) { q.delete(id); fn(); } } };
}
const manifest = (music) => async (url) => (url.endsWith('sonidos.json') ? { ok: true, json: async () => ({ files: {}, ...(music === undefined ? {} : { music }) }) } : { ok: false, status: 404 });
const flush = () => new Promise(r => setTimeout(r, 0));

test('música: no suena antes del primer gesto, arranca una vez y no se duplica al cambiar de menú', async () => {
  const log = []; const t = timers();
  const audio = createAudio({ AudioContextImpl: fakeCtx(log), fetchImpl: manifest({ file: 'menu-music.mp3', gain: 0.8 }), createMediaElement: fakeMedia(log), storage: null, setTimer: t.set, clearTimer: t.clear });
  await audio.prepare();
  audio.setMusicScene('menu');
  assert.equal(log.filter(e => e[0] === 'play').length, 0, 'sin gesto no hay reproducción (autoplay)');
  audio.unlock(); await flush();
  assert.equal(audio.musicStatus, 'playing');
  for (let i = 0; i < 5; i += 1) { audio.setMusicScene('menu'); audio.unlock(); }
  await flush();
  assert.equal(log.filter(e => e[0] === 'element').length, 1, 'un solo <audio>');
  assert.equal(log.filter(e => e[0] === 'play').length, 1, 'no se reinicia al navegar entre menús');
  const d = audio.debugState().music;
  assert.ok(d.src.endsWith('/assets/audio/penales/menu-music.mp3'));
  assert.ok(Math.abs(d.gain - 0.6 * 0.8) < 1e-9, 'volumen de música × ganancia del manifiesto');
});

test('música: baja con fundido en el partido, queda en pausa en el mismo punto y vuelve con fundido', async () => {
  const log = []; const t = timers();
  const audio = createAudio({ AudioContextImpl: fakeCtx(log), fetchImpl: manifest({ file: 'menu-music.mp3' }), createMediaElement: fakeMedia(log), storage: null, setTimer: t.set, clearTimer: t.clear });
  await audio.prepare(); audio.unlock(); await flush();
  const el = () => audio.debugState().music;
  audio.setMusicScene('match');
  assert.equal(el().gain, 0, 'objetivo 0 (con rampa)');
  assert.equal(el().paused, false, 'durante el fundido sigue sonando');
  t.flush();
  assert.equal(el().paused, true, 'al terminar el fundido queda en pausa (no detenida)');
  assert.equal(audio.musicStatus, 'paused');
  audio.setMusicScene('match'); t.flush();
  assert.equal(log.filter(e => e[0] === 'pause').length, 1);
  audio.setMusicScene('menu'); await flush();
  assert.equal(el().paused, false);
  assert.equal(log.filter(e => e[0] === 'element').length, 1, 'continúa el mismo elemento (misma posición)');
  // Volver al menú ANTES de que termine el fundido: no se pausa.
  audio.setMusicScene('match'); audio.setMusicScene('menu'); t.flush();
  assert.equal(el().paused, false);
  assert.ok(MUSIC_FADE.out >= 1 && MUSIC_FADE.in >= 1.5, 'transiciones suaves');
});

test('música: interruptor y volumen propios, guardados; el silencio general también la silencia', async () => {
  const log = []; const t = timers();
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const audio = createAudio({ AudioContextImpl: fakeCtx(log), fetchImpl: manifest({ file: 'menu-music.mp3' }), createMediaElement: fakeMedia(log), storage, setTimer: t.set, clearTimer: t.clear });
  await audio.prepare(); audio.unlock(); await flush();
  audio.setMusicVolume(0.3);
  assert.ok(Math.abs(audio.debugState().music.gain - 0.3) < 1e-9);
  audio.setMusicEnabled(false); t.flush();
  assert.equal(audio.debugState().music.paused, true, 'desactivada: se pausa');
  audio.setMuted(true);
  assert.equal(audio.debugState().master, 0, 'la música pasa por el volumen general');
  const saved = JSON.parse(store.get('laqp-penales-audio-v1'));
  assert.equal(saved.musicOn, false); assert.equal(saved.music, 0.3);
  const again = createAudio({ AudioContextImpl: fakeCtx(log), fetchImpl: manifest({ file: 'menu-music.mp3' }), createMediaElement: fakeMedia(log), storage });
  assert.equal(again.musicEnabled, false); assert.equal(again.musicVolume, 0.3); assert.equal(again.muted, true);
  audio.setMuted(false); audio.setMusicEnabled(true); await flush();
  assert.equal(audio.debugState().music.paused, false);
  assert.equal(audio.ambienceVolume, 1, 'el ambiente no cambia');
  assert.equal(audio.effectsVolume, 1, 'los efectos no cambian');
});

test('música: sin archivo (404) o desactivada en el manifiesto el juego sigue sin errores', async () => {
  const log = []; const t = timers();
  const info = console.info; console.info = () => {};
  const missing = createAudio({ AudioContextImpl: fakeCtx(log), fetchImpl: manifest({ file: 'menu-music.mp3' }), createMediaElement: fakeMedia(log, { fail: true }), storage: null, setTimer: t.set, clearTimer: t.clear });
  await missing.prepare(); missing.unlock(); await flush();
  console.info = info;
  assert.equal(missing.musicStatus, 'missing');
  for (let i = 0; i < 3; i += 1) { missing.setMusicScene('match'); missing.setMusicScene('menu'); missing.unlock(); }
  t.flush(); await flush();
  assert.equal(log.filter(e => e[0] === 'element').length, 1, 'no reintenta ni crea más elementos');
  assert.equal(missing.play('kick'), false, 'los efectos siguen funcionando igual (sin archivo: silencio)');
  const off = createAudio({ AudioContextImpl: fakeCtx(log), fetchImpl: manifest(null), createMediaElement: fakeMedia(log), storage: null });
  await off.prepare(); off.unlock(); await flush();
  assert.equal(off.musicStatus, 'off');
  assert.equal(log.filter(e => e[0] === 'element').length, 1, '"music": null no carga nada');
  const noWebAudio = createAudio({ AudioContextImpl: undefined, fetchImpl: manifest({ file: 'menu-music.mp3' }), createMediaElement: fakeMedia(log), storage: null, setTimer: t.set, clearTimer: t.clear });
  await noWebAudio.prepare(); noWebAudio.unlock(); await flush();
  assert.equal(noWebAudio.musicStatus, 'playing', 'sin Web Audio suena igual (volumen directo)');
  noWebAudio.setMuted(true);
  assert.equal(noWebAudio.debugState().music.gain, 0);
});

test('música: el manifiesto real la registra en la ruta indicada y la UI tiene sus controles', () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'audio', 'penales', 'sonidos.json'), 'utf8'));
  assert.equal(m.music.file, 'menu-music.mp3');
  assert.equal(MUSIC_FILE, 'menu-music.mp3');
  assert.ok(!m.files.music, 'la música no es un efecto (no se decodifica entera en memoria)');
  const html = fs.readFileSync(path.join(ROOT, 'games/shootout-cup/index.html'), 'utf8');
  for (const id of ['sc-music-on', 'sc-vol-music', 'sc-music-note']) assert.ok(html.includes(`id="${id}"`), id);
  const app = fs.readFileSync(path.join(ROOT, 'js', 'shootout-cup', 'app.js'), 'utf8');
  assert.ok(app.includes("audio.setMusicScene(name === 'play' ? 'match' : 'menu')"), 'escena según la pantalla');
  assert.ok(app.includes('audio.setMusicHidden(document.hidden)'));
});
