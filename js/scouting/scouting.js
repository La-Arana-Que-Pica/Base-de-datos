'use strict';
/* Scouting Master League · interfaz. Recorrido: club → plan de refuerzos → (si se quiere) un puesto, la táctica o la
   propia partida. Los datos están en datos.js, la táctica en tactica.js y el criterio en motor.js. */
(() => {
  const D = ScoutingDatos, T = ScoutingTactica, M = ScoutingMotor;
  const SAVED_KEY = 'laqp_scouted_players', RECENT_KEY = 'laqp_scouting_recent', TACTIC_KEY = 'laqp_scouting_tactics';
  const MAX_COMPARE = 3, PAGE = 8;
  const LABELS = { GK: 'PT', CB: 'DFC', LB: 'LI', RB: 'LD', DMF: 'MCD', CMF: 'MC', LMF: 'MI', RMF: 'MD', AMF: 'MP', LWF: 'EI', RWF: 'ED', SS: 'SD', CF: 'DC' };
  const SORTS = [['recomendados', 'Recomendados'], ['realismo', 'Más realistas'], ['media', 'Mejor media'], ['edad', 'Más jóvenes']];
  const MARKETS = [['', 'Todo el mundo'], ['pais', 'Tu país'], ['liga', 'Tu liga'], ['region', 'Tu continente']];
  const BARS = [['Ritmo', ['Speed', 'Explosive Power']], ['Ataque', ['Attacking Prowess', 'Finishing', 'Kicking Power']], ['Regate', ['Ball Control', 'Dribbling', 'Body Control']], ['Pase', ['Low Pass', 'Lofted Pass', 'Controlled Spin']], ['Defensa', ['Defensive Prowess', 'Ball Winning', 'Header']], ['Físico', ['Physical Contact', 'Stamina', 'Jump']]];
  const KEEPER = [['Portería', ['Goalkeeping']], ['Atajada', ['Catching']], ['Reflejos', ['Reflexes']], ['Alcance', ['Coverage']], ['Despeje', ['Clearing']], ['Salto', ['Jump']]];
  const NO_FILTERS = () => ({ minAge: '', maxAge: '', minOverall: '', maxOverall: '', market: '', profile: '', sort: 'recomendados' });
  const ERRORS = {
    'no-es-partida': 'Ese archivo no es una partida guardada de PES 2018.', 'no-es-ml': 'Ese archivo es de PES 2018, pero no es una Liga Master. Buscá uno que empiece con ML.',
    'otra-version': 'Esa partida es de otra versión de PES.', formato: 'No pudimos leer esa partida con seguridad, así que no usamos sus datos.', lectura: 'No pudimos abrir el archivo. Probá elegirlo de nuevo.',
  };

  const $ = selector => document.querySelector(selector), esc = D.rankEscape;
  const name = value => `<bdi data-no-i18n>${esc(value)}</bdi>`;
  const fill = row => esc(row.text.replace(/\{(\w+)\}/g, (_, key) => row.values[key] ?? ''));
  const store = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* modo privado */ } };
  const announce = text => { $('#sc-live').textContent = text; };
  const options = (rows, value) => rows.map(([id, label]) => `<option value="${esc(id)}"${String(id) === String(value) ? ' selected' : ''}>${esc(label)}</option>`).join('');

  const svg = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  const icon = { star: svg('m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z'), plus: svg('M12 5v14M5 12h14'), check: svg('m5 12 5 5 9-10'), close: svg('M6 6l12 12M18 6 6 18'), back: svg('m15 5-7 7 7 7'), board: svg('M4 4h16v16H4zM12 4v16M4 12h16') };
  const badge = id => `<img src="/img/teams/${esc(id)}.webp" alt="" loading="lazy" onerror="this.onerror=null;this.src='/img/teams/default.webp'">`;
  const crest = team => team.linked === false ? '<img src="/img/teams/default.webp" alt="" loading="lazy">' : badge(team.id);
  const photo = (id, cls = 'sc-photo') => id ? `<img class="${cls}" src="/${String(LAQPMinifaces.sourceFor(id)).replace(/^\//, '')}" data-player-id="${esc(id)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='/img/players/default.webp'">` : `<img class="${cls}" src="/img/players/default.webp" alt="" loading="lazy">`;
  const face = (player, cls) => photo(player.linked ? player.id : '', cls);
  const rating = value => `<b class="sc-rate" style="color:${D.statColor(value)}">${value || '—'}</b>`;
  const real = item => `<b class="sc-real is-${item.real.tone}">${item.real.label}</b>`;

  let leagues = [], clubs = [], base = null, extra = null, ready = null, save = null, ctx = null;
  let club = null, tactic = null, analysis = null, plan = null, items = [], shown = PAGE, compare = [], place = null;
  const ui = { league: '', view: 'plan', pos: '', goal: 'titular', need: null, filters: NO_FILTERS(), panel: false, active: -1 };

  /* ---------- Carga ---------- */

  async function get(url, type = 'text') {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    return response[type]();
  }
  const table = file => get(`/database/${file}.csv`).then(D.parseCSV);

  async function loadPlayers() {
    const [players, squads, formations, mercado, vinculos, identidad] = await Promise.all([
      table('All players exported'), table('All squads exported'), table('All formations exported'),
      ...['mercado', 'vinculos', 'identidad'].map(file => get(`/database/scouting/${file}.json`, 'json')),
    ]);
    base = D.buildBase(players, squads, formations, leagues);
    extra = { mercado, vinculos, identidad };
    ctx = M.createContext(base, extra);
    paintProspects();
  }

  /* ---------- Elegir club ---------- */

  const recent = () => store(RECENT_KEY, []).map(id => clubs.find(team => team.id === id)).filter(Boolean).slice(0, 4);
  const clubButton = (team, league) => `<button type="button" class="sc-club" data-club="${esc(team.id)}">${crest(team)}<span><strong data-no-i18n>${esc(team.name)}</strong>${league ? `<small>${esc(team.leagueName)}</small>` : ''}</span></button>`;

  function paintLeagues() {
    const league = leagues.find(row => row.id === ui.league);
    $('#sc-leagues').innerHTML = league
      ? `<div class="sc-league-head"><button type="button" class="sc-icon" data-league="" aria-label="Volver a las ligas">${icon.back}</button><img src="/img/leagues/${esc(league.id)}.webp" alt=""><h2>${esc(league.name)}</h2></div><div class="sc-clubs">${league.clubs.map(team => clubButton(team)).join('')}</div>`
      : `<h2>Elegí tu liga</h2><div class="sc-leagues">${leagues.map(row => `<button type="button" class="sc-league" data-league="${esc(row.id)}"><img src="/img/leagues/${esc(row.id)}.webp" alt="" loading="lazy" onerror="this.onerror=null;this.src='/img/leagues/default.webp'"><strong>${esc(row.name)}</strong><small>${row.clubs.length} clubes</small></button>`).join('')}</div>`;
  }
  function paintStart() {
    const last = recent();
    $('#sc-recent').innerHTML = last.length ? `<h2>Tus clubes recientes</h2><div class="sc-clubs">${last.map(team => clubButton(team, true)).join('')}</div>` : '';
    paintLeagues();
    paintSaved();
  }

  /** Primero los que empiezan como lo escrito, después los que lo contienen; también busca por liga. */
  function findClubs(query, list) {
    const words = D.normalize(query).split(/\s+/).filter(Boolean), text = words.join(' ');
    if (!words.length) return [];
    return list.map(team => {
      const league = D.normalize(team.leagueName), all = `${team.search} ${league}`;
      if (!words.every(word => all.includes(word))) return null;
      return { team, at: team.search.indexOf(words[0]), order: team.search.startsWith(text) ? 0 : ` ${team.search}`.includes(` ${text}`) ? 1 : words.every(word => team.search.includes(word)) ? 2 : 3 };
    }).filter(Boolean).sort((a, b) => a.order - b.order || a.at - b.at).slice(0, 8).map(row => row.team);
  }
  function paintSearch() {
    const input = $('#sc-search'), box = $('#sc-found'), found = findClubs(input.value, clubs), open = input.value.trim().length > 0;
    ui.active = found.length ? Math.max(0, Math.min(ui.active, found.length - 1)) : -1;
    box.hidden = !open;
    input.setAttribute('aria-expanded', open);
    box.innerHTML = found.length ? found.map((team, index) => `<li role="option" id="sc-option-${index}" aria-selected="${index === ui.active}" data-pick="${esc(team.id)}">${badge(team.id)}<span><strong data-no-i18n>${esc(team.name)}</strong><small>${esc(team.leagueName)}</small></span></li>`).join('') : '<li class="sc-empty">No encontramos ese club.</li>';
    if (ui.active >= 0) { input.setAttribute('aria-activedescendant', `sc-option-${ui.active}`); box.children[ui.active].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  }

  /** La lista llega escrita en la página; se rehace con la base cargada para que nunca quede atrasada. */
  function paintProspects() {
    const link = player => esc(laqpPlayerUrl(player.id, player.club.id, player.name));
    $('#sc-promises').innerHTML = M.prospects(base).map(player => `<li><a href="${link(player)}">${photo(player.id, '')}<span><strong data-no-i18n>${esc(player.name)}</strong><small><span>${player.age} años</span> · <span>${M.positionsOf(player).slice(0, 3).map(pos => LABELS[pos]).join(' · ')}</span></small><small data-no-i18n>${esc(player.club.name)}</small></span><b>${player.overall}</b></a></li>`).join('');
  }

  /* ---------- Club elegido ---------- */

  const data = () => save || base;
  const loading = text => `<p class="sc-loading" role="status"><i></i>${text}</p>`;
  const later = () => new Promise(resolve => setTimeout(resolve, 20));

  function openClub(id, push = true) {
    const team = clubs.find(row => row.id === id);
    if (!team) return;
    save = null;
    keep(RECENT_KEY, [id, ...recent().map(row => row.id).filter(row => row !== id)].slice(0, 4));
    if (push) history.pushState({ club: id }, '', `${location.pathname}?club=${encodeURIComponent(id)}`);
    showWork(`${head(team)}${loading('Analizando el plantel…')}`);
    ready.then(later).then(() => {
      if (save || new URLSearchParams(location.search).get('club') !== id) return;
      ctx = M.createContext(base, extra);
      start(base.clubs.get(id));
    }).catch(fail);
  }

  function showWork(content) {
    $('#sc-start').hidden = true;
    $('#sc-about').hidden = true;
    $('#sc-work').hidden = false;
    $('#sc-work').innerHTML = content;
    scrollTo(0, 0);
  }

  function start(team) {
    if (!team) { closeClub(); return; }
    club = team;
    const own = save ? null : store(TACTIC_KEY, {})[club.id];
    club.tactic ||= M.suggestFormation(club, LAQPBuilderFormations.formations);
    tactic = valid(own) ? { ...own, original: false } : club.tactic;
    compute();
  }
  const valid = row => row && Array.isArray(row.slots) && row.slots.length === 11 && row.slots.every(slot => LABELS[slot.pos]) && Array.isArray(row.extra);

  function compute() {
    analysis = M.analyze(club, tactic, ctx.norms);
    plan = M.plan(analysis, ctx);
    compare = [];
    ui.view = 'plan';
    ui.pos = '';
    paintWork();
    announce(`${plan.needs.length} refuerzos recomendados`);
  }

  function closeClub(push = true) {
    club = analysis = plan = save = null;
    compare = [];
    if (push) history.pushState({}, '', location.pathname);
    $('#sc-work').hidden = true;
    $('#sc-work').innerHTML = '';
    $('#sc-start').hidden = false;
    $('#sc-about').hidden = false;
    paintTray();
    paintStart();
    scrollTo(0, 0);
  }

  function head(team, full) {
    const date = save?.date, own = full && !tactic.original;
    return `<section class="sc-strip">
      <div class="sc-id">${crest(team)}<div><small>${team.leagueName ? esc(team.leagueName) : 'Tu partida'}</small><h1 data-no-i18n>${esc(team.name)}</h1>${full ? `<p><span>Media del once: ${Math.round(club.level)}</span> · <span>${club.squad.length} jugadores</span></p>` : ''}</div></div>
      ${full ? `<button type="button" class="sc-tactic" data-act="tactic">${icon.board}<span><small>${own ? 'Tu táctica' : save && !club.linked ? 'Táctica sugerida' : 'Táctica de Spider Patch'}</small><strong><bdi data-no-i18n>${esc(tactic.formation)}</bdi> · <span>${T.OPTIONS.estilo[1][tactic.estilo][1]}</span></strong></span><em>Cambiar</em></button>` : ''}
      <div class="sc-strip-actions"><button type="button" class="sc-link" data-act="change">${save ? 'Salir de la partida' : 'Cambiar club'}</button><button type="button" class="sc-link" data-act="saved" hidden>Guardados</button></div>
    </section>${save && full ? `<p class="sc-save-note">${date ? `<span>Tu partida al <bdi>${date.day}/${date.month}/${date.year}</bdi>.</span> ` : ''}<span>${save.spider ? 'Es de Spider Patch: usamos los planteles, edades y medias de tu archivo.' : 'Es de otro parche: usamos sólo los jugadores y planteles de tu archivo.'}</span></p>` : ''}`;
  }

  function pitch() {
    const needs = new Map(plan.needs.filter(item => item.severity >= 34).map(item => [item.place.index, item])), short = value => /^\S+\. /.test(value) ? value.replace(/^(\S+\. )+/, '') : value.split(' ').pop();
    return `<div class="sc-pitch" dir="ltr" role="group" aria-label="Tu equipo: tocá un puesto para buscar refuerzos">${analysis.places.map(row => {
      const { slot, starter } = row;
      return `<button type="button" data-place="${row.index}" style="left:${slot.x.toFixed(1)}%;top:${slot.y.toFixed(1)}%" aria-pressed="${ui.view === 'puesto' && place?.index === row.index}"${needs.has(row.index) ? ' class="is-weak"' : ''}><i>${row.value || '—'}</i><b>${LABELS[slot.pos]}</b><small data-no-i18n>${esc(starter ? short(starter.name) : '')}</small></button>`;
    }).join('')}</div>`;
  }

  function paintWork() {
    $('#sc-work').innerHTML = `${head(club, true)}<div class="sc-layout"><div class="sc-side"><div id="sc-pitch">${pitch()}</div><p class="sc-key"><i></i>Puestos para reforzar</p><div id="sc-filters"></div></div><div class="sc-main" id="sc-main"></div></div>`;
    ui.view === 'puesto' ? paintPlace() : paintPlan();
    paintSaved();
    paintTray();
  }

  /* ---------- Plan de refuerzos ---------- */

  const TYPES = { titular: 'Titular', suplente: 'Suplente', sucesor: 'Recambio', perfil: 'Perfil que falta' };

  function card(item, index, group) {
    const { player } = item, saved = isSaved(player);
    return `<article class="sc-pick"><button type="button" class="sc-pick-open" data-report="${esc(player.id)}" data-from="${group}:${index}">
        <span class="sc-tag">${item.tag}</span>
        <span class="sc-pick-top">${face(player)}${rating(item.value)}</span>
        <strong data-no-i18n>${esc(player.name)}</strong>
        <small><span>${LABELS[item.pos]}</span> · <span>${player.age} años</span></small>
        <small class="sc-from">${crest(player.club)}<bdi data-no-i18n>${esc(player.club.name)}</bdi></small>
        <span class="sc-because">${item.why.sport.map(row => `<span>${fill(row)}</span>`).join('')}</span>
        <span class="sc-chance">${real(item)}<span>${fill(item.why.real)}</span></span>
      </button><button type="button" class="sc-save" data-save="${esc(player.id)}" data-from="${group}:${index}" aria-pressed="${saved}" aria-label="Guardar" title="Guardar">${icon.star}</button></article>`;
  }

  function paintPlan() {
    const urgent = plan.needs.filter(item => item.severity >= 34).length;
    $('#sc-filters').innerHTML = '';
    $('#sc-main').innerHTML = `<h2>${urgent ? 'Lo que necesita tu equipo' : 'Tu plantel está bien cubierto'}</h2>
      ${plan.needs.map((item, index) => `<section class="sc-need"><header><b class="sc-need-pos">${LABELS[item.pos]}</b><div><small>${TYPES[item.type]}</small><h3>${item.profile.label}</h3>${item.reasons.map(row => `<p>${fill(row)}</p>`).join('')}</div></header>
        ${item.options.length ? `<div class="sc-picks">${item.options.map((option, at) => card(option, at, index)).join('')}</div>` : `<p class="sc-empty">${identity() ? 'La política del club no deja opciones creíbles para este puesto.' : 'No hay opciones creíbles para este puesto en la base.'}</p>`}
        <button type="button" class="sc-link" data-need="${index}">Ver más opciones</button></section>`).join('')}
      ${plan.ideas.length ? `<section class="sc-need sc-ideas"><h2>Ideas que quizás no miraste</h2><div class="sc-picks">${plan.ideas.map((option, at) => card(option, at, 'ideas')).join('')}</div></section>` : ''}
      ${marketNote()}`;
  }

  const identity = () => club.linked !== false && extra.identidad.clubes[club.id];

  /** Cómo ficha el club, con los números medidos y su fuente. */
  function marketNote() {
    const market = M.marketOf(club, extra.mercado, base), rule = identity(), percent = value => `<b>${Math.round(value * 100)}%</b>`;
    if (market.scope === 'ninguno') return '';
    const own = market.scope === 'club', facts = [['juega en el mismo país', market.local], ['vuelve a su país', market.repatria], ['ya había estado en el club', market.ex], ['tiene menos de 22 años', market.jovenes], ['tiene 30 o más', market.veteranos]];
    return `<details class="sc-market"><summary>${own ? 'Cómo ficha este club' : 'Cómo fichan los clubes de su zona'}</summary>${rule ? `<p>${esc(rule.regla)}</p>` : ''}
      <p>${own ? 'De cada 100 fichajes, pesando más las últimas tres temporadas:' : 'No hay suficientes fichajes registrados de este club. Usamos el promedio de los clubes cercanos:'}</p>
      <ul>${facts.map(([label, value]) => `<li>${percent(value)} <span>${label}</span></li>`).join('')}</ul>
      ${own && market.ejemplos?.length ? `<p><span>Últimos casos:</span> ${market.ejemplos.slice(-5).map(([who, from, year]) => `<bdi data-no-i18n>${esc(who)} (${esc(from)}, ${year})</bdi>`).join(' · ')}</p>` : ''}
      <p class="sc-note">Fichajes desde 2016 publicados por Transfermarkt, actualizados al ${extra.mercado.meta.hasta.split('-').reverse().map(Number).join('/')}. Son tendencias: suman o restan, no prohíben.</p></details>`;
  }

  /* ---------- Un puesto ---------- */

  function openPlace(index, need = null) {
    const row = analysis.places[index];
    if (!row) return;
    place = row;
    Object.assign(ui, { view: 'puesto', pos: row.slot.pos, need, filters: { ...NO_FILTERS(), profile: need?.type === 'perfil' ? need.profile.id : '' }, goal: need ? M.goalOf(need.type) : plan.needs.find(item => item.place.index === index && item.type !== 'perfil')?.type || 'titular' });
    compare = [];
    shown = PAGE;
    $('#sc-pitch').innerHTML = pitch();
    paintPlace();
    if (innerWidth <= 720) $('#sc-main').scrollIntoView({ block: 'start' });
  }

  function find() {
    const { filters } = ui, profile = filters.profile ? T.profile(ui.pos, filters.profile) : null;
    items = M.search(analysis, { pos: ui.pos, goal: ui.goal, place, profile, filters }, ctx).items;
  }

  function filterPanel() {
    const f = ui.filters, number = (key, label, min, max) => `<label>${label}<input type="number" inputmode="numeric" data-filter="${key}" min="${min}" max="${max}" value="${esc(f[key])}"></label>`;
    return `<details class="sc-filters"${ui.panel ? ' open' : ''}><summary><span>Filtros</span>${svg('m6 9 6 6 6-6')}</summary>
      <label>Perfil<select data-filter="profile">${options([['', 'Cualquiera'], ...T.PROFILES[ui.pos]], f.profile)}</select></label>
      <label>Juega en<select data-filter="market">${options(club.country ? MARKETS : MARKETS.slice(0, 1), f.market)}</select></label>
      <div class="sc-pair">${number('minAge', 'Edad mín.', 15, 48)}${number('maxAge', 'Edad máx.', 15, 48)}</div>
      <div class="sc-pair">${number('minOverall', 'Media mín.', 40, 99)}${number('maxOverall', 'Media máx.', 40, 99)}</div>
      <button type="button" class="sc-link" data-act="reset">Limpiar filtros</button></details>`;
  }

  function paintPlace() {
    const f = ui.filters, wrong = f.minAge && f.maxAge && +f.minAge > +f.maxAge || f.minOverall && f.maxOverall && +f.minOverall > +f.maxOverall;
    $('#sc-filters').innerHTML = filterPanel();
    if (wrong) toast('El mínimo no puede superar al máximo.'); else find();
    $('#sc-main').innerHTML = `<button type="button" class="sc-link sc-back" data-act="plan">${icon.back}<span>Volver al plan</span></button>
      <div class="sc-goal" role="group" aria-label="Qué buscás">${Object.entries(M.GOALS).map(([id, goal]) => `<button type="button" data-goal="${id}" aria-pressed="${ui.goal === id}">${goal.label}</button>`).join('')}</div>
      <div id="sc-results"></div>`;
    paintResults();
    announce(wrong ? 'El mínimo no puede superar al máximo.' : `${items.length} candidatos`);
  }

  const deltaText = item => !place.natural ? 'Cubre un puesto vacío' : item.delta === 0 ? 'Igual que tu titular' : `<bdi>${item.delta > 0 ? '+' : ''}${item.delta}</bdi> <span>que tu titular</span>`;
  const whyOf = item => item.why ||= M.explain(item, analysis, ctx, { need: ui.need, place });

  function row(item) {
    const { player } = item, id = esc(player.id), chosen = compare.includes(player.id), why = whyOf(item);
    return `<article class="sc-row">
      <button type="button" class="sc-who" data-report="${id}">${face(player)}<span><strong data-no-i18n>${esc(player.name)}</strong><small>${crest(player.club)}<bdi data-no-i18n>${esc(player.club.name)}</bdi></small><small><span>${player.age} años</span>${item.natural ? '' : `<span>· Su puesto: ${LABELS[player.pos]}</span>`}</small></span></button>
      ${rating(item.value)}
      <div class="sc-why"><b class="${item.delta >= 0 || !place.natural ? 'is-up' : ''}">${deltaText(item)}</b><p>${why.traits.map(trait => `<span>${trait.label} <bdi>${trait.value}</bdi></span>`).join('')}</p></div>
      <div class="sc-deal">${real(item)}<small>${fill(why.real)}</small></div>
      <div class="sc-row-actions"><button type="button" data-save="${id}" aria-pressed="${isSaved(player)}" aria-label="Guardar" title="Guardar">${icon.star}</button><button type="button" data-compare="${id}" aria-pressed="${chosen}" aria-label="Comparar" title="Comparar"${!chosen && compare.length >= MAX_COMPARE ? ' disabled' : ''}>${chosen ? icon.check : icon.plus}</button></div>
    </article>`;
  }

  function paintResults() {
    const list = items.slice(0, shown), label = LABELS[ui.pos];
    $('#sc-results').innerHTML = `<div class="sc-results-head"><h2>Candidatos <span>${items.length}</span></h2><label class="sc-sort"><span class="sc-sr">Orden</span><select data-filter="sort">${options(SORTS, ui.filters.sort)}</select></label></div>
      <p class="sc-ref">${place.natural ? `<span>Tu ${label} titular:</span> ${name(place.starter.name)} <b>${place.value}</b>${place.backup ? ` · <span>Suplente:</span> ${name(place.backup.name)} <b>${place.backupValue}</b>` : ''}` : `<span>No tenés un ${label} natural.</span>`}</p>
      ${list.length ? list.map(row).join('') : `<div class="sc-none"><h3>Nadie cumple con todo eso</h3><p>${identity() ? esc(identity().regla) : 'Probá con otro objetivo o ampliá la edad y la media.'}</p><button type="button" class="sc-btn" data-act="wide">Ver todos los que juegan de ${label}</button></div>`}
      ${items.length > shown ? '<button type="button" class="sc-btn sc-more" data-act="more">Ver más</button>' : ''}
      ${list.length ? '<p class="sc-note">El realismo es una estimación de LAqP con fichajes reales, nivel, edad y rivalidades. No son precios ni probabilidades del juego.</p>' : ''}`;
    paintTray();
  }

  /* ---------- Táctica ---------- */

  let draft = null;
  function openTactic() {
    draft = structuredClone(tactic);
    paintTactic();
  }
  function paintTactic() {
    const choice = (key, [label, rows]) => `<fieldset><legend>${label}</legend><div class="sc-choice">${rows.map(([value, text]) => `<label><input type="radio" name="${key}" value="${value}"${draft[key] === value ? ' checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>`;
    const range = ([key, label]) => `<label class="sc-range"><span>${label}</span><output>${draft[key]}</output><input type="range" name="${key}" min="1" max="10" value="${draft[key]}"></label>`;
    const picked = rows => rows.map(([code]) => code).filter(code => draft.extra.includes(code)), extraSelect = (label, rows) => [0, 1].map(index => `<label><span>${label} ${index + 1}</span><select data-extra>${options([[0, 'Ninguna'], ...rows], picked(rows)[index] || 0)}</select></label>`).join('');
    show('Táctica', `<form id="sc-tactic"><h3>Formación</h3><div class="sc-shapes" role="group" aria-label="Formación">
        <button type="button" data-shape="" aria-pressed="${same(draft.slots, club.tactic.slots)}"><bdi data-no-i18n>${esc(club.tactic.formation)}</bdi><small>${save && !club.linked ? 'Sugerida' : 'Original'}</small></button>
        ${LAQPBuilderFormations.formations.map(row => `<button type="button" data-shape="${row.id}" aria-pressed="${!same(draft.slots, club.tactic.slots) && draft.formation === row.id}"><bdi data-no-i18n>${row.name}</bdi></button>`).join('')}</div>
      <div class="sc-form"><div><h3>Ataque</h3>${['estilo', 'creacion', 'zona', 'colocacion'].map(key => choice(key, T.OPTIONS[key])).join('')}${range(['apoyo', T.RANGES.apoyo])}</div>
      <div><h3>Defensa</h3>${['defensa', 'contencion', 'presion'].map(key => choice(key, T.OPTIONS[key])).join('')}${range(['linea', T.RANGES.linea])}${range(['filas', T.RANGES.filas])}</div></div>
      <details class="sc-filters"${draft.extra.length ? ' open' : ''}><summary><span>Instrucciones avanzadas</span>${svg('m6 9 6 6 6-6')}</summary><div class="sc-pair">${extraSelect('Ataque', T.EXTRA_ATTACK)}${extraSelect('Defensa', T.EXTRA_DEFENCE)}</div></details>
      <footer><button type="submit" class="sc-cta">Ver refuerzos para esta táctica</button>${tactic.original ? '' : '<button type="button" class="sc-btn" data-act="original">Volver a la original</button>'}</footer></form>`, 'is-wide');
  }
  const same = (a, b) => a.length === b.length && a.every((slot, index) => slot.pos === b[index].pos && Math.abs(slot.x - b[index].x) < 1 && Math.abs(slot.y - b[index].y) < 1);
  function readTactic() {
    const form = $('#sc-tactic');
    for (const key of [...Object.keys(T.OPTIONS), ...Object.keys(T.RANGES)]) draft[key] = Number(form.elements[key].value);
    draft.extra = [...new Set([...form.querySelectorAll('[data-extra]')].map(select => Number(select.value)).filter(Boolean))];
  }
  function applyTactic(next) {
    const all = store(TACTIC_KEY, {});
    delete all[club.id];
    if (!next.original) all[club.id] = next;
    if (!save) keep(TACTIC_KEY, Object.fromEntries(Object.entries(all).slice(-12)));
    tactic = next;
    $('#sc-dialog').close();
    compute();
    scrollTo(0, 0);
  }

  /* ---------- Partida propia ---------- */

  function openImport(error = '') {
    show('Usá tu Liga Master', `<p>Elegí el archivo de tu partida y las recomendaciones van a usar tu plantel, las edades y las medias de hoy.</p>
      <ol class="sc-steps"><li>Guardá la partida en PES 2018.</li><li><span>Abrí esta carpeta en tu PC:</span> <code dir="ltr" data-no-i18n>Documentos\\KONAMI\\PRO EVOLUTION SOCCER 2018\\save</code></li><li>Elegí el archivo que empieza con ML, por ejemplo ML00000000.</li></ol>
      ${error ? `<p class="sc-error" role="alert">${ERRORS[error]}</p>` : ''}
      <label class="sc-cta sc-file"><input type="file" id="sc-file" class="sc-sr"><span>Elegir partida</span></label>
      <p class="sc-note">Se lee en tu navegador: no se sube a ningún lado ni se modifica.</p>`);
  }
  async function readSave(file) {
    show('Usá tu Liga Master', loading('Leyendo tu partida…'));
    let result;
    try {
      const buffer = await file.arrayBuffer(), worker = new Worker('/js/scouting/partida.js?v=20261224');
      result = await new Promise((resolve, reject) => { worker.onmessage = event => resolve(event.data); worker.onerror = reject; worker.postMessage(buffer, [buffer]); }).finally(() => worker.terminate());
    } catch { result = { ok: false, code: 'lectura' }; }
    if (!result.ok) { openImport(ERRORS[result.code] ? result.code : 'formato'); return; }
    try { await ready; } catch (error) { $('#sc-dialog').close(); fail(error); return; }
    save = D.buildSave(result.partida, base);
    if (!save.clubs.size) { save = null; openImport('formato'); return; }
    ctx = M.createContext(base, extra, save);
    if (save.clubId) enterSave(save.clubId); else askSaveClub('');
  }
  function askSaveClub(query) {
    const list = [...save.clubs.values()], found = query ? findClubs(query, list) : list.filter(team => D.normalize(team.name) === D.normalize(save.clubName)).slice(0, 8);
    if (!$('#sc-save-search')) show('¿Qué club dirigís?', '<input id="sc-save-search" type="search" placeholder="Buscá tu club" aria-label="Buscá tu club" autocomplete="off"><div id="sc-save-clubs" class="sc-clubs"></div>');
    $('#sc-save-clubs').innerHTML = found.map(team => `<button type="button" class="sc-club" data-save-club="${esc(team.id)}">${crest(team)}<span><strong data-no-i18n>${esc(team.name)}</strong></span></button>`).join('');
  }
  function enterSave(id) {
    $('#sc-dialog').close();
    history.pushState({ save: true }, '', location.pathname);
    showWork('');
    start(save.clubs.get(id));
  }

  /* ---------- Comparación, informe y guardados ---------- */

  /** Encuentra el candidato en el plan, en las ideas o en la lista abierta. */
  function itemOf(id, from) {
    if (from) { const [group, index] = from.split(':'); return (group === 'ideas' ? plan.ideas : plan.needs[group].options)[index]; }
    return items.find(item => item.player.id === String(id));
  }

  function paintTray() {
    const tray = $('#sc-tray');
    tray.hidden = !compare.length;
    document.body.classList.toggle('sc-has-tray', compare.length > 0);
    if (!compare.length) return;
    tray.innerHTML = `<div>${compare.map(id => face(itemOf(id).player, '')).join('')}</div><button type="button" class="sc-cta" data-act="compare"${compare.length < 2 ? ' disabled' : ''}>${compare.length < 2 ? 'Elegí otro para comparar' : `Comparar ${compare.length}`}</button><button type="button" class="sc-icon" data-act="clear-compare" aria-label="Vaciar la comparación">${icon.close}</button>`;
  }
  function toggleCompare(id) {
    compare = compare.includes(id) ? compare.filter(value => value !== id) : compare.length < MAX_COMPARE ? [...compare, id] : compare;
    paintResults();
    $(`[data-compare="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  }

  // El formato guardado es el que ya usan las listas de la gente: no cambiarlo.
  const savedKey = (playerId, teamId = '') => `${playerId}::${teamId}`;
  const savedList = () => { const rows = store(SAVED_KEY, []); return Array.isArray(rows) ? rows.filter(item => item && item.playerId).slice(0, 32) : []; };
  const isSaved = player => savedList().some(item => savedKey(item.playerId, item.teamId) === savedKey(player.id, player.club.id));
  function toggleSave(item) {
    const { player } = item, saved = savedList(), index = saved.findIndex(row => savedKey(row.playerId, row.teamId) === savedKey(player.id, player.club.id));
    if (index >= 0) saved.splice(index, 1);
    else saved.unshift({ playerId: player.id, teamId: player.club.id, name: player.name, pos: LABELS[item.pos], overall: player.overall, age: player.age, teamName: player.club.name, leagueName: player.club.leagueName || '', fit: Math.round(item.score), savedAt: Date.now() });
    keep(SAVED_KEY, saved.slice(0, 32));
    document.querySelectorAll(`[data-save="${CSS.escape(player.id)}"]`).forEach(button => button.setAttribute('aria-pressed', index < 0));
    paintSaved();
    toast(index < 0 ? 'Jugador guardado' : 'Jugador quitado');
  }
  function paintSaved() {
    const total = savedList().length;
    document.querySelectorAll('[data-act=saved]').forEach(button => { button.hidden = !total; button.innerHTML = `Guardados <span>${total}</span>`; });
  }

  const groups = (player, pos = player.pos) => (pos === 'GK' ? KEEPER : BARS).map(([label, keys]) => [label, Math.round(D.mean(keys.map(key => D.stat(player.row, key))))]);

  function show(title, body, cls = '') {
    const dialog = $('#sc-dialog');
    dialog.className = `sc-dialog ${cls}`;
    dialog.innerHTML = `<header><h2>${title}</h2><button type="button" class="sc-icon" data-act="close" aria-label="Cerrar">${icon.close}</button></header>${body}`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }

  const placeOf = item => ui.view === 'puesto' ? place : plan.needs.find(need => need.options.includes(item))?.place || analysis.places.filter(row => row.slot.pos === item.pos).sort((a, b) => a.value - b.value)[0];

  function openReport(id, from) {
    const item = itemOf(id, from);
    if (!item) return;
    const { player } = item, where = placeOf(item), mine = where.natural ? where.starter : null, own = mine ? groups(mine, item.pos) : null, why = from ? item.why : whyOf(item);
    const list = (title, tone) => { const rows = item.real.facts.filter(fact => fact.tone === tone); return rows.length ? `<div class="is-${tone}"><h3>${title}</h3><ul>${rows.map(fact => `<li>${fill(fact)}</li>`).join('')}</ul></div>` : ''; };
    const facts = list('A favor', 'good') + list('En contra', 'bad');
    show('Informe', `<div class="sc-report-top">${face(player)}<div><h3 data-no-i18n>${esc(player.name)}</h3><p>${crest(player.club)}<bdi data-no-i18n>${esc(player.club.name)}</bdi></p><p><span>${player.age} años</span> · ${D.countryName(player.country) ? `<span>${esc(D.countryName(player.country))}</span> · ` : ''}<span>${M.positionsOf(player).slice(0, 4).map(pos => LABELS[pos]).join(' · ')}</span></p></div>${rating(item.value)}</div>
      <div class="sc-report-why"><h3>Por qué te sirve</h3><ul><li>${why.profile}</li>${why.sport.map(row => `<li>${fill(row)}</li>`).join('')}</ul></div>
      <div class="sc-bars">${groups(player, item.pos).map(([label, value], index) => `<div><span>${label}</span><i><u style="width:${value}%;background:${D.statColor(value)}"></u>${own ? `<s style="inset-inline-start:${own[index][1]}%"></s>` : ''}</i><b>${value}</b></div>`).join('')}</div>
      ${own ? `<p class="sc-legend"><s></s><span>Tu titular:</span> ${name(mine.name)}</p>` : ''}
      <p class="sc-verdict"><span>Fichaje:</span> ${real(item)}</p><div class="sc-reasons">${facts || `<div class="is-good"><ul><li>${fill(why.real)}</li></ul></div>`}</div>
      <footer>${player.linked ? `<a class="sc-cta" href="${esc(laqpPlayerUrl(player.id, player.club.id, player.page || player.name))}">Ver ficha completa</a>` : ''}<button type="button" class="sc-btn" data-save="${esc(player.id)}"${from ? ` data-from="${from}"` : ''} aria-pressed="${isSaved(player)}">${icon.star}<span>Guardar</span></button><button type="button" class="sc-btn" data-similar="${esc(player.id)}"${from ? ` data-from="${from}"` : ''}>Buscar parecidos</button></footer>`);
  }

  function openCompare() {
    const chosen = compare.map(id => itemOf(id)).filter(Boolean);
    if (chosen.length < 2) return;
    const mine = place.natural ? place.starter : null, columns = [...chosen.map(item => item.player), ...(mine ? [mine] : [])], bars = columns.map(player => groups(player, ui.pos));
    const lines = [['Media', columns.map((player, index) => chosen[index]?.value ?? place.value), true], ['Edad', columns.map(player => player.age), false], ...bars[0].map(([label], index) => [label, bars.map(row => row[index][1]), true])];
    show('Comparar', `<div class="sc-table"><table><thead><tr><td></td>${columns.map((player, index) => `<th scope="col">${face(player)}<strong data-no-i18n>${esc(player.name)}</strong><small>${chosen[index] ? name(player.club.name) : 'Tu titular'}</small></th>`).join('')}</tr></thead>
      <tbody>${lines.map(([label, values, best]) => `<tr><th scope="row">${label}</th>${values.map(value => `<td${best && value === Math.max(...values) ? ' class="is-best"' : ''}>${value}</td>`).join('')}</tr>`).join('')}
      <tr><th scope="row">Perfil</th>${columns.map(player => `<td>${M.bestProfile(ctx.norms, player, ui.pos).profile.label}</td>`).join('')}</tr>
      <tr><th scope="row">Fichaje</th>${columns.map((player, index) => `<td>${chosen[index] ? real(chosen[index]) : '—'}</td>`).join('')}</tr></tbody></table></div>`, 'is-wide');
  }

  function openSaved() {
    const saved = savedList();
    if (!saved.length) { $('#sc-dialog').close(); return; }
    show('Jugadores guardados', `<ul class="sc-saved">${saved.map(item => `<li><a href="${esc(laqpPlayerUrl(item.playerId, item.teamId, item.name))}">${photo(item.playerId)}<span><strong data-no-i18n>${esc(item.name)}</strong><small>${name(item.teamName)}</small><small><span>${esc(item.pos)}</span> · <span>${esc(item.age)} años</span></small></span>${rating(item.overall)}</a><button type="button" class="sc-icon" data-unsave="${esc(savedKey(item.playerId, item.teamId))}" aria-label="Quitar">${icon.close}</button></li>`).join('')}</ul>`);
  }

  let toastTimer = 0;
  function toast(text) {
    const box = $('#sc-toast');
    ($('#sc-dialog').open ? $('#sc-dialog') : $('#rankings-page')).append(box);
    box.textContent = text;
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; }, 2200);
  }
  function fail(error) {
    console.error(error);
    const target = $('#sc-work').hidden ? $('#sc-leagues') : $('#sc-work');
    target.innerHTML = '<div class="sc-none"><h3>No pudimos cargar los jugadores</h3><p>Revisá la conexión y probá de nuevo.</p><button type="button" class="sc-btn" data-act="retry">Reintentar</button></div>';
  }

  /* ---------- Eventos ---------- */

  const actions = {
    change: () => closeClub(), saved: openSaved, compare: openCompare, tactic: openTactic, import: () => openImport(),
    plan: () => { ui.view = 'plan'; compare = []; paintWork(); if (innerWidth <= 720) $('#sc-main').scrollIntoView({ block: 'start' }); },
    more: () => { const from = shown; shown += PAGE; paintResults(); document.querySelectorAll('.sc-who')[from]?.focus({ preventScroll: true }); },
    wide: () => { ui.goal = 'todos'; ui.need = null; ui.filters = NO_FILTERS(); refresh(); },
    reset: () => { ui.filters = NO_FILTERS(); refresh(); },
    original: () => applyTactic(club.tactic),
    'clear-compare': () => { compare = []; paintResults(); }, close: () => $('#sc-dialog').close(), retry: () => location.reload(),
  };
  const refresh = () => { compare = []; shown = PAGE; paintPlace(); };

  function click(event) {
    const page = $('#rankings-page');
    if (event.target === $('#sc-dialog')) { $('#sc-dialog').close(); return; }
    const pick = event.target.closest('[data-pick]');
    if (pick) { choose(pick.dataset.pick); return; }
    const button = event.target.closest('button');
    if (!button || !page.contains(button)) return;
    const d = button.dataset;
    if (d.act) actions[d.act]?.();
    else if (d.club) openClub(d.club);
    else if (d.league !== undefined) { ui.league = d.league; paintLeagues(); $('#sc-leagues button').focus({ preventScroll: true }); $('#sc-leagues').scrollIntoView({ block: 'nearest' }); }
    else if (d.saveClub) enterSave(d.saveClub);
    else if (d.place) { openPlace(+d.place); $(`.sc-pitch [data-place="${d.place}"]`)?.focus({ preventScroll: true }); }
    else if (d.need) { const item = plan.needs[d.need]; openPlace(item.place.index, item); }
    else if (d.goal) { ui.goal = d.goal; ui.need = null; refresh(); $(`[data-goal=${d.goal}]`).focus({ preventScroll: true }); }
    else if (d.report) openReport(d.report, d.from);
    else if (d.compare) toggleCompare(d.compare);
    else if (d.save) toggleSave(itemOf(d.save, d.from));
    else if (d.unsave) { keep(SAVED_KEY, savedList().filter(item => savedKey(item.playerId, item.teamId) !== d.unsave)); paintSaved(); openSaved(); if (club) ui.view === 'puesto' ? paintResults() : paintPlan(); }
    else if (d.shape !== undefined) { readTactic(); const formation = LAQPBuilderFormations.byId[d.shape]; draft = formation ? T.withFormation(draft, formation) : { ...draft, formation: club.tactic.formation, slots: club.tactic.slots }; paintTactic(); $(`[data-shape="${d.shape}"]`).focus(); }
    else if (d.similar) {
      const item = itemOf(d.similar, d.from), where = placeOf(item);
      $('#sc-dialog').close();
      openPlace(where.index);
      ui.goal = 'todos'; ui.panel = true;
      ui.filters.profile = M.bestProfile(ctx.norms, item.player, item.pos).profile.id;
      refresh();
    }
  }
  function choose(id) { const input = $('#sc-search'); input.value = ''; paintSearch(); openClub(id); }

  function bind() {
    const page = $('#rankings-page'), search = $('#sc-search');
    page.addEventListener('click', click);
    page.addEventListener('change', event => {
      const key = event.target.dataset.filter;
      if (event.target.id === 'sc-file' && event.target.files[0]) { readSave(event.target.files[0]); return; }
      if (!key) return;
      ui.filters[key] = event.target.value;
      if (key === 'sort') { find(); paintResults(); } else { ui.need = null; refresh(); }
      $(`[data-filter="${key}"]`)?.focus({ preventScroll: true });
    });
    page.addEventListener('input', event => {
      if (event.target.type === 'range') event.target.parentElement.querySelector('output').textContent = event.target.value;
      if (event.target.id === 'sc-save-search') askSaveClub(event.target.value);
    });
    page.addEventListener('submit', event => {
      if (event.target.id !== 'sc-tactic') return;
      event.preventDefault();
      readTactic();
      const plain = ({ original, formation, slots, ...rest }) => JSON.stringify(rest, Object.keys(rest).sort()), unchanged = same(draft.slots, club.tactic.slots) && plain(draft) === plain(club.tactic);
      applyTactic(unchanged ? club.tactic : { ...draft, original: false });
    });
    page.addEventListener('toggle', event => { if (event.target.matches?.('#sc-filters .sc-filters')) ui.panel = event.target.open; }, true);
    search.addEventListener('input', () => { ui.active = 0; paintSearch(); });
    search.addEventListener('focus', () => { if (search.value) paintSearch(); });
    search.addEventListener('keydown', event => {
      const box = $('#sc-found'), rows = box.querySelectorAll('[data-pick]');
      if (event.key === 'Escape') { search.value = ''; paintSearch(); }
      else if (box.hidden || !rows.length) return;
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); ui.active = (ui.active + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length; paintSearch(); }
      else if (event.key === 'Enter') { event.preventDefault(); choose(rows[ui.active].dataset.pick); }
    });
    document.addEventListener('pointerdown', event => { if (!event.target.closest('.sc-finder')) $('#sc-found').hidden = true; });
    addEventListener('popstate', () => {
      const id = new URLSearchParams(location.search).get('club');
      if ($('#sc-dialog').open) $('#sc-dialog').close();
      if (id) openClub(id, false); else closeClub(false);
    });
  }

  async function init() {
    bind();
    const [teams, rows] = await Promise.all([table('All teams exported'), table('All leagues exported')]);
    leagues = D.buildClubs(teams, rows);
    clubs = leagues.flatMap(league => league.clubs);
    paintStart();
    $('#sc-search').disabled = false;
    ready = loadPlayers();
    ready.catch(() => {});
    const id = new URLSearchParams(location.search).get('club');
    if (id) openClub(id, false);
  }

  document.addEventListener('DOMContentLoaded', () => { ui.panel = innerWidth > 1050; init().catch(fail); });
  // Sólo lectura, para las pruebas del navegador.
  window.ScoutingEstado = () => ({ club, tactic, analysis, plan, items, save, base });
})();
