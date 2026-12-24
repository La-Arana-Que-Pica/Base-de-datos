"""LAqP guide interchange v1: explicit, untrusted, reference-only editorial data."""
import copy,json,re,uuid,time,sys
from pathlib import Path
from urllib.parse import urlsplit,unquote
from datetime import date
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'Generadores'))
from guide_content import validate,local_asset,walk,KINDS
from guide_components import COMPONENTS
FORMAT='laqp.guide';VERSION=1;MAX_BYTES=5*1024*1024;MAX_BLOCKS=1000
GUIDE_FIELDS={'id','title','description','category','author','date','updatedAt','readTime','locale','status','visibility','indexable','image','thumbnail','thumbnailPosition','thumbnailFit','seo','blocks','related','tutorialIds','faq','showFaq','platforms','toc'}
COMMON={'id','type'}
FIELDS={'section':{'title','children'},'subsection':{'title','children'},'paragraph':{'text','href','link_text'},'list':{'items'},'steps':{'items'},'image':{'src','alt','caption','width'},'gallery':{'images','columns'},'note':{'title','text'},'tip':{'title','text'},'warning':{'title','text'},'code':{'title','language','code'},'video':{'title','video_id','start_seconds'},'download':{'name','url','text','size'},'component':{'component'}}
RESERVED={'contenido','indice','articulo','relacionadas','videos','comunidad','resources-title','related-title','header'}
class ExchangeError(ValueError):pass

def fail(message):raise ExchangeError(message)
def obj(value,fields,label):
 if not isinstance(value,dict):fail(label+': se esperaba un objeto.')
 extra=set(value)-fields
 if extra:fail(label+': campo no admitido «'+str(sorted(extra)[0])[:60]+'».')
 return value

def text(value,label,limit=100000):
 if not isinstance(value,str):fail(label+': se esperaba texto.')
 if len(value)>limit or any(ord(c)<32 and c not in '\n\r\t' for c in value):fail(label+': texto demasiado largo o con caracteres no permitidos.')
 return value

def identifier(value,label):
 if not isinstance(value,str) or len(value)>140 or not re.fullmatch('[a-z0-9]+(?:-[a-z0-9]+)*',value):fail(label+': identificador inválido; usá letras minúsculas, números y guiones.')
 return value

def sequence(value,label,limit=2000):
 if not isinstance(value,list) or len(value)>limit:fail(label+': lista inválida o demasiado extensa.')
 return value

def url(value,label,asset=False,image=False):
 text(value,label,4000)
 if not value:return value
 if any(c.isspace() for c in value[:value.find(':')+1]) or any(ord(c)<32 for c in value):fail(label+': dirección inválida.')
 parsed=urlsplit(value)
 if parsed.scheme or parsed.netloc:
  if asset or parsed.scheme not in {'http','https'} or not parsed.hostname or parsed.username or parsed.password:fail(label+': dirección no permitida.')
  if any(c.isspace() for c in parsed.netloc):fail(label+': servidor inválido.')
  try:parsed.port
  except ValueError:fail(label+': puerto inválido.')
  return value
 decoded=parsed.path
 for _ in range(4):decoded=unquote(decoded)
 parts=decoded.lstrip('/').rstrip('/').split('/')
 if '\\' in decoded or ':' in decoded or decoded.startswith('//') or any(p in {'.','..',''} for p in parts) or asset and (parsed.query or parsed.fragment):fail(label+': ruta local no permitida.')
 if not asset and not value.startswith('/'):fail(label+': los enlaces internos deben comenzar por /.')
 allowed=('assets/','img/') if asset else ('guia/','guides/','option-files/','spider-patch/','tools/','editors/','downloads.html','calculadora-medias.html')
 if not decoded.lstrip('/').startswith(allowed):fail(label+': utilizá un enlace web o una referencia local permitida.')
 if asset:
  suffix=Path(parts[-1]).suffix.lower();permitted={'.png','.jpg','.jpeg','.webp','.gif','.avif'} if image else {'.zip','.rar','.7z','.pdf','.txt'}
  if suffix not in permitted:fail(label+': tipo de archivo local no admitido.')
 return value

def _pairs(pairs):
 result={}
 for key,value in pairs:
  if key in result:fail('El archivo repite el campo «'+key[:60]+'».')
  result[key]=value
 return result

