/**
 * Once titular y orden de los penales (modal). Se arma una vez por competición y vale para todos sus partidos.
 *
 * La cancha muestra la formación original del equipo; al tocar un lugar aparecen sólo los que juegan en ese puesto.
 * «Selección automática» resuelve todo en un toque; las reglas (puestos, planteles cortos, rotación) viven en core/lineup.js.
 *
 * editor.open({ teamId, lineup, title, okLabel, onDone(lineup) })
 */
import { FIRST_KICKERS, autoLineup, normalizeLineup, placePlayer, slotCandidates, slotsOf, squadOf } from '../core/lineup.js';
import { penaltyRating } from '../core/penalty-rating.js';
import { crestImage } from './team-picker.js';
import { teamDisplayName } from './team-categories.js';
import { portraitInto } from './player-art.js';
import { createModal } from './modal.js';

const POS = ['POR', 'CT', 'LI', 'LD', 'MCD', 'MC', 'MI', 'MD', 'MP', 'EI', 'ED', 'SD', 'DC'];   // las siglas de la base del sitio
export const posLabel = (pos) => POS[pos] || '—';
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };
const button = (className, text) => Object.assign(el('button', className, text), { type: 'button' });
const shortName = (name) => { const w = String(name).split(' '); return w.length > 1 && name.length > 11 ? w[w.length - 1] : name; };

