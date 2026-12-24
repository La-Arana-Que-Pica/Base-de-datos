/* Lista de jugadores de un Face Pack: lee el CSV una sola vez, cuando la persona se acerca, y busca por nombre o ID. */
(() => {
  'use strict';
  const panel = document.querySelector('[data-sp-players]');
  const list = document.querySelector('.sp-players');
  if (!panel || !list) return;
  const input = panel.querySelector('input'), status = panel.querySelector('.sp-search-status'), text = panel.dataset;
  const fold = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[øœæłđßı]/g, letter => ({ ø: 'o', œ: 'oe', æ: 'ae', ł: 'l', đ: 'd', ß: 'ss', ı: 'i' })[letter]).trim();
  panel.hidden = false;
  input.disabled = true;

  async function load() {
    try {
      const response = await fetch(text.spPlayers);
      if (!response.ok) throw new Error(String(response.status));
      const players = (await response.text()).replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1).map(line => { const at = line.indexOf(';'); return [line.slice(0, at), line.slice(at + 1)]; });
      // Por nombre; lo que no se pudo identificar, al final.
      players.sort((a, b) => !a[1] - !b[1] || fold(a[1]).localeCompare(fold(b[1]), 'es') || a[0] - b[0]);
      const rows = players.map(([id, name]) => {
        const row = document.createElement('li'), code = document.createElement('small'), label = document.createElement(name ? 'bdi' : 'i');
        code.textContent = id;
        label.textContent = name || text.unnamed;
        row.append(code, label);
        return { row, key: `${id} ${fold(name)}` };
      });
      list.replaceChildren(...rows.map(item => item.row));
      const run = () => {
        const words = fold(input.value).split(/\s+/);
        let shown = 0;
        rows.forEach(({ row, key }) => { row.hidden = !words.every(word => key.includes(word)); if (!row.hidden) shown += 1; });
        list.hidden = !shown;
        status.textContent = shown ? text.count.replace('{n}', shown).replace('{total}', rows.length) : text.none;
      };
      input.disabled = false;
      input.addEventListener('input', () => { list.scrollTop = 0; run(); });
      run();
    } catch { status.textContent = text.fail; }
  }

  const watcher = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { watcher.disconnect(); void load(); } }, { rootMargin: '600px' });
  watcher.observe(panel);
})();
