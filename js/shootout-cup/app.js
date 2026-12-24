/**
 * Shootout Cup · interfaz y arranque.
 *
 * Pantallas: home (menú principal + vista previa) · training (entrenamiento = modos de
 * práctica y tanda amistosa existentes) · duel (dos jugadores en el mismo dispositivo) · competitions (elegir torneo y equipo) ·
 * continue (competición guardada) · cup (competición en curso: próximo cruce, cuadro y
 * fase previa) · settings (dificultad y sonido) · play (partido).
 * La navegación usa el hash (#entrenamiento, #duelo, #competiciones, #continuar, #torneo, #ajustes, #partido)
 * para que el botón «atrás» del navegador funcione. La lógica de juego vive en game.js.
 * Componentes visuales compartidos: css/shootout-cup.css · selector de equipos: ui/team-picker.js.
 */
import { loadRoster } from './data/roster.js';
import { LEVELS, levelFromKey, migrateLevelKey } from './core/difficulty.js';
import { createRenderer } from './render/renderer.js';
import { cartoonCharacters } from './render/cartoon/body.js';
import { preloadTeams } from './render/cartoon/portraits.js';
import { polyCharacters } from './render/poligonal/index.js';
import { drawPortrait } from './render/appearance.js';
import { createAudio } from './systems/audio.js';
import { createSoundDirector } from './systems/sound-director.js';
import { bindInput } from './systems/input.js';
import { createGame } from './game.js';
import { penaltyRating } from './core/penalty-rating.js';
import { POWER_ZONES } from './render/hud.js';
import { CATEGORIES, playableWith, competitionById, eligibleTeams, teamRating } from './modes/competitions.js';
import { buildCompetition, buildFinalissima, finalissimaRival, formatPreview } from './modes/formats.js';
import { clearCompetition, loadChampions, loadCompetition, saveChampion, saveCompetition } from './modes/save.js';
import { eliminatedIn, entryRound, userTie } from './modes/draw.js';
import { applyUserResult, beginUserTie, matchSettings, nextStep, simulateNextRound, simulateToEnd, tieDifficulty, updateStatus } from './modes/tournament.js';
import { renderBracket, renderPre, teamName } from './ui/bracket-view.js';
import { createTeamPicker, crestImage } from './ui/team-picker.js';
import { createLineupEditor } from './ui/lineup-editor.js';
import { createModal } from './ui/modal.js';
import { createPrematch } from './ui/prematch.js';
import { leagueUrl, teamDisplayName, teamGroups } from './ui/team-categories.js';
import { trophyArt } from './ui/trophies.js';
import { initFullscreen } from './systems/fullscreen.js';

const SETTINGS_KEY = 'laqp-penales-settings-v1';
const LINEUPS_KEY = 'shootout-cup-lineups';   // once y orden de los amistosos, por equipo
const PREVIEW_PAIRS = [['50', '45'], ['138', '139'], ['109', '108'], ['8', '5'], ['14', '7'], ['49', '45']];
const SCREENS = ['home', 'training', 'duel', 'competitions', 'continue', 'cup', 'settings', 'play'];
const HASH = { home: '', training: '#entrenamiento', duel: '#duelo', competitions: '#competiciones', continue: '#continuar', cup: '#torneo', settings: '#ajustes', play: '#partido' };
const QUICK = [['50', '45', 'Argentina – Brasil'], ['138', '139', 'River – Boca'], ['109', '108', 'Real Madrid – Barcelona'], ['8', '5', 'Francia – Inglaterra']];
const $ = (id) => document.getElementById(id);

const ui = {
  body: document.body,
  screens: { home: $('sc-home'), training: $('sc-training'), duel: $('sc-duel'), competitions: $('sc-competitions'), continue: $('sc-continue-screen'), cup: $('sc-cup'), settings: $('sc-settings'), play: $('tf-play') },
  cupName: $('sc-cup-name'), cupNext: $('sc-cup-next'), cupView: $('sc-cup-view'), cupSheet: $('sc-cup-sheet'),
  finalCup: $('tf-final-cup'), finalNote: $('tf-final-note'), pauseNote: $('tf-pause-note'),
  slots: [...document.querySelectorAll('.sc-team-slot[data-side]')], duel: $('sc-duel-form'), continueBody: $('sc-continue-body'),
  volAmbience: $('sc-vol-ambience'), volEffects: $('sc-vol-effects'), finalBadge: $('tf-final-badge'),
  musicOn: $('sc-music-on'), volMusic: $('sc-vol-music'), musicNote: $('sc-music-note'),
  charStyles: [...document.querySelectorAll('input[name="char-style"]')],
  previewBox: $('sc-preview'), previewCanvas: $('sc-preview-canvas'), continueBtn: $('sc-continue'), cards: $('sc-cards'),
  levelLabel: $('sc-level-label'), soundOn: $('sc-sound-on'), scVolume: $('sc-volume'),
  loading: $('tf-loading'), setup: $('tf-setup'), error: $('tf-error'),
  home: $('tf-home'), away: $('tf-away'), quick: $('tf-quick'), levels: $('tf-levels'),
  play: $('tf-play'), canvas: $('tf-canvas'), stage: $('tf-stage'),
  sbHome: $('tf-sb-home'), sbAway: $('tf-sb-away'), sbHomeDots: $('tf-sb-home-dots'), sbAwayDots: $('tf-sb-away-dots'), sbScore: $('tf-sb-score'), sbStatus: $('tf-sb-status'),
  cardKicker: $('tf-card-kicker'), cardKeeper: $('tf-card-keeper'),
  pauseBtn: $('tf-pause'), soundBtn: $('tf-sound'), pausePanel: $('tf-pause-panel'), resume: $('tf-resume'), restart: $('tf-restart'), menuBtn: $('tf-menu-btn'),
  volume: $('tf-volume'), mute: $('tf-mute'), audioNote: $('tf-audio-note'),
  final: $('tf-final'), finalTitle: $('tf-final-title'), finalEyebrow: $('tf-final-eyebrow'), finalScore: $('tf-final-score'), finalRows: $('tf-final-rows'), again: $('tf-again'), finalMenu: $('tf-final-menu'),
  sbHomeCrest: $('tf-sb-home-crest'), sbAwayCrest: $('tf-sb-away-crest'),
  pass: $('tf-pass'), passCrest: $('tf-pass-crest'), passPlayer: $('tf-pass-player'), passTitle: $('tf-pass-title'), passText: $('tf-pass-text'), passNote: $('tf-pass-note'), passOk: $('tf-pass-ok'),
  choice: $('tf-choice'), choiceText: $('tf-choice-text'), power: $('tf-power'), choiceOk: $('tf-choice-ok'), skip: $('tf-skip'),
  live: $('tf-live'),
};

let roster = null;
let renderer = null;
let game = null;
let lastSettings = null;
let fullscreen = null;
let picker = null;
let prematch = null;
let lineupEditor = null;
const audio = createAudio();
const sound = createSoundDirector(audio);

/** Lee la configuración guardada y migra la dificultad de V1/V2 (1-5) a las tres de V3. */
function readSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch { saved = {}; }
  if (typeof saved !== 'object' || Array.isArray(saved)) saved = {};
  const level = migrateLevelKey(saved);
  const { difficulty, ...rest } = saved;
  void difficulty;
  return { ...rest, level };
}
function saveSettings(s) {
  const { mode, duel, homeId, awayId, level, charStyle } = { ...readSettings(), ...s };
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ mode, duel, homeId, awayId, level, charStyle })); } catch { /* sin storage */ }
}

/* ── Estilo de personajes: poligonal (el del juego), clásico o historieta ── */
const CHAR_STYLES = ['poligonal', 'clasico', 'cartoon'];
function charStyle() { const s = readSettings().charStyle; return CHAR_STYLES.includes(s) ? s : 'poligonal'; }
/** Personajes que además dibujan retratos y previa con el mismo estilo de la cancha (los clásicos no). */
const ownCharacters = () => (charStyle() === 'poligonal' ? polyCharacters : null);
function charactersFor(style = charStyle()) {
  if (ownCharacters()) return ownCharacters();
  return style === 'cartoon' ? cartoonCharacters : undefined;
}
function applyCharStyle() {
  const chars = charactersFor();
  renderer?.setCharacters(chars);
  preview.renderer?.setCharacters(chars);
  for (const radio of ui.charStyles) radio.checked = radio.value === charStyle();
}

function teamLabel(t) {
  return teamDisplayName(t.name);
}

