/**
 * Equipos agrupados como en la base de datos del sitio: por liga y, las selecciones, por confederación.
 * Ligas, equipos y su orden salen de database/penales/equipos.json (mismo orden que Explorar › Spider Patch DB):
 * acá no hay listas propias, así que una liga o un equipo nuevos aparecen solos.
 */

/** Los grupos de selecciones y los «otros» se muestran con un nombre corto; las ligas, con el de la base. */
const SHORT = {
  9009: 'Europa', 9001: 'Sudamérica', 9006: 'África', 9008: 'Asia y Oceanía', 9007: 'Norte y Centroamérica',
  9003: 'Otros de Europa', 9005: 'Otros de Latinoamérica', 9002: 'Equipos especiales',
};

/** Texto para búsquedas: sin tildes, minúsculas, sin puntuación. */
export function normalize(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const SIGLAS = new Set('ca fc cf ac as sc rc ss cr ec us cd ud ad ce sd sl cp ogc losc afc sco csd psg psv ssc tsg fk sk nk sv ff jk rcd aj acf cfc fsv uanl kaa rsc gnk aek paok fcsb pfk cska bsc ldu u.c. b.c. s.s. c.r. f.c. e.c.'.split(' '));
const LINKS = new Set(['de', 'del', 'do', 'da', 'dos', 'di', 'y', 'e', 'en', 'of', 'and']);

/** Nombre presentable («CA RIVER PLATE» → «CA River Plate»): conserva las siglas y lo que la base ya escribe con minúsculas. */
export function teamDisplayName(name) {
  return String(name || '').split(' ').map((source, i) => {
    const w = source.replace(/İ/g, 'i').toLowerCase();
    if (/[a-z]/.test(source) && /[A-Z]/.test(source)) return source;
    if (SIGLAS.has(w) || (w === 'la' && / GALAXY$/i.test(name))) return w.toUpperCase();
    if (i && LINKS.has(w)) return w;
    return w.replace(/(?<=^|[-./(]|^\p{L}')\p{L}/gu, c => c.toUpperCase());
  }).join(' ');
}

export const crestUrl = (teamId) => `/img/teams/${teamId}.webp`;
export const leagueUrl = (leagueId) => `/img/leagues/${leagueId}.webp`;

/**
 * Grupos con equipos, en el orden de la base: { id, label, national, teams }.
 * `filter(team)` los limita (p. ej. a los participantes de una competición).
 */
export function teamGroups(roster, filter = () => true) {
  const names = new Map(roster.leagues.map(l => [String(l.id), l.name]));
  const groups = new Map([...names].map(([id, name]) => [id, { id, label: SHORT[id] || name, national: false, teams: [] }]));
  for (const team of roster.teams) {
    if (!filter(team)) continue;
    const id = String(team.league);
    if (!groups.has(id)) groups.set(id, { id, label: 'Otros equipos', national: false, teams: [] });
    const g = groups.get(id);
    g.national ||= !!team.national;
    g.teams.push(team);
  }
  return [...groups.values()].filter(g => g.teams.length);
}

/** Búsqueda en todos los grupos (nombre o sigla), por palabras; primero los que empiezan con lo escrito. */
export function searchTeams(groups, query, limit = 60) {
  const q = normalize(query);
  if (!q) return [];
  const words = q.split(' '), starts = (t) => normalize(t.name).split(' ').some(w => w.startsWith(words[0]));
  return groups.flatMap(group => group.teams.map(team => ({ team, group })))
    .filter(({ team }) => { const hay = normalize(`${team.name} ${team.abbr}`); return words.every(w => hay.includes(w)); })
    .sort((a, b) => Number(!starts(a.team)) - Number(!starts(b.team)) || a.team.name.localeCompare(b.team.name, 'es'))
    .slice(0, limit);
}