def parse(raw):
 if isinstance(raw,str):
  try:raw=raw.encode('utf-8')
  except UnicodeError:fail('El archivo debe estar codificado en UTF-8.')
 if not isinstance(raw,bytes) or len(raw)>MAX_BYTES:fail('El archivo de guía debe pesar menos de 5 MB.')
 try:source=raw.decode('utf-8-sig')
 except UnicodeError:fail('No se pudo leer el archivo como UTF-8.')
 # Bound nesting before the JSON decoder recurses; brackets inside strings are data.
 depth=0;quoted=False;escaped=False
 for char in source:
  if quoted:
   if escaped:escaped=False
   elif char=='\\':escaped=True
   elif char=='"':quoted=False
  elif char=='"':quoted=True
  elif char in '[{':
   depth+=1
   if depth>20:fail('La estructura del archivo es demasiado profunda.')
  elif char in ']}':depth-=1
 try:document=json.loads(source,object_pairs_hook=_pairs,parse_constant=lambda value:fail('El archivo contiene un número JSON no válido.'))
 except ExchangeError:raise
 except (ValueError,RecursionError):fail('No se pudo leer el JSON. Revisá comillas, comas y llaves.')
 return validate_document(document)

def validate_document(document):
 obj(document,{'format','schema_version','guide'},'Archivo')
 if document.get('format')!=FORMAT:fail('Este archivo no utiliza el formato de Guías LAqP.')
 if type(document.get('schema_version')) is not int or document['schema_version']!=VERSION:fail('Versión de formato no compatible. Se necesita la versión 1.')
 g=copy.deepcopy(obj(document.get('guide'),GUIDE_FIELDS,'Guía'))
 if not text(g.get('title'),'Título',300).strip():fail('La guía necesita un título.')
 if 'blocks' not in g:fail('La guía necesita una lista de bloques.')
 if 'id' in g:identifier(g['id'],'ID de guía')
 for key in ['description','category','author','readTime','image','thumbnail']:
  if key in g:text(g[key],key,5000)
 for key in ['date','updatedAt']:
  if key in g:
   text(g[key],key,10)
   if not g[key]:continue
   try:date.fromisoformat(g[key])
   except ValueError:fail(key+': utilizá una fecha YYYY-MM-DD.')
 for key in ['indexable','showFaq']:
  if key in g and type(g[key]) is not bool:fail(key+': se esperaba verdadero o falso.')
 for key,choices in {'status':{'draft','published','hidden'},'visibility':{'catalog','archive','unlisted'},'locale':{'es'},'thumbnailFit':{'cover','contain'},'toc':{'auto','on','off'}}.items():
  if key in g and (not isinstance(g[key],str) or g[key] not in choices):fail(key+': opción no admitida.')
 if 'thumbnailPosition' in g:
  pos=text(g['thumbnailPosition'],'Posición',60)
  if pos not in {'center','top','bottom','left','right'}:
   match=re.fullmatch(r'([0-9]{1,3}(?:\.[0-9]+)?)% ([0-9]{1,3}(?:\.[0-9]+)?)%',pos)
   if not match or any(float(v)>100 for v in match.groups()):fail('Posición de miniatura inválida.')
 for key in ['related','tutorialIds','platforms']:
  if key in g:
   values=sequence(g[key],key,200)
   if all(isinstance(v,str) for v in values) and len(set(values))!=len(values):fail(key+': hay referencias duplicadas.')
   for value in values:
    text(value,key,200)
    if key=='related':identifier(value,'Guía relacionada')
    if key=='platforms' and value not in {'PC','PS4','PS5'}:fail('Plataforma desconocida.')
 if 'seo' in g:
  obj(g['seo'],{'title','description','image'},'SEO')
  for key,value in g['seo'].items():text(value,'SEO '+key,5000)
 for pair in sequence(g.get('faq',[]),'Preguntas frecuentes',200):
  if not isinstance(pair,list) or len(pair)!=2:fail('Cada pregunta frecuente debe contener pregunta y respuesta.')
  for value in pair:text(value,'Pregunta/respuesta')
 for key in ['image','thumbnail']:url(g.get(key,''),key,asset=True,image=True)
 if g.get('seo',{}).get('image'):url(g['seo']['image'],'Imagen SEO',asset=True,image=True)
 ids=set();count=0
 def blocks(items,parent='root'):
  nonlocal count
  sequence(items,'Bloques',MAX_BLOCKS)
  for b in items:
   count+=1
   if count>MAX_BLOCKS:fail('Una guía puede contener hasta 1000 bloques.')
   if not isinstance(b,dict) or not isinstance(b.get('type'),str) or b.get('type') not in KINDS:fail('Hay un tipo de bloque desconocido.')
   kind=b['type'];obj(b,COMMON|FIELDS[kind],'Bloque '+kind)
   if 'id' in b:
    bid=identifier(b['id'],'ID de bloque')
    if bid in ids or bid in RESERVED or bid.startswith('card-'):fail('ID de bloque repetido o reservado: '+bid)
    ids.add(bid)
   if kind=='section' and parent!='root' or kind=='subsection' and parent!='section':fail('La jerarquía de secciones y subsecciones no es válida.')
   if kind in {'section','subsection'}:
    text(b.get('title'),'Encabezado',1000)
    if 'children' not in b:fail('Un encabezado necesita la lista children.')
    blocks(b['children'],kind)
   for key in FIELDS[kind]-{'children','items','images','columns','start_seconds'}:
    if key in b:text(b[key],kind+' / '+key)
   required={'paragraph':'text','code':'code','component':'component','list':'items','steps':'items','gallery':'images'}
   if kind in required and required[kind] not in b:fail('Falta '+required[kind]+' en un bloque '+kind+'.')
   if kind in {'list','steps'}:
    for item in sequence(b['items'],'Elementos',2000):text(item,'Elemento')
   if kind=='image':url(b.get('src',''),'Imagen',asset=True,image=True)
   if kind=='gallery':
    for image in sequence(b['images'],'Galería',200):
     obj(image,{'src','alt','caption'},'Imagen de galería')
     for k,v in image.items():text(v,'Imagen '+k)
     url(image.get('src',''),'Imagen de galería',asset=True,image=True)
    if 'columns' in b and (type(b['columns']) is not int or b['columns'] not in {1,2,3}):fail('La galería admite 1, 2 o 3 columnas.')
   if 'width' in b and b['width'] not in {'full','compact'}:fail('Ancho de imagen inválido.')
   if kind=='component' and b['component'] not in COMPONENTS:fail('Componente interactivo no autorizado: '+b['component'][:100])
   if kind=='video':
    if b.get('video_id') and not re.fullmatch('[A-Za-z0-9_-]{11}',b['video_id']):fail('Identificador de YouTube inválido.')
    seconds=b.get('start_seconds',0)
    if type(seconds) is not int or not 0<=seconds<=604800:fail('El segundo de inicio debe ser un entero entre 0 y 604800.')
   if kind=='download':
    link=b.get('url','')
    url(link,'Descarga',asset=not bool(urlsplit(link).scheme))
   if b.get('href'):url(b['href'],'Enlace de párrafo')
 blocks(g['blocks'])
 for block in walk(g['blocks']):
  if block['type']=='gallery' and block.get('id') and any(block['id']+'-'+str(n) in ids for n in range(len(block['images']))):fail('Un ID de bloque colisiona con una imagen de galería.')
 return {'format':FORMAT,'schema_version':VERSION,'guide':g}

