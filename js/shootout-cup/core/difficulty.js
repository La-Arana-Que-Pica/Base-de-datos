/**
 * Dificultad: parámetros por nivel (todo lo ajustable por nivel está acá).
 *
 * V3: tres niveles. Cada columna conserva EXACTAMENTE los valores de la V2:
 *   Fácil = Amateur (V2 nivel 1) · Normal = Clase mundial (V2 nivel 3) · Difícil = Mito (V2 nivel 5).
 *
 * `difficultyParams(level)` acepta niveles fraccionarios (1 … 3) para que las futuras
 * competiciones suban la exigencia ronda a ronda sin saltos (ver `progressiveLevel`).
 * Ningún parámetro le da información extra a la CPU: sólo cambian velocidades,
 * tiempos, ambición y precisión, con las mismas reglas físicas que el usuario.
 */
export const LEVELS = Object.freeze([
  { id: 1, key: 'facil', label: 'Fácil' },
  { id: 2, key: 'normal', label: 'Normal' },
  { id: 3, key: 'dificil', label: 'Difícil' },
]);

export const DEFAULT_LEVEL = 2;

// Columnas: Fácil, Normal, Difícil.
export const DIFFICULTY_TABLE = Object.freeze({
  // ── Patear ──
  aimSpeed:        [0.8, 1.05, 1.36],     // multiplicador de la flecha en TODO su recorrido
  powerSpeed:      [0.8, 1.1, 1.45],      // la potencia exige más precisión en niveles altos
  cpuReaction:     [0.30, 0.22, 0.165],   // s hasta que el arquero rival lee la pelota
  cpuReadWeight:   [0.0, 1.2, 2.4],       // cuánto aprende el arquero rival de tus tendencias
  cpuGuessRate:    [0.55, 0.7, 0.82],     // probabilidad de que el arquero rival se juegue a un lado
  cpuKeeperSpeed:  [0.88, 1.0, 1.08],     // multiplicador de velocidad del arquero rival
  // ── Atajar ──
  // El indicador (pelota semitransparente) aparece `markerLeadMs` antes del remate y dura
  // `markerMs`. Calibrado por simulación: ver Herramientas/Pruebas/penales.test.mjs → «balance atajar».
  markerLeadMs:    [500, 380, 330],
  markerMs:        [520, 360, 250],
  markerAlpha:     [0.85, 0.7, 0.55],     // opacidad del indicador
  markerJitter:    [0, 0.04, 0.1],        // m: el indicador es «aproximado» en niveles altos
  cpuAmbition:     [0.38, 0.64, 0.86],    // cuánto busca el pateador rival los ángulos
  cpuTimingSigma:  [0.12, 0.085, 0.062],  // error (unidades de flecha/barra) del pateador rival
  cpuPower:        [0.58, 0.7, 0.8],      // potencia media del pateador rival
});

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function difficultyParams(level = DEFAULT_LEVEL) {
  const lv = clamp(Number(level) || DEFAULT_LEVEL, 1, LEVELS.length);
  const i = Math.floor(lv) - 1;
  const t = lv - Math.floor(lv);
  const out = { level: lv };
  for (const [key, col] of Object.entries(DIFFICULTY_TABLE)) {
    const a = col[i];
    const b = col[Math.min(col.length - 1, i + 1)];
    out[key] = a + (b - a) * t;
  }
  const level0 = LEVELS[Math.round(lv) - 1];
  out.key = level0.key;
  out.label = level0.label;
  return out;
}

/** Nivel (id 1-3) a partir de su clave ('facil' | 'normal' | 'dificil'). */
export function levelFromKey(key) {
  return LEVELS.find(l => l.key === key)?.id ?? DEFAULT_LEVEL;
}

/**
 * Migración de configuraciones guardadas.
 * V3 guarda `level: 'facil' | 'normal' | 'dificil'`. Las configuraciones V1/V2 guardaban
 * `difficulty: 1-5` (Amateur, Profesional, Clase mundial, Leyenda, Mito):
 *   1 → Fácil · 2 Profesional y 3 → Normal · 4 Leyenda y 5 → Difícil.
 * Cualquier valor desconocido cae en Normal.
 */
export const LEGACY_LEVEL_MAP = Object.freeze({ 1: 'facil', 2: 'normal', 3: 'normal', 4: 'dificil', 5: 'dificil' });

export function migrateLevelKey(saved) {
  if (saved && LEVELS.some(l => l.key === saved.level)) return saved.level;
  const legacy = Number(saved?.difficulty);
  return LEGACY_LEVEL_MAP[legacy] || LEVELS[DEFAULT_LEVEL - 1].key;
}

/**
 * Preparado para competiciones: nivel efectivo según la ronda.
 * base = dificultad elegida; stage = 0 … stages-1 (p. ej. octavos → final).
 */
export function progressiveLevel(base, stage, stages, spread = 0.6) {
  if (!stages || stages <= 1) return clamp(base, 1, LEVELS.length);
  return clamp(base + spread * (stage / (stages - 1)), 1, LEVELS.length);
}
