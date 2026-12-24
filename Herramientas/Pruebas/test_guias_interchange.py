"""Import/export contract and atomic integration; all writes use isolated fixtures."""
from pathlib import Path
import sys,json,copy,unittest,tempfile
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'Herramientas/Guias'));sys.path.insert(0,str(ROOT/'Herramientas/Pruebas'))
from test_guias_editor import fixture
sys.path.insert(0,str(ROOT/'Herramientas/Generadores'));from rutas import guide_route
from workspace import Application,load,paths,save
from interchange import parse,export_guide,review,integrate,ExchangeError,MAX_BYTES
from guide_content import walk
class InterchangeTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(prefix='guias-exchange-');self.root=fixture(Path(self.temp.name)/'site');self.app=Application(self.root);self.model=load(self.root);self.raw=(ROOT/'Herramientas/Guias/EJEMPLO_GUIA_IMPORTACION.json').read_bytes()
 def tearDown(self):self.temp.cleanup()
 def assert_fields(self,expected,actual):
  if isinstance(expected,dict):
   for key,value in expected.items():self.assertIn(key,actual);self.assert_fields(value,actual[key])
  elif isinstance(expected,list):
   self.assertEqual(len(expected),len(actual))
   for a,b in zip(expected,actual):self.assert_fields(a,b)
  else:self.assertEqual(expected,actual)
 def test_documented_contract_covers_the_runtime_format(self):
  from interchange import GUIDE_FIELDS
  from guide_content import KINDS
  schema=json.loads((ROOT/'Herramientas/Guias/FORMATO_IMPORTACION.schema.json').read_text('utf8'))
  self.assertEqual(set(schema['$defs']['guide']['properties']),GUIDE_FIELDS);self.assertTrue(KINDS.issubset(schema['$defs']))
  self.assertEqual(schema['$defs']['gallery']['properties']['images']['items']['$ref'],'#/$defs/galleryImage')
  self.assertEqual(set(schema['$defs']['galleryImage']['properties']),{'src','alt','caption'})
  self.assertEqual(parse(self.raw)['schema_version'],1)
 def test_existing_guides_export_and_import_without_editorial_loss(self):
  for original in self.model['guides']:
   document=parse(export_guide(original));result,newid=integrate(document,self.model,self.root);g=next(g for g in result['guides'] if g['id']==newid)
   self.assertNotEqual(newid,original['id']);self.assertEqual(g['status'],'draft')
   expected=document['guide'];expected['id']=newid;expected['status']='draft';actual=parse(export_guide(g))['guide'];self.assert_fields(expected,actual)
   self.assertEqual([b['type'] for b in walk(expected['blocks'])],[b['type'] for b in walk(actual['blocks'])])
 def test_pending_images_gallery_and_original_references_roundtrip(self):
  d=parse(self.raw);d['guide']['image']='assets/images/guias/no-disponible.png';d['guide']['blocks'][0]['children'][4]['src']='assets/images/guias/captura-futura.png';d['guide']['related']=['referencia-todavia-no-importada'];raw=json.dumps(d)
  checked=self.app.review_import(raw,self.model['revision']);self.assertEqual(checked['pending_images'],3);self.assertTrue(checked['warnings']);self.assertEqual(checked['pending_covers'],2)
  result=self.app.confirm_import(checked['review_id'],'new');g=next(x for x in result['model']['guides'] if x['id']==result['selected'])
  self.assertEqual(g['image'],'');self.assertEqual(g['status'],'draft');self.assertEqual(g['related'],['referencia-todavia-no-importada'])
  preview=self.app.preview_model(result['model'],g['id']);html=(self.app.preview/guide_route(g['id']).strip('/')/'index.html').read_text('utf8');self.assertEqual(html.count('gl-pending-image'),3);self.assertNotIn('src="/assets/images/guias/no-disponible',html)
  self.assertIn('Vista prevista de los archivos originales.',html)
  exported=parse(export_guide(g));self.assertEqual(exported['guide']['image'],d['guide']['image']);self.assertEqual(exported['guide']['blocks'][0]['children'][4],d['guide']['blocks'][0]['children'][4])
 def test_cancel_and_review_do_not_write_editorial_or_public_files(self):
  source=paths(self.root)[0].read_bytes();published=paths(self.root)[1].read_bytes();public=(self.root/'guides/index.html').read_bytes();item=self.app.review_import(self.raw,self.model['revision']);self.app.import_reviews.pop(item['review_id'])
  self.assertEqual(source,paths(self.root)[0].read_bytes());self.assertEqual(published,paths(self.root)[1].read_bytes());self.assertEqual(public,(self.root/'guides/index.html').read_bytes())
 def test_replacement_explicit_backup_url_and_draft(self):
  original=self.model['guides'][0];raw=export_guide(original);reviewed=self.app.review_import(raw,self.model['revision']);self.assertTrue(reviewed['conflict']);before=paths(self.root)[0].read_bytes();public=(self.root/'guides/index.html').read_bytes();published=paths(self.root)[1].read_bytes()
  with self.assertRaises(ValueError):self.app.confirm_import(reviewed['review_id'],'replace')
  self.assertEqual(before,paths(self.root)[0].read_bytes());result=self.app.confirm_import(reviewed['review_id'],'replace',True)
  self.assertEqual(result['selected'],original['id']);self.assertEqual(len(result['model']['guides']),len(self.model['guides']));self.assertEqual(result['model']['guides'][0]['status'],'draft');self.assertEqual(result['model']['identities'],self.model['identities']);self.assertTrue(any('importacion-reemplazo' in b['label'] for b in self.app.backups()));self.assertEqual(public,(self.root/'guides/index.html').read_bytes());self.assertEqual(published,paths(self.root)[1].read_bytes())
 def test_unknown_components_and_unsafe_data_are_rejected(self):
  for mutate in [lambda d:d.update(schema_version=2),lambda d:d['guide']['blocks'][1]['children'][1].update(component='arbitrary-javascript'),lambda d:d['guide']['blocks'][0]['children'][0].update(href='javascript:alert(1)'),lambda d:d['guide'].update(image='assets/../../outside.png'),lambda d:d['guide'].update(image='assets/%252e%252e/outside.png'),lambda d:d['guide'].update(image='C:\\Windows\\image.png'),lambda d:d['guide'].update(image='//server/share/file.png'),lambda d:d['guide']['blocks'][0]['children'][0].update(onclick='evil()'),lambda d:d['guide']['blocks'][0]['children'][0].update(type='unknown'),lambda d:d['guide'].update(status={}),lambda d:d['guide']['blocks'][0]['children'][1].update(id='presentacion')]:
   data=json.loads(self.raw);mutate(data)
   with self.assertRaises(ExchangeError):parse(json.dumps(data))
  for raw in [b'{bad json',b'\xff',b'{}'*(MAX_BYTES//2+1),b'{"format":"x","format":"y"}',b'['*30+b']'*30]:
   with self.assertRaises(ExchangeError):parse(raw)
 def test_canonical_internal_links_and_fragments_are_supported(self):
  doc=parse(self.raw);doc['guide']['blocks'][0]['children'][0]['href']='/guides/configure-kits-pes-2018/#section-2'
  r=self.app.review_import(json.dumps(doc),self.model['revision']);result=self.app.confirm_import(r['review_id'],'new');g=next(g for g in result['model']['guides'] if g['id']==result['selected'])
  self.assertEqual(g['blocks'][0]['children'][0]['href'],'/guides/configure-kits-pes-2018/#section-2')
 def test_stale_reviews_and_replay_cannot_overwrite(self):
  r=self.app.review_import(self.raw,self.model['revision']);saved=save(self.model,self.model['revision'],self.root)
  with self.assertRaises(ValueError):self.app.confirm_import(r['review_id'],'new')
  r=self.app.review_import(self.raw,saved['revision']);result=self.app.confirm_import(r['review_id'],'new')
  with self.assertRaises(ValueError):self.app.confirm_import(r['review_id'],'new')
  self.assertEqual(load(self.root),result['model'])
 def test_failed_import_write_keeps_library_intact(self):
  from unittest.mock import patch
  r=self.app.review_import(self.raw,self.model['revision']);before=paths(self.root)[0].read_bytes()
  with patch('workspace.atomic',side_effect=OSError('fixture write failure')):
   with self.assertRaises(OSError):self.app.confirm_import(r['review_id'],'new')
  self.assertEqual(before,paths(self.root)[0].read_bytes())
 def test_every_block_and_sharemods_reference_is_preserved(self):
  doc=parse(self.raw);doc['guide']['blocks'][1]['children'].append({'id':'video-fixture','type':'video','title':'Prueba aislada','video_id':'hdw99GZaYSc','start_seconds':299});doc['guide']['blocks'][0]['children'][0]['text']='<script>alert(1)</script>'
  r=self.app.review_import(json.dumps(doc),self.model['revision']);result=self.app.confirm_import(r['review_id'],'new');g=next(g for g in result['model']['guides'] if g['id']==result['selected']);self.app.preview_model(result['model'],g['id']);html=(self.app.preview/guide_route(g['id']).strip('/')/'index.html').read_text('utf8')
  self.assertIn('&lt;script&gt;',html);self.assertNotIn('<script>alert(1)</script>',html);self.assertIn('data-guide-component="generador-powershell-minifaces"',html);self.assertIn('cany3yze8rel/Herramientas_para_crear_Minifaces_LAqP.rar.html',html);self.assertIn('t=299s',html)
if __name__=='__main__':unittest.main(verbosity=2)