def export_guide(guide):
 # This is a defined projection, not a dump of the library/ledger/temporary state.
 ignored={'sections','_aliases','pendingRelated','pending_image','pending_thumbnail'}
 unknown=set(guide)-GUIDE_FIELDS-ignored
 if unknown:fail('La guía contiene un ajuste todavía no intercambiable: '+str(sorted(unknown)[0]))
 g={key:copy.deepcopy(value) for key,value in guide.items() if key in GUIDE_FIELDS}
 for key in ['image','thumbnail']:
  if not g.get(key) and guide.get('pending_'+key):g[key]=guide['pending_'+key]
 if 'seo' in g:
  source=g['seo'];g['seo']={k:v for k,v in source.items() if k!='pending_image'}
  if not g['seo'].get('image') and source.get('pending_image'):g['seo']['image']=source['pending_image']
 def project(items):
  result=[]
  for original in items:
   b=copy.deepcopy(original)
   for field in ['src','url']:
    pending=b.pop('pending_'+field,None)
    if pending and not b.get(field):b[field]=pending
   if b.get('children') is not None:b['children']=project(b['children'])
   if b.get('images') is not None:
    for image in b['images']:
     pending=image.pop('pending_src',None)
     if pending and not image.get('src'):image['src']=pending
   result.append(b)
  return result
 g['blocks']=project(g.get('blocks',[]))
 document=validate_document({'format':FORMAT,'schema_version':VERSION,'guide':g})
 raw=json.dumps(document,ensure_ascii=False,indent=2)+'\n'
 if len(raw.encode('utf-8'))>MAX_BYTES:fail('La guía supera el máximo de 5 MB del formato de intercambio.')
 return raw

