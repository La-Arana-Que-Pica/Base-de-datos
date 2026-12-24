'use strict';
/* Scouting Master League · táctica. Traduce la formación y las instrucciones de PES 2018 a lo que cada puesto necesita:
   qué rasgos pesan, qué perfil conviene y por qué. Fuentes del criterio en .claude/skills/laqp-website/scouting.md */
(root => {
  const POSITIONS = ['GK', 'CB', 'LB', 'RB', 'DMF', 'CMF', 'LMF', 'RMF', 'AMF', 'LWF', 'RWF', 'SS', 'CF'];
  const WIDE = ['LMF', 'RMF', 'LWF', 'RWF'], FULL = ['LB', 'RB'], MID = ['DMF', 'CMF'], FRONT = ['SS', 'CF'];

  /* Rasgos: combinaciones de atributos de PES. El tercer dato es la habilidad del jugador que los potencia. */
  const TRAITS = {
    velocidad: ['Velocidad', { Speed: .5, 'Explosive Power': .5 }],
    regate: ['Regate', { Dribbling: .6, 'Body Control': .2, 'Ball Control': .2 }],
    control: ['Control', { 'Ball Control': 1 }],
    pase: ['Pase corto', { 'Low Pass': 1 }, 'S13'],
    largo: ['Pase largo', { 'Lofted Pass': 1 }, 'S18'],
    centro: ['Centros', { 'Lofted Pass': .6, 'Controlled Spin': .4 }, 'S15'],
    creacion: ['Visión de juego', { 'Low Pass': .4, 'Lofted Pass': .2, 'Ball Control': .3, Dribbling: .1 }, 'S14'],
    definicion: ['Definición', { Finishing: .7, 'Attacking Prowess': .3 }, 'S12'],
    llegada: ['Llegada', { 'Attacking Prowess': 1 }],
    aereo: ['Juego aéreo', { Header: .45, Jump: .2, 'Physical Contact': .15, altura: .2 }, 'S07'],
    quite: ['Recuperación', { 'Ball Winning': .6, 'Defensive Prowess': .4 }],
    marca: ['Marca', { 'Defensive Prowess': 1 }, 'S23'],
    fisico: ['Físico', { 'Physical Contact': 1 }],
    resistencia: ['Resistencia', { Stamina: 1 }],
    arco: ['Reflejos', { Goalkeeping: .3, Reflexes: .5, Catching: .2 }],
    alcance: ['Alcance', { Coverage: .7, Jump: .3 }],
    salida: ['Despeje', { Clearing: .6, Goalkeeping: .4 }],
  };

  /** Valor de un rasgo, de 40 a 99. */
  function trait(player, key) {
    if (player.cache[key] !== undefined) return player.cache[key];
    const [, weights, skill] = TRAITS[key];
    let value = 0;
    for (const name in weights) value += weights[name] * (name === 'altura' ? Math.max(40, Math.min(99, 40 + (Number(player.row.Height) - 165) * 1.7)) : Number(player.row[name]) || 40);
    if (skill && String(player.row[skill]).toLowerCase() === 'true') value += 3;
    return player.cache[key] = Math.min(99, Math.round(value));
  }

  const BASE = {
    GK: { arco: .5, alcance: .3, salida: .2 },
    CB: { marca: .35, quite: .25, aereo: .25, fisico: .15 },
    LB: { marca: .22, quite: .2, velocidad: .22, resistencia: .16, centro: .2 },
    DMF: { quite: .35, marca: .2, pase: .2, resistencia: .15, fisico: .1 },
    CMF: { pase: .25, creacion: .2, resistencia: .2, quite: .2, control: .15 },
    LMF: { velocidad: .25, regate: .25, centro: .25, resistencia: .25 },
    AMF: { creacion: .35, control: .2, regate: .2, llegada: .25 },
    LWF: { velocidad: .3, regate: .3, definicion: .2, centro: .2 },
    SS: { definicion: .3, regate: .25, velocidad: .25, creacion: .2 },
    CF: { definicion: .4, llegada: .2, velocidad: .15, aereo: .15, fisico: .1 },
  };
  for (const [copy, from] of [['RB', 'LB'], ['RMF', 'LMF'], ['RWF', 'LWF']]) BASE[copy] = BASE[from];

  /* Perfiles por puesto: rasgos que los definen y estilos de juego de PES que los activan en ese puesto. */
  const PROFILES = {
    GK: [['reflejos', 'Arquero de reflejos', { arco: 1 }, [17]], ['adelantado', 'Arquero que cubre la espalda', { alcance: .6, salida: .4 }, [16]]],
    CB: [['rapido', 'Central rápido', { velocidad: .55, quite: .25, marca: .2 }, []], ['aereo', 'Central fuerte por arriba', { aereo: .65, fisico: .35 }, [9]], ['salida', 'Central con buena salida', { pase: .5, control: .3, largo: .2 }, [15]]],
    LB: [['ofensivo', 'Lateral que se proyecta', { velocidad: .3, centro: .35, regate: .15, resistencia: .2 }, [11]], ['defensivo', 'Lateral de marca', { marca: .4, quite: .4, fisico: .2 }, [12]], ['interior', 'Lateral que juega por dentro', { pase: .5, control: .3, quite: .2 }, []]],
    DMF: [['recuperador', 'Volante de recuperación', { quite: .5, marca: .2, resistencia: .15, fisico: .15 }, [8, 9]], ['organizador', 'Volante que organiza desde atrás', { pase: .4, control: .25, largo: .35 }, [15]]],
    CMF: [['mixto', 'Volante de ida y vuelta', { resistencia: .4, quite: .3, pase: .3 }, [7]], ['creador', 'Volante creador', { creacion: .7, control: .3 }, [14, 15]], ['llegador', 'Volante con llegada al gol', { llegada: .45, definicion: .35, resistencia: .2 }, [6]], ['recuperador', 'Volante de recuperación', { quite: .6, marca: .2, resistencia: .2 }, [9]]],
    LMF: [['desborde', 'Volante que desborda', { regate: .5, velocidad: .5 }, [4, 6]], ['centrador', 'Volante con buen centro', { centro: .75, resistencia: .25 }, [14]], ['carrilero', 'Carrilero de ida y vuelta', { resistencia: .35, quite: .35, velocidad: .3 }, [7, 11]]],
    AMF: [['creador', 'Enganche creativo', { creacion: .7, control: .3 }, [5, 14]], ['llegador', 'Mediapunta con gol', { llegada: .35, definicion: .4, velocidad: .25 }, [6, 2]]],
    LWF: [['desborde', 'Extremo que desborda', { regate: .5, velocidad: .5 }, [4]], ['goleador', 'Extremo con gol', { definicion: .65, llegada: .15, velocidad: .2 }, [4, 6]], ['asistidor', 'Extremo que asiste', { centro: .55, creacion: .45 }, [14]]],
    SS: [['movil', 'Segundo delantero rápido', { velocidad: .4, regate: .3, definicion: .3 }, [2, 6]], ['creador', 'Segundo delantero creativo', { creacion: .7, control: .3 }, [5, 14]]],
    CF: [['goleador', 'Goleador de área', { definicion: .8, llegada: .2 }, [1, 3]], ['rapido', 'Delantero rápido', { velocidad: .6, definicion: .25, regate: .15 }, [1, 2]], ['referente', 'Referente de área', { aereo: .6, fisico: .4 }, [3, 13]], ['asociado', 'Delantero que se asocia', { creacion: .55, regate: .25, control: .2 }, [14, 2]]],
  };
  for (const [copy, from] of [['RB', 'LB'], ['RMF', 'LMF'], ['RWF', 'LWF']]) PROFILES[copy] = PROFILES[from];
  const profile = (pos, id) => { const row = PROFILES[pos].find(item => item[0] === id); return { id: row[0], label: row[1], weights: row[2], styles: row[3] }; };

  /* Instrucciones: qué agregan a cada puesto y el motivo que se le cuenta a la persona. */
  const RULES = [
    [t => t.estilo === 0, 'jugar al contraataque', [[[...WIDE, ...FRONT], { velocidad: .3 }], [['AMF', ...MID], { largo: .12, velocidad: .08 }]]],
    [t => t.estilo === 1, 'jugar con posesión', [[[...MID, 'AMF'], { pase: .15, control: .15 }], [['CB', ...FULL], { pase: .12 }], [[...WIDE, 'SS'], { control: .1 }]]],
    [t => t.creacion === 0, 'salir con pase largo', [[['CF'], { aereo: .18, fisico: .12 }], [['CB', 'DMF'], { largo: .15 }]]],
    [t => t.creacion === 1, 'salir con pase corto', [[['CB', 'DMF', 'CMF'], { pase: .12, control: .05 }]]],
    [t => t.zona === 0, 'atacar por las bandas', [[FULL, { velocidad: .1, centro: .15 }], [WIDE, { regate: .1, centro: .12, velocidad: .08 }], [['CF'], { aereo: .15 }]]],
    [t => t.zona === 1, 'atacar por el centro', [[['AMF', 'SS', 'CMF'], { creacion: .18 }], [WIDE, { definicion: .12 }], [['CF'], { definicion: .1 }]]],
    [t => t.defensa === 0 || t.presion === 0, 'presionar arriba', [[[...MID, 'AMF', ...WIDE], { resistencia: .1, quite: .08 }], [FRONT, { resistencia: .08 }]]],
    [t => t.defensa === 1, 'defender con todo el equipo', [[WIDE, { resistencia: .12, quite: .08 }], [['CB'], { aereo: .08 }]]],
    [t => t.contencion === 0, 'recuperar por el centro', [[MID, { quite: .15 }]]],
    [t => t.contencion === 1, 'recuperar por las bandas', [[[...FULL, 'LMF', 'RMF'], { quite: .15 }]]],
    [t => t.linea >= 7, 'jugar con la línea defensiva alta', [[['CB'], { velocidad: .35 }], [FULL, { velocidad: .12 }], [['GK'], { alcance: .2, salida: .1 }]]],
    [t => t.linea <= 4, 'jugar con la línea defensiva baja', [[['CB'], { aereo: .2, marca: .05 }]]],
    [t => t.colocacion === 1, 'moverse con libertad', [[['AMF', 'SS', ...WIDE], { control: .06 }]]],
    [t => t.apoyo <= 3, 'jugar con apoyos cercanos', [[[...MID, 'AMF'], { pase: .1 }]]],
    [t => t.apoyo >= 7, 'jugar con apoyos lejanos', [[[...MID, 'CB'], { largo: .1 }]]],
    [t => t.filas >= 8, 'defender con las líneas juntas', [[[...FULL, ...WIDE], { velocidad: .06, resistencia: .08 }]]],
    [t => t.extra.includes(1), 'ensanchar la cancha', [[WIDE, { regate: .15, centro: .1 }]]],
    [t => t.extra.includes(2), 'jugar con falso nueve', [[['CF'], { creacion: .4, regate: .2 }], [WIDE, { definicion: .15 }]]],
    [t => t.extra.includes(3), 'jugar con falsos laterales', [[FULL, { pase: .3, control: .15 }]]],
    [t => t.extra.includes(4), 'soltar a los laterales', [[FULL, { velocidad: .15, centro: .2, resistencia: .1 }]]],
    [t => t.extra.includes(5), 'rotar por las bandas', [[[...WIDE, ...FULL], { velocidad: .08, resistencia: .1 }]]],
    [t => t.extra.includes(6), 'jugar al tiqui-taca', [[[...MID, 'AMF', 'SS'], { pase: .2, control: .2 }], [WIDE, { control: .12, pase: .1 }]]],
    [t => t.extra.includes(7), 'llenar el área en los centros', [[['CF'], { aereo: .25 }], [[...WIDE, ...FULL], { centro: .15 }]]],
    [t => t.extra.includes(9), 'jugar con falsos extremos', [[WIDE, { definicion: .22, creacion: .08 }], [FULL, { velocidad: .1, centro: .1 }]]],
    [t => t.extra.includes(10) || t.extra.includes(11), 'defender cerca del área', [[['CB'], { aereo: .15, fisico: .05 }]]],
    [t => t.extra.includes(12), 'presionar tras la pérdida', [[[...MID, 'AMF', ...WIDE, ...FRONT], { resistencia: .15, quite: .06 }]]],
    [t => t.extra.includes(13), 'hacer marcaje estrecho', [[['CB', ...FULL, 'DMF'], { quite: .1, marca: .1 }]]],
    [t => t.extra.includes(14), 'dejar un delantero para la contra', [[[...FRONT, ...WIDE], { velocidad: .15 }]]],
    [t => t.extra.includes(15), 'usar a los de banda como carrileros', [[WIDE, { resistencia: .2, quite: .15 }]]],
  ];

  const OPTIONS = {
    estilo: ['Estilo de ataque', [[0, 'Contraataque'], [1, 'Posesión']]],
    creacion: ['Creación', [[0, 'Pase largo'], [1, 'Pase corto']]],
    zona: ['Zona de ataque', [[0, 'Por bandas'], [1, 'Centro']]],
    colocacion: ['Posicionamiento', [[0, 'Mantener formación'], [1, 'Flexible']]],
    defensa: ['Estilo de defensa', [[0, 'Presión en la frontal'], [1, 'Defensa total']]],
    contencion: ['Zona de contención', [[0, 'Centro'], [1, 'Por bandas']]],
    presion: ['Presión', [[0, 'Agresivo'], [1, 'Conservador']]],
  };
  const RANGES = { apoyo: 'Zona de apoyo', linea: 'Línea defensiva', filas: 'Compactación' };
  const EXTRA_ATTACK = [[1, 'Pegados a la banda'], [2, 'Falso nueve'], [3, 'Laterales interiores'], [4, 'Laterales ofensivos'], [5, 'Rotación de banda'], [6, 'Tiki-taka'], [7, 'Centros al área'], [8, 'Defensivo'], [9, 'Falso extremo']];
  const EXTRA_DEFENCE = [[10, 'Acumular jugadores en el área'], [11, 'Línea defensiva retrasada'], [12, 'Presión tras pérdida'], [13, 'Marcaje estrecho'], [14, 'Delantero liberado'], [15, 'Extremos defensivos']];

  /** Nombre de una formación a partir de la profundidad de cada línea, como la dibuja el juego. */
  function shapeName(slots) {
    const depth = { GK: 0, CB: 1, LB: 1, RB: 1, DMF: 2, CMF: 3, LMF: 3, RMF: 3, AMF: 4, LWF: 5, RWF: 5, SS: 5, CF: 6 }, count = [0, 0, 0, 0, 0, 0, 0];
    slots.forEach(slot => count[depth[slot.pos]]++);
    const [, back, holding, middle, link, wide, striker] = count, wings = slots.filter(slot => slot.pos === 'LMF' || slot.pos === 'RMF').length;
    if (back === 3 || back >= 5) {
      const front = wide + striker;
      return link ? [back, holding + middle, link, front].join('-') : [back, holding + middle, front].join('-');
    }
    if (holding === 2 && middle === 2 && wings === 2 && link) return `${back}-2-${middle + link}-${wide + striker}`;
    if (link) return [back, holding + middle, link, wide + striker].join('-');
    if (holding === 1 && wings) return `${back}-1-${middle}-${wide + striker}`;
    return [back, holding + middle, wide + striker].join('-');
  }

  const place = (x, y) => ({ x: Math.max(6, Math.min(94, y / 104 * 100)), y: 97 - x * 1.93 });
  const clean = value => { const code = Number(value); return code >= 1 && code <= 15 ? code : 0; };

  /** Táctica principal del club tal como está en Spider Patch. */
  function fromRow(row) {
    const number = key => Number(row[`${key} F1`]) || 0, fluid = number('Fluida') === 1;
    const slots = Array.from({ length: 11 }, (_, index) => {
      const n = index + 1, pos = POSITIONS[number(`Posicion ${n}`)], ball = POSITIONS[Number(row[`Posicion ${n} F1 Con Balon`])];
      return { pos, alt: fluid && ball && ball !== pos && (pos === 'GK') === (ball === 'GK') ? ball : '', ...place(number(`Ubicacion X${n}`), number(`Ubicacion Y${n}`)) };
    });
    return {
      original: true, formation: shapeName(slots), slots,
      estilo: number('EstiloAtaque'), creacion: number('Creacion'), zona: number('ZonaAtaque'), colocacion: number('Colocacion'), apoyo: number('ZonaApoyo'),
      defensa: number('EstiloDefensa'), contencion: number('ZonaContencion'), presion: number('Presion'), linea: number('LineaDefensiva'), filas: number('CierreFilas'),
      extra: [...new Set(['ataque 1', 'ataque 2', 'defensa 1', 'defensa 2'].map(key => clean(row[`Avanzada ${key} F1`])).filter(Boolean))],
    };
  }

  const neutral = () => ({ original: false, formation: '', slots: [], estilo: 1, creacion: 1, zona: 0, colocacion: 1, apoyo: 5, defensa: 0, contencion: 0, presion: 0, linea: 5, filas: 6, extra: [] });
  const withFormation = (tactic, formation) => ({ ...tactic, formation: formation.id, slots: formation.slots.map(slot => ({ pos: slot.position, alt: '', x: slot.x, y: slot.y })) });

  /** Perfiles que conviene tener en un puesto, del más al menos importante para esta táctica. */
  function wanted(tactic, pos) {
    const t = tactic, has = code => t.extra.includes(code), count = tactic.slots.filter(slot => slot.pos === pos).length;
    const three = tactic.slots.filter(slot => slot.pos === 'CB').length >= 3, playmaker = tactic.slots.some(slot => slot.pos === 'AMF' || slot.pos === 'SS');
    const short = t.creacion === 1 && t.estilo === 1;
    switch (pos) {
      case 'GK': return t.linea >= 7 ? ['adelantado', 'reflejos'] : ['reflejos'];
      case 'CB': return t.linea >= 7 ? ['rapido', short ? 'salida' : 'aereo'] : t.linea <= 4 || t.defensa === 1 || has(10) ? ['aereo', short ? 'salida' : 'rapido'] : short ? ['salida', 'aereo'] : ['aereo', 'rapido'];
      case 'LB': case 'RB': return has(3) ? ['interior', 'defensivo'] : three || has(4) || has(9) || t.zona === 0 && t.contencion === 0 ? ['ofensivo', 'defensivo'] : ['defensivo', 'ofensivo'];
      case 'DMF': return count > 1 || !short || tactic.slots.filter(slot => slot.pos === 'CMF').length > 1 ? ['recuperador', 'organizador'] : ['organizador', 'recuperador'];
      case 'CMF': return tactic.slots.some(slot => slot.pos === 'DMF') ? playmaker ? ['mixto', 'creador'] : ['creador', 'mixto', 'llegador'] : ['recuperador', 'creador'];
      case 'LMF': case 'RMF': return three || has(15) ? ['carrilero', 'desborde'] : has(7) ? ['centrador', 'desborde'] : ['desborde', 'centrador'];
      case 'AMF': return t.estilo === 1 || has(6) ? ['creador', 'llegador'] : ['llegador', 'creador'];
      case 'LWF': case 'RWF': return has(9) || has(2) || t.zona === 1 ? ['goleador', 'desborde'] : has(7) ? ['asistidor', 'desborde'] : ['desborde', 'goleador'];
      case 'SS': return t.estilo === 0 || has(14) ? ['movil', 'creador'] : ['creador', 'movil'];
      default: return has(2) ? ['asociado', 'goleador'] : has(7) || t.creacion === 0 ? ['referente', 'goleador'] : t.estilo === 0 || has(14) ? ['rapido', 'referente'] : ['goleador', count > 1 ? 'referente' : 'rapido'];
    }
  }

  /** Lo que la táctica le pide a un puesto: pesos de cada rasgo, el motivo principal de cada uno y los perfiles. */
  function role(tactic, pos) {
    const weights = { ...BASE[pos] }, reasons = {};
    for (const [applies, reason, effects] of RULES) {
      if (!applies(tactic)) continue;
      for (const [positions, extra] of effects) if (positions.includes(pos)) for (const key in extra) {
        weights[key] = (weights[key] || 0) + extra[key];
        if (!reasons[key] || extra[key] > reasons[key].weight) reasons[key] = { text: reason, weight: extra[key] };
      }
    }
    const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
    for (const key in weights) weights[key] /= total;
    return { pos, weights, reasons, profiles: wanted(tactic, pos).map(id => profile(pos, id)) };
  }

  const mix = (player, weights) => { let sum = 0; for (const key in weights) sum += weights[key] * trait(player, key); return sum; };

  root.ScoutingTactica = { TRAITS, PROFILES, OPTIONS, RANGES, EXTRA_ATTACK, EXTRA_DEFENCE, RULES, trait, mix, profile, fromRow, neutral, withFormation, shapeName, role };
  if (typeof module === 'object' && module.exports) module.exports = root.ScoutingTactica;
})(globalThis);
