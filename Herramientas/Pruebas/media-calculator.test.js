'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const api = require('../../js/pes2018-overall.js');
const references = require('./formula-medias/pes2018-reference-players.json').players;
const keys = Object.keys(api.LAQP_STAT_ALIASES);
const flat = value => Object.fromEntries(keys.map(key => [key, key === 'non_dom_leg_precision' ? 3 : value]));

test('independent PES 2018 references cover every position; report actual errors', t => {
  assert.equal(references.length, 34);
  let absoluteError = 0, exact = 0;
  for (const position of api.POSITIONS) {
    const players = references.filter(player => player.position === position);
    assert.ok(players.length, position);
    const errors = players.map(player => {
      assert.match(player.source, /\/pes-2018\/player\//);
      assert.deepEqual(Object.keys(player.stats), keys);
      const error = Math.abs(api.pes2018Overall(player.stats, position) - player.overall);
      assert.ok(error <= 1, `${player.name}: error ${error}`);
      absoluteError += error;
      exact += Number(error === 0);
      return error;
    });
    t.diagnostic(`${position}: n=${players.length}, MAE=${(errors.reduce((a,b)=>a+b,0)/players.length).toFixed(3)}, max=${Math.max(...errors)}, exact=${errors.filter(e=>!e).length}/${players.length}`);
  }
  assert.ok(absoluteError / references.length <= 0.1);
  assert.ok(exact / references.length >= 0.9);
  t.diagnostic(`TOTAL: MAE=${(absoluteError/references.length).toFixed(4)}, exact=${exact}/${references.length}`);
});

test('flat profiles: all positions, levels, integer rounding and limits', () => {
  const expected = {
    60:[50,53,55,55,55,53,53,53,54,54,54,54,53],
    70:[62,72,74,74,74,72,71,71,72,72,72,72,72],
    80:[74,87,89,89,89,86,86,86,87,87,87,87,87],
    90:[86,99,102,102,102,99,97,97,99,99,99,99,99],
  };
  for (const [value, result] of Object.entries(expected)) {
    assert.deepEqual(api.POSITIONS.map(p=>api.pes2018Overall(flat(Number(value)),p)), result);
  }
  for (const p of api.POSITIONS) {
    assert.equal(api.pes2018Overall(flat(40),p),40);
    let previous = 40;
    for (let value=40;value<=99;value++) {
      const score=api.pes2018Overall(flat(value),p);
      assert.ok(Number.isInteger(score) && score>=previous && score<=109);
      previous=score;
    }
  }
});

test('every individual attribute is monotonic through its entire input range', () => {
  for (const base of [60,70,80,90]) for (const key of keys.filter(k=>k!=='non_dom_leg_precision')) {
    const stats=flat(base);
    for (const p of api.POSITIONS) {
      let previous = 40;
      for (let value=40;value<=99;value++) {
        stats[key]=value;
        const result=api.pes2018Overall(stats,p);
        assert.ok(result>=previous, `${p}/${key}/${value}`);
        if(value>40) assert.ok(result-previous<=3, `${p}/${key}: disproportionate step`);
        previous=result;
      }
    }
  }
});

test('specialists value defensive, attacking, passing and goalkeeper attributes differently', () => {
  const gain = (p, attributes) => {
    const stats=flat(70);
    for(const key of attributes)stats[key]=99;
    return api.pes2018Overall(stats,p)-api.pes2018Overall(flat(70),p);
  };
  const defense=['defensive_prowess','ball_winning'];
  const attack=['attacking_prowess','finishing'];
  const passing=['low_pass','lofted_pass'];
  const keeper=['goalkeeping','catching','clearing','reflexes','coverage'];
  assert.ok(gain('CB',defense)>gain('CF',defense));
  assert.ok(gain('CF',attack)>gain('CB',attack));
  assert.ok(gain('CMF',passing)>gain('CF',passing));
  assert.ok(gain('GK',keeper)>gain('GK',attack));
  for(const key of keeper) assert.ok(gain('GK',[key])>0,key);
});

test('equivalent positions and familiarity remain consistent for varied profiles', () => {
  for(let n=0;n<100;n++) {
    const stats=Object.fromEntries(keys.map((key,i)=>[key,key==='non_dom_leg_precision'?1+n%4:40+(n*17+i*23)%60]));
    for(const [left,right] of [['LB','RB'],['LWF','RWF'],['LMF','RMF']]) {
      assert.equal(api.pes2018Overall(stats,left),api.pes2018Overall(stats,right));
      for(const familiarity of [0,1,2]) assert.equal(api.pes2018Overall(stats,left,'CF',familiarity),api.pes2018Overall(stats,right,'CF',familiarity));
    }
    for(const position of api.POSITIONS.filter(p=>p!=='CF')) {
      const ratings=[0,1,2].map(f=>api.pes2018Overall(stats,position,'CF',f));
      assert.ok(ratings[0]<=ratings[1]&&ratings[1]<=ratings[2]);
    }
  }
});

test('numeric strings are converted before aggregation; invalid input cannot yield NaN', () => {
  for(const ref of references) {
    const stats=Object.fromEntries(Object.entries(ref.stats).map(([k,v])=>[k,String(v)]));
    assert.equal(api.pes2018Overall(stats,ref.position),api.pes2018Overall(ref.stats,ref.position));
  }
  for(const value of [NaN,Infinity,-Infinity,'',undefined,null]) {
    assert.throws(()=>api.pes2018Overall({...flat(80),body_control:value},'CB'),/Invalid PES stat/);
  }
  for(const p of api.POSITIONS) {
    assert.equal(api.pes2018Overall(flat(-10),p),api.pes2018Overall(flat(40),p));
    assert.equal(api.pes2018Overall(flat(120),p),api.pes2018Overall(flat(99),p));
  }
});

function calculator() {
  const storage=new Map();
  const context={window:{PES2018Overall:api},document:{addEventListener(){},getElementById(){return null;},querySelectorAll(){return [];},querySelector(){return null;}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},setTimeout(){return 1;},clearTimeout(){},console};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root,'js/rating-calculator/media-calculator.js'),'utf8'),context);
  return {context,run:code=>vm.runInContext(code,context)};
}


