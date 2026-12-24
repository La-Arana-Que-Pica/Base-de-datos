"""Canonical Spider Patch renderer used by the manager, Python and Node builds."""
from pathlib import Path
from datetime import date
from html import escape as esc
from urllib.parse import quote
import argparse, copy, csv, io, json, os, re, shutil, sys, xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Herramientas/SpiderPatch'))
from dom import parse, Node
from rutas import localizar_enlaces
from model import (ContentError, ROOT, paths, read, atomic, json_text, stamp, backup_root, validate,
                   load_working, load_published, only_published, clean_html, video_url)
SITE='https://laqp.website'

def template(root,name):return parse((Path(root)/'Herramientas/Generadores/templates/spider-patch'/name).with_suffix('.html').read_text(encoding='utf-8'))
def put(node,value):
    if node is not None:node.text_set(value)
def platform(e):return ' / '.join(e.get('platforms') or ['PC','PS4','PS5']) if e['platform']=='all' else {'pc':'PC','playstation':'PS4 / PS5'}[e['platform']]
def home_install_links(node,version):
    """«Cómo instalar» de la portada: apunta a la sección de instalación de la última versión, por plataforma."""
    for link in node.all(cls='sp-install-link'):
        edition=next((e for e in version.get('editions',[]) if e.get('platform')==link.attrs.get('data-platform') and e.get('status','published')=='published'),None)
        if not edition:link.remove();continue
        anchor=next((str(b['id']) for b in edition.get('blocks',[]) if str(b.get('id','')).endswith('instalacion')),'')
        from spider_patch_site import sp as _sp, platform_rel as _platform_rel
        link.attrs['href']=_sp('es',_platform_rel(version,edition))+('#'+anchor if anchor else '')
def visible_versions(model):return model.get('versions',[])
def latest_version(model):
    eligible=[v for v in visible_versions(model) if v.get('status')=='published' and v.get('kind')!='addon' and any(e.get('status')=='published' and any(d.get('status')=='published' and d.get('kind')=='complete' and d.get('files') for d in e.get('downloads',[])) for e in v.get('editions',[]))]
    def key(v):return (v.get('published_at',''),tuple(int(x) for x in re.findall(r'\d+',v.get('version',''))))
    return max(eligible,key=key,default=None)
def active_downloads(e):return e.get('downloads',[])
def primary(e):return next((d for d in active_downloads(e) if d.get('kind')=='complete'),next(iter(active_downloads(e)),{}))
def files_count(e):return len(primary(e).get('files',[]))
def long_date(value):
    months=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']
    try:
        d=date.fromisoformat(value);return f'{d.day:02} de {months[d.month-1]} de {d.year}'
    except ValueError:return value or ''
def exports(model,latest):
    rows=[]
    for v in model['versions']:
        for e in v['editions']:
            legacy=copy.deepcopy(e.get('legacy',{}).get('json',{}));parts=[{'name':f['name'],'url':f.get('url',''),'size':f.get('size','')} for f in primary(e).get('files',[])]
            from spider_patch_site import sp as _sp, platform_rel as _platform_rel
            legacy.update({'url':_sp('es',_platform_rel(v,e)),'id':e['id'],'slug':e['slug'],'title':v['title'],'description':e.get('description',''),'version':v['version'],'game':'PES 2018','season':v['season_id'],'date':v.get('published_at',''),'platforms':e.get('platforms') or (['PC'] if e['platform']=='pc' else ['PS4','PS5']),'cover':e.get('cover') or v.get('cover',''),'featured':bool(latest and v['id']==latest['id']),'status':'Disponible','category':'Complemento' if v.get('kind')=='addon' else 'Option File','download_parts':parts,'tutorial':video_url(e.get('tutorial')) or ''})
            rows.append(legacy)
    output=io.StringIO(newline='');fields=['id','titulo','version','juego','plataforma','descripcion','link','miniatura','destacado','categoria','fecha','detalles','estado','tags','links'];writer=csv.DictWriter(output,fieldnames=fields,delimiter=';',lineterminator='\n');writer.writeheader()
    for e in rows:
        writer.writerow({'id':e['id'],'titulo':e['title'],'version':e['version'],'juego':'PES 2018','plataforma':'/'.join(e['platforms']),'descripcion':e['description'],'link':next(iter(e['download_parts']),{}).get('url',''),'miniatura':e['cover'],'destacado':'1' if e['featured'] else '0','categoria':e['category'],'fecha':e['date'],'detalles':e['url'],'estado':'Disponible','tags':'PES 2018 | '+e['season'],'links':' | '.join(p['name']+'::'+p['url'] for p in e['download_parts'])})
    return rows,output.getvalue()

