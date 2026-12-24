/**
 * Descripción visual («look») de un futbolista para el motor cartoon 2D.
 *
 * Una sola forma para todas las fuentes (caras escaneadas y caras del editor): la arma
 * Herramientas/Generadores/penales_apariencia.py. Mientras un jugador no tenga `look`
 * propio, `lookFromAppearance` lo deduce de la apariencia actual (`player.ap`), así todos los
 * jugadores se pueden dibujar igual.
 */
const HEX = /^#[0-9a-f]{6}$/i;
const KINDS = ['bald', 'buzz', 'short', 'medium', 'long', 'mohawk', 'curly', 'afro', 'dreads', 'braids'];
const BEARDS = ['none', 'stubble', 'goatee', 'chin', 'strap', 'full'];
const clamp = (v, a, b, d) => (Number.isFinite(Number(v)) ? Math.max(a, Math.min(b, Number(v))) : d);
const hex = (v, d) => (HEX.test(v) ? v : d);

export const DEFAULT_LOOK = Object.freeze({
  src: 'generic', skin: '#c19572', hair: '#2f2620', beardColor: '#2a221c', brow: '#2a221c', eyes: '#4b3a2a',
  head: { jaw: 0.5 },
  hairStyle: { kind: 'short', top: 0.28, sides: 1, back: 1, fringe: 'up', part: 0, recede: 0, bun: false, tail: false, band: false, shaggy: false, curly: false },
  brows: { thick: 1, shape: 1 },
  beard: { kind: 'none', must: 0, density: 0 },
  body: { h: 180, build: 0, shoulders: 0 },
});

export function normalizeLook(raw) {
  const d = DEFAULT_LOOK;
  if (!raw || typeof raw !== 'object') return { ...d, generic: true };
  const hs = raw.hairStyle || {};
  const bd = raw.beard || {};
  const hair = hex(raw.hair, d.hair);
  return {
    src: raw.src || 'generic',
    skin: hex(raw.skin, d.skin),
    hair,
    beardColor: hex(raw.beardColor, hair),
    brow: hex(raw.brow, hair),
    eyes: hex(raw.eyes, d.eyes),
    head: { jaw: clamp(raw.head?.jaw, 0, 1, 0.5) },
    hairStyle: {
      kind: KINDS.includes(hs.kind) ? hs.kind : 'short',
      top: clamp(hs.top, 0, 1, 0.28),
      sides: Math.round(clamp(hs.sides, 0, 3, 1)),
      back: Math.round(clamp(hs.back, 0, 3, 1)),
      fringe: ['none', 'up', 'down', 'back', 'side'].includes(hs.fringe) ? hs.fringe : 'up',
      part: Math.sign(Number(hs.part) || 0),
      recede: Math.round(clamp(hs.recede, 0, 2, 0)),
      bun: !!hs.bun, tail: !!hs.tail, band: !!hs.band, shaggy: !!hs.shaggy, curly: !!hs.curly,
    },
    brows: { thick: Math.round(clamp(raw.brows?.thick, 0, 2, 1)), shape: Math.round(clamp(raw.brows?.shape, 0, 2, 1)) },
    beard: { kind: BEARDS.includes(bd.kind) ? bd.kind : 'none', must: Math.round(clamp(bd.must, 0, 2, 0)), density: clamp(bd.density, 0, 1, 0.6) },
    body: { h: clamp(raw.body?.h, 150, 210, 180), build: clamp(raw.body?.build, -1, 1, 0), shoulders: clamp(raw.body?.shoulders, -1, 1, 0) },
  };
}

/** Aproximación desde la apariencia actual del juego (render/appearance.js) para jugadores sin `look`. */
export function lookFromAppearance(ap, height = 180) {
  const a = ap || {};
  const kindByLen = ['buzz', 'short', 'short', 'medium', 'long'];
  let kind = kindByLen[a.hl ?? 2] || 'short';
  if (a.hs === 'afro') kind = 'afro';
  else if (a.hs === 'dreads') kind = 'dreads';
  else if (a.hs === 'braids') kind = 'braids';
  else if (a.hs === 'mohawk') kind = 'mohawk';
  const beard = { none: 'none', stubble: 'stubble', goatee: 'goatee', beard: 'full', full: 'full' }[a.beard] || 'none';
  return normalizeLook({
    src: 'appearance', skin: a.skin, hair: a.hair, beardColor: a.bc || a.hair, brow: a.hair,
    hairStyle: { kind, top: [0.04, 0.14, 0.28, 0.42, 0.5][a.hl ?? 2], sides: a.hl === 0 ? 3 : 1, back: [0, 0, 1, 2, 3][a.hl ?? 2] },
    beard: { kind: beard, must: a.must ? 1 : 0, density: [0.35, 0.55, 0.8, 1][a.bt ?? 1] },
    body: { h: height },
  });
}

/** El look de un jugador (propio si existe, deducido si no), memorizado en el objeto. */
export function lookOf(player) {
  if (!player) return normalizeLook(null);
  if (!player.__look) player.__look = player.look ? normalizeLook(player.look) : lookFromAppearance(player.ap, player.height);
  return player.__look;
}

/** Tono más oscuro/claro (k ∈ [-1, 1]). */
export function shade(hexc, k) {
  const n = parseInt(String(hexc).slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
