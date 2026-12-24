"""Pruebas editoriales y vista de desarrollo; no publica una guía nueva."""
from pathlib import Path
import json
import shutil
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Herramientas/Generadores'))
from externo import salidas
from rutas import guide_route
from biblioteca_guias import generate_guides, article
from guide_components import load_components

OUTPUT = salidas(ROOT) / 'guide-components'
HEADER = 'guia;seccion;despues_parrafo;componente\n'
COMPONENT = 'generador-powershell-minifaces'


def fixture(root):
    (root / 'database').mkdir()
    for name in ['guias.json', 'tutoriales.csv']:
        shutil.copyfile(ROOT / 'database' / name, root / 'database' / name)
    guides=json.loads((root / 'database/guias.json').read_text('utf-8-sig'))
    for guide in guides:
        images=[guide['image'],guide.get('thumbnail')]+[s.get('figure',{}).get('image') for s in guide.get('sections',[])]
        for image in filter(None,images):
            target=root/image.lstrip('/');target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(b'isolated-image-fixture')


def preview():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    guides = json.loads((ROOT / 'database/guias.json').read_text(encoding='utf-8-sig'))
    guide = dict(guides[0], id='componentes-desarrollo', title='Prueba local de componentes',
                 category='Desarrollo', description='Vista local del generador de código. No es una guía publicada de minifaces.',
                 sections=[{'heading': 'Prueba de posición', 'body': ['Antes de la herramienta.', 'Después de la herramienta.']}])
    with tempfile.TemporaryDirectory(dir=OUTPUT) as directory:
        source = Path(directory)
        (source / 'database').mkdir()
        (source / 'database/guia-componentes.csv').write_text(HEADER +
            f'{guide["id"]};1;1;{COMPONENT}\n{guide["id"]};1;;{COMPONENT}\n', encoding='utf-8')
        components = load_components(source, [guide])[guide['id']]
    page = article(guide, guides, ROOT, [], components).replace('</head>', '<meta name="robots" content="noindex,nofollow"></head>')
    (OUTPUT / 'preview.html').write_text(page, encoding='utf-8')
    print(OUTPUT / 'preview.html')


class GuideComponentsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        OUTPUT.mkdir(parents=True, exist_ok=True)

    def test_old_sources_and_empty_csv_generate_identical_pages(self):
        with tempfile.TemporaryDirectory(dir=OUTPUT) as directory:
            root = Path(directory)
            fixture(root)
            out = root / 'output'
            files = generate_guides(root, out)
            before = {name: (out / name).read_bytes() for name in files}
            (root / 'database/guia-componentes.csv').write_text(HEADER, encoding='utf-8')
            self.assertEqual(files, generate_guides(root, out))
            self.assertEqual(before, {name: (out / name).read_bytes() for name in files})
            for name in files:
                self.assertNotIn(b'/js/guide-components/', before[name])

    def test_csv_positions_and_resources_only_once_and_only_in_target(self):
        with tempfile.TemporaryDirectory(dir=OUTPUT) as directory:
            root = Path(directory)
            fixture(root)
            guides = json.loads((root / 'database/guias.json').read_text(encoding='utf-8-sig'))
            guide = guides[0]
            guide['sections'][0]['body'] = ['MARCADOR ANTES', 'MARCADOR DESPUES']
            (root / 'database/guias.json').write_text(json.dumps(guides), encoding='utf-8')
            (root / 'database/guia-componentes.csv').write_text(HEADER +
                f'{guide["id"]};1;1;{COMPONENT}\n{guide["id"]};1;;{COMPONENT}\n', encoding='utf-8-sig')
            files = generate_guides(root, root / 'output')
            target = guide_route(guide["id"]).strip('/')+'/index.html'
            page = (root / 'output' / target).read_text(encoding='utf-8')
            first = page.index('data-guide-component=')
            self.assertLess(page.index('MARCADOR ANTES'), first)
            self.assertLess(first, page.index('MARCADOR DESPUES'))
            self.assertEqual(page.count('data-guide-component='), 2)
            self.assertEqual(page.count('/js/guide-components/powershell-minifaces.js'), 1)
            self.assertEqual(page.count('/css/guide-components.css'), 1)
            for name in files:
                if name != target:
                    self.assertNotIn('/js/guide-components/', (root / 'output' / name).read_text(encoding='utf-8'))

    def test_invalid_editorial_component_fails_before_any_write(self):
        for row in ['missing;1;;' + COMPONENT, 'instalar-option-file-pes-2018-2026;1;;<script>',
                    'instalar-option-file-pes-2018-2026;999;;' + COMPONENT,
                    'instalar-option-file-pes-2018-2026;1;-1;' + COMPONENT]:
            with self.subTest(row=row), tempfile.TemporaryDirectory(dir=OUTPUT) as directory:
                root = Path(directory)
                fixture(root)
                (root / 'database/guia-componentes.csv').write_text(HEADER + row, encoding='utf-8')
                writes = []
                with self.assertRaisesRegex(ValueError, 'línea 2'):
                    generate_guides(root, write=lambda *args: writes.append(args))
                self.assertEqual(writes, [])


if __name__ == '__main__':
    if '--preview' in sys.argv:
        preview()
    else:
        unittest.main()