const leagueLabel = (team) => teamGroups(roster, t => t.id === team.id)[0]?.label || team.abbr;

/** Fichas de los dos equipos (escudo, nombre y liga), en Entrenamiento y en Dos jugadores: comparten la elección. */
function renderSlots() {
  for (const el of ui.slots) {
    const team = roster.team(ui[el.dataset.side].value);
    if (!team) continue;
    el.querySelector('.sc-team-slot-crest').replaceChildren(crestImage(team, 92));
    el.querySelector('.sc-team-slot-name').textContent = teamLabel(team);
    el.querySelector('.sc-team-slot-league').textContent = leagueLabel(team);
    el.style.setProperty('--team', team.kits.home.base);
  }
  for (const btn of ui.quick.querySelectorAll('[data-pair]')) btn.setAttribute('aria-pressed', String(btn.dataset.pair === `${ui.home.value}-${ui.away.value}`));
}

function setTeam(side, id) {
  if (!roster.team(id)) return;
  ui[side].value = id;
  const other = side === 'home' ? 'away' : 'home';
  if (ui[other].value === id) ui[other].value = roster.teams.find(t => t.id !== id)?.id || '';
  renderSlots();
}

function openPicker(slot) {
  const { side } = slot.dataset, duel = ui.duel.contains(slot), user = side === 'home';
  picker.open({
    title: duel ? (user ? 'Equipo del jugador 1' : 'Equipo del jugador 2') : user ? 'Elegí tu equipo' : 'Elegí el rival',
    selectedId: ui[side].value,
    blockedId: ui[user ? 'away' : 'home'].value,
    blockedLabel: duel ? (user ? 'Es del jugador 2' : 'Es del jugador 1') : user ? 'Es el rival' : 'Es tu equipo',
    onSelect: (id) => { setTeam(side, id); slot.focus({ preventScroll: true }); },
  });
}

function fillTeams(saved) {
  const fallback = [roster.team('50') ? '50' : roster.teams[0].id, roster.team('45') ? '45' : roster.teams[1].id];
  ui.home.value = roster.team(saved.homeId) ? saved.homeId : fallback[0];
  ui.away.value = roster.team(saved.awayId) && saved.awayId !== ui.home.value ? saved.awayId : (fallback[1] !== ui.home.value ? fallback[1] : fallback[0]);
  // Clásicos rápidos: por id de la base (no por nombre).
  ui.quick.replaceChildren(...QUICK.filter(([a, b]) => roster.team(a) && roster.team(b)).map(([a, b, label]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sc-quick-btn';
    btn.dataset.pair = `${a}-${b}`;
    const text = document.createElement('span');
    text.textContent = label;
    btn.append(crestImage(roster.team(a), 30), text, crestImage(roster.team(b), 30));
    btn.addEventListener('click', () => { ui.home.value = a; ui.away.value = b; renderSlots(); });
    return btn;
  }));
  renderSlots();
}

const LEVEL_HINT = { facil: 'Más tiempo para reaccionar', normal: 'El desafío equilibrado', dificil: 'Sólo para cracks' };

function fillLevels(saved) {
  const current = saved.level;
  ui.levels.replaceChildren(...LEVELS.map((l, i) => {
    const lab = document.createElement('label');
    lab.className = `sc-seg-item is-l${i + 1}`;
    const stars = '★'.repeat(i + 1) + '☆'.repeat(LEVELS.length - i - 1);
    lab.innerHTML = `<input type="radio" name="level" value="${l.key}"${l.key === current ? ' checked' : ''}><span class="sc-seg-face"><span class="sc-seg-stars" aria-hidden="true">${stars}</span><strong>${l.label}</strong><small>${LEVEL_HINT[l.key] || ''}</small></span>`;
    return lab;
  }));
  syncLevelLabel();
}

function currentLevelKey() {
  return migrateLevelKey({ level: ui.levels.querySelector('input[name="level"]:checked')?.value });
}

function syncLevelLabel() {
  ui.levelLabel.textContent = LEVELS.find(l => l.key === currentLevelKey())?.label || 'Normal';
}

function currentSettings() {
  const fd = new FormData(ui.setup);
  const level = currentLevelKey();
  return {
    mode: fd.get('mode') || 'practice-kick',
    homeId: ui.home.value,
    awayId: ui.away.value === ui.home.value ? (roster.teams.find(t => t.id !== ui.home.value)?.id) : ui.away.value,
    level,
    difficulty: levelFromKey(level),
  };
}

/* ── Navegación ───────────────────────────────────────── */
function showScreen(name) {
  if (!SCREENS.includes(name)) name = 'home';
  ui.body.dataset.screen = name;
  // Música: suena en todos los menús (sin reiniciarse al cambiar) y baja con fundido en el partido.
  audio.setMusicScene(name === 'play' ? 'match' : 'menu');
  for (const [key, el] of Object.entries(ui.screens)) el.hidden = key !== name;
  if (name !== 'play' && game) {
    // Salir del partido (botón «atrás» o menú): se cierra sin efectos secundarios.
    game.destroy();
    game = null;
    hidePanels();
  }
  // Primero se cierran las ventanas abiertas: la pantalla nueva puede abrir la suya.
  for (const w of [picker, lineupEditor, prematch, cupModal]) if (w?.isOpen) w.close();
  if (name === 'home') { refreshContinue(); startPreview(); } else stopPreview();
  if (name === 'continue') renderContinue();
  if (name === 'competitions') renderCompetitions();
  if (name === 'cup') renderCup();
}

function go(name, { push = true } = {}) {
  // URL completa: la página usa <base href="/">, así que un '#hash' suelto apuntaría a la raíz del sitio.
  if (push && location.hash !== HASH[name]) history.pushState({ screen: name }, '', location.pathname + location.search + HASH[name]);
  showScreen(name);
  const focusTarget = ui.screens[name]?.querySelector('h1, h2');
  if (focusTarget && name !== 'play' && !document.querySelector('.sc-modal.is-open')) { focusTarget.tabIndex = -1; focusTarget.focus({ preventScroll: true }); }
  if (name !== 'play') window.scrollTo({ top: 0, behavior: 'auto' });
}

function screenFromHash() {
  const entry = Object.entries(HASH).find(([, h]) => h && h === location.hash);
  // «#partido» sin partido en curso (recarga) vuelve al cuadro o a entrenamiento.
  if (entry?.[0] === 'play' && !game) return loadCompetition() ? 'cup' : 'training';
  if (entry?.[0] === 'cup' && !loadCompetition()) return 'competitions';
  return entry ? entry[0] : 'home';
}

function refreshContinue() {
  const saved = loadCompetition();
  const comp = saved ? competitionById(saved.competitionId) : null;
  const team = saved ? roster?.team(saved.userTeamId) : null;
  ui.continueBtn.querySelector('small').textContent = comp
    ? `${comp.short}${team ? ` · ${teamLabel(team)}` : ''}${saved.status === 'champion' ? ' · Campeón' : saved.status === 'eliminated' ? ' · Eliminado' : ''}`
    : 'No hay competiciones guardadas';
  ui.continueBtn.classList.toggle('is-empty', !comp);
}

