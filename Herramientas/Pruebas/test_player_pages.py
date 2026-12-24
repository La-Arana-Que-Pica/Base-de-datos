"""Fichas de jugador livianas: tamaño, datos que siguen en el HTML y lectura de la apariencia compacta."""
import csv
import random
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Herramientas/Generadores'))
import spider_patch_db as spdb  # noqa: E402

SITEMAPS = sorted(ROOT.glob('sitemap-spider-patch-db-players-*.xml'))


class PlayerPages(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rnd = random.Random(18)
        cls.pages = []
        for lang in spdb.LANGUAGES:
            base = (ROOT if lang == 'es' else ROOT / lang) / 'spider-patch-db/players'
            slugs = sorted(p.name for p in base.iterdir() if p.is_dir())
            cls.pages += [(lang, slug, (base / slug / 'index.html').read_text('utf-8')) for slug in rnd.sample(slugs, 60)]
        with open(ROOT / 'database/spdb/appearances.csv', encoding='utf-8-sig', newline='') as file:
            cls.look = {row['Id']: row for row in csv.DictReader(file, delimiter=';')}

    def test_size_and_no_repeated_markup(self):
        self.assertLess(sum(len(t.encode()) for *_, t in self.pages) / len(self.pages), 9000)
        for lang, slug, text in self.pages:
            for repeated in ('data-i18n', 'hreflang=', 'sp-static', 'twitter:title', 'SPDB_EDITOR'):
                self.assertNotIn(repeated, text, f'{lang}/{slug}')

    def test_indexable_content_and_metadata_stay_in_html(self):
        for lang, slug, text in self.pages:
            url = spdb.SITE_URL + spdb.localized_path(f'/spider-patch-db/players/{slug}/', lang)
            self.assertIn(f'<html lang="{lang}" dir="{"rtl" if lang == "ar" else "ltr"}"', text)
            self.assertIn(f'<link rel="canonical" href="{url}">', text)
            for needed in ('<title>', 'name="description"', 'property="og:title"', 'property="og:description"', 'property="og:image"',
                           'application/ld+json', '<h1>', 'class="static-stats-table"', 'class="player-tech-details"', 'class="header-nav"'):
                self.assertIn(needed, text, f'{lang}/{slug}')
            self.assertGreaterEqual(text.count('<tr><th>'), 25, f'{lang}/{slug}')

    def test_appearance_matches_database(self):
        columns = spdb.look_columns()
        self.assertEqual(set(columns), {name.strip() for name in next(iter(self.look.values()))})
        for lang, slug, text in self.pages:
            found = re.search(r'<script id="spdb-look" type="text/plain">([^<]*)</script>', text)
            row = self.look.get(slug.rsplit('-', 1)[1])
            self.assertEqual(bool(found), bool(row), f'{lang}/{slug}')
            if row:
                self.assertEqual(dict(zip(columns, found[1].split(';'), strict=True)), {k.strip(): v for k, v in row.items()}, f'{lang}/{slug}')

    def test_sitemaps_carry_the_alternates(self):
        self.assertTrue(SITEMAPS)
        for sitemap in SITEMAPS:
            text = sitemap.read_text('utf-8')
            urls = text.count('<url>')
            self.assertGreater(urls, 0)
            for code in (*spdb.LANGUAGES, 'x-default'):
                self.assertEqual(text.count(f'hreflang="{code}"'), urls, f'{sitemap.name} {code}')


if __name__ == '__main__':
    unittest.main()
