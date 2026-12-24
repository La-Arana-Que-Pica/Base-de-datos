/**
 * Capa de datos: equipos, jugadores, apariencias y kits.
 *
 * Fuente: database/penales/equipos.json (generado por
 * Herramientas/Generadores/generar_penales_datos.py). Si el archivo no carga, el juego
 * sigue funcionando con dos equipos de demostración genéricos.
 */
export const DATA_URL = '/database/penales/equipos.json?v=18ac2a3369';

export const DEFAULT_APPEARANCE = Object.freeze({
  skin: '#c19572', hair: '#3a322e', hs: 'normal', hl: 2, beard: 'none', must: 0,
  bc: '#2a221c', bt: 1, gloves: 0, ls: 0,
});

const HEX = /^#[0-9a-f]{6}$/i;
const ART = /^[\w-]{1,40}$/;
const PATTERNS = new Set(['solid', 'stripes', 'hoops', 'band', 'sash', 'halves']);

export function normalizeKit(kit, fallback = {}) {
  const base = HEX.test(kit?.base) ? kit.base : (fallback.base || '#dddddd');
  const accent = HEX.test(kit?.accent) ? kit.accent : (fallback.accent || '#333333');
  return {
    pattern: PATTERNS.has(kit?.pattern) ? kit.pattern : 'solid',
    base,
    accent,
    sleeves: HEX.test(kit?.sleeves) ? kit.sleeves : base,
    shorts: HEX.test(kit?.shorts) ? kit.shorts : accent,
    socks: HEX.test(kit?.socks) ? kit.socks : base,
    stripes: Math.max(0, Math.min(9, Number(kit?.stripes) || 0)),
    sashDir: kit?.sashDir === -1 ? -1 : 1,
    // equipación real (texturas del juego): diseño plano y colores de vivos y dorsal
    ...(ART.test(kit?.art || '') ? { art: kit.art } : {}),
    ...(ART.test(kit?.artFront || '') ? { artFront: kit.artFront } : {}),
    ...Object.fromEntries(['shortsTrim', 'sockBand', 'numColor', 'numOutline', 'nameColor'].filter(k => HEX.test(kit?.[k])).map(k => [k, kit[k]])),
  };
}

export function normalizeAppearance(ap) {
  const out = { ...DEFAULT_APPEARANCE };
  if (!ap) return { ...out, generic: true };
  for (const key of ['skin', 'hair', 'bc']) if (HEX.test(ap[key])) out[key] = ap[key];
  if (['normal', 'mohawk', 'afro', 'dreads', 'braids'].includes(ap.hs)) out.hs = ap.hs;
  if (Number.isInteger(ap.hl)) out.hl = Math.max(0, Math.min(4, ap.hl));
  if (['none', 'stubble', 'goatee', 'beard', 'full'].includes(ap.beard)) out.beard = ap.beard;
  out.must = ap.must ? 1 : 0;
  out.bt = Math.max(0, Math.min(3, Number(ap.bt) || 0));
  out.gloves = ap.gloves ? 1 : 0;
  out.ls = ap.ls ? 1 : 0;
  // contextura del editor (−7…+7): hombros, pecho, cintura, muslo, gemelo, brazo, largo de pierna
  if (Array.isArray(ap.body) && ap.body.length === 7) out.body = ap.body.map(v => Math.max(-7, Math.min(7, Number(v) || 0)));
  return out;
}

export function normalizePlayer(id, raw) {
  const st = raw?.st || {};
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    id: String(id),
    name: raw?.n || 'Jugador',
    shirt: raw?.sh || '',
    pos: num(raw?.pos, 12),
    alt: Array.isArray(raw?.alt) ? raw.alt.filter(n => Number.isInteger(n) && n > 0 && n < 13) : [],   // otros puestos que domina
    overall: num(raw?.ovr, 70),
    left: !!raw?.left,
    height: num(raw?.h, 180),
    weight: num(raw?.wt, 75),
    st: {
      pk: num(st.pk, 70), fin: num(st.fin, 70), kp: num(st.kp, 75), bc: num(st.bc, 70),
      gk: num(st.gk, 40), ref: num(st.ref, 40), cat: num(st.cat, 40), cov: num(st.cov, 40), jmp: num(st.jmp, 70),
    },
    ap: normalizeAppearance(raw?.ap),
  };
}