export function createLineupEditor({ root, roster, characters }) {
  root.innerHTML = `<div class="sc-modal-sheet sc-lu-sheet">
    <header class="sc-modal-head"><div class="sc-lu-team" data-lu-team></div><button type="button" class="sc-modal-close" data-close aria-label="Cerrar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 4.6 12 10.2l5.6-5.6 1.8 1.8-5.6 5.6 5.6 5.6-1.8 1.8-5.6-5.6-5.6 5.6-1.8-1.8 5.6-5.6-5.6-5.6Z"/></svg></button></header>
    <div class="sc-lu-body">
      <div class="sc-lu-pitch" data-lu-pitch role="group" aria-label="Once titular"></div>
      <div class="sc-lu-side" data-lu-side></div>
    </div>
    <div class="sc-modal-actions sc-lu-actions">
      <button type="button" class="sc-btn is-orange is-compact" data-lu-auto><span class="sc-btn-label">Selección automática</span></button>
      <button type="button" class="sc-btn is-green is-compact" data-lu-ok><span class="sc-btn-label"></span></button>
    </div>
  </div>`;
  const $ = (s) => root.querySelector(s), pitch = $('[data-lu-pitch]'), side = $('[data-lu-side]'), live = el('p', 'tf-visually-hidden');
  live.setAttribute('role', 'status');
  $('.sc-lu-sheet').append(live);
  const modal = createModal(root, { onClose: () => { state = null; } });
  let state = null;          // { team, lineup, slot, onDone }

  const player = (id) => roster.player(id);
  function face(p, size = 72) {
    const c = el('canvas');
    c.width = c.height = size;
    c.setAttribute('aria-hidden', 'true');
    portraitInto(c, characters, state.team, p, p.pos === 0 ? state.team.kits.gk : state.team.kits.home);
    return c;
  }
  const turnOf = (id) => state.lineup.order.indexOf(id) + 1;

  function renderPitch() {
    pitch.replaceChildren(...slotsOf(state.team).map(({ index, pos, x, y }) => {
      const id = state.lineup.xi[index], p = id && player(id), b = button('sc-lu-slot');
      b.style.setProperty('--x', `${8 + Math.max(0, Math.min(104, y)) / 104 * 84}%`);
      b.style.setProperty('--y', `${8 + Math.max(0, Math.min(43, x) - 3) / 40 * 74}%`);
      b.setAttribute('aria-pressed', String(state.slot === index));
      b.setAttribute('aria-label', `${posLabel(pos)}: ${p ? p.name : 'Sin jugador'}`);
      b.classList.toggle('is-first', !!p && turnOf(id) <= FIRST_KICKERS);
      if (p) b.append(face(p), el('span', 'sc-lu-turn', String(turnOf(id))));
      b.append(el('strong', '', p ? shortName(p.name) : '—'), el('small', '', posLabel(pos)));
      b.addEventListener('click', () => { state.slot = state.slot === index ? null : index; render(); if (state.slot != null) side.querySelector('[aria-pressed="true"], .sc-lu-pick')?.focus({ preventScroll: true }); else pitch.children[index].focus(); });
      return b;
    }));
  }

  function renderPicks() {
    const { slot } = state, { pos } = slotsOf(state.team)[slot], now = state.lineup.xi[slot], head = el('div', 'sc-lu-head'), back = button('sc-lu-back', 'Ver el orden');
    head.append(el('h3', '', `¿Quién juega de ${posLabel(pos)}?`), back);
    back.addEventListener('click', () => { state.slot = null; render(); pitch.children[slot].focus(); });
    const list = el('div', 'sc-lu-picks');
    list.append(...slotCandidates(state.team, roster, slot).map((p) => {
      const b = button('sc-lu-pick'), at = state.lineup.xi.indexOf(p.id), text = el('span'), st = p.st;
      b.setAttribute('aria-pressed', String(p.id === now));
      text.append(el('strong', '', p.name), el('small', '', pos === 0 ? `Reflejos ${st.ref} · Atajada ${st.cat}` : `Penales ${penaltyRating(p)} · Potencia ${st.kp}`));
      b.append(face(p, 64), text, el('em', '', at >= 0 && p.id !== now ? `Ya juega: ${posLabel(slotsOf(state.team)[at].pos)}` : posLabel(p.pos)), el('b', '', String(p.overall)));
      b.addEventListener('click', () => {
        state.lineup = placePlayer(state.team, roster, state.lineup, slot, p.id);
        state.slot = null;
        render();
        pitch.children[slot].focus({ preventScroll: true });
      });
      return b;
    }));
    side.replaceChildren(head, list);
  }

  function move(from, to) {
    const { order } = state.lineup;
    if (to < 0 || to >= order.length || from === to) return;
    order.splice(to, 0, order.splice(from, 1)[0]);
    render();
    live.textContent = `${player(order[to]).name}: penal ${to + 1}`;
  }

  function renderOrder() {
    const head = el('div', 'sc-lu-head'), ol = el('ol', 'sc-lu-order');
    head.append(el('h3', '', 'Orden de los penales'), el('small', '', 'Arrastrá para cambiarlo'));
    state.lineup.order.forEach((id, i) => {
      const p = player(id), li = el('li'), text = el('span', 'sc-lu-name'), grip = el('i', 'sc-lu-grip');
      li.dataset.i = i;
      if (i === FIRST_KICKERS) li.dataset.label = 'Muerte súbita';
      grip.setAttribute('aria-hidden', 'true');
      text.append(el('strong', '', p.name), el('small', '', `${posLabel(p.pos)} · Penales ${penaltyRating(p)}`));
      li.append(el('b', 'sc-lu-n', String(i + 1)), face(p, 56), text);
      for (const [d, label, path] of [[-1, 'Subir', 'M12 7l7 8H5Z'], [1, 'Bajar', 'M12 17 5 9h14Z']]) {
        const b = button('sc-lu-move');
        b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
        b.setAttribute('aria-label', `${label} a ${p.name}`);
        b.disabled = !state.lineup.order[i + d];
        b.addEventListener('click', () => { move(i, i + d); const row = side.querySelectorAll('.sc-lu-order > li')[i + d]; [...row.querySelectorAll('.sc-lu-move')][d < 0 ? 0 : 1].focus(); });
        li.append(b);
      }
      li.append(grip);
      ol.append(li);
    });
    ol.addEventListener('pointerdown', dragStart);
    side.replaceChildren(head, ol);
  }

  /** Arrastrar una fila (mouse, o el agarre con el dedo): las demás se corren y el orden cambia al soltar. */
  function dragStart(e) {
    const li = e.target.closest('li');
    if (!li || e.target.closest('button') || (e.pointerType !== 'mouse' && !e.target.closest('.sc-lu-grip')) || e.button) return;
    e.preventDefault();
    const ol = li.parentElement, rows = [...ol.children], from = Number(li.dataset.i), tops = rows.map(r => r.offsetTop + r.offsetHeight / 2), y0 = e.clientY, s0 = side.scrollTop;
    let to = from;
    li.classList.add('is-dragging');
    const onMove = (m) => {
      const dy = m.clientY - y0 + side.scrollTop - s0, y = tops[from] + dy;
      to = tops.reduce((best, t, i) => (Math.abs(t - y) < Math.abs(tops[best] - y) ? i : best), from);
      li.style.transform = `translateY(${dy}px)`;
      rows.forEach((r, i) => { if (r !== li) r.style.transform = i > from && i <= to ? `translateY(${tops[from] - tops[from + 1]}px)` : i < from && i >= to ? `translateY(${tops[from] - tops[from - 1]}px)` : ''; });
      const box = side.getBoundingClientRect();
      if (m.clientY > box.bottom - 30) side.scrollTop += 8; else if (m.clientY < box.top + 30) side.scrollTop -= 8;
    };
    const onEnd = (m) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (!state) return;
      const top = side.scrollTop;
      if (m.type === 'pointerup' && to !== from) move(from, to); else render();
      side.scrollTop = top;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  function render() {
    renderPitch();
    if (state.slot == null) renderOrder(); else renderPicks();
  }

  $('[data-lu-auto]').addEventListener('click', () => {
    state.lineup = autoLineup(state.team, roster);
    state.slot = null;
    render();
    live.textContent = 'Listo: el mejor once posible para una tanda.';
  });
  $('[data-lu-ok]').addEventListener('click', () => { const { onDone, lineup } = state; modal.close(); onDone(lineup); });

  return {
    get isOpen() { return modal.isOpen; },
    close: () => modal.close(),
    open({ teamId, lineup = null, title = 'Armá tu equipo', okLabel = 'Listo', onDone }) {
      const team = roster.team(teamId);
      if (!team || squadOf(team, roster).length < 2) { onDone(null); return; }
      state = { team, lineup: normalizeLineup(team, roster, lineup), slot: null, onDone };
      const text = el('div'), h = el('h2', '', title);
      h.id = 'sc-lu-title';
      text.append(h, el('p', '', teamDisplayName(team.name)));
      $('[data-lu-team]').replaceChildren(crestImage(team, 48), text);
      $('[data-lu-ok] .sc-btn-label').textContent = okLabel;
      render();
      modal.open($('[data-lu-ok]'));
      side.scrollTop = 0;
      pitch.parentElement.scrollTop = 0;
    },
  };
}
