'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const formations = require('../../js/lineup-builder/builder-formations');
const values = require('../../js/lineup-builder/builder-transfer-value');
const builder = require('../../js/lineup-builder/squad-builder');

test('las formaciones tienen once slots únicos y coordenadas porcentuales válidas', () => {
  assert.equal(formations.formations.length, 12);
  formations.formations.forEach(formation => {
    assert.equal(formation.slots.length, 11, formation.id);
    assert.equal(new Set(formation.slots.map(slot => slot.id)).size, 11, formation.id);
    formation.slots.forEach(slot => {
      assert.ok(slot.x >= 0 && slot.x <= 100);
      assert.ok(slot.y >= 0 && slot.y <= 100);
    });
  });
});

test('el precio estimado aplica overall, edad y redondeo legible', () => {
  const young = values.estimatedTransferFee({ overall: 80, age: 19 });
  const veteran = values.estimatedTransferFee({ overall: 80, age: 35 });
  assert.ok(young > veteran);
  assert.match(values.formatEstimatedMoney(young), /^~€[\d.]+[MKB]?$/);
  assert.equal(values.estimatedTransferFee({ overall: null, age: 20 }), 0);
});

test('el cambio de formación conserva jugadores sin duplicarlos', () => {
  const oldFormation = formations.byId['4-3-3'];
  const nextFormation = formations.byId['3-5-2'];
  const players = new Map([
    ['1', { id:'1', position:'GK', secondaryPositions:[] }],
    ['2', { id:'2', position:'CB', secondaryPositions:['RB'] }],
    ['3', { id:'3', position:'CF', secondaryPositions:['SS'] }],
  ]);
  const before = {
    gk: { playerId:'1' },
    rcb: { playerId:'2' },
    cf: { playerId:'3' },
  };
  const after = builder.remapAssignments(before, oldFormation, nextFormation, players);
  assert.deepEqual(new Set(Object.values(after).map(item => item.playerId)), new Set(['1','2','3']));
  assert.equal(Object.keys(after).length, 3);
  assert.equal(after.gk.playerId, '1');
  Object.entries(after).forEach(([slotId, assignment]) => {
    const slot = nextFormation.slots.find(item => item.id === slotId);
    assert.equal(assignment.x, slot.x);
    assert.equal(assignment.y, slot.y);
  });
});

test('el estado compartido mantiene Unicode, estructura mínima y coordenadas libres', () => {
  const input = { v:2, n:'Peña campeón', f:'4-2-3-1', x:[['gk','118340','101',12000000,47.3,88.6]] };
  assert.deepEqual(builder.decodeShareState(builder.encodeShareState(input)), input);
});

const views = require('../../js/lineup-builder/builder-views');
test('las vistas cenitales conservan coordenadas y tienen inversa exacta',()=>{
 for(const mode of ['classic','tactical']) for(const [x,y] of [[5,5],[50,50],[95,95],[23.7,81.2]]) {
  const point=views.project(mode,x,y),logical=views.unproject(mode,point.x,point.y);
  assert.ok(Math.abs(logical.x-x)<1e-10);assert.ok(Math.abs(logical.y-y)<1e-10);
 }
 assert.equal(views.normalize(null),'draft');assert.equal(views.normalize('old'),'draft');
});
test('las etiquetas de todos los idiomas reutilizan los mapas de la Database',()=>{
 const shared={};require('node:vm').runInNewContext(require('node:fs').readFileSync(require('node:path').join(__dirname,'../../js/pes2018-translations.js'),'utf8'),{window:shared});
 const spanish=shared.PES2018_OFFICIAL_I18N.spanishOverrides.positions;
 for(const [role,label] of Object.entries(spanish))assert.equal(views.positionLabel(role,'es',spanish),label);
 assert.equal(views.positionLabel('CB','es',spanish),'DEC');assert.equal(views.positionLabel('RMF','es',spanish),'MDD');
 assert.equal(views.positionLabel('CF','pt',{CF:'CA'}),'CA');assert.equal(views.positionLabel('CF','en',{CF:'CF'}),'CF');
 assert.equal(views.tone('GK'),'#ffe600');assert.equal(views.tone('CB'),'#36c9f5');assert.equal(views.tone('CMF'),'#79e329');assert.equal(views.tone('CF'),'#ff378e');
});