test('fresh and partial UI states never invoke the engine or invent missing values',()=>{
 const {context,run}=calculator();
 let calls=0;
 context.window.PES2018Overall={...api,pes2018Overall(...args){calls++;return api.pes2018Overall(...args);}};
 assert.ok(run('mediaCalcPositionResults().every(r=>r.rounded===null)'));
 assert.equal(calls,0);
 run("fillMediaCalculatorStats(70,'field')");
 assert.equal(run('mediaCalcState.stats.goalkeeper'),null);
 assert.equal(calls,0);
 run("fillMediaCalculatorStats(80,'goalkeeper')");
 assert.equal(run('mediaCalcState.stats.speed'),70);
 assert.equal(run('mediaCalcState.stats.goalkeeper'),80);
 assert.ok(calls>0);
 for(const result of run('mediaCalcPositionResults()'))assert.equal(result.rounded,api.pes2018Overall(run('mediaCalcPesStats()'),result.position));
});
test('base players copy the same 23 attributes from either schema and retain no identity',()=>{
 const {context,run}=calculator();
 for(const ref of references)for(const columnIndex of [0,1]){
  const row={POS:api.POSITIONS.indexOf(ref.position)};
  for(const [key,value] of Object.entries(ref.stats)){const aliases=api.LAQP_STAT_ALIASES[key];row[aliases[Math.min(columnIndex,aliases.length-1)]]=String(value);}
  context.player={id:ref.id,name:ref.name,position:ref.position,raw:row};
  run('mediaCalcDatabase={players:[player]};loadMediaCalculatorPlayer(player.id);');
  assert.equal(run('mediaCalcState.loadedPlayer'),null);
  assert.equal(run('Object.keys(mediaCalcState.stats).length'),23);
  for(const [key,value] of Object.entries(run('mediaCalcState.stats'))){const canonical=({goalkeeper:'goalkeeping',place_kicking:'set_piece_taking',swerve:'curve'})[key]||key;assert.equal(value,ref.stats[canonical]);}
  const saved=run("JSON.parse(localStorage.getItem('laqp.mediaCalculator.v2'))");
  assert.deepEqual(Object.keys(saved).sort(),['selectedPosition','stats']);
 }
});
test('uniform fill scopes, empty adjustments and bounds are UI-only operations',()=>{
 const {run}=calculator();
 run('adjustAllMediaCalculatorStats(5)');
 assert.equal(run('Object.values(mediaCalcState.stats).every(v=>v===null)'),true);
 assert.equal(run("fillMediaCalculatorStats('', 'all')"),false);
 assert.equal(run("fillMediaCalculatorStats(100,'all')"),false);
 assert.equal(run("fillMediaCalculatorStats(80,'unknown')"),false);
 run("fillMediaCalculatorStats(50,'all');fillMediaCalculatorStats(80,'goalkeeper')");
 assert.equal(run('mediaCalcState.stats.finishing'),50);
 assert.equal(run('mediaCalcState.stats.reflexes'),80);
 for(const delta of [-5,-1,1,5]){run(`fillMediaCalculatorStats(70);adjustAllMediaCalculatorStats(${delta})`);assert.equal(run('Object.values(mediaCalcState.stats).every(v=>v==='+String(70+delta)+')'),true);}
 run("fillMediaCalculatorStats(99);adjustAllMediaCalculatorStats(5)");
 assert.equal(run('mediaCalcState.stats.speed'),99);
 run("fillMediaCalculatorStats(40);adjustAllMediaCalculatorStats(-5)");
 assert.equal(run('mediaCalcState.stats.speed'),40);
});
test('v2 migration keeps edited values, clears identity and retains blank fields',()=>{
 const {context,run}=calculator();
 context.saved={stats:{speed:77,goalkeeper:89},selectedPosition:'LB',goalkeeperMinimum:true,loadedPlayer:{id:'123',name:'Original',originalStats:{speed:75}}};
 run("localStorage.setItem('laqp.mediaCalculator.v2',JSON.stringify(saved));mediaCalcLoadState();");
 assert.equal(run('mediaCalcState.stats.speed'),77);
 assert.equal(run('mediaCalcState.stats.goalkeeper'),40);
 assert.equal(run('mediaCalcState.stats.finishing'),null);
 assert.equal(run('mediaCalcState.selectedPosition'),'LB');
 assert.equal(run('mediaCalcState.loadedPlayer'),null);
 run('clearMediaCalculatorStats();mediaCalcLoadState()');
 assert.equal(run('Object.values(mediaCalcState.stats).every(v=>v===null)'),true);
});
test('manual input supports blanks, limits, selection and incomplete bases atomically',()=>{
 const {context,run}=calculator();
 run("fillMediaCalculatorStats(80);updateMediaCalculatorStatInput('speed','');setMediaCalculatorPosition('GK')");
 assert.equal(run('mediaCalcState.stats.speed'),null);
 assert.equal(run('mediaCalcPositionResults().every(r=>r.rounded===null)'),true);
 run("commitMediaCalculatorStatInput('speed','100')");
 assert.equal(run('mediaCalcState.stats.speed'),99);
 assert.equal(run('mediaCalcState.selectedPosition'),'GK');
 context.player={id:'invalid',position:'CF',raw:{Speed:80}};
 run("mediaCalcDatabase={players:[player]};loadMediaCalculatorPlayer('invalid')");
 assert.equal(run('mediaCalcState.stats.speed'),99);
 assert.equal(run('mediaCalcState.selectedPosition'),'GK');
});