/* ── Continuar competición ────────────────────────────── */
function renderContinue() {
  const saved = loadCompetition();
  const comp = saved ? competitionById(saved.competitionId) : null;
  const body = ui.continueBody;
  if (!saved || !comp) {
    body.innerHTML = `
      <div class="sc-panel sc-empty">
        <div class="sc-empty-art" aria-hidden="true"><svg viewBox="0 0 120 90"><ellipse cx="60" cy="82" rx="40" ry="5" fill="#0006"/><path d="M38 14h44v12h12v8a20 20 0 0 1-18 20 20 20 0 0 1-10 9V70h12v10H42V70h12v-7a20 20 0 0 1-10-9 20 20 0 0 1-18-20v-8h12Z" fill="#2a3d5c" stroke="#36e2ff" stroke-width="3" stroke-linejoin="round"/></svg></div>
        <h3>Todavía no hay competiciones guardadas</h3>
        <p>Cuando juegues un torneo, vas a poder retomarlo desde acá.</p>
        <div class="sc-empty-actions">
          <button type="button" class="sc-btn is-green is-compact" data-go="competitions"><span class="sc-btn-label">Ver competiciones</span></button>
          <button type="button" class="sc-btn is-orange is-compact" data-go="training"><span class="sc-btn-label">Tanda amistosa</span></button>
        </div>
      </div>`;
    return;
  }
  const team = roster.team(saved.userTeamId);
  const tie = userTie(saved.bracket, saved.userTeamId);
  const rivalId = tie ? (tie.tie.a === saved.userTeamId ? tie.tie.b : tie.tie.a) : null;
  const rival = rivalId ? roster.team(rivalId) : null;
  const out = eliminatedIn(saved.bracket, saved.userTeamId);
  const phase = saved.status === 'champion' ? '¡Campeón!' : saved.status === 'eliminated' ? `Eliminado en ${saved.stages[out] || 'el torneo'}` : (tie ? saved.stages[tie.round] : '—');
  body.innerHTML = `
    <article class="sc-save-card" style="--from:${comp.theme.from};--to:${comp.theme.to}">
      <span class="sc-badge">${saved.status === 'playing' ? 'En curso' : 'Terminada'}</span>
      ${trophyArt(comp)}
      <h3></h3>
      <div class="sc-save-match">
        <div class="sc-save-team"><i class="sc-save-crest"></i><strong></strong><small>Tu equipo</small></div>
        <span class="sc-vs" aria-hidden="true">VS</span>
        <div class="sc-save-team"><i class="sc-save-crest"></i><strong></strong><small>Próximo rival</small></div>
      </div>
      <dl class="sc-save-facts"><div><dt>Fase</dt><dd></dd></div><div><dt>Dificultad</dt><dd></dd></div></dl>
      <button type="button" class="sc-btn is-blue is-xl" data-go="cup"><span class="sc-btn-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.4-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg></span><span class="sc-btn-label">${saved.status === 'playing' ? 'Continuar' : 'Ver el cuadro'}<small></small></span></button>
      <button type="button" class="sc-link-btn" data-cup-delete>Borrar esta competición</button>
    </article>`;
  body.querySelector('.sc-btn small').textContent = saved.status === 'playing' ? (rival ? `${saved.stages[tie.round]} vs ${teamLabel(rival)}` : 'Seguir el torneo') : (saved.champion ? `Campeón: ${teamName(roster, saved.champion)}` : 'El torneo sigue sin vos');
  body.querySelector('[data-cup-delete]').addEventListener('click', () => confirmCup({
    title: 'Borrar competición',
    text: `Se va a borrar la partida guardada de ${comp.name}. No se puede deshacer.`,
    ok: 'Borrar',
    danger: true,
    onOk: () => { clearCompetition(); refreshContinue(); renderContinue(); },
  }));
  body.querySelector('h3').textContent = comp.name;
  const [c1, c2] = body.querySelectorAll('.sc-save-crest');
  const [n1, n2] = body.querySelectorAll('.sc-save-team strong');
  if (team) { c1.append(crestImage(team, 84)); n1.textContent = teamLabel(team); }
  if (rival) { c2.append(crestImage(rival, 84)); n2.textContent = teamLabel(rival); } else n2.textContent = saved.status === 'playing' ? 'A definir' : '—';
  if (!rival) body.querySelectorAll('.sc-save-team small')[1].textContent = saved.status === 'champion' ? 'Torneo ganado' : saved.status === 'eliminated' ? 'Fuera del torneo' : 'Próximo rival';
  const dd = body.querySelectorAll('.sc-save-facts dd');
  dd[0].textContent = phase;
  dd[1].textContent = LEVELS.find(l => l.key === saved.level)?.label || saved.level;
}

/* ── Vista previa (modo demostración, independiente de la partida) ── */
const preview = { renderer: null, game: null, visible: true };

function startPreview() {
  if (preview.game || !roster || ui.body.dataset.screen !== 'home' || document.hidden || !preview.visible) return;
  if (!preview.renderer) {
    preview.renderer = createRenderer(ui.previewCanvas, { maxDpr: 1.25, characters: charactersFor() });
    let pending = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => { if (preview.game) preview.renderer.resize(); });
    }).observe(ui.previewBox);
  }
  const pairs = PREVIEW_PAIRS.filter(([a, b]) => roster.team(a) && roster.team(b));
  const [homeId, awayId] = pairs.length ? pairs[Math.floor(Math.random() * pairs.length)] : [roster.teams[0].id, roster.teams[1].id];
  preview.renderer.resize();
  if (ownCharacters()?.preload) ownCharacters().preload([homeId, awayId]);
  else if (charStyle() === 'cartoon') preloadTeams([homeId, awayId]);
  preview.game = createGame({ renderer: preview.renderer, roster, sound: null, settings: { mode: 'demo', homeId, awayId, difficulty: 2 } });
  preview.game.start();
}

function stopPreview() {
  if (!preview.game) return;
  preview.game.destroy();
  preview.game = null;
}

/* ── Competiciones: elegir torneo y equipo ─────────────── */
/** Ligas que alimentan cada copa nacional (las mismas que usa el formato): sus logos identifican la tarjeta. */
function cupLeagues(c) {
  const ids = [...new Set(eligibleTeams(roster, c).map(t => String(t.league)))];
  return ids.filter(id => Number(id) < 9000 || c.category === 'national').slice(0, 5);
}

let compFilter = 'all';

/** Menú de competiciones: tres familias con sus trofeos; los filtros muestran una sola. */
function renderCompetitions() {
  const saved = loadCompetition(), live = saved?.status === 'playing' ? saved.competitionId : null;
  const groups = CATEGORIES.map(cat => ({ ...cat, list: playableWith(roster).filter(c => c.category === cat.id) })).filter(g => g.list.length);
  const bar = document.createElement('div');
  bar.className = 'sc-cup-tabs sc-comp-tabs';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Tipo de competición');
  for (const t of [{ id: 'all', label: 'Todas' }, ...groups]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sc-cup-tab';
    b.setAttribute('aria-pressed', String(t.id === compFilter));
    b.textContent = t.label;
    b.addEventListener('click', () => { compFilter = t.id; renderCompetitions(); ui.cards.querySelector('.sc-comp-tabs [aria-pressed="true"]')?.focus(); });
    bar.append(b);
  }
  ui.cards.replaceChildren(bar, ...groups.filter(g => compFilter === 'all' || g.id === compFilter).map(g => {
    const wrap = document.createElement('section'), h = document.createElement('h3'), grid = document.createElement('div');
    wrap.className = `sc-comp-group is-${g.id}`;
    h.className = 'sc-comp-group-title';
    h.textContent = g.label;
    grid.className = 'sc-cards';
    grid.append(...g.list.map(c => competitionCard(c, c.id === live)));
    wrap.append(h, grid);
    return wrap;
  }));
}

function competitionCard(c, live) {
  const fp = formatPreview(roster, c.id), card = document.createElement('button');
  card.type = 'button';
  card.className = 'sc-comp';
  card.dataset.id = c.id;
  for (const k of ['from', 'to', 'accent']) card.style.setProperty(`--${k}`, c.theme[k]);
  card.innerHTML = `${trophyArt(c)}<span class="sc-comp-body"><strong class="sc-comp-name"></strong><span class="sc-comp-tag"></span><span class="sc-comp-facts"><span>${fp.participants} equipos</span><span>${fp.stages.length} rondas</span></span></span>
    <span class="sc-comp-logos" aria-hidden="true">${c.category === 'domestic' ? cupLeagues(c).map(id => `<img src="${leagueUrl(id)}" alt="" width="34" height="34" loading="lazy" decoding="async">`).join('') : ''}</span>${live ? '<span class="sc-badge is-live">En curso</span>' : ''}`;
  card.querySelector('.sc-comp-name').textContent = c.name;
  card.querySelector('.sc-comp-tag').textContent = c.tagline;
  card.addEventListener('click', () => chooseCupTeam(c));
  return card;
}

/** Presentación del torneo arriba del selector: qué es, cuántos juegan y el camino hasta la final. */
function competitionIntro(c) {
  const fp = formatPreview(roster, c.id), box = document.createElement('div');
  box.className = 'sc-comp-intro';
  for (const k of ['from', 'to']) box.style.setProperty(`--${k}`, c.theme[k]);
  box.innerHTML = `${trophyArt(c)}<div><p class="sc-comp-summary"></p><ol class="sc-path" aria-label="Rondas">${fp.pre ? `<li class="is-sim">${escapeHtml(fp.pre)}</li>` : ''}${fp.stages.map(st => `<li>${escapeHtml(st)}</li>`).join('')}</ol></div>`;
  box.querySelector('.sc-comp-summary').textContent = c.summary;
  return box;
}

