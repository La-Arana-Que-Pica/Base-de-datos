"""Variantes WebP de guías. Conserva los originales; requiere Pillow."""
from pathlib import Path
import json
import sys
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Herramientas/Generadores'))
from guide_content import load_published, walk

# Portadas e imágenes de las guías publicadas y archivadas. Claves del manifiesto sin barra inicial.
model = load_published(ROOT)
sources = set()
for g in model['guides'] + model['legacy']['guides']:
    sources.update(filter(None, (g.get('image'), g.get('thumbnail'))))
    sources.update(b['src'] for b in walk(g.get('blocks', [])) if b.get('type') == 'image')
    sources.update(s['figure']['image'] for s in g.get('sections', []) if (s.get('figure') or {}).get('image'))
sources = {s.lstrip('/') for s in sources if not s.lower().endswith('.webp')}
output = ROOT / 'assets/images/guias/optimized'
output.mkdir(parents=True, exist_ok=True)
manifest = {}
for source in sorted(sources):
    with Image.open(ROOT / source) as image:
        original_size = list(image.size)
        image.thumbnail((960, 960), Image.Resampling.LANCZOS)
        destination = output / (Path(source).stem + '.webp')
        image.save(destination, 'WEBP', quality=88, method=6)
        manifest[source] = {'original': original_size, 'width': image.width, 'height': image.height, 'src': '/' + destination.relative_to(ROOT).as_posix()}
(output / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'{len(manifest)} variantes; originales conservados.')
