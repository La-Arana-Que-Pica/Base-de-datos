"""Private editorial operations. Save, preview and generate are separate actions."""
from pathlib import Path
from datetime import datetime,timezone,date
import copy,json,sys,shutil,hashlib,re,os,tempfile,zipfile,mimetypes,csv,math
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'Generadores'))
from guide_content import ROOT,paths,validate,atomic,json_text,project_lock,walk
from biblioteca_guias import render_outputs,write_outputs,url
from rutas import ROUTES
from externo import salidas
from guide_components import COMPONENTS

def stamp():return datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
def read(path):return json.loads(Path(path).read_text('utf-8'))
def load(root=ROOT):return read(paths(root)[0])
def guard(model,current):
 if model.get('identities')!=current.get('identities'):raise ValueError('No se pueden modificar las identidades históricas.')
 if model.get('legacy')!=current.get('legacy'):raise ValueError('El archivo de importación original está protegido.')
 reserved={v['slug']:key for key,v in current.get('identities',{}).items()}
 for g in model['guides']:
  if reserved.get(g.get('slug') or g['id'],g['id'])!=g['id']:raise ValueError('Esa URL pertenece a una publicación histórica.')
  if (g.get('slug') or g['id'])!=g['id']:raise ValueError('La URL y el identificador deben coincidir para conservar compatibilidad.')
  if any(x not in {guide['id'] for guide in model['guides']} and x not in current.get('identities',{}) and x not in g.get('pendingRelated',[]) for x in g.get('related',[])):raise ValueError('Hay una guía relacionada inexistente.')

def backup(root,reason):
 dest=salidas(root)/'Guias/respaldos'/(stamp()+'-'+reason);dest.mkdir(parents=True,exist_ok=True)
 for p in paths(root):
  if p.exists():shutil.copy2(p,dest/p.name)
 return dest

def save(model,revision,root=ROOT,backup_reason='guardado'):
 with project_lock(root):
  current=load(root)
  if revision!=current['revision']:raise ValueError('El contenido cambió en otra ventana. Recargá antes de guardar.')
  guard(model,current);validate(model,root,strict=False);result=copy.deepcopy(model);result['revision']=current['revision']+1
  backup(root,backup_reason);atomic(paths(root)[0],json_text(result));return result

def prepare(model,root,preview=False):
 result=copy.deepcopy(model)
 for g in result['guides']:
  g.setdefault('seo',{});g.setdefault('category','PES 2018');g.setdefault('date','');g.setdefault('image',g.get('thumbnail',''));g.setdefault('thumbnail',g.get('image',''))
  g['image']=g.get('image') or g.get('thumbnail','')
  if not g.get('readTime'):
   words=sum(len(str(b.get('text','')).split())+sum(len(str(i).split()) for i in b.get('items',[])) for b in walk(g.get('blocks',[])))
   g['readTime']=str(max(1,math.ceil(words/200)))+' min'
  # Keep compatibility exports consistent without keeping a second editable body.
  sections=[]
  for b in g.get('blocks',[]):
   if b['type']=='section':
    nodes=list(walk(b.get('children',[])));s={'heading':b.get('title',''),'body':[n.get('text','') for n in nodes if n['type']=='paragraph'],'list':[i for n in nodes if n['type'] in {'list','steps'} for i in n.get('items',[])]}
    image=next((n for n in nodes if n['type']=='image' and n.get('src')),None)
    if image:s['figure']={'image':image['src'],'alt':image.get('alt',''),'caption':image.get('caption','')}
    sections.append(s)
  g['sections']=sections
  if preview:
   g['title']=g.get('title') or 'Guía sin título';g['description']=g.get('description') or 'Vista previa del borrador.';g['image']=g.get('image') or g.get('thumbnail') or '';g['date']=g.get('date') or date.today().isoformat()
   if g['status']=='hidden':g['status']='draft'
   for b in walk(g.get('blocks',[])):
    if b['type'] in {'section','subsection'}:b['title']=b.get('title') or 'Sección sin título'
    missing=b['type']=='download' and not b.get('url') or b['type']=='video' and not b.get('video_id')
    if missing:b.clear();b.update(id='pendiente-'+stamp().lower(),type='note',title='Bloque pendiente',text='Completá este bloque en el editor para verlo aquí.')
 return result

def plan(model,root=ROOT):
 guard(model,load(root));validate(model,root)
 outputs=render_outputs(root,prepare(model,root))
 return {'files':sorted(outputs),'published':sum(g['status']=='published' for g in model['guides']),'drafts':sum(g['status']=='draft' for g in model['guides'])}