/* ── Competición en curso ─────────────────────────────── */
let cupModal = null;
let cupTab = 'bracket';
let cupNotice = '';

function levelLabel(key) {
  return LEVELS.find(l => l.key === key)?.label || key;
}

/** Ventana de aviso reutilizable (confirmación). */
function confirmCup({ title, text, ok = 'Aceptar', cancel = 'Cancelar', danger = false, onOk }) {
  ui.cupSheet.innerHTML = `
    <header class="sc-modal-head"><h2 id="sc-cup-modal-title"></h2><button type="button" class="sc-modal-close" data-close aria-label="Cerrar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 4.6 12 10.2l5.6-5.6 1.8 1.8-5.6 5.6 5.6 5.6-1.8 1.8-5.6-5.6-5.6 5.6-1.8-1.8 5.6-5.6-5.6-5.6Z"/></svg></button></header>
    <p class="sc-cup-text"></p>
    <div class="sc-modal-actions">
      <button type="button" class="sc-btn is-compact" data-close><span class="sc-btn-label"></span></button>
      <button type="button" class="sc-btn ${danger ? 'is-red' : 'is-green'} is-compact" data-ok><span class="sc-btn-label"></span></button>
    </div>`;
  ui.cupSheet.querySelector('h2').textContent = title;
  ui.cupSheet.querySelector('.sc-cup-text').textContent = text;
  ui.cupSheet.querySelector('[data-close].sc-btn .sc-btn-label').textContent = cancel;
  ui.cupSheet.querySelector('[data-ok] .sc-btn-label').textContent = ok;
  ui.cupSheet.querySelector('[data-ok]').addEventListener('click', () => { cupModal.close(); onOk(); });
  cupModal.open(ui.cupSheet.querySelector('[data-ok]'));
}

function chooseCupTeam(c) {
  const allowed = new Set(eligibleTeams(roster, c).map(t => t.id)), saved = loadCompetition();
  picker.open({
    title: c.name,
    intro: competitionIntro(c),
    selectedId: saved?.competitionId === c.id && allowed.has(saved.userTeamId) ? saved.userTeamId : null,
    filter: (t) => allowed.has(t.id),
    onSelect: (id) => {
      const prev = loadCompetition();
      if (prev?.status !== 'playing') { prepareCup(c, id); return; }
      confirmCup({
        title: '¿Reemplazar la competición guardada?',
        text: `Tenés en curso ${competitionById(prev.competitionId)?.name || 'una competición'} con ${teamName(roster, prev.userTeamId)}. Si empezás ${c.name}, esa partida se borra.`,
        ok: 'Empezar de nuevo',
        danger: true,
        onOk: () => prepareCup(c, id),
      });
    },
  });
}

/** Once y orden: se eligen una vez y valen para toda la competición. */
function prepareCup(c, teamId) {
  lineupEditor.open({ teamId, title: 'Armá tu equipo', okLabel: 'Empezar', onDone: (lineup) => newCup(c, teamId, lineup) });
}

function newCup(c, teamId, lineup) {
  const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  const built = buildCompetition(roster, c.id, { userTeamId: teamId, seed });
  const state = { ...built, level: currentLevelKey(), status: 'playing', champion: null, pending: null, lastRound: null, lineup };
  updateStatus(state);
  // Con pase directo, las rondas que no juega el usuario se simulan ya: entra sabiendo contra quién debuta.
  while (nextStep(state).type === 'simulate') simulateNextRound(state, roster);
  saveCompetition(state);
  cupTab = 'bracket';
  cupNotice = '';
  go('cup');
}

function readCup() {
  const state = loadCompetition();
  if (!state) return null;
  // Los equipos tienen que existir en la base cargada (si la base cambió, el guardado no sirve).
  if (!state.participants.every(p => roster.team(p.id))) return null;
  return state;
}

function persist(state) {
  try { saveCompetition(state); } catch (e) { console.error(e); }
}

function renderCup() {
  const state = readCup();
  if (!state) { go('competitions', { push: false }); return; }
  if (state.pending) {
    // Política de recuperación: la tanda interrumpida no cuenta y se vuelve a jugar desde 0-0.
    state.pending = null;
    persist(state);
    cupNotice = 'La tanda anterior quedó sin terminar: no cuenta y se vuelve a jugar desde 0-0.';
  }
  const comp = competitionById(state.competitionId);
  ui.cupName.textContent = comp.name;
  ui.screens.cup.style.setProperty('--from', comp.theme.from);
  ui.screens.cup.style.setProperty('--to', comp.theme.to);
  const step = nextStep(state);
  state.focusRound = step.type === 'done' ? state.bracket.rounds.length - 1 : step.round;
  renderCupNext(state, comp, step);
  for (const b of ui.screens.cup.querySelectorAll('[data-cup-tab]')) {
    const on = b.dataset.cupTab === cupTab;
    b.setAttribute('aria-selected', String(on));
  }
  ui.screens.cup.querySelector('[data-cup-tab="pre"]').textContent = state.pre?.title || 'Formato';
  if (cupTab === 'pre') renderPre(ui.cupView, state, roster);
  else renderBracket(ui.cupView, state, roster, { nextKey: step.type === 'play' ? `${step.round}-${step.index}` : null });
}

function matchupHtml(state, rivalId) {
  const card = (t, tag, me) => `<div class="sc-cup-team${me ? ' is-me' : ''}" style="--team:${t.kits.home.base}"><i class="sc-save-crest" data-crest="${t.id}"></i><strong>${escapeHtml(teamLabel(t))}</strong><small>${tag}</small><b class="sc-cup-rating">★ ${teamRating(roster, t).toFixed(0)}</b></div>`;
  return `<div class="sc-cup-match">${card(roster.team(state.userTeamId), 'Tu equipo', true)}<span class="sc-vs" aria-hidden="true">VS</span>${card(roster.team(rivalId), 'Rival', false)}</div>`;
}

