'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const search = require('../../js/database-search.js');
const root = path.resolve(__dirname, '../..');
const csv = fs.readFileSync(path.join(root, 'database/All players exported.csv'), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
const headers = csv.shift().split(';');
const names = csv.map(line => { const row = line.split(';'); return { id: row[headers.indexOf('Id')], name: row[headers.indexOf('Name')] }; }).filter(p => p.id && p.name);

test('variantes de J. Álvarez consultan registros reales y conservan ambigüedad', () => {
  const variants = ['J. Álvarez', 'J Alvarez', 'j. alvarez', 'J Álvarez', ' J.   Álvarez '];
  const expected = names.filter(p => search.normalize(p.name) === 'j alvarez').map(p => p.id).sort();
  assert.ok(expected.length, 'debe existir al menos un registro real compatible');
  for (const query of variants) {
    const exact = search.rank(names, query, p => p.name).filter(p => search.normalize(p.name) === 'j alvarez').map(p => p.id).sort();
    assert.deepEqual(exact, expected);
  }
  assert.ok(search.rank(names, 'Álvarez', p => p.name).length >= expected.length);
  console.log('Registros reales J. Álvarez:', names.filter(p => expected.includes(p.id)));
});

test('orden de relevancia y apellidos compuestos sin equivalencias inventadas', () => {
  const records = [{name:'Juan Alvarez'}, {name:'J. Álvarez'}, {name:'J. Alvarenga'}, {name:'J. de la Cruz'}, {name:'Juan de la Cruz'}, {name:'M. Álvarez'}];
  assert.deepEqual(search.rank(records, 'J Alvarez', p=>p.name).map(p=>p.name), ['J. Álvarez','Juan Alvarez']);
  assert.deepEqual(search.rank(records, 'J de la Cruz', p=>p.name).map(p=>p.name), ['J. de la Cruz','Juan de la Cruz']);
  assert.equal(search.score(search.prepare('Julian Alvarez Fernandez'),search.prepare('J Alvarez')),950);
  assert.equal(search.score(search.prepare('J. Alvarenga'), search.prepare('J Alvarez')),0);
});

test('la búsqueda usa solo identidad; club y nacionalidad no crean coincidencias', () => {
  const records = [{name:'J. Álvarez',club:'River Plate',nationality:'Argentina'}, {name:'M. Borja',club:'River Plate'}];
  assert.equal(search.rank(records,'River Plate',p=>p.name).length,0);
  assert.equal(search.rank(records,'Argentina',p=>p.name).length,0);
  assert.equal(search.rank(records,'River Plate',p=>p.club).length,2);
  assert.equal(search.prepare('J. Álvarez'),search.prepare('J. Álvarez'),'normalización cacheada');
});

test('los shells y ambos generadores no restauran el buscador superior', () => {
  for (const file of ['spider-patch-db/index.html','spider-patch-db/players/index.html','spider-patch-db/teams/index.html','spider-patch-db/competitions/index.html','Herramientas/Generadores/templates/spider-patch-db/hub.html','Herramientas/Generadores/generador_secciones.py','Herramientas/Mantenimiento/build-site.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(root,file),'utf8'), /id="search-container"/,file);
  }
  const page = fs.readFileSync(path.join(root,'spider-patch-db/index.html'),'utf8');
  assert.match(page,/class="db-home-search"/);
  assert.match(page,/showAllPlayersAndFocusSearch/);
});
