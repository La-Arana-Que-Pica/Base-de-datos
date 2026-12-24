/**
 * Camisetas del partido (modal): los dos equipos a la vista, el del usuario a la izquierda y el rival a la derecha,
 * con sus juegos de campo y de arquero. Abre con una combinación que contrasta (core/kits.js); confirmar arranca el partido.
 *
 * prematch.open({ homeId, awayId, tags, lineups, okLabel, onEdit(side), onStart(extra) })
 *   extra = { kits: { home, away, homeGk, awayGk } } para sumar a la configuración del partido
 */
import { KIT_CLASH, autoKits, fieldKits, keeperKits, kitContrast } from '../core/kits.js';
import { keeperOf, resolveLineup } from '../core/lineup.js';
import { crestImage } from './team-picker.js';
import { teamDisplayName } from './team-categories.js';
import { figureInto } from './player-art.js';
import { createModal } from './modal.js';

const NAMES = { home: 'Titular', away: 'Suplente', gk: 'Arquero 1', gk2: 'Arquero 2' };
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };
const canvas = (w, h) => { const c = el('canvas'); c.width = w; c.height = h; c.setAttribute('aria-hidden', 'true'); return c; };

export function createPrematch({ root, roster, characters = null }) {
  root.innerHTML = `<div class="sc-modal-sheet sc-pm-sheet">
    <header class="sc-modal-head"><h2 id="sc-pm-title">Elegí las camisetas</h2><button type="button" class="sc-modal-close" data-close aria-label="Cerrar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 4.6 12 10.2l5.6-5.6 1.8 1.8-5.6 5.6 5.6 5.6-1.8 1.8-5.6-5.6-5.6 5.6-1.8-1.8 5.6-5.6-5.6-5.6Z"/></svg></button></header>
    <div class="sc-pm-body"><section class="sc-pm-team" data-side="home"></section><span class="sc-vs" aria-hidden="true">VS</span><section class="sc-pm-team" data-side="away"></section></div>
    <div class="sc-pm-foot"><p class="sc-pm-contrast" role="status"></p><button type="button" class="sc-btn is-green is-xl" data-pm-start><span class="sc-btn-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.4-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg></span><span class="sc-btn-label">Jugar</span></button></div>
  </div>`;
  const modal = createModal(root, { onClose: () => { state = null; } });
  let state = null;           // { home, away, kits, lineups, tags, onEdit, onStart }

  function people(side) {
    const team = state[side], order = resolveLineup(team, roster, state.lineups?.[side]);
    return { field: roster.player(order.find(id => roster.player(id)?.pos !== 0)), keeper: roster.player(keeperOf(order, roster)) };
  }

  /** Muestra grande con el pateador y, al lado, el arquero: se ve el conjunto del equipo. */
  function renderStage(side) {
    const team = state[side], who = people(side), box = root.querySelector(`[data-side="${side}"] .sc-pm-stage`), a = canvas(200, 270), b = canvas(150, 202);
    box.style.setProperty('--team', team.kits[state.kits[side]].base);
    box.replaceChildren(b, a);
    if (who.field) figureInto(a, characters, team, who.field, team.kits[state.kits[side]]);
    if (who.keeper) figureInto(b, characters, team, who.keeper, team.kits[state.kits[`${side}Gk`]]);
  }

  function choices(side, slots, key, label) {
    const team = state[side], who = people(side), group = el('div', 'sc-pm-kits');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', label);
    for (const slot of slots) {
      const b = el('button', 'sc-pm-kit'), c = canvas(84, 112), p = slot.startsWith('gk') ? who.keeper : who.field;
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.slot = slot;
      b.append(c, el('span', '', NAMES[slot]));
      b.addEventListener('click', () => { state.kits[key] = slot; sync(side); });
      group.append(b);
      if (p) figureInto(c, characters, team, p, team.kits[slot]);
    }
    return group;
  }

  function renderTeam(side) {
    const team = state[side], box = root.querySelector(`[data-side="${side}"]`), head = el('div', 'sc-pm-name'), text = el('div');
    text.append(el('small', '', state.tags[side]), el('h3', '', teamDisplayName(team.name)));
    head.append(crestImage(team, 48), text);
    box.setAttribute('aria-label', teamDisplayName(team.name));
    const sets = el('div', 'sc-pm-sets');
    sets.append(choices(side, fieldKits(team), side, 'Camiseta'), choices(side, keeperKits(team), `${side}Gk`, 'Camiseta del arquero'));
    box.replaceChildren(head, el('div', 'sc-pm-stage'), sets);
    if (state.onEdit?.[side]) {
      const edit = el('button', 'sc-link-btn', 'Modificar el once y el orden');
      edit.type = 'button';
      edit.addEventListener('click', () => state.onEdit[side]());
      box.append(edit);
    }
  }

  function sync(side) {
    const box = root.querySelector(`[data-side="${side}"]`);
    for (const b of box.querySelectorAll('.sc-pm-kit')) b.setAttribute('aria-checked', String([state.kits[side], state.kits[`${side}Gk`]].includes(b.dataset.slot)));
    renderStage(side);
    const clash = kitContrast(state.home.kits[state.kits.home], state.away.kits[state.kits.away]) < KIT_CLASH, best = autoKits(state.home, state.away), note = root.querySelector('.sc-pm-contrast');
    const better = clash && (best.home !== state.kits.home || best.away !== state.kits.away);
    note.classList.toggle('is-clash', clash);
    note.replaceChildren(el('span', '', clash ? 'Se parecen mucho' : 'Buen contraste'));
    if (better) {
      const fix = el('button', 'sc-link-btn', 'Combinar automáticamente');
      fix.type = 'button';
      fix.addEventListener('click', () => { state.kits = best; sync('home'); sync('away'); root.querySelector('[data-pm-start]').focus(); });
      note.append(fix);
    }
  }
  function render() { for (const side of ['home', 'away']) renderTeam(side); for (const side of ['home', 'away']) sync(side); }

  root.querySelector('[data-pm-start]').addEventListener('click', () => { const { onStart, kits } = state; modal.close(); onStart({ kits: { ...kits } }); });

  return {
    get isOpen() { return modal.isOpen; },
    close: () => modal.close(),
    /** Vuelve a dibujar con otra alineación (después de «Modificar»). */
    setLineups(lineups) { if (state) { state.lineups = lineups; render(); } },
    open({ homeId, awayId, tags, lineups = null, onEdit = null, onStart }) {
      const home = roster.team(homeId), away = roster.team(awayId);
      if (!home || !away) { onStart({}); return; }
      state = { home, away, kits: autoKits(home, away), lineups, tags: tags || { home: 'Tu equipo', away: 'Rival' }, onEdit, onStart };
      render();
      modal.open(root.querySelector('[data-pm-start]'));
      root.querySelector('.sc-pm-body').scrollTop = 0;
    },
  };
}