/** Cómo llegó el equipo hasta acá: el resumen de la fase previa simulada, una línea. */
function roadText(state) {
  const { pre } = state, first = entryRound(state.bracket, state.userTeamId);
  if (pre?.type === 'groups' && pre.user) {
    const { row, position } = pre.user;
    return `${position}.º ${pre.user.where || `del ${pre.user.group}`} · ${row.pts} puntos (${row.g} ganados, ${row.e} empatados, ${row.p} perdidos)`;
  }
  if (pre?.type === 'league' && pre.user) return `${pre.user.position}.º de ${pre.table.length} en la fase de liga · ${pre.user.row.pts} puntos`;
  if (state.competitionId === 'finalissima') return pre.note;
  return first > 0 ? `Pase directo: debuta en ${state.stages[first]}` : '';
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function paintCrests(root) {
  for (const i of root.querySelectorAll('[data-crest]')) { const t = roster.team(i.dataset.crest); if (t) i.append(crestImage(t, 84)); }
}

const STAGE_PRESSURE = { quarter: 'Cuartos: un poco más de presión', semi: 'Semifinal: más tensión', final: 'Final: el momento más exigente' };

function renderCupNext(state, comp, step) {
  const box = ui.cupNext;
  const notice = cupNotice ? `<p class="sc-cup-notice" role="status">${escapeHtml(cupNotice)}</p>` : '';
  cupNotice = '';
  let html = '';
  if (step.type === 'play') {
    const rival = roster.team(step.rivalId);
    const d = tieDifficulty(state.level, step.round, state.bracket.rounds.length, teamRating(roster, rival));
    html = `<article class="sc-panel sc-cup-card">
      <span class="sc-badge">${escapeHtml(state.stages[step.round])}</span>
      ${matchupHtml(state, step.rivalId)}
      ${step.round === entryRound(state.bracket, state.userTeamId) && roadText(state) ? `<p class="sc-cup-road">${escapeHtml(roadText(state))}</p>` : ''}
      <p class="sc-cup-diff">Dificultad ${escapeHtml(levelLabel(state.level))}${d.stage ? ` · ${STAGE_PRESSURE[d.stage]}` : ''}</p>
      <button type="button" class="sc-btn is-green is-xl" data-cup-play><span class="sc-btn-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.4-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg></span><span class="sc-btn-label">Jugar la tanda<small>5 penales por lado · muerte súbita si hace falta</small></span></button>
      <button type="button" class="sc-link-btn" data-cup-lineup>Modificar el once y el orden</button>
    </article>`;
  } else if (step.type === 'simulate' && step.userAlive) {
    const mine = userTie(state.bracket, state.userTeamId);
    html = `<article class="sc-panel sc-cup-card">
      <span class="sc-badge">${escapeHtml(state.stages[step.round])}</span>
      <h3>Tu equipo tiene pase directo</h3>
      <p>Primero los demás equipos juegan la ronda «${escapeHtml(state.stages[step.round])}». Tu debut es en ${escapeHtml(state.stages[mine?.round ?? step.round + 1])}.</p>
      <button type="button" class="sc-btn is-blue is-xl" data-cup-sim><span class="sc-btn-label">Simular ${escapeHtml(state.stages[step.round])}<small>Ver quién será tu rival</small></span></button>
    </article>`;
  } else if (step.type === 'simulate') {
    const out = eliminatedIn(state.bracket, state.userTeamId);
    html = `<article class="sc-panel sc-cup-card is-out">
      <span class="sc-badge">Eliminado</span>
      <h3>Quedaste afuera en ${escapeHtml(state.stages[out] || 'el torneo')}</h3>
      <p>El torneo sigue: mirá cómo termina sin jugar las tandas restantes.</p>
      <div class="sc-cup-actions">
        <button type="button" class="sc-btn is-blue is-compact" data-cup-sim><span class="sc-btn-label">Simular ${escapeHtml(state.stages[step.round])}</span></button>
        <button type="button" class="sc-btn is-orange is-compact" data-cup-end><span class="sc-btn-label">Simular hasta el final</span></button>
      </div>
    </article>`;
  } else {
    const champ = step.champion;
    const mine = champ === state.userTeamId;
    const fin = mine && comp.finalissima ? finalissimaOffer(state) : null;
    const finHtml = fin ? `<div class="sc-cup-finalissima">
        <p><strong>Finalissima</strong> · ${fin.status === 'declined' ? 'La rechazaste: igual podés jugarla.' : `Campeón de la ${escapeHtml(competitionById(fin.otherId).name)}: <strong>${escapeHtml(teamName(roster, fin.rivalId))}</strong>${fin.played ? ' (tu torneo guardado)' : ''}. Una sola tanda de penales.`}</p>
        <div class="sc-cup-actions">
          <button type="button" class="sc-btn is-orange is-compact" data-fin-play><span class="sc-btn-label">Jugar la Finalissima<small>vs ${escapeHtml(teamName(roster, fin.rivalId))}</small></span></button>
          ${fin.status === 'declined' ? '' : '<button type="button" class="sc-link-btn" data-fin-no>No, gracias</button>'}
        </div>
      </div>` : '';
    html = `<article class="sc-panel sc-cup-card ${mine ? 'is-champion' : 'is-out'}">
      <span class="sc-badge">${mine ? '¡Campeón!' : 'Torneo terminado'}</span>
      ${mine ? `<div class="sc-cup-trophy">${trophyArt(comp)}</div>` : ''}
      <h3>${mine ? `¡${escapeHtml(teamName(roster, champ))} campeón de la ${escapeHtml(comp.name)}!` : `Campeón: ${escapeHtml(teamName(roster, champ))}`}</h3>
      <div class="sc-cup-actions">
        ${mine ? '<button type="button" class="sc-btn is-orange is-compact" data-cup-celebrate><span class="sc-btn-label">Ver el festejo</span></button>' : ''}
        <button type="button" class="sc-btn is-green is-compact" data-go="competitions"><span class="sc-btn-label">Nueva competición</span></button>
        <button type="button" class="sc-btn is-blue is-compact" data-go="home"><span class="sc-btn-label">Menú principal</span></button>
      </div>
      ${finHtml}
    </article>`;
  }
  box.innerHTML = notice + html;
  paintCrests(box);
  box.querySelector('[data-cup-play]')?.addEventListener('click', () => playCupTie());
  box.querySelector('[data-cup-lineup]')?.addEventListener('click', () => lineupEditor.open({
    teamId: state.userTeamId, lineup: state.lineup, okLabel: 'Guardar',
    onDone: (lineup) => { const st = readCup(); if (st) { st.lineup = lineup; persist(st); } },
  }));
  box.querySelector('[data-cup-sim]')?.addEventListener('click', () => {
    const st = readCup();
    if (!st) return;
    simulateNextRound(st, roster);
    persist(st);
    rememberChampion(st);
    renderCup();
  });
  box.querySelector('[data-cup-end]')?.addEventListener('click', () => {
    const st = readCup();
    if (!st) return;
    simulateToEnd(st, roster);
    persist(st);
    rememberChampion(st);
    renderCup();
  });
  box.querySelector('[data-cup-celebrate]')?.addEventListener('click', () => showChampion(state, comp));
  box.querySelector('[data-fin-play]')?.addEventListener('click', () => startFinalissima());
  box.querySelector('[data-fin-no]')?.addEventListener('click', () => {
    const st = readCup();
    if (!st?.finalissima) return;
    st.finalissima.status = 'declined';
    persist(st);
    renderCup();
  });
}

/**
 * Finalissima: campeón de la Eurocopa contra campeón de la Copa América, siempre. El rival es el campeón del otro
 * torneo si ya se jugó en este navegador; si no, sale de simularlo entero. La oferta queda guardada.
 */
function finalissimaOffer(state) {
  if (!state.finalissima) {
    const other = state.competitionId === 'euro' ? 'copa-america' : 'euro';
    const r = finalissimaRival(roster, state.competitionId, state.seed, state.userTeamId, loadChampions()[other]);
    if (!r) return null;
    state.finalissima = { ...r, status: 'offered' };
    persist(state);
  }
  return state.finalissima;
}

function startFinalissima() {
  const st = readCup();
  if (!st?.finalissima || st.status !== 'champion') return;
  const built = buildFinalissima(roster, { userTeamId: st.userTeamId, rivalId: st.finalissima.rivalId, fromId: st.competitionId, seed: st.seed });
  const state = { ...built, level: st.level, status: 'playing', champion: null, pending: null, lastRound: null, lineup: st.lineup,
    origin: { competitionId: st.competitionId, champion: st.userTeamId, otherId: st.finalissima.otherId } };
  updateStatus(state);
  saveCompetition(state);
  cupTab = 'bracket';
  renderCup();
}

function showChampion(state, comp) {
  const me = roster.team(state.userTeamId);
  const finalTie = state.bracket.rounds[state.bracket.rounds.length - 1][0];
  ui.cupSheet.innerHTML = `
    <div class="sc-confetti" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>
    <header class="sc-modal-head"><h2 id="sc-cup-modal-title">¡Campeón!</h2><button type="button" class="sc-modal-close" data-close aria-label="Cerrar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 4.6 12 10.2l5.6-5.6 1.8 1.8-5.6 5.6 5.6 5.6-1.8 1.8-5.6-5.6-5.6 5.6-1.8-1.8 5.6-5.6-5.6-5.6Z"/></svg></button></header>
    <div class="sc-champion">
      <div class="sc-cup-trophy">${trophyArt(comp)}</div>
      <p class="sc-cup-eyebrow"></p>
      <i class="sc-save-crest" data-crest="${me.id}"></i>
      <h3></h3>
      <p class="sc-cup-text"></p>
    </div>
    <div class="sc-modal-actions">
      <button type="button" class="sc-btn is-blue is-compact" data-close><span class="sc-btn-label">Ver el cuadro final</span></button>
      <button type="button" class="sc-btn is-green is-compact" data-go="home"><span class="sc-btn-label">Menú principal</span></button>
    </div>`;
  ui.cupSheet.querySelector('.sc-cup-eyebrow').textContent = comp.name;
  ui.cupSheet.querySelector('h3').textContent = teamLabel(me);
  const rivalId = finalTie.a === me.id ? finalTie.b : finalTie.a;
  const sc = finalTie.score ? (finalTie.a === me.id ? `${finalTie.score.a}-${finalTie.score.b}` : `${finalTie.score.b}-${finalTie.score.a}`) : '';
  ui.cupSheet.querySelector('.sc-cup-text').textContent = `Ganó la final por penales ${sc} a ${teamName(roster, rivalId)}.`;
  paintCrests(ui.cupSheet);
  sound.celebrate?.();
  cupModal.open(ui.cupSheet.querySelector('.sc-modal-actions [data-close]'));
}

function playCupTie() {
  const state = readCup();
  if (!state) return;
  const step = nextStep(state);
  if (step.type !== 'play') { renderCup(); return; }
  // Sólo falta confirmar las camisetas. La tanda se registra recién al tocar «Jugar».
  prematch.open({
    homeId: state.userTeamId, awayId: step.rivalId,
    lineups: { home: state.lineup },
    onStart: (extra) => {
      const fresh = readCup(), next = fresh && nextStep(fresh);
      if (next?.type !== 'play') { renderCup(); return; }
      beginUserTie(fresh, next);
      persist(fresh);
      const settings = matchSettings(fresh, roster, next);
      settings.competition.final = next.round === fresh.bracket.rounds.length - 1;
      startMatch({ ...settings, ...extra, lineups: { home: fresh.lineup } });
    },
  });
}

/** El último penal ya se definió: registra el resultado y simula el resto de la ronda (el festejo viene después). */
function finishCupTie(f) {
  const c = lastSettings.competition;
  const state = readCup();
  if (!state || state.competitionId !== c.id) { ui.finalNote.hidden = false; ui.finalNote.textContent = 'No se encontró la competición guardada: este resultado no se registra.'; return; }
  const tie = state.bracket.rounds[c.round]?.[c.index];
  if (!tie || tie.winner || (tie.a !== state.userTeamId && tie.b !== state.userTeamId)) {
    ui.finalNote.hidden = false;
    ui.finalNote.textContent = 'Ese cruce ya tenía resultado: no se registra dos veces.';
    return;
  }
  applyUserResult(state, roster, { round: c.round, index: c.index, userWon: f.userWon, kicks: { user: f.kicks.home, rival: f.kicks.away }, score: { user: f.score.home, rival: f.score.away } });
  persist(state);
  rememberChampion(state);
  const comp = competitionById(state.competitionId);
  const total = state.bracket.rounds.length;
  ui.finalEyebrow.textContent = state.stages[c.round] === comp.short ? comp.short : `${comp.short} · ${state.stages[c.round]}`;
  if (state.status === 'champion') {
    ui.finalTitle.textContent = '¡CAMPEÓN!';
    ui.finalNote.textContent = `Ganaste la ${comp.name}.`;
    ui.finalCup.textContent = 'Ver el cuadro';
  } else if (f.userWon) {
    ui.finalTitle.textContent = c.round + 1 < total ? `¡Pasaste a ${state.stages[c.round + 1].toLowerCase()}!` : '¡Ganaste!';
    ui.finalNote.textContent = 'El resto de la ronda ya se simuló: mirá el cuadro actualizado.';
    ui.finalCup.textContent = 'Ver el cuadro';
  } else if (c.round === total - 1) {
    // Perder la final (o la Finalissima): el torneo terminó, no hay nada más que simular.
    ui.finalTitle.textContent = 'Subcampeón';
    ui.finalNote.textContent = `Perdiste ${total === 1 ? 'la' : 'la final de la'} ${comp.name} por penales. Campeón: ${teamName(roster, state.champion)}.`;
    ui.finalCup.textContent = 'Ver el cuadro';
  } else {
    ui.finalTitle.textContent = 'Quedaste eliminado';
    ui.finalNote.textContent = `Te eliminaron en ${state.stages[c.round].toLowerCase()}. Podés ver cómo sigue el torneo.`;
    ui.finalCup.textContent = 'Ver el cuadro';
  }
  ui.finalNote.hidden = false;
  cupTab = 'bracket';
}

/** Los campeones de la Eurocopa y la Copa América quedan guardados para la Finalissima. */
function rememberChampion(state) {
  if (state.champion && competitionById(state.competitionId)?.finalissima) saveChampion(state.competitionId, state.champion);
}

/* ── Marcador ─────────────────────────────────────────── */
function dots(list, total) {
  const items = [];
  const n = Math.max(total, list.length);
  for (let i = 0; i < n; i += 1) {
    const li = document.createElement('li');
    const r = list[i];
    li.className = r ? `is-${r}` : 'is-pending';
    li.title = r === 'goal' ? 'Gol' : r === 'saved' ? 'Atajado' : r === 'missed' ? 'Errado' : 'Pendiente';
    items.push(li);
  }
  return items;
}

function renderScore(state) {
  const t = game.teams;
  for (const [el, box, side] of [[ui.sbHome, ui.sbHomeCrest, 'home'], [ui.sbAway, ui.sbAwayCrest, 'away']]) {
    if (box.dataset.id === t[side].id && el.firstChild) continue;
    box.dataset.id = t[side].id;
    box.replaceChildren(crestImage(t[side], 44));
    el.innerHTML = '<b></b><abbr></abbr>';                    // nombre completo en pantallas anchas, sigla en celular
    el.children[0].textContent = teamLabel(t[side]);
    el.children[1].textContent = t[side].abbr;
  }
  ui.sbHome.style.setProperty('--team', t.kits.home.base);
  ui.sbAway.style.setProperty('--team', t.kits.away.base);
  if (state.mode === 'shootout') {
    const rounds = 5;
    const extra = Math.max(state.kicks.home.length, state.kicks.away.length) > rounds;
    const total = extra ? Math.max(state.kicks.home.length, state.kicks.away.length) : rounds;
    ui.sbHomeDots.replaceChildren(...dots(state.kicks.home, total));
    ui.sbAwayDots.replaceChildren(...dots(state.kicks.away, total));
    const text = `${state.score.home} - ${state.score.away}`;
    if (ui.sbScore.textContent !== text && ui.sbScore.dataset.live) { ui.sbScore.parentElement.classList.remove('is-bump'); void ui.sbScore.offsetWidth; ui.sbScore.parentElement.classList.add('is-bump'); }
    ui.sbScore.dataset.live = '1';
    ui.sbScore.textContent = text;
    ui.sbStatus.textContent = state.finished ? 'Final' : state.suddenDeath ? 'Muerte súbita' : 'Tanda';
  } else {
    const p = state.practice;
    ui.sbHomeDots.replaceChildren();
    ui.sbAwayDots.replaceChildren();
    if (state.mode === 'practice-kick') {
      ui.sbScore.textContent = `${p.goals}/${p.kicks}`;
      ui.sbStatus.textContent = `Goles · ${p.saves} atajados · ${p.misses} errados`;
    } else {
      ui.sbScore.textContent = `${p.saves}/${p.faced}`;
      ui.sbStatus.textContent = `Atajadas · ${p.conceded} goles · ${p.misses} errados`;
    }
  }
}

function fillCard(card, player, kit, subtitle) {
  card.querySelector('strong').textContent = player.name;
  card.querySelector('span').textContent = subtitle;
  const face = card.querySelector('canvas').getContext('2d');
  if (ownCharacters()?.portrait) ownCharacters().portrait(face, 96, 96, player, kit);
  else drawPortrait(face, 96, 96, player.ap, kit);
}

let lastTurn = null;
function fillCards(info) {
  const k = info.kicker, g = info.keeper;
  fillCard(ui.cardKicker, k, info.kickerKit, `Penales ${penaltyRating(k)} · Potencia ${k.st.kp}`);
  fillCard(ui.cardKeeper, g, info.keeperKit, `Reflejos ${g.st.ref} · Atajada ${g.st.cat}`);
}

function onTurn(info) {
  const k = info.kicker, g = info.keeper;
  lastTurn = info;
  fillCards(info);
  ui.cardKicker.classList.toggle('is-user', !info.local && info.userKicks);
  ui.cardKeeper.classList.toggle('is-user', !info.local && !info.userKicks);
  const what = info.local ? `Patea ${k.name}. Ataja ${g.name}.` : info.userKicks ? `Patea ${k.name}. Detené la dirección, la altura y la potencia.` : `Patea ${k.name}. Atajás con ${g.name}: mirá la marca.`;
  ui.live.textContent = (info.suddenDeath ? 'Muerte súbita. ' : '') + what;
}

function onResult(r) {
  renderScore(r.score);
  if (r.score.kicks) [...(r.side === 'home' ? ui.sbHomeDots : ui.sbAwayDots).children][r.score.kicks[r.side].length - 1]?.classList.add('is-new');
  ui.live.textContent = r.result === 'goal' ? 'Gol' : r.result === 'saved' ? 'Atajado' : 'Errado';
}

/* ── Dos jugadores: pasar el dispositivo y elegir a escondidas ── */
const PASS_TEXT = {
  reflex: { kick: ['Te toca patear', 'Prepará el remate sin que te vean: dirección, altura y potencia.'], save: ['Te toca atajar', 'Va a aparecer una marca donde va la pelota: mové los guantes rápido.'] },
  intuition: { kick: ['Te toca patear', 'Elegí en secreto adónde va el penal y con cuánta potencia.'], save: ['Te toca atajar', 'El penal ya está elegido. ¿Adónde te tirás?'] },
};
function onPass({ step, mode, side }) {
  const who = step === 'kick' ? side : side === 'home' ? 'away' : 'home', t = game.teams, n = who === 'home' ? 1 : 2, [title, text] = PASS_TEXT[mode][step];
  ui.pass.style.setProperty('--team', t.kits[who].base);
  ui.passCrest.replaceChildren(crestImage(t[who], 96));
  ui.passPlayer.textContent = `Jugador ${n} · ${teamLabel(t[who])}`;
  ui.passTitle.textContent = title;
  ui.passText.textContent = text;
  ui.passNote.textContent = `Que el jugador ${3 - n} no mire la pantalla.`;
  ui.pass.hidden = false;
  ui.passOk.focus({ preventScroll: true });
}
function onChoice({ step, kicker, keeper }) {
  ui.choice.hidden = !step;
  if (!step) return;
  ui.power.hidden = step !== 'aim';
  ui.choiceText.textContent = step === 'aim' ? `${kicker.name}: tocá el arco y elegí la potencia` : `${keeper.name}: tocá el lugar adonde te vas a tirar`;
  ui.choiceOk.textContent = step === 'aim' ? 'Confirmar el remate' : 'Confirmar';
  for (const b of ui.power.children) b.setAttribute('aria-checked', String(b.dataset.level === 'medium'));
}
function fillPower() {
  ui.power.replaceChildren(...POWER_ZONES.map(l => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.level = l.id;
    b.setAttribute('role', 'radio');
    b.style.setProperty('--c', l.color);
    b.textContent = l.label;
    b.addEventListener('click', () => { game?.choose({ level: l.id }); for (const x of ui.power.children) x.setAttribute('aria-checked', String(x === b)); });
    return b;
  }));
}

