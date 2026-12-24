"""Interchange regressions using disposable editorial fixtures only."""
from pathlib import Path
import copy,json,sys,tempfile,unittest,time
from urllib.request import urlopen,Request
from urllib.error import HTTPError
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Herramientas/SpiderPatch'))
sys.path.insert(0,str(ROOT/'Herramientas/Generadores'))
from spider_exchange import parse,export_version,review,integrate,MAX_BYTES,FORMAT
from model import ContentError,load_working,paths,validate
from administrar import Application,Handler,ThreadingHTTPServer
from test_spider_patch import fixture

class ExchangeTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.temp=tempfile.TemporaryDirectory(prefix='spider-exchange-');cls.root=fixture(Path(cls.temp.name)/'site')
 @classmethod
 def tearDownClass(cls):cls.temp.cleanup()
 def setUp(self):
  import shutil
  for p in paths(ROOT):shutil.copy2(p,self.root/p.relative_to(ROOT))
  self.model=load_working(self.root);self.v=self.model['versions'][0];self.season=next(s for s in self.model['seasons'] if s['id']==self.v['season_id'])
  self.raw=export_version(self.v,self.season);self.doc=json.loads(self.raw)
 def test_all_existing_versions_export_and_round_trip(self):
  for v in self.model['versions']:
   season=next(s for s in self.model['seasons'] if s['id']==v['season_id']);raw=export_version(v,season)
   doc,summary=review(raw,self.model,self.root);result,key,_=integrate(doc,self.model,self.root);new=result['versions'][0]
   self.assertTrue(summary['replace_allowed']);self.assertNotEqual(key,v['id']);self.assertEqual(new['status'],'draft')
   self.assertEqual(len(new['editions']),len(v['editions']))
   for old,e in zip(v['editions'],new['editions']):
    self.assertNotEqual(old['slug'],e['slug']);self.assertEqual(e['comments_id'],e['slug']);self.assertEqual(e['status'],'draft');self.assertEqual(e['rating_html'],'')
    self.assertEqual([f['url'] for d in old['downloads'] for f in d['files']],[f['url'] for d in e['downloads'] for f in d['files']])
   self.assertEqual(result['identities'],self.model['identities']);self.assertEqual(result['legacy'],self.model['legacy']);self.assertNotIn('rating_html',raw);self.assertNotIn('"schema":',raw)
 def test_all_blocks_pending_images_and_inline_html_survive_export(self):
  e=self.doc['version']['editions'][0]
  e['blocks']=[{'type':'text','html':'<p>Texto <strong>seguro</strong>.</p>'},{'type':'list','items':['uno','dos']},{'type':'instructions','items':['paso']},{'type':'warning','html':'<p>Atención</p>','variant':'disclosure'}, {'type':'html','html':'<p>Con imagen</p><img src="/assets/images/no-existe.png" alt="Captura planificada">'}, {'type':'image','src':'/assets/images/no-existe.png','alt':'Alt planificado','caption':'Leyenda','fit':'contain'}, {'type':'gallery','images':[{'src':'/assets/images/no-existe-2.webp','alt':'Otra captura','caption':'Otra leyenda'}],'columns':3}, {'type':'video','video':{'url':'https://www.youtube.com/watch?v=hdw99GZaYSc','start_seconds':299}}]
  document,summary=review(json.dumps(self.doc),self.model,self.root);result,_,_=integrate(document,self.model,self.root);v=result['versions'][0];e=v['editions'][0]
  self.assertGreaterEqual(summary['warning_count'],3);self.assertEqual(e['blocks'][5]['src'],'');self.assertEqual(e['blocks'][5]['alt'],'Alt planificado');self.assertIn('Imagen pendiente',e['blocks'][4]['html'])
  out=json.loads(export_version(v,self.season));self.assertEqual(out['version']['editions'][0]['blocks'][5]['src'],'/assets/images/no-existe.png');self.assertIn('no-existe.png',out['version']['editions'][0]['blocks'][4]['html'])
  self.assertEqual(out['version']['editions'][0]['blocks'][6]['images'][0]['src'],'/assets/images/no-existe-2.webp')
  v['status']='published';e['status']='published'
  with self.assertRaisesRegex(ContentError,'pendientes'):validate(result,self.root,publishing=True,previous=self.model)
 def test_dependency_remapping_external_validation_cycles_platforms(self):
  pc=self.doc['version']['editions'][0];base=pc['downloads'][0];addon=copy.deepcopy(base);addon.update(id='fixture-addon',kind='addon',requires=[base['id']],install_before=[]);pc['downloads'].append(addon)
  base['files'][0]['mirrors']=[{'name':'Alternativa uno','url':'https://example.invalid/one'},{'name':'Alternativa dos','url':'https://example.invalid/two'}]
  doc=parse(json.dumps(self.doc));result,_,_=integrate(doc,self.model,self.root);packages=result['versions'][0]['editions'][0]['downloads'];self.assertEqual(packages[1]['requires'],[packages[0]['id']]);self.assertNotEqual(packages[0]['id'],base['id'])
  self.assertEqual(packages[0]['files'][0]['mirrors'],base['files'][0]['mirrors'])
  addon['requires']=['missing-package']
  with self.assertRaisesRegex(ContentError,'inexistente'):review(json.dumps(self.doc),self.model,self.root)
  addon['requires']=[base['id']];base['requires']=[addon['id']]
  with self.assertRaisesRegex(ContentError,'ciclo'):review(json.dumps(self.doc),self.model,self.root)
  base['requires']=[];addon['requires']=[self.doc['version']['editions'][1]['downloads'][0]['id']]
  with self.assertRaisesRegex(ContentError,'mezclar'):review(json.dumps(self.doc),self.model,self.root)
  other=next(d['id'] for v in self.model['versions'][1:] for e in v['editions'] if e['platform']=='pc' for d in e['downloads'])
  addon['requires']=[other]
  _,summary=review(json.dumps(self.doc),self.model,self.root)
  self.assertIn(other,summary['external_dependencies'])
 def test_replace_preserves_routes_comments_ratings_and_original_ledger(self):
  self.doc['version']['summary']='Resumen importado'
  result,key,_=integrate(parse(json.dumps(self.doc)),self.model,self.root,'replace',self.v['id']);self.assertEqual(key,self.v['id']);self.assertEqual(len(result['versions']),len(self.model['versions']))
  for old,e in zip(self.v['editions'],result['versions'][0]['editions']):
   for field in ('id','slug','comments_id','rating_html','hub_aliases','schema','legacy'):
    if field in old:self.assertEqual(old[field],e[field])
  bad=copy.deepcopy(self.doc);bad['version']['editions'].pop()
  with self.assertRaisesRegex(ContentError,'omitir'):integrate(parse(json.dumps(bad)),self.model,self.root,'replace',self.v['id'])
  bad=copy.deepcopy(self.doc);bad['version']['editions'][0]['slug']='another-route';bad['version']['editions'][0]['comments_id']='another-route'
  with self.assertRaisesRegex(ContentError,'URL'):integrate(parse(json.dumps(bad)),self.model,self.root,'replace',self.v['id'])
  previous=copy.deepcopy(self.model);previous['identities']['retired-edition']={'slug':'retired-slug','comments_id':'retired-slug'}
  bad=copy.deepcopy(self.doc);extra=copy.deepcopy(bad['version']['editions'][0]);extra.update(id='retired-edition',slug='retired-slug',comments_id='retired-slug',downloads=[]);bad['version']['editions'].append(extra)
  with self.assertRaisesRegex(ContentError,'reservada'):integrate(parse(json.dumps(bad)),previous,self.root,'replace',self.v['id'])
 def test_review_confirm_is_revision_bound_backed_up_and_never_publishes(self):
  app=Application(self.root);source,snapshot=paths(self.root);before=source.read_bytes();public=(self.root/'downloads.html').read_bytes();published=snapshot.read_bytes()
  entry=app.review_import(self.raw,self.model['revision']);self.assertEqual(source.read_bytes(),before);self.assertEqual(snapshot.read_bytes(),published)
  with self.assertRaises(ContentError):app.confirm_import(entry['review_id'],'replace',False)
  result=app.confirm_import(entry['review_id'],'new');self.assertEqual(result['model']['revision'],self.model['revision']+1);self.assertTrue(app.backups());self.assertEqual(snapshot.read_bytes(),published);self.assertEqual((self.root/'downloads.html').read_bytes(),public)
  with self.assertRaises(ContentError):app.confirm_import(entry['review_id'],'new')
  stale=app.review_import(self.raw,result['model']['revision']);app.confirm_import(app.review_import(self.raw,result['model']['revision'])['review_id'],'new')
  with self.assertRaisesRegex(ContentError,'cambió'):app.confirm_import(stale['review_id'],'new')
  expired=app.review_import(self.raw,load_working(self.root)['revision']);app.import_reviews[expired['review_id']]['created']-=901
  with self.assertRaisesRegex(ContentError,'venció'):app.confirm_import(expired['review_id'],'new')
 def test_strict_untrusted_json_and_limits(self):
  invalid=[b'{',b'\xff',b'{"format":1,"format":2}',b'{"x":NaN}',b'['*21+b']'*21,b' '* (MAX_BYTES+1)]
  for raw in invalid:
   with self.subTest(raw=raw[:35]):
    with self.assertRaises(ContentError):parse(raw)
  edits=[lambda d:d.update(schema_version=True),lambda d:d.update(revision=3),lambda d:d['version'].update(kind=[]),lambda d:d['version']['editions'][0].update(rating_html='<script>bad()</script>'),lambda d:d['version']['editions'][0].update(cover='/assets/%2e%2e/secrets.png'),lambda d:d['version']['editions'][0].update(cover='https://example.com/img.png'),lambda d:d['version']['editions'][0].update(blocks=[{'type':'text','html':'<script>alert(1)</script>'}]),lambda d:d['version']['editions'][0].update(blocks=[{'type':'text','html':'<p onclick="alert(1)">bad</p>'}]),lambda d:d['version'].update(published_at='2026-02-30'),lambda d:d['version']['editions'][0]['downloads'][0]['files'][0].update(url='javascript:alert(1)')]
  for edit in edits:
   bad=copy.deepcopy(self.doc);edit(bad)
   with self.subTest(doc=str(bad)[:90]):
    with self.assertRaises(ContentError):review(json.dumps(bad),self.model,self.root)
 def test_documented_example_and_schema_references(self):
  folder=ROOT/'Herramientas/SpiderPatch'
  doc=parse((folder/'EJEMPLO_VERSION_INTERCAMBIO.json').read_bytes())
  result,selected,_=integrate(doc,self.model,self.root)
  v=next(v for v in result['versions'] if v['id']==selected)
  self.assertEqual(v['status'],'draft');self.assertEqual(v['editions'][0]['downloads'][1]['requires'],[v['editions'][0]['downloads'][0]['id']])
  before=(self.root/'downloads.html').read_bytes()
  preview=Application(self.root).preview_model(result,selected)
  self.assertGreater(preview['files'],0);self.assertEqual((self.root/'downloads.html').read_bytes(),before)
  schema=json.loads((folder/'FORMATO_INTERCAMBIO.schema.json').read_text('utf-8'))
  def walk(value):
   if isinstance(value,dict):
    if '$ref' in value:self.assertIn(value['$ref'].removeprefix('#/$defs/'),schema['$defs'])
    for child in value.values():walk(child)
   elif isinstance(value,list):
    for child in value:walk(child)
  walk(schema)
 def test_http_auth_and_dry_review(self):
  import threading
  app=Application(self.root);server=ThreadingHTTPServer(('127.0.0.1',0),Handler);server.app=app;t=threading.Thread(target=server.serve_forever,daemon=True);t.start();base='http://127.0.0.1:'+str(server.server_port)
  try:
   body=json.dumps({'raw':self.raw,'revision':self.model['revision']}).encode()
   for headers in [{'Content-Type':'application/json'},{'Content-Type':'application/json','X-Spider-Token':app.token,'Origin':'https://example.invalid'}]:
    with self.assertRaises(HTTPError):urlopen(Request(base+'/api/import/review',data=body,headers=headers))
   before=paths(self.root)[0].read_bytes();r=json.load(urlopen(Request(base+'/api/import/review',data=body,headers={'Content-Type':'application/json','X-Spider-Token':app.token})));self.assertTrue(r['review_id']);self.assertEqual(paths(self.root)[0].read_bytes(),before)
  finally:server.shutdown();server.server_close();t.join()

if __name__=='__main__':unittest.main(verbosity=2)
