"""Editor de Guías: pruebas aisladas. Nunca genera sobre el sitio real."""
from pathlib import Path
from datetime import date
import sys,tempfile,copy,json,shutil,io,zipfile,unittest,threading,os
from urllib.request import urlopen,Request
from urllib.error import HTTPError
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'Herramientas/Guias'));sys.path.insert(0,str(ROOT))
sys.path.insert(0,str(ROOT/'Herramientas/Generadores'));from rutas import guide_route
from workspace import Application,load,save,publish,plan,prepare,paths,read
from Herramientas.Guias.administrar import Handler,ThreadingHTTPServer
from biblioteca_guias import render_outputs,generate_guides
from guide_content import walk,project_lock

def fixture(target,browser=False):
 target=Path(target);target.mkdir(parents=True,exist_ok=True)
 def copy_file(relative):
  source=ROOT/relative;dest=target/relative
  if source.exists():dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,dest)
 for relative in ['Herramientas/Recursos/Guias/contenido.json','Herramientas/Recursos/Guias/publicado.json','database/tutoriales.csv','database/guia-componentes.csv','database/community.json','guides/index.html','index.html','downloads.html','sitemap.xml','img/logo.webp']:
  copy_file(relative)
 for page in ROOT.glob('guides/*/index.html'):copy_file(page.relative_to(ROOT))
 copy_file('database/guides-search.json')
 model=load(target);images=set()
 # The real library may hold a pending screenshot; these tests exercise publishing, not its completeness
 # (test_guias_validacion covers that). Complete it only inside this disposable copy.
 pending=False
 for g in model['guides']:
  for b in walk(g['blocks']):
   for image in ([b] if b.get('type')=='image' else b.get('images',[]) if b.get('type')=='gallery' else []):
    if not image.get('src'):image['src']='/assets/images/guias/fixture-pendiente.png';pending=True
    if not str(image.get('alt','')).strip():image['alt']='Imagen de prueba';pending=True
 if pending:
  paths(target)[0].write_text(json.dumps(model,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
  stand_in=target/'assets/images/guias/fixture-pendiente.png';stand_in.parent.mkdir(parents=True,exist_ok=True)
  shutil.copy2(next(p for p in (ROOT/'assets/images/guias').rglob('*.png')),stand_in)
 for g in model['guides']:
  images.update(filter(None,[g.get('image'),g.get('thumbnail'),g.get('seo',{}).get('image')]))
  for b in walk(g['blocks']):
   if b.get('src'):images.add(b['src'])
 for image in images:
  dest=target/image.lstrip('/');dest.parent.mkdir(parents=True,exist_ok=True)
  if browser:
   source=ROOT/image.lstrip('/')
   if not source.exists() and image.lstrip('/').startswith('assets/guias-editor/'):source=ROOT/'Herramientas/Recursos/Guias/archivos'/Path(image).name
   if source.exists():shutil.copy2(source,dest)
  else:dest.write_bytes(b'image fixture')
 if browser:
  for directory in ['css','js','assets/fonts','assets/images/guias/optimized']:
   source=ROOT/directory
   if source.exists():shutil.copytree(source,target/directory,dirs_exist_ok=True)
 return target

def draft(model):
 g=copy.deepcopy(model['guides'][1]);g['id']='editor-fixture';g['title']='Prueba editorial aislada';g['status']='draft';g['visibility']='catalog';g['date']=date.today().isoformat();g['updatedAt']='';model['guides'].append(g);return g

class EditorTests(unittest.TestCase):
 def setUp(self):self.temp=tempfile.TemporaryDirectory(prefix='guias-editor-');self.root=fixture(Path(self.temp.name)/'site');self.model=load(self.root);self.initial_count=len(self.model['guides'])
 def tearDown(self):self.temp.cleanup()
 def test_save_and_preview_never_change_public_files(self):
  before=(self.root/'guides/index.html').read_bytes();published=paths(self.root)[1].read_bytes();g=draft(self.model);g['description']=''
  saved=save(self.model,self.model['revision'],self.root);Application(self.root).preview_model(saved,g['id'])
  self.assertEqual(before,(self.root/'guides/index.html').read_bytes());self.assertEqual(published,paths(self.root)[1].read_bytes())
  self.assertNotIn(g['id'],render_outputs(self.root)['guides/index.html'])
 def test_publish_imports_only_referenced_files_and_preserves_routes(self):
  app=Application(self.root);buf=io.BytesIO()
  with zipfile.ZipFile(buf,'w') as z:z.writestr('instrucciones.txt','Fixture aislado')
  data=buf.getvalue();asset=app.upload(io.BytesIO(data),len(data),'herramientas.zip');unused=app.upload(io.BytesIO(b'no publicado'),12,'pendiente.txt')
  g=draft(self.model);g['status']='published';next(b for b in g['blocks'] if 'children' in b)['children'].extend([{'id':'file-fixture','type':'download','name':'Herramientas de prueba','url':asset['url'],'text':'Archivo aislado.'},{'id':'component-fixture','type':'component','component':'generador-powershell-minifaces'}])
  saved=save(self.model,self.model['revision'],self.root);result,files=publish(saved['revision'],self.root)
  self.assertTrue((self.root/asset['url'].lstrip('/')).exists());self.assertFalse((self.root/unused['url'].lstrip('/')).exists())
  page=(self.root/'guides/editor-fixture/index.html').read_text('utf8');self.assertIn('data-guide-component=',page);self.assertIn(asset['url'],page)
  self.assertIn(g['id'],result['identities']);self.assertEqual(load(self.root),read(paths(self.root)[1]));self.assertTrue(Application(self.root).backups())
  def text_writer(path,text):
   self.assertIsInstance(text,str);path.parent.mkdir(parents=True,exist_ok=True);path.write_text(text,encoding='utf8')
  generated=self.root/'callback-output';generate_guides(self.root,generated,text_writer)
  self.assertEqual((generated/asset['url'].lstrip('/')).read_bytes(),data)
 def test_publication_rolls_back_even_if_snapshot_write_fails(self):
  from unittest.mock import patch
  import workspace
  before=(self.root/'guides/index.html').read_bytes();published=paths(self.root)[1].read_bytes();g=draft(self.model);g['status']='published';saved=save(self.model,self.model['revision'],self.root)
  real=workspace.write_outputs
  def fail(files,root):
   def writer(path,text):
    path.parent.mkdir(parents=True,exist_ok=True);path.write_text(text,encoding='utf8')
    if path.name=='publicado.json':raise OSError('isolated snapshot failure')
   return real(files,root,write=writer)
  with patch('workspace.write_outputs',fail):
   with self.assertRaises(OSError):publish(saved['revision'],self.root)
  self.assertEqual(before,(self.root/'guides/index.html').read_bytes());self.assertEqual(published,paths(self.root)[1].read_bytes());self.assertEqual(load(self.root),saved)
 def test_incomplete_publication_and_stale_save_rejected(self):
  g=draft(self.model);g['status']='published';g['description']='';saved=save(self.model,self.model['revision'],self.root)
  with self.assertRaises(ValueError):publish(saved['revision'],self.root)
  with self.assertRaises(ValueError):save(self.model,self.model['revision'],self.root)
 def test_historical_identity_and_legacy_are_protected(self):
  bad=copy.deepcopy(self.model);bad['identities'].clear()
  with self.assertRaises(ValueError):save(bad,bad['revision'],self.root)
  bad=copy.deepcopy(self.model);old=bad['guides'].pop(0);new=draft(bad);new['slug']=old['id']
  with self.assertRaises(ValueError):save(bad,bad['revision'],self.root)
 def test_delete_keeps_historical_tombstone_and_restore_is_private(self):
  before=(self.root/'guides/index.html').read_bytes();deleted=next(g for g in self.model['guides'] if g['id'] in self.model['identities']);self.model['guides'].remove(deleted);saved=save(self.model,self.model['revision'],self.root)
  outputs=render_outputs(self.root,prepare(saved,self.root));self.assertIn('noindex',outputs[guide_route(deleted['id']).strip('/')+'/index.html'])
  app=Application(self.root);restored=app.restore(app.backups()[0]['id']);self.assertEqual(len(restored['guides']),self.initial_count);self.assertEqual(before,(self.root/'guides/index.html').read_bytes())
 def test_invalid_upload_and_paths_rejected(self):
  app=Application(self.root)
  for name,data in [('evil.html',b'<script>'),('fake.zip',b'notzip'),('image.png',b'notpng')]:
   with self.assertRaises(ValueError):app.upload(io.BytesIO(data),len(data),name)
  from guide_content import local_asset
  with self.assertRaises(ValueError):local_asset('assets/../../outside.png',self.root)
 def test_http_requires_token_and_origin_and_hides_sources(self):
  app=Application(self.root);server=ThreadingHTTPServer(('127.0.0.1',0),Handler);server.app=app;t=threading.Thread(target=server.serve_forever,daemon=True);t.start();base='http://127.0.0.1:'+str(server.server_port)
  try:
   for route in ['/api/state','/Herramientas/Recursos/Guias/contenido.json']:
    with self.assertRaises(HTTPError) as raised:urlopen(base+route)
    raised.exception.close()
   request=Request(base+'/api/save',data=b'{}',headers={'Content-Type':'application/json','X-Guias-Token':app.token,'Origin':'https://example.com'})
   with self.assertRaises(HTTPError) as raised:urlopen(request)
   raised.exception.close()
   with urlopen(Request(base+'/api/state',headers={'X-Guias-Token':app.token})) as response:self.assertEqual(json.load(response)['model'],self.model)
  finally:server.shutdown();server.server_close();t.join()
if __name__=='__main__':unittest.main(verbosity=2)
