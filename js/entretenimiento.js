/* LAqP Arcade: registra la visita y ofrece retomar la partida guardada. Las tarjetas están en el HTML. */
(function () {
  'use strict';
  const games = window.LAQP_ENTERTAINMENT?.items || [], store = window.LAQPEntertainmentStore;
  const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; };

  function renderContinue() {
    const host = document.getElementById('arc-continue');
    const saved = games.map(game => ({ game, state: store?.resume(game) })).filter(entry => entry.state);
    host.hidden = !saved.length;
    host.replaceChildren(...saved.map(({ game, state }) => {
      const link = el('a'); link.href = state.href || game.href; link.dataset.visit = game.id;
      const image = el('img'); image.src = game.image; image.alt = ''; image.width = 96; image.height = 54;
      const copy = el('span'); copy.append(el('strong', '', game.name), el('small', '', state.label));
      link.append(image, copy, el('b', 'arc-go', 'Continuar'));
      return link;
    }));
  }

  function init() {
    document.addEventListener('click', event => {
      const visit = event.target.closest?.('[data-visit]');
      if (visit) store?.recordVisit(visit.dataset.visit);
    });
    renderContinue();
    window.addEventListener('pageshow', renderContinue);
    document.documentElement.dataset.entertainmentReady = 'true';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}());