def render_outputs(model,root=ROOT,output_root=None,preview=False,focus=None):
    """Centro multilingüe /spider-patch/ (rediseño 2026-12) y redirecciones de las rutas históricas."""
    from spider_patch_site import render_site, sitemap, clean_main_sitemap, robots, sp, version_rel
    root=Path(root);output_root=Path(output_root or root);validate(model,root,publishing=not preview)
    public=copy.deepcopy(model) if preview else only_published(model)
    if preview:
        public['versions']=[v for v in public['versions'] if v.get('status')!='hidden' or v['id']==focus]
        for v in public['versions']:
            v['editions']=[e for e in v.get('editions',[]) if e.get('status')!='hidden' or v['id']==focus]
            for e in v['editions']:e['downloads']=[d for d in e.get('downloads',[]) if d.get('status')!='hidden' or v['id']==focus]
    latest=latest_version(only_published(model))
    if preview and focus:latest=next((v for v in public['versions'] if v['id']==focus and v.get('kind')!='addon' and v.get('editions')),latest)
    def source(name):
        p=output_root/name
        return p.read_text(encoding='utf-8-sig') if p.exists() else (root/name).read_text(encoding='utf-8-sig')
    legacy=lambda rel:(output_root/rel).exists() or (root/rel).exists()
    result,targets=render_site(public,root,latest,preview,focus,legacy)
    flat,csv_text=exports(public,latest);result['database/option-files.json']=json_text(flat);result['database/descargas.csv']=csv_text
    index=json.loads(source('database/content-index.json'));items=index.setdefault('items',{})
    for key in list(items):
        if key.startswith('download:'):items.pop(key)
    for e in flat:items['download:'+e['slug']]={'title':e['title'],'url':e['url']}
    result['database/content-index.json']=json_text(index)
    if not preview:
        lastmods={'':max((v.get('updated_at') or v.get('published_at','') for v in public['versions']),default='')}
        for v in public['versions']:
            stamp_=v.get('updated_at') or v.get('published_at','')
            lastmods[version_rel(v)]=stamp_
            for e in v['editions']:
                from spider_patch_site import platform_rel
                lastmods[platform_rel(v,e)]=stamp_
        result['sitemap-spider-patch.xml']=sitemap(targets,lastmods)
        for name,clean in (('sitemap.xml',clean_main_sitemap),('robots.txt',robots)):
            if (output_root/name).exists() or (root/name).exists():result[name]=clean(source(name))
    home=source('index.html');home_doc=parse(home);promo=home_doc.find(id='featured-of-section')
    if promo and latest:
        new=template(root,'home').children[0];put(new.find(cls='sp-home-description'),(latest.get('home_description') or 'Descubrí {version}: '+latest.get('summary','')).replace('{version}',latest['title']));image=new.find(cls='sp-home-promo-image');image.attrs['href']=sp('es',version_rel(latest));image.find(tag='img').attrs.update({'src':latest.get('cover',''),'alt':'Portada de '+latest['title']});put(image.find(cls='sp-latest'),'ÚLTIMA VERSIÓN DISPONIBLE · '+latest['version']);home_install_links(new,latest);promo.replace(new);result['index.html']=home_doc.render()
    elif promo:
        promo.remove();result['index.html']=home_doc.render()
    def media_values(value):
        if isinstance(value,dict):
            for item in value.values():yield from media_values(item)
        elif isinstance(value,list):
            for item in value:yield from media_values(item)
        elif isinstance(value,str):
            yield from re.findall(r'/assets/images/spider-patch/[A-Za-z0-9_.-]+',value)
    for image in set(media_values(public)):
        private=root/'Herramientas/Recursos/Spider-Patch/imagenes'/Path(image).name
        if private.is_file():result[image.lstrip('/')]=private.read_bytes()
    for name,content in result.items():
        if not name.endswith('.html') or name=='index.html' or 'spider-patch/' not in name:continue
        if name[2:3]=='/':content=result[name]=localizar_enlaces(content,name[:2])
        doc=parse(content);ids=[n.attrs['id'] for n in doc.walk() if n.raw is None and 'id' in n.attrs]
        if len(ids)!=len(set(ids)):raise ContentError('IDs HTML duplicados en '+name+': '+', '.join(sorted({i for i in ids if ids.count(i)>1})))
        if len(doc.all(tag='h1'))!=1:raise ContentError('La página necesita un H1 único: '+name)
    return result

