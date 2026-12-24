/**
 * Vista del cuadro eliminatorio y de la fase previa simulada (funcional, sin dependencias).
 *
 * renderBracket(el, state, roster, opts)  columnas por ronda; el equipo del usuario se
 *   destaca (borde dorado + «TU EQUIPO»), su próximo cruce y su camino hasta la final
 *   (contorno punteado); eliminados atenuados; resultados con el marcador de la tanda.
 * renderPre(el, state, roster)            tablas de grupos o de la fase de liga.
 */
import { crestUrl, teamDisplayName } from './team-categories.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function teamName(roster, id) {
  const t = roster.team(id);
  return t ? teamDisplayName(t.name) : '—';
}

function crest(roster, id) {
  if (!roster.team(id)) return '<span class="sc-bk-kit" aria-hidden="true"></span>';
  return `<img class="sc-crest" src="${crestUrl(id)}" alt="" width="20" height="20" loading="lazy" decoding="async">`;
}

/** Índices de cruce por los que pasaría el usuario desde su cruce actual hasta la final. */
function userPath(state) {
  const b = state.bracket;
  const me = state.userTeamId;
  let last = null;
  for (let r = 0; r < b.rounds.length; r += 1) {
    const i = b.rounds[r].findIndex(t => t.a === me || t.b === me);
    if (i === -1) continue;
    if (b.rounds[r][i].winner && b.rounds[r][i].winner !== me) return new Set(); // eliminado
    last = { r, i };
  }
  const path = new Set();
  if (last) for (let k = last.r; k < b.rounds.length; k += 1) path.add(`${k}-${last.i >> (k - last.r)}`);
  return path;
}

function scoreText(tie, side) {
  if (!tie.score) return '';
  return String(tie.score[side]);
}

function tieHtml(state, roster, r, i, path, nextKey) {
  const tie = state.bracket.rounds[r][i];
  const me = state.userTeamId;
  const isMine = tie.a === me || tie.b === me;
  const classes = ['sc-bk-tie'];
  if (isMine) classes.push('is-user');
  else if (path.has(`${r}-${i}`)) classes.push('is-path');
  if (`${r}-${i}` === nextKey) classes.push('is-next');
  if (tie.winner) classes.push('is-done');
  if (r === state.lastRound && tie.by && tie.by !== 'bye') classes.push('is-new');
  const sudden = tie.kicks && Math.max(tie.kicks.a.length, tie.kicks.b.length) > 5;
  const row = (side) => {
    const id = tie[side];
    const cls = ['sc-bk-team'];
    if (tie.winner && id) cls.push(tie.winner === id ? 'is-win' : 'is-out');
    if (id && id === me) cls.push('is-me');
    const label = id ? esc(teamName(roster, id)) : '<em>A definir</em>';
    return `<div class="${cls.join(' ')}">${crest(roster, id)}<span class="sc-bk-name" title="${id ? esc(teamName(roster, id)) : ''}">${label}</span>${id === me ? '<span class="sc-bk-me">TU EQUIPO</span>' : ''}<b class="sc-bk-score">${scoreText(tie, side)}</b></div>`;
  };
  const meta = tie.winner
    ? `${tie.by === 'user' ? 'Tu tanda' : 'Simulado'}${sudden ? ' · muerte súbita' : ''}`
    : (`${r}-${i}` === nextKey ? 'Próximo cruce' : '');
  return `<div class="${classes.join(' ')}" data-round="${r}" data-index="${i}">${row('a')}${row('b')}${meta ? `<small class="sc-bk-meta">${meta}</small>` : ''}</div>`;
}

export function renderBracket(el, state, roster, { nextKey = null } = {}) {
  const b = state.bracket;
  const path = userPath(state);
  const cols = b.rounds.map((round, r) => {
    const byes = r === 0 ? round.filter(t => t.bye).length : 0;
    const ties = round.map((t, i) => (t.bye ? '' : tieHtml(state, roster, r, i, path, nextKey))).join('');
    const note = byes ? `<p class="sc-bk-note">${byes} ${byes === 1 ? 'equipo pasa' : 'equipos pasan'} directo a la ronda siguiente</p>` : '';
    return `<section class="sc-bk-col${r === state.focusRound ? ' is-focus' : ''}" aria-label="${esc(state.stages[r])}"><h4 class="sc-bk-stage">${esc(state.stages[r])}</h4>${note}<div class="sc-bk-ties">${ties}</div></section>`;
  }).join('');
  el.innerHTML = `<div class="sc-bk" role="region" aria-label="Cuadro eliminatorio" tabindex="0">${cols}</div>`;
  // Enfocar la ronda actual (en celulares el cuadro se desplaza en horizontal).
  const focus = el.querySelector('.sc-bk-col.is-focus');
  const scroller = el.querySelector('.sc-bk');
  if (focus && scroller) {
    // Sólo se desplaza si la ronda actual no se ve entera (así no se corta la primera columna).
    const right = focus.offsetLeft + focus.offsetWidth;
    if (right > scroller.clientWidth) scroller.scrollLeft = Math.max(0, Math.min(focus.offsetLeft - 12, right - scroller.clientWidth + 12));
  }
}

