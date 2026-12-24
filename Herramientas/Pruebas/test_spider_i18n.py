"""Multilingual Spider Patch regressions on disposable fixtures; the real library is only read."""
from pathlib import Path
import copy, json, os, re, shutil, subprocess, sys, tempfile, unittest
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Herramientas/SpiderPatch'))
sys.path.insert(0,str(ROOT/'Herramientas/Generadores'))
from model import load_working, paths, ContentError
from multilingual import LANGUAGES, complete, missing, fingerprint, localized
from spider_exchange import export_version, review, integrate
from spider_patch import render_outputs
from test_spider_patch import fixture, LOCALES, page_of

V4_IMPORT=Path.home()/'Downloads/Spider_Patch_2026_V4_importar.json'
def links(html):return sorted(re.findall(r'href="(https://(?!laqp\.website)[^"]+)"',html))
def ids(html):return sorted(set(re.findall(r'data-(?:page-id|sp-rating)="([^"]+)"',html)))

class I18nTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory(prefix='spider-i18n-');cls.root=fixture(Path(cls.temp.name)/'site')
    @classmethod
    def tearDownClass(cls):cls.temp.cleanup()
    def setUp(self):
        for p in paths(ROOT):shutil.copy2(p,self.root/p.relative_to(ROOT))
        self.model=load_working(self.root)
        self.v4=next(v for v in self.model['versions'] if v['id']=='laqp-sp-2026-v4')
    def season(self,v):return next(s for s in self.model['seasons'] if s['id']==v['season_id'])

    def test_every_publication_is_translated_and_reviewed(self):
        for v in self.model['versions']:
            for lang in LOCALES:
                self.assertEqual(missing(v,lang),[],v['id']+'/'+lang);self.assertTrue(complete(v,lang),v['id']+'/'+lang)

    def test_fingerprint_is_stable_across_processes(self):
        code='import sys,json;sys.path.insert(0,sys.argv[1]);from multilingual import fingerprint;print(fingerprint(json.load(open(sys.argv[2],encoding="utf-8"))["versions"][0]))'
        source=str(paths(self.root)[0]);seen=set()
        for seed in ('0','1','7','4242'):
            out=subprocess.run([sys.executable,'-c',code,str(ROOT/'Herramientas/SpiderPatch'),source],env={**os.environ,'PYTHONHASHSEED':seed},capture_output=True,text=True,check=True)
            seen.add(out.stdout.strip())
        self.assertEqual(seen,{fingerprint(self.model['versions'][0])})

    def test_technical_identity_never_translated(self):
        for lang in LOCALES:
            loc=localized(self.model,lang)
            for a,b in zip(self.model['versions'],loc['versions']):
                for ea,eb in zip(a['editions'],b['editions']):
                    self.assertEqual((ea['slug'],ea['comments_id'],ea.get('cover')),(eb['slug'],eb['comments_id'],eb.get('cover')))
                    for da,db in zip(ea['downloads'],eb['downloads']):
                        self.assertEqual([(f['url'],f.get('size'),f.get('mirrors')) for f in da['files']],[(f['url'],f.get('size'),f.get('mirrors')) for f in db['files']])
                        self.assertEqual(da.get('password'),db.get('password'))

    def test_published_pages_keep_links_comments_and_seo_per_language(self):
        out=render_outputs(self.model,self.root)
        for name,page in out.items():
            if not name.startswith('spider-patch/') or not name.endswith('/index.html'):continue
            for lang in LOCALES:
                loc=out[lang+'/'+name]
                self.assertEqual(links(page),links(loc),lang+'/'+name);self.assertEqual(ids(page),ids(loc))
                self.assertIn('<html lang="'+lang+'" dir="'+('rtl' if lang=='ar' else 'ltr')+'"',loc)
                self.assertIn('<link rel="canonical" href="https://laqp.website/'+lang+'/'+name.removesuffix('index.html')+'">',loc)
                self.assertEqual(loc.count('hreflang='),2*len(LANGUAGES)+1)  # head alternates + x-default + footer language links
                self.assertNotIn('sp-translation-notice',loc)
            if any(x in name for x in ('2026/v4/','2026/v5/')) and name.count('/')==4:self.assertIn('data-copy-password="LAqP"',page)
            elif name.count('/')==4:self.assertNotIn('sp-password',page,'histórico sin contraseña confirmada: '+name)
        self.assertFalse(any(k.split('/',1)[1].startswith('download/') for k in out if k.split('/')[0] in LOCALES))
        sitemap=out['sitemap-spider-patch.xml']
        self.assertIn('https://laqp.website/ar/spider-patch/2026/v3/pc/',sitemap)
        self.assertIn('hreflang="x-default"',sitemap)
        self.assertIn('Kits',out['en/spider-patch/2025/kits/index.html'])
        self.assertIn('https://laqp.website/en/spider-patch/2025/kits/',out['en/option-files/pes-2018-option-file-complemento/index.html'])

    def test_v4_password_on_both_platforms_in_all_languages(self):
        out=render_outputs(self.model,self.root,preview=True,focus=self.v4['id'])
        for lang in ['']+[l+'/' for l in LOCALES]:
            for e in self.v4['editions']:
                page=out[page_of(self.v4,e,lang.rstrip('/'))]
                self.assertEqual(page.count('class="sp-password"'),1,lang+e['slug'])
                self.assertIn('<bdi dir="ltr" class="sp-password-value">LAqP</bdi>',page);self.assertIn('data-copy-password="LAqP"',page)
        addon=[d for e in self.v4['editions'] for d in e['downloads'] if d['kind']=='addon']
        self.assertTrue(addon);self.assertTrue(all('password' not in d for d in addon))

    def test_stale_or_partial_translation_falls_back_to_spanish(self):
        v=next(v for v in self.model['versions'] if v['id']=='sp-2026-v3');e=v['editions'][0]
        e['description']='Texto español modificado después de traducir.'
        self.assertFalse(complete(v,'en'))
        out=render_outputs(self.model,self.root);page=out[page_of(v,e,'en')]
        self.assertIn('Texto español modificado',page);self.assertIn('sp-translation-notice',page)
        self.assertIn('id="introduccion" lang="es" dir="ltr"',page)
        self.assertNotIn('sp-translation-notice',out[page_of(v,e)])

    def test_v2_export_round_trip_keeps_translations_and_password(self):
        doc=json.loads(export_version(self.v4,self.season(self.v4)))
        self.assertEqual(doc['schema_version'],2);self.assertEqual(set(doc['version']['translation_state']),set(LOCALES))
        self.assertEqual({d.get('password') for e in doc['version']['editions'] for d in e['downloads'] if d['kind']=='complete'},{'LAqP'})
        self.assertEqual(doc['season']['translations']['it']['title'],'Stagione 2026')
        reviewed,summary=review(json.dumps(doc),self.model,self.root);result,key,_=integrate(reviewed,self.model,self.root)
        new=next(v for v in result['versions'] if v['id']==key)
        self.assertNotEqual(key,self.v4['id']);self.assertEqual(new['status'],'draft')
        for lang in LOCALES:self.assertEqual(new['translations'][lang],self.v4['translations'][lang]);self.assertTrue(complete(new,lang))
        self.assertEqual([d.get('password') for e in new['editions'] for d in e['downloads']],[d.get('password') for e in self.v4['editions'] for d in e['downloads']])

    def test_v1_documents_still_import_without_losing_data(self):
        doc=json.loads(export_version(self.v4,self.season(self.v4)))
        def strip(x):
            if isinstance(x,dict):return {k:strip(v) for k,v in x.items() if k not in {'translations','translation_state','password'}}
            return [strip(i) for i in x] if isinstance(x,list) else x
        v1=strip(doc);v1['schema_version']=1
        reviewed,_=review(json.dumps(v1),self.model,self.root);self.assertEqual(reviewed['schema_version'],1)
        result,key,_=integrate(reviewed,self.model,self.root);new=next(v for v in result['versions'] if v['id']==key)
        self.assertEqual([e['blocks'] for e in new['editions']],[strip(e['blocks']) for e in self.v4['editions']])
        self.assertFalse(any(complete(new,l) for l in LOCALES))
        bad=copy.deepcopy(doc);bad['version']['translations']={'fr':{'title':'x'}}
        with self.assertRaises(ContentError):review(json.dumps(bad),self.model,self.root)
        bad=copy.deepcopy(doc);bad['version']['translations']['en']['slug']='x'
        with self.assertRaises(ContentError):review(json.dumps(bad),self.model,self.root)

    @unittest.skipUnless(V4_IMPORT.exists(),'archivo de importación V4 no disponible en Descargas')
    def test_prepared_v4_import_file_is_still_accepted(self):
        raw=V4_IMPORT.read_text(encoding='utf-8-sig');self.assertEqual(json.loads(raw)['schema_version'],1)
        reviewed,summary=review(raw,self.model,self.root);self.assertEqual(reviewed['version']['id'],'laqp-sp-2026-v4')
        result,key,_=integrate(reviewed,self.model,self.root);self.assertTrue(any(v['id']==key for v in result['versions']))

if __name__=='__main__':unittest.main(verbosity=2)