function hidePanels() {
  for (const el of [ui.pausePanel, ui.final, ui.pass, ui.choice, ui.skip]) el.hidden = true;
}

/** Se definió la tanda: el resultado queda guardado antes del festejo. */
function onDecided(f) {
  const cup = !!lastSettings?.competition, t = game.teams;
  ui.finalEyebrow.textContent = 'Final de la tanda';
  ui.finalTitle.textContent = f.local ? `¡Ganó el jugador ${f.winner === 'home' ? 1 : 2}!` : f.userWon ? '¡Ganaste la tanda!' : 'Perdiste la tanda';
  ui.finalNote.hidden = true;
  ui.again.hidden = cup;
  ui.finalMenu.hidden = cup;
  ui.finalCup.hidden = !cup;
  ui.finalCup.textContent = 'Ver el cuadro';
  if (cup) finishCupTie(f);
  ui.live.textContent = `${teamLabel(t[f.winner])} ganó la tanda ${Math.max(f.score.home, f.score.away)}-${Math.min(f.score.home, f.score.away)}.`;
}

/** Terminaron las escenas: panel con el resumen. */
function onFinish(f) {
  const t = game.teams, won = f.local || f.userWon;
  ui.final.classList.toggle('is-win', won);
  ui.final.classList.toggle('is-lose', !won);
  const crest = (side) => { const i = document.createElement('i'); i.append(crestImage(t[side], 56)); return i; }, score = document.createElement('strong');
  score.textContent = `${f.score.home} - ${f.score.away}`;
  ui.finalScore.replaceChildren(crest('home'), score, crest('away'));
  const row = (team, list) => {
    const div = document.createElement('div');
    div.className = 'tf-final-row';
    const name = document.createElement('strong'); name.textContent = teamLabel(team);
    const ol = document.createElement('ol'); ol.className = 'tf-sb-dots'; ol.append(...dots(list, 5));
    div.append(name, ol);
    return div;
  };
  ui.finalRows.replaceChildren(row(t.home, f.kicks.home), row(t.away, f.kicks.away));
  ui.final.hidden = false;
  (ui.finalCup.hidden ? ui.again : ui.finalCup).focus();
}

