/**
 * Motor de audio de Tanda Final (Web Audio API, sin dependencias).
 *
 * - Sólo se cargan los archivos listados en el manifiesto `assets/audio/penales/sonidos.json`
 *   ({ "files": { "kick": ["kick-1.mp3", { "file": "kick-2.mp3", "start": 0.06, "gain": 1.5 }] } }).
 *   Si el manifiesto o un archivo faltan, el juego sigue igual y en silencio: nunca espera ni
 *   falla por un sonido.
 * - Cada entrada puede ser un nombre de archivo o un objeto (todo se aplica al reproducir;
 *   los archivos no se modifican):
 *     start / end  → tramo útil en segundos (saltea silencios y alinea el ataque con la acción)
 *     gain         → nivelación de volumen del archivo (lineal)
 *     fadeOut      → fundido de salida en segundos (efectos largos)
 *     crossfade    → en bucles, fundido cruzado entre repeticiones (evita el «corte»)
 *     localOnly    → sólo suena en localhost (material sin licencia verificada)
 * - Grafo: fuente → voz → grupo (ambience | crowd | sfx | ui) → master → compresor → salida.
 *   El compresor evita picos cuando se superponen gol + red + hinchada.
 * - Cada sonido define volumen, variantes, voces máximas, enfriamiento y variación de tono.
 *   Si un sonido opcional no existe, puede usar otro como `fallback` (p. ej. travesaño → poste).
 * - Bucles («capas»): se crean al pedirlos y su volumen se mueve con rampas suaves
 *   (`setLayer`), así el ambiente reacciona a la tanda sin cortes.
 * - Reproducción automática: el AudioContext se crea/reanuda en `unlock()`, que debe llamarse
 *   desde un gesto del usuario (clic, toque o tecla).
 * - Música de los menús (`setMusicScene`): UNA canción en bucle, registrada en el manifiesto
 *   como `"music": { "file": "menu-music.mp3", "gain": 1 }`. Se reproduce en streaming con un
 *   único <audio> (no se decodifica entera en memoria) conectado al master: el volumen general
 *   y el silencio la afectan, pero no las capas ni los efectos (`stopLayers` no la toca).
 *   Escena 'menu' → entra con fundido; 'match' → baja con fundido y queda en pausa en el mismo
 *   punto (al volver sigue desde ahí). Si el archivo no existe, queda en silencio en esa
 *   sesión (`musicStatus === 'missing'`) sin reintentos ni errores.
 */
export const AUDIO_BASE = '/assets/audio/penales/';
export const MANIFEST_URL = `${AUDIO_BASE}sonidos.json`;
/** Canción de los menús: assets/audio/penales/menu-music.mp3 (se puede cambiar en el manifiesto). */
export const MUSIC_FILE = 'menu-music.mp3';
/** Fundidos de la música (s): al empezar un partido y al volver a los menús. */
export const MUSIC_FADE = Object.freeze({ out: 1.2, in: 2.0 });

/**
 * Catálogo de sonidos. `essential` = conviene conseguirlo primero.
 * Reemplazos (`fallback`): SÓLO entre sonidos con el mismo significado físico (travesaño ↔
 * poste, rechazo ↔ atajada, silbato final ↔ silbato). Una reacción del público nunca usa
 * otra reacción distinta: si falta, se omite (mejor silencio que un festejo equivocado).
 */
export const SOUND_BANK = Object.freeze({
  'crowd-ambience': { group: 'ambience', volume: 0.55, loop: true, essential: true },
  'crowd-tension':  { group: 'ambience', volume: 0.5, loop: true },
  whistle:          { group: 'sfx', volume: 0.7, cooldown: 0.3, essential: true },
  'whistle-end':    { group: 'sfx', volume: 0.75, fallback: 'whistle' },
  kick:             { group: 'sfx', volume: 0.9, maxVoices: 2, pitch: 0.05, essential: true },
  net:              { group: 'sfx', volume: 0.75, maxVoices: 2, pitch: 0.04, essential: true },
  post:             { group: 'sfx', volume: 0.85, maxVoices: 2, pitch: 0.03, essential: true },
  crossbar:         { group: 'sfx', volume: 0.85, fallback: 'post', fallbackRate: 0.88 },
  'glove-catch':    { group: 'sfx', volume: 0.85, pitch: 0.05, essential: true },
  'glove-parry':    { group: 'sfx', volume: 0.85, pitch: 0.05, fallback: 'glove-catch', fallbackRate: 1.1 },
  'crowd-goal':     { group: 'crowd', volume: 0.85, maxVoices: 1, essential: true },
  'crowd-miss':     { group: 'crowd', volume: 0.75, maxVoices: 1, essential: true },
  'crowd-save':     { group: 'crowd', volume: 0.8, maxVoices: 1 },   // ovación de atajada: sin archivo todavía
  win:              { group: 'crowd', volume: 0.9, maxVoices: 1 },   // festejo de campeón: sin archivo todavía
  lose:             { group: 'crowd', volume: 0.75, maxVoices: 1 },  // lamento final: sin archivo todavía
  'ui-tick':        { group: 'ui', volume: 0.35, cooldown: 0.06 },
});