def publish(revision,root=ROOT):
 with project_lock(root):
  model=load(root)
  if model['revision']!=revision:raise ValueError('El contenido cambió. Volvé a revisar antes de generar.')
  validate(model,root);result=prepare(model,root);result['revision']+=1
  for g in result['guides']:
   if g['status']=='published' and g['id'] not in result['identities']:result['identities'][g['id']]={'slug':g['id'],'aliases':[b['id'] for b in walk(g['blocks']) if b['type'] in {'section','subsection'}]}
  files=render_outputs(root,result);base='Herramientas/Recursos/Guias/'
  files[base+'contenido.json']=json_text(result);files[base+'publicado.json']=json_text(result)
  files[base+'salidas.json']=json_text({'generated_at':datetime.now(timezone.utc).isoformat(),'revision':result['revision'],'files':sorted(files)})
  backup(root,'antes-de-generar');written=write_outputs(files,root);return result,written

class Application:
 def __init__(self,root=ROOT):
  import secrets,threading
  self.root=Path(root).resolve();self.token=secrets.token_urlsafe(32);self.lock=threading.RLock();self.preview=None;self.import_reviews={}
  if not paths(self.root)[0].exists():raise ValueError('No se encontró la fuente editorial importada de Guías.')
 def info(self):
  with (self.root/'database/tutoriales.csv').open(encoding='utf-8-sig',newline='') as f:tutorials=list(csv.DictReader(f,delimiter=';'))
  return {'model':load(self.root),'published_revision':read(paths(self.root)[1])['revision'],'published_guides':[g['id'] for g in read(paths(self.root)[1])['guides'] if g['status']=='published'],'root':str(self.root),'routes':ROUTES['guias'],'components':[{'id':k,'title':v['title']} for k,v in COMPONENTS.items()],'tutorials':tutorials}
 def preview_model(self,model,focus=None):
  guard(model,load(self.root));validate(model,self.root,strict=False)
  prepared=prepare(model,self.root,preview=True)
  outputs=render_outputs(self.root,prepared,preview=True)
  stage=salidas(self.root)/'Guias/vista-previa'/stamp()
  stage.mkdir(parents=True,exist_ok=True)
  for name,text in outputs.items():
   if not isinstance(text,bytes):atomic(stage/name,text)
  base=stage.parent.resolve()
  stages=[p for p in sorted(base.iterdir(),reverse=True) if p.is_dir() and re.fullmatch(r'\d{8}T\d{12}Z',p.name)]
  for old in stages[3:]:
   resolved=old.resolve()
   if resolved!=base and resolved.is_relative_to(base):shutil.rmtree(resolved)
  self.preview=stage
  guide=next((g for g in prepared['guides'] if g['id']==focus),None)
  return {'url':url(guide) if guide else '/guides/','library':'/guides/','generation':stage.name}
 def export(self,guide):
  from interchange import export_guide
  content=export_guide(guide);return {'filename':'guia-'+guide.get('id','laqp')+'.json','content':content}
 def review_import(self,raw,revision):
  import secrets,time
  from interchange import review
  current=load(self.root)
  if revision!=current['revision']:raise ValueError('El contenido cambió. Recargá antes de importar.')
  document,summary=review(raw,current,self.root)
  self.import_reviews={k:v for k,v in self.import_reviews.items() if time.monotonic()-v['created']<900}
  while len(self.import_reviews)>=8:self.import_reviews.pop(next(iter(self.import_reviews)))
  key=secrets.token_urlsafe(24);self.import_reviews[key]={'document':document,'summary':summary,'revision':revision,'created':time.monotonic()}
  return {'review_id':key,**summary}
 def confirm_import(self,key,mode,confirm_replace=False):
  import time
  from interchange import integrate
  entry=self.import_reviews.get(key)
  if not entry or time.monotonic()-entry['created']>900:raise ValueError('La revisión venció. Volvé a seleccionar el archivo.')
  if mode=='replace' and (confirm_replace is not True or not entry['summary']['existing_id']):raise ValueError('El reemplazo necesita confirmación explícita.')
  current=load(self.root)
  if entry['revision']!=current['revision']:raise ValueError('El contenido cambió. Revisá el archivo otra vez antes de importar.')
  updated,selected=integrate(entry['document'],current,self.root,mode,entry['summary']['existing_id'])
  result=save(updated,entry['revision'],self.root,'importacion-reemplazo' if mode=='replace' else 'importacion-nueva')
  self.import_reviews.pop(key,None)
  return {'model':result,'selected':selected,'message':'Guía importada y guardada como borrador. La web no cambió.'}
 def assets(self,query='',kind='all'):
  result=[];roots=[self.root/'assets/images',self.root/'assets/guias-editor',self.root/'Herramientas/Recursos/Guias/archivos'];seen=set()
  for base in roots:
   if not base.exists():continue
   # Private uploads resolve by file name only (see guide_content.local_asset): never offer nested files there.
   for p in sorted(base.glob('*') if base.name=='archivos' else base.rglob('*')):
    if not p.is_file() or p.suffix.lower() not in {'.png','.jpg','.jpeg','.webp','.gif','.avif','.zip','.pdf','.txt'}:continue
    image=p.suffix.lower() in {'.png','.jpg','.jpeg','.webp','.gif','.avif'}
    if kind=='image' and not image or kind=='file' and image:continue
    href='/assets/guias-editor/'+p.name if base.name=='archivos' else '/'+p.relative_to(self.root).as_posix()
    if href in seen or query.casefold() not in (p.name+' '+href).casefold():continue
    seen.add(href);result.append({'url':href,'name':p.name,'size':p.stat().st_size,'kind':'image' if image else 'file','private':base.name=='archivos'})
  return result[:1000]
 def upload(self,stream,length,name):
  if not 0<length<=256*1024*1024:raise ValueError('El archivo debe pesar menos de 256 MB.')
  folder=self.root/'Herramientas/Recursos/Guias/archivos';folder.mkdir(parents=True,exist_ok=True)
  ext=Path(name).suffix.lower()
  if ext in {'.png','.jpg','.jpeg','.webp','.gif','.avif'} and length>20*1024*1024:raise ValueError('La imagen debe pesar menos de 20 MB.')
  if ext not in {'.png','.jpg','.jpeg','.webp','.gif','.avif','.zip','.pdf','.txt'}:raise ValueError('Usá una imagen PNG/JPEG/WebP/GIF/AVIF, un ZIP, PDF o TXT.')
  fd,temp=tempfile.mkstemp(prefix='carga-',dir=folder);digest=hashlib.sha256()
  try:
   with os.fdopen(fd,'wb') as out:
    remaining=length
    while remaining:
     chunk=stream.read(min(1024*1024,remaining))
     if not chunk:raise ValueError('La carga se interrumpió. Volvé a seleccionar el archivo.')
     digest.update(chunk);out.write(chunk);remaining-=len(chunk)
   with open(temp,'rb') as incoming:data=incoming.read(32)
   valid=ext=='.zip' and zipfile.is_zipfile(temp) or ext=='.png' and data.startswith(b'\x89PNG\r\n\x1a\n') or ext in {'.jpg','.jpeg'} and data.startswith(b'\xff\xd8\xff') or ext=='.webp' and data.startswith(b'RIFF') and data[8:12]==b'WEBP' or ext=='.gif' and data.startswith((b'GIF87a',b'GIF89a')) or ext=='.avif' and b'ftyp' in data and (b'avif' in data or b'avis' in data) or ext=='.pdf' and data.startswith(b'%PDF-') or ext=='.txt'
   if not valid:raise ValueError('El contenido no coincide con el tipo de archivo.')
   if ext=='.txt':Path(temp).read_text('utf-8')
   stem=re.sub(r'[^a-zA-Z0-9_-]','-',Path(name).stem)[:55].strip('-') or 'archivo';filename=stem+'-'+digest.hexdigest()[:12]+ext
   os.replace(temp,folder/filename)
   return {'url':'/assets/guias-editor/'+filename,'name':name,'size':length,'kind':'image' if ext in {'.png','.jpg','.jpeg','.webp','.gif','.avif'} else 'file','private':True}
  finally:
   if Path(temp).exists():Path(temp).unlink()
 def backups(self):
  base=salidas(self.root)/'Guias/respaldos';result=[]
  if base.exists():
   for p in sorted(base.glob('*/contenido.json'),reverse=True):result.append({'id':p.relative_to(base).as_posix(),'label':p.parent.name})
  return result[:100]
 def restore(self,name):
  if name not in {b['id'] for b in self.backups()}:raise ValueError('Respaldo no válido.')
  current=load(self.root);restored=read(salidas(self.root)/'Guias/respaldos'/name);restored['identities']=copy.deepcopy(current['identities']);restored['legacy']=copy.deepcopy(current['legacy']);return save(restored,current['revision'],self.root)
