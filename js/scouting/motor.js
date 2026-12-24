'use strict';
/* Scouting Master League · motor. Analiza el plantel, detecta qué falta y elige candidatos con un motivo concreto.
   Todo sale de la base, de la táctica y del mercado real medido (mercado.json, vinculos.json, identidad.json):
   no hay precios, sueldos ni potenciales. Criterio y calibración en .claude/skills/laqp-website/scouting.md */
(root => {
  const D = root.ScoutingDatos, T = root.ScoutingTactica, { mean, stat } = D;
  const clamp = (value, low = 0, high = 100) => Math.max(low, Math.min(high, value));
  const WIDE = ['LMF', 'RMF', 'LWF', 'RWF'];
  // Edad en la que conviene tener resuelto el recambio.
  const VETERAN = { GK: 35, CB: 33, LB: 32, RB: 32, DMF: 33, CMF: 33, LMF: 32, RMF: 32, AMF: 33, LWF: 32, RWF: 32, SS: 33, CF: 33 };

  /* ---------- Rendimiento por puesto ---------- */

  /** Puesto propio o entrenado (A o B en PES). */
  const canPlay = (player, pos) => player.pos === pos || stat(player.row, pos) >= 1;
  function rate(player, pos) {
    if (player.pos === pos) return player.overall;
    const key = `@${pos}`;
    return player.cache[key] ??= root.PES2018Overall.overallFromLaqpRow(player.row, pos);
  }
  /** Media en un lugar de la formación; con formación fluida vale el mejor de sus dos puestos. */
  function slotRate(player, slot) {
    const options = [slot.pos, slot.alt].filter(pos => pos && canPlay(player, pos)).map(pos => rate(player, pos));
    return options.length ? Math.max(...options) : 0;
  }

  /** Reparto óptimo (método húngaro): cada lugar con un jugador distinto, maximizando la media total. */
  function assign(slots, players) {
    const n = slots.length, m = Math.max(players.length, n);
    const cost = (i, j) => { const player = players[j]; if (!player) return 200; const value = slotRate(player, slots[i]); return value ? 100 - value : player.pos === 'GK' || slots[i].pos === 'GK' ? 190 : 160 - rate(player, slots[i].pos) / 2; };
    const u = new Float64Array(n + 1), v = new Float64Array(m + 1), match = new Int32Array(m + 1), way = new Int32Array(m + 1);
    for (let i = 1; i <= n; i++) {
      match[0] = i;
      let j0 = 0;
      const low = new Float64Array(m + 1).fill(Infinity), used = new Uint8Array(m + 1);
      do {
        used[j0] = 1;
        const row = match[j0];
        let delta = Infinity, next = 0;
        for (let j = 1; j <= m; j++) if (!used[j]) {
          const value = cost(row - 1, j - 1) - u[row] - v[j];
          if (value < low[j]) { low[j] = value; way[j] = j0; }
          if (low[j] < delta) { delta = low[j]; next = j; }
        }
        for (let j = 0; j <= m; j++) if (used[j]) { u[match[j]] += delta; v[j] -= delta; } else low[j] -= delta;
        j0 = next;
      } while (match[j0]);
      do { const j1 = way[j0]; match[j0] = match[j1]; j0 = j1; } while (j0);
    }
    const result = Array(n).fill(null);
    for (let j = 1; j <= m; j++) if (match[j]) result[match[j] - 1] = players[j - 1] || null;
    return result;
  }

  /* ---------- Referencias medidas en toda la base ---------- */

  function line(points) {
    const x = mean(points.map(point => point[0])), y = mean(points.map(point => point[1]));
    let top = 0, bottom = 0;
    for (const [a, b] of points) { top += (a - x) * (b - y); bottom += (a - x) ** 2; }
    const slope = bottom ? top / bottom : 0, sd = Math.sqrt(mean(points.map(([a, b]) => (b - y - slope * (a - x)) ** 2))) || 1;
    return { at: value => y + slope * (value - x), z: (value, reference) => (value - y - slope * (reference - x)) / sd };
  }

  /* Funciones que un equipo necesita cubrir. `pide` dice cuánto le importan a la táctica (0 a 1) y por qué. */
  const has = (t, code) => t.extra.includes(code);
  const FUNCTIONS = [
    { id: 'recuperacion', from: ['DMF', 'CMF'], trait: 'quite', best: true, target: ['DMF', 'CMF'], profile: 'recuperador', title: 'Al mediocampo le falta recuperación', pide: t => t.contencion === 0 || t.presion === 0 ? 1 : .8 },
    { id: 'creacion', from: ['DMF', 'CMF', 'AMF', 'SS'], trait: 'creacion', best: true, target: ['AMF', 'CMF', 'SS', 'DMF'], profile: { DMF: 'organizador', '*': 'creador' }, title: 'Falta alguien que cree juego', pide: t => t.estilo === 1 || has(t, 6) || t.zona === 1 ? 1 : .7 },
    { id: 'velocidad', from: [...WIDE, 'SS', 'CF'], trait: 'velocidad', best: true, target: ['CF', 'LWF', 'RWF', 'SS', 'LMF', 'RMF'], profile: { CF: 'rapido', SS: 'movil', '*': 'desborde' }, title: 'Al ataque le falta velocidad', pide: t => t.estilo === 0 || has(t, 14) ? 1 : .6 },
    { id: 'desborde', from: WIDE, trait: 'regate', best: true, target: ['LWF', 'RWF', 'LMF', 'RMF'], profile: 'desborde', title: 'Las bandas no desbordan', pide: t => t.zona === 0 || has(t, 1) ? 1 : .6 },
    { id: 'aereo', from: ['CF', 'SS'], trait: 'aereo', best: true, target: ['CF'], profile: 'referente', title: 'Falta un delantero que gane por arriba', pide: t => has(t, 7) ? 1 : t.zona === 0 && !has(t, 2) || t.creacion === 0 ? .85 : .3 },
    { id: 'gol', from: ['CF', 'SS', 'LWF', 'RWF'], trait: 'definicion', best: true, target: ['CF', 'SS'], profile: { CF: 'goleador', SS: 'movil' }, title: 'Falta gol', pide: () => 1 },
    { id: 'espalda', from: ['CB'], trait: 'velocidad', target: ['CB'], profile: 'rapido', title: 'Los centrales son lentos', pide: t => t.linea >= 7 ? 1 : t.linea >= 6 ? .8 : .3 },
    { id: 'altura', from: ['CB'], trait: 'aereo', target: ['CB'], profile: 'aereo', title: 'Los centrales pierden por arriba', pide: t => t.linea <= 4 || has(t, 10) || has(t, 11) ? 1 : .6 },
    { id: 'salida', from: ['CB'], trait: 'pase', best: true, target: ['CB'], profile: 'salida', title: 'La defensa sale mal jugando', pide: t => t.creacion === 1 && t.estilo === 1 ? .9 : .2 },
    { id: 'proyeccion', from: ['LB', 'RB'], trait: 'centro', target: ['LB', 'RB'], profile: 'ofensivo', title: 'Los laterales aportan poco en ataque', pide: t => has(t, 4) || has(t, 9) ? 1 : t.zona === 0 ? .8 : .4 },
  ];
  const measure = (fn, slots, lineup) => {
    const values = slots.flatMap((slot, index) => lineup[index] && fn.from.includes(slot.pos) ? [T.trait(lineup[index], fn.trait)] : []);
    return values.length ? fn.best ? Math.max(...values) : mean(values) : null;
  };

  /** Lo normal en la base: cuánto rinde cada puesto según el nivel del club, cuánto baja el suplente y cómo es cada perfil. */
  function buildNorms(base) {
    const starters = {}, gaps = {}, functions = {}, profiles = {};
    D.POSITIONS.forEach(pos => { starters[pos] = []; gaps[pos] = []; });
    FUNCTIONS.forEach(fn => { functions[fn.id] = []; });
    for (const club of base.clubs.values()) {
      if (!club.lineup || club.lineup.filter(Boolean).length < 11) continue;
      const inside = new Set(club.lineup);
      club.tactic.slots.forEach((slot, index) => {
        const value = slotRate(club.lineup[index], slot) || rate(club.lineup[index], slot.pos);
        starters[slot.pos].push([club.level, value]);
        const second = Math.max(0, ...club.squad.filter(player => !inside.has(player) && player.pos === slot.pos).map(player => player.overall));
        if (second) gaps[slot.pos].push(value - second);
      });
      for (const fn of FUNCTIONS) { const value = measure(fn, club.tactic.slots, club.lineup); if (value) functions[fn.id].push([club.level, value]); }
    }
    const byPos = {};
    base.players.forEach(player => (byPos[player.pos] ||= []).push(player));
    for (const pos of D.POSITIONS) {
      starters[pos] = line(starters[pos]);
      gaps[pos] = gaps[pos].sort((a, b) => a - b)[gaps[pos].length >> 1] ?? 5;
      profiles[pos] = Object.fromEntries(T.PROFILES[pos].map(([id, , weights]) => [id, line((byPos[pos] || []).map(player => [player.overall, T.mix(player, weights)]))]));
    }
    for (const id in functions) functions[id] = line(functions[id]);
    return { starters, gaps, functions, profiles, byPos };
  }

  /** Cuánto se parece un jugador a un perfil, comparado con otros de su puesto y su misma media. */
  function profileScore(norms, player, pos, profile) {
    const z = norms.profiles[pos][profile.id].z(T.mix(player, profile.weights), rate(player, pos));
    return z + (player.pos === pos && profile.styles.includes(player.style) ? .6 : 0);
  }
  const bestProfile = (norms, player, pos) => T.PROFILES[pos].map(row => T.profile(pos, row[0])).map(profile => ({ profile, z: profileScore(norms, player, pos, profile) })).sort((a, b) => b.z - a.z)[0];

  /* ---------- Plantel ---------- */

  function analyze(club, tactic, norms) {
    const slots = tactic.slots, own = tactic.original && club.lineup && club.lineup.every(Boolean) ? club.lineup : null;
    const lineup = own || assign(slots, club.squad), inside = new Set(lineup), rest = club.squad.filter(player => !inside.has(player));
    const second = assign(slots, rest), roles = {};
    slots.forEach(slot => { roles[slot.pos] ||= T.role(tactic, slot.pos); });
    const places = slots.map((slot, index) => {
      let starter = lineup[index], backup = second[index] && slotRate(second[index], slot) ? second[index] : null;
      // Si en el banco hay alguien mejor para ese lugar, no hace falta salir a buscar un titular.
      if (starter && backup && slotRate(backup, slot) > (slotRate(starter, slot) || rate(starter, slot.pos))) [starter, backup] = [backup, starter];
      if (backup && !slotRate(backup, slot)) backup = null;
      const value = starter ? slotRate(starter, slot) || rate(starter, slot.pos) : 0, backupValue = backup ? slotRate(backup, slot) : 0;
      const heirs = club.squad.filter(player => player !== starter && player.age <= 26 && slotRate(player, slot) && (!inside.has(player) || player === backup || player.pos === slot.pos)).sort((a, b) => slotRate(b, slot) - slotRate(a, slot));
      return { slot, index, starter, value, backup, backupValue, natural: Boolean(starter && slotRate(starter, slot)), z: norms.starters[slot.pos].z(value, club.level), gap: value - backupValue, heir: heirs[0] || null };
    });
    const level = club.level, missing = [];
    for (const fn of FUNCTIONS) {
      const value = measure(fn, slots, lineup), ask = fn.pide(tactic);
      if (value === null) continue;
      const z = norms.functions[fn.id].z(value, level);
      if (z < -.7 && -z * ask > .62) missing.push({ fn, value, z, ask, usual: Math.round(norms.functions[fn.id].at(level)), severity: clamp(24 + -z * ask * 24, 0, 88) });
    }
    return { club, tactic, lineup, places, roles, missing, level, needs: findNeeds(club, places, missing, norms, tactic) };
  }

  const need = (type, place, severity, reasons) => ({ type, pos: place.slot.pos, place, severity: clamp(severity, 0, 96), reasons });
  const say = (text, values = {}) => ({ text, values });

  function findNeeds(club, places, missing, norms, tactic) {
    const found = [];
    for (const place of places) {
      const { slot, starter, backup, value, backupValue, gap, z, heir } = place, pos = slot.pos;
      if (!starter || !place.natural) {
        found.push(need('titular', place, 90, [starter ? say('{jugador} juega ahí fuera de su puesto', { jugador: starter.name }) : say('No tenés a nadie para ese puesto')]));
        continue;
      }
      if (z < -.75) found.push(need('titular', place, 30 - z * 26, [say('{jugador} tiene {media}: es el punto más flojo para el nivel del equipo', { jugador: starter.name, media: value })]));
      const usual = norms.gaps[pos];
      if (!backup) found.push(need('suplente', place, 54, [say('{jugador} no tiene suplente', { jugador: starter.name })]));
      else if (gap >= usual + 4) found.push(need('suplente', place, 26 + (gap - usual) * 3.2, [say('De {jugador} ({media}) a su suplente, {suplente} ({mediaSuplente}), la diferencia es de {puntos}', { jugador: starter.name, media: value, suplente: backup.name, mediaSuplente: backupValue, puntos: gap })]));
      const limit = VETERAN[pos];
      if (starter.age >= limit && !(heir && slotRate(heir, slot) >= value - 5)) {
        const values = { jugador: starter.name, edad: starter.age, suplente: backup?.name, mediaSuplente: backupValue };
        const years = Math.min(5, starter.age - limit);
        found.push(need('sucesor', place, 40 + years * 5 + (backup ? clamp((gap - usual) * 2.6, 0, 26) : 20) + clamp(value - norms.starters[pos].at(club.level), 0, 6), [
          !backup ? say('{jugador} tiene {edad} años y no hay nadie detrás', values)
            : backup.age <= 21 && gap > 5 ? say('{jugador} tiene {edad} años y {suplente} ({mediaSuplente}) todavía está verde', values)
              : say('{jugador} tiene {edad} años y su suplente, {suplente}, llega a {mediaSuplente}', values),
        ]));
      }
    }
    for (const lack of missing) {
      const options = places.filter(place => lack.fn.target.includes(place.slot.pos) && place.starter);
      if (!options.length) continue;
      const place = options.sort((a, b) => lack.fn.target.indexOf(a.slot.pos) - lack.fn.target.indexOf(b.slot.pos) || a.value - b.value)[0];
      // Entre los puestos que pueden resolverlo, el que peor cubre esa función; a igualdad, el más natural.
      const worst = options.reduce((best, option) => T.trait(option.starter, lack.fn.trait) < T.trait(best.starter, lack.fn.trait) - 6 ? option : best, place);
      const pos = worst.slot.pos, id = typeof lack.fn.profile === 'string' ? lack.fn.profile : lack.fn.profile[pos] || lack.fn.profile['*'];
      const reason = topReason(tactic, pos, lack.fn.trait);
      found.push({ ...need('perfil', worst, lack.severity, [say(lack.fn.title), reason ? say('Lo pide tu táctica: {motivo}', { motivo: reason }) : say('{rasgo}: {valor}; lo normal a este nivel es {normal}', { rasgo: T.TRAITS[lack.fn.trait][0], valor: Math.round(lack.value), normal: lack.usual })]), lack, profile: T.profile(pos, id) });
    }
    // Un pedido por puesto: manda el más grave y los demás lo refuerzan. Los dos laterales o extremos cuentan por separado.
    const byPos = new Map();
    found.sort((a, b) => b.severity - a.severity).forEach(item => {
      const main = byPos.get(item.pos);
      if (!main) { byPos.set(item.pos, item); return; }
      main.severity = Math.min(97, main.severity + item.severity * .12);
      if (item.type !== main.type && main.reasons.length < 3) main.reasons.push(item.reasons[0]);
      if (item.profile && !main.profile) { main.profile = item.profile; main.lack = item.lack; }
    });
    const list = [...byPos.values()].sort((a, b) => b.severity - a.severity);
    // Un plantel parejo igual tiene por dónde crecer: se completa con los puestos relativamente más flojos.
    for (const place of [...places].sort((a, b) => a.z - b.z)) {
      if (list.length >= 3) break;
      if (!list.some(item => item.pos === place.slot.pos)) list.push(need('titular', place, 22, [say('El plantel está cubierto: {jugador} ({media}) es donde más se puede crecer', { jugador: place.starter.name, media: place.value })]));
    }
    return list;
  }

  function topReason(tactic, pos, key) {
    return T.role(tactic, pos).reasons[key]?.text || '';
  }

  /* ---------- Realismo ---------- */

  /* Diferencia entre la media del fichaje y el nivel del comprador (percentiles 50, 75 y 95) según la edad, medida en 581
     fichajes reales de 2026 entre clubes de la base. */
  const LEVELS = [[21, [-6.6, -3.8, .2]], [25, [-2.7, -1.5, .7]], [29, [-2.3, -.3, 1.7]], [32, [-1.6, .2, 3.1]], [99, [-.8, 1.2, 3.6]]];
  // Cortes medidos con fichajes reales: 7 de cada 10 pasan el primero y 9 de cada 10 el segundo.
  const REAL = { realista: 78, posible: 62, dificil: 45 };
  const SELLER = [[21, 11.5], [25, 9.5], [29, 6.2], [32, 6.8], [99, 6.4]];
  const byAge = (table, age) => table.find(([limit]) => age <= limit)[1];
  function curve(value, points) {
    if (value <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) if (value <= points[i][0]) { const [x0, y0] = points[i - 1], [x1, y1] = points[i]; return y0 + (y1 - y0) * (value - x0) / (x1 - x0); }
    return points[points.length - 1][1];
  }

  /** Mercado del club: el propio si está medido; si no, el promedio de los clubes de su país; si no, el de su región. */
  function marketOf(club, market, base) {
    if (club.market) return club.market;
    const twin = base.clubs.get(club.id), linked = club.linked !== false && twin, own = linked && market.clubes[club.id];
    if (own) return club.market = { ...own, scope: 'club' };
    const country = club.country, average = (list, scope) => {
      const join = key => { const sum = {}; list.forEach(row => { for (const id in row[key]) sum[id] = (sum[id] || 0) + row[key][id] / list.length; }); return sum; };
      const result = { scope, edad: [0, 1, 2, 3, 4].map(index => mean(list.map(row => row.edad[index]))) };
      for (const key of ['local', 'repatria', 'extranjeros', 'ex', 'cesion', 'jovenes', 'veteranos']) result[key] = mean(list.map(row => row[key]));
      return { ...result, paises: scope === 'pais' ? join('paises') : { [country]: result.local }, nac: scope === 'pais' ? join('nac') : { [country]: 1 - result.extranjeros } };
    };
    const measured = [...base.clubs.values()].filter(row => market.clubes[row.id]), rows = list => list.map(row => market.clubes[row.id]);
    const national = country ? measured.filter(row => row.country === country) : [];
    if (national.length >= 4) return club.market = average(rows(national), 'pais');
    const area = D.region(country), regional = country && area ? measured.filter(row => D.region(row.country) === area) : [];
    return club.market = average(rows(regional.length ? regional : measured), country ? 'region' : 'ninguno');
  }

  // Las razones a favor acercan a 100 sin llegar: ningún fichaje es seguro.
  const approach = (value, bonus) => bonus > 0 ? value + (100 - value) * Math.min(.75, bonus / 45) : value + bonus;

  /** Qué tan creíble es que ese club fiche a ese jugador, de 0 a 100, con los hechos que lo explican. */
  function realism(player, club, ctx, goal = '') {
    const facts = [], add = (weight, tone, text, values) => { if (values?.pais !== '') facts.push({ weight, tone, ...say(text, values) }); };
    const market = marketOf(club, ctx.market, ctx.base), seller = player.club, home = club.country, links = player.linked && club.linked !== false ? ctx.links[player.id] : null;
    const rule = club.linked !== false && ctx.identity[club.id];
    if (rule && !allowed(rule, player, links)) return { score: 0, blocked: true, facts: [] };
    if (rule) add(12, 'good', rule.motivo);

    const lastYear = links?.c?.[club.id], formed = links?.f === club.id, back = Boolean(lastYear || formed), abroad = Boolean(home) && player.country === home && seller.country !== home;
    // Quien vuelve a su casa acepta bajar un escalón.
    const delta = player.overall - club.level - (back && player.age >= 29 ? 1.5 : 0), [mid, high, top] = byAge(LEVELS, player.age);
    let level = curve(delta, [[mid, 100], [high, 88], [top, 58], [top + 2, 32], [top + 4, 10], [top + 7, 0]]);
    const step = seller.level - club.level, limit = byAge(SELLER, player.age), weight = player.overall - seller.level;
    if (step > 1.5) {
      // Un club más fuerte suelta a los que no son importantes para él.
      level -= clamp(step * Math.max(0, weight + 3) * 1.5, 0, 45) + Math.max(0, step - limit) * 9;
      if (weight > -1.5 && step > 2.5) add(9, 'bad', 'Es importante en un club más fuerte');
      else if (step > 4 && weight < -4) add(4, 'good', 'Tiene poco lugar en {club}', { club: seller.name });
    } else if (step > -3 && weight > -3) {
      level -= clamp(10 + weight * 3, 6, 26);
      if (weight > -1) add(6, 'bad', 'Es importante en un club de tu mismo nivel');
    }
    // Quien es figura donde está no cambia de club para mirar desde el banco.
    if (goal === 'suplente' && weight > -1.5 && step > -7) { level -= 30; add(9, 'bad', 'Es titular donde está: difícil que venga al banco'); }
    level = clamp(level);
    if (delta > top + .5) add(10, 'bad', 'Está por encima de lo que suele fichar un club de tu nivel');
    else if (delta > high) add(5, 'bad', 'Sería un fichaje ambicioso para tu nivel');

    const share = seller.country ? market.paises[seller.country] || 0 : 0, nation = market.nac[player.country] || 0;
    const near = D.region(seller.country) && D.region(seller.country) === D.region(home), sameNear = D.region(player.country) === D.region(home);
    const local = Boolean(home) && seller.country === home;
    const route = local ? 30 + 70 * (1 - Math.exp(-market.local / .28)) : Math.max(near ? 30 : 12, 100 * (1 - Math.exp(-share / .06)));
    const origin = Math.max(sameNear ? 30 : 12, 100 * (1 - Math.exp(-nation / .07)));
    const [p10, , , , p90] = market.edad, ageFit = player.age < p10 ? 100 - (p10 - player.age) * 16 : player.age > p90 ? 100 - (player.age - p90) * 13 : 100;
    // Las dos condiciones a la vez: comprar en un país no quiere decir fichar a cualquiera de los que juegan ahí.
    const affinity = home ? .82 * Math.sqrt(route * origin) + .18 * clamp(ageFit) : 50;
    const percent = value => Math.round(value * 100);
    if (market.scope !== 'ninguno' && home) {
      const own = market.scope === 'club';
      if (local && own && market.local >= .35) add(5, 'good', 'Está en tu mismo país, de donde viene el {p}% de los fichajes del club', { p: percent(market.local) });
      else if (local) add(3, 'good', 'Ya juega en tu país');
      else if (share >= .05 && (nation >= .02 || sameNear)) add(5 + share * 10, 'good', own ? 'El club compra seguido en {pais}: {p}% de sus fichajes' : 'Los clubes de tu país compran seguido en {pais}', { pais: D.countryName(seller.country), p: percent(share) });
      else if (own && share < .012 && !near) add(5, 'bad', 'El club casi no ficha en {pais}', { pais: D.countryName(seller.country) });
      if (own && !abroad && player.country !== home && nation >= .05) add(3 + nation * 8, 'good', 'Es de {pais}, un origen habitual en el club', { pais: D.countryName(player.country) });
      if (own && !local && !sameNear && nation < .012) add(7, 'bad', 'El club casi no ficha jugadores de {pais}', { pais: D.countryName(player.country) });
      if (own && player.age > p90 + 1) add(5, 'bad', 'El club casi no ficha jugadores de más de {n} años', { n: Math.round(p90) });
      if (own && player.age <= 21 && market.jovenes >= .3) add(4, 'good', 'El club apuesta por los jóvenes: {p}% de sus fichajes tiene menos de 22', { p: percent(market.jovenes) });
    }
    let bonus = 0;
    if (back) {
      bonus += 8 + 16 * Math.min(1, market.ex / .25);
      if (formed) add(14, 'good', 'Se formó en el club');
      else add(13, 'good', 'Ya estuvo en el club');
    }
    if (abroad) {
      bonus += 12 * Math.min(1, market.repatria / .3);
      if (market.scope === 'club' && market.repatria >= .2) add(9, 'good', 'Puede volver a su país: el {p}% de los fichajes del club son repatriaciones', { p: percent(market.repatria) });
      else if (!back) add(4, 'good', 'Puede volver a su país');
    }
    const arrived = ctx.save ? '' : links?.u;
    if (arrived) { bonus -= arrived >= '2026-06' ? 28 : 16; add(8, 'bad', 'Acaba de llegar a {club}', { club: seller.name }); }
    if (ctx.save && player.contract) {
      const left = player.contract - ctx.save.year;
      if (left <= 1) { bonus += 12; add(8, 'good', 'Termina contrato en {n}', { n: player.contract }); } else if (left >= 4) { bonus -= 5; add(3, 'bad', 'Tiene contrato hasta {n}', { n: player.contract }); }
    }
    const score = Math.round(clamp(Math.min(approach(.58 * level + .42 * affinity, bonus), level + 10), 1, 97));
    const label = score >= REAL.realista ? ['Realista', 'easy'] : score >= REAL.posible ? ['Posible', 'easy'] : score >= REAL.dificil ? ['Difícil', 'medium'] : ['Muy difícil', 'hard'];
    return { score, level, affinity, label: label[0], tone: label[1], facts: facts.sort((a, b) => b.weight - a.weight), back, formed, abroad, local, share, scope: market.scope, arrived: Boolean(arrived) };
  }

  /** Políticas estrictas y documentadas (identidad.json). */
  function allowed(rule, player, links) {
    if (rule.nacionalidad && player.country !== rule.nacionalidad) return false;
    if (rule.excluidos?.includes(player.id)) return false;
    return !rule.formados || Boolean(links && (rule.zona && links.z === rule.zona || rule.formados.includes(links.f) || links.c?.[rule.club]));
  }

  /* ---------- Candidatos ---------- */

  const GOALS = {
    titular: { label: 'Titular', range: [1, 99] },
    suplente: { label: 'Suplente', range: [-8, -1] },
    sucesor: { label: 'Recambio joven', range: [-7, 99], maxAge: 26 },
    promesa: { label: 'Promesa', range: [-22, 99], maxAge: 20 },
    experiencia: { label: 'Con experiencia', range: [-6, 99], minAge: 30 },
    todos: { label: 'Todos', range: [-99, 99] },
  };
  const goalOf = type => type === 'perfil' ? 'todos' : type;

  /** Cuánto le sirve al puesto: rasgos que pide la táctica frente a otros de su misma media (50 es lo normal). */
  function fitter(analysis, pos, norms) {
    const role = analysis.roles[pos] ||= T.role(analysis.tactic, pos);
    role.line ||= line((norms.byPos[pos] || []).map(player => [player.overall, T.mix(player, role.weights)]));
    return player => {
      const z = role.line.z(T.mix(player, role.weights), rate(player, pos));
      const style = player.pos === pos && role.profiles.some(profile => profile.styles.includes(player.style));
      return clamp(50 + z * 20 + (style ? 6 : 0));
    };
  }

  /**
   * Candidatos para un puesto. `request`: { pos, goal, place, profile, filters }.
   * El orden combina lo deportivo (mejora, encaje y perfil) con el realismo; nunca sólo la media.
   */
  function search(analysis, request, ctx) {
    const { club, tactic } = analysis, { norms } = ctx, { pos, profile, need: wanted } = request, goal = GOALS[request.goal] || GOALS.todos, f = request.filters || {};
    const place = request.place || analysis.places.filter(item => item.slot.pos === pos).sort((a, b) => a.value - b.value)[0] || null;
    const reference = place?.starter ? place.value : Math.round(norms.starters[pos].at(club.level)), fit = fitter(analysis, pos, norms);
    const rivals = new Set(club.rivals), result = [];
    const number = value => value === '' || value === undefined || value === null ? null : Number(value);
    const minAge = Math.max(number(f.minAge) ?? 0, goal.minAge || 0), maxAge = Math.min(number(f.maxAge) ?? 99, goal.maxAge || 99);
    for (const player of ctx.data.players) {
      if (player.club === club || player.club.id === club.id || rivals.has(player.club.id) || player.club.rivals.includes(club.id) || !canPlay(player, pos)) continue;
      if (player.age < minAge || player.age > maxAge) continue;
      const value = rate(player, pos), delta = value - reference;
      if (delta < goal.range[0] || delta > goal.range[1] || delta < -26) continue;
      if (number(f.minOverall) !== null && value < +f.minOverall || number(f.maxOverall) !== null && value > +f.maxOverall) continue;
      if (f.market === 'pais' && player.club.country !== club.country || f.market === 'liga' && (player.club.leagueId !== club.leagueId || !club.leagueId) || f.market === 'region' && D.region(player.club.country) !== D.region(club.country)) continue;
      const own = profile ? profileScore(norms, player, pos, profile) : 0;
      if (profile && (own < .45 || request.strict && own < .9)) continue;
      const real = realism(player, club, ctx, request.goal);
      if (real.blocked || real.score < REAL.dificil - 5) continue;
      const quality = request.goal === 'promesa' || request.goal === 'sucesor' ? clamp(52 + (delta + Math.max(0, 24 - player.age) * 1.1) * 4.5) : request.goal === 'suplente' ? clamp(88 + delta * 4) : clamp(52 + delta * 6.5);
      const tactical = fit(player), natural = player.pos === pos;
      const sporting = profile ? .45 * quality + .3 * tactical + .25 * clamp(50 + own * 22) : .62 * quality + .38 * tactical;
      result.push({ player, pos, value, delta, tactical: Math.round(tactical), profileZ: own, real, natural, score: .56 * sporting + .44 * real.score - (natural ? 0 : 5) + (wanted?.type === 'sucesor' ? clamp(27 - player.age, 0, 6) : 0) - (request.goal === 'experiencia' ? 0 : Math.max(0, player.age - (pos === 'GK' ? 36 : 33)) * 3) });
    }
    const orders = { recomendados: (a, b) => b.score - a.score, realismo: (a, b) => b.real.score - a.real.score || b.score - a.score, media: (a, b) => b.value - a.value || b.score - a.score, edad: (a, b) => a.player.age - b.player.age || b.score - a.score };
    return { items: result.sort(orders[f.sort] || orders.recomendados), place, reference, tactic };
  }

  /** El motivo principal, en una frase sobre este jugador y este club. */
  function explain(item, analysis, ctx, request = {}) {
    const { player, pos, value, delta } = item, role = analysis.roles[pos], place = request.place || analysis.places.filter(row => row.slot.pos === pos).sort((a, b) => a.value - b.value)[0], said = request.said || new Set();
    const sport = [], starter = place?.starter, backup = place?.backup, type = request.need?.type;
    if (type === 'sucesor' && starter) sport.push(delta >= 0 ? say('A los {edad} ya rinde como {titular}', { edad: player.age, titular: starter.name }) : say('A los {edad} está a {n} de {titular}: puede heredarle el puesto', { edad: player.age, n: -delta, titular: starter.name }));
    else if (type === 'suplente' && delta < 0) sport.push(backup ? say('+{n} de media sobre el suplente, {suplente}', { n: value - place.backupValue, suplente: backup.name }) : say('Cubre el lugar que hoy no tiene suplente'));
    else if (starter && place.natural) {
      if (delta > 0) sport.push(say('+{n} de media sobre {titular}', { n: delta, titular: starter.name }));
      else if (delta === 0) sport.push(say('Rinde lo mismo que {titular}', { titular: starter.name }));
      else if (backup && value > place.backupValue) sport.push(say('+{n} de media sobre el suplente, {suplente}', { n: value - place.backupValue, suplente: backup.name }));
      else if (player.age <= 21) sport.push(say('Tiene {edad} años y margen para crecer junto a {titular}', { edad: player.age, titular: starter.name }));
      else sport.push(say('Suma una variante detrás de {titular}', { titular: starter.name }));
    } else sport.push(say('Es natural del puesto que hoy no cubrís'));
    // Rasgo que más lo distingue entre los que pide la táctica.
    const keys = request.need?.lack ? [request.need.lack.fn.trait] : [];
    const usual = key => { const rows = role.usual ||= {}; return rows[key] ||= line((ctx.norms.byPos[pos] || []).map(row => [row.overall, T.trait(row, key)])); };
    const strong = [...new Set([...Object.keys(role.weights), ...keys])].map(key => ({ key, value: T.trait(player, key), z: usual(key).z(T.trait(player, key), value), reason: role.reasons[key]?.text })).filter(row => row.value >= 60)
      .sort((a, b) => (keys.includes(b.key) ? 5 : 0) - (keys.includes(a.key) ? 5 : 0) || (b.z + (b.reason ? .8 : 0)) * (role.weights[b.key] || .1) ** .4 - (a.z + (a.reason ? .8 : 0)) * (role.weights[a.key] || .1) ** .4);
    // Dentro de una misma terna no se repite el argumento si el jugador tiene otro igual de bueno.
    const top = strong.find(row => keys.includes(row.key)) || strong.find(row => row.z > .5 && !said.has(row.key)) || strong[0];
    if (top) said.add(top.key);
    if (top && (top.z > .15 || keys.includes(top.key))) {
      const mine = starter && T.trait(starter, top.key);
      if (top.reason) sport.push(say('{rasgo}: {valor}, útil para {motivo}', { rasgo: T.TRAITS[top.key][0], valor: top.value, motivo: top.reason }));
      else if (mine && top.value > mine + 2) sport.push(say('{rasgo}: {valor} contra {otro} de {titular}', { rasgo: T.TRAITS[top.key][0], valor: top.value, otro: mine, titular: starter.name }));
      else sport.push(say('{rasgo}: {valor}, lo mejor de su juego', { rasgo: T.TRAITS[top.key][0], valor: top.value }));
    }
    const first = tone => { const list = item.real.facts.filter(fact => fact.tone === tone); return list.find(fact => !said.has(fact.text)) || list[0]; };
    const positive = first('good'), negative = first('bad');
    const why = item.real.score >= REAL.posible ? positive || negative : negative || positive;
    if (why) said.add(why.text);
    return { sport, traits: strong.slice(0, 3).map(row => ({ label: T.TRAITS[row.key][0], value: row.value })), real: why || say('{media} de media en un equipo que promedia {nivel}: está a tu alcance', { media: player.overall, nivel: Math.round(analysis.level) }), profile: bestProfile(ctx.norms, player, pos).profile.label };
  }

  /** Lo que hace distinta a una opción dentro de una terna, sin repetir etiqueta. */
  function tag(item, first, used) {
    const { player, real } = item, labels = [
      [real.formed, 'Formado en el club'], [real.back, 'Conoce el club'], [first, 'El más indicado'], [player.age <= 21, 'Apuesta joven'], [real.abroad, 'Vuelve a casa'],
      [player.age >= 32, 'Experiencia'], [real.score < REAL.posible, 'Salto de calidad'], [item.delta >= 3, 'Mejora inmediata'], [!real.local && real.share < .03 && item.tactical >= 62, 'Fuera del radar'],
      [real.local, 'Mercado local'], [item.tactical >= 68, 'Encaje táctico'], [real.score >= 80, 'Opción segura'], [true, 'Alternativa'],
    ];
    const label = labels.find(([applies, text]) => applies && !used.has(text))?.[1] || 'Alternativa';
    used.add(label);
    return label;
  }

  /** Elige pocos y distintos: penaliza repetir club, país, liga, edad y perfil. */
  function pick(items, amount, taken = new Set()) {
    const pool = items.filter(item => !taken.has(item.player.id)).slice(0, 90), chosen = [];
    while (chosen.length < amount && pool.length) {
      let best = 0, top = -Infinity;
      pool.forEach((item, index) => {
        let score = item.score;
        for (const other of chosen) {
          const a = item.player, b = other.player;
          if (a.club === b.club) score -= 14;
          else if (a.club.leagueId === b.club.leagueId) score -= 4;
          if (a.country === b.country) score -= 3;
          if (Math.abs(a.age - b.age) <= 2) score -= 3;
          if (item.style ??= '', item.style && item.style === other.style) score -= 3;
        }
        if (score > top) { top = score; best = index; }
      });
      chosen.push(pool.splice(best, 1)[0]);
    }
    return chosen;
  }

  /** El plan: hasta cuatro refuerzos por orden de urgencia, con tres opciones cada uno, y algunas ideas aparte. */
  function plan(analysis, ctx) {
    const taken = new Set(), needs = [];
    for (const item of analysis.needs) {
      if (needs.length >= 4) break;
      if (item.severity < 34 && needs.length >= 3) break;
      const base = { pos: item.pos, place: item.place, need: item, profile: item.type === 'perfil' ? item.profile : null };
      const goal = item.type === 'perfil' ? 'todos' : item.type;
      let found = search(analysis, { ...base, goal }, ctx).items;
      // Un perfil que falta se resuelve con esa característica, no con la media: se exige por encima de lo que hay y de lo normal.
      const solves = row => item.type !== 'perfil' || T.trait(row.player, item.lack.fn.trait) >= Math.max(item.lack.usual, item.lack.value + 3);
      if (item.type === 'perfil') found = found.filter(row => row.delta >= -4 && solves(row));
      if (item.type === 'titular' && found.filter(row => row.delta >= 2 && row.real.score >= REAL.posible).length >= 3) found = found.filter(row => row.delta >= 2);
      if (item.type === 'suplente' && item.place.backup) found = found.filter(row => row.value >= item.place.backupValue + 2);
      const enough = found.filter(row => row.real.score >= REAL.posible);
      if (enough.length < 3) {
        // Sin suficientes opciones creíbles se afloja la exigencia deportiva, no el realismo.
        const wider = search(analysis, { ...base, profile: null, goal: 'todos' }, ctx).items.filter(row => row.delta >= (found.length ? -5 : -14) && solves(row) && (!item.place.backup || row.value > item.place.backupValue));
        const seen = new Set(found.map(row => row.player.id));
        found = [...found, ...wider.filter(row => !seen.has(row.player.id)).map(row => ({ ...row, score: row.score - 6 }))].sort((a, b) => b.score - a.score);
      }
      const options = pick(found, 3, taken);
      options.forEach(option => taken.add(option.player.id));
      const labels = new Set(), said = new Set(), profile = item.profile || analysis.roles[item.pos].profiles[0];
      needs.push({ ...item, profile, request: { ...base, goal }, options: options.map((option, index) => ({ ...option, tag: tag(option, index === 0, labels), why: explain(option, analysis, ctx, { need: item, place: item.place, said }) })) });
    }
    return { needs, ideas: ideas(analysis, ctx, taken) };
  }

  /** Ideas fuera del pedido: un regreso, un joven y alguien que encaja muy bien y no está en el mercado de siempre. */
  function ideas(analysis, ctx, taken) {
    const { club } = analysis, positions = [...new Set(analysis.tactic.slots.map(slot => slot.pos))], rows = [];
    for (const pos of positions) {
      const found = search(analysis, { pos, goal: 'todos' }, ctx).items.filter(item => item.natural && !taken.has(item.player.id) && item.real.score >= REAL.posible);
      rows.push(...found);
    }
    const chosen = [], used = new Set();
    const add = (list, label) => {
      const option = list.filter(item => !used.has(item.player.id) && !chosen.some(other => other.pos === item.pos || other.player.club === item.player.club))[0];
      if (!option) return;
      used.add(option.player.id);
      chosen.push({ ...option, tag: label, why: explain(option, analysis, ctx) });
    };
    const place = pos => analysis.places.filter(item => item.slot.pos === pos).sort((a, b) => a.value - b.value)[0];
    add(rows.filter(item => item.real.back && item.value > (place(item.pos)?.backupValue || 0)).sort((a, b) => b.score - a.score), 'El regreso');
    add(rows.filter(item => item.player.age <= 20 && item.value >= club.level - 12).sort((a, b) => b.value + b.real.score * .12 + b.tactical * .05 - (a.value + a.real.score * .12 + a.tactical * .05)), 'La joya');
    add(rows.filter(item => !item.real.local && !item.real.back && item.real.share < .05 && item.delta >= -1 && item.player.age <= 29).sort((a, b) => b.tactical + b.real.score * .7 - (a.tactical + a.real.score * .7)), 'Fuera del radar');
    add(rows.filter(item => item.player.age >= 31 && item.delta >= 0).sort((a, b) => b.score - a.score), 'La experiencia');
    return chosen.slice(0, 3);
  }

  /** Formación que mejor aprovecha un plantel del que no se conoce la táctica. */
  function suggestFormation(club, formations) {
    const neutral = T.neutral(), total = formation => { const { slots } = T.withFormation(neutral, formation); return assign(slots, club.squad).reduce((sum, player, index) => sum + (player ? slotRate(player, slots[index]) : 0), 0); };
    return { ...T.withFormation(neutral, formations.map(formation => [formation, total(formation)]).sort((a, b) => b[1] - a[1])[0][0]), original: true };
  }

  /** Mejores menores de 21 por media. */
  const prospects = (data, amount = 12) => data.players.filter(player => player.age >= 15 && player.age < 21).sort((a, b) => b.overall - a.overall || a.age - b.age || a.name.localeCompare(b.name)).slice(0, amount);
  const positionsOf = player => [player.pos, ...D.POSITIONS.filter(pos => pos !== player.pos && stat(player.row, pos) >= 2)];

  function createContext(base, { mercado, vinculos, identidad }, save = null) {
    return { base, data: save || base, norms: base.norms ||= buildNorms(base), market: mercado, links: vinculos, identity: identidad.clubes, save: save ? { year: save.date?.year || 0 } : null };
  }

  root.ScoutingMotor = { GOALS, canPlay, rate, slotRate, assign, analyze, search, explain, plan, realism, marketOf, prospects, positionsOf, createContext, bestProfile, goalOf, suggestFormation };
  if (typeof module === 'object' && module.exports) module.exports = root.ScoutingMotor;
})(globalThis);
