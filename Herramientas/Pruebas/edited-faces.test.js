const test = require('node:test');
const assert = require('node:assert/strict');
const faces = require('../../js/edited-faces.js');
test('authorship follows PES ID and excludes scans and false marks', () => {
  faces.configure([{Id:'1',Edited:'1'}, {Id:'2',Edited:'TRUE'}, {Id:'3',Edited:'true'}, {Id:'4',Edited:'0'}], [{Id:'3'}]);
  assert.equal(faces.isEdited({ID:'1'}), true);
  assert.equal(faces.isEdited({Id:'1'}), true);
  assert.equal(faces.isEdited('3'), false);
  assert.equal(faces.isScanned('3'), true);
  assert.match(faces.playerBadge('3'), /Cara original escaneada en PES 2018/);
  assert.equal(faces.full([{ID:'3'}]), true);
  assert.equal(faces.isEdited('4'), false);
  assert.equal(faces.isEdited('missing'), false);
  assert.equal(faces.full([]), false);
  assert.equal(faces.full([{ID:'1'},{Id:'2'}]), true);
  assert.equal(faces.full([{ID:'1'},{Id:'3'}]), true);
  const teams = [{id:'a',players:[{ID:'1'}]}, {id:'b',players:[{ID:'3'}]}];
  assert.equal(faces.fullLeague({teamIds:['a','b']},teams),true);
  assert.equal(faces.fullLeague({teamIds:['a','missing']},teams),false);
  assert.equal(faces.fullLeague({teamIds:[]},teams),false);
  assert.equal(faces.matches([{ID:'1'},{ID:'4'}], 'yes'), true);
  assert.equal(faces.matches([{ID:'1'},{ID:'4'}], 'full'), false);
  assert.equal(faces.matches([{ID:'4'}], 'no'), true);
});
test('profile and league CSV parsers expose rows in an object', () => {
  faces.configure({rows:[{Id:'1',Edited:'true'}]}, {rows:[]});
  assert.equal(faces.isEdited('1'),true);
});
test('missing registry does not invent authorship or negative filter matches', () => {
  faces.configure(null, []);
  assert.equal(faces.isEdited('1'),false);
  assert.equal(faces.matches([{ID:'1'}], 'no'),false);
  assert.equal(faces.badge(false),'');
  faces.configure([{Id:'1',Edited:'true'}],null);
  assert.equal(faces.full([{ID:'1'}]),false);
});
test('five origins follow the generator precedence', () => {
  faces.configure([{Id:'1',Edited:'1'},{Id:'2',Edited:'1'},{Id:'5',Edited:'1'}], [{Id:'3'}], [{Id:'4',Generated:'1'},{Id:'5',Generated:'1'},{Id:'7',Generated:'0'}], [{Id:'2',Id_Face:'99'},{Id:'8',Id_Face:'0'}]);
  assert.deepEqual(['1','2','3','4','5','6','7','8'].map(faces.origin), ['laqp','copied','scanned','generated','laqp','none','none','none']);
  assert.equal(faces.origin({Id:'6',Id_Face:'12'}), 'copied');
  assert.equal(faces.playerBadge('6'), '');
  for (const origin of ['laqp','generated','scanned','copied']) assert.match(faces.icon(origin), new RegExp(`laqp-face-icon is-${origin}`));
  assert.match(faces.playerBadge('4'), /aria-label="Cara generada automáticamente con el programa de LAqP"/);
  assert.equal(faces.isEdited('2'), true, 'LAqP filters keep the raw LAqP record');
});