/** Índice listo para el juego. */
export function buildRoster(data) {
  const players = new Map();
  for (const [id, raw] of Object.entries(data?.players || {})) players.set(String(id), normalizePlayer(id, raw));
  const teams = [];
  for (const t of data?.teams || []) {
    const kickers = (t.kickers || []).map(String).filter(id => players.has(id));
    const keepers = (t.keepers || []).map(String).filter(id => players.has(id));
    if (kickers.length < 5 || !keepers.length) continue;
    const [c1 = '#dddddd', c2 = '#333333'] = t.colors || [];
    teams.push({
      id: String(t.id),
      name: t.name || 'Equipo',
      abbr: t.abbr || String(t.name || 'EQU').slice(0, 3).toUpperCase(),
      national: !!t.national,
      league: String(t.league || ''),
      country: String(t.country || ''),   // código FIFA (ARG, BRA, ENG…); '' = sin país
      div: t.div === 2 ? 2 : 1,            // 1 = primera división, 2 = ascenso
      conf: t.conf || null,                // confederación (sólo selecciones)
      colors: [c1, c2],
      kits: {
        home: normalizeKit(t.kits?.home, { base: c1, accent: c2 }),
        away: normalizeKit(t.kits?.away, { base: c2, accent: c1 }),
        gk: normalizeKit(t.kits?.gk, { base: '#2b2b2b', accent: '#e5e5e5' }),
        gk2: t.kits?.gk2 ? normalizeKit(t.kits.gk2, { base: '#f2c200', accent: '#111111' }) : null, // alternativo del arquero
      },
      kickers,
      keepers,
      // once titular guardado (10 de campo + arquero), pateador designado y plantel completo
      xi: (t.xi || []).map(String).filter(id => players.has(id)),
      // formación original de la base: once lugares [puesto, x, y] y quién ocupa cada uno
      form: Array.isArray(t.form) && t.form.length === 11 ? t.form : null,
      formXi: (t.formXi || []).map(id => (id && players.has(String(id)) ? String(id) : null)),
      pk: t.pk && players.has(String(t.pk)) ? String(t.pk) : null,
      squadIds: (t.squadIds || []).map(String).filter(id => players.has(id)),
      squadSize: Number(t.squad) || null, // jugadores en el plantel actual de la base
      numbers: Object.fromEntries(Object.entries(t.numbers || {}).filter(([, n]) => Number.isInteger(n) && n > 0 && n < 100)),
    });
  }
  const byId = new Map(teams.map(t => [t.id, t]));
  return {
    teams,
    leagues: data?.leagues || [],
    team: (id) => byId.get(String(id)) || null,
    player: (id) => players.get(String(id)) || null,
  };
}

/** Equipos de demostración (sin red). */
export function demoData() {
  const mk = (id, n, skin, hair, beard, hs = 'normal', hl = 2) => [id, {
    n, sh: n.toUpperCase(), pos: id.endsWith('1') ? 0 : 11, ovr: 80, h: 180,
    st: { pk: 78, fin: 80, kp: 82, bc: 78, gk: id.endsWith('1') ? 82 : 40, ref: id.endsWith('1') ? 84 : 40, cat: 80, cov: 80, jmp: 75 },
    ap: { skin, hair, hs, hl, beard, must: beard === 'none' ? 0 : 1, bc: hair, bt: 2 },
  }];
  const home = [mk('d101', 'Arquero Celeste', '#e0b392', '#3a322e', 'none'), mk('d102', 'Rulo', '#c19572', '#2f282f', 'beard'), mk('d103', 'Pibe', '#fed1b3', '#7e755c', 'none', 'normal', 1), mk('d104', 'Tano', '#e0b392', '#4f4331', 'stubble'), mk('d105', 'Negro', '#845d41', '#2f282f', 'goatee', 'afro', 3), mk('d106', 'Pelado', '#c19572', '#2f282f', 'full', 'normal', 0), mk('d107', 'Melena', '#e0b392', '#533927', 'none', 'normal', 4)];
  const away = [mk('d201', 'Arquero Rojo', '#a37658', '#2f282f', 'goatee'), mk('d202', 'Flaco', '#fed1b3', '#c6b497', 'none'), mk('d203', 'Turco', '#c19572', '#2f282f', 'full'), mk('d204', 'Rasta', '#64432c', '#2f282f', 'none', 'dreads', 4), mk('d205', 'Colo', '#fed1b3', '#8b4523', 'beard'), mk('d206', 'Chino', '#e0b392', '#2f282f', 'none', 'normal', 1)];
  return {
    schemaVersion: 1,
    teams: [
      { id: 'demo-a', name: 'Celestes FC', abbr: 'CEL', colors: ['#8ec5ff', '#ffffff'], kits: { home: { pattern: 'stripes', base: '#ffffff', accent: '#8ec5ff', stripes: 4, shorts: '#18213b', socks: '#ffffff' }, gk: { pattern: 'solid', base: '#2bb673', accent: '#111111' } }, kickers: home.slice(1).map(p => p[0]), keepers: [home[0][0]] },
      { id: 'demo-b', name: 'Rojos United', abbr: 'ROJ', colors: ['#d1202f', '#ffffff'], kits: { home: { pattern: 'sash', base: '#ffffff', accent: '#d1202f', shorts: '#111111', socks: '#ffffff', sashDir: 1 }, gk: { pattern: 'solid', base: '#f2c200', accent: '#111111' } }, kickers: away.slice(1).map(p => p[0]), keepers: [away[0][0]] },
    ],
    players: Object.fromEntries([...home, ...away]),
  };
}

export async function loadRoster(fetchImpl = globalThis.fetch) {
  try {
    const res = await fetchImpl(DATA_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const roster = buildRoster(await res.json());
    if (roster.teams.length >= 2) return { roster, demo: false };
  } catch (error) {
    console.warn('[Tanda Final] No se pudo cargar la base; se usan equipos de demostración.', error);
  }
  return { roster: buildRoster(demoData()), demo: true };
}
