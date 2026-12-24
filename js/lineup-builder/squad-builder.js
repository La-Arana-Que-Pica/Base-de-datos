'use strict';

(function initSquadBuilder(root) {
  const SCHEMA_VERSION = 4;
  const STORAGE_KEY = 'laqp_squad_builder_saves_v1';
  const DRAFT_KEY = 'laqp_squad_builder_draft_v1';
  const MAX_BENCH = 12;
  const SEARCH_LIMIT = 40;
  const CUSTOM_PLAYERS_KEY = 'laqp_squad_builder_custom_players_v1';
  const UI_KEY = 'laqp_squad_builder_ui_v1';
  const CUSTOM_DB = 'laqp_squad_builder_assets_v1';

  function positionFamily(position) {
    if (position === 'GK') return 'GK';
    if (['CB','LB','RB'].includes(position)) return 'DEF';
    if (['DMF','CMF','LMF','RMF','AMF'].includes(position)) return 'MID';
    return 'FWD';
  }

  function positionFit(player, expected) {
    if (!player || !expected) return 'out';
    if (player.position === expected) return 'natural';
    if ((player.secondaryPositions || []).includes(expected)) return 'compatible';
    return 'out';
  }

  function remapAssignments(assignments, oldFormation, newFormation, playersById) {
    const entries = Object.entries(assignments || {}).map(([slotId, assignment]) => ({
      assignment,
      oldSlot: {
        ...((oldFormation.slots || []).find(slot => slot.id === slotId) || { x: 50, y: 50, position: '' }),
        x: Number.isFinite(Number(assignment.x)) ? Number(assignment.x) : ((oldFormation.slots || []).find(slot => slot.id === slotId)?.x || 50),
        y: Number.isFinite(Number(assignment.y)) ? Number(assignment.y) : ((oldFormation.slots || []).find(slot => slot.id === slotId)?.y || 50),
      },
    }));
    const candidates = [];
    entries.forEach((entry, entryIndex) => {
      const player = playersById.get(String(entry.assignment.playerId));
      newFormation.slots.forEach((slot, slotIndex) => {
        const fit = positionFit(player, slot.position);
        const fitCost = fit === 'natural' ? 0 : fit === 'compatible' ? 18 :
          positionFamily(player && player.position) === positionFamily(slot.position) ? 38 : 72;
        const distance = Math.hypot(entry.oldSlot.x - slot.x, entry.oldSlot.y - slot.y) * .35;
        candidates.push({ entryIndex, slotIndex, score: fitCost + distance });
      });
    });
    candidates.sort((a, b) => a.score - b.score || a.entryIndex - b.entryIndex || a.slotIndex - b.slotIndex);
    const usedEntries = new Set(), usedSlots = new Set(), result = {};
    candidates.forEach(candidate => {
      if (usedEntries.has(candidate.entryIndex) || usedSlots.has(candidate.slotIndex)) return;
      usedEntries.add(candidate.entryIndex);
      usedSlots.add(candidate.slotIndex);
      const slot = newFormation.slots[candidate.slotIndex];
      result[slot.id] = { ...entries[candidate.entryIndex].assignment, x: slot.x, y: slot.y };
    });
    return result;
  }

  function encodeShareState(value) {
    const json = JSON.stringify(value);
    if (typeof TextEncoder !== 'undefined') {
      const bytes = new TextEncoder().encode(json);
      let binary = '';
      bytes.forEach(byte => { binary += String.fromCharCode(byte); });
      return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    }
    return Buffer.from(json, 'utf8').toString('base64url');
  }

  function decodeShareState(value) {
    const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
    if (typeof TextDecoder !== 'undefined') {
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    }
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
  }

  const utils = { positionFamily, positionFit, remapAssignments, encodeShareState, decodeShareState };
  root.LAQPSquadBuilderUtils = utils;
  if (typeof module !== 'undefined') module.exports = utils;
  if (typeof document === 'undefined') return;

  const formationsApi = root.LAQPBuilderFormations;
  const valueApi = root.LAQPTransferValue;
  const draftView = root.LAQPBuilderDraftView;
  const views = root.LAQPBuilderViews;
  const projectField = (x,y) => views.project(state.viewMode,x,y,draftView);
  const unprojectField = (x,y) => views.unproject(state.viewMode,x,y,draftView);
  const fieldPath = points => views.fieldPath(state.viewMode,points,draftView);
  const pitchSurface = () => views.pitchSurface(state.viewMode,draftView);
  const text = key => root.t?.('builder.'+key) || key;
  // Textos del canvas y valores de campos: no pasan por el traductor del DOM (js/page-i18n.js).
  const localized = value => root.laqpT ? root.laqpT(value) : value;
  const DEFAULT_NAME = 'Mi alineación';
  const shownName = () => !state.name || state.name === DEFAULT_NAME ? localized(DEFAULT_NAME) : state.name;
  const positionLabel = role => views.positionLabel(role,root.getCurrentLanguage?.() || 'es',root.i18nMap?.('positions'));
  const positionName = role => root.i18nLookup?.('positionNames',role,positionLabel(role)) || positionLabel(role);
  if (!formationsApi || !valueApi) return;

  const state = {
    data: null,
    playersById: new Map(),
    customPlayersById: new Map(),
    customImageUrls: new Map(),
    teamsById: new Map(),
    formationId: '4-2-3-1',
    baseTeamId: '',
    customTeam: null,
    name: DEFAULT_NAME,
    budget: null,
    xi: {},
    fieldSlots: {},
    bench: Array(MAX_BENCH).fill(null),
    squadLine: '',
    globalLine: '',
    selectedPlayerId: '',
    selectedTarget: null,
    currentSaveId: '',
    createdAt: '',
    viewMode: 'draft',
    guideMode: 'auto',
    placementMode: 'suggested',
    playerPanelMinimized: false,
  };

  const el = {};
  let toastTimer = 0;
  let dialogTarget = null;
  let pointerDrag = null;
  let nativeDrag = null;
  let actionTarget = null;
  let suppressPitchClickUntil = 0;
  let requestedLineupLoaded = false;
  const authUser = () => root.LAQPAuth?.user || null;
  const supabase = () => root.LAQP_SUPABASE || null;

  function cacheElements() {
    [
      'builder-name','builder-league','builder-team','builder-create-custom-team','builder-formation','builder-budget','builder-save','builder-saved',
      'builder-share','builder-export','builder-loading','builder-error','builder-retry','builder-app','builder-pitch','builder-slots','builder-guides-overlay','builder-placement',
      'builder-bench-slots','builder-bench-count','builder-selection-hint','builder-scheme-status','builder-reset-formation','builder-clear','builder-clear-dialog','builder-confirm-clear','builder-squad-query','builder-squad-note',
      'builder-squad-list','builder-global-query','builder-global-team','builder-global-overall',
      'builder-search-note','builder-search-list','builder-count-label','builder-average-overall','builder-average-age',
      'builder-player-count','builder-transfer-count','builder-spend-label','builder-transfer-spend','builder-budget-summary',
      'builder-budget-left','builder-transfers-title','builder-transfer-list','builder-player-dialog','builder-player-dialog-title',
      'builder-dialog-query','builder-dialog-list','builder-saved-dialog','builder-saved-list','builder-toast','builder-team-lineup-actions','builder-team-lineup-copy','builder-load-team-lineup','builder-restore-team-lineup','builder-panel-collapse','builder-guides','builder-export-dialog','builder-export-format','builder-export-title','builder-export-subtitle','builder-export-preview','builder-preview-export','builder-confirm-export','builder-custom-dialog','builder-custom-form','builder-custom-dialog-title','builder-custom-id','builder-custom-name','builder-custom-position','builder-custom-overall','builder-custom-age','builder-custom-team','builder-custom-nationality','builder-custom-photo','builder-custom-image-url','builder-custom-photo-status','builder-delete-custom','builder-remove-custom-from-lineup','builder-send-custom-to-bench','builder-custom-manager-dialog','builder-custom-manager-list','builder-create-custom','builder-manage-custom','builder-custom-team-dialog','builder-custom-team-form','builder-custom-team-name','builder-custom-team-short','builder-custom-team-league','builder-custom-team-budget','builder-custom-team-crest','builder-custom-team-status','builder-player-actions-dialog','builder-player-actions-title',
    ].forEach(id => { el[id] = document.getElementById(id); });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char]));
  }

  function normalize(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
  }

  function showToast(message, isError) {
    window.clearTimeout(toastTimer);
    el['builder-toast'].textContent = message;
    el['builder-toast'].classList.toggle('is-error', !!isError);
    el['builder-toast'].classList.add('is-visible');
    toastTimer = window.setTimeout(() => el['builder-toast'].classList.remove('is-visible'), 2600);
  }

  function currentFormation() {
    return formationsApi.byId[state.formationId] || formationsApi.formations[0];
  }

  function formationSlot(slotId, formation = currentFormation()) {
    return (formation.slots || []).find(slot => slot.id === slotId) || null;
  }

  function createFieldSlots(formation = currentFormation()) {
    const standard=draftView.standardPositions(formation);
    return Object.fromEntries((formation.slots || []).map(slot => [slot.id, {
      slotId: slot.id, x: standard[slot.id].x, y: standard[slot.id].y, role: slot.position, locked: slot.position === 'GK',
    }]));
  }

  function ensureFieldSlots() {
    const formation = currentFormation();
    if (!state.fieldSlots || !Object.keys(state.fieldSlots).length) state.fieldSlots = createFieldSlots(formation);
    formation.slots.forEach(slot => {
      if (!state.fieldSlots[slot.id]) state.fieldSlots[slot.id] = { slotId:slot.id, x:slot.x, y:slot.y, role:slot.position, locked:slot.position === 'GK' };
      if (slot.position === 'GK') {
        const standard=draftView.standardPositions(formation)[slot.id];
        state.fieldSlots[slot.id].x = standard.x; state.fieldSlots[slot.id].y = standard.y; state.fieldSlots[slot.id].locked = true;
      }
    });
  }

  function clampCoordinate(value, min = 5, max = 95) {
    return Math.min(max, Math.max(min, Number(value) || 0));
  }

  function assignmentCoordinates(slotId, assignment) {
    const slot = formationSlot(slotId) || { x: 50, y: 50 };
    const fieldSlot = state.fieldSlots && state.fieldSlots[slotId];
    return {
      x: Number.isFinite(Number(fieldSlot && fieldSlot.x)) ? clampCoordinate(fieldSlot.x) : Number.isFinite(Number(assignment && assignment.x)) ? clampCoordinate(assignment.x) : slot.x,
      y: Number.isFinite(Number(fieldSlot && fieldSlot.y)) ? clampCoordinate(fieldSlot.y) : Number.isFinite(Number(assignment && assignment.y)) ? clampCoordinate(assignment.y) : slot.y,
    };
  }

  function hasCustomLayout() {
    ensureFieldSlots();
    return Object.entries(state.fieldSlots).some(([slotId, fieldSlot]) => {
      const slot = formationSlot(slotId);
      if (!slot) return false;
      const coordinates = assignmentCoordinates(slotId, fieldSlot);
      const standard=draftView.standardPositions(currentFormation())[slotId];
      return Math.abs(coordinates.x - standard.x) > .2 || Math.abs(coordinates.y - standard.y) > .2;
    });
  }

  function getPlayer(playerId) {
    return state.customPlayersById.get(String(playerId)) || state.playersById.get(String(playerId)) || {
      id: String(playerId || ''), name: `Jugador no disponible (${playerId})`, position: '', secondaryPositions: [],
      overall: null, age: null, clubId: '', clubIds: [], miniface: 'img/players/default.webp', pes2018Miniface: '', missing: true,
    };
  }

  function getTeam(teamId) {
    if (state.customTeam && String(state.customTeam.id) === String(teamId)) return state.customTeam;
    return state.teamsById.get(String(teamId)) || null;
  }

  function displayTeamName(name) {
    const lowerWords = new Set(['de','del','la','las','los','y']);
    return String(name || '').trim().split(/\s+/).map((word, index) => {
      if (!word) return '';
      const lowered = word.toLocaleLowerCase('es');
      if (index && lowerWords.has(lowered)) return lowered;
      if (/^[A-ZÁÉÍÓÚÜÑ.]{1,3}$/.test(word)) return word;
      return lowered.charAt(0).toLocaleUpperCase('es') + lowered.slice(1);
    }).join(' ');
  }

  function teamLabel(team) {
    return team ? displayTeamName(team.name) : '';
  }

  function assignmentForPlayer(playerId) {
    const wanted = String(playerId);
    for (const [slotId, assignment] of Object.entries(state.xi)) {
      if (String(assignment.playerId) === wanted) return { area: 'xi', id: slotId, assignment };
    }
    const benchIndex = state.bench.findIndex(assignment => assignment && String(assignment.playerId) === wanted);
    return benchIndex >= 0 ? { area: 'bench', id: benchIndex, assignment: state.bench[benchIndex] } : null;
  }

  function targetKey(target) {
    return target ? `${target.area}:${target.id}` : '';
  }

  function assignmentAt(target) {
    return target.area === 'xi' ? state.xi[target.id] || null : state.bench[Number(target.id)] || null;
  }

  function setAssignment(target, assignment) {
    if (target.area === 'xi') {
      if (assignment) state.xi[target.id] = assignment;
      else delete state.xi[target.id];
    } else {
      state.bench[Number(target.id)] = assignment || null;
    }
  }

  function createAssignment(playerId) {
    const player = getPlayer(playerId);
    return {
      playerId: String(playerId),
      originTeamId: state.baseTeamId && (player.clubIds || []).includes(state.baseTeamId) ? state.baseTeamId : (player.clubId || ''),
      estimatedTransferFee: valueApi.estimatedTransferFee(player),
    };
  }

  function isTransfer(assignment) {
    if (!state.baseTeamId) return false;
    return String(assignment.originTeamId || '') !== state.baseTeamId;
  }

  function hasChangedMembership(assignment) {
    if (!assignment.originTeamId) return false;
    const player = getPlayer(assignment.playerId);
    return !player.missing && !(player.clubIds || []).includes(String(assignment.originTeamId));
  }

  function firstEmptyBench() {
    return state.bench.findIndex(item => !item);
  }

  function removePlayer(playerId) {
    const location = assignmentForPlayer(playerId);
    if (!location) return;
    setAssignment(location, null);
    state.selectedPlayerId = '';
    state.selectedTarget = null;
    commit();
    showToast('Jugador quitado de la alineación.');
  }

  function placePlayer(playerId, target, coordinates) {
    const source = assignmentForPlayer(playerId);
    const destination = assignmentAt(target);

    if (source && source.area === 'xi' && state.fieldSlots[source.id]?.locked && targetKey(source) !== targetKey(target)) {
      showToast('El slot de arquero permanece fijo. Podés cambiar, enviar al banco o eliminar al jugador.', true);
      return;
    }

    if (source && targetKey(source) === targetKey(target)) {
      highlightLocation(source);
      showToast('Ese jugador ya está en esa posición. Tocá otra posición para moverlo.');
      return;
    }

    const moving = { ...(source ? source.assignment : createAssignment(playerId)) };
    if (target.area === 'xi') {
      ensureFieldSlots();
      const fieldSlot = state.fieldSlots[target.id];
      if (coordinates && fieldSlot && !fieldSlot.locked) {
        fieldSlot.x = clampCoordinate(coordinates.x); fieldSlot.y = clampCoordinate(coordinates.y);
      }
      delete moving.x; delete moving.y;
    } else {
      delete moving.x;
      delete moving.y;
    }
    if (destination) {
      if (source) {
        const displaced = { ...destination };
        delete displaced.x; delete displaced.y;
        setAssignment(source, displaced);
      } else {
        const emptyBench = firstEmptyBench();
        if (emptyBench < 0) {
          showToast('No hay espacio en el banco para desplazar al jugador actual.', true);
          return;
        }
        state.bench[emptyBench] = destination;
      }
    } else if (source) {
      setAssignment(source, null);
    }
    setAssignment(target, moving);
    state.selectedPlayerId = '';
    state.selectedTarget = null;
    commit();
  }

  function nearestSlotTo(x, y, onlyEmpty) {
    ensureFieldSlots();
    const slots = currentFormation().slots.filter(slot => !onlyEmpty || !state.xi[slot.id]);
    return slots.sort((a, b) => {
      const pointA = state.fieldSlots[a.id] || a, pointB = state.fieldSlots[b.id] || b;
      return Math.hypot(pointA.x - x, pointA.y - y) - Math.hypot(pointB.x - x, pointB.y - y);
    })[0] || null;
  }

  function placePlayerOnPitch(playerId, x, y) {
    const coordinates = snapCoordinates(x, y, playerId);
    const source = assignmentForPlayer(playerId);
    if (source && source.area === 'xi') {
      ensureFieldSlots();
      if (state.fieldSlots[source.id]?.locked) { showToast('El arquero permanece fijo frente al arco.', true); return; }
      state.fieldSlots[source.id].x = coordinates.x;
      state.fieldSlots[source.id].y = coordinates.y;
      state.selectedPlayerId = '';
      state.selectedTarget = null;
      commit();
      return;
    }
    const slot = nearestSlotTo(coordinates.x, coordinates.y, true) || nearestSlotTo(coordinates.x, coordinates.y, false);
    if (slot) placePlayer(playerId, { area: 'xi', id: slot.id }, coordinates);
  }

  function resetFormationLayout() {
    state.fieldSlots = createFieldSlots();
    commit();
    showToast('Jugadores reubicados según el esquema base.');
  }

  function openClearDialog() {
    if (typeof el['builder-clear-dialog'].showModal === 'function') el['builder-clear-dialog'].showModal();
    else el['builder-clear-dialog'].setAttribute('open', '');
  }

  function clearLineup() {
    state.xi = {};
    state.bench = Array(MAX_BENCH).fill(null);
    state.selectedPlayerId = '';
    state.selectedTarget = null;
    actionTarget = null;
    if (el['builder-clear-dialog'].open && typeof el['builder-clear-dialog'].close === 'function') el['builder-clear-dialog'].close();
    else el['builder-clear-dialog'].removeAttribute('open');
    commit();
    showToast('Alineación limpiada. Se conservaron el esquema y las posiciones personalizadas.');
  }

  function handlePlayerChoice(playerId) {
    const existing = assignmentForPlayer(playerId);
    if (state.selectedTarget) {
      placePlayer(playerId, state.selectedTarget);
      closePlayerDialog();
      closeMobilePanels();
      return;
    }
    if (existing) {
      state.selectedPlayerId = String(playerId);
      renderSelection();
      highlightLocation(existing);
      showToast('Ese jugador ya está en la alineación. Elegí otro destino para moverlo.');
      return;
    }
    state.selectedPlayerId = String(playerId);
    renderSelection();
  }

  function handleTarget(target) {
    const destination = assignmentAt(target);
    if (state.selectedPlayerId) {
      const existing = assignmentForPlayer(state.selectedPlayerId);
      if (existing && targetKey(existing) === targetKey(target)) openPlayerActions(target);
      else {
        placePlayer(state.selectedPlayerId, target);
      }
      return;
    }
    if (destination) {
      openPlayerActions(target);
      return;
    }
    state.selectedTarget = target;
    renderSelection();
    openPlayerDialog(target);
  }

  function openPlayerActions(target) {
    const assignment = assignmentAt(target);
    if (!assignment) return;
    actionTarget = target;
    const player = getPlayer(assignment.playerId);
    el['builder-player-actions-title'].textContent = player.name;
    if (typeof el['builder-player-actions-dialog'].showModal === 'function') el['builder-player-actions-dialog'].showModal();
  }

  function closePlayerActions() {
    if (el['builder-player-actions-dialog'].open) el['builder-player-actions-dialog'].close();
  }

  function handlePlayerSlotAction(action) {
    const target = actionTarget;
    const assignment = target && assignmentAt(target);
    if (!target || !assignment) { closePlayerActions(); return; }
    if (action === 'change') {
      closePlayerActions(); state.selectedPlayerId = ''; state.selectedTarget = target; renderSelection(); openPlayerDialog(target); return;
    }
    if (action === 'bench') {
      const index = firstEmptyBench();
      if (index < 0) { showToast('No hay espacio en el banco.', true); return; }
      state.bench[index] = assignment; setAssignment(target, null);
      closePlayerActions(); state.selectedPlayerId = ''; state.selectedTarget = null; commit(); showToast('Jugador enviado al banco.'); return;
    }
    if (action === 'remove') {
      setAssignment(target, null); closePlayerActions(); state.selectedPlayerId = ''; state.selectedTarget = null; commit(); showToast('Jugador quitado; el hueco táctico se conservó.');
    }
  }

  function imageMarkup(player, className) {
    if (player.custom) return `<img class="${className || ''}" alt="${escapeHtml(player.name)}" draggable="false" loading="lazy" src="img/players/default.webp" data-custom-image-id="${escapeHtml(player.id)}">`;
    return `<img class="${className || ''}" alt="${escapeHtml(player.name)}" draggable="false" loading="lazy" data-player-id="${escapeHtml(player.id)}" data-miniface-current-src="${escapeHtml(player.miniface || 'img/players/default.webp')}" data-miniface-pes-src="${escapeHtml(player.pes2018Miniface || '')}">`;
  }

  function playerRowMarkup(player, context) {
    const location = assignmentForPlayer(player.id);
    const external = state.baseTeamId && !(player.clubIds || []).includes(state.baseTeamId);
    const showPrice = context === 'search' && (external || !state.baseTeamId);
    const club = getTeam(player.clubId);
    return `<button type="button" class="builder-player-row${location ? ' is-used' : ''}${state.selectedPlayerId === player.id ? ' is-selected' : ''}" data-player-id="${escapeHtml(player.id)}" draggable="true">
      ${imageMarkup(player)}
      <span class="builder-player-copy"><strong>${escapeHtml(player.name)}${player.custom ? ' <em>PERSONALIZADO</em>' : ''}</strong><small>${escapeHtml(positionLabel(player.position))}${player.age ? ` · ${player.age} años` : ''}${club ? ` · ${escapeHtml(club.name)}` : (player.teamName ? ` · ${escapeHtml(player.teamName)}` : '')}</small></span>
      <span class="builder-player-meta"><span class="builder-player-overall">${player.overall || '—'}</span>${showPrice ? `<span class="builder-player-price">${valueApi.formatEstimatedMoney(valueApi.estimatedTransferFee(player))}</span>` : ''}</span>
      <span class="builder-player-add" aria-hidden="true">${location ? '✓' : '+'}</span>
    </button>`;
  }

  function slotCardMarkup(assignment, bench) {
    const player = getPlayer(assignment.playerId);
    const transfer = isTransfer(assignment);
    const changed = hasChangedMembership(assignment);
    const title = changed ? 'El jugador ya no pertenece al club que tenía al guardar esta alineación.' : '';
    const club = getTeam(player.clubId);
    const flag = /^\d+$/.test(String(player.nationalityId || player.countryId || '')) ? `img/flags/${player.nationalityId || player.countryId}.webp` : '';
    return `<span class="builder-slot-card quality-${draftView.tier(player.overall)}" title="${escapeHtml(title || player.name)}">
      <span class="builder-card-summary"><span class="builder-slot-overall">${player.overall || '—'}</span><span class="builder-slot-position">${escapeHtml(positionLabel(player.position))}</span><span class="builder-card-insignia">${flag ? `<img src="${flag}" alt="" onerror="this.style.visibility='hidden'">` : ''}${club && !club.custom ? `<img src="${escapeHtml(club.crest || 'img/teams/default.webp')}" alt="" onerror="this.style.visibility='hidden'">` : ''}</span></span>
      <span class="builder-card-portrait">${imageMarkup(player)}</span>
      ${transfer ? '<span class="builder-transfer-mark" aria-label="Fichaje">€</span>' : changed ? '<span class="builder-transfer-mark" aria-label="Club actualizado">!</span>' : ''}
      <span class="builder-slot-name">${escapeHtml(draftView.compactName(player.name))}</span>
    </span>`;
  }

  function fieldPlayerMarkup(assignment, role) {
    if (state.viewMode === 'draft') return slotCardMarkup(assignment, false);
    const player = getPlayer(assignment.playerId);
    const label = escapeHtml(positionLabel(role || player.position));
    const name = '<span class="builder-flat-name">'+escapeHtml(draftView.compactName(player.name))+'</span>';
    const rating = player.overall || '—';
    const transfer = isTransfer(assignment) ? '<span class="builder-flat-transfer" aria-label="'+escapeHtml(text('transfer'))+'">€</span>' : '';
    return '<span class="builder-flat-player builder-'+state.viewMode+'-player" style="--role-tone:'+views.tone(role || player.position)+'">'+(state.viewMode === 'classic'
      ? '<span class="builder-classic-face">'+imageMarkup(player)+'</span><span class="builder-classic-stats"><span class="builder-flat-position">'+label+'</span><b>'+rating+'</b></span>'+name
      : '<span class="builder-tactical-rating">'+rating+'</span>'+name+'<span class="builder-flat-position">'+label+'</span>')+transfer+'</span>';
  }

  function applyView() {
    const pitch = el['builder-pitch'];
    pitch.dataset.view = state.viewMode;
    document.querySelector('.builder-board-column').dataset.view = state.viewMode;
    pitch.querySelector('.builder-draft-surface')?.remove();
    pitch.insertAdjacentHTML('afterbegin',pitchSurface());
    document.querySelectorAll('[data-builder-view]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.builderView === state.viewMode)));
    fitFlatFieldLines();
    clearDragGuides();
  }

  // Keep the centre circle round as the flat editing surface adapts to screen width.
  function fitFlatFieldLines() {
    const pitch=el['builder-pitch'],surface=pitch.querySelector('.builder-flat-surface');
    if(!surface || !pitch.clientWidth)return;
    const rx=7.84*pitch.clientHeight/pitch.clientWidth;
    surface.querySelector('ellipse[cy="49"]')?.setAttribute('rx',rx);
    const arc=surface.querySelector('[data-penalty-arcs]');
    if(arc) { const half=rx*.8; arc.setAttribute('d',`M${50-half} 18.14 A${rx} 7.84 0 0 0 ${50+half} 18.14 M${50-half} 79.86 A${rx} 7.84 0 0 1 ${50+half} 79.86`); }
  }

  function focusFlatEditor() {
    if(state.viewMode === 'draft' || !matchMedia('(min-width:761px)').matches)return;
    requestAnimationFrame(()=>{
      const workspace=document.querySelector('.builder-workspace');
      const top=document.getElementById('header').getBoundingClientRect().height+document.querySelector('.builder-toolbar').getBoundingClientRect().height+12;
      window.scrollTo({top:Math.max(0,workspace.getBoundingClientRect().top+window.scrollY-top),behavior:'instant'});
    });
  }

  function localizeBuilder() {
    root.applyI18nToDocument?.();
    document.documentElement.dir = root.getCurrentLanguage?.() === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('#builder-custom-position option').forEach(option => { option.textContent = positionLabel(option.value); });
    document.querySelectorAll('[data-line="GK"]').forEach(button => { button.textContent = positionLabel('GK'); });
    if (state.data) { renderPitch(); renderBench(); renderSquad(); renderSearch(); }
  }

  function renderPitch() {
    const formation = currentFormation();
    ensureFieldSlots();
    el['builder-slots'].innerHTML = formation.slots.map(slot => {
      const fieldSlot = state.fieldSlots[slot.id] || slot;
      const assignment = state.xi[slot.id];
      const player = assignment ? getPlayer(assignment.playerId) : null;
      const fit = assignment ? positionFit(player, slot.position) : '';
      const tactical = assignmentCoordinates(slot.id, assignment);
      const coordinates = projectField(tactical.x,tactical.y);
      const selected = assignment && state.selectedPlayerId === String(assignment.playerId);
      const isTarget = state.selectedTarget && state.selectedTarget.area === 'xi' && state.selectedTarget.id === slot.id;
      return `<button type="button" class="builder-slot${assignment ? ` is-${fit}` : ''}${selected || isTarget ? ' is-target' : ''}${fieldSlot.locked ? ' is-locked' : ''}" data-target-area="xi" data-assigned-player-id="${assignment ? escapeHtml(assignment.playerId) : ''}" data-target-id="${slot.id}" data-slot-role="${escapeHtml(fieldSlot.role || slot.position)}"${fieldSlot.locked ? ' data-slot-locked="true"' : ''}${assignment ? ' data-has-player="true"' : ''} style="left:${coordinates.x}%;top:${coordinates.y}%;z-index:${assignment ? Math.round(coordinates.y) + 3 : 2}" aria-label="${escapeHtml(positionName(fieldSlot.role || slot.position))}${player ? `: ${escapeHtml(player.name)}` : ', '+text('empty')}">
        ${assignment ? fieldPlayerMarkup(assignment, fieldSlot.role || slot.position) : `<span class="builder-slot-empty"><b>+</b><small>${escapeHtml(positionLabel(fieldSlot.role || slot.position))}</small></span>`}${assignment && state.viewMode === 'draft' ? `<span class="builder-card-caption">${escapeHtml(positionLabel(fieldSlot.role || slot.position))}</span>` : ''}
      </button>`;
    }).join('');
    el['builder-scheme-status'].textContent = `${formation.name}${hasCustomLayout() ? ' · '+text('custom') : ''}`;
    refreshMinifaces(el['builder-pitch']);
    hydrateCustomImages(el['builder-pitch']);
  }

  function renderBench() {
    el['builder-bench-slots'].innerHTML = state.bench.map((assignment, index) => {
      const selected = assignment && state.selectedPlayerId === String(assignment.playerId);
      const isTarget = state.selectedTarget && state.selectedTarget.area === 'bench' && Number(state.selectedTarget.id) === index;
      return `<button type="button" class="builder-bench-slot${selected || isTarget ? ' is-target' : ''}" data-target-area="bench" data-assigned-player-id="${assignment ? escapeHtml(assignment.playerId) : ''}" data-target-id="${index}" aria-label="Suplente ${index + 1}${assignment ? `: ${escapeHtml(getPlayer(assignment.playerId).name)}` : ', libre'}"${assignment ? ' data-has-player="true"' : ''}>${assignment ? (state.viewMode === 'draft' ? slotCardMarkup(assignment, true) : fieldPlayerMarkup(assignment, getPlayer(assignment.playerId).position)) : '<span class="builder-bench-empty">+</span>'}<span class="builder-bench-number">S${index+1}</span></button>`;
    }).join('');
    el['builder-bench-count'].textContent = `${state.bench.filter(Boolean).length}/${MAX_BENCH}`;
    refreshMinifaces(el['builder-bench-slots']);
    hydrateCustomImages(el['builder-bench-slots']);
  }

  function playerMatchesLine(player, line) {
    if (!line) return true;
    return [player.position, ...(player.secondaryPositions || [])].some(position => positionFamily(position) === line);
  }

  function renderSquad() {
    const team = getTeam(state.baseTeamId);
    if (!team) {
      el['builder-squad-note'].textContent = 'Elegí un equipo base para ver su plantilla.';
      el['builder-squad-list'].innerHTML = '';
      return;
    }
    const term = normalize(el['builder-squad-query'].value);
    const players = (team.playerIds || []).map(getPlayer).filter(player =>
      (!term || normalize(player.name).includes(term)) && playerMatchesLine(player, state.squadLine)
    );
    el['builder-squad-note'].textContent = `${players.length} de ${team.playerIds.length} jugadores · tocá o arrastrá para añadir.`;
    el['builder-squad-list'].innerHTML = players.map(player => playerRowMarkup(player, 'squad')).join('');
    refreshMinifaces(el['builder-squad-list']);
    hydrateCustomImages(el['builder-squad-list']);
  }

  function renderSearch() {
    const term = normalize(el['builder-global-query'].value.trim());
    if (term.length < 2) {
      el['builder-search-note'].textContent = 'Escribí al menos 2 caracteres. Se muestran hasta 40 resultados.';
      el['builder-search-list'].innerHTML = '';
      return;
    }
    const teamId = el['builder-global-team'].value;
    const minOverall = Number(el['builder-global-overall'].value) || 0;
    const matches = [...state.customPlayersById.values(), ...state.data.players].filter(player =>
      normalize(player.name).includes(term) &&
      playerMatchesLine(player, state.globalLine) &&
      (!teamId || (!player.custom && (player.teamIds || []).includes(teamId))) &&
      (!minOverall || Number(player.overall) >= minOverall)
    ).slice(0, SEARCH_LIMIT);
    el['builder-search-note'].textContent = matches.length === SEARCH_LIMIT ? `Primeros ${SEARCH_LIMIT} resultados.` : `${matches.length} resultado${matches.length === 1 ? '' : 's'}.`;
    el['builder-search-list'].innerHTML = matches.map(player => playerRowMarkup(player, 'search')).join('') || '<p class="builder-panel-note">No hay coincidencias.</p>';
    refreshMinifaces(el['builder-search-list']);
    hydrateCustomImages(el['builder-search-list']);
  }

  function allAssignments() {
    return [...Object.values(state.xi), ...state.bench.filter(Boolean)];
  }

  function renderSummary() {
    const xiAssignments = Object.values(state.xi);
    const xiPlayers = xiAssignments.map(item => getPlayer(item.playerId)).filter(player => !player.missing);
    const overalls = xiPlayers.map(player => Number(player.overall)).filter(Number.isFinite);
    const ages = xiPlayers.map(player => Number(player.age)).filter(Number.isFinite);
    const transfers = allAssignments().filter(isTransfer);
    const valued = state.baseTeamId ? transfers : allAssignments();
    const spend = valued.reduce((sum, assignment) => sum + (Number(assignment.estimatedTransferFee) || valueApi.estimatedTransferFee(getPlayer(assignment.playerId))), 0);
    el['builder-count-label'].textContent = `${xiAssignments.length}/11`;
    el['builder-average-overall'].textContent = overalls.length ? (overalls.reduce((a,b) => a+b,0) / overalls.length).toFixed(1).replace('.', ',') : '—';
    el['builder-average-age'].textContent = ages.length ? (ages.reduce((a,b) => a+b,0) / ages.length).toFixed(1).replace('.', ',') : '—';
    el['builder-player-count'].textContent = `${allAssignments().length} jugador${allAssignments().length === 1 ? '' : 'es'}`;
    el['builder-transfer-count'].textContent = state.baseTeamId ? String(transfers.length) : '—';
    el['builder-spend-label'].textContent = state.baseTeamId ? 'Gasto estimado' : 'Valor estimado';
    el['builder-transfer-spend'].textContent = valueApi.formatEstimatedMoney(spend);
    el['builder-transfers-title'].textContent = state.baseTeamId ? 'Fichajes' : 'Jugadores seleccionados';
    el['builder-budget-summary'].hidden = state.budget == null;
    if (state.budget != null) {
      const remaining = state.budget - spend;
      el['builder-budget-left'].textContent = `${remaining < 0 ? '−' : ''}${valueApi.formatEstimatedMoney(Math.abs(remaining)).replace('~','')}`;
      el['builder-budget-left'].style.color = remaining < 0 ? '#ff8d95' : '';
    }
    const summaryItems = state.baseTeamId ? transfers : allAssignments();
    el['builder-transfer-list'].innerHTML = summaryItems.length ? summaryItems.map(assignment => {
      const player = getPlayer(assignment.playerId);
      return `<div class="builder-transfer-row"><strong>${escapeHtml(player.name)}</strong><span>${valueApi.formatEstimatedMoney(assignment.estimatedTransferFee || valueApi.estimatedTransferFee(player))}</span></div>`;
    }).join('') : `<p>${state.baseTeamId ? 'Sin fichajes.' : 'Todavía no seleccionaste jugadores.'}</p>`;
  }

  function renderSelection() {
    const player = state.selectedPlayerId ? getPlayer(state.selectedPlayerId) : null;
    el['builder-selection-hint'].textContent = state.selectedTarget ? 'Elegí un jugador para esta posición.' : player ? `${player.name}: elegí un destino.` : 'Tocá un jugador o una posición para empezar.';
    document.querySelectorAll('.builder-player-row').forEach(row => row.classList.toggle('is-selected', row.dataset.playerId === state.selectedPlayerId));
  }

  function renderAll() {
    renderPitch();
    renderBench();
    renderSquad();
    renderSearch();
    renderSummary();
    renderSelection();
  }

  function refreshMinifaces(container) {
    if (root.LAQPMinifaces) root.LAQPMinifaces.refresh(container);
  }

  function loadCustomPlayers() {
    const stored = safeStorageGet(CUSTOM_PLAYERS_KEY, []);
    state.customPlayersById = new Map((Array.isArray(stored) ? stored : []).filter(item => item && String(item.id).startsWith('custom_')).map(item => [String(item.id), cleanCustomPlayer(item)]));
  }

  function saveCustomPlayers() {
    return safeStorageSet(CUSTOM_PLAYERS_KEY, Array.from(state.customPlayersById.values()).map(({ miniface, pes2018Miniface, clubIds, teamIds, clubId, ...player }) => player));
  }

  function customDb() {
    return new Promise((resolve, reject) => {
      if (!root.indexedDB) return reject(new Error('IndexedDB no está disponible'));
      const request = root.indexedDB.open(CUSTOM_DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('images');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('No se pudo abrir el almacenamiento de imágenes'));
    });
  }

  async function putCustomImage(id, blob) {
    const db = await customDb();
    await new Promise((resolve, reject) => { const tx = db.transaction('images', 'readwrite'); tx.objectStore('images').put(blob, id); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    db.close();
  }
  async function getCustomImage(id) {
    const db = await customDb();
    const result = await new Promise((resolve, reject) => { const tx = db.transaction('images'); const request = tx.objectStore('images').get(id); request.onsuccess = () => resolve(request.result || null); request.onerror = () => reject(request.error); });
    db.close(); return result;
  }
  async function deleteCustomImage(id) {
    try { const db = await customDb(); await new Promise((resolve, reject) => { const tx = db.transaction('images','readwrite'); tx.objectStore('images').delete(id); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); db.close(); } catch (_error) {}
  }
  async function hydrateCustomImages(container) {
    if (!container) return;
    const images = container.querySelectorAll('[data-custom-image-id]');
    for (const image of images) {
      const player = getPlayer(image.dataset.customImageId);
      const ref = player.imageRef || {};
      if (ref.type === 'url' && /^https?:\/\//i.test(ref.url || '')) { image.src = ref.url; image.onerror = () => { image.src = 'img/players/default.webp'; }; continue; }
      if (ref.type === 'inline' && /^data:image\//i.test(ref.data || '')) { image.src = ref.data; continue; }
      if (ref.type !== 'idb') continue;
      try {
        let url = state.customImageUrls.get(player.id);
        if (!url) { const blob = await getCustomImage(ref.key || player.id); if (!blob) continue; url = URL.createObjectURL(blob); state.customImageUrls.set(player.id, url); }
        image.src = url;
      } catch (_error) {}
    }
  }

  async function resizeCustomPhoto(file) {
    if (!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new Error('Usá PNG, JPG o WebP de hasta 8 MB.');
    const source = await new Promise((resolve, reject) => { const image = new Image(); const url = URL.createObjectURL(file); image.onload = () => { URL.revokeObjectURL(url); resolve(image); }; image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); }; image.src = url; });
    const size = 256, scale = Math.min(size / source.naturalWidth, size / source.naturalHeight, 1);
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(source.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('No se pudo optimizar la foto.')), 'image/webp', .84));
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || '')); reader.onerror = () => reject(reader.error || new Error('No se pudo conservar la imagen local.')); reader.readAsDataURL(blob); });
  }

  function openCustomDialog(player) {
    const item = player || null;
    el['builder-custom-dialog-title'].textContent = item ? 'Editar jugador personalizado' : 'Crear jugador personalizado';
    el['builder-custom-id'].value = item ? item.id : '';
    el['builder-custom-name'].value = item ? item.name : '';
    el['builder-custom-position'].value = item ? item.position : 'CF';
    el['builder-custom-overall'].value = item ? item.overall : '';
    el['builder-custom-age'].value = item && item.age ? item.age : '';
    el['builder-custom-team'].value = item ? item.teamName || '' : '';
    el['builder-custom-nationality'].value = item ? item.nationality || '' : '';
    el['builder-custom-photo'].value = '';
    el['builder-custom-image-url'].value = item && item.imageRef && item.imageRef.type === 'url' ? item.imageRef.url : '';
    el['builder-custom-photo-status'].textContent = item && item.imageRef && item.imageRef.type === 'idb' ? 'La foto local se conserva al guardar. Elegí otra solo para reemplazarla.' : '';
    el['builder-delete-custom'].hidden = !item;
    const location = item && assignmentForPlayer(item.id);
    el['builder-remove-custom-from-lineup'].hidden = !(location && location.area === 'xi');
    el['builder-send-custom-to-bench'].hidden = !(location && location.area === 'xi');
    el['builder-custom-dialog'].showModal();
  }

  function closeCustomDialog() { if (el['builder-custom-dialog'].open) el['builder-custom-dialog'].close(); }

  async function saveCustomPlayer(event) {
    event.preventDefault();
    const id = el['builder-custom-id'].value || `custom_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
    const name = el['builder-custom-name'].value.trim();
    const position = el['builder-custom-position'].value;
    const overall = Number(el['builder-custom-overall'].value);
    const file = el['builder-custom-photo'].files[0];
    const url = el['builder-custom-image-url'].value.trim();
    const existing = state.customPlayersById.get(id);
    if (!name || !formationsApi.formations.length || !position || !Number.isInteger(overall) || overall < 40 || overall > 109) { showToast('Completá nombre, posición y una media entre 40 y 109.', true); return; }
    if (url && !/^https?:\/\//i.test(url)) { showToast('La URL de imagen debe comenzar con http:// o https://.', true); return; }
    if (!file && !url && !(existing && existing.imageRef && existing.imageRef.type)) { showToast('Agregá una foto o una URL de imagen.', true); return; }
    const player = { ...(existing || {}), id, custom:true, name, position, overall, age:Number(el['builder-custom-age'].value) || null, teamName:el['builder-custom-team'].value.trim(), nationality:el['builder-custom-nationality'].value.trim(), secondaryPositions:[], clubIds:[], teamIds:[], clubId:'', miniface:'img/players/default.webp', pes2018Miniface:'' };
    try {
      if (file) {
        const blob = await resizeCustomPhoto(file);
        try {
          await putCustomImage(id, blob);
          if (state.customImageUrls.has(id)) { URL.revokeObjectURL(state.customImageUrls.get(id)); state.customImageUrls.delete(id); }
          player.imageRef = { type:'idb', key:id };
        } catch (_storageError) {
          player.imageRef = { type:'inline', data:await blobToDataUrl(blob) };
        }
      } else if (url) player.imageRef = { type:'url', url };
      state.customPlayersById.set(id, player);
      if (!saveCustomPlayers()) throw new Error('No se pudo guardar el jugador en este navegador.');
      closeCustomDialog(); renderAll(); showToast(existing ? 'Jugador personalizado actualizado.' : 'Jugador personalizado creado. Tocalo para añadirlo.');
    } catch (error) { showToast(error.message || 'No se pudo guardar la foto personalizada.', true); }
  }

  function deleteCustomPlayer() {
    const id = el['builder-custom-id'].value;
    if (!id || !state.customPlayersById.has(id) || !window.confirm('¿Eliminar este jugador personalizado de este navegador?')) return;
    const assigned = assignmentForPlayer(id); if (assigned) setAssignment(assigned, null);
    state.customPlayersById.delete(id); deleteCustomImage(id); if (state.customImageUrls.has(id)) { URL.revokeObjectURL(state.customImageUrls.get(id)); state.customImageUrls.delete(id); }
    saveCustomPlayers(); closeCustomDialog(); renderAll(); showToast('Jugador personalizado eliminado.');
  }

  function removeCustomFromLineup() {
    const location = assignmentForPlayer(el['builder-custom-id'].value);
    if (!location) return;
    setAssignment(location, null); closeCustomDialog(); commit(); showToast('Jugador personalizado quitado de la alineación.');
  }

  function sendCustomToBench() {
    const id = el['builder-custom-id'].value, location = assignmentForPlayer(id), index = firstEmptyBench();
    if (!location || location.area !== 'xi') return;
    if (index < 0) { showToast('No hay espacio en el banco.', true); return; }
    placePlayer(id, { area:'bench', id:index }); closeCustomDialog();
  }

  function renderCustomManager() {
    const players = Array.from(state.customPlayersById.values());
    el['builder-custom-manager-list'].innerHTML = players.length ? players.map(player => `<div class="builder-saved-item" data-custom-id="${escapeHtml(player.id)}"><span><strong>${escapeHtml(player.name)}</strong><small>${escapeHtml(positionLabel(player.position))} · ${escapeHtml(player.overall)}${player.teamName ? ` · ${escapeHtml(player.teamName)}` : ''}</small></span><button type="button" data-custom-action="edit">Editar</button></div>`).join('') : '<p class="builder-dialog-copy">Todavía no creaste jugadores personalizados.</p>';
  }

  function openCustomTeamDialog() {
    const team = state.customTeam;
    el['builder-custom-team-name'].value = team ? team.name || '' : '';
    el['builder-custom-team-short'].value = team ? team.shortName || '' : '';
    el['builder-custom-team-league'].value = team ? team.leagueName || '' : '';
    el['builder-custom-team-budget'].value = team && Number.isFinite(Number(team.budget)) ? String(Number(team.budget) / 1e6) : '';
    el['builder-custom-team-crest'].value = '';
    el['builder-custom-team-status'].textContent = team && ['idb','inline'].includes(team.crestRef?.type)
      ? 'El escudo local se conserva. Elegí otro archivo solo para reemplazarlo.'
      : 'El equipo solo existirá dentro de esta alineación.';
    el['builder-custom-team-dialog'].showModal();
  }

  function closeCustomTeamDialog() {
    if (el['builder-custom-team-dialog'].open) el['builder-custom-team-dialog'].close();
  }

  async function saveCustomTeam(event) {
    event.preventDefault();
    const name = el['builder-custom-team-name'].value.trim();
    if (!name) { showToast('Ingresá un nombre para el equipo.', true); return; }
    const current = state.customTeam || {};
    const id = current.id || `custom_team_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;
    const budgetInput = el['builder-custom-team-budget'].value;
    const team = {
      ...current,
      id,
      custom:true,
      name,
      shortName:el['builder-custom-team-short'].value.trim(),
      leagueName:el['builder-custom-team-league'].value.trim(),
      budget:budgetInput === '' ? null : Math.max(0, Number(budgetInput) * 1e6),
      playerIds:[],
      type:0,
    };
    const file = el['builder-custom-team-crest'].files[0];
    try {
      if (file) {
        const blob = await resizeCustomPhoto(file);
        const key = `crest_${id}`;
        try {
          await putCustomImage(key, blob);
          team.crestRef = { type:'idb', key };
        } catch (_storageError) {
          team.crestRef = { type:'inline', data:await blobToDataUrl(blob) };
        }
      } else if (!team.crestRef) team.crestRef = { type:'none' };
      state.customTeam = team;
      state.baseTeamId = id;
      if (team.budget != null) state.budget = team.budget;
      el['builder-league'].value = '';
      closeCustomTeamDialog();
      syncControls();
      commit();
      showToast('Equipo personalizado listo para usar.');
    } catch (error) {
      showToast(error.message || 'No se pudo guardar el escudo.', true);
    }
  }

  function serializeState(full) {
    const base = {
      schemaVersion: SCHEMA_VERSION,
      name: state.name,
      baseTeamId: state.baseTeamId,
      formationId: state.formationId,
      budget: state.budget,
      customTeam: state.customTeam ? { ...state.customTeam } : null,
      slots: Object.fromEntries(Object.entries(state.fieldSlots).map(([slotId, slot]) => [slotId, {
        slotId, x:Math.round(clampCoordinate(slot.x)*10)/10, y:Math.round(clampCoordinate(slot.y)*10)/10,
        role:String(slot.role || formationSlot(slotId)?.position || ''), locked:!!slot.locked,
      }])),
      xi: Object.fromEntries(Object.entries(state.xi).map(([slotId, item]) => [slotId, {
        playerId: String(item.playerId), originTeamId: String(item.originTeamId || ''), estimatedTransferFee: Number(item.estimatedTransferFee) || 0,
      }])),
      bench: state.bench.filter(Boolean).map(item => ({ playerId: String(item.playerId), originTeamId: String(item.originTeamId || ''), estimatedTransferFee: Number(item.estimatedTransferFee) || 0 })),
      databaseVersion: state.data && state.data.databaseVersion,
      customPlayers: selectedCustomPlayers(),
    };
    if (full) {
      base.id = state.currentSaveId;
      base.createdAt = state.createdAt || new Date().toISOString();
      base.modifiedAt = new Date().toISOString();
    }
    return base;
  }

  async function serializeCloudState() {
    const data = serializeState(false);
    data.customPlayers = await Promise.all((data.customPlayers || []).map(async player => {
      if (player.imageRef?.type !== 'idb') return player;
      try {
        const blob = await getCustomImage(player.imageRef.key || player.id);
        return blob ? { ...player, imageRef: { type: 'inline', data: await blobToDataUrl(blob) } } : { ...player, imageRef: { type: 'none' } };
      } catch (_error) {
        return { ...player, imageRef: { type: 'none' } };
      }
    }));
    if (data.customTeam?.crestRef?.type === 'idb') {
      try {
        const blob = await getCustomImage(data.customTeam.crestRef.key || `crest_${data.customTeam.id}`);
        data.customTeam.crestRef = blob ? { type: 'inline', data: await blobToDataUrl(blob) } : { type: 'none' };
      } catch (_error) {
        data.customTeam.crestRef = { type: 'none' };
      }
    }
    return data;
  }

  function compactShareState() {
    const sharedTeam = state.customTeam ? { ...state.customTeam, crestRef:{ type:'none' } } : undefined;
    return {
      v: SCHEMA_VERSION, t: state.baseTeamId || undefined, f: state.formationId, n: state.name !== DEFAULT_NAME ? state.name : undefined,
      b: state.budget == null ? undefined : Math.round(state.budget / 1e6),
      l: Object.entries(state.fieldSlots).map(([slotId,slot]) => [slotId,Math.round(clampCoordinate(slot.x)*10)/10,Math.round(clampCoordinate(slot.y)*10)/10,String(slot.role || ''),slot.locked ? 1 : 0]),
      x: Object.entries(state.xi).map(([slotId,item]) => [slotId,String(item.playerId),String(item.originTeamId || ''),Number(item.estimatedTransferFee) || 0]),
      s: state.bench.filter(Boolean).map(item => [String(item.playerId),String(item.originTeamId || ''),Number(item.estimatedTransferFee) || 0]),
      c: selectedCustomPlayers().map(({ imageRef, ...player }) => ({ ...player, imageRef: imageRef && imageRef.type === 'url' ? imageRef : { type:'none' } })),
      ct: sharedTeam,
    };
  }

  function selectedCustomPlayers() {
    const ids = new Set(allAssignments().map(item => String(item.playerId)));
    return Array.from(state.customPlayersById.values()).filter(player => ids.has(String(player.id))).map(({ miniface, pes2018Miniface, clubIds, teamIds, clubId, ...player }) => ({ ...player }));
  }

  // Un jugador personalizado puede venir de un enlace o de la alineación de otra persona, y sus números se dibujan sin
  // escapar: acá se asegura que cada dato tenga su tipo y su medida.
  function cleanCustomPlayer(raw, existing) {
    const words = value => String(value ?? '').slice(0, 60);
    const number = (value, top) => Math.min(Math.max(Math.round(Number(value)) || 0, 0), top);
    return { ...existing, ...raw, id:String(raw.id), custom:true, name:words(raw.name), position:String(raw.position || 'CF').slice(0,4), overall:number(raw.overall,109), age:number(raw.age,99) || null, teamName:words(raw.teamName), nationality:words(raw.nationality), nationalityId:'', countryId:'', secondaryPositions:Array.isArray(raw.secondaryPositions) ? raw.secondaryPositions.map(String) : [], clubIds:[], teamIds:[], clubId:'', miniface:'img/players/default.webp', pes2018Miniface:'' };
  }

  function importCustomPlayers(players) {
    (Array.isArray(players) ? players : []).forEach(raw => {
      if (!raw || !String(raw.id || '').startsWith('custom_')) return;
      state.customPlayersById.set(String(raw.id), cleanCustomPlayer(raw, state.customPlayersById.get(String(raw.id))));
    });
    saveCustomPlayers();
  }

  function normalizeAssignment(raw, slotId, formation) {
    if (!raw || raw.playerId == null) return null;
    const slot = slotId ? formationSlot(slotId, formation || currentFormation()) : null;
    const normalized = { playerId: String(raw.playerId), originTeamId: String(raw.originTeamId || ''), estimatedTransferFee: Number(raw.estimatedTransferFee) || valueApi.estimatedTransferFee(getPlayer(raw.playerId)) };
    if (slotId) {
      normalized.x = Number.isFinite(Number(raw.x)) ? clampCoordinate(raw.x) : (slot ? slot.x : 50);
      normalized.y = Number.isFinite(Number(raw.y)) ? clampCoordinate(raw.y) : (slot ? slot.y : 50);
    }
    return normalized;
  }

  function loadState(raw, options) {
    const version = Number(raw && raw.schemaVersion);
    if (!raw || ![1, 2, 3, SCHEMA_VERSION].includes(version)) throw new Error('Versión de alineación no compatible.');
    importCustomPlayers(raw.customPlayers);
    const formation = formationsApi.byId[raw.formationId] || formationsApi.formations[0];
    const validSlots = new Set(formation.slots.map(slot => slot.id));
    const seen = new Set();
    const xi = {};
    Object.entries(raw.xi || {}).forEach(([slotId,item]) => {
      const normalized = normalizeAssignment(item, slotId, formation);
      if (!validSlots.has(slotId) || !normalized || seen.has(normalized.playerId)) return;
      seen.add(normalized.playerId);
      xi[slotId] = normalized;
    });
    const fieldSlots = createFieldSlots(formation);
    Object.entries(raw.slots || {}).forEach(([slotId, item]) => {
      const base = fieldSlots[slotId];
      if (!base || !item) return;
      base.x = base.locked ? base.x : (Number.isFinite(Number(item.x)) ? clampCoordinate(item.x) : base.x);
      base.y = base.locked ? base.y : (Number.isFinite(Number(item.y)) ? clampCoordinate(item.y) : base.y);
      base.role = String(item.role || base.role); base.locked = base.role === 'GK' || !!item.locked;
    });
    if (version < 4) Object.entries(raw.xi || {}).forEach(([slotId,item]) => {
      const base = fieldSlots[slotId]; if (!base || base.locked) return;
      if (Number.isFinite(Number(item.x))) base.x = clampCoordinate(item.x);
      if (Number.isFinite(Number(item.y))) base.y = clampCoordinate(item.y);
    });
    const bench = [];
    (raw.bench || []).forEach(item => {
      const normalized = normalizeAssignment(item);
      if (!normalized || seen.has(normalized.playerId) || bench.length >= MAX_BENCH) return;
      seen.add(normalized.playerId);
      bench.push(normalized);
    });
    state.name = String(raw.name || DEFAULT_NAME).slice(0,60);
    state.customTeam = raw.customTeam && String(raw.customTeam.id || '').startsWith('custom_team_') ? { ...raw.customTeam, custom:true, playerIds:[] } : null;
    state.baseTeamId = state.customTeam && String(raw.baseTeamId) === String(state.customTeam.id) ? state.customTeam.id : state.teamsById.has(String(raw.baseTeamId || '')) ? String(raw.baseTeamId) : '';
    state.formationId = formation.id;
    state.budget = Number.isFinite(Number(raw.budget)) && raw.budget !== '' && raw.budget != null ? Number(raw.budget) : null;
    state.xi = xi;
    state.fieldSlots = fieldSlots;
    draftView.separateGoalkeeperSlots(formation,state.fieldSlots);
    state.bench = [...bench, ...Array(MAX_BENCH - bench.length).fill(null)];
    state.selectedPlayerId = '';
    state.selectedTarget = null;
    state.currentSaveId = options && options.id ? String(options.id) : '';
    state.createdAt = options && options.createdAt ? options.createdAt : '';
    syncControls();
    commit(false);
  }

  function parseCompactState(compact) {
    const version = Number(compact && compact.v);
    if (!compact || ![1, 2, 3, SCHEMA_VERSION].includes(version)) throw new Error('Enlace de alineación no compatible.');
    return {
      schemaVersion: SCHEMA_VERSION,
      name: compact.n || DEFAULT_NAME,
      baseTeamId: compact.t || '',
      formationId: compact.f || '4-2-3-1',
      budget: compact.b == null ? null : Number(compact.b) * 1e6,
      xi: Object.fromEntries((compact.x || []).map(item => [item[0], { playerId:item[1], originTeamId:item[2], estimatedTransferFee:item[3], x:item[4], y:item[5] }])),
      slots: Object.fromEntries((compact.l || []).map(item => [item[0], { slotId:item[0], x:item[1], y:item[2], role:item[3], locked:!!item[4] }])),
      bench: (compact.s || []).map(item => ({ playerId:item[0], originTeamId:item[1], estimatedTransferFee:item[2] })),
      customPlayers: compact.c || [],
      customTeam: compact.ct || null,
    };
  }

  function safeStorageGet(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch (_error) { return fallback; }
  }

  function safeStorageSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (_error) { return false; }
  }

  function commit(saveDraft = true) {
    renderAll();
    if (saveDraft) safeStorageSet(DRAFT_KEY, serializeState(false));
  }

  function syncControls() {
    el['builder-name'].value = shownName();
    el['builder-formation'].value = state.formationId;
    el['builder-budget'].value = state.budget == null ? '' : String(state.budget / 1e6);
    const team = getTeam(state.baseTeamId), leagueId = el['builder-league'].value;
    if (team && leagueId && !(team.leagueIds || []).includes(leagueId)) el['builder-league'].value = '';
    if (state.data) filterTeamOptions();
    renderTeamLineupActions();
  }

  function teamDefaultLineup() {
    const lineup = getTeam(state.baseTeamId)?.defaultLineup;
    return lineup && Array.isArray(lineup.xi) && lineup.xi.length === 11 ? lineup : null;
  }

  function inferDefaultFormation(lineup) {
    if (!lineup) return currentFormation();
    return formationsApi.formations.map(formation => ({ formation, score: lineup.xi.reduce((sum, item) => {
      const nearest = formation.slots.map(slot => Math.hypot(slot.x - item.x, slot.y - item.y) + (slot.position === item.position ? 0 : positionFamily(slot.position) === positionFamily(item.position) ? 18 : 42)).sort((a,b) => a-b)[0] || 100;
      return sum + nearest;
    }, 0) })).sort((a,b) => a.score - b.score)[0].formation;
  }

  function renderTeamLineupActions() {
    const lineup = teamDefaultLineup();
    const visible = !!state.baseTeamId && !getTeam(state.baseTeamId)?.custom;
    el['builder-team-lineup-actions'].hidden = !visible;
    if (!visible) return;
    if (lineup) {
      el['builder-team-lineup-copy'].textContent = 'XI y suplentes registrados en la Base de Datos.';
      el['builder-load-team-lineup'].hidden = false;
      el['builder-restore-team-lineup'].hidden = false;
    } else {
      el['builder-team-lineup-copy'].textContent = 'Este equipo no tiene una alineación predeterminada registrada.';
      el['builder-load-team-lineup'].hidden = true;
      el['builder-restore-team-lineup'].hidden = true;
    }
  }

  function loadTeamLineup(confirmReplace) {
    const lineup = teamDefaultLineup();
    if (!lineup) { showToast('No hay una alineación predeterminada para este equipo.', true); return; }
    if (confirmReplace && allAssignments().length && !window.confirm('Esto reemplazará el XI y los suplentes actuales por la alineación registrada del equipo. ¿Continuar?')) return;
    const formation = inferDefaultFormation(lineup);
    const available = new Set(formation.slots.map(slot => slot.id));
    const xi = {};
    lineup.xi.forEach(item => {
      const candidates = formation.slots.filter(slot => available.has(slot.id)).map(slot => ({ slot, score: Math.hypot(slot.x-item.x,slot.y-item.y) + (slot.position === item.position ? 0 : positionFamily(slot.position) === positionFamily(item.position) ? 18 : 45) })).sort((a,b) => a.score-b.score);
      const selected = candidates[0];
      if (!selected) return;
      available.delete(selected.slot.id);
      xi[selected.slot.id] = { ...createAssignment(item.playerId), baseSlot:selected.slot.id };
      selected.item = item;
    });
    state.formationId = formation.id;
    state.xi = xi;
    state.fieldSlots = createFieldSlots(formation);
    lineup.xi.forEach(item => {
      const entry = Object.entries(xi).find(([,assignment]) => String(assignment.playerId) === String(item.playerId));
      if (!entry || state.fieldSlots[entry[0]].locked) return;
      state.fieldSlots[entry[0]].x = clampCoordinate(item.x); state.fieldSlots[entry[0]].y = clampCoordinate(item.y);
    });
    draftView.separateGoalkeeperSlots(formation,state.fieldSlots);
    state.bench = Array(MAX_BENCH).fill(null);
    state.bench = (lineup.benchPlayerIds || []).filter(id => !assignmentForPlayer(id)).slice(0,MAX_BENCH).map(id => createAssignment(id));
    state.bench.push(...Array(MAX_BENCH - state.bench.length).fill(null));
    state.selectedPlayerId = ''; state.selectedTarget = '';
    syncControls(); commit();
    showToast('XI y suplentes cargados desde la Base de Datos.');
  }

  async function saveLineup() {
    if (!authUser() || !supabase()) {
      root.LAQPAuth?.open('login');
      showToast('Iniciá sesión para guardar la alineación.', true);
      return;
    }
    const typedName = el['builder-name'].value.trim(); state.name = !typedName || typedName === localized(DEFAULT_NAME) ? DEFAULT_NAME : typedName;
    el['builder-save'].disabled = true;
    try {
      const data = await serializeCloudState();
      if (state.currentSaveId && /^[0-9a-f-]{36}$/i.test(state.currentSaveId)) {
        const { data: updated, error } = await supabase().from('saved_lineups')
          .update({ name: state.name, data })
          .eq('id', state.currentSaveId)
          .eq('user_id', authUser().id)
          .select('id,created_at')
          .single();
        if (error) throw error;
        state.createdAt = updated.created_at;
      } else {
        const { data: created, error } = await supabase().from('saved_lineups')
          .insert({ user_id: authUser().id, name: state.name, data })
          .select('id,created_at')
          .single();
        if (error) throw error;
        state.currentSaveId = created.id;
        state.createdAt = created.created_at;
      }
      safeStorageSet(DRAFT_KEY, serializeState(false));
      showToast('Alineación guardada en tu cuenta.');
    } catch (error) {
      console.warn('[LAqP Alineaciones] No se pudo guardar.', error);
      showToast('No se pudo guardar la alineación.', true);
    } finally {
      el['builder-save'].disabled = false;
    }
  }

  async function renderSavedList() {
    if (!authUser() || !supabase()) {
      el['builder-saved-list'].innerHTML = '<p class="builder-dialog-copy">Iniciá sesión para ver tus alineaciones guardadas.</p>';
      return;
    }
    el['builder-saved-list'].innerHTML = '<p class="builder-dialog-copy">Cargando…</p>';
    const { data: saves, error } = await supabase().from('saved_lineups').select('id,name,data,created_at,updated_at').eq('user_id', authUser().id).order('updated_at', { ascending: false });
    if (error) {
      console.warn('[LAqP Alineaciones] No se pudieron cargar.', error);
      el['builder-saved-list'].innerHTML = '<p class="builder-dialog-copy">No pudimos cargar tus alineaciones.</p>';
      return;
    }
    el['builder-saved-list'].innerHTML = saves.length ? saves.map(item => {
      const team = item.data?.customTeam && String(item.data.customTeam.id) === String(item.data.baseTeamId) ? item.data.customTeam : getTeam(item.data?.baseTeamId);
      const modified = item.updated_at ? new Date(item.updated_at).toLocaleDateString('es-AR') : '';
      return `<div class="builder-saved-item" data-save-id="${escapeHtml(item.id)}"><span><strong>${escapeHtml(item.name || 'Sin nombre')}</strong><small>${escapeHtml(team ? team.name : 'Sin equipo')} · ${escapeHtml(item.data?.formationId || '')}${modified ? ` · ${modified}` : ''}</small></span><button type="button" data-save-action="load">Cargar</button><button type="button" class="danger" data-save-action="delete">Eliminar</button></div>`;
    }).join('') : '<p class="builder-dialog-copy">Todavía no guardaste ninguna alineación.</p>';
  }

  async function openSavedDialog() {
    if (!authUser()) root.LAQPAuth?.open('login');
    void renderSavedList();
    if (typeof el['builder-saved-dialog'].showModal === 'function') el['builder-saved-dialog'].showModal();
    else el['builder-saved-dialog'].setAttribute('open','');
  }

  async function loadCloudLineup(lineupId, closeDialog = false) {
    if (!supabase() || !lineupId) return false;
    let { data, error } = authUser()
      ? await supabase().from('saved_lineups').select('id,name,data,created_at').eq('id', lineupId).eq('user_id', authUser().id).maybeSingle()
      : { data: null, error: null };
    // No es propia: puede ser una alineación que otra persona compartió en su perfil. Se abre como copia sin guardar.
    const shared = !data && !error;
    if (shared) ({ data, error } = await supabase().rpc('get_shared_lineup', { p_id: lineupId }));
    if (error || !data) {
      if (error) console.warn('[LAqP Alineaciones] No se pudo cargar.', error);
      showToast('No pudimos cargar esa alineación.', true);
      return false;
    }
    loadState({ ...data.data, name: data.name }, shared ? {} : { id: data.id, createdAt: data.created_at });
    if (closeDialog && el['builder-saved-dialog'].open) el['builder-saved-dialog'].close();
    showToast('Alineación cargada.');
    return true;
  }

  async function loadRequestedLineup() {
    if (requestedLineupLoaded || !state.data || !root.LAQPAuth?.ready) return;
    const lineupId = new URLSearchParams(location.search).get('lineup');
    if (!lineupId || !/^[0-9a-f-]{36}$/i.test(lineupId)) return;
    requestedLineupLoaded = true;
    await loadCloudLineup(lineupId);
  }

  function shareLineup() {
    const hasLocalImages = selectedCustomPlayers().some(player => ['idb','inline'].includes(player.imageRef?.type)) || ['idb','inline'].includes(state.customTeam?.crestRef?.type);
    if (hasLocalImages && !window.confirm('Las fotos y escudos subidos desde tu dispositivo no se incluirán en el enlace compartido. ¿Crear enlace de todos modos?')) return;
    const encoded = encodeShareState(compactShareState());
    const url = `${location.origin}${location.pathname}#s=${encoded}`;
    history.replaceState(null, '', url);
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(url).then(() => showToast('Enlace copiado al portapapeles.')).catch(() => window.prompt('Copiá este enlace:', url));
    } else {
      window.prompt('Copiá este enlace:', url);
    }
  }

  function playerDialogCandidates() {
    const term = normalize(el['builder-dialog-query'].value);
    const baseIds = new Set(state.baseTeamId ? (getTeam(state.baseTeamId)?.playerIds || []) : []);
    const ordered = state.baseTeamId
      ? [...baseIds].map(getPlayer).concat(Array.from(state.customPlayersById.values()), state.data.players.filter(player => !baseIds.has(player.id)))
      : [...state.customPlayersById.values(), ...state.data.players];
    return ordered.filter(player => !term || normalize(player.name).includes(term)).slice(0, SEARCH_LIMIT);
  }

  function renderPlayerDialog() {
    const candidates = playerDialogCandidates();
    el['builder-dialog-list'].innerHTML = candidates.map(player => playerRowMarkup(player, state.baseTeamId ? 'squad' : 'search')).join('') || '<p class="builder-dialog-copy">No hay coincidencias.</p>';
    refreshMinifaces(el['builder-dialog-list']);
  }

  function openPlayerDialog(target) {
    dialogTarget = target;
    const slot = target.area === 'xi' ? currentFormation().slots.find(item => item.id === target.id) : null;
    el['builder-player-dialog-title'].textContent = slot ? `Jugador para ${positionLabel(slot.position)}` : 'Jugador suplente';
    el['builder-dialog-query'].value = '';
    renderPlayerDialog();
    if (typeof el['builder-player-dialog'].showModal === 'function') el['builder-player-dialog'].showModal();
    else el['builder-player-dialog'].setAttribute('open','');
    window.setTimeout(() => el['builder-dialog-query'].focus(), 40);
  }

  function closePlayerDialog() {
    dialogTarget = null;
    if (el['builder-player-dialog'].open && typeof el['builder-player-dialog'].close === 'function') el['builder-player-dialog'].close();
    else el['builder-player-dialog'].removeAttribute('open');
  }

  function highlightLocation(location) {
    const selector = `[data-target-area="${location.area}"][data-target-id="${location.id}"]`;
    const target = document.querySelector(selector);
    if (!target) return;
    target.classList.remove('is-flash');
    void target.offsetWidth;
    target.classList.add('is-flash');
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function closeMobilePanels() {
    document.querySelectorAll('[data-builder-panel]').forEach(panel => panel.classList.remove('is-mobile-open'));
    document.querySelectorAll('[data-mobile-panel]').forEach(button => button.setAttribute('aria-pressed','false'));
  }

  function toggleMobilePanel(name) {
    const players = document.querySelector('[data-builder-panel="players"]');
    const summary = document.querySelector('[data-builder-panel="summary"]');
    const requested = name === 'summary' ? summary : players;
    const wasOpen = requested.classList.contains('is-mobile-open') &&
      (name === 'summary' || document.querySelector(`[data-player-tab="${name}"]`)?.getAttribute('aria-selected') === 'true');
    closeMobilePanels();
    if (wasOpen) return;
    requested.classList.add('is-mobile-open');
    document.querySelector(`[data-mobile-panel="${name}"]`)?.setAttribute('aria-pressed','true');
    if (name === 'squad' || name === 'search') selectPlayerTab(name);
  }

  function selectPlayerTab(name) {
    document.querySelectorAll('[data-player-tab]').forEach(button => { const active=button.dataset.playerTab === name; button.setAttribute('aria-selected', String(active)); button.tabIndex=active?0:-1; });
    document.querySelectorAll('[data-player-view]').forEach(view => { view.hidden = view.dataset.playerView !== name; });
  }

  function changeFormation(nextId) {
    const oldFormation = currentFormation();
    const nextFormation = formationsApi.byId[nextId] || formationsApi.formations[0];
    if (oldFormation.id !== nextFormation.id) {
      const allPlayers = new Map([...state.playersById, ...state.customPlayersById]);
      state.xi = remapAssignments(state.xi, oldFormation, nextFormation, allPlayers);
      state.fieldSlots = createFieldSlots(nextFormation);
    }
    state.formationId = nextFormation.id;
    commit();
  }

  function pitchCoordinates(clientX, clientY) {
    const rect = el['builder-pitch'].getBoundingClientRect();
    const point = unprojectField((clientX-rect.left)/rect.width*100,(clientY-rect.top)/rect.height*100);
    return {
      x: clampCoordinate(point.x),
      y: clampCoordinate(point.y),
    };
  }

  function snapCoordinates(x, y, playerId) {
    const point = {x:clampCoordinate(x),y:clampCoordinate(y)};
    if (state.placementMode === 'free') return point;
    const nearest = formationsApi.suggestedPositions.reduce((best,candidate) =>
      Math.hypot(candidate.x-point.x,candidate.y-point.y) < Math.hypot(best.x-point.x,best.y-point.y) ? candidate : best);
    return {x:nearest.x,y:nearest.y};
  }

  function showDragGuides(x, y, playerId) {
    const overlay = el['builder-guides-overlay'];
    if (!overlay) return;
    const activeSlot = pointerDrag && pointerDrag.playerId === String(playerId) ? pointerDrag.slot : null;
    const activeCard = activeSlot && activeSlot.querySelector('.builder-slot-card, .builder-flat-player');
    const ghostAssignment = assignmentForPlayer(playerId)?.assignment || createAssignment(playerId);
    const lane = text(x < 20 ? 'left' : x < 40 ? 'leftInside' : x < 60 ? 'center' : x < 80 ? 'rightInside' : 'right');
    const third = text(y < 33.333 ? 'attack' : y < 66.666 ? 'middle' : 'defense');
    const visual = projectField(x,y);
    const labelX = Math.min(82, Math.max(18, visual.x));
    const tacticalLines = [20,40,60,80].map(column=>fieldPath([[column,0],[column,100]])).concat([33.333,66.666].map(row=>fieldPath([[0,row],[100,row]]))).join(' ');
    const suggested = state.placementMode === 'suggested';
    const showLines = !suggested && state.guideMode !== 'hidden';
    const lines = [];
    if(showLines)lines.push(
      `<svg class="builder-tactical-zones" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${tacticalLines}" fill="none" stroke="#c2db9b" stroke-width=".12" opacity=".3"/></svg>`,
      `<span class="builder-guide-line vertical primary" style="left:${visual.x}%"></span>`,
      `<span class="builder-guide-line horizontal primary" style="top:${visual.y}%"></span>`
    );
    // This landing marker is interaction feedback, even when decorative guides are hidden.
    lines.push(`<span class="builder-guide-crosshair builder-landing-marker" style="left:${visual.x}%;top:${visual.y}%"></span>`);
    if(!suggested)lines.push(`<span class="builder-guide-zone" style="left:${labelX}%;top:${Math.min(94, visual.y + 12)}%">${third} · ${lane}</span>`);
    if (state.placementMode === 'suggested') {
      lines.unshift(...formationsApi.suggestedPositions.map(point => { const at=projectField(point.x,point.y); return `<span class="builder-suggested-point${point.x === x && point.y === y ? ' is-nearest' : ''}" style="left:${at.x}%;top:${at.y}%">${escapeHtml(positionLabel(point.position))}</span>`; }));
    }
    lines.push(`<span class="builder-drag-preview" style="left:${visual.x}%;top:${visual.y}%">${activeCard ? activeCard.outerHTML : fieldPlayerMarkup(ghostAssignment, state.fieldSlots[activeSlot?.dataset.targetId]?.role)}</span>`);
    const tolerance = 1.5;
    if(showLines)Object.entries(state.xi).forEach(([slotId, assignment]) => {
      if (String(assignment.playerId) === String(playerId)) return;
      const point = assignmentCoordinates(slotId, assignment), at=projectField(point.x,point.y);
      if (Math.abs(at.x-visual.x) <= tolerance) lines.push(`<span class="builder-guide-line vertical alignment" style="left:${at.x}%"></span>`);
      if (Math.abs(point.y-y) <= tolerance) lines.push(`<span class="builder-guide-line horizontal alignment" style="top:${at.y}%"></span>`);
    });
    overlay.innerHTML = lines.join('');
    if (!activeCard && nativeDrag?.imageSrc) {
      const previewImage = overlay.querySelector('.builder-drag-preview img');
      if (previewImage) previewImage.src = nativeDrag.imageSrc;
    }
    refreshMinifaces(overlay);
    void hydrateCustomImages(overlay);
    el['builder-pitch'].classList.add('is-guiding');
    el['builder-pitch'].classList.toggle('is-suggesting',suggested);
  }
  function clearDragGuides() {
    if (el['builder-guides-overlay']) el['builder-guides-overlay'].innerHTML = '';
    el['builder-pitch'].classList.remove('is-guiding');
    el['builder-pitch'].classList.remove('is-suggesting');
  }

  function applyUiPreferences() {
    const preferences = safeStorageGet(UI_KEY, {});
    state.viewMode = views.normalize(preferences.viewMode);
    applyView();
    state.guideMode = ['auto','always','hidden'].includes(preferences.guideMode) ? preferences.guideMode : 'auto';
    state.placementMode = preferences.placementMode === 'free' ? 'free' : 'suggested';
    el['builder-placement'].value = state.placementMode;
    state.playerPanelMinimized = !!preferences.playerPanelMinimized;
    el['builder-guides'].value = state.guideMode;
    document.querySelector('.builder-workspace').classList.toggle('is-player-panel-minimized', state.playerPanelMinimized);
    document.querySelector('.builder-player-panel').classList.toggle('is-minimized', state.playerPanelMinimized);
    el['builder-panel-collapse'].setAttribute('aria-expanded', String(!state.playerPanelMinimized));
    el['builder-panel-collapse'].setAttribute('aria-label', state.playerPanelMinimized ? 'Expandir panel de jugadores' : 'Minimizar panel de jugadores');
    el['builder-panel-collapse'].title = state.playerPanelMinimized ? 'Expandir panel' : 'Minimizar panel';
    el['builder-pitch'].classList.toggle('guides-always', state.guideMode === 'always');
    el['builder-pitch'].classList.toggle('placement-suggested', state.placementMode === 'suggested');
  }
  function saveUiPreferences() { safeStorageSet(UI_KEY, { ...safeStorageGet(UI_KEY, {}), viewMode:state.viewMode, guideMode:state.guideMode, placementMode:state.placementMode, playerPanelMinimized:state.playerPanelMinimized }); }

  function setBaseTeamFromInput() {
    const teamId = el['builder-team'].value;
    if (teamId && !getTeam(teamId)) return;
    state.baseTeamId = teamId;
    const team = getTeam(teamId);
    if (team && !team.custom && Array.isArray(team.leagueIds) && team.leagueIds[0]) el['builder-league'].value = team.leagueIds[0];
    state.selectedPlayerId = '';
    state.selectedTarget = null;
    filterTeamOptions();
    renderTeamLineupActions();
    commit();
  }

  async function imageForExport(player) {
    if (player.custom) {
      const ref = player.imageRef || {};
      if (ref.type === 'idb') {
        try { const blob = await getCustomImage(ref.key || player.id); if (blob) return await new Promise((resolve, reject) => { const image = new Image(); const url = URL.createObjectURL(blob); image.onload = () => { URL.revokeObjectURL(url); resolve(image); }; image.onerror = () => { URL.revokeObjectURL(url); reject(); }; image.src = url; }); } catch (_error) {}
      }
      if (ref.type === 'url') {
        try { return await new Promise((resolve, reject) => { const image = new Image(); image.crossOrigin = 'anonymous'; image.onload = () => resolve(image); image.onerror = reject; image.src = ref.url; }); } catch (_error) {}
      }
      if (ref.type === 'inline' && /^data:image\//i.test(ref.data || '')) {
        try { return await new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = ref.data; }); } catch (_error) {}
      }
      return null;
    }
    const source = root.LAQPMinifaces ? root.LAQPMinifaces.sourceFor(player.id, root.LAQPMinifaces.getMode()) : player.miniface;
    const fallbacks = [source, player.miniface, 'img/players/default.webp'];
    for (const path of [...new Set(fallbacks.filter(Boolean))]) {
      try {
        const image = await new Promise((resolve, reject) => {
          const candidate = new Image();
          candidate.crossOrigin = 'anonymous';
          candidate.onload = () => resolve(candidate);
          candidate.onerror = reject;
          candidate.src = new URL(path, document.baseURI).href;
        });
        return image;
      } catch (_error) {}
    }
    return null;
  }

  async function loadExportImage(path) {
    if (!path) return null;
    try { return await new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = new URL(path, document.baseURI).href; }); } catch (_error) { return null; }
  }

  async function teamCrestForExport(team) {
    if (!team) return null;
    if (team.custom && team.crestRef?.type === 'idb') {
      try {
        const blob = await getCustomImage(team.crestRef.key || `crest_${team.id}`);
        if (blob) return await new Promise((resolve, reject) => {
          const image = new Image();
          const url = URL.createObjectURL(blob);
          image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
          image.onerror = () => { URL.revokeObjectURL(url); reject(); };
          image.src = url;
        });
      } catch (_error) {}
    }
    if (team.custom && team.crestRef?.type === 'inline' && /^data:image\//i.test(team.crestRef.data || '')) {
      try { return await new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = team.crestRef.data; }); } catch (_error) {}
    }
    return loadExportImage(team.crest || 'img/teams/default.webp');
  }

  function fitCanvasText(ctx, text, maxWidth, startSize, weight) {
    let size = startSize;
    do { ctx.font = `${weight || 700} ${size}px Arial, sans-serif`; size -= 1; } while (size > 12 && ctx.measureText(text).width > maxWidth);
  }

  async function drawExportPitch(ctx, pitch) {
    const surface = await new Promise((resolve,reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('No se pudo cargar la cancha.'));
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(pitchSurface());
    });
    ctx.drawImage(surface,pitch.x,pitch.y,pitch.w,pitch.h);
  }

  function drawExportPlayerHud(ctx, x, y, player, assignment, image, options, scale, icons = {}, fieldRole = '') {
    if (state.viewMode !== 'draft') {
      drawFlatExportPlayer(ctx,x,y,player,assignment,image,options,scale,fieldRole || player.position);
      return;
    }
    const w=92*scale,h=110*scale,left=x-w/2,top=y-h/2,plate=options.name?19*scale:0;
    const quality=draftView.tier(player.overall),gold=['highlight','elite'].includes(quality);
    ctx.save();ctx.beginPath();ctx.roundRect(left,top,w,h,[5*scale,12*scale,5*scale,12*scale]);ctx.clip();
    const gradient=ctx.createLinearGradient(left,top,left+w,top+h);
    gradient.addColorStop(0,gold?'#4a442b':'#17484b');gradient.addColorStop(.65,gold?'#1b3035':'#102830');gradient.addColorStop(1,'#173b3d');ctx.fillStyle=gradient;ctx.fillRect(left,top,w,h);
    ctx.fillStyle=gold?'#d8c07914':'#4bded41a';ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(left+w*.65,top);ctx.lineTo(left,top+h*.65);ctx.closePath();ctx.fill();
    if(image){const region={x:left+w*.3,y:top+3*scale,w:w*.7,h:h-plate-3*scale};const ratio=Math.min(region.w/image.width,region.h/image.height);ctx.drawImage(image,region.x+(region.w-image.width*ratio)/2,region.y+region.h-image.height*ratio,image.width*ratio,image.height*ratio);}
    ctx.textAlign='left';ctx.fillStyle='#f3faf6';ctx.font=`900 ${22*scale}px Arial`;if(options.overall)ctx.fillText(player.overall||'—',left+4*scale,top+23*scale);
    ctx.fillStyle='#9bc8c6';ctx.font=`700 ${8*scale}px Arial`;if(options.position&&!fieldRole)ctx.fillText(positionLabel(player.position),left+4*scale,top+39*scale);
    if(icons.crest)ctx.drawImage(icons.crest,left+13*scale,top+h-plate-17*scale,14*scale,14*scale);
    if(icons.flag)ctx.drawImage(icons.flag,left+2*scale,top+h-plate-13*scale,10*scale,7*scale);
    if(options.name){ctx.fillStyle='#07151cee';ctx.fillRect(left,top+h-plate,w,plate);ctx.fillStyle='#eef6f5';ctx.textAlign='center';ctx.font=`800 ${10*scale}px Arial`;ctx.fillText(draftView.compactName(player.name).toUpperCase(),x,top+h-5*scale,w-5*scale);}
    if(options.transfer&&isTransfer(assignment)){ctx.fillStyle='#1d2928';ctx.fillRect(left+w-18*scale,top+3*scale,15*scale,16*scale);ctx.textAlign='center';ctx.fillStyle='#f4d98c';ctx.font=`800 ${12*scale}px Arial`;ctx.fillText('€',left+w-10*scale,top+16*scale);}
    ctx.restore();ctx.strokeStyle=gold?'#c5b073':'#54c6c1';ctx.lineWidth=scale;ctx.beginPath();ctx.roundRect(left,top,w,h,[5*scale,12*scale,5*scale,12*scale]);ctx.stroke();
    if(options.position&&fieldRole){ctx.fillStyle='#092329eb';ctx.strokeStyle='#51a59e66';ctx.beginPath();ctx.roundRect(x-18*scale,top+h+3*scale,36*scale,16*scale,8*scale);ctx.fill();ctx.stroke();ctx.textAlign='center';ctx.fillStyle='#96e6d8';ctx.font=`800 ${9*scale}px Arial`;ctx.fillText(positionLabel(fieldRole),x,top+h+14*scale);}
  }

  function drawFlatExportPlayer(ctx,x,y,player,assignment,image,options,scale,role) {
    const tone=views.tone(role),w=92*scale,h=110*scale,top=y-h/2;
    ctx.save();ctx.textAlign='center';
    if(state.viewMode === 'classic') {
      if(image){const ratio=Math.min(w*.9/image.width,h*.7/image.height);ctx.drawImage(image,x-image.width*ratio/2,top+h*.7-image.height*ratio,image.width*ratio,image.height*ratio);}
      ctx.fillStyle='#333f52';ctx.fillRect(x-w/2,top+h*.7,w,20*scale);
      ctx.font=`800 ${16*scale}px Arial`;ctx.textAlign='left';ctx.fillStyle=tone;if(options.position)ctx.fillText(positionLabel(role),x-w/2+3*scale,top+h*.7+16*scale);
      ctx.textAlign='right';ctx.fillStyle='#fff';if(options.overall)ctx.fillText(player.overall||'—',x+w/2-3*scale,top+h*.7+16*scale);
    } else {
      ctx.beginPath();ctx.arc(x,y-12*scale,25*scale,0,Math.PI*2);ctx.fillStyle='#092c29';ctx.fill();ctx.strokeStyle=tone;ctx.lineWidth=2*scale;ctx.stroke();ctx.fillStyle='#fff';ctx.font=`800 ${24*scale}px Arial`;if(options.overall)ctx.fillText(player.overall||'—',x,y-4*scale);
      ctx.fillStyle=tone;ctx.font=`800 ${12*scale}px Arial`;if(options.position)ctx.fillText(positionLabel(role),x,y+48*scale);
    }
    ctx.textAlign='center';ctx.fillStyle='#fff';ctx.font=`700 ${13*scale}px Arial`;ctx.shadowColor='#000';ctx.shadowBlur=3*scale;
    if(options.name)ctx.fillText(draftView.compactName(player.name),x,state.viewMode==='classic'?top+h:y+30*scale,w*1.35);
    if(options.transfer&&isTransfer(assignment)){ctx.fillStyle='#f4d98c';ctx.font=`800 ${13*scale}px Arial`;ctx.fillText('€',x+w*.48,top+14*scale);}
    ctx.restore();
  }

  function exportSettings() {
    const options = {}; document.querySelectorAll('[data-export-option]').forEach(input => { options[input.dataset.exportOption] = input.checked; });
    return { format:el['builder-export-format'].value, title:el['builder-export-title'].value.trim() || shownName(), subtitle:el['builder-export-subtitle'].value.trim(), options };
  }
  function openExportDialog() {
    const team = getTeam(state.baseTeamId);
    const teamContext = team ? `${displayTeamName(team.name)}${team.custom && team.leagueName ? ` · ${displayTeamName(team.leagueName)}` : ''}` : localized('Sin equipo base');
    el['builder-export-title'].value = shownName(); el['builder-export-subtitle'].value = `${teamContext} · ${currentFormation().name}${hasCustomLayout() ? ` · ${localized('Personalizada')}` : ''}`;
    renderExportPreview(); el['builder-export-dialog'].showModal();
  }
  function renderExportPreview() { const setting = exportSettings(); const formats = {vertical:'1080×1350',square:'1080×1080',horizontal:'1920×1080'}; const optionalCount = Object.values(setting.options).filter(Boolean).length; el['builder-export-preview'].textContent = `${formats[setting.format]} · ${setting.title} · ${optionalCount} elementos configurables · marca LAqP incluida.`; }

  async function exportPng(settings, previewOnly = false) {
    const setting = settings || exportSettings();
    el['builder-export'].disabled = true;
    el['builder-export'].textContent = 'Exportando…';
    try {
      const canvas = document.createElement('canvas');
      const formats = { vertical:[1080,1350], square:[1080,1080], horizontal:[1920,1080] };
      [canvas.width,canvas.height] = formats[setting.format] || formats.vertical;
      const width = canvas.width, height = canvas.height, horizontal = width > height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0b0b0d'; ctx.fillRect(0,0,width,height);
      const margin = horizontal ? 82 : 62, headerH = horizontal ? 150 : 168, footerH = horizontal ? 112 : 148;
      const team = getTeam(state.baseTeamId);
      const teamContext = team ? `${displayTeamName(team.name)}${team.custom && team.leagueName ? ` · ${displayTeamName(team.leagueName)}` : ''}` : localized('Sin equipo base');
      const subtitle = setting.subtitle || `${teamContext} · ${currentFormation().name}${hasCustomLayout() ? ` · ${localized('Personalizada')}` : ''}`;
      const crestSize = horizontal ? 72 : 76;
      const rightEdge = width - margin;
      const rightBlockWidth = setting.options.crest && team ? crestSize + 170 : 170;
      const leftMaxWidth = width - margin * 2 - rightBlockWidth - 72;
      ctx.fillStyle = '#30dfc4'; ctx.fillRect(margin,42,7,headerH-56);
      ctx.fillStyle = '#f5f5f5'; ctx.textAlign = 'left'; fitCanvasText(ctx, setting.title, leftMaxWidth, horizontal ? 42 : 43, 800); ctx.fillText(setting.title,margin+28,88);
      ctx.fillStyle = '#b8b8b8'; fitCanvasText(ctx, subtitle, leftMaxWidth, 21, 600); ctx.fillText(subtitle,margin+28,126);
      ctx.strokeStyle = 'rgba(48, 223, 196,.28)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(rightEdge-rightBlockWidth-18,45); ctx.lineTo(rightEdge-rightBlockWidth-18,headerH-31); ctx.stroke();
      let brandRight = rightEdge;
      if (setting.options.crest && team) {
        const crest = await teamCrestForExport(team);
        if (crest) {
          const crestX = rightEdge - crestSize;
          ctx.fillStyle = 'rgba(255,255,255,.055)'; ctx.fillRect(crestX-7,43,crestSize+14,crestSize+14);
          ctx.drawImage(crest,crestX,50,crestSize,crestSize);
          brandRight = crestX - 19;
        }
      }
      ctx.textAlign = 'right'; ctx.fillStyle = '#30dfc4'; ctx.font = '800 22px Arial, sans-serif'; ctx.fillText('LAqP.website',brandRight,78);
      ctx.fillStyle = '#7e8994'; ctx.font = '600 13px Arial, sans-serif'; ctx.fillText(localized('Creador de alineaciones'),brandRight,101);
      ctx.textAlign = 'left';
      const benchH = setting.options.bench && state.bench.filter(Boolean).length ? (horizontal ? 144 : 262) : 0;
      const usableH = height - headerH - footerH - benchH - 28, usableW = width - margin*2;
      const pitchRatio = state.viewMode === 'draft' ? 1.65 : 68/94;
      const pitchW = Math.min(usableW,usableH*pitchRatio);
      const pitchH = pitchW/pitchRatio;
      const pitch = { x:(width-pitchW)/2, y:headerH, w:pitchW, h:pitchH };
      await drawExportPitch(ctx, pitch);

      const assignments = currentFormation().slots.map(slot => ({ slot, assignment: state.xi[slot.id] })).filter(item => item.assignment);
      const assetsFor = async assignment => { const player=getPlayer(assignment.playerId),club=getTeam(player.clubId);return {image:state.viewMode === 'tactical' ? null : await imageForExport(player),icons:{crest:club&&!club.custom?await loadExportImage(club.crest):null,flag:player.nationalityId||player.countryId?await loadExportImage(`img/flags/${player.nationalityId||player.countryId}.webp`):null}}; };
      const loaded = await Promise.all(assignments.map(async item => ({ ...item, ...await assetsFor(item.assignment) })));
      loaded.forEach(({ slot, assignment, image, icons }) => {
        const player = getPlayer(assignment.playerId);
        const tactical = assignmentCoordinates(slot.id, assignment);
        const coordinates = projectField(tactical.x,tactical.y);
        const x = pitch.x + pitch.w * coordinates.x / 100;
        const y = pitch.y + pitch.h * coordinates.y / 100;
        drawExportPlayerHud(ctx, x, y, player, assignment, image, setting.options, Math.min(pitch.w*(state.viewMode === 'draft' ? .09 : .125)/92,pitch.h*.18/110),icons,state.fieldSlots[slot.id]?.role || slot.position);
      });
      if (benchH) {
        const columns=horizontal?12:6,cell=usableW/columns,scale=Math.min((cell-10)/92,.88);
        const benchAssets=await Promise.all(state.bench.map(assignment=>assignment?assetsFor(assignment):null));
        ctx.textAlign='left';ctx.fillStyle='#b4ede6';ctx.font='800 13px Arial';ctx.fillText(localized('BANCO DE SUPLENTES'),margin,pitch.y+pitch.h+22);
        state.bench.forEach((assignment,index)=>{const x=margin+cell*(index%columns)+cell/2,y=pitch.y+pitch.h+40+55*scale+Math.floor(index/columns)*114;
          if(assignment){const asset=benchAssets[index];drawExportPlayerHud(ctx,x,y,getPlayer(assignment.playerId),assignment,asset.image,setting.options,scale,asset.icons);}else{ctx.strokeStyle='#62b0a480';ctx.lineWidth=1;ctx.strokeRect(x-46*scale,y-55*scale,92*scale,110*scale);ctx.fillStyle='#88b6b3';ctx.textAlign='center';ctx.font='20px Arial';ctx.fillText('+',x,y+6);}
          ctx.textAlign='center';ctx.fillStyle='#88b6b3';ctx.font='10px Arial';ctx.fillText(`S${index+1}`,x,y+55*scale+14);
        });
      }
      const xiPlayers = Object.values(state.xi).map(item => getPlayer(item.playerId));
      const validOveralls = xiPlayers.map(player => Number(player.overall)).filter(Number.isFinite);
      const validAges = xiPlayers.map(player => Number(player.age)).filter(Number.isFinite);
      const average = validOveralls.length ? validOveralls.reduce((sum,value) => sum + value,0) / validOveralls.length : 0;
      const averageAge = validAges.length ? validAges.reduce((sum,value) => sum + value,0) / validAges.length : 0;
      const transfers = allAssignments().filter(isTransfer);
      const valued = state.baseTeamId ? transfers : allAssignments();
      const spend = valued.reduce((sum, assignment) => sum + (Number(assignment.estimatedTransferFee) || valueApi.estimatedTransferFee(getPlayer(assignment.playerId))), 0);
      const footer = localized(`XI ${xiPlayers.length}/11 · Media ${average ? average.toFixed(1) : '—'} · Edad ${averageAge ? averageAge.toFixed(1) : '—'} · Fichajes ${state.baseTeamId ? transfers.length : '—'} · ${valueApi.formatEstimatedMoney(spend)}`);
      const footerY = pitch.y + pitch.h + benchH;
      if (setting.options.summary) { ctx.textAlign = 'center'; ctx.fillStyle = '#f0f2f4'; fitCanvasText(ctx, footer, width-margin*2, horizontal ? 18 : 22, 700); ctx.fillText(footer,width/2,footerY+42); }
      ctx.fillStyle = '#30dfc4'; ctx.fillRect(margin,footerY+(setting.options.summary ? 66 : 24),width-margin*2,2); ctx.fillStyle = '#7e8994'; ctx.font = '500 16px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(localized('Creado con el Creador de alineaciones de LAqP.website'),width/2,footerY+(setting.options.summary ? 107 : 62));
      ctx.textAlign = 'left';
      const outputUrl = canvas.toDataURL('image/png');
      if (previewOnly) {
        const preview = el['builder-export-preview'];
        preview.innerHTML = '';
        const image = document.createElement('img');
        image.src = outputUrl;
        image.alt = `Vista previa de ${setting.title}`;
        const copy = document.createElement('span');
        copy.textContent = 'Vista previa real · LAqP.website siempre incluida.';
        preview.append(image, copy);
        return;
      }
      const link = document.createElement('a');
      link.download = `${normalize(state.name || 'alineacion').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'alineacion'}-laqp.png`;
      link.href = outputUrl;
      link.click();
      window.LAQPAnalytics?.download("squad_builder", link.download);
      showToast('PNG exportado correctamente.');
    } catch (error) {
      console.error(error);
      showToast('No se pudo exportar la imagen. Revisá las minifaces e intentá otra vez.', true);
    } finally {
      el['builder-export'].disabled = false;
      el['builder-export'].textContent = 'Exportar PNG';
    }
  }

  function bindEvents() {
    document.querySelectorAll('[data-builder-view]').forEach(button => button.addEventListener('click', () => {
      if (pointerDrag || nativeDrag) return;
      state.viewMode = views.normalize(button.dataset.builderView);
      saveUiPreferences(); applyView(); renderPitch(); renderBench();
    }));
    document.addEventListener('keydown', event => {
      const tab=event.target.closest('[data-player-tab]');
      if(tab && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
        event.preventDefault();
        const name=event.key==='Home'?'squad':event.key==='End'?'search':tab.dataset.playerTab==='squad'?'search':'squad';
        selectPlayerTab(name);document.querySelector('[data-player-tab="'+name+'"]')?.focus();return;
      }
      const slot = event.target.closest('.builder-slot[data-has-player]');
      const arrows = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
      if (!slot || !arrows[event.key] || slot.dataset.slotLocked) return;
      event.preventDefault();
      const id=slot.dataset.targetId, assignment=state.xi[id], point=assignmentCoordinates(id,assignment), delta=arrows[event.key],step=event.shiftKey?5:1;
      let next={x:point.x+delta[0]*step,y:point.y+delta[1]*step};
      if(state.placementMode === 'suggested') {
        next=formationsApi.suggestedPositions.filter(p=>(p.x-point.x)*delta[0]+(p.y-point.y)*delta[1]>.5)
          .sort((a,b)=>{const score=p=>Math.abs((p.x-point.x)*delta[1]-(p.y-point.y)*delta[0])*4+Math.hypot(p.x-point.x,p.y-point.y);return score(a)-score(b);})[0] || point;
      }
      placePlayerOnPitch(assignment.playerId,next.x,next.y);
      el['builder-slots'].querySelector('[data-target-id="'+id+'"]')?.focus({preventScroll:true});
    });
    window.addEventListener('laqp:language-change', event => {
      event.preventDefault(); localizeBuilder();
    });
    el['builder-name'].addEventListener('input', () => { state.name = el['builder-name'].value.slice(0,60); safeStorageSet(DRAFT_KEY, serializeState(false)); });
    el['builder-team'].addEventListener('change', setBaseTeamFromInput);
    el['builder-league'].addEventListener('change', () => {
      filterTeamOptions();
      if (el['builder-team'].value !== state.baseTeamId) setBaseTeamFromInput();
    });
    el['builder-create-custom-team'].addEventListener('click', openCustomTeamDialog);
    el['builder-custom-team-form'].addEventListener('submit', saveCustomTeam);
    document.querySelectorAll('[data-close-custom-team]').forEach(button => button.addEventListener('click', closeCustomTeamDialog));
    el['builder-formation'].addEventListener('change', event => changeFormation(event.target.value));
    el['builder-reset-formation'].addEventListener('click', resetFormationLayout);
    el['builder-clear'].addEventListener('click', openClearDialog);
    el['builder-confirm-clear'].addEventListener('click', clearLineup);
    el['builder-budget'].addEventListener('input', () => { const amount = Number(el['builder-budget'].value); state.budget = el['builder-budget'].value === '' ? null : Math.max(0,amount*1e6); commit(); });
    el['builder-save'].addEventListener('click', saveLineup);
    el['builder-saved'].addEventListener('click', openSavedDialog);
    el['builder-share'].addEventListener('click', shareLineup);
    el['builder-export'].addEventListener('click', openExportDialog);
    el['builder-preview-export'].addEventListener('click', () => exportPng(exportSettings(), true));
    el['builder-confirm-export'].addEventListener('click', () => { if (el['builder-export-dialog'].open) el['builder-export-dialog'].close(); exportPng(exportSettings()); });
    el['builder-load-team-lineup'].addEventListener('click', () => loadTeamLineup(false));
    el['builder-restore-team-lineup'].addEventListener('click', () => loadTeamLineup(true));
    el['builder-guides'].addEventListener('change', () => { state.guideMode = el['builder-guides'].value; saveUiPreferences(); applyUiPreferences(); });
    el['builder-placement'].addEventListener('change', () => { state.placementMode = el['builder-placement'].value; saveUiPreferences(); clearDragGuides(); applyUiPreferences(); });
    el['builder-panel-collapse'].addEventListener('click', () => { state.playerPanelMinimized = !state.playerPanelMinimized; saveUiPreferences(); applyUiPreferences(); });
    el['builder-create-custom'].addEventListener('click', () => openCustomDialog());
    el['builder-manage-custom'].addEventListener('click', () => { renderCustomManager(); el['builder-custom-manager-dialog'].showModal(); });
    el['builder-custom-form'].addEventListener('submit', saveCustomPlayer);
    el['builder-delete-custom'].addEventListener('click', deleteCustomPlayer);
    el['builder-remove-custom-from-lineup'].addEventListener('click', removeCustomFromLineup);
    el['builder-send-custom-to-bench'].addEventListener('click', sendCustomToBench);
    document.querySelectorAll('[data-close-custom]').forEach(button => button.addEventListener('click', closeCustomDialog));
    document.querySelectorAll('[data-player-slot-action]').forEach(button => button.addEventListener('click', () => handlePlayerSlotAction(button.dataset.playerSlotAction)));
    el['builder-retry'].addEventListener('click', loadIndex);
    el['builder-squad-query'].addEventListener('input', renderSquad);
    [el['builder-global-query'],el['builder-global-team'],el['builder-global-overall']].forEach(input => input.addEventListener('input', renderSearch));
    el['builder-dialog-query'].addEventListener('input', renderPlayerDialog);

    document.addEventListener('click', async event => {
      if (performance.now() < suppressPitchClickUntil && event.target.closest('.builder-slot')) {
        event.preventDefault();
        return;
      }
      if (event.target.closest('[data-close-mobile-panels]')) {
        closeMobilePanels();
        return;
      }
      const playerRow = event.target.closest('.builder-player-row');
      if (playerRow) {
        if (playerRow.closest('#builder-player-dialog')) state.selectedTarget = dialogTarget;
        handlePlayerChoice(playerRow.dataset.playerId);
        return;
      }
      const customAction = event.target.closest('[data-custom-action]');
      if (customAction) {
        const item = customAction.closest('[data-custom-id]'); const player = item && state.customPlayersById.get(item.dataset.customId);
        if (player) { if (el['builder-custom-manager-dialog'].open) el['builder-custom-manager-dialog'].close(); openCustomDialog(player); }
        return;
      }
      const target = event.target.closest('[data-target-area]');
      if (target) {
        handleTarget({ area: target.dataset.targetArea, id: target.dataset.targetId });
        return;
      }
      const pitch = event.target.closest('#builder-pitch');
      if (pitch && state.selectedPlayerId) {
        const coordinates = pitchCoordinates(event.clientX, event.clientY);
        placePlayerOnPitch(state.selectedPlayerId, coordinates.x, coordinates.y);
        return;
      }
      const lineFilter = event.target.closest('[data-line-filter]');
      if (lineFilter) {
        const scope = lineFilter.dataset.lineFilter;
        const value = lineFilter.dataset.line || '';
        if (scope === 'squad') state.squadLine = value;
        else state.globalLine = value;
        document.querySelectorAll(`[data-line-filter="${scope}"]`).forEach(button => button.setAttribute('aria-pressed', String(button === lineFilter)));
        if (scope === 'squad') renderSquad(); else renderSearch();
        return;
      }
      const tab = event.target.closest('[data-player-tab]');
      if (tab) selectPlayerTab(tab.dataset.playerTab);
      const mobileTab = event.target.closest('[data-mobile-panel]');
      if (mobileTab) toggleMobilePanel(mobileTab.dataset.mobilePanel);
      const savedAction = event.target.closest('[data-save-action]');
      if (savedAction) {
        const item = savedAction.closest('[data-save-id]');
        if (savedAction.dataset.saveAction === 'load') {
          await loadCloudLineup(item.dataset.saveId, true);
        } else {
          if (!window.confirm('¿Eliminar esta alineación guardada?')) return;
          const { error } = await supabase().from('saved_lineups').delete().eq('id', item.dataset.saveId).eq('user_id', authUser().id);
          if (error) return showToast('No se pudo eliminar.', true);
          if (state.currentSaveId === item.dataset.saveId) state.currentSaveId = '';
          void renderSavedList();
        }
      }
    });

    document.addEventListener('dragstart', event => {
      const player = event.target.closest('[data-player-id]');
      const target = event.target.closest('[data-target-area]');
      const assignment = target ? assignmentAt({ area:target.dataset.targetArea, id:target.dataset.targetId }) : null;
      const playerId = assignment ? assignment.playerId : player && player.dataset.playerId;
      if (!playerId || !event.dataTransfer) return;
      if (target?.dataset.targetArea === 'xi' && state.fieldSlots[target.dataset.targetId]?.locked) {
        event.preventDefault();
        return;
      }
      const sourceImage = event.target.closest('[data-player-id], [data-target-area]')?.querySelector?.('img') || (event.target.tagName === 'IMG' ? event.target : null);
      nativeDrag = { playerId:String(playerId), imageSrc:sourceImage?.currentSrc || sourceImage?.src || '' };
      event.dataTransfer.setData('text/laqp-player-id', String(playerId));
      event.dataTransfer.effectAllowed = 'move';
    });
    document.addEventListener('dragover', event => {
      if (event.target.closest('[data-target-area]') || event.target.closest('#builder-pitch')) event.preventDefault();
      if (nativeDrag && event.target.closest('#builder-pitch')) {
        const raw = pitchCoordinates(event.clientX,event.clientY);
        const coordinates = snapCoordinates(raw.x,raw.y,nativeDrag.playerId);
        showDragGuides(coordinates.x,coordinates.y,nativeDrag.playerId);
      }
    });
    document.addEventListener('dragend', () => { nativeDrag = null; clearDragGuides(); });
    document.addEventListener('drop', event => {
      const target = event.target.closest('[data-target-area]');
      const pitch = event.target.closest('#builder-pitch');
      if ((!target && !pitch) || !event.dataTransfer) return;
      event.preventDefault();
      const playerId = event.dataTransfer.getData('text/laqp-player-id');
      if (!playerId) return;
      nativeDrag = null;
      clearDragGuides();
      if (target && target.dataset.targetArea === 'bench') {
        placePlayer(playerId, { area:'bench', id:target.dataset.targetId });
      } else if (pitch) {
        const coordinates = pitchCoordinates(event.clientX, event.clientY);
        placePlayerOnPitch(playerId, coordinates.x, coordinates.y);
      }
    });

    document.addEventListener('pointerdown', event => {
      const slot = event.target.closest('[data-target-area][data-has-player="true"]');
      if (!slot || event.button !== 0) return;
      const sourceArea = slot.dataset.targetArea;
      const assignment = assignmentAt({ area:sourceArea, id:slot.dataset.targetId });
      if (!assignment) return;
      if (sourceArea === 'xi' && state.fieldSlots[slot.dataset.targetId]?.locked) {
        return;
      }
      pointerDrag = { pointerId:event.pointerId, slot, sourceArea, playerId:String(assignment.playerId), startX:event.clientX, startY:event.clientY, moved:false, ready:event.pointerType !== 'touch', holdTimer:0 };
      if (event.pointerType === 'touch') {
        pointerDrag.holdTimer = window.setTimeout(() => { if (pointerDrag && pointerDrag.pointerId === event.pointerId) pointerDrag.ready = true; }, 180);
      }
      if (slot.setPointerCapture) slot.setPointerCapture(event.pointerId);
    });
    document.addEventListener('pointermove', event => {
      if (!pointerDrag || pointerDrag.pointerId !== event.pointerId) return;
      if (!pointerDrag.ready) return;
      if (!pointerDrag.moved && Math.hypot(event.clientX - pointerDrag.startX, event.clientY - pointerDrag.startY) < 6) return;
      pointerDrag.moved = true;
      event.preventDefault();
      const rawCoordinates = pitchCoordinates(event.clientX, event.clientY);
      const coordinates = snapCoordinates(rawCoordinates.x, rawCoordinates.y, pointerDrag.playerId);
      pointerDrag.slot.classList.add('is-dragging');
      if (pointerDrag.sourceArea === 'xi') {
        const visual = projectField(coordinates.x,coordinates.y);
        pointerDrag.slot.style.left = `${visual.x}%`;
        pointerDrag.slot.style.top = `${visual.y}%`;
      }
      const pitchRect = el['builder-pitch'].getBoundingClientRect();
      const overPitch = event.clientX >= pitchRect.left && event.clientX <= pitchRect.right && event.clientY >= pitchRect.top && event.clientY <= pitchRect.bottom;
      if (overPitch) showDragGuides(coordinates.x, coordinates.y, pointerDrag.playerId);
      else clearDragGuides();
    }, { passive:false });
    document.addEventListener('pointerup', event => {
      if (!pointerDrag || pointerDrag.pointerId !== event.pointerId) return;
      const activeDrag = pointerDrag;
      pointerDrag = null;
      window.clearTimeout(activeDrag.holdTimer);
      activeDrag.slot.classList.remove('is-dragging');
      clearDragGuides();
      if (activeDrag.moved) {
        suppressPitchClickUntil = performance.now() + 450;
        const dropElement = document.elementFromPoint(event.clientX, event.clientY);
        const benchTarget = dropElement && dropElement.closest('[data-target-area="bench"]');
        if (benchTarget) {
          placePlayer(activeDrag.playerId, { area:'bench', id:benchTarget.dataset.targetId });
        } else if (dropElement && dropElement.closest('#builder-pitch')) {
          const rawCoordinates = pitchCoordinates(event.clientX, event.clientY);
          const coordinates = snapCoordinates(rawCoordinates.x, rawCoordinates.y, activeDrag.playerId);
          placePlayerOnPitch(activeDrag.playerId, coordinates.x, coordinates.y);
        } else {
          renderPitch();
        }
      }
    });
    document.addEventListener('pointercancel', () => { if (pointerDrag) { window.clearTimeout(pointerDrag.holdTimer); pointerDrag.slot.classList.remove('is-dragging'); } clearDragGuides(); pointerDrag = null; });
    el['builder-player-dialog'].addEventListener('close', () => { dialogTarget = null; if (state.selectedTarget && !state.selectedPlayerId) { state.selectedTarget = null; renderSelection(); } });
    window.addEventListener('hashchange', () => {
      const match = location.hash.match(/^#s=(.+)$/);
      if (!match) return;
      try { loadState(parseCompactState(decodeShareState(match[1]))); showToast('Alineación compartida cargada.'); } catch (error) { showToast(error.message, true); }
    });
  }

  function filterTeamOptions() {
    const leagueId = el['builder-league'].value;
    const teams = state.data.teams.filter(team => team.type !== 2 && (!leagueId || (team.leagueIds || []).includes(leagueId)));
    const customOption = state.customTeam ? `<option value="${escapeHtml(state.customTeam.id)}">${escapeHtml(teamLabel(state.customTeam))}</option>` : '';
    el['builder-team'].innerHTML = '<option value="">Sin equipo</option>' + customOption + teams.map(team => `<option value="${escapeHtml(team.id)}">${escapeHtml(teamLabel(team))}</option>`).join('');
    el['builder-team'].value = Array.from(el['builder-team'].options).some(option => option.value === state.baseTeamId) ? state.baseTeamId : '';
  }

  function populateControls() {
    el['builder-formation'].innerHTML = formationsApi.formations.map(formation => `<option value="${formation.id}">${formation.name}</option>`).join('');
    el['builder-custom-position'].innerHTML = (state.data.positions || ['GK','CB','LB','RB','DMF','CMF','LMF','RMF','AMF','LWF','RWF','SS','CF']).map(position => `<option value="${escapeHtml(position)}">${escapeHtml(positionLabel(position))}</option>`).join('');
    el['builder-league'].innerHTML = '<option value="">Todas las ligas</option>' + (state.data.leagues || []).map(league => `<option value="${escapeHtml(league.id)}">${escapeHtml(displayTeamName(league.name))}</option>`).join('');
    el['builder-global-team'].innerHTML = '<option value="">Todos los equipos</option>';
    const teams = state.data.teams;
    filterTeamOptions();
    el['builder-global-team'].insertAdjacentHTML('beforeend', teams.map(team => `<option value="${escapeHtml(team.id)}">${escapeHtml(displayTeamName(team.name))}</option>`).join(''));
  }

  function initialState() {
    const shared = location.hash.match(/^#s=(.+)$/);
    if (shared) {
      try { loadState(parseCompactState(decodeShareState(shared[1]))); return; } catch (error) { showToast(`No se pudo abrir el enlace: ${error.message}`, true); }
    }
    const teamParam = new URLSearchParams(location.search).get('team');
    const draft = safeStorageGet(DRAFT_KEY, null);
    if (draft && (!teamParam || String(draft.baseTeamId || '') === teamParam)) {
      try { loadState(draft); return; } catch (_error) {}
    }
    if (teamParam && state.teamsById.has(teamParam) && getTeam(teamParam).type !== 2) {
      state.baseTeamId = teamParam;
      syncControls();
      commit(false);
      return;
    }
    if (draft) {
      try { loadState(draft); return; } catch (_error) {}
    }
    syncControls();
    commit(false);
  }

  async function loadIndex() {
    el['builder-loading'].hidden = false;
    el['builder-error'].hidden = true;
    el['builder-app'].hidden = true;
    try {
      const response = await fetch('database/builder-player-index.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data || Number(data.schemaVersion) !== 1 || !Array.isArray(data.players) || !Array.isArray(data.teams)) throw new Error('Índice inválido');
      state.data = data;
      state.playersById = new Map(data.players.map(player => [String(player.id), player]));
      loadCustomPlayers();
      state.teamsById = new Map(data.teams.map(team => [String(team.id), team]));
      populateControls();
      applyUiPreferences();
      initialState();
      localizeBuilder();
      void loadRequestedLineup();
      el['builder-loading'].hidden = true;
      el['builder-app'].hidden = false;
      focusFlatEditor();
    } catch (error) {
      console.error(error);
      el['builder-loading'].hidden = true;
      el['builder-error'].hidden = false;
    }
  }

  function startBuilder() {
    cacheElements();
    el['builder-pitch'].insertAdjacentHTML('afterbegin',pitchSurface());
    bindEvents();
    new ResizeObserver(fitFlatFieldLines).observe(el['builder-pitch']);
    localizeBuilder();
    loadIndex();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startBuilder);
  else startBuilder();
  document.addEventListener('laqp-auth-change', () => { void loadRequestedLineup(); });
})(typeof window !== 'undefined' ? window : globalThis);