def write_outputs(outputs,output_root,root=ROOT,writer=None,backup=True,extra=None):
    output_root=Path(output_root).resolve();root=Path(root).resolve();combined=dict(outputs);combined.update(extra or {})
    transaction=backup_root(root)/(stamp()+'-generacion') if backup else None;written=[];originals={}
    if transaction:transaction.mkdir(parents=True,exist_ok=True)
    for relative,content in combined.items():
        target=(output_root/relative).resolve()
        if not target.is_relative_to(output_root):raise ContentError('Ruta de salida no permitida.')
        if target.exists() and (target.read_bytes()==content if isinstance(content,bytes) else target.read_text(encoding='utf-8-sig')==content):continue
        originals[relative]=target.read_bytes() if target.exists() else None
        if transaction and target.exists():
            saved=transaction/relative;saved.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(target,saved)
    if transaction:atomic(transaction/'operacion.json',json_text({'state':'preparada','files':list(originals),'created':[f for f,v in originals.items() if v is None]}))
    try:
        for relative in originals:
            target=output_root/relative
            written.append(relative)
            if writer:writer(target,combined[relative])
            else:atomic(target,combined[relative])
    except Exception:
        for relative in reversed(written):
            target=output_root/relative
            if originals[relative] is None:target.unlink(missing_ok=True)
            else:target.write_bytes(originals[relative])
        raise
    if transaction:atomic(transaction/'operacion.json',json_text({'state':'completa','files':written,'created':[f for f,v in originals.items() if v is None]}))
    return written

def generate(root=ROOT,output_root=None,writer=None):
    root=Path(root);target=Path(output_root or root);model=load_published(root);outputs=render_outputs(model,root,target)
    return write_outputs(outputs,target,root,writer=writer,backup=target.resolve()==root.resolve())

def publish(model,root=ROOT):
    root=Path(root);validate(model,root,publishing=True,previous=load_working(root));new=copy.deepcopy(model);new['revision']=model['revision']+1
    for v in new['versions']:
        if v.get('status')!='published':continue
        for e in v.get('editions',[]):
            if e.get('status')=='published':new.setdefault('identities',{}).setdefault(e['id'],{'slug':e['slug'],'comments_id':e['comments_id'],'title':e.get('heading') or v['title'],'platform':e['platform']})
    outputs=render_outputs(new,root);source,snapshot=paths(root)
    manifest=root/'Herramientas/Recursos/Spider-Patch/salidas.json'
    extra={str(source.relative_to(root)).replace('\\','/'):json_text(new),str(snapshot.relative_to(root)).replace('\\','/'):json_text(only_published(new)),str(manifest.relative_to(root)).replace('\\','/'):json_text({'schema_version':1,'files':sorted(outputs)})}
    written=write_outputs(outputs,root,root,extra=extra)
    return new,written

def main(argv=None):
    parser=argparse.ArgumentParser(description='Generar únicamente Spider Patch, sin publicar en GitHub.')
    parser.add_argument('--root',type=Path,default=ROOT);parser.add_argument('--output',type=Path);parser.add_argument('--init',action='store_true')
    parser.add_argument('--export',action='store_true')
    args=parser.parse_args(argv)
    if args.export:
        m=load_published(args.root);print(json.dumps(exports(m,latest_version(m))[0],ensure_ascii=False));return
    if args.init:load_working(args.root);print('Spider Patch importado. Fuentes y diseño respaldados.')
    else:print('Spider Patch: '+str(len(generate(args.root,args.output)))+' archivos locales actualizados.')


from model import project_lock
_generate=generate
_publish=publish
def generate(root=ROOT,output_root=None,writer=None):
    with project_lock(root):return _generate(root,output_root,writer)
def publish(model,root=ROOT):
    with project_lock(root):
        if model.get('revision')!=load_working(root)['revision']:raise ContentError('El contenido cambió. Recargá antes de generar.')
        return _publish(model,root)
if __name__=='__main__':main()

