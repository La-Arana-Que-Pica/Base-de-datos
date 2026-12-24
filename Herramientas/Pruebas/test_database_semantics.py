import sys
import tempfile
import unittest
from pathlib import Path
from html.parser import HTMLParser
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Herramientas/Generadores'))
from generador_secciones import _directory_shell
from rutas import CABECERA_RE, cabecera
from generador_database import DatabaseGenerator, load_data, slugify, build_parser, build_content_index
class Issues:
    def info(self, *args): pass
    def warning(self, *args): pass
    def error(self, *args, **kwargs): pass
class Tags(HTMLParser):
    def __init__(self, source):
        super().__init__(); self.tags=[]; self.feed(source)
    def handle_starttag(self, name, attrs): self.tags.append((name, dict(attrs)))
class SemanticsTests(unittest.TestCase):
    def test_static_profile_is_readable_without_javascript_and_has_clean_canonical(self):
        data=load_data(ROOT/'database', Issues())
        tid=next(tid for tid in data.rosters if tid in data.team_leagues and data.rosters[tid])
        entry=data.rosters[tid][0]; pid=entry.player['Id']
        data.rosters={tid:[entry]}
        url=f'/player/{tid}/{slugify(entry.player["Name"])}-{pid}/'
        with tempfile.TemporaryDirectory() as temp:
            generator=DatabaseGenerator(ROOT,output_root=Path(temp))
            try:
                generator._generate_players(data,{}, {tid:f'/team/example-{tid}/'}, {(tid,pid):url}, {})
                source=(Path(temp)/url.strip('/')/'index.html').read_text(encoding='utf-8')
                tags=Tags(source).tags
                self.assertEqual(sum(name=='main' for name,_ in tags),1)
                self.assertEqual(sum(name=='h1' for name,_ in tags),1)
                self.assertGreaterEqual(sum(name=='h2' for name,_ in tags),2)
                # Un th seguido de td encabeza su fila sin declarar scope (HTML: automatic scope).
                self.assertRegex(source,r'<tr><th>[^<]+</th><td>')
                self.assertIn(entry.player['Name'],source)
                self.assertNotIn('/v2/',source)
                self.assertNotIn('{{',source)
            finally: generator.issues.close()
    def test_missing_only_preserves_existing_generated_html(self):
        with tempfile.TemporaryDirectory() as temp:
            target=Path(temp)/'player'/'fixture'/'index.html'
            target.parent.mkdir(parents=True)
            original='<main><h1>Contenido conservado</h1></main>'
            target.write_text(original, encoding='utf-8')
            generator=DatabaseGenerator(ROOT, output_root=Path(temp))
            try:
                generator.missing_only=True
                self.assertTrue(generator._record_write(target, '<main><h1>Nuevo</h1></main>'))
                self.assertEqual(target.read_text(encoding='utf-8'), original)
            finally: generator.issues.close()

    def test_directory_shell_metadata_and_indexable_navigation(self):
        for view in ('players', 'teams', 'leagues'):
            source = _directory_shell(view, 'Título de prueba', 'Descripción de prueba', '<h1>Contenido</h1>')
            tags = Tags(CABECERA_RE.sub(lambda m: cabecera('es', '/spider-patch-db/'), source, count=1)).tags
            self.assertEqual(sum(name == 'main' for name, _ in tags), 1)
            self.assertEqual(sum(name == 'h1' for name, _ in tags), 1)
            self.assertIn('<head><meta charset="UTF-8">', source)
            canonical = next(attrs['href'] for name, attrs in tags if name == 'link' and attrs.get('rel') == 'canonical')
            self.assertTrue(canonical.endswith(f'/spider-patch-db/{"competitions" if view == "leagues" else view}/'))
            self.assertTrue(any(name == 'meta' and attrs.get('property') == 'og:url' and attrs['content'] == canonical for name, attrs in tags))
            self.assertTrue(any(name == 'a' and attrs.get('href') == '/tools/football-lineup-builder/' for name, attrs in tags))

    def test_profile_templates_have_stable_header_and_static_navigation(self):
        for template in ('player', 'team', 'league'):
            source = (ROOT / 'Herramientas/Generadores/templates' / f'{template}.html').read_text(encoding='utf-8')
            self.assertRegex(source, CABECERA_RE)
            tags = Tags(CABECERA_RE.sub(lambda m: cabecera('es', '/spider-patch-db/'), source, count=1)).tags
            self.assertLess(source.index('<meta charset="UTF-8">'), source.index('<script'))
            self.assertTrue(any(name == 'a' and attrs.get('href') == '/tools/football-lineup-builder/' for name, attrs in tags))
            self.assertTrue(any(name == 'img' and attrs.get('class') == 'logo' and attrs.get('width') and attrs.get('height') for name, attrs in tags))

    def test_public_urls_do_not_depend_on_database_version(self):
        data=load_data(ROOT/'database', Issues())
        index=build_content_index(ROOT,data,version='v99')
        self.assertNotIn('/v99/',str(index))
        self.assertNotIn('/v2/',str(index))
        self.assertTrue(build_parser().parse_args(['--cli','--database-only']).database_only)
    def test_retires_only_unpublished_player_pages(self):
        from generador_database import remove_unpublished_player_pages
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def page(team,slug,pid='',extra=False):
                folder=root/'player'/team/slug; folder.mkdir(parents=True)
                meta=f'<meta name="laqp-player-id" content="{pid}">' if pid else ''
                (folder/'index.html').write_text(f'<head>{meta}</head>',encoding='utf-8')
                if extra: (folder/'nota.txt').write_text('x',encoding='utf-8')
                return folder
            canonical=page('1','a-1','1'); alias=page('1','nombre-viejo-1','1')
            transferred=page('1','b-2','2'); gone=page('9','c-3','3')
            manual=page('1','manual'); shared=page('1','d-4','4',extra=True)
            self.assertEqual(remove_unpublished_player_pages(root,{}),[])
            self.assertTrue(gone.exists())
            removed=remove_unpublished_player_pages(root,{('1','1'):'/player/1/a-1/'})
            self.assertEqual(len(removed),3)
            for kept in (canonical,alias,manual): self.assertTrue((kept/'index.html').exists())
            self.assertFalse(transferred.exists())
            self.assertFalse((root/'player'/'9').exists())
            self.assertTrue((shared/'nota.txt').exists())
            self.assertFalse((shared/'index.html').exists())
if __name__=='__main__': unittest.main()