test('calculator and database use identical rules for original players, positions and familiarity',t=>{
 const {context,run}=calculator();
 run(`function calculatorRow(row,targets){
   mediaCalcState.stats=mediaCalcCopiedStats(row);
   mediaCalcState.loadedPlayer={
     position:window.PES2018Overall.positionFromLaqp(row.POS),
     weakFootPrecision:window.PES2018Overall.statsFromLaqpRow(row).non_dom_leg_precision,
     familiarity:Object.fromEntries(MEDIA_CALC_POSITIONS.map(p=>[p,window.PES2018Overall.familiarityFromLaqpRow(row,p)]))
   };
   return targets.map(p=>mediaCalcResult(p).rounded);
 }`);
 let comparisons=0;
 for(const player of references){
   for(const familiarity of [0,1,2]){
     const row={POS:api.POSITIONS.indexOf(player.position),...Object.fromEntries(api.POSITIONS.map(p=>[p,familiarity]))};
     for(const [key,value] of Object.entries(player.stats))row[api.LAQP_STAT_ALIASES[key][0]]=String(value);
     context.row=row;context.targets=api.POSITIONS;
     const actual=Array.from(run('calculatorRow(row,targets)'));
     assert.deepEqual(actual,api.POSITIONS.map(p=>api.overallFromLaqpRow(row,p)),`${player.name}/${familiarity}`);
     comparisons+=actual.length;
   }
 }
 for(const value of [40,50,60,70,80,90,99]){
   for(const natural of api.POSITIONS){
     const row={POS:api.POSITIONS.indexOf(natural),...Object.fromEntries(api.POSITIONS.map(p=>[p,2]))};
     for(const [key,n] of Object.entries(flat(value)))row[api.LAQP_STAT_ALIASES[key][0]]=String(n);
     context.row=row;context.targets=api.POSITIONS;
     assert.deepEqual(Array.from(run('calculatorRow(row,targets)')),api.POSITIONS.map(p=>api.overallFromLaqpRow(row,p)));
     comparisons+=api.POSITIONS.length;
   }
 }
 t.diagnostic(`${comparisons} calculator/database comparisons, including all familiarity levels and GK.`);
});
test('all active Option File rows match the database assignment through the calculator adapter',t=>{
 const {context,run}=calculator();
 context.csv=fs.readFileSync(path.join(root,'database/All players exported.csv'),'utf8');
 const rows=run('mediaCalcParseCsv(csv)');
 run(`function currentCalculatorOverall(row){
   mediaCalcState.stats=mediaCalcCopiedStats(row);
   mediaCalcState.loadedPlayer=null;
   const position=window.PES2018Overall.positionFromLaqp(row.POS);
   return mediaCalcResult(position).rounded;
 }`);
 for(const row of rows){
   const databaseRow={...row};
   const expected=api.assignOverall(databaseRow);
   context.row=row;
   assert.equal(run('currentCalculatorOverall(row)'),expected,`ID ${row.Id}`);
 }
 t.diagnostic(`${rows.length} active Option File rows: no calculator/database differences.`);
});
test('shared dictionaries supply all statistics and position names in every supported language',()=>{
 const {context,run}=calculator();
 context.window.location={pathname:'/tools/pes-2018-rating-calculator/',reload(){}};
 for(const file of ['js/pes2018-translations.js','js/i18n.js','js/rating-calculator/media-calculator-i18n.js']){
  vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context);
 }
 for(const lang of ['es','en','pt','it']){
   run(`localStorage.setItem('laqpDatabaseLanguage','${lang}')`);
   for(const key of run('MEDIA_CALC_STAT_ORDER')){
     context.statKey=key;
     assert.equal(run('mediaCalcStatLabel(statKey)'),run('I18N_MAPS.stats[getCurrentLanguage()][MEDIA_CALC_STAT_SOURCE_KEYS[statKey]]'));
   }
   for(const p of api.POSITIONS){
     context.position=p;
     assert.equal(run('mediaCalcPositionName(position)'),run('I18N_MAPS.positionNames[getCurrentLanguage()][position]'));
     assert.equal(run('mediaCalcPositionLabel(position)'),run('I18N_MAPS.positions[getCurrentLanguage()][position]'));
   }
   const source=fs.readFileSync(path.join(root,'js/rating-calculator/media-calculator.js'),'utf8');
   const calledKeys=[...source.matchAll(/mediaCalcT\('([^']+)'/g)].map(m=>m[1]);
   for(const key of calledKeys){
     context.key='calculator.'+key;
     assert.equal(run('Object.hasOwn(I18N_MESSAGES[getCurrentLanguage()],key)'),true,`${lang}/${key}`);
   }
 }
 assert.deepEqual(Array.from(run('Object.keys(I18N_LANGUAGES)')),['es','en','pt','it']);
});