const DRAW_TEXT = {
  seeded: 'Sorteo con cabezas de serie: los favoritos se reparten por el cuadro y casi siempre empiezan contra rivales de menor nivel.',
  fixed: 'Cuadro fijo por ranking: los mejores entran más tarde y los cruces salen de la clasificación, sin sorteo.',
  open: 'Sorteo abierto, sin cabezas de serie: cualquiera puede cruzarse con cualquiera desde la primera ronda.',
  'division-pots': 'Primera ronda por bombos (primera división contra ascenso cuando hay) y sorteo abierto después.',
};

function tableHtml(state, roster, rows, { qualify = 2, third = false, zones = null } = {}) {
  const me = state.userTeamId;
  const body = rows.map((row, k) => {
    const pos = k + 1;
    const cls = [];
    if (zones) cls.push(pos <= zones.direct ? 'is-q' : pos <= zones.playoff ? 'is-po' : 'is-out');
    else if (pos <= qualify) cls.push('is-q');
    else if (third && pos === qualify + 1) cls.push('is-po');
    if (row.id === me) cls.push('is-me');
    const dg = row.gf - row.gc;
    return `<tr class="${cls.join(' ')}"><td class="sc-tb-pos">${pos}</td><td class="sc-tb-team">${crest(roster, row.id)}<span>${esc(teamName(roster, row.id))}</span></td><td>${row.pj}</td><td class="sc-tb-hide">${row.g}-${row.e}-${row.p}</td><td>${dg > 0 ? '+' : ''}${dg}</td><td class="sc-tb-pts">${row.pts}</td></tr>`;
  }).join('');
  return `<table class="sc-tb"><thead><tr><th>#</th><th>Equipo</th><th title="Partidos jugados">PJ</th><th class="sc-tb-hide" title="Ganados-empatados-perdidos">G-E-P</th><th title="Diferencia de gol">DG</th><th>Pts</th></tr></thead><tbody>${body}</tbody></table>`;
}

export function renderPre(el, state, roster) {
  const pre = state.pre;
  if (!pre || pre.type === 'none') {
    const d = pre?.divisions;
    if (pre?.note) { el.innerHTML = `<div class="sc-panel sc-pre-none"><h3>${esc(pre.title || 'Sin fase previa')}</h3><p>${esc(pre.note)}</p></div>`; return; }
    const byeText = pre?.draw === 'open' || pre?.draw === 'division-pots'
      ? `Hay ${pre.byes} pases directos a la segunda ronda, sorteados (así el cuadro no necesita equipos inventados).`
      : `Los ${pre?.byes} mejor ubicados tienen pase directo a la segunda ronda (así el cuadro no necesita equipos inventados).`;
    el.innerHTML = `<div class="sc-panel sc-pre-none"><h3>Sin fase previa</h3><p>Todos los clubes del país que hay en la base entran directo al cuadro${d ? `: ${d.primera} de primera división y ${d.ascenso} del ascenso` : ''}.</p>${pre?.byes ? `<p>${byeText}</p>` : ''}${pre?.draw ? `<p>${DRAW_TEXT[pre.draw] || ''}</p>` : ''}</div>`;
    return;
  }
  if (pre.type === 'groups') {
    const po = pre.legendPo || (pre.thirds?.length ? 'Mejor tercero (clasifica)' : '');
    const legend = `<p class="sc-tb-legend"><span class="is-q">${esc(pre.legendQ || 'Clasifica')}</span>${po ? `<span class="is-po">${esc(po)}</span>` : ''}<span class="is-me">Tu equipo</span></p>`;
    const extra = pre.extra?.ids?.length ? `<section class="sc-panel sc-pre-extra"><h4>${esc(pre.extra.title)}</h4><ul>${pre.extra.ids.map(id => `<li>${crest(roster, id)}<span>${esc(teamName(roster, id))}</span></li>`).join('')}</ul></section>` : '';
    const groups = pre.groups.map(g => `<section class="sc-panel sc-group${g.table.some(r => r.id === state.userTeamId) ? ' is-mine' : ''}"><h4>${esc(g.name)}</h4>${tableHtml(state, roster, g.table, { qualify: g.qualify, third: !!g.third })}</section>`).join('');
    el.innerHTML = `${legend}<div class="sc-groups">${groups}</div>${extra}<p class="sc-pre-note">Partidos simulados según la calidad de cada equipo. Sólo las eliminatorias se definen por penales.</p>`;
    return;
  }
  if (pre.type === 'league') {
    el.innerHTML = `<p class="sc-tb-legend"><span class="is-q">1-${pre.zones.direct}: octavos</span><span class="is-po">${pre.zones.direct + 1}-${pre.zones.playoff}: play-offs</span><span class="is-out">${pre.zones.playoff + 1}-${pre.table.length}: eliminados</span><span class="is-me">Tu equipo</span></p><section class="sc-panel sc-league">${tableHtml(state, roster, pre.table, { zones: pre.zones })}</section><p class="sc-pre-note">${pre.matchesPerTeam || 8} partidos por equipo, simulados según la calidad de cada club.</p>`;
  }
}
