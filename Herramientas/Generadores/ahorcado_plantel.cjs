'use strict';
/**
 * Ahorcado Futbolero — plantel versionado derivado de Spider Patch DB.
 *
 * Sólo lee la base publicada (no toca Database Manager ni la base de origen):
 *   database/builder-player-index.json, database/ahorcado-camisetas.json,
 *   database/spdb/routes.json, js/country-filter.js, js/i18n.js,
 *   js/spider-patch-db-i18n.js y Herramientas/Recursos/Ahorcado/curaduria.json
 * Escribe, de forma atómica y sólo si todas las validaciones pasan:
 *   database/ahorcado/plantel-<versión>.json  (filas compactas para el navegador)
 *   database/ahorcado/manifest.json           (versión activa, conteos y reglas)
 * Si algo falla, el último corte correcto queda intacto. Conserva las dos
 * versiones más recientes para partidas que empezaron con la anterior.
 *
 * Uso: node Herramientas/Generadores/ahorcado_plantel.cjs [--root DIR] [--check]
 * Ejecutarlo después de cada generación de Spider Patch DB (y de
 * generar_ahorcado_camisetas.cjs, que debe compartir la misma versión).
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const LANGS = ['es', 'en', 'pt', 'it', 'ar'];
const KEEP_VERSIONS = 2;

function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

// Continentes compartidos con los filtros de la base (América unificada).
function continentZones(root) {
  const source = fs.readFileSync(path.join(root, 'js/country-filter.js'), 'utf8');
  const block = source.split('const idsByContinent = {')[1].split('};')[0];
  const zones = {};
  for (const [, key, list] of block.matchAll(/'?([\w-]+)'?: \[([^\]]*)\]/g)) {
    for (const id of list.match(/\d+/g) || []) zones[id] = key.includes('america') ? 'america' : key;
  }
  return zones;
}

// Nombres de países en los cinco idiomas, desde los diccionarios del sitio.
function countryDictionaries(root) {
  const store = new Map();
  const sandbox = {
    window: {}, document: { addEventListener() {}, documentElement: { dataset: {}, lang: 'es' }, querySelectorAll: () => [] },
    localStorage: { getItem: () => null, setItem() {} }, location: { pathname: '/', search: '', hash: '', hostname: 'localhost' },
    navigator: { language: 'es' }, console, CustomEvent: class {}, setTimeout() {}, clearTimeout() {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(root, 'js/i18n.js'), 'utf8') + '\n;globalThis.__maps = I18N_MAPS;';
  vm.runInContext(code, sandbox, { filename: 'i18n.js' });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/spider-patch-db-i18n.js'), 'utf8'), sandbox, { filename: 'spider-patch-db-i18n.js' });
  const maps = sandbox.__maps.countries || {};
  for (const lang of LANGS) store.set(lang, maps[lang] || {});
  store.positions = sandbox.__maps.positionNames || {};
  return store;
}

function build(root, { write = true } = {}) {
  const core = require(path.join(root, 'js/hangman/ahorcado-core.js'));
  const curation = readJson(path.join(root, 'Herramientas/Recursos/Ahorcado/curaduria.json'));
  const index = readJson(path.join(root, 'database/builder-player-index.json'));
  const shirts = readJson(path.join(root, 'database/ahorcado-camisetas.json'));
  const routes = readJson(path.join(root, 'database/spdb/routes.json'));
  const version = String(index.databaseVersion || '');
  if (!/^[0-9a-f]{8,40}$/.test(version)) throw new Error('La base no declara una versión válida.');
  if (shirts.databaseVersion !== version) throw new Error(`Corte incompatible: camisetas ${shirts.databaseVersion} y base ${version}. Ejecutá generar_ahorcado_camisetas.cjs.`);
  if (!routes.players || !routes.teams) throw new Error('routes.json no tiene jugadores ni equipos publicados.');

  const allowedCompetitions = new Set(curation.allowedCompetitions);
  const deniedCompetitions = new Set(curation.deniedCompetitions);
  const deniedTeams = new Set(curation.deniedTeamIds);
  const deniedName = new RegExp(curation.deniedTeamNamePattern, 'i');
  const teamDenied = team => deniedTeams.has(String(team.id)) || deniedName.test(team.name)
    || !curation.allowedTeamTypes.includes(team.type) || (team.leagueIds || []).some(id => deniedCompetitions.has(String(id)));
  // Denegación prioritaria, luego inclusión positiva por competición curada y página pública.
  const teams = index.teams.filter(team => !teamDenied(team) && routes.teams[team.id]
    && (team.leagueIds || []).some(id => allowedCompetitions.has(String(id))))
    .map(team => ({ ...team, leagueIds: team.leagueIds.map(String).filter(id => allowedCompetitions.has(id)) }));
  const allowed = new Set(teams.map(team => String(team.id)));
  const seenIds = new Set();
  const candidates = [];
  for (const player of index.players) {
    const id = String(player.id);
    if (seenIds.has(id) || !routes.players[id]) continue;
    const teamIds = (player.teamIds || []).map(String).filter(teamId => allowed.has(teamId));
    if (!teamIds.length) continue;
    seenIds.add(id);
    // Si un registro mezcla un club real con uno ficticio, sólo queda el vínculo real.
    const clubId = allowed.has(String(player.clubId)) ? String(player.clubId) : (player.clubIds || []).map(String).find(teamId => allowed.has(teamId)) || '';
    candidates.push({ ...player, id, teamIds, clubId });
  }
  const prepared = core.prepareDatabase({ ...index, teams, players: candidates }, shirts.shirts);

  const zones = continentZones(root);
  const dictionaries = countryDictionaries(root);
  const levels = curation.levels;
  const tierOf = overall => levels.findIndex(level => overall >= level.min && overall <= level.max);
  const rows = [];
  const countries = {};
  const clubs = {};
  const usedLeagues = new Set();
  const sorted = prepared.players.slice().sort((a, b) => b.overall - a.overall || a.id.localeCompare(b.id, 'en', { numeric: true }));
  for (const player of sorted) {
    if (!Number.isInteger(player.overall) || tierOf(player.overall) < 0) {
      throw new Error(`Media fuera de dominio (${player.overall}) en ${player.id}. Actualizá los niveles y la validación del servidor juntos.`);
    }
    const leagueIds = player.leagueIds.filter(id => allowedCompetitions.has(id));
    if (!leagueIds.length) continue;
    leagueIds.forEach(id => usedLeagues.add(id));
    if (player.clubId) clubs[player.clubId] = player.clubName;
    if (!countries[player.countryId]) {
      const es = core.countryName(player.countryId);
      // Sin mapeo: se muestra el código como «Sin clasificar», nunca una nacionalidad adivinada.
      countries[player.countryId] = es ? LANGS.map(lang => lang === 'es' ? es : (dictionaries.get(lang)[player.countryId] || '')) : [];
    }
    rows.push([player.id, player.name, player.answer, player.overall, player.position, player.countryId, player.clubId, leagueIds, player.age]);
  }
  const leagues = Object.fromEntries(index.leagues.filter(league => usedLeagues.has(String(league.id))).map(league => [String(league.id), league.name]));
  const usedZones = Object.fromEntries(Object.keys(countries).map(id => [id, zones[id] || 'other']));

  // Validaciones: identidad única, exclusiones absolutas, niveles completos y respuestas resolubles.
  const ids = new Set(rows.map(row => row[0]));
  if (ids.size !== rows.length) throw new Error('IDs de futbolista repetidos en el plantel.');
  for (const row of rows) {
    if (deniedTeams.has(row[6]) || row[7].some(id => deniedCompetitions.has(id))) throw new Error(`Vínculo denegado en ${row[0]}.`);
    const key = core.letterKey(row[2]);
    if (key.length < 3 || !/^[A-Z]+$/.test(key)) throw new Error(`Respuesta sin letras válidas en ${row[0]}.`);
  }
  const perLevel = levels.map(level => rows.filter(row => row[3] >= level.min && row[3] <= level.max));
  if (perLevel.reduce((sum, list) => sum + list.length, 0) !== rows.length) throw new Error('Los niveles no cubren el plantel completo.');
  const counts = levels.map((level, i) => ({ id: level.id, players: perLevel[i].length, answers: new Set(perLevel[i].map(row => core.letterKey(row[2]))).size }));
  for (const count of counts) if (count.answers < 10) throw new Error(`El nivel ${count.id} tiene menos de 10 respuestas distintas.`);

  const plantel = {
    schemaVersion: 1, rulesVersion: curation.rulesVersion, databaseVersion: version,
    columns: ['id', 'name', 'answer', 'overall', 'position', 'countryId', 'clubId', 'leagueIds', 'age'],
    nationalCompetitions: curation.nationalCompetitions.filter(id => leagues[id]),
    levels, rows, countries, zones: usedZones, clubs, leagues,
    positions: Object.fromEntries([...new Set(rows.map(row => row[4]))].sort().map(code => [code, LANGS.map(lang => (dictionaries.positions[lang] || {})[code] || code)])),
  };
  const file = `plantel-${version}.json`;
  const manifest = {
    schemaVersion: 1, rulesVersion: curation.rulesVersion, databaseVersion: version, file: `/database/ahorcado/${file}`,
    players: rows.length, clubs: Object.keys(clubs).length, nationalTeams: teams.filter(team => team.type === 2).length,
    competitions: Object.keys(leagues).length, excludedByAnswer: prepared.excluded.length, levels: counts,
    unclassifiedCountries: Object.keys(countries).filter(id => !countries[id].length),
  };
  if (write) {
    const dir = path.join(root, 'database/ahorcado');
    fs.mkdirSync(dir, { recursive: true });
    const atomic = (name, data) => {
      const tmp = path.join(dir, `.${name}.tmp`);
      fs.writeFileSync(tmp, JSON.stringify(data) + '\n');
      fs.renameSync(tmp, path.join(dir, name));
    };
    atomic(file, plantel);
    atomic('manifest.json', manifest);
    const old = fs.readdirSync(dir).filter(name => /^plantel-[0-9a-f]+\.json$/.test(name))
      .map(name => ({ name, time: fs.statSync(path.join(dir, name)).mtimeMs })).sort((a, b) => b.time - a.time).slice(KEEP_VERSIONS);
    for (const item of old) if (item.name !== file) fs.unlinkSync(path.join(dir, item.name));
  }
  return { plantel, manifest };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const rootIndex = args.indexOf('--root');
  const root = rootIndex >= 0 ? path.resolve(args[rootIndex + 1]) : path.resolve(__dirname, '..', '..');
  try {
    const { manifest } = build(root, { write: !args.includes('--check') });
    console.log(JSON.stringify(manifest, null, 1));
  } catch (error) {
    console.error('Plantel sin cambios:', error.message);
    process.exitCode = 1;
  }
}

module.exports = { build };