def normalized(document,model,root):
 source=copy.deepcopy(document['guide']);warnings=[]
 defaults={'description':'','category':'PES 2018','author':'','date':'','updatedAt':'','readTime':'','locale':'es','visibility':'catalog','indexable':True,'image':'','thumbnail':'','thumbnailPosition':'center','thumbnailFit':'cover','seo':{},'related':[],'tutorialIds':[],'faq':[],'showFaq':False}
 g={**defaults,**source};g['status']='draft'
 def check_ref(holder,key,label):
  value=holder.get(key,'');holder.setdefault(key,'')
  if not value:return
  if urlsplit(value).scheme:return
  name=value.lstrip('/');target=(Path(root)/name).resolve();base=Path(root).resolve()
  private=(base/'Herramientas/Recursos/Guias/archivos'/Path(name).name).resolve() if name.startswith('assets/guias-editor/') else target
  if not private.is_relative_to(base) or not target.is_relative_to(base):fail(label+': referencia fuera del proyecto.')
  try:local_asset(value,root)
  except ValueError:
   holder['pending_'+key]=value;holder[key]='';warnings.append(label+': archivo no disponible; queda pendiente.')
 for key,label in [('image','Portada'),('thumbnail','Miniatura')]:check_ref(g,key,label)
 check_ref(g['seo'],'image','Imagen para compartir')
 for b in walk(g['blocks']):
  b.setdefault('id','block-'+uuid.uuid4().hex[:12])
  if b['type']=='image':
   b.setdefault('alt','');b.setdefault('caption','');check_ref(b,'src','Imagen '+b['id'])
  if b['type']=='gallery':
   for n,image in enumerate(b['images']):
    image.setdefault('alt','');image.setdefault('caption','');check_ref(image,'src','Galería '+b['id']+' / '+str(n+1))
  if b['type']=='download':b.setdefault('name','');b.setdefault('text','');check_ref(b,'url','Descarga '+b['id'])
  if b['type']=='video':b.setdefault('title','');b.setdefault('video_id','');b.setdefault('start_seconds',0)
  if b['type'] in {'note','tip','warning'}:b.setdefault('title','');b.setdefault('text','')
 known={x['id'] for x in model['guides']}|set(model.get('identities',{}));pending=[key for key in g['related'] if key not in known]
 if pending:g['pendingRelated']=pending;warnings.append('Relaciones no disponibles en esta biblioteca: '+', '.join(pending[:8])+'. Se conservan como referencias.')
 images=sum(1 for b in walk(g['blocks']) if b['type']=='image' and not b.get('src'))+sum(1 for b in walk(g['blocks']) if b['type']=='gallery' for image in b['images'] if not image.get('src'))
 nodes=list(walk(g['blocks']));summary={'title':g['title'],'category':g['category'],'sections':sum(b['type']=='section' for b in nodes),'subsections':sum(b['type']=='subsection' for b in nodes),'blocks':len(nodes),'pending_images':images,'pending_covers':sum(not g.get(k) for k in ['image','thumbnail']),'components':sum(b['type']=='component' for b in nodes),'warnings':warnings[:40]}
 return g,summary

def slug(title):return re.sub('[^a-z0-9]+','-',__import__('unicodedata').normalize('NFKD',title).encode('ascii','ignore').decode().lower()).strip('-')[:95] or 'guia'

def review(raw,model,root):
 document=parse(raw);g,summary=normalized(document,model,root);candidate=g.get('id') or slug(g['title']);existing=next((x for x in model['guides'] if x['id']==candidate),None);reserved=any(x['slug']==candidate for x in model.get('identities',{}).values())
 summary.update(conflict=bool(existing or reserved),existing_id=existing['id'] if existing else None,existing_title=existing['title'] if existing else None,reserved_url=reserved and not existing,candidate_id=candidate)
 return document,summary

def integrate(document,model,root,mode='new',target=None):
 document=validate_document(document);result=copy.deepcopy(model);g,summary=normalized(document,result,root);candidate=g.get('id') or slug(g['title'])
 if mode=='replace':
  existing=next((x for x in result['guides'] if x['id']==target),None)
  if not existing or candidate!=existing['id']:fail('No se encontró la guía en conflicto para reemplazar.')
  g['id']=existing['id'];result['guides'][result['guides'].index(existing)]=g
 elif mode=='new':
  reserved={x['id'] for x in result['guides']}|{v['slug'] for v in result.get('identities',{}).values()}
  while candidate in reserved:candidate=(g.get('id') or slug(g['title']))[:110]+'-'+uuid.uuid4().hex[:8]
  g['id']=candidate;result['guides'].insert(0,g)
 else:fail('Elegí importar como nueva guía o reemplazar la existente.')
 validate(result,root,strict=False)
 return result,g['id']
