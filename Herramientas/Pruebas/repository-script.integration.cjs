// No commits, push, fetch, reset or removal in the source repository.
// The base is cloned without checkout; existing missing paths are the preservation fixture.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'../..'),base=path.join(require('./externo.cjs').TEMPORALES,'repository-add-only-'+Date.now()),fixture=path.join(base,'Webs','sitio'),copias=path.join(base,'LAqP-externo','temporales');
const ps=process.env.LAQP_TEST_POWERSHELL||'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
function command(exe,args,cwd=fixture,options={}){const r=cp.spawnSync(exe,args,{cwd,encoding:'utf8',windowsHide:true,maxBuffer:16*1024**2,...options});if(r.status!==0)throw Error(r.stderr||r.stdout||r.error?.message);return r.stdout;}
const git=(...args)=>command('git',args),sourceGit=(...args)=>command('git',args,ROOT);
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const sourceState={head:sourceGit('rev-parse','HEAD'),refs:sourceGit('show-ref'),index:hash(path.join(ROOT,'.git/index'))};
command('git',['clone','--shared','--no-checkout','--local',ROOT,fixture],ROOT);
git('read-tree','HEAD');
function write(p,text){const f=path.join(fixture,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text);}
for(const p of ['scripts/Actualizar-LAqP.ps1','Herramientas/Mantenimiento/repository-release.cjs'])write(p,fs.readFileSync(path.join(ROOT,p)));
write('.gitignore','.tmp/\n');write('CNAME','laqp.website\n');write('_config.yml','exclude:\n - Herramientas\n');
write('index.html','<!doctype html><html lang="es"><title>Local</title><body>Cambio local</body></html>');
write('assets/runtime-model[1].onnx','modelo de navegador');write('unneeded.exe','no publicar');
write('Herramientas/Recursos/Guias/contenido.json','{"draft":"no publicar ni modificar"}');
write('Herramientas/Generadores/generar_web.py','# cambio local de desarrollo que se conserva\n');
// A tracked byte-identical file must not enter the diff, including Git EOL normalization.
const unchanged='js/consent-mode.js';write(unchanged,sourceGit('show','HEAD:'+unchanged).replace(/\r?\n/g,'\r\n'));
const before={head:git('rev-parse','HEAD'),index:hash(path.join(fixture,'.git/index')),local:hash(path.join(fixture,'index.html')),editorial:hash(path.join(fixture,'Herramientas/Recursos/Guias/contenido.json')),generator:hash(path.join(fixture,'Herramientas/Generadores/generar_web.py'))};
const output=command(ps,['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(fixture,'scripts/Actualizar-LAqP.ps1')]);
assert.match(output,/Eliminaciones: 0/);
const releases=fs.readdirSync(copias).filter(n=>n.startsWith('release-'));assert.equal(releases.length,1);
const release=path.join(copias,releases[0]),plan=JSON.parse(fs.readFileSync(path.join(release,'release-plan.json'))),helper=require(path.join(fixture,'Herramientas/Mantenimiento/repository-release.cjs'));
assert.deepEqual(plan.deleted,[]);assert.ok(plan.preservedMissing.length>21000);assert.ok(plan.nonpublic.includes('Herramientas/Generadores/generar_web.py'));
assert.ok(plan.changes.some(r=>r.status==='A'&&r.path==='assets/runtime-model[1].onnx'));
assert.ok(plan.changes.some(r=>r.status==='M'&&r.path==='index.html'));
assert.ok(!plan.changes.some(r=>r.path===unchanged||r.path==='unneeded.exe'||r.path.startsWith('Herramientas/Recursos/')));
assert.ok(plan.changes.every(r=>['A','M'].includes(r.status)));assert.ok(plan.unchanged>0);
assert.ok(fs.existsSync(path.join(release,'release-changes.csv')));assert.match(fs.readFileSync(path.join(release,'release-diff.patch'),'utf8'),/Cambio local/);
helper.verifyPrepared(release);
// Promotion is tested only in the disposable clone: no commit, refs or source objects are written.
helper.promoteObjects(release);
const staged=command('git',['ls-files','--stage','--','assets/runtime-model[1].onnx'],fixture,{env:{...process.env,GIT_INDEX_FILE:path.join(release,'release.index')}});
const modelHash=staged.split(' ')[1];assert.ok(modelHash);git('cat-file','-e',modelHash);
// Test the removal invariant without deleting any object or removing any real index entry.
assert.throws(()=>helper.assertNoRemovals(release,[{path:'simulated-required-history.html',mode:'100644',hash:'0'.repeat(40)}],plan.files),/Eliminaci/);
// An altered review index is rejected before any commit path is entered.
fs.appendFileSync(path.join(release,'release.index'),Buffer.from([0]));assert.throws(()=>helper.verifyPrepared(release),/ndice revisado cambi/);
assert.equal(git('rev-parse','HEAD'),before.head);assert.equal(hash(path.join(fixture,'.git/index')),before.index);
assert.equal(hash(path.join(fixture,'index.html')),before.local);assert.equal(hash(path.join(fixture,'Herramientas/Recursos/Guias/contenido.json')),before.editorial);assert.equal(hash(path.join(fixture,'Herramientas/Generadores/generar_web.py')),before.generator);
assert.equal(sourceGit('rev-parse','HEAD'),sourceState.head);assert.equal(sourceGit('show-ref'),sourceState.refs);assert.equal(hash(path.join(ROOT,'.git/index')),sourceState.index);
console.log(JSON.stringify({added:plan.changes.filter(r=>r.status==='A').length,modified:plan.changes.filter(r=>r.status==='M').length,deleted:0,unchanged:plan.unchanged,preservedMissing:plan.preservedMissing.length,promotedObjectsVerifiedInClone:true,identicalEolOmitted:true,requiredMissingBlocked:true,changedReviewBlocked:true,noCommitOrPush:true,sourceIndexAndRefsUnchanged:true}));
