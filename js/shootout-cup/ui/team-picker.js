/**
 * Selector de equipos (modal), con el mismo recorrido que la base de datos: ligas → equipos, buscador y, para las
 * selecciones, confederaciones. Sirve para elegir tu equipo, el rival o el equipo de una competición.
 *
 * picker.open({ title, selectedId, blockedId, blockedLabel, filter, intro, onSelect })
 *   filter(team) → limita los equipos (los admitidos en un torneo); si queda un solo grupo se entra directo
 *   blockedId    → equipo no elegible (el que ya está del otro lado)
 *   intro        → nodo que se muestra arriba (presentación de la competición)
 */
import { drawKitSwatch } from '../render/kit.js';
import { teamRating } from '../modes/competitions.js';
import { crestUrl, leagueUrl, searchTeams, teamDisplayName, teamGroups } from './team-categories.js';
import { createModal } from './modal.js';

const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };

/** Escudo del equipo; si la imagen faltara, su camiseta. */
export function crestImage(team, size = 64) {
  const img = el('img', 'sc-crest');
  Object.assign(img, { src: crestUrl(team.id), alt: '', width: size, height: size, loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', () => {
    const c = el('canvas', 'sc-crest');
    c.width = c.height = 64;
    c.setAttribute('aria-hidden', 'true');
    drawKitSwatch(c.getContext('2d'), team.kits.home, 64, 64);
    img.replaceWith(c);
  }, { once: true });
  return img;
}

export function createTeamPicker({ root, roster }) {
  const $ = (sel) => root.querySelector(sel);
  const title = $('[data-picker-title]'), search = $('[data-picker-search]'), tabs = $('[data-picker-tabs]'), crumb = $('[data-picker-crumb]');
  const grid = $('[data-picker-grid]'), empty = $('[data-picker-empty]'), hint = $('[data-picker-hint]'), introBox = $('[data-picker-intro]');
  let state = null;
  const modal = createModal(root, { onClose: () => { state = null; introBox.replaceChildren(); } });

  const kinds = () => [['clubs', 'Clubes'], ['national', 'Selecciones']].map(([id, label]) => ({ id, label, groups: state.groups.filter(g => g.national === (id === 'national')) })).filter(k => k.groups.length);
  const current = () => state.groups.find(g => g.id === state.group);

  function teamTile(team, meta) {
    const b = el('button', 'sc-team-tile'), blocked = team.id === state.blockedId, selected = team.id === state.selectedId, name = teamDisplayName(team.name);
    b.type = 'button';
    b.dataset.id = team.id;
    b.classList.toggle('is-selected', selected);
    b.classList.toggle('is-blocked', blocked);
    b.disabled = blocked;
    b.setAttribute('aria-pressed', String(selected));
    b.append(crestImage(team), el('strong', '', name), el('small', '', blocked ? state.blockedLabel : meta || `★ ${teamRating(roster, team).toFixed(0)}`));
    return b;
  }
  function leagueTile(g) {
    const b = el('button', 'sc-league-tile');
    b.type = 'button';
    b.dataset.group = g.id;
    b.classList.toggle('is-selected', g.teams.some(t => t.id === state.selectedId));
    const img = el('img');
    Object.assign(img, { src: leagueUrl(g.id), alt: '', width: 72, height: 72, loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => { img.src = leagueUrl('default'); }, { once: true });
    const text = el('span');
    text.append(el('strong', '', g.label), el('small', '', `${g.teams.length} equipos`));
    b.append(img, text);
    return b;
  }

  function render() {
    const q = state.query.trim(), k = kinds(), group = q ? null : current();
    if (!k.some(x => x.id === state.kind)) state.kind = k[0]?.id;
    tabs.hidden = !!q || !!group || k.length < 2;
    tabs.replaceChildren(...k.map(x => {
      const b = el('button', 'sc-cup-tab', x.label);
      b.type = 'button';
      b.dataset.kind = x.id;
      b.setAttribute('aria-pressed', String(x.id === state.kind));
      return b;
    }));
    crumb.hidden = !group || state.groups.length < 2;
    if (!crumb.hidden) { crumb.querySelector('strong').textContent = group.label; crumb.querySelector('b').textContent = group.national ? 'Todas las regiones' : 'Todas las ligas'; }
    let items;
    if (q) items = searchTeams(state.groups, q).map(r => teamTile(r.team, r.group.label));
    else if (group) items = group.teams.map(t => teamTile(t));
    else items = (k.find(x => x.id === state.kind)?.groups || []).map(leagueTile);
    hint.textContent = q && items.length ? `${items.length} ${items.length === 1 ? 'resultado' : 'resultados'}` : '';
    grid.classList.toggle('is-leagues', !q && !group);
    grid.replaceChildren(...items);
    grid.hidden = !items.length;
    empty.hidden = items.length > 0;
  }
  function enter(id) {
    state.group = id;
    render();
    grid.scrollTop = 0;
    (grid.querySelector('.is-selected') || grid.querySelector('button:not([disabled])'))?.focus({ preventScroll: true });
  }

  // Navegación con flechas dentro de la grilla.
  grid.addEventListener('keydown', (e) => {
    const all = [...grid.children], i = all.indexOf(document.activeElement);
    if (i < 0) return;
    const wrap = all.findIndex(t => t.offsetTop !== all[0].offsetTop), cols = wrap === -1 ? all.length : wrap, rtl = getComputedStyle(grid).direction === 'rtl' ? -1 : 1;
    const step = { ArrowRight: rtl, ArrowLeft: -rtl, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (!step) return;
    e.preventDefault();
    let j = i + step;
    while (all[j]?.disabled) j += Math.sign(step);
    all[Math.max(0, Math.min(all.length - 1, j))]?.focus();
  });
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled || !state) return;
    if (b.dataset.group) { enter(b.dataset.group); return; }
    const { onSelect } = state, { id } = b.dataset;
    modal.close();
    onSelect?.(id);
  });
  tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-kind]'); if (b) { state.kind = b.dataset.kind; render(); grid.scrollTop = 0; tabs.querySelector('[aria-pressed="true"]')?.focus(); } });
  crumb.querySelector('button').addEventListener('click', () => { const from = state.group; state.group = null; render(); grid.querySelector(`[data-group="${from}"]`)?.focus(); });
  search.addEventListener('input', () => { state.query = search.value; render(); });
  search.addEventListener('keydown', (e) => {
    const first = () => grid.querySelector('button:not([disabled])');
    if (e.key === 'ArrowDown') { e.preventDefault(); first()?.focus(); }
    if (e.key === 'Enter') { e.preventDefault(); if (state.query.trim()) first()?.click(); }
  });

  return {
    get isOpen() { return modal.isOpen; },
    open({ title: heading = 'Elegí un equipo', selectedId = null, blockedId = null, blockedLabel = 'Ya elegido', filter, intro = null, onSelect } = {}) {
      const groups = teamGroups(roster, filter), own = groups.find(g => g.teams.some(t => t.id === selectedId));
      state = { groups, kind: own?.national ? 'national' : own ? 'clubs' : null, group: groups.length === 1 ? groups[0].id : own?.id || null, query: '', selectedId, blockedId, blockedLabel, onSelect };
      title.textContent = heading;
      search.value = '';
      introBox.replaceChildren(...(intro ? [intro] : []));
      render();
      modal.open(window.matchMedia('(pointer: coarse)').matches ? null : search);
      grid.scrollTop = 0;
      requestAnimationFrame(() => grid.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' }));
    },
    close: () => modal.close(),
  };
}
