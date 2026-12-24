/* Face authorship is keyed by PES player ID, independently of memberships/minifaces. */
(function (root) {
  'use strict';
  let edited = new Set();
  let scanned = new Set();
  let generated = new Set();
  let copied = new Map();
  let available = false;
  let pending;
  const idFor = player => String(player?.ID ?? player?.Id ?? '');
  const rowsOf = value => Array.isArray(value) ? value : value?.rows ?? null;
  const flagged = (row, column) => ['1', 'true'].includes(String(row?.[column] ?? '').trim().toLowerCase());
  // Same precedence as Herramientas/Generadores/generador_clubes.py (face_origin).
  const ORIGINS = ['laqp', 'generated', 'scanned', 'copied', 'none'];
  const STATUS_KEYS = {
    laqp: 'player.faceStatus.edited', generated: 'player.faceStatus.generated', scanned: 'player.faceStatus.scanned',
    copied: 'player.faceStatus.copied', none: 'player.faceStatus.none',
  };
  const FALLBACK = {
    laqp: 'Cara editada manualmente por LAqP', generated: 'Cara generada automáticamente con el programa de LAqP',
    scanned: 'Cara original escaneada en PES 2018', copied: 'Cara copiada de otro jugador', none: 'Apariencia sin modificaciones',
  };
  const ICONS = {
    laqp: '<path d="M4 2v12M4 3h7l-1.6 2.5L11 8H4"/>',
    generated: '<path d="M8 1.5l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/>',
    scanned: '<path d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3"/><circle cx="8" cy="8" r="2.2"/>',
    copied: '<rect x="2" y="5" width="7" height="9" rx="1"/><path d="M6 5V2h7a1 1 0 0 1 1 1v8h-5"/>',
  };
  function configure(rows, scannedRows, generatedRows, copyRows) {
    rows = rowsOf(rows);
    scannedRows = rowsOf(scannedRows);
    available = Array.isArray(rows) && Array.isArray(scannedRows);
    scanned = new Set((scannedRows || []).map(idFor));
    edited = new Set((rows || []).filter(row => flagged(row, 'Edited') && !scanned.has(idFor(row))).map(idFor));
    generated = new Set((rowsOf(generatedRows) || []).filter(row => flagged(row, 'Generated')).map(idFor));
    copied = new Map((rowsOf(copyRows) || []).filter(row => row.Id_Face && row.Id_Face !== '0').map(row => [idFor(row), String(row.Id_Face)]));
  }
  async function load(parseCSV) {
    if (!pending) pending = Promise.all(['caras_editadas.csv', 'scanned_players.csv', 'caras_generadas.csv', 'spdb/face_copies.csv'].map(async file => {
      try {
        const response = await fetch(`database/${file}`, { cache: 'no-cache' });
        return response.ok ? parseCSV((await response.text()).replace(/^\uFEFF/, '')) : null;
      } catch { return null; }
    })).then(([rows, scannedRows, generatedRows, copyRows]) => configure(rows, scannedRows, generatedRows, copyRows));
    return pending;
  }
  const key = player => typeof player === 'object' ? idFor(player) : String(player);
  const isEdited = player => available && edited.has(key(player));
  const isScanned = player => scanned.has(key(player));
  const isGenerated = player => generated.has(key(player));
  const isCopied = player => {
    if (typeof player === 'object' && player && player.Id_Face != null) return !['', '0'].includes(String(player.Id_Face).trim());
    return copied.has(key(player));
  };
  function origin(player) {
    if (isScanned(player)) return 'scanned';
    if (isCopied(player)) return 'copied';
    if (isEdited(player)) return 'laqp';
    if (isGenerated(player)) return 'generated';
    return 'none';
  }
  const label = value => {
    const text = typeof root.t === 'function' ? root.t(STATUS_KEYS[value]) : '';
    return text && text !== STATUS_KEYS[value] ? text : FALLBACK[value];
  };
  const full = players => available && players.length > 0 && players.every(player => isEdited(player) || isScanned(player));
  const fullLeague = (league, teams) => (league.teamIds || []).length > 0 && league.teamIds.every(id => {
    const team = teams.find(team => String(team.id) === String(id));
    return team && full(team.players || []);
  });
  function badge(show, fullFaces = false, scannedFace = false) {
    if (!show) return '';
    const key = fullFaces ? 'faces.full' : scannedFace ? 'player.faceStatus.scanned' : 'faces.edited';
    const label = typeof root.t === 'function' ? root.t(key) : fullFaces ? 'Full caras LAqP' : scannedFace ? 'Escaneado en PES 2018' : 'Cara LAqP';
    const helpKey = fullFaces ? 'faces.fullHelp' : scannedFace ? 'player.faceStatus.scanned' : 'player.faceStatus.edited';
    const help = typeof root.t === 'function' ? root.t(helpKey) : fullFaces ? 'Todas las caras editadas por LAqP o escaneadas en PES 2018' : scannedFace ? 'Escaneado en PES 2018' : 'Cara editada por LAqP';
    return `<span class="laqp-face-badge${fullFaces ? ' is-full' : scannedFace ? ' is-scanned' : ''}" title="${help}" aria-label="${help}"><span aria-hidden="true">⚑</span> ${label}</span>`;
  }
  // Small icon for listings; hidden unless the visitor turns face badges on.
  function icon(value) {
    if (!ICONS[value]) return '';
    const text = label(value).replace(/"/g, '&quot;');
    return `<span class="laqp-face-icon is-${value}" role="img" title="${text}" aria-label="${text}" data-i18n-title="${STATUS_KEYS[value]}" data-i18n-aria-label="${STATUS_KEYS[value]}"><svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[value]}</svg></span>`;
  }
  const matches = (players, value) => !value || (available && (value === 'full' ? full(players) : value === 'yes' ? players.some(isEdited) : players.every(player => !isEdited(player))));
  const playerBadge = player => icon(origin(player));
  const api = { configure, load, isEdited, isScanned, isGenerated, isCopied, origin, label, icon, ORIGINS, STATUS_KEYS, full, fullLeague, badge, playerBadge, matches };
  root.LAQPEditedFaces = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
