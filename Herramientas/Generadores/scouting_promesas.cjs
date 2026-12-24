/* Escribe en /tools/scouting-master-league/ los menores de 21 con mejor media de la base, para que la lista se lea y se
   indexe sin JavaScript. En el navegador, scouting.js la rehace con los datos del momento: nunca queda atrasada. Después de
   actualizar la base:  node Herramientas/Generadores/scouting_promesas.cjs   y luego paginas_localizadas.py y rutas.py */
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
globalThis.PES2018Overall = require('../../js/pes2018-overall.js');
require('../../js/scouting/tactica.js');
const Datos = require('../../js/scouting/datos.js'), Motor = require('../../js/scouting/motor.js');
const LABELS = vm.runInNewContext(`(${read('js/scouting/scouting.js').match(/const LABELS = ({.*?});/)[1]})`);
const table = name => Datos.parseCSV(read(`database/All ${name} exported.csv`));
const base = Datos.buildBase(table('players'), table('squads'), table('formations'), Datos.buildClubs(table('teams'), table('leagues')));
const players = Motor.prospects(base).map(player => ({ id: player.id, name: player.name, team: player.club.name, age: player.age, pos: Motor.positionsOf(player).slice(0, 3).map(pos => LABELS[pos]).join(' · '), overall: player.overall }));

const esc = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const slug = vm.runInNewContext(`${read('js/site.js').match(/function laqpSlugify[\s\S]*?\n}/)[0]};laqpSlugify`);
const gameId = id => Number(id) >= 0x40000000 && Number(id) < 0x80000000 ? Number(id) - 0x40000000 : Number(id);
const image = id => ['player_' + gameId(id), id].map(file => `img/players/${file}.webp`).find(file => fs.existsSync(path.join(ROOT, file))) || 'img/players/default.webp';
const missing = [];
const item = player => {
  const url = `spider-patch-db/players/${slug(player.name)}-${player.id}/`;
  if (!fs.existsSync(path.join(ROOT, url, 'index.html'))) missing.push(url);
  return `<li><a href="/${url}"><img src="/${image(player.id)}" width="48" height="48" alt="" loading="lazy"><span><strong>${esc(player.name)}</strong><small><span>${player.age} años</span> · <span>${player.pos}</span></small><small>${esc(player.team)}</small></span><b>${player.overall}</b></a></li>`;
};
const html = players.map(item).join('');
if (missing.length) { console.error('Sin ficha en la base:', missing); process.exit(1); }

const page = path.join(ROOT, 'tools/scouting-master-league/index.html');
const before = fs.readFileSync(page, 'utf8');
const after = before.replace(/<!-- promesas:inicio -->[\s\S]*?<!-- promesas:fin -->/, () => `<!-- promesas:inicio -->${html}<!-- promesas:fin -->`);
if (!after.includes(html)) throw new Error('Falta la marca de promesas en la página.');
if (after !== before) fs.writeFileSync(page, after);

// Nombres propios: van a la tabla de textos como filas sin traducir.
const texts = path.join(ROOT, 'Herramientas/Recursos/Paginas/scouting.json');
const rows = JSON.parse(fs.readFileSync(texts, 'utf8')), known = new Set(rows.map(row => row[0]));
for (const player of players) for (const value of [player.name, player.team]) if (!known.has(value)) { known.add(value); rows.push([value]); }
fs.writeFileSync(texts, '[\n' + rows.map(row => JSON.stringify(row)).join(',\n') + '\n]\n');
console.log(players.map(player => `${player.name} ${player.age} ${player.overall}`).join(', '));