/* ── Amistosos: camisetas y, si se quiere, once y orden ── */
function readLineups() {
  try { const v = JSON.parse(localStorage.getItem(LINEUPS_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
function openKits(s) {
  const saved = readLineups(), ids = { home: s.homeId, away: s.awayId };
  const lineups = { home: saved[s.homeId], away: s.local ? saved[s.awayId] : undefined };
  const edit = (side) => () => lineupEditor.open({
    teamId: ids[side], lineup: lineups[side], okLabel: 'Guardar',
    onDone: (lineup) => {
      lineups[side] = lineup;
      try { localStorage.setItem(LINEUPS_KEY, JSON.stringify({ ...readLineups(), [ids[side]]: lineup })); } catch { /* sin storage */ }
      prematch.setLineups(lineups);
    },
  });
  prematch.open({
    homeId: s.homeId, awayId: s.awayId, lineups,
    tags: s.local ? { home: 'Jugador 1', away: 'Jugador 2' } : null,
    onEdit: { home: edit('home'), away: s.local ? edit('away') : null },
    onStart: (extra) => startMatch({ ...s, ...extra, lineups }),
  });
}

/* ── Ciclo de partido ─────────────────────────────────── */
function ensureRenderer() {
  if (renderer) return;
  renderer = createRenderer(ui.canvas, { characters: charactersFor() });
  bindInput({ canvas: ui.canvas, renderer, getGame: () => (ui.pausePanel.hidden && ui.final.hidden && ui.pass.hidden ? game : null), onPause: togglePause });
  let pending = 0;
  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => { if (!ui.play.hidden) renderer.resize(); });
  });
  ro.observe(ui.stage);
}

function startMatch(settings) {
  lastSettings = settings;
  // Retratos de los dos equipos en segundo plano (el partido no los espera: cabeza simple mientras tanto).
  if (ownCharacters()?.preload) ownCharacters().preload([settings.homeId, settings.awayId]).then(() => { if (lastTurn) fillCards(lastTurn); });
  else if (charStyle() === 'cartoon') preloadTeams([settings.homeId, settings.awayId]);
  if (settings.local) saveSettings({ duel: settings.local, homeId: settings.homeId, awayId: settings.awayId });
  else if (!settings.competition) saveSettings(settings);
  const inCup = !!settings.competition;
  ui.restart.hidden = inCup;
  ui.pauseNote.hidden = !inCup;
  ui.menuBtn.textContent = inCup ? 'Salir al cuadro' : 'Menú';
  if (game) game.destroy();
  game = null;
  lastTurn = null;
  hidePanels();
  go('play', { push: location.hash !== HASH.play });
  ensureRenderer();
  renderer.resize();
  // El clic en «Jugar» / «Revancha» es el gesto que habilita el audio del navegador.
  // La carga de sonidos corre en segundo plano: el partido no la espera.
  audio.unlock().then(syncAudioUi);
  game = createGame({ renderer, roster, sound, settings, callbacks: { onTurn, onResult, onPass, onChoice, onDecided, onFinish, onScene: ({ active }) => { ui.skip.hidden = !active; } } });
  ui.play.classList.toggle('is-local', !!settings.local);
  renderScore(game.score());
  game.start();
  ui.canvas.focus({ preventScroll: true });
  ui.play.scrollIntoView({ block: 'start', behavior: 'smooth' });
  window.LAQPEntertainmentStore?.recordVisit?.('tanda-final');
}

function togglePause(force) {
  if (!game || !ui.final.hidden || !ui.pass.hidden) return;
  const pause = typeof force === 'boolean' ? force : !game.paused;
  if (pause) { game.pause(); ui.pausePanel.hidden = false; ui.resume.focus(); }
  else { game.resume(); ui.pausePanel.hidden = true; ui.canvas.focus({ preventScroll: true }); }
}

function backTo(screen) {
  go(screen);
}

function syncAudioUi() {
  ui.volume.value = String(Math.round(audio.volume * 100));
  ui.scVolume.value = ui.volume.value;
  ui.volAmbience.value = String(Math.round(audio.ambienceVolume * 100));
  ui.volEffects.value = String(Math.round(audio.effectsVolume * 100));
  for (const out of document.querySelectorAll('output[data-out]')) {
    const input = document.getElementById(out.dataset.out);
    if (input) { out.textContent = `${input.value}%`; input.style.setProperty('--pct', `${input.value}%`); }
  }
  ui.volMusic.value = String(Math.round(audio.musicVolume * 100));
  ui.musicOn.checked = audio.musicEnabled;
  document.body.classList.toggle('sc-music-off', !audio.musicEnabled);
  const musicNote = audio.musicStatus === 'missing' ? 'Todavía no hay una canción cargada: los menús quedan en silencio.'
    : audio.musicStatus === 'off' ? 'La música está desactivada en el manifiesto de sonidos.'
      : audio.muted && audio.musicEnabled ? 'El sonido general está desactivado: la música también.' : '';
  ui.musicNote.textContent = musicNote;
  ui.musicNote.hidden = !musicNote;
  for (const out of document.querySelectorAll('output[data-out="sc-vol-music"]')) out.textContent = `${ui.volMusic.value}%`;
  ui.volMusic.style.setProperty('--pct', `${ui.volMusic.value}%`);
  ui.mute.checked = !audio.muted;
  ui.soundOn.checked = !audio.muted;
  document.body.classList.toggle('sc-sound-off', audio.muted);
  ui.soundBtn.classList.toggle('is-muted', audio.muted);
  ui.soundBtn.setAttribute('aria-pressed', String(!audio.muted));
  if (ui.audioNote) {
    ui.audioNote.textContent = audio.loadedCount
      ? ''
      : audio.status === 'loading' ? 'Cargando sonidos…' : 'Todavía no hay sonidos cargados: el juego funciona en silencio.';
    ui.audioNote.hidden = !!audio.loadedCount;
  }
}

async function init() {
  if (new URLSearchParams(location.search).has('debug')) {
    // Gancho para pruebas automatizadas (no se usa en el juego).
    window.__tandaFinal = { get game() { return game; }, get roster() { return roster; }, get renderer() { return renderer; }, get audio() { return audio; }, get preview() { return preview; }, get fullscreen() { return fullscreen; }, get picker() { return picker; }, get cup() { return readCup(); } };
  }
  const saved = readSettings();
  // El manifiesto de sonidos se pide ya (sin audio): el primer toque arranca la música al instante.
  audio.prepare();
  const { roster: r, demo } = await loadRoster();
  roster = r;
  picker = createTeamPicker({ root: document.getElementById('sc-picker'), roster });
  lineupEditor = createLineupEditor({ root: document.getElementById('sc-lineup'), roster, characters: ownCharacters });
  cupModal = createModal(document.getElementById('sc-cup-modal'));
  fillTeams(saved);
  fillLevels(saved);
  fillPower();
  if (saved.duel) for (const radio of ui.duel.querySelectorAll('input[name="duel"]')) radio.checked = radio.value === saved.duel;
  if (saved.mode) {
    const radio = ui.setup.querySelector(`input[name="mode"][value="${CSS.escape(saved.mode)}"]`);
    if (radio) radio.checked = true;
  }
  ui.loading.hidden = true;
  if (demo) { ui.error.hidden = false; ui.error.textContent = 'No se pudo cargar la base de jugadores: se usan dos equipos de demostración.'; }
  prematch = createPrematch({ root: document.getElementById('sc-prematch'), roster, characters: ownCharacters });
  ui.setup.addEventListener('submit', (e) => {
    e.preventDefault();
    const s = currentSettings();
    // Practicar arranca directo (camisetas combinadas solas); la tanda pasa por las camisetas.
    if (s.mode === 'shootout') openKits(s); else startMatch(s);
  });
  ui.duel.addEventListener('submit', (e) => {
    e.preventDefault();
    const { homeId, awayId, level, difficulty } = currentSettings();
    openKits({ mode: 'shootout', local: new FormData(ui.duel).get('duel'), homeId, awayId, level, difficulty });
  });
  ui.passOk.addEventListener('click', () => { ui.pass.hidden = true; ui.canvas.focus({ preventScroll: true }); game?.ready(); });
  ui.choiceOk.addEventListener('click', () => { ui.canvas.focus({ preventScroll: true }); game?.confirm(); });
  ui.skip.addEventListener('click', () => game?.skip());
  ui.pauseBtn.addEventListener('click', () => togglePause());
  ui.resume.addEventListener('click', () => togglePause(false));
  ui.restart.addEventListener('click', () => startMatch(lastSettings));
  const setupScreen = () => (lastSettings?.local ? 'duel' : 'training');
  ui.menuBtn.addEventListener('click', () => backTo(lastSettings?.competition ? 'cup' : setupScreen()));
  ui.finalCup.addEventListener('click', () => {
    go('cup');
  });
  for (const b of ui.screens.cup.querySelectorAll('[data-cup-tab]')) b.addEventListener('click', () => { cupTab = b.dataset.cupTab; renderCup(); });
  ui.again.addEventListener('click', () => startMatch(lastSettings));
  ui.finalMenu.addEventListener('click', () => backTo(setupScreen()));
  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-go]');
    if (target) { e.preventDefault(); go(target.dataset.go); }
  });
  window.addEventListener('popstate', () => showScreen(screenFromHash()));
  ui.levels.addEventListener('change', () => { saveSettings({ level: currentLevelKey() }); syncLevelLabel(); });
  ui.soundOn.addEventListener('change', () => { audio.setMuted(!ui.soundOn.checked); syncAudioUi(); });
  ui.scVolume.addEventListener('input', () => { audio.setVolume(Number(ui.scVolume.value) / 100); syncAudioUi(); });
  // La vista previa sólo corre si está en pantalla y la pestaña visible.
  new IntersectionObserver(([entry]) => {
    preview.visible = entry.isIntersecting;
    if (preview.visible) startPreview(); else stopPreview();
  }).observe(ui.previewBox);
  ui.soundBtn.addEventListener('click', () => { audio.setMuted(!audio.muted); syncAudioUi(); });
  ui.volume.addEventListener('input', () => { audio.setVolume(Number(ui.volume.value) / 100); syncAudioUi(); });
  ui.mute.addEventListener('change', () => { audio.setMuted(!ui.mute.checked); syncAudioUi(); });
  ui.volAmbience.addEventListener('input', () => { audio.setMix('ambience', Number(ui.volAmbience.value) / 100); syncAudioUi(); });
  ui.volEffects.addEventListener('input', () => { audio.setMix('effects', Number(ui.volEffects.value) / 100); syncAudioUi(); });
  for (const radio of ui.charStyles) radio.addEventListener('change', () => { saveSettings({ charStyle: radio.value }); applyCharStyle(); });
  applyCharStyle();
  ui.musicOn.addEventListener('change', () => { audio.setMusicEnabled(ui.musicOn.checked); audio.unlock().then(syncAudioUi); syncAudioUi(); });
  ui.volMusic.addEventListener('input', () => { audio.setMusicVolume(Number(ui.volMusic.value) / 100); syncAudioUi(); });
  // Los navegadores sólo dejan sonar audio después de un gesto: el primero en los menús arranca
  // la música (y si el navegador la bloqueó, el siguiente gesto lo vuelve a intentar).
  const wakeAudio = () => {
    if (audio.status === 'idle' || audio.musicStatus === 'idle' || audio.musicStatus === 'blocked') audio.unlock().then(syncAudioUi);
  };
  document.addEventListener('pointerdown', wakeAudio, true);
  document.addEventListener('keydown', wakeAudio, true);
  for (const slot of ui.slots) slot.addEventListener('click', () => openPicker(slot));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game && !game.paused) togglePause(true);
    if (document.hidden) stopPreview(); else startPreview();
    audio.setMusicHidden(document.hidden);
  });
  // Pantalla completa / modo inmersivo (sólo presentación: no pausa ni reinicia nada).
  fullscreen = initFullscreen({
    target: document.getElementById('contenido'),
    buttons: [document.getElementById('sc-fullscreen'), document.getElementById('tf-fullscreen')],
    status: document.getElementById('sc-fs-status'),
    onChange: () => {
      // Los ResizeObserver del partido y de la vista previa recalculan el lienzo; esto sólo
      // devuelve el foco al juego para que teclado y puntero sigan donde estaban.
      if (game && !ui.play.hidden) ui.canvas.focus({ preventScroll: true });
    },
  });
  syncAudioUi();
  // Cada pantalla es una «app»: al recargar se abre desde arriba (y la vista previa queda visible).
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);
  showScreen(screenFromHash());
}

init().catch((error) => {
  console.error(error);
  ui.loading.hidden = true;
  ui.error.hidden = false;
  ui.error.textContent = 'No se pudo iniciar el juego. Recargá la página para intentarlo de nuevo.';
});
