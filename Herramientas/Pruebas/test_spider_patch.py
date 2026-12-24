"""Isolated lifecycle and regression checks; never touch the real published outputs."""
from pathlib import Path
import base64, copy, hashlib, json, shutil, subprocess, sys, tempfile, threading, unittest
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Herramientas/SpiderPatch'))
sys.path.insert(0,str(ROOT/'Herramientas/Generadores'))
from model import load_working, load_published, save_working, paths, read, atomic, json_text, ContentError, validate
from spider_patch import render_outputs, generate, publish, latest_version, write_outputs, files_count
from spider_patch_site import platform_rel
from administrar import Application, Handler, ThreadingHTTPServer

def fixture(target,import_only=False):
    target=Path(target)
    files=['downloads.html','index.html','sitemap.xml','database/content-index.json','database/option-files.json','database/descargas.csv','database/tutoriales.csv','img/logo.webp']
    files += [p.relative_to(ROOT).as_posix() for p in ROOT.glob('option-files/**/index.html')]
    files += [p.relative_to(ROOT).as_posix() for p in ROOT.glob('download/*/index.html')]
    for name in files:
        dest=target/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(ROOT/name,dest)
    for directory in ['css','js','assets/images/option-files','Herramientas/Recursos/Spider-Patch/imagenes']:
        shutil.copytree(ROOT/directory,target/directory,dirs_exist_ok=True)
    for image in [*ROOT.glob('assets/images/home-banner*'),*ROOT.glob('assets/images/spider-patch/spider-patch-2026-v5*.webp')]:
        dest=target/image.relative_to(ROOT);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(image,dest)
    if not import_only:
        shutil.copytree(ROOT/'Herramientas/Generadores/templates/spider-patch',target/'Herramientas/Generadores/templates/spider-patch')
        for p in paths(ROOT):
            dest=target/p.relative_to(ROOT);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest)
    return target

LOCALES=('en','pt','ar','it')
def released(model):
    # The working library may start with an unpublished draft (the real V4); fixtures need a published release.
    # Prefer one already generated (its editions own historical identities).
    return next(v for v in model['versions'] if v['status']=='published' and v.get('kind')!='addon' and all(e['id'] in model.get('identities',{}) for e in v['editions']))
def spanish(outputs):return {k:v for k,v in outputs.items() if k.split('/')[0] not in LOCALES}
def page_of(v,e,lang=''):return (lang+'/' if lang else '')+'spider-patch/'+platform_rel(v,e)+'index.html'

def clone_version(model,status='draft'):
    v=copy.deepcopy(released(model));v.update(id='fixture-v4',version='V9',title='Spider Patch V4 fixture',status=status,published_at=max(x.get('published_at') or '' for x in model['versions']),home_description='',date_line='')
    for index,e in enumerate(v['editions']):
        e.update(id='fixture-edition-'+str(index),slug='fixture-v4-'+e['platform'],comments_id='fixture-v4-'+e['platform'],status=status,rating_html='',hub_aliases=[])
        for j,d in enumerate(e['downloads']):d.update(id='fixture-package-'+str(index)+'-'+str(j),status=status,requires=[],install_before=[])
    model['versions'].insert(0,v);return v

class SpiderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory(prefix='spider-tests-');cls.root=fixture(Path(cls.temp.name)/'site')
    @classmethod
    def tearDownClass(cls):cls.temp.cleanup()
    def setUp(self):
        for p in paths(ROOT):shutil.copy2(p,self.root/p.relative_to(ROOT))
        self.model=load_working(self.root)
    def test_import_and_original_packages(self):
        with tempfile.TemporaryDirectory(prefix='spider-import-') as tmp:
            root=fixture(Path(tmp)/'site',True)
            # The one-time bootstrap reads the pre-redesign public pages; once migrated they are redirects
            # and contenido.json (with its backups) is the only source.
            if 'sp-hero' not in (root/'downloads.html').read_text(encoding='utf-8'):
                with self.assertRaises(ContentError):load_working(root)
                return
            m=load_working(root)
            ref=read(ROOT/'Herramientas/Recursos/Spider-Patch/publicado.json')
            shape=lambda x:(len(x['seasons']),len(x['versions']),sum(len(v['editions']) for v in x['versions']))
            self.assertEqual(shape(m),shape(ref))
            v=next(v for v in m['versions'] if v['version']=='V3')
            self.assertEqual([e['tutorial']['start_seconds'] for e in v['editions']],[299,567])
            self.assertEqual(m['legacy']['option_files'],read(root/'database/option-files.json'))
    def test_new_routes_redirects_and_languages(self):
        out=render_outputs(self.model,self.root);base=spanish(out)
        public=[v for v in self.model['versions'] if v['status']=='published']
        for v in public:
            for e in v['editions']:
                if e['status']!='published':continue
                self.assertIn(page_of(v,e),base)
                redirect=base['option-files/'+e['slug']+'/index.html']
                self.assertIn('<link rel="canonical" href="https://laqp.website/'+page_of(v,e).removesuffix('index.html')+'">',redirect)
                self.assertIn('http-equiv="refresh"',redirect);self.assertNotIn('noindex',redirect)
        self.assertIn('/spider-patch/',base['downloads.html'])
        pages=sorted(k for k in base if k.startswith('spider-patch/'))
        for lang in LOCALES:
            self.assertEqual(sorted(k for k in out if k.startswith(lang+'/spider-patch/')),[lang+'/'+k for k in pages])
        sitemap=out['sitemap-spider-patch.xml']
        self.assertEqual(sitemap.count('<loc>'),len(pages)*(1+len(LOCALES)))
        self.assertNotIn('/option-files/',sitemap);self.assertNotIn('downloads.html',sitemap)
        for page in (v for k,v in out.items() if '/spider-patch/' in '/'+k and k.endswith('.html')):
            self.assertEqual(page.count('<h1'),1)
    def test_render_is_reproducible_and_comments_preserved(self):
        a=render_outputs(self.model,self.root);self.assertEqual(a,render_outputs(self.model,self.root))
        for v in self.model['versions']:
            if v['status']!='published':continue
            for e in v['editions']:
                page=a[page_of(v,e)]
                self.assertIn('data-page-id="'+e['comments_id']+'"',page)
                self.assertRegex(page,'class="(sp-article|sl sl-(pc|ps))"')
        v3=next(v for v in self.model['versions'] if v['id']=='sp-2026-v3')
        self.assertEqual(sorted(e['tutorial']['start_seconds'] for e in v3['editions']),[299,567])
        for e in v3['editions']:
            page=a[page_of(v3,e)];self.assertIn('t='+str(e['tutorial']['start_seconds'])+'s',page);self.assertIn('data-start="'+str(e['tutorial']['start_seconds'])+'"',page)
    def test_saved_draft_never_enters_external_build(self):
        clone_version(self.model);saved=save_working(self.model,self.model['revision'],self.root)
        outputs=render_outputs(load_published(self.root),self.root)
        self.assertFalse(any('fixture-v4' in p for p in outputs))
        self.assertNotIn('fixture-v4',outputs['database/option-files.json'])
        self.assertEqual(saved['versions'][0]['status'],'draft')
        publish(saved,self.root)
        self.assertEqual(load_working(self.root)['versions'][0]['status'],'draft')
        self.assertFalse(any(v['id']=='fixture-v4' for v in load_published(self.root)['versions']))
    def test_modular_v4_fixture_is_explicitly_published(self):
        v=clone_version(self.model,'published');base=v['editions'][0]['downloads'][0]
        addon=copy.deepcopy(base);addon.update(id='fixture-facepack',kind='addon',name='Fixture facepack',compatibility='V4 PC fixture only',requires=[base['id']]);addon['files']=[{'id':'fixture-face-file','name':'Fixture facepack','url':'https://example.com/fixture.rar','mirrors':[{'name':'Mirror fixture','url':'https://example.com/mirror.rar'}],'size':'1 MB'}]
        v['editions'][0]['downloads'].append(addon)
        self.assertEqual(latest_version(self.model)['id'],v['id'])
        out=render_outputs(self.model,self.root)
        page=out[page_of(v,v['editions'][0])]
        self.assertIn('Complemento opcional · Fixture facepack',page);self.assertIn('Mirror fixture',page);self.assertIn('id="download-fixture-facepack"',page)
        v['editions'][0]['downloads'][0]['files']=[]
        with self.assertRaises(ContentError):render_outputs(self.model,self.root)
    def test_dependencies_and_unsafe_content_rejected(self):
        d=released(self.model)['editions'][0]['downloads'][0];d['requires']=[d['id']]
        with self.assertRaises(ContentError):validate(self.model,self.root,True)
        self.model=load_working(self.root);released(self.model)['editions'][0]['blocks'][0]['html']='<img src="/img/logo.webp" onerror="alert(1)">'
        with self.assertRaises(ContentError):validate(self.model,self.root)
        self.model=load_working(self.root);released(self.model)['editions'][0]['downloads'][0]['files'][0]['url']='javascript:alert(1)'
        with self.assertRaises(ContentError):validate(self.model,self.root)
    def test_hidden_routes_become_noindex_without_reusing_identity(self):
        v=released(self.model);e=v['editions'][0];e['status']='hidden';slug=e['slug']
        out=render_outputs(self.model,self.root)
        # A hidden edition is neither generated nor listed; its historical URL redirects without offering downloads.
        old=out['option-files/'+slug+'/index.html'];self.assertNotIn('sharemods.com',old);self.assertIn('http-equiv="refresh"',old)
        self.assertNotIn(page_of(v,e),out);self.assertNotIn('spider-patch/'+platform_rel(v,e),out['sitemap-spider-patch.xml'].replace('https://laqp.website/',''))
        self.assertNotIn('https://laqp.website/option-files/'+slug+'/',out['sitemap.xml'])
        e['slug']='changed-url'
        with self.assertRaises(ContentError):validate(self.model,self.root)
    def test_stale_saves_and_restore_are_safe(self):
        saved=save_working(self.model,self.model['revision'],self.root)
        with self.assertRaises(ContentError):save_working(self.model,self.model['revision'],self.root)
        app=Application(self.root);backups=app.backups();self.assertTrue(backups)
        before=(self.root/'downloads.html').read_bytes();restored=app.restore(backups[0]['id'])
        self.assertGreater(restored['revision'],saved['revision']);self.assertEqual(before,(self.root/'downloads.html').read_bytes())
    def test_transaction_rolls_back_partial_writer(self):
        target=self.root/'failure-case';target.mkdir(exist_ok=True);(target/'a.html').write_text('old-a');(target/'b.html').write_text('old-b')
        def fail(path,content):
            path.write_text(content)
            if path.name=='b.html':raise OSError('isolated failure')
        with self.assertRaises(OSError):write_outputs({'a.html':'new-a','b.html':'new-b'},target,self.root,writer=fail)
        self.assertEqual((target/'a.html').read_text(),'old-a');self.assertEqual((target/'b.html').read_text(),'old-b')
    def test_private_images_and_http_guards(self):
        app=Application(self.root);png=base64.b64encode(b'\x89PNG\r\n\x1a\n'+b'fixture').decode();image=app.upload({'name':'fixture.png','data':png})
        v=clone_version(self.model);v['cover']=image['url'];v['editions'][0]['cover']=image['url']
        self.assertNotIn(image['url'].lstrip('/'),render_outputs(self.model,self.root))
        self.assertIn(image['url'].lstrip('/'),render_outputs(self.model,self.root,preview=True,focus=v['id']))
        self.assertFalse((self.root/image['url'].lstrip('/')).exists())
        server=ThreadingHTTPServer(('127.0.0.1',0),Handler);server.app=app;thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start();base='http://127.0.0.1:'+str(server.server_port)
        try:
            for path in ['/api/state','/Herramientas/Recursos/Spider-Patch/contenido.json']:
                with self.assertRaises(HTTPError):urlopen(base+path)
            request=Request(base+'/api/save',data=json.dumps({'model':self.model,'revision':self.model['revision']}).encode(),headers={'Content-Type':'application/json','X-Spider-Token':app.token,'Origin':'https://example.com'})
            with self.assertRaises(HTTPError):urlopen(request)
            before=(self.root/'downloads.html').read_bytes();app.preview_model(self.model)
            self.assertEqual(before,(self.root/'downloads.html').read_bytes())
        finally:server.shutdown();server.server_close();thread.join()
    def test_python_and_node_use_identical_outputs(self):
        with tempfile.TemporaryDirectory(prefix='spider-builds-') as tmp:
            py=Path(tmp)/'python';node=Path(tmp)/'node'
            subprocess.run([sys.executable,str(ROOT/'Herramientas/Generadores/generar_web.py'),'--spider-patch-only','--root',str(self.root),'--output',str(py)],cwd=ROOT,check=True,capture_output=True)
            subprocess.run(['node',str(ROOT/'Herramientas/Mantenimiento/build-site.js'),'--spider-patch-only','--root',str(self.root),'--output',str(node)],cwd=ROOT,env={**__import__('os').environ,'LAQP_PYTHON':sys.executable},check=True,capture_output=True)
            outputs=sorted(p.relative_to(py) for p in py.rglob('*') if p.is_file())
            self.assertEqual(outputs,sorted(p.relative_to(node) for p in node.rglob('*') if p.is_file()))
            for name in outputs:self.assertEqual((py/name).read_bytes(),(node/name).read_bytes(),str(name))
if __name__=='__main__':unittest.main(verbosity=2)
