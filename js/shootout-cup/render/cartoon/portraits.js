/**
 * Retratos de historieta preparados de antemano (Herramientas/Generadores/penales_retratos.py
 * --sprites): una imagen por equipo en assets/penales/retratos/<equipo>.webp, fila = jugador,
 * columnas = frente y espalda, más index.json con la geometría del encuadre.
 *
 * Se cargan sólo los equipos del partido (en segundo plano: el juego no espera). Mientras un
 * retrato no está listo —o si no existe— se dibuja la cabeza cartoon simple (head.js).
 */
const BASE = '/assets/penales/retratos/';
let indexPromise = null;
let index = null;
const sheets = new Map();          // teamId → { img, rows } | Promise
const byPlayer = new Map();        // playerId → { img, row }

function loadIndex(fetchImpl = globalThis.fetch?.bind(globalThis)) {
  if (!indexPromise) {
    indexPromise = (fetchImpl ? fetchImpl(`${BASE}index.json`, { cache: 'no-cache' }) : Promise.reject(new Error('sin fetch')))
      .then(r => (r.ok ? r.json() : null))
      .then((d) => { index = d && d.teams ? d : null; return index; })
      .catch(() => null);
  }
  return indexPromise;
}

async function decode(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode();
  return img;
}

/** Precarga los retratos de esos equipos. No bloquea: devuelve una promesa que nunca falla. */
export async function preloadTeams(teamIds) {
  const idx = await loadIndex();
  if (!idx) return 0;
  let n = 0;
  await Promise.all(teamIds.filter(Boolean).map(async (id) => {
    const meta = idx.teams[id];
    if (!meta || sheets.has(id)) return;
    const job = decode(`${BASE}${id}.webp?v=${idx.version}`).then((img) => {
      const entry = { img, rows: meta.rows };
      sheets.set(id, entry);
      for (const [pid, row] of Object.entries(meta.rows)) if (!byPlayer.has(pid)) byPlayer.set(pid, { img, row });
      n += 1;
    }).catch(() => { sheets.delete(id); });
    sheets.set(id, job);
    await job;
  }));
  return n;
}

/** Retrato listo del jugador (o null). view: 'front' | 'back'. */
export function portraitFor(playerId, view) {
  const p = byPlayer.get(String(playerId));
  if (!p || !index) return null;
  const c = index.cell;
  return { img: p.img, sx: view === 'back' ? c : 0, sy: p.row * c, size: c, span: index.span, offsetY: index.offsetY };
}
