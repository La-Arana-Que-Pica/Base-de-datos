"""Auditoría estática: enlaces y recursos internos de las páginas públicas (la base de datos la valida su generador)."""
import re
import sys
import unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Herramientas/Generadores'))
import rutas  # noqa: E402

SITE = 'https://laqp.website'
# Fotos que nunca existieron en el origen (la página muestra la imagen genérica). No agregar enlaces nuevos aquí.
MISSING = re.compile(r'^/database/(?:tacticas/teams/(?:brasil-1982|dynamo-kyiv-1985-1986|hungria-1953-1954|inter-1964-1965|roma-2006-2007)/\d+\.webp'
                     r'|DTs/escudos/(?:Argentina Sub-20|Barcelona B|Real Madrid Infantil/Sub-13)\.webp)$')
SECTIONS = ('games', 'tools', 'editors', 'guides', 'managers', 'tactics', 'about', 'contact', 'faq', 'legal', 'account', 'profile',
            'news', 'support', 'spider-patch')


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.base, self.links, self.ids = None, [], set()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get('id'):
            self.ids.add(a['id'])
        if tag == 'base':
            self.base = a.get('href')
        for key in ('href', 'src', 'poster'):
            if a.get(key) and tag != 'base':
                self.links.append(a[key])
        for part in (a.get('srcset') or '').split(','):
            if part.strip():
                self.links.append(part.split()[0])


def pages():
    out = [p for p in ROOT.glob('*.html')]
    for lang in ('', 'en', 'pt', 'it', 'ar'):
        if lang:
            out.append(ROOT / lang / 'index.html')
        for section in SECTIONS:
            out += (ROOT / lang / section).rglob('index.html')
    return out


def parse(path):
    parser = Links()
    parser.feed(path.read_text('utf-8'))
    return parser


def resolve(url):
    path = unquote(urlsplit(url).path)
    target = ROOT / path.lstrip('/')
    return target / 'index.html' if path.endswith('/') else target


class SiteLinks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pages = {p: parse(p) for p in pages()}
        cls.old = {o for p in rutas.ROUTES['paginas'].values() for o in p['antes']} | {f'/guia/{s}/' for s in rutas.ROUTES['guias']}
        cls.old |= set(rutas.ROUTES['otras_redirecciones']) - {'/tools/', '/editors/', '/legal/'} | {'/downloads.html'}

    def test_internal_links_exist_and_do_not_use_old_routes(self):
        broken, old, anchors, seen = [], [], [], {}
        redirects = {ROOT / n for n in rutas.redirects()}
        for page, info in self.pages.items():
            route = '/' + page.relative_to(ROOT).as_posix().removesuffix('index.html')
            base = urljoin(SITE + route, info.base) if info.base else SITE + route
            for link in info.links:
                url = urljoin(base, link)
                if not url.startswith(SITE + '/') or link.startswith(('data:', 'javascript:', 'mailto:')):
                    continue
                target = resolve(url)
                if target not in seen:
                    seen[target] = target.is_file()
                if not seen[target] and not MISSING.match(unquote(urlsplit(url).path)):
                    broken.append(f'{route} → {link}')
                path = urlsplit(url).path
                if path in self.old and page not in redirects:
                    old.append(f'{route} → {link}')
                fragment = urlsplit(url).fragment
                if fragment and target == page and fragment not in info.ids and 'refresh' not in link:
                    anchors.append(f'{route} → {link}')
        self.assertEqual(broken[:40], [], f'{len(broken)} enlaces rotos')
        self.assertEqual(old[:40], [], f'{len(old)} enlaces a rutas anteriores')
        self.anchor_report = anchors
        known = re.compile(r'#(top|community|tier-list|juegos|jugadores|videos|continuar)$')
        self.assertEqual([a for a in anchors if not known.search(a)][:40], [])

    def test_old_routes_redirect_to_live_pages(self):
        for name, html in rutas.redirects().items():
            self.assertTrue((ROOT / name).is_file(), name)
            self.assertEqual((ROOT / name).read_text('utf-8'), html, name)
            target = re.search(r'rel="canonical" href="([^"]+)"', html)[1]
            self.assertTrue(resolve(target).is_file(), f'{name} → {target}')

    def test_canonical_hreflang_and_sitemap_agree(self):
        listed = set(re.findall(r'<loc>([^<]+)</loc>', (ROOT / 'sitemap.xml').read_text('utf-8')))
        for page in self.pages:
            text = page.read_text('utf-8')
            url = SITE + '/' + page.relative_to(ROOT).as_posix().removesuffix('index.html')
            if 'http-equiv="refresh"' in text or 'noindex' in text or '/spider-patch/' in url:
                continue
            canonical = re.search(r'rel="canonical"\s+href="([^"]+)"', text)
            self.assertIsNotNone(canonical, url)
            self.assertEqual(canonical[1], url)
            self.assertIn(url, listed)
            alternates = dict(re.findall(r'rel="alternate"\s+hreflang="([^"]+)"\s+href="([^"]+)"', text))
            for other in alternates.values():
                self.assertTrue(resolve(other).is_file(), f'{url}: {other}')
            if alternates:
                self.assertEqual(set(alternates), {'es', 'en', 'pt', 'it', 'ar', 'x-default'}, url)
                self.assertIn(url, alternates.values())


if __name__ == '__main__':
    unittest.main()