const GROUPS = { ambience: 0.8, crowd: 0.9, sfx: 1, ui: 0.6 };
const STORE_KEY = 'laqp-penales-audio-v1';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function isLocalHost() {
  try {
    const { protocol, hostname } = globalThis.location || {};
    return protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]', ''].includes(hostname ?? '');
  } catch { return false; }
}

function normalizeEntry(entry) {
  const e = typeof entry === 'string' ? { file: entry } : entry;
  if (!e || typeof e.file !== 'string' || !/^[\w.\/-]+\.(mp3|ogg|m4a|wav|webm)$/i.test(e.file) || e.file.includes('..')) return null;
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    file: e.file,
    start: Math.max(0, num(e.start, 0)),
    end: e.end === undefined ? null : num(e.end, null),
    gain: clamp(num(e.gain, 1), 0, 4),
    fadeOut: Math.max(0, num(e.fadeOut, 0)),
    crossfade: Math.max(0, num(e.crossfade, 0)),
    localOnly: !!e.localOnly,
  };
}

function defaultStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

export function createAudio({
  bank = SOUND_BANK,
  manifestUrl = MANIFEST_URL,
  baseUrl = AUDIO_BASE,
  AudioContextImpl = globalThis.AudioContext || globalThis.webkitAudioContext,
  fetchImpl = globalThis.fetch?.bind(globalThis),
  storage = defaultStorage(),
  random = Math.random,
  allowLocalOnly = isLocalHost(),
  createMediaElement = () => (typeof globalThis.Audio === 'function' ? new globalThis.Audio() : null),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  // volume = general · ambience = ambiente del estadio · effects = efectos y reacciones del público
  // music = música de los menús (musicOn la activa/desactiva sin tocar el resto)
  let settings = { volume: 0.8, muted: false, ambience: 1, effects: 1, music: 0.6, musicOn: true };
  try { settings = { ...settings, ...JSON.parse(storage?.getItem(STORE_KEY) || '{}') }; } catch { /* sin storage */ }
  for (const k of ['volume', 'ambience', 'effects']) settings[k] = Number.isFinite(Number(settings[k])) ? clamp(Number(settings[k]), 0, 1) : 1;
  settings.music = Number.isFinite(Number(settings.music)) ? clamp(Number(settings.music), 0, 1) : 0.6;
  settings.muted = !!settings.muted;
  settings.musicOn = settings.musicOn !== false;

  let ctx = null;
  let master = null;
  const groups = {};
  const buffers = new Map();      // nombre → [{ buffer, start, end, gain, fadeOut, crossfade }]
  const voices = new Map();       // nombre → [{ src, gain, end }]
  const lastPlay = new Map();     // nombre → ctx.currentTime
  const lastVariant = new Map();
  const layers = new Map();       // nombre → { gain, src, level, sources, timer, nextAt }
  let loading = null;
  let manifest = null;            // promesa del manifiesto (se pide una sola vez)
  let status = 'idle';            // idle | loading | ready | unavailable
  // Música: un solo elemento <audio> para toda la sesión (nunca se duplica).
  const music = {
    entry: { file: MUSIC_FILE, gain: 1 }, // el manifiesto puede cambiarlo o desactivarlo (null)
    el: null, node: null, gain: null,
    scene: 'menu', hidden: false, unlocked: false,
    status: 'idle',               // idle | loading | playing | paused | missing | off | blocked
    stopTimer: null,
  };

  const save = () => { try { storage?.setItem(STORE_KEY, JSON.stringify(settings)); } catch { /* sin storage */ } };
  const masterLevel = () => (settings.muted ? 0 : settings.volume);
  const groupMix = (name) => (name === 'ambience' ? settings.ambience : settings.effects);
  function applyGroups() {
    for (const [name, node] of Object.entries(groups)) node.gain.value = GROUPS[name] * groupMix(name);
  }
  /** Aplica volumen/silencio al instante (también con el audio suspendido en pausa). */
  function applyMaster() {
    if (!master) return;
    try { master.gain.cancelScheduledValues?.(ctx.currentTime); } catch { /* sin automatización */ }
    master.gain.value = masterLevel();
  }

  function buildGraph() {
    ctx = new AudioContextImpl();
    const comp = ctx.createDynamicsCompressor?.();
    master = ctx.createGain();
    master.gain.value = masterLevel();
    if (comp) {
      comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4;
      comp.attack.value = 0.005; comp.release.value = 0.25;
      master.connect(comp); comp.connect(ctx.destination);
    } else master.connect(ctx.destination);
    for (const [name, level] of Object.entries(GROUPS)) {
      groups[name] = ctx.createGain();
      groups[name].gain.value = level * groupMix(name);
      groups[name].connect(master);
    }
  }

  function readManifest() {
    if (!manifest) {
      manifest = (async () => {
        if (!fetchImpl) return {};
        try {
          const res = await fetchImpl(manifestUrl, { cache: 'no-cache' });
          if (!res.ok) return {};
          const data = await res.json();
          return data && typeof data === 'object' ? data : {};
        } catch { return {}; }
      })().then((data) => {
        if ('music' in data && !music.el) {
          const e = data.music === null ? null : normalizeEntry(data.music);
          music.entry = e && (!e.localOnly || allowLocalOnly) ? e : null;
          if (!music.entry) music.status = 'off';
        }
        return data;
      });
    }
    return manifest;
  }

  async function loadManifest() {
    const data = await readManifest();
    return data && typeof data.files === 'object' && data.files ? data.files : {};
  }

  /* ── Música de los menús ───────────────────────────────── */
  const musicTarget = () => (settings.musicOn && music.scene === 'menu' && !music.hidden && music.entry
    ? settings.music * music.entry.gain : 0);

  function musicElement() {
    if (music.el || music.status === 'missing' || !music.entry) return music.el;
    const el = createMediaElement();
    if (!el) { music.status = 'missing'; return null; }
    el.loop = true;               // bucle nativo del navegador (un solo archivo, sin copias)
    el.preload = 'auto';
    el.addEventListener?.('error', () => {
      music.status = 'missing';
      console.info(`[Shootout Cup] Música no disponible (${baseUrl}${music.entry?.file}): los menús siguen en silencio.`);
    });
    el.src = baseUrl + music.entry.file;
    if (ctx?.createMediaElementSource) {
      try {
        music.node = ctx.createMediaElementSource(el);
        music.gain = ctx.createGain();
        music.gain.gain.value = 0;
        music.node.connect(music.gain).connect(master);
      } catch { music.node = null; music.gain = null; }
    }
    music.el = el;
    return el;
  }

  function rampMusic(target, fade) {
    const now = ctx.currentTime;
    try { music.gain.gain.cancelScheduledValues?.(now); music.gain.gain.setValueAtTime?.(music.gain.gain.value, now); } catch { /* sin automatización */ }
    music.gain.gain.setTargetAtTime(target, now, Math.max(0.01, fade / 4));
  }

  /** Lleva la música a su volumen objetivo con un fundido (o la pausa si el objetivo es 0). */
  function updateMusic(fade = MUSIC_FADE.in) {
    const target = musicTarget();
    const el = music.el;
    if (music.stopTimer !== null) { clearTimer(music.stopTimer); music.stopTimer = null; }
    if (target <= 0) {
      if (!el) return;
      if (music.gain && ctx) rampMusic(0, fade);
      else el.volume = 0;
      // Pausa (no detiene): al volver a los menús sigue desde el mismo punto.
      music.stopTimer = setTimer(() => {
        music.stopTimer = null;
        if (musicTarget() > 0) return;
        if (!el.paused) el.pause();
        if (music.status === 'playing' || music.status === 'loading') music.status = 'paused';
      }, Math.round(fade * 1000) + 120);
      return;
    }
    if (!music.unlocked || music.status === 'missing') return;   // esperar el primer gesto
    const node = musicElement();
    if (!node) return;
    if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
    if (music.gain && ctx) rampMusic(target, fade);
    else node.volume = clamp(target * masterLevel(), 0, 1);       // sin Web Audio: sin fundido
    if (node.paused) {
      music.status = 'loading';
      let p;
      try { p = node.play(); } catch (error) { p = Promise.reject(error); }
      Promise.resolve(p).then(() => { if (music.status === 'loading') music.status = 'playing'; })
        .catch(() => { if (music.status === 'loading') music.status = 'blocked'; });   // reintenta en el próximo gesto
    } else if (music.status !== 'missing') music.status = 'playing';
  }

  async function loadAll() {
    status = 'loading';
    const files = await loadManifest();
    const jobs = [];
    for (const [name, list] of Object.entries(files)) {
      if (!bank[name] || !Array.isArray(list)) continue;
      for (const raw of list) {
        const entry = normalizeEntry(raw);
        if (!entry || (entry.localOnly && !allowLocalOnly)) continue;
        jobs.push((async () => {
          try {
            const res = await fetchImpl(baseUrl + entry.file);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
            const end = Math.min(buffer.duration, entry.end ?? buffer.duration);
            const start = Math.min(entry.start, Math.max(0, end - 0.02));
            if (!buffers.has(name)) buffers.set(name, []);
            buffers.get(name).push({ ...entry, buffer, start, end });
          } catch (error) {
            console.warn(`[Tanda Final] Sonido no disponible: ${entry.file}`, error?.message || error);
          }
        })());
      }
    }
    await Promise.all(jobs);
    status = buffers.size ? 'ready' : 'unavailable';
    // Las capas pedidas antes de que terminara la carga arrancan ahora.
    for (const [name, layer] of layers) if (!layer.src && layer.level > 0) startLayerSource(name, layer);
    return buffers.size;
  }

  /** Busca el sonido o su reemplazo. */
  function resolve(name) {
    const def = bank[name];
    if (!def) return null;
    if (buffers.get(name)?.length) return { name, def, list: buffers.get(name), rate: 1, vol: 1 };
    if (def.fallback && buffers.get(def.fallback)?.length) {
      return { name, def, list: buffers.get(def.fallback), rate: def.fallbackRate ?? 1, vol: def.fallbackVolume ?? 1 };
    }
    return null;
  }

  function pick(name, list) {
    if (list.length === 1) return list[0];
    let i = Math.floor(random() * list.length);
    if (i === lastVariant.get(name)) i = (i + 1) % list.length;
    lastVariant.set(name, i);
    return list[i];
  }

  /**
   * Bucle con fundido cruzado: cada repetición del tramo [start, end] entra y sale con un
   * fundido de `crossfade` s y se superpone con la siguiente, así no se oye el empalme.
   * Se programa por adelantado con el reloj del AudioContext (respeta pausas/suspensiones).
   */
  function scheduleLoop(layer, clip, when) {
    const len = clip.end - clip.start;
    const xf = Math.min(clip.crossfade || 0, len / 3);
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = clip.buffer;
    g.gain.value = xf ? 0 : clip.gain;
    if (xf) {
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(clip.gain, when + xf);
      g.gain.setValueAtTime(clip.gain, when + len - xf);
      g.gain.linearRampToValueAtTime(0, when + len);
    }
    src.connect(g).connect(layer.gain);
    src.start(when, clip.start, len);
    layer.sources.push(src);
    src.onended = () => { layer.sources = layer.sources.filter(x => x !== src); };
    return len - xf;
  }

  function pumpLoop(name, layer, clip) {
    if (!ctx || layers.get(name) !== layer) return;
    while (layer.nextAt - ctx.currentTime < 4) layer.nextAt += scheduleLoop(layer, clip, layer.nextAt);
    layer.timer = setTimeout(() => pumpLoop(name, layer, clip), 1000);
    layer.timer?.unref?.();
  }

  function startLayerSource(name, layer) {
    const r = resolve(name);
    if (!ctx || !r) return;
    if (!layer.gain) {
      layer.gain = ctx.createGain();
      layer.gain.gain.value = 0;
      layer.gain.connect(groups[bank[name].group] || groups.ambience);
      layer.gain.gain.setTargetAtTime(layer.level * (bank[name].volume ?? 1), ctx.currentTime, 0.6);
    }
    const clip = pick(name, r.list);
    layer.sources = layer.sources || [];
    layer.src = true;
    if (clip.crossfade) {
      layer.nextAt = ctx.currentTime + 0.05;
      pumpLoop(name, layer, clip);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = clip.buffer;
    src.loop = true;
    src.loopStart = clip.start;
    src.loopEnd = clip.end;
    src.connect(layer.gain);
    src.start(0, clip.start);
    layer.sources.push(src);
  }

  return {
    get volume() { return settings.volume; },
    get muted() { return settings.muted; },
    get status() { return status; },
    get loadedCount() { return buffers.size; },
    has(name) { return !!resolve(name); },

    /** Pide el manifiesto por adelantado (sin audio): así el primer gesto ya sabe qué música usar. */
    prepare() { return readManifest().then(() => undefined); },

    /** Llamar desde un gesto del usuario. Nunca bloquea al juego. */
    unlock() {
      music.unlocked = true;
      if (!AudioContextImpl) {
        status = 'unavailable';
        updateMusic();            // sin Web Audio la música igual puede sonar (sin fundidos)
        return Promise.resolve(0);
      }
      try {
        if (!ctx) buildGraph();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      } catch { status = 'unavailable'; return Promise.resolve(0); }
      // La música arranca DENTRO del gesto (requisito de iOS/Safari para <audio>.play()).
      updateMusic();
      if (!loading) loading = loadAll().catch(() => { status = 'unavailable'; return 0; });
      return loading;
    },

    /**
     * Apaga con un fundido corto las voces activas de esos sonidos (p. ej. la reacción del
     * público del penal anterior cuando arranca el siguiente).
     */
    fadeOut(names, seconds = 0.4) {
      if (!ctx) return 0;
      const now = ctx.currentTime;
      let n = 0;
      for (const name of names) {
        const list = voices.get(name) || [];
        for (const v of list) {
          if (v.end <= now) continue;
          try {
            v.gain.gain.cancelScheduledValues?.(now);
            v.gain.gain.setValueAtTime(v.gain.gain.value, now);
            v.gain.gain.linearRampToValueAtTime(0, now + seconds);
            v.src.stop(now + seconds + 0.02);
            v.end = now + seconds;
            n += 1;
          } catch { /* ya terminó */ }
        }
      }
      return n;
    },

    /** Efecto puntual. opts: { volume (0-1), rate, delay (s) } */
    play(name, opts = {}) {
      if (!ctx || ctx.state !== 'running' || settings.muted) return false;
      const r = resolve(name);
      if (!r) return false;
      const now = ctx.currentTime;
      const def = r.def;
      if (def.cooldown && now - (lastPlay.get(name) ?? -1) < def.cooldown) return false;
      lastPlay.set(name, now);
      // Limita voces simultáneas del mismo sonido (corta la más vieja con un fundido corto).
      const active = (voices.get(name) || []).filter(v => v.end > now);
      while (active.length >= (def.maxVoices ?? 3)) {
        const old = active.shift();
        try { old.gain.gain.setTargetAtTime(0, now, 0.02); old.src.stop(now + 0.1); } catch { /* ya terminó */ }
      }
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      const clip = pick(name, r.list);
      src.buffer = clip.buffer;
      const jitter = def.pitch ? 1 + (random() * 2 - 1) * def.pitch : 1;
      src.playbackRate.value = clamp((opts.rate ?? 1) * r.rate * jitter, 0.5, 2);
      const level = clamp((def.volume ?? 1) * r.vol * (opts.volume ?? 1) * clip.gain, 0, 3);
      gain.gain.value = level;
      src.connect(gain).connect(groups[def.group] || groups.sfx);
      const at = now + Math.max(0, opts.delay || 0);
      const len = clip.end - clip.start;
      const real = len / src.playbackRate.value;
      if (clip.fadeOut) {
        const f = Math.min(clip.fadeOut, real);
        gain.gain.setValueAtTime(level, at + real - f);
        gain.gain.linearRampToValueAtTime(0, at + real);
      }
      src.start(at, clip.start, len);
      active.push({ src, gain, end: at + real });
      voices.set(name, active);
      return true;
    },

    /**
     * Capa en bucle (ambiente, tensión). level 0-1 con rampa suave.
     * opts: { ramp (s, constante de tiempo), at (s de demora) }
     */
    setLayer(name, level, opts = {}) {
      const def = bank[name];
      if (!def?.loop) return;
      level = clamp(level, 0, 1);
      let layer = layers.get(name);
      if (!layer) {
        if (!ctx) { layers.set(name, { gain: null, src: null, level }); return; }
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(groups[def.group] || groups.ambience);
        layer = { gain, src: null, level };
        layers.set(name, layer);
      } else if (!layer.gain && ctx) {
        layer.gain = ctx.createGain();
        layer.gain.gain.value = 0;
        layer.gain.connect(groups[def.group] || groups.ambience);
      }
      layer.level = level;
      if (!ctx) return;
      if (!layer.src && level > 0) startLayerSource(name, layer);
      const t = ctx.currentTime + Math.max(0, opts.at || 0);
      layer.gain.gain.setTargetAtTime(level * (def.volume ?? 1), t, Math.max(0.01, opts.ramp ?? 0.6));
    },

    /** Detiene todas las capas (volver al menú). */
    stopLayers() {
      if (!ctx) { layers.clear(); return; }
      const now = ctx.currentTime;
      for (const layer of layers.values()) {
        clearTimeout(layer.timer);
        if (layer.gain) layer.gain.gain.setTargetAtTime(0, now, 0.15);
        for (const src of layer.sources || []) { try { src.stop(now + 0.8); } catch { /* ya detenida */ } }
      }
      layers.clear();
    },

    /** Diagnóstico (sólo lectura) para pruebas automatizadas. */
    debugState() {
      return {
        ctx: ctx?.state || 'none',
        master: master ? master.gain.value : null,
        loaded: [...buffers.keys()],
        active: ctx ? [...voices].flatMap(([name, list]) => list.filter(v => v.end > ctx.currentTime).map(() => name)) : [],
        layers: [...layers].map(([name, l]) => ({ name, level: l.level, gain: l.gain?.gain.value ?? 0, sources: (l.sources || []).length })),
        music: {
          status: music.status, scene: music.scene, src: music.el?.src || null,
          paused: music.el ? music.el.paused : true, time: music.el?.currentTime ?? 0,
          gain: music.gain ? music.gain.gain.value : (music.el?.volume ?? 0), target: musicTarget(),
          elements: music.el ? 1 : 0,
        },
      };
    },

    /* Música de los menús */
    get musicEnabled() { return settings.musicOn; },
    get musicVolume() { return settings.music; },
    get musicStatus() { return music.status; },
    get musicFile() { return music.entry ? baseUrl + music.entry.file : null; },
    /** 'menu' (suena) | 'match' (baja con fundido y queda en pausa). Llamarla de más no duplica nada. */
    setMusicScene(scene) {
      const next = scene === 'match' ? 'match' : 'menu';
      if (next === music.scene && (next === 'match' || ['playing', 'loading', 'missing', 'off'].includes(music.status))) return;
      music.scene = next;
      updateMusic(next === 'match' ? MUSIC_FADE.out : MUSIC_FADE.in);
    },
    /** Pestaña oculta: la música se pausa (y vuelve al mostrarla). */
    setMusicHidden(hidden) {
      if (music.hidden === !!hidden) return;
      music.hidden = !!hidden;
      updateMusic(hidden ? 0.3 : MUSIC_FADE.in);
    },
    setMusicEnabled(on) {
      settings.musicOn = !!on;
      save();
      updateMusic(on ? 1 : 0.5);
    },
    setMusicVolume(v) {
      settings.music = clamp(Number(v) || 0, 0, 1);
      save();
      updateMusic(0.25);
    },
    suspend() { if (ctx?.state === 'running') ctx.suspend().catch(() => {}); },
    resume() { if (ctx?.state === 'suspended') ctx.resume().catch(() => {}); },

    get ambienceVolume() { return settings.ambience; },
    get effectsVolume() { return settings.effects; },
    /** kind: 'ambience' | 'effects' (0-1). */
    setMix(kind, v) {
      if (kind !== 'ambience' && kind !== 'effects') return;
      settings[kind] = clamp(Number(v) || 0, 0, 1);
      applyGroups();
      save();
    },
    setVolume(v) {
      settings.volume = clamp(Number(v) || 0, 0, 1);
      applyMaster();
      if (music.el && !music.gain) updateMusic(0);   // sin Web Audio el volumen va al elemento
      save();
    },
    setMuted(m) {
      settings.muted = !!m;
      applyMaster();
      if (music.el && !music.gain) updateMusic(0);
      save();
    },
  };
}
