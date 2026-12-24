"""Regresiones de Guías: bloques, conservación, estados y generación compartida."""
from pathlib import Path
from html.parser import HTMLParser
import copy,json,sys,tempfile,unittest,subprocess,os
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'Herramientas/Generadores'))
from rutas import guide_route
from biblioteca_guias import render_outputs,generate_guides,plain,patch_sitemap
from guide_content import load_published,validate,walk,ARCHIVED,json_text
def section(guide):return next(b for b in guide['blocks'] if 'children' in b) # una guía puede abrir con párrafos sueltos
def listed(model):return [g for g in model['guides'] if g['status']=='published' and g['visibility']=='catalog']
class Structure(HTMLParser):
 def __init__(self):super().__init__();self.ids=[];self.tags=[]
 def handle_starttag(self,t,a):
  self.tags.append(t);a=dict(a)
  if a.get('id'):self.ids.append(a['id'])
class GuidesLibraryTests(unittest.TestCase):
 def setUp(self):self.model=load_published(ROOT)
 def test_scoped_output_is_deterministic(self):
  a=render_outputs(ROOT);b=render_outputs(ROOT);self.assertEqual(a,b)
  self.assertEqual(sum(p.startswith('guides/') and p!='guides/index.html' for p in a),len({g['id'] for g in self.model['guides']}|{ARCHIVED}))
  self.assertFalse(any(p.startswith(('player/','team/','draft/','supabase/')) for p in a))
 def test_static_semantics_and_legacy_anchors(self):
  outputs=render_outputs(ROOT)
  for g in self.model['guides']:
   page=outputs[guide_route(g['id']).strip('/')+'/index.html'];s=Structure();s.feed(page)
   self.assertEqual(s.tags.count('h1'),1);self.assertEqual(s.tags.count('main'),1);self.assertEqual(len(s.ids),len(set(s.ids)))
   self.assertIn('https://laqp.website'+guide_route(g['id']),page);self.assertIn('application/ld+json',page)
   for alias in self.model['identities'][g['id']]['aliases']:self.assertIn(alias,s.ids)
   self.assertNotIn('>Próximamente<',page);self.assertNotIn('data-laqp-comments',page)
 def test_original_content_preserved_and_archived_outside_catalog(self):
  legacy=self.model['legacy']['guides'];self.assertEqual(len(legacy),6)
  outputs=render_outputs(ROOT);docs=json.loads(outputs['database/guides-search.json'])['documents']
  self.assertEqual(len(docs),len(listed(self.model)));self.assertNotIn(ARCHIVED,[d['id'] for d in docs])
  # La guía retirada conserva su URL, sin indexarse; los textos originales quedan en el modelo aunque la guía se haya reescrito.
  self.assertIn('noindex',outputs[guide_route(ARCHIVED).strip('/')+'/index.html'])
  self.assertTrue(all(g.get('sections') for g in legacy))
 def test_current_formula_and_search_content(self):
  g=next(g for g in self.model['guides'] if g['id']=='sistema-medias-pes-2018')
  self.assertIn('60 %',plain(g));self.assertIn('40 %',plain(g))
  self.assertIn('fórmula aproximada',json_text(self.model['legacy']))
  docs=json.loads(render_outputs(ROOT)['database/guides-search.json'])['documents'];kits=next(d for d in docs if d['id']=='importar-kits-pes-2018')
  self.assertIn('Kit Color Studio',kits['content']);self.assertNotIn('Kit Color Studio',kits['title']);self.assertNotIn('Para seguir aprendiendo',kits['content'])
 def test_drafts_never_enter_catalog_or_sitemap(self):
  g=self.model['guides'][1];g['status']='draft'
  outputs=render_outputs(ROOT,self.model)
  self.assertNotIn(g['id'],outputs['database/guides-search.json']);self.assertNotIn(guide_route(g['id']),outputs['sitemap.xml'])
  self.assertIn('noindex',outputs[guide_route(g['id']).strip('/')+'/index.html'])
 def test_preview_includes_drafts_without_changing_published_data(self):
  model=copy.deepcopy(self.model);g=copy.deepcopy(model['guides'][1]);g['id']='fixture-guia-borrador';g['status']='draft';model['guides'].append(g)
  published=render_outputs(ROOT,model);preview=render_outputs(ROOT,model,preview=True)
  self.assertNotIn(g['id'],published['database/guides-search.json']);self.assertIn(g['id'],preview['database/guides-search.json'])
  self.assertIn('noindex,follow',preview[guide_route(g['id']).strip('/')+'/index.html']);self.assertEqual(model['guides'][-1]['status'],'draft')
 def test_working_copy_is_not_a_build_input(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);base=root/'Herramientas/Recursos/Guias';base.mkdir(parents=True)
   for g in self.model['guides']:
    images=[g.get('image'),g.get('thumbnail'),g.get('seo',{}).get('image')]+[b.get('src') for b in walk(g['blocks']) if b['type']=='image']
    for image in filter(None,images):
     p=root/image.lstrip('/');p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b'image fixture')
   (base/'publicado.json').write_text(json_text(self.model),encoding='utf8')
   draft=copy.deepcopy(self.model);draft['guides'][0]['title']='CAMBIO SIN PUBLICAR';(base/'contenido.json').write_text(json_text(draft),encoding='utf8')
   actual=load_published(root);self.assertEqual(actual['guides'][0]['title'],self.model['guides'][0]['title'])
 def test_contextual_resources_and_card_framing(self):
  outputs=render_outputs(ROOT);kits=outputs['guides/configure-kits-pes-2018/index.html'];medias=outputs['guides/player-ratings-pes-2018/index.html']
  self.assertNotIn('gl-toc',kits)
  self.assertIn('class="gl-resources"',medias);self.assertEqual(medias.count('href="/tools/pes-2018-rating-calculator/"'),1) # un solo recurso editorial; el menú lo agrega rutas.py
  self.assertEqual(outputs['guides/index.html'].count('class="gl-card-link"'),len(listed(self.model)))
  for doc in json.loads(outputs['database/guides-search.json'])['documents']:
   self.assertIn(doc['thumbnailFit'],{'cover','contain'});self.assertIn('thumbnailPosition',doc)
  model=copy.deepcopy(self.model);model['guides'][1]['thumbnailPosition']='20% 70%';validate(model,ROOT)
  model['guides'][1]['thumbnailPosition']='url(unsafe)'
  with self.assertRaises(ValueError):validate(model,ROOT)
 def test_validation_historical_identity_and_unknown_component(self):
  bad=copy.deepcopy(self.model);bad['guides'][0]['slug']='renamed'
  with self.assertRaises(ValueError):validate(bad,ROOT)
  bad=copy.deepcopy(self.model);section(bad['guides'][0])['children'].append({'id':'bad-component','type':'component','component':'arbitrary-script'})
  with self.assertRaises(ValueError):validate(bad,ROOT)
  bad=copy.deepcopy(self.model);bad['guides'][0]['blocks'].append(copy.deepcopy(bad['guides'][0]['blocks'][0]))
  with self.assertRaises(ValueError):validate(bad,ROOT)
 def test_blocks_escape_code_and_selective_component_assets(self):
  g=self.model['guides'][1];section(g)['children'].extend([{'id':'code-fixture','type':'code','code':'<script>alert(1)</script>','language':'text'},{'id':'tool-fixture','type':'component','component':'generador-powershell-minifaces'}])
  outputs=render_outputs(ROOT,self.model);page=outputs[guide_route(g['id']).strip('/')+'/index.html']
  self.assertIn('&lt;script&gt;',page);self.assertEqual(page.count('/js/guide-components/powershell-minifaces.js'),1)
  self.assertNotIn('/js/guide-components/',outputs['guides/index.html'])
 def test_transaction_rolls_back(self):
  with tempfile.TemporaryDirectory() as tmp:
   out=Path(tmp);(out/'guides').mkdir();(out/'guides/index.html').write_text('before',encoding='utf8');count=0
   def fail(path,text):
    nonlocal count
    path.parent.mkdir(parents=True,exist_ok=True);path.write_text(text,encoding='utf8');count+=1
    if count==2:raise OSError('fixture failure')
   with self.assertRaises(OSError):generate_guides(ROOT,out,fail)
   self.assertEqual((out/'guides/index.html').read_text('utf8'),'before');self.assertFalse((out/'guides/cpk-vs-sider-pes-2018/index.html').exists())
 def test_python_node_identical_outputs_and_working_copy_ignored(self):
  with tempfile.TemporaryDirectory() as tmp:
   py=Path(tmp)/'py';node=Path(tmp)/'node'
   subprocess.run([sys.executable,str(ROOT/'Herramientas/Generadores/generar_web.py'),'--cli','--guides-only','--output',str(py)],check=True,capture_output=True,cwd=ROOT)
   subprocess.run(['node',str(ROOT/'Herramientas/Mantenimiento/build-site.js'),'--guides-only','--output',str(node)],check=True,capture_output=True,cwd=ROOT,env={**os.environ,'LAQP_PYTHON':sys.executable})
   names=[p.relative_to(py) for p in py.rglob('*') if p.is_file()]
   self.assertEqual(set(names),{p.relative_to(node) for p in node.rglob('*') if p.is_file()})
   for name in names:self.assertEqual((py/name).read_bytes(),(node/name).read_bytes(),str(name))
if __name__=='__main__':unittest.main(verbosity=2)
