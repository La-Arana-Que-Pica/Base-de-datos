/* Ahorcado Futbolero · «La noche del 10». Interfaz; las reglas viven en js/hangman/ahorcado-rules.js
 * y el ranking competitivo en js/hangman/ahorcado-ranking.js (el servidor decide y liquida). */
(function () {
  'use strict';
  const R = window.LAQPHangmanRules;
  const T = window.LAQPHangmanText;
  const RANK = window.LAQPHangmanRanking || null;
  const STORE = window.LAQPEntertainmentStore || null;
  const SAVE_KEY = 'laqp-ahorcado-v1';
  const RESUME_KEY = 'laqp-ahorcado-resume-v1';
  const PREFS_KEY = 'laqp-ahorcado-audio-v1';
  const LANG_KEYS = ['laqpDatabaseLanguage', 'laqpLanguage'];
  const MODES = ['Individual', 'Versus aleatorio', 'Versus clásico'];
  const LEVEL_NAMES = ['Fácil', 'Medio', 'Difícil', 'Imposible'];
  const ROWS_KEYS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
  const ZONE_NAMES = { europe: 'Europa', america: 'América', asia: 'Asia', africa: 'África', oceania: 'Oceanía', other: 'Sin clasificar' };
  const TAB_NAMES = { leagues: 'Ligas', countries: 'Países', clubs: 'Clubes' };
  const app = document.getElementById('hg-app');
  const $ = selector => app.querySelector(selector);

  let lang = readLanguage();
  let data = null;
  let cat = null;
  let screen = 'loading';
  let mode = 0;
  let filters = null;
  let hard = false;
  let pairs = 3;
  let tab = 'leagues';
  let pool = [];
  let answers = 0;
  let match = null;
  let pick = null;
  let busy = false;
  let notice = '';
  let saved = loadSaved();
  const prefs = loadPrefs();

  /* ── Utilidades ─────────────────────────────────────────────────── */

  const LOGO = { es: ['AHORCADO', 'FUTBOLERO'], en: ['FOOTBALL', 'HANGMAN'], pt: ['FORCA', 'FUTEBOL'], it: ['IMPICCATO', 'CALCIO'], ar: ['خمّن', 'اللاعب'] };
  function readLanguage() {
    // Cada idioma tiene su URL (/en/games/hangman/…): la página manda sobre la preferencia guardada.
    const own = document.documentElement.dataset.pageLocales && document.documentElement.dataset.pageLanguage;
    if (T.LANGS.includes(own)) return own;
    try {
      for (const key of LANG_KEYS) {
        const value = String(localStorage.getItem(key) || '').toLowerCase().split('-')[0];
        if (T.LANGS.includes(value)) return value;
      }
    } catch { /* almacenamiento bloqueado */ }
    return 'es';
  }
  const t = (key, params) => T.text(key, lang, params);
  const locale = () => (lang === 'ar' ? 'ar-u-nu-latn' : lang);
  const num = value => Number(value || 0).toLocaleString(locale());
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const btn = (label, act, cls = '', extra = '') => `<button type="button" class="${cls}" data-act="${act}" ${extra}>${label}</button>`;
  const localName = (map, id) => {
    const value = map[id];
    if (Array.isArray(value)) return value[T.LANGS.indexOf(lang)] || value[0] || '';
    return value || '';
  };
  const countryLabel = id => localName(data.countries, id) || `${t('Código')} ${id} · ${t('Sin clasificar')}`;
  const teamLabel = row => (row[R.ROW.club] && data.clubs[row[R.ROW.club]]) || countryLabel(row[R.ROW.country]);
  const positionLabel = code => localName(data.positions || {}, code) || code;
  const player = i => `${t('Jugador')} ${i + 1}`;
  const total = () => (mode ? pairs * 2 : R.ROUNDS);
  const custom = () => R.isCustom(filters, cat);
  const inMatch = () => ['play', 'end', 'pass', 'look', 'secret'].includes(screen);

  function loadSaved() {
    try {
      const value = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (value && value.version === 1) {
        return { version: 1, stats: Object.assign({ matches: 0, roundsWon: 0, roundsLost: 0, bestScore: 0, bestStreak: 0 }, value.stats), lastConfig: value.lastConfig || null, recent: value.recent || [], match: value.match && value.match.v === 2 ? value.match : null };
      }
    } catch { /* datos dañados o almacenamiento bloqueado */ }
    return { version: 1, stats: { matches: 0, roundsWon: 0, roundsLost: 0, bestScore: 0, bestStreak: 0 }, lastConfig: null, recent: [], match: null };
  }

  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(saved)); } catch { /* sin almacenamiento: sólo no se recuerda */ }
    if (STORE) {
      const m = saved.match;
      STORE.writeResume(RESUME_KEY, m ? { label: `${T.text('Ronda', 'es')} ${m.log.length + 1} ${T.text('de', 'es')} ${R.ROUNDS} · ${m.score} pts`, href: '/games/hangman/#continuar' } : null);
    }
  }

  function loadPrefs() {
    const fallback = { fx: true, music: false, motion: true };
    try { return Object.assign(fallback, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); } catch { return fallback; }
  }

  /* ── Audio original sintetizado (sin muestras ni descargas) ──────── */

  let ctx = null;
  let loop = null;
  let beat = 0;
  function note(midi, loud = 0.04, dur = 0.15, delay = 0, type = 'triangle') {
    if (!ctx || document.hidden || ctx.state !== 'running') return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const at = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(loud, at + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + dur + 0.01);
  }
  const MELODY = [74, 0, 77, 81, 0, 77, 76, 0, 74, 0, 70, 0, 72, 74, 0, 77, 81, 0, 84, 0, 81, 79, 77, 0, 76, 0, 72, 74, 0, 76, 0, 69];
  function unlock() {
    if (!prefs.fx && !prefs.music) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!ctx && Context) ctx = new Context();
    if (ctx && ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {});
    if (prefs.music && !loop) {
      loop = window.setInterval(() => {
        if (document.hidden) return;
        const step = beat++ % 32;
        const bass = [38, 34, 41, 36][step >> 3];
        if ([0, 3, 4, 6].includes(step % 8)) note(bass, 0.052, 0.22);
        if (step % 4 === 2) note(bass + 19, 0.02, 0.1, 0, 'square');
        if (MELODY[step]) note(MELODY[step], 0.028, 0.2);
      }, 145);
    }
  }
  const CUES = { yes: [72, 79], no: [47, 40], hint: [86, 89, 86], round: [69, 76], win: [72, 76, 79, 84, 91], loss: [65, 64, 60, 53], tap: [71] };
  function cue(kind) {
    if (prefs.fx) CUES[kind].forEach((midi, i) => note(midi, 0.066, 0.21, i * 0.087, kind === 'no' ? 'sawtooth' : 'triangle'));
  }
  function togglePref(key) {
    prefs[key] = !prefs[key];
    if (key === 'music' && !prefs.music) { window.clearInterval(loop); loop = null; }
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* sin almacenamiento */ }
    document.documentElement.classList.toggle('hg-still', !prefs.motion);
    unlock();
    cue('tap');
    renderBar(key);
  }
  document.addEventListener('pointerdown', unlock);
  document.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (prefs.fx || prefs.music) ctx.resume().catch(() => {});
  });
  window.addEventListener('pagehide', () => { window.clearInterval(loop); loop = null; if (ctx) ctx.close().catch(() => {}); ctx = null; });

  /* ── Horca clásica y el 10 (geometría fija 340 × 300) ─────────────── */

  function horca(n = 7, mood = '') {
    const win = mood === 'win';
    const loss = n === 7 && mood === 'sad';
    const parts = [
      '<g fill="none"><path d="M222 27V91Q222 123 189 133Q176 164 222 165Q268 164 255 133L222 102" stroke-width="11"/><path d="M222 27V91Q222 123 189 133Q176 164 222 165Q268 164 255 133L222 102" stroke="#ffcd68" stroke-width="6"/><path stroke="#b77537" d="M217 46l10 -4m-10 15 10-4m-10 15 10-4"/><path stroke="#ffca62" stroke-width="8" d="M214 74h16m-16 8h16"/></g>',
      `<g><path d="M178 109Q159 99 166 122Q172 132 182 127M266 109Q285 99 278 122Q272 132 262 127" fill="#f99e63"/><path fill="#ffbb7e" d="M177 95Q179 59 222 60Q266 59 267 95L264 124Q259 151 222 151Q185 151 180 124Z"/><path fill="#352340" d="M178 116L166 90 153 83 173 72 162 64 191 62 185 43 211 55 239 42 236 54Q279 51 280 91L265 114 259 86 232 79 213 93 213 81 187 97 181 116Z"/><path fill="#754785" stroke="none" d="M183 69L205 68 199 58 227 66 200 72Z"/><path d="M174 87Q206 72 272 80L271 92Q214 85 175 99Z" fill="#ff7345"/>${loss ? '<path d="M194 106l12 12m0-12-12 12m32 0 12-12m-12 0 12 12" fill="none"/>' : win ? '<path d="M194 114q6-13 12 0m20 0q6-13 12 0" fill="none"/>' : '<path d="M200 107v8m31-8v8" stroke-width="8"/>'}<path d="M186 124h10m43 0h10" stroke="#ed6a53"/><path d="${n >= 5 && !win && mood ? 'M206 137q9-15 21 0Z' : 'M203 126q13 29 26 0Z'}" fill="#ff637e"/>${loss ? '<path d="M275 132l14-9 -4 12 12-1m-141-27-11-10 1 11-9-3" stroke="#ffdb55" fill="none"/>' : ''}</g>`,
      '<g><path fill="#20e6bf" d="M201 145L221 150 243 145 249 200 194 200Z"/><path d="M194 191L247 158 247 170 194 203Z" fill="#fff" stroke="none"/><path d="M195 197H248L253 216H225L221 209 217 216H190Z" fill="#7345da"/><text x="221" y="187" text-anchor="middle" stroke="none" fill="#1c1833" font-family="Impact,\'Arial Black\',sans-serif" font-size="29">10</text></g>',
    ];
    for (const side of [1, -1]) parts.push(`<g transform="translate(221 0) scale(${side} 1)"><path d="M-36 155L-68 189Q-86 213-63 211L-53 199 -23 176" fill="#ffba7c"/><path d="M-20 145Q-27 142-49 164L-29 185 -22 178" fill="#21e9c1"/><path d="M-43 160L-26 177" stroke="#fff"/></g>`);
    for (const side of [1, -1]) parts.push(`<g transform="translate(221 0) scale(${side} 1)"><path d="M-26 214L-42 245 -23 255 -9 214Z" fill="white"/><path d="M-31 226L-18 232" stroke="#20c9ae"/><path fill="#ff774a" d="M-41 238L-20 249 -27 264 -69 246Q-70 236-41 238Z"/><path d="M-63 249l-1 3m13 2-1 3m15 3-1 3"/></g>`);
    // Orden de aparición: soga, cabeza, camiseta del 10 y pantalón, brazos y piernas con botines.
    const order = [0, 5, 6, 3, 4, 2, 1];
    const pieces = order.map(i => (i < n && !(win && i === 0) ? `<g data-piece="${i}">${parts[i]}</g>` : '')).join('');
    return `<svg class="character ${mood}" viewBox="0 0 340 300" aria-hidden="true" focusable="false" stroke="#17112d" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><ellipse cx="170" cy="287" rx="157" ry="10" stroke="none" fill="#17112d88"/><g fill="#9565ed"><path d="M56 92L130 18 145 27 63 110Z"/><path d="M42 273V10H65V273Z"/><path d="M27 13H260V34H27Z"/><path d="M29 17H254M48 43V261" stroke="#d9baff" stroke-width="4"/><path d="M26 274L47 236H61L87 274" fill="#6544af"/><path d="M14 273H306L320 290H7Z"/><path d="M22 278H300" stroke="#c5a4ff" stroke-width="4"/><circle cx="53" cy="24" r="6" fill="white"/><circle cx="126" cy="24" r="5" fill="white"/><path d="M211 32V11H233V32Z" fill="#ff8652"/></g><g class="swing"><path d="M222 31V70" stroke="#ffca62" stroke-width="7" opacity="${n && !win ? 1 : 0}"/><g transform="translate(31 37) scale(.86)">${pieces}</g></g>${win ? '<path d="M115 97l-13-11m34-16 5-13m148 23 15-12m-14 140 16 7m-191-12 12-9" stroke="#ffe757" stroke-width="9"/>' : ''}</svg>`;
  }

  /* ── Estado de elegibilidad y filtros ───────────────────────────── */

  function rankedUser() { return Boolean(window.LAQPAuth && window.LAQPAuth.user); }
  function eligible() { return mode === 0 && !custom() && Boolean(RANK && RANK.enabled) && rankedUser(); }
  function status() {
    if (mode) return t('Local · Sin ranking');
    if (custom()) return t('Práctica · Sin ranking');
    if (!RANK || !RANK.enabled) return t('Práctica · Ranking en preparación');
    if (!rankedUser()) return t('Práctica · Iniciá sesión para competir');
    return t('Competitivo · Ranking mundial');
  }
  function refresh() {
    pool = R.filterRows(data, filters, cat);
    answers = R.distinctAnswers(pool);
  }
  function setPreset(level) {
    filters = R.presetFilters(cat, level);
    refresh();
  }
  function countBox() {
    const invalid = !R.validRange(filters);
    const missing = !invalid && answers < total();
    const login = !mode && !custom() && RANK && RANK.enabled && !rankedUser();
    return `<div class="count" role="status"><b>${num(pool.length)}</b> ${t('futbolistas')} · ${num(answers)} ${t('respuestas')}<small>${esc(status())}${invalid ? ' · ' + t('Rango de media inválido') : missing ? ' · ' + t('Faltan respuestas distintas') : ''}</small>${login ? btn(t('Iniciar sesión'), 'login', 'quiet link') : ''}</div>`;
  }

  /* ── Pantallas ──────────────────────────────────────────────────── */

  function back() {
    const label = screen === 'setup' || screen === 'rank' ? 'Inicio' : screen === 'filters' ? 'Volver' : 'Salir';
    return btn(`<span aria-hidden="true">‹</span> ${t(label)}`, screen === 'filters' ? 'to-setup' : 'home', 'quiet');
  }

  function viewMenu() {
    const resume = saved.match || (match && match.server && match.server.status !== 'closed');
    const sub = ['10 rondas · Récord y ranking', '2 locales · Sortea el juego', '2 locales · Elegí el rival secreto'];
    return `<section class="intro"><div><em>★ LAqP ARCADE ★</em><h1 dir="${lang === 'ar' ? 'rtl' : 'ltr'}">${LOGO[lang][0]}<br><span>${LOGO[lang][1]}</span></h1><p>${t('Adiviná al futbolista letra por letra. ¡Tenés 7 intentos fallidos!')}</p></div>${horca(0)}</section>`
      + `<section class="panel lobby"><h2>${t('Elegí tu partido')}</h2>`
      + (resume ? btn(`<span>${t('Partida en curso')}<small>${esc(resumeLabel())}</small></span><strong aria-hidden="true">›</strong>`, 'resume', 'lane resume') : '')
      + MODES.map((name, i) => btn(`<b class="symbol" aria-hidden="true">${['★', '⚡', '?'][i]}</b><span>${t(name)}<small>${t(sub[i])}</small></span><strong aria-hidden="true">›</strong>`, 'setup', `lane c${i}`, `data-arg="${i}"`)).join('')
      + btn(`<span aria-hidden="true">♛</span>　${t('Ranking y estadísticas')}`, 'rank', 'rankbtn') + '</section>';
  }

  function resumeLabel() {
    if (match && match.server) return `${t('Ronda')} ${match.server.round} / ${R.ROUNDS} · ${num(match.server.score)} pts`;
    const m = saved.match;
    return m ? `${t('Ronda')} ${Math.min(m.log.length + 1, R.ROUNDS)} / ${R.ROUNDS} · ${num(m.score)} pts` : '';
  }

  function viewSetup() {
    const tiers = R.LEVELS.map((level, i) => btn(`${t(LEVEL_NAMES[i])}<small><bdi dir="ltr">${level.min} – ${level.max} · ${mode ? level.versus : level.base} pts</bdi></small>`, 'preset', `d${i}${filters.level === i && !custom() ? ' active' : ''}`, `data-arg="${i}" aria-pressed="${filters.level === i && !custom()}"`)).join('');
    const rounds = mode ? `<h3>${t('Rondas por persona')}</h3><div class="rounds">${[1, 3, 5].map(n => btn(String(n), 'pairs', pairs === n ? 'active' : '', `data-arg="${n}" aria-pressed="${pairs === n}"`)).join('')}</div>` : '';
    return `<section class="panel wide">${back()}<h2>${t(MODES[mode])}</h2><h3>${t('Dificultad')} · ${t('Media')}</h3><div class="tiers">${tiers}</div>`
      + btn(`<span aria-hidden="true">⚙</span>　${t('Filtros avanzados')}　·　<bdi dir="ltr">${filters.min} – ${filters.max}</bdi>　<span aria-hidden="true">›</span>`, 'filters', 'strip')
      + rounds
      + `<label class="strip"><input type="checkbox" data-act="hard" ${hard ? 'checked' : ''}> Hardcore ${mode ? '' : '×1.35'} · ${t(hard ? 'Sin pistas' : 'Pistas con 5 y 6 errores')}</label>`
      + `<div id="hg-num">${countBox()}</div>` + btn(`${t('Jugar')}　<span aria-hidden="true">▶</span>`, 'start', 'primary', answers < total() || !R.validRange(filters) ? 'disabled' : '') + '</section>';
  }

  function option(field, id, label) {
    return `<label><input type="checkbox" data-act="flip" data-field="${field}" data-arg="${esc(id)}" ${filters[field].has(id) ? 'checked' : ''}><bdi>${esc(label)}</bdi></label>`;
  }
  function labelFor(field, id) {
    if (field === 'zones') return t(ZONE_NAMES[id]);
    if (field === 'leagues') return data.leagues[id];
    if (field === 'countries') return countryLabel(id);
    return data.clubs[id];
  }
  function listMarkup(query = '') {
    const q = R.searchText(query);
    const match = id => !q || R.searchText(labelFor(tab, id)).includes(q);
    if (tab === 'leagues') {
      return [['Clubes', 'clubLeagues'], ['Selecciones', 'nationalLeagues']].map(([title, group]) => `<article>${t(title)}${btn('+ ' + t('Incluir'), 'group', '', `data-arg="${group}" data-on="1"`)}${btn('− ' + t('Excluir'), 'group', '', `data-arg="${group}" data-on="0"`)}</article>`
        + cat[group].filter(match).map(id => option('leagues', id, labelFor('leagues', id))).join('')).join('');
    }
    return cat[tab].filter(match).map(id => option(tab, id, labelFor(tab, id))).join('') || `<p>${t('Sin coincidencias')}</p>`;
  }
  function viewFilters() {
    return `<section class="panel wide filter">${back()}${btn(t('Restablecer'), 'reset', 'quiet')}<h2>${t('Filtros avanzados')}</h2>`
      + `<div class="range">${t('Media')} ${btn('40 – 99', 'all-range')} ${['min', 'max'].map(k => `<label>${t(k === 'min' ? 'mín.' : 'máx.')} <input type="number" inputmode="numeric" min="40" max="99" data-act="range" data-arg="${k}" value="${filters[k]}"></label>`).join(' ')}</div>`
      + `<h3>${t('Nacionalidad')}</h3><div class="zones">${btn(t('Mundo'), 'zones-all')}${btn(t('Ninguno'), 'zones-none')}${cat.zones.map(id => option('zones', id, labelFor('zones', id))).join('')}</div>`
      + `<div class="tabs" role="group">${Object.keys(TAB_NAMES).map(key => btn(t(TAB_NAMES[key]), 'tab', tab === key ? 'active' : '', `data-arg="${key}" aria-pressed="${tab === key}"`)).join('')}</div>`
      + `<div class="search"><input id="hg-q" type="search" autocomplete="off" placeholder="${t('Buscar')}" aria-label="${t('Buscar')} · ${t(TAB_NAMES[tab])}">${btn(t('Todos'), 'tab-all')}${btn(t('Ninguno'), 'tab-none')}</div>`
      + `<div id="hg-list" class="list">${listMarkup()}</div><div id="hg-num">${countBox()}</div>${btn(t('Aplicar'), 'to-setup', 'primary')}</section>`;
  }

  function hud() {
    const r = match.server ? match.server.round : match.index;
    const shown = mode ? Math.ceil(r / 2) : r;
    const score = mode ? [0, 1].map(i => `<b class="${i === match.guesser ? 'on' : ''}">${player(i)} · ${num(match.score[i])}</b>`).join('　') : `<bdi dir="ltr">${num(match.server ? match.server.score : match.score[0])} pts</bdi>`;
    return `<div class="hud">${back()}<b>${t('Ronda')} ${shown} / ${mode ? pairs : R.ROUNDS}</b><span>${score}</span></div>`;
  }

  function viewPrivacy() {
    const picking = screen === 'look';
    const who = picking ? 1 - match.guesser : match.guesser;
    const text = picking
      ? `${player(match.guesser)} · ${t('Apartá la mirada')}<br>${t('Juego limpio. Solo quien elige puede mirar.')}`
      : `${t('Adivina')} · ${t(hard ? 'Sin pistas' : 'Pistas con 5 y 6 errores')}`;
    return `<section class="panel wide center">${hud()}<strong class="seal" aria-hidden="true">${picking ? '?' : '▶'}</strong><em>${t(picking ? 'Elige en secreto' : 'Pasá el dispositivo')}</em><h2>${player(who)}</h2><p>${text}</p>${btn(t(picking ? 'Elegir' : 'Estoy listo'), picking ? 'to-secret' : 'ready', 'primary')}</section>`;
  }

  function viewSecret() {
    return `<section class="panel wide">${hud()}<h2>${player(1 - match.guesser)} · ${t('Elige en secreto')}</h2><p class="note">${t('Busca por nombre o apellido. Se muestran hasta 40 coincidencias.')}</p><input id="hg-q" type="search" autocomplete="off" spellcheck="false" placeholder="${t('Buscar')}" aria-label="${t('Buscar')}"><div id="hg-options" class="options" role="list"></div><div id="hg-commit"></div><p class="note">${t('Juego limpio: el dispositivo no oculta nada a quien lo inspeccione; confiamos en ustedes.')}</p></section>`;
  }
  function secretOptions(query) {
    const q = R.searchText(query);
    if (!q) return '';
    const found = [];
    for (let i = 0; i < pool.length && found.length < 40; i += 1) {
      const row = pool[i];
      if (match.used.has(R.answerKey(row[R.ROW.answer]))) continue;
      if (R.searchText(row[R.ROW.name] + ' ' + row[R.ROW.answer]).includes(q)) found.push(i);
    }
    return found.map(i => { const row = pool[i]; return btn(`<bdi>${esc(row[R.ROW.name])}</bdi> · <bdi>${esc(teamLabel(row))}</bdi> · ${row[R.ROW.overall]}`, 'choose', 'strip', `data-arg="${i}" role="listitem"`); }).join('') || `<p>${t('Sin coincidencias')}</p>`;
  }

  /** Vista común de una ronda, local o del servidor. */
  function currentView() {
    if (match.server) return match.server.view;
    const round = match.round;
    const done = round.over;
    const row = round.row;
    return {
      cells: R.cells(round, done), errors: round.errors, guessed: round.guessed, over: done, won: round.won,
      tier: R.tierOf(row[R.ROW.overall]), points: match.lastPoints,
      hint: R.hintLevel(round.errors, hard) && { level: R.hintLevel(round.errors, hard), position: row[R.ROW.position], club: row[R.ROW.club], country: row[R.ROW.country], age: row[R.ROW.age] },
      solution: done ? { name: row[R.ROW.name], overall: row[R.ROW.overall], position: row[R.ROW.position], club: row[R.ROW.club], country: row[R.ROW.country], age: row[R.ROW.age] } : null,
      result: key => (round.key.includes(key) ? 'good' : 'bad'),
    };
  }
  function factsOf(info, level = 2) {
    const team = (info.club && data.clubs[info.club]) || countryLabel(info.country);
    const facts = [positionLabel(info.position)];
    if (level >= 2) facts.push(team, `${info.age} ${t('años')}`);
    return facts;
  }
  function viewBoard() {
    const v = currentView();
    const done = v.over;
    const lettersCount = v.cells.filter(c => !c.separator).length;
    const len = v.cells.length;
    const hintText = hard ? t('Sin pistas') : v.hint ? `${t('Pistas')} · ${factsOf(v.hint, v.hint.level).map(esc).join(' · ')}` : t('Pistas con 5 y 6 errores');
    const title = done ? `<bdi dir="ltr">+${num(v.points)} pts</bdi>` : mode ? player(match.guesser) : `Hardcore ${hard ? '✓' : '×'}`;
    const kicker = done ? (v.won ? '¡Gol!' : '¡Se escapó!') : mode ? 'Adivina' : LEVEL_NAMES[v.tier];
    const word = v.cells.map(c => (c.separator ? `<i>${esc(c.char)}</i>` : `<span class="${c.missed ? 'lost' : ''}">${c.shown ? esc(c.char.toUpperCase()) : '&nbsp;'}</span>`)).join('');
    const spoken = v.cells.map(c => (c.separator ? (c.char === ' ' ? ' · ' : c.char) : c.shown ? c.char : '_')).join('');
    const status = done
      ? `<bdi>${esc(v.solution.name)}</bdi> · ${v.solution.overall} · ${factsOf(v.solution).map(item => `<bdi>${esc(item)}</bdi>`).join(' · ')}`
      : hintText;
    const keys = `<div dir="ltr" class="keys" role="group" aria-label="${t('Teclado')}">${ROWS_KEYS.map(line => `<div>${Array.from(line).map(key => {
      const used = v.guessed.includes(key);
      const cls = used ? v.result(key) : '';
      const label = used ? t(cls === 'good' ? 'Letra {l}, correcta' : 'Letra {l}, incorrecta', { l: key }) : t('Letra {l}', { l: key });
      return btn(key, 'key', cls, `data-arg="${key}" aria-label="${label}" ${used || busy ? 'disabled' : ''}`);
    }).join('')}</div>`).join('')}</div>`;
    const next = btn(`${t(isLastRound() ? 'Resultados' : 'Siguiente')}　<span aria-hidden="true">›</span>`, 'next', 'primary', busy ? 'disabled' : '');
    return `<section class="panel wide pitch">${hud()}<div class="scene">${horca(done ? 7 : v.errors, v.won ? 'win' : v.errors >= 5 ? 'sad' : '')}<div><em>${t(kicker)}</em><h3>${title}</h3>${t('Errores')} <span dir="ltr">${v.errors}/7</span><div class="meter" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<s class="${i < v.errors ? 'bad' : ''}"></s>`).join('')}</div></div></div>`
      + `<div dir="ltr" class="word" role="img" aria-label="${esc(t('Respuesta: {n} letras', { n: lettersCount }) + ' · ' + spoken)}" style="--size:${Math.min(8, 81 / len)}vw;--cap:${Math.min(54, 690 / len)}px">${word}</div>`
      + `<p class="facts">${status}</p>${notice ? `<p class="notice" role="alert">${esc(notice)}</p>` : ''}${done ? next : keys}</section>`;
  }
  function isLastRound() {
    if (match.server) return match.server.round >= R.ROUNDS;
    return match.index >= total();
  }

  function viewFinal() {
    const log = match.server ? match.server.log : match.log;
    const score = match.server ? [match.server.score] : match.score;
    const statusText = match.server ? t('Competitivo · Ranking mundial') : status();
    const solved = log.filter(entry => entry.points > 0).length;
    const headline = mode ? (score[0] === score[1] ? t('Empate') : `${t('Ganó')} · ${player(score[1] > score[0] ? 1 : 0)}`) : `${t('Aciertos')} ${solved}/${R.ROUNDS}`;
    return `<section class="panel wide center"><em>${esc(statusText)}</em><h2>${t('Final del partido')}</h2><strong class="result" dir="ltr">${mode ? score.join(' – ') : num(score[0]) + ' pts'}</strong><h3>${headline}</h3>`
      + (match.server ? `<p class="ok">${t('Tu partida competitiva quedó registrada.')}</p>` : '')
      + `<div class="line head"><b>${mode ? t('Jugador') : '№'}</b><span>${t('Jugador')}</span>${t('Errores')}<b>PTS</b></div>`
      + log.map((entry, i) => `<div class="line"><b>${mode ? entry.guesser + 1 : i + 1}</b><span><bdi>${esc(entry.name)}</bdi></span>${entry.errors}<b class="${entry.points ? 'on' : 'lost'}" dir="ltr">+${num(entry.points)}</b></div>`).join('')
      + btn(t('Revancha'), 'rematch', 'primary') + btn(t('Inicio'), 'home', 'quiet') + '</section>';
  }

  function viewRank() {
    const stats = saved.stats;
    const device = `<h3>${t('En este dispositivo')}</h3><div class="stats">${[['Partidas', stats.matches], ['Récord', stats.bestScore], ['Rondas ganadas', stats.roundsWon], ['Mejor racha', stats.bestStreak]].map(([k, v]) => `<div>${t(k)}<b>${num(v)}</b></div>`).join('')}</div>`;
    if (!RANK || !RANK.enabled) {
      return `<section class="panel wide">${back()}<h2>${t('Ranking y estadísticas')}</h2><em>${t('Práctica · Ranking en preparación')}</em><p class="note">${t('El ranking mundial todavía no está habilitado. Tus partidas cuentan como práctica y no se envían a ningún servidor.')}</p>${device}</section>`;
    }
    return `<section class="panel wide">${back()}<h2>${t('Ranking y estadísticas')}</h2><div id="hg-rank" class="split" aria-busy="true"><p><span class="hg-spinner" aria-hidden="true"></span> ${t('Cargando…')}</p></div>${device}</section>`;
  }

  async function fillRank(more) {
    const box = $('#hg-rank');
    if (!box) return;
    try {
      const board = await RANK.leaderboard(more || null);
      const me = rankedUser() ? await RANK.me() : null;
      if (screen !== 'rank') return;
      const rows = (more ? (fillRank.rows || []) : []).concat(board.rows);
      fillRank.rows = rows;
      fillRank.next = board.next;
      const line = (row, mine) => `<div class="line ${mine ? 'mine' : ''}"><b>${row.position}</b><span class="who">${row.avatar ? `<img src="${esc(row.avatar)}" alt="" width="28" height="28" loading="lazy">` : ''}<bdi>${esc(row.name)}</bdi></span><b dir="ltr">${num(row.points)}</b></div>`;
      const myId = me && me.user_id;
      const global = `<div><h3>♛ ${t('Global')}</h3>${rows.length ? rows.map(row => line(row, row.user_id === myId)).join('') : `<p>${t('Sin datos')}</p>`}${board.next ? btn(t('Ver más'), 'rank-more', 'quiet') : ''}${me && me.position && !rows.some(row => row.user_id === myId) ? `<small>${t('Tu lugar')}</small>${line(me, true)}` : ''}</div>`;
      let career = `<div><h3>${t('Mi carrera')}</h3><p>${t('Inicia sesión para ver tu carrera.')}</p>${btn(t('Iniciar sesión'), 'login', 'strip')}</div>`;
      if (me) {
        const pct = me.rounds ? Math.round((100 * me.solved) / me.rounds) : 0;
        const months = me.months || [];
        const values = months.map(m => (m.matches ? Math.round(m.points / m.matches) : null));
        const known = values.filter(v => v !== null);
        const max = Math.max(1, ...known);
        const points = values.map((v, i) => (v === null ? null : [10 + i * 60, 86 - (v / max) * 66]));
        const path = points.filter(Boolean).map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1].toFixed(1)}`).join(' ');
        const chart = known.length ? `<svg viewBox="0 0 320 94" role="img" aria-label="${esc(t('Puntos por partida') + ': ' + values.map(v => (v === null ? t('Sin datos') : v)).join(', '))}"><path fill="none" stroke="#29f6c4" stroke-width="3" d="${path}"/>${points.map((p, i) => (p ? `<text x="${p[0]}" y="${Math.max(12, p[1] - 6)}" text-anchor="middle" fill="white" font-size="13" direction="ltr">${values[i]}</text>` : '')).join('')}</svg>` : `<p>${t('Sin datos')}</p>`;
        career = `<div><h3>${t('Mi carrera')} · <bdi>${esc(me.name)}</bdi></h3><div class="stats">${[['Histórico', num(me.points)], ['Récord', num(me.best)], ['Partidas', num(me.matches)], ['Aciertos', me.rounds ? `${num(me.solved)}/${num(me.rounds)} · ${pct}%` : t('Sin datos')]].map(([k, v]) => `<div>${t(k)}<b dir="ltr">${v}</b></div>`).join('')}</div><small>${t('Puntos por partida')} · ${t('Últimos seis meses')}</small>${chart}</div>`;
      }
      box.removeAttribute('aria-busy');
      box.innerHTML = global + career;
    } catch {
      box.removeAttribute('aria-busy');
      box.innerHTML = `<p role="alert">${t('No se pudo conectar con el ranking. Tu partida sigue guardada en el servidor.')}</p>${btn(t('Reintentar'), 'rank-retry', 'strip')}`;
    }
  }

  const VIEWS = { menu: viewMenu, setup: viewSetup, filters: viewFilters, play: viewBoard, end: viewBoard, pass: viewPrivacy, look: viewPrivacy, secret: viewSecret, final: viewFinal, rank: viewRank };

  function paint(focusTarget) {
    if (screen === 'loading' || screen === 'error') return;
    app.className = `hg-stage ${screen}`;
    document.body.dataset.screen = screen;
    app.innerHTML = VIEWS[screen]();
    if (screen === 'secret' && pick !== null) commitMarkup();
    if (screen === 'rank' && RANK && RANK.enabled) fillRank();
    if (focusTarget) {
      const el = typeof focusTarget === 'string' ? app.querySelector(focusTarget) : null;
      (el || app).focus({ preventScroll: true });
    }
  }
  function show(next) {
    screen = next;
    notice = '';
    paint(true);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function announce(text) {
    const live = document.getElementById('hg-live');
    if (!live) return;
    live.textContent = '';
    window.setTimeout(() => { live.textContent = text; }, 30);
  }
  function renderBar(focusKey) {
    const bar = document.getElementById('hg-audio');
    if (!bar) return;
    const items = [['fx', '◖))', 'Efectos'], ['music', '♫', 'Música'], ['motion', '↯', 'Animación']];
    bar.innerHTML = items.map(([key, icon, label]) => `<button type="button" data-pref="${key}" aria-pressed="${prefs[key]}"><span aria-hidden="true">${icon}</span> ${t(label)}</button>`).join('');
    if (focusKey) bar.querySelector(`[data-pref="${focusKey}"]`).focus();
  }

  /* ── Partidas locales (práctica y Versus) ───────────────────────── */

  function home() {
    if (inMatch() && !confirm(match && match.server ? `${t('¿Abandonar la partida?')}\n${t('Abandonar cuenta como partida jugada con los puntos obtenidos hasta ahora.')}` : t('¿Abandonar la partida?'))) return;
    if (inMatch() && match && match.server) { abandonServer(); return; }
    if (inMatch() && mode === 0 && match && !match.server) { saved.match = null; persist(); }
    match = match && match.server && match.server.status !== 'closed' ? match : null;
    show('menu');
  }

  function startLocal() {
    if (answers < total() || !R.validRange(filters)) return;
    match = { mode, hard, index: 0, score: [0, 0], log: [], used: new Set(), guesser: 0, round: null, lastPoints: 0, streak: 0, bestStreak: 0 };
    saved.lastConfig = { mode, level: filters.level, hard };
    nextLocal();
  }

  function nextLocal() {
    if (match.index === total()) return finishLocal();
    match.guesser = mode ? match.index % 2 : 0;
    match.index += 1;
    match.lastPoints = 0;
    pick = null;
    cue('round');
    if (mode === 2) { match.round = null; show('look'); return; }
    const row = R.pick(pool, match.used);
    match.round = R.newRound(row);
    if (!mode) savePractice();
    show(mode ? 'pass' : 'play');
  }

  function hitLocal(letter) {
    const round = match.round;
    const result = R.guess(round, letter);
    if (!result.changed) return;
    afterGuess(letter, result.hit, result.count, round.errors);
    if (round.over) {
      const tier = R.tierOf(round.row[R.ROW.overall]);
      const points = mode ? R.versusPoints(tier, round.won) : R.individualPoints(tier, round.errors, hard, round.won);
      match.lastPoints = points;
      match.score[match.guesser] += points;
      match.used.add(round.key);
      match.log.push({ name: round.row[R.ROW.name], errors: round.errors, points, guesser: match.guesser });
      if (!mode) {
        match.streak = round.won ? match.streak + 1 : 0;
        match.bestStreak = Math.max(match.bestStreak, match.streak);
        saved.stats[round.won ? 'roundsWon' : 'roundsLost'] += 1;
        saved.stats.bestStreak = Math.max(saved.stats.bestStreak, match.bestStreak);
        savePractice();
      }
      endRound(round.won);
    } else {
      if (!mode) savePractice();
      paintAfterGuess(result.hit, round.errors);
    }
  }

  function afterGuess(letter, hit, count) {
    cue(hit ? 'yes' : 'no');
    announce(hit ? t('Letra {l}: está {n} veces', { l: letter, n: count }) : t('Letra {l}: no está', { l: letter }));
  }
  function paintAfterGuess(hit, errors) {
    const fromKeys = document.activeElement && document.activeElement.closest && document.activeElement.closest('.keys');
    if (!hit && !hard && R.HINT_ERRORS.includes(errors)) cue('hint');
    paint();
    if (fromKeys) { const first = app.querySelector('.keys button:not(:disabled)'); if (first) first.focus({ preventScroll: true }); }
    const word = $('.word');
    if (word) word.classList.add(hit ? 'pop' : 'shake');
    if (!hit && !hard && R.HINT_ERRORS.includes(errors)) announce(app.querySelector('.facts').textContent);
  }
  function endRound(won) {
    screen = 'end';
    paint('.primary');
    cue(won ? 'win' : 'loss');
    announce(`${t(won ? '¡Gol!' : '¡Se escapó!')} ${app.querySelector('.facts').textContent}`);
  }

  function finishLocal() {
    if (!mode) {
      const stats = saved.stats;
      stats.matches += 1;
      stats.bestScore = Math.max(stats.bestScore, match.score[0]);
      saved.match = null;
      saved.recent = [];
      persist();
    }
    cue(mode && match.score[0] === match.score[1] ? 'round' : mode || match.score[0] ? 'win' : 'loss');
    show('final');
  }

  // Práctica individual: se guarda localmente para continuar después (sin secretos de Versus).
  function savePractice() {
    if (mode || match.server) return;
    const round = match.round;
    saved.match = {
      v: 2, level: filters.level, min: filters.min, max: filters.max, hard,
      filters: { zones: [...filters.zones], leagues: [...filters.leagues], countries: [...filters.countries], clubs: [...filters.clubs] },
      index: match.index, score: match.score[0], log: match.log, used: [...match.used], streak: match.streak, bestStreak: match.bestStreak,
      round: round ? { id: round.row[R.ROW.id], guessed: round.guessed } : null,
      version: data.databaseVersion,
    };
    persist();
  }
  function resumePractice() {
    const m = saved.match;
    if (!m) return false;
    mode = 0;
    hard = Boolean(m.hard);
    filters = { level: m.level, min: m.min, max: m.max, zones: new Set(m.filters.zones), leagues: new Set(m.filters.leagues), countries: new Set(m.filters.countries), clubs: new Set(m.filters.clubs) };
    refresh();
    const row = m.round && data.rows.find(item => item[R.ROW.id] === m.round.id);
    match = { mode: 0, hard, index: m.index, score: [m.score, 0], log: m.log || [], used: new Set(m.used || []), guesser: 0, round: null, lastPoints: 0, streak: m.streak || 0, bestStreak: m.bestStreak || 0 };
    if (!row) { match.index = Math.max(0, m.index - 1); nextLocal(); return true; }
    match.round = R.newRound(row);
    for (const letter of m.round.guessed || '') R.guess(match.round, letter);
    if (match.round.over) {
      match.lastPoints = (match.log[match.log.length - 1] || {}).points || 0;
      show('end');
    } else show('play');
    return true;
  }

  /* ── Individual competitivo (estado y puntaje del servidor) ─────── */

  function serverState(state) {
    const view = {
      cells: state.mask.map(char => (char === null ? { char: '', shown: false } : R.letterOf(char) ? { char, letter: R.letterOf(char), shown: true } : { char, separator: true })),
      errors: state.errors, guessed: state.guessed, over: state.status !== 'playing', won: Boolean(state.last && state.last.won),
      tier: state.level, points: state.last ? state.last.points : 0,
      hint: state.hint && state.hint.level ? state.hint : null,
      solution: state.last ? state.last : null,
      result: key => (state.hits.includes(key) ? 'good' : 'bad'),
    };
    if (view.over && state.last) {
      // Al cerrar la ronda el servidor revela la respuesta completa.
      view.cells = Array.from(state.last.answer).map(char => {
        const letter = R.letterOf(char);
        return letter ? { char, letter, shown: true, missed: !state.guessed.includes(letter) } : { char, separator: true };
      });
    }
    match.server = Object.assign({}, state, { view });
  }

  async function serverCall(fn) {
    busy = true;
    try {
      for (let attempt = 0; ; attempt += 1) {
        try {
          const state = await fn();
          busy = false;
          notice = '';
          return state;
        } catch (error) {
          if (attempt >= 2 || (error && error.fatal)) throw error;
          notice = t('Sin conexión con el ranking. Reintentando…');
          paint();
          await new Promise(resolve => window.setTimeout(resolve, 600 * (attempt + 1)));
        }
      }
    } catch (error) {
      busy = false;
      notice = t('No se pudo conectar con el ranking. Tu partida sigue guardada en el servidor.');
      paint();
      return null;
    }
  }

  async function startServer() {
    match = { mode: 0, hard, server: null, score: [0, 0], guesser: 0 };
    const state = await serverCall(() => RANK.start(filters.level, hard));
    if (!state) { match = null; show('setup'); return; }
    hard = Boolean(state.hardcore);
    serverState(state);
    cue('round');
    show(state.status === 'closed' ? 'final' : state.status === 'playing' ? 'play' : 'end');
  }
  async function resumeServer() {
    const state = await serverCall(() => RANK.active());
    if (!state) { show('menu'); return; }
    mode = 0;
    hard = Boolean(state.hardcore);
    filters = R.presetFilters(cat, state.level);
    refresh();
    match = { mode: 0, hard, server: null, score: [0, 0], guesser: 0 };
    serverState(state);
    show(state.status === 'playing' ? 'play' : state.status === 'closed' ? 'final' : 'end');
  }
  async function hitServer(letter) {
    if (busy || match.server.status !== 'playing' || match.server.guessed.includes(letter)) return;
    const before = match.server.errors;
    const state = await serverCall(() => RANK.guess(match.server.match, match.server.revision, letter));
    if (!state) return;
    serverState(state);
    const hit = state.hits.includes(letter);
    afterGuess(letter, hit, Array.from(state.mask).filter(c => c && R.letterOf(c) === letter).length || (state.last ? Array.from(state.last.answer).filter(c => R.letterOf(c) === letter).length : 0));
    if (state.status !== 'playing') {
      if (state.status === 'closed') { screen = 'end'; }
      endRound(Boolean(state.last && state.last.won));
    } else paintAfterGuess(hit, state.errors > before ? state.errors : state.errors);
  }
  async function nextServer() {
    if (match.server.status === 'closed') { cue(match.server.score ? 'win' : 'loss'); show('final'); return; }
    const state = await serverCall(() => RANK.next(match.server.match, match.server.revision));
    if (!state) return;
    serverState(state);
    cue('round');
    show(state.status === 'closed' ? 'final' : 'play');
  }
  async function abandonServer() {
    const state = await serverCall(() => RANK.abandon(match.server.match));
    if (state) serverState(state);
    match = null;
    show('menu');
  }

  /* ── Acciones ───────────────────────────────────────────────────── */

  function commitMarkup() {
    const row = pool[pick];
    const box = $('#hg-commit');
    if (row && box) box.innerHTML = btn(`${t('Confirmar')} · <bdi>${esc(row[R.ROW.answer])}</bdi>`, 'commit', 'primary');
  }

  function guessLetter(letter) {
    if (screen !== 'play' || !match) return;
    if (match.server) hitServer(letter);
    else hitLocal(letter);
  }

  const ACTIONS = {
    home,
    setup(arg) { mode = Number(arg); hard = false; pairs = 3; setPreset(0); show('setup'); },
    rank() { fillRank.rows = []; show('rank'); },
    'rank-more'() { fillRank(fillRank.next); },
    'rank-retry'() { fillRank(); },
    resume() { if (match && match.server) resumeServer(); else if (!resumePractice()) show('menu'); },
    login() { if (window.LAQPAuth) window.LAQPAuth.open(); },
    preset(arg) { setPreset(Number(arg)); paint('[data-act="preset"].active'); },
    pairs(arg) { pairs = Number(arg); paint(`[data-act="pairs"][data-arg="${arg}"]`); },
    filters() { tab = 'leagues'; show('filters'); },
    'to-setup'() { if (R.validRange(filters)) show('setup'); },
    reset() { setPreset(0); paint(); },
    'all-range'() { filters.min = R.MIN_OVERALL; filters.max = R.MAX_OVERALL; refresh(); paint(); },
    'zones-all'() { filters.zones = new Set(cat.zones); refresh(); paint(); },
    'zones-none'() { filters.zones.clear(); refresh(); paint(); },
    tab(arg) { tab = arg; paint(`[data-act="tab"][data-arg="${arg}"]`); },
    'tab-all'() { cat[tab].forEach(id => filters[tab].add(id)); updateCount(true); },
    'tab-none'() { filters[tab].clear(); updateCount(true); },
    group(arg, el) { const on = el.dataset.on === '1'; cat[arg].forEach(id => filters.leagues[on ? 'add' : 'delete'](id)); updateCount(true); },
    start() {
      if (answers < total() || !R.validRange(filters)) return;
      if (eligible()) startServer();
      else startLocal();
    },
    'to-secret'() { show('secret'); const q = $('#hg-q'); if (q) q.focus(); },
    choose(arg) { pick = Number(arg); commitMarkup(); const c = $('#hg-commit button'); if (c) c.focus(); },
    commit() {
      const row = pool[pick];
      if (!row) return;
      match.round = R.newRound(row);
      pick = null;
      // El formulario se destruye antes de pasar el teléfono: no queda la respuesta en pantalla.
      show('pass');
    },
    ready() { show('play'); const first = app.querySelector('.keys button'); if (first) first.focus({ preventScroll: true }); },
    key(arg) { guessLetter(arg); },
    next() { if (match.server) nextServer(); else nextLocal(); },
    rematch() { if (match && match.server) { match = null; startServer(); } else startLocal(); },
  };

  function updateCount(rerenderList) {
    refresh();
    const box = $('#hg-num');
    if (box) box.innerHTML = countBox();
    if (rerenderList) { const list = $('#hg-list'); if (list) list.innerHTML = listMarkup(($('#hg-q') || {}).value || ''); }
    const play = app.querySelector('[data-act="start"]');
    if (play) play.disabled = answers < total() || !R.validRange(filters);
  }

  app.addEventListener('click', event => {
    const el = event.target.closest('[data-act]');
    if (!el || !app.contains(el) || el.disabled) return;
    const act = el.dataset.act;
    if (['hard', 'flip', 'range'].includes(act)) return;
    if (ACTIONS[act]) ACTIONS[act](el.dataset.arg, el);
  });
  app.addEventListener('change', event => {
    const el = event.target;
    if (el.dataset.act === 'hard') { hard = el.checked; paint('[data-act="hard"]'); }
    if (el.dataset.act === 'flip') { filters[el.dataset.field][el.checked ? 'add' : 'delete'](el.dataset.arg); updateCount(false); }
    if (el.dataset.act === 'range') {
      const value = Math.max(R.MIN_OVERALL, Math.min(R.MAX_OVERALL, Math.round(Number(el.value) || R.MIN_OVERALL)));
      el.value = filters[el.dataset.arg] = value;
      updateCount(false);
    }
  });
  app.addEventListener('input', event => {
    const el = event.target;
    if (el.dataset.act === 'range') { filters[el.dataset.arg] = el.valueAsNumber; updateCount(false); }
    if (el.id === 'hg-q' && screen === 'filters') $('#hg-list').innerHTML = listMarkup(el.value);
    if (el.id === 'hg-q' && screen === 'secret') { pick = null; $('#hg-commit').innerHTML = ''; $('#hg-options').innerHTML = secretOptions(el.value); }
  });
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const tag = (event.target.tagName || '').toLowerCase();
    if (['input', 'select', 'textarea'].includes(tag) || event.target.isContentEditable) return;
    if (/^[a-z]$/i.test(event.key) && screen === 'play') { event.preventDefault(); guessLetter(event.key.toUpperCase()); }
  });
  document.getElementById('hg-audio').addEventListener('click', event => {
    const el = event.target.closest('[data-pref]');
    if (el) togglePref(el.dataset.pref);
  });
  document.addEventListener('laqp-auth-change', () => { if (['setup', 'menu', 'rank'].includes(screen)) paint(); });

  /* ── Idioma, carga e inicio ─────────────────────────────────────── */

  function applyLanguage() {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    root.dataset.pageLanguage = lang;
    document.querySelectorAll('[data-hg-text]').forEach(el => { el.textContent = t(el.dataset.hgText); });
  }
  // El idioma se cambia en el pie común. La práctica individual se guarda antes de salir; la competitiva vive en el servidor.
  document.addEventListener('click', event => {
    if (!event.target.closest?.('#site-footer [data-laqp-language]')) return;
    if (inMatch() && mode && !confirm(t('¿Abandonar la partida?'))) { event.preventDefault(); event.stopPropagation(); return; }
    if (match && !match.server && !mode) savePractice();
  }, true);

  async function load() {
    screen = 'loading';
    app.className = 'hg-stage loading';
    app.innerHTML = `<section class="panel center" role="status"><span class="hg-spinner" aria-hidden="true"></span> ${t('Cargando futbolistas…')}</section>`;
    try {
      const manifest = await (await fetch('/database/ahorcado/manifest.json', { cache: 'no-cache' })).json();
      if (!/^\/database\/ahorcado\/plantel-[0-9a-f]+\.json$/.test(manifest.file)) throw new Error('manifest');
      const response = await fetch(manifest.file);
      if (!response.ok) throw new Error(String(response.status));
      data = await response.json();
      cat = R.catalog(data);
      setPreset(0);
      screen = 'menu';
      paint();
      document.documentElement.dataset.hangmanReady = 'true';
      if (location.hash === '#continuar' && saved.match) resumePractice();
      if (RANK && RANK.enabled) {
        // Sólo con cuenta: recupera la partida competitiva activa (una consulta).
        const check = async () => {
          if (!rankedUser() || (match && match.server)) return;
          try { const state = await RANK.active(); if (state && state.status !== 'closed') { match = { mode: 0, hard: state.hardcore, server: null, score: [0, 0], guesser: 0 }; serverState(state); if (screen === 'menu') paint(); } } catch { /* sin ranking: práctica */ }
        };
        document.addEventListener('laqp-auth-change', check);
        check();
      }
    } catch {
      screen = 'error';
      app.className = 'hg-stage error';
      app.innerHTML = `<section class="panel center" role="alert"><p>${t('No pudimos cargar la base de futbolistas.')}</p><button type="button" class="primary" id="hg-retry">${t('Reintentar')}</button></section>`;
      document.getElementById('hg-retry').addEventListener('click', load, { once: true });
    }
  }

  applyLanguage();
  document.documentElement.classList.toggle('hg-still', !prefs.motion);
  renderBar();
  if (STORE) STORE.recordVisit('ahorcado-futbolero');
  load();

  // Ganchos de prueba (sólo lectura del estado; el ranking nunca confía en ellos).
  window.LAQPHangmanGame = Object.freeze({
    get screen() { return screen; }, get pool() { return pool; }, get answers() { return answers; },
    get match() { return match; }, get filters() { return filters; }, get catalog() { return cat; },
    get data() { return data; }, eligible, act: (name, arg) => ACTIONS[name](arg, app.querySelector(`[data-act="${name}"]`)),
  });
}());
