/**
 * Ahorcado Futbolero — reglas puras (sin DOM), compartidas por la interfaz y las pruebas.
 *
 * El plantel llega preparado por Herramientas/Generadores/ahorcado_plantel.cjs:
 * filas [id, nombre, respuesta, media, posición, país, club, competiciones, edad].
 * La normalización de letras es idéntica a letterKey de js/hangman/ahorcado-core.js y a
 * private.hangman_key() del servidor: A–Z sin acentos, Ñ=N, Ø=O, Ł=L, Đ/Ð=D.
 *
 * El puntaje que se calcula aquí es sólo para práctica y Versus local. El
 * Individual competitivo se juega y liquida en el servidor; nunca se envía
 * un puntaje calculado por el navegador.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LAQPHangmanRules = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_ERRORS = 7;
  const ROUNDS = 10;
  const HINT_ERRORS = [5, 6];
  const ERROR_STEP = 0.09;
  const HARDCORE = 1.35;
  const MIN_OVERALL = 40;
  const MAX_OVERALL = 99;
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  // Mismos niveles que la curaduría y el servidor. Cambiarlos exige cambiar los tres.
  const LEVELS = Object.freeze([
    Object.freeze({ id: 'easy', min: 82, max: 99, base: 100, versus: 1 }),
    Object.freeze({ id: 'medium', min: 75, max: 81, base: 180, versus: 2 }),
    Object.freeze({ id: 'hard', min: 68, max: 74, base: 280, versus: 3 }),
    Object.freeze({ id: 'impossible', min: 40, max: 67, base: 400, versus: 4 }),
  ]);
  const ROW = Object.freeze({ id: 0, name: 1, answer: 2, overall: 3, position: 4, country: 5, club: 6, leagues: 7, age: 8 });

  const SPECIAL = { ø: 'o', Ø: 'O', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ð: 'd', Ð: 'D', ı: 'i', ħ: 'h', Ħ: 'H' };

  /** Tecla A–Z de un carácter visible, o '' si es separador (espacio, guion, apóstrofo). */
  function letterOf(char) {
    const plain = (SPECIAL[char] || char).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    return /^[A-Z]$/.test(plain) ? plain : '';
  }

  /** Clave sin separadores: identifica la respuesta para evitar repeticiones. */
  function answerKey(text) {
    return Array.from(String(text || '')).map(letterOf).join('');
  }

  /** Texto para búsquedas sin distinguir acentos ni mayúsculas. */
  function searchText(text) {
    return Array.from(String(text || '')).map(char => SPECIAL[char] || char).join('')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function tierOf(overall) {
    return LEVELS.findIndex(level => overall >= level.min && overall <= level.max);
  }

  /** Puntos de una ronda individual: base × (1 − 0,09 × errores) × 1,35 si Hardcore, redondeado una vez. */
  function individualPoints(tier, errors, hardcore, won) {
    if (!won || tier < 0 || errors >= MAX_ERRORS) return 0;
    return Math.round(LEVELS[tier].base * (1 - ERROR_STEP * errors) * (hardcore ? HARDCORE : 1));
  }

  /** Versus: suma sólo quien acierta, según la media efectiva; sin penalizaciones ni bonus. */
  function versusPoints(tier, won) {
    return won && tier >= 0 ? LEVELS[tier].versus : 0;
  }

  /* ── Filtros ───────────────────────────────────────────────────────── */

  function catalog(data) {
    const byName = (map, label) => (a, b) => label(map, a).localeCompare(label(map, b), 'es');
    const nameOf = (map, id) => Array.isArray(map[id]) ? (map[id][0] || id) : String(map[id] || id);
    const leagueIds = Object.keys(data.leagues).sort(byName(data.leagues, nameOf));
    const national = new Set(data.nationalCompetitions || []);
    return {
      zones: ['europe', 'america', 'asia', 'africa', 'oceania', 'other'],
      leagues: leagueIds,
      clubLeagues: leagueIds.filter(id => !national.has(id)),
      nationalLeagues: leagueIds.filter(id => national.has(id)),
      countries: Object.keys(data.countries).sort(byName(data.countries, nameOf)),
      clubs: Object.keys(data.clubs).sort(byName(data.clubs, nameOf)),
    };
  }

  /** Filtros por defecto: preset mundial del nivel indicado. */
  function presetFilters(cat, level = 0) {
    return {
      level, min: LEVELS[level].min, max: LEVELS[level].max,
      zones: new Set(cat.zones), leagues: new Set(cat.leagues), countries: new Set(cat.countries), clubs: new Set(cat.clubs),
    };
  }

  /** ¿Se apartó del preset exacto? Cualquier restricción vuelve la partida de práctica. */
  function isCustom(filters, cat) {
    const level = LEVELS[filters.level];
    return !level || filters.min !== level.min || filters.max !== level.max
      || filters.zones.size !== cat.zones.length || filters.leagues.size !== cat.leagues.length
      || filters.countries.size !== cat.countries.length || filters.clubs.size !== cat.clubs.length;
  }

  function validRange(filters) {
    return Number.isInteger(filters.min) && Number.isInteger(filters.max)
      && filters.min >= MIN_OVERALL && filters.max <= MAX_OVERALL && filters.min <= filters.max;
  }

  /**
   * Intersección de campos; dentro de cada campo las opciones se suman.
   * Basta con una competición seleccionada del futbolista. «Todos los clubes»
   * no restringe (los futbolistas sin club entran por su selección).
   */
  function filterRows(data, filters, cat) {
    if (!validRange(filters)) return [];
    const allClubs = filters.clubs.size === cat.clubs.length;
    return data.rows.filter(row => row[ROW.overall] >= filters.min && row[ROW.overall] <= filters.max
      && filters.zones.has(data.zones[row[ROW.country]] || 'other')
      && filters.countries.has(row[ROW.country])
      && (allClubs || filters.clubs.has(row[ROW.club]))
      && row[ROW.leagues].some(id => filters.leagues.has(id)));
  }

  function distinctAnswers(rows) {
    return new Set(rows.map(row => answerKey(row[ROW.answer]))).size;
  }

  /** Sorteo sin repetir respuestas dentro de la partida (por clave normalizada, además del ID). */
  function pick(rows, usedKeys, random = Math.random) {
    const free = rows.filter(row => !usedKeys.has(answerKey(row[ROW.answer])));
    return free.length ? free[Math.floor(random() * free.length)] : null;
  }

  /* ── Ronda ─────────────────────────────────────────────────────────── */

  function newRound(row) {
    return { row, key: answerKey(row[ROW.answer]), guessed: '', errors: 0, won: false, over: false };
  }

  /**
   * Aplica una letra. Repetir una letra o tocar algo que no es A–Z no cambia nada
   * ni penaliza. Revela todas las apariciones a la vez.
   */
  function guess(round, raw) {
    const letter = String(raw || '').toUpperCase();
    if (round.over || letter.length !== 1 || !ALPHABET.includes(letter) || round.guessed.includes(letter)) {
      return { changed: false, hit: false, count: 0 };
    }
    round.guessed += letter;
    const count = Array.from(round.key).filter(char => char === letter).length;
    if (!count) round.errors += 1;
    round.won = Array.from(round.key).every(char => round.guessed.includes(char));
    round.over = round.won || round.errors >= MAX_ERRORS;
    return { changed: true, hit: count > 0, count };
  }

  /** Pistas visibles: 0 ninguna, 1 posición (quinto error), 2 además club o selección y edad (sexto). */
  function hintLevel(errors, hardcore) {
    if (hardcore) return 0;
    return errors >= HINT_ERRORS[1] ? 2 : errors >= HINT_ERRORS[0] ? 1 : 0;
  }

  /** Celdas de la respuesta: separadores visibles desde el principio, letras ocultas hasta acertarlas. */
  function cells(round, reveal = false) {
    return Array.from(round.row[ROW.answer]).map(char => {
      const letter = letterOf(char);
      if (!letter) return { char, separator: true };
      const shown = reveal || round.guessed.includes(letter);
      return { char, letter, shown, missed: reveal && !round.guessed.includes(letter) };
    });
  }

  return {
    MAX_ERRORS, ROUNDS, HINT_ERRORS, ERROR_STEP, HARDCORE, MIN_OVERALL, MAX_OVERALL, ALPHABET, LEVELS, ROW,
    letterOf, answerKey, searchText, tierOf, individualPoints, versusPoints,
    catalog, presetFilters, isCustom, validRange, filterRows, distinctAnswers, pick,
    newRound, guess, hintLevel, cells,
  };
}));
