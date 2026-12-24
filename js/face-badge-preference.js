/* A local display preference for listings; face authorship and filtering remain unchanged.
   Off by default. The player page always shows its own face origin, whatever this says. */
(function () {
  'use strict';
  const key = 'laqp.showFaceBadges';
  function readPreference() {
    try { return localStorage.getItem(key) === 'true'; }
    catch { return false; }
  }
  let visible = readPreference();
  let control;
  let legend;
  let scheduled = false;
  function apply() {
    document.documentElement.dataset.faceBadges = visible ? 'visible' : 'hidden';
    if (control) control.querySelector('input').checked = visible;
    if (legend) legend.hidden = !visible;
  }
  const text = (name, fallback) => {
    const value = typeof window.t === 'function' ? window.t(name) : '';
    return value && value !== name ? value : fallback;
  };
  function renderLegend() {
    const faces = window.LAQPEditedFaces;
    if (!faces?.icon) return '';
    const items = ['laqp', 'generated', 'scanned', 'copied']
      .map(origin => `<li>${faces.icon(origin)}<span>${faces.label(origin)}</span></li>`).join('');
    return items + `<li class="is-none"><span class="laqp-face-icon is-none" aria-hidden="true"></span><span>${text('faces.legendNone', 'Sin ícono: apariencia sin modificaciones')}</span></li>`;
  }
  function setVisible(value) {
    visible = Boolean(value);
    try { localStorage.setItem(key, String(visible)); } catch { /* Keep working for this visit. */ }
    apply();
  }
  function mount() {
    scheduled = false;
    const host = document.querySelector(
      '#players-view.active .view-header-actions, #favorites-view.active .view-header-actions, ' +
      '.club-roster-tools, #teams-grid-view.active .view-header, ' +
      '#leagues-view.active .view-header, #league-content .league-hero > div'
    );
    if (!host) return;
    if (!control) {
      control = document.createElement('label');
      control.className = 'face-badge-preference';
      control.innerHTML = '<input type="checkbox" data-face-badges-toggle><span data-i18n="faces.showBadges"></span>';
      control.querySelector('input').addEventListener('change', event => setVisible(event.target.checked));
    }
    const label = text('faces.showBadges', 'Mostrar origen de las caras');
    const caption = control.querySelector('span');
    if (caption.textContent !== label) caption.textContent = label;
    control.querySelector('input').checked = visible;
    if (control.parentElement !== host) host.append(control);
    if (!legend) {
      legend = document.createElement('ul');
      legend.className = 'laqp-face-legend';
    }
    const html = renderLegend();
    if (legend.dataset.html !== html) { legend.innerHTML = html; legend.dataset.html = html; }
    legend.setAttribute('aria-label', text('faces.legendTitle', 'Referencias de los íconos de caras'));
    legend.hidden = !visible;
    if (legend.previousElementSibling !== control) control.after(legend);
  }
  function scheduleMount() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(mount);
  }
  apply();
  if (!window.LAQPEditedFaces) import('/js/edited-faces.js').then(scheduleMount).catch(() => {});
  new MutationObserver(scheduleMount).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) { visible = readPreference(); apply(); }
  });
  mount();
  window.LAQPFaceBadges = { isVisible: () => visible, setVisible };
})();
