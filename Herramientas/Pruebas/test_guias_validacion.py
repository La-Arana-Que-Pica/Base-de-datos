"""Mensajes de validación de Guías: siempre guía, ubicación del bloque y problema concreto. Copias aisladas."""
from pathlib import Path
import copy,json,sys,tempfile,unittest
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Herramientas/Guias'));sys.path.insert(0,str(ROOT/'Herramientas/Generadores'))
from guide_content import validate,walk
from workspace import Application,load

def published(model):return next(g for g in model['guides'] if g['status']=='published' and any(b.get('type')=='section' and b.get('children') for b in g['blocks']))

class ValidationMessages(unittest.TestCase):
 def setUp(self):self.model=json.loads((ROOT/'Herramientas/Recursos/Guias/publicado.json').read_text('utf-8'))
 def test_current_published_library_is_valid(self):validate(copy.deepcopy(self.model),ROOT)
 def test_image_without_file_names_guide_section_and_block(self):
  g=published(self.model);section=next(b for b in g['blocks'] if b.get('type')=='section' and b.get('children'))
  section['children'].append({'id':'captura-pendiente','type':'image','src':'','alt':'Captura de prueba','caption':''})
  with self.assertRaises(ValueError) as ctx:validate(self.model,ROOT)
  text=str(ctx.exception)
  for part in ['«'+g['title']+'»',section['title'],'Imagen '+str(len(section['children'])),'Captura de prueba','[id captura-pendiente]','falta el archivo de imagen']:self.assertIn(part,text)
  self.assertNotIn('falta la descripción',text)
 def test_every_incomplete_image_is_reported_together(self):
  g=published(self.model);section=next(b for b in g['blocks'] if b.get('type')=='section' and b.get('children'))
  section['children']+=[{'id':'sin-alt','type':'image','src':g['image'],'alt':' ','caption':''},
                        {'id':'galeria-x','type':'gallery','columns':2,'images':[{'src':g['image'],'alt':'ok'},{'src':'','alt':''}]}]
  with self.assertRaises(ValueError) as ctx:validate(self.model,ROOT)
  text=str(ctx.exception)
  self.assertIn('2 problemas',text);self.assertIn('[id sin-alt]: falta la descripción (texto alternativo)',text)
  self.assertIn('[id galeria-x]: imagen 2 de la galería: falta el archivo de imagen y falta la descripción',text)
 def test_drafts_can_be_saved_but_never_published_incomplete(self):
  g=published(self.model);g['status']='draft';section=next(b for b in g['blocks'] if b.get('type')=='section' and b.get('children'))
  section['children'].append({'id':'borrador-img','type':'image','src':'','alt':'','caption':''})
  validate(copy.deepcopy(self.model),ROOT,strict=False);validate(copy.deepcopy(self.model),ROOT)
  g['status']='published'
  with self.assertRaises(ValueError):validate(self.model,ROOT)
 def test_structural_and_asset_errors_have_context(self):
  g=published(self.model);section=next(b for b in g['blocks'] if b.get('type')=='section' and b.get('children'))
  section['children'].append({'id':'ruta-mala','type':'image','src':'/assets/no-existe.png','alt':'x'})
  with self.assertRaises(ValueError) as ctx:validate(self.model,ROOT,strict=False)
  self.assertIn('«'+g['title']+'» › '+section['title'],str(ctx.exception));self.assertIn('Recurso inexistente',str(ctx.exception))
 def test_media_picker_only_offers_paths_the_generator_resolves(self):
  with tempfile.TemporaryDirectory(prefix='guias-media-') as tmp:
   root=Path(tmp);private=root/'Herramientas/Recursos/Guias/archivos';(private/'sub').mkdir(parents=True)
   (private/'ok.png').write_bytes(b'x');(private/'sub/anidada.png').write_bytes(b'x')
   (root/'Herramientas/Recursos/Guias/contenido.json').write_text(json.dumps({'schema_version':1,'revision':1,'guides':[],'identities':{},'legacy':{}}),encoding='utf-8')
   urls=[a['url'] for a in Application(root).assets(kind='image')]
   self.assertIn('/assets/guias-editor/ok.png',urls);self.assertNotIn('/assets/guias-editor/anidada.png',urls)
   from guide_content import local_asset
   for u in urls:local_asset(u,root)

if __name__=='__main__':unittest.main(verbosity=2)
