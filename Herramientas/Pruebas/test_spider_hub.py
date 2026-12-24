"""Portada de /spider-patch/: selección de Soundtracks con catálogos ficticios y cabecera de la última edición."""
import copy
import json
import re
import sys
import unittest
from html import unescape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Herramientas/SpiderPatch'))
sys.path.insert(0, str(ROOT / 'Herramientas/Generadores'))
from model import load_published  # noqa: E402
from spider_patch import latest_version  # noqa: E402
from spider_patch_site import Site, LANGS  # noqa: E402

ROCK = '/assets/images/soundtracks/rock-nacional-argentino.webp'


def track(sid, status='published', cover=ROCK, url='https://example.invalid/x.cpk'):
    return {'id': sid, 'slug': sid, 'status': status, 'title': 'Título ' + sid, 'cover': cover,
            'cover_width': 1672, 'cover_height': 941, 'cover_alt': {'es': 'Portada ' + sid, 'en': 'Cover ' + sid},
            'download': {'url': url} if url else {}}


class HubTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = load_published(ROOT)
        cls.latest = latest_version(cls.model)

    def site(self, tracks):
        site = Site(self.model, ROOT, self.latest)
        site.catalog = copy.deepcopy(site.catalog)
        site.catalog['soundtracks'] = tracks
        return site

    def test_zero_candidates_keep_text_access_without_art(self):
        html = self.site([track('privado', status='private')]).hub_music('es')
        self.assertIn('id="soundtracks"', html)
        self.assertIn('href="/spider-patch/soundtracks/"', html)
        self.assertIn('sp-no-art', html)
        self.assertNotIn('<img', html)
        self.assertNotIn('privado', html)

    def test_one_candidate_rendered_directly_without_random_logic(self):
        html = self.site([track('rock'), track('secreto', status='private', cover='/assets/images/soundtracks/PES-2013.webp')]).hub_music('es')
        self.assertEqual(html.count('<img'), 1)
        self.assertIn(f'src="{ROCK}"', html)
        self.assertNotIn('data-sp-covers', html)
        self.assertNotIn('secreto', html)
        self.assertNotIn('PES-2013', html)

    def test_several_candidates_serialize_only_eligible_ones(self):
        tracks = [track('a'), track('b'), track('c'), track('d'), track('privado', status='private'),
                  track('sin-descarga', url=''), track('sin-portada', cover='/assets/images/soundtracks/no-existe.png')]
        html = self.site(tracks).hub_music('en')
        options = json.loads(unescape(re.search(r'data-sp-covers="([^"]+)"', html).group(1)))
        self.assertEqual([o['alt'] for o in options], ['Cover a', 'Cover b', 'Cover c', 'Cover d'])
        for hidden in ('privado', 'sin-descarga', 'sin-portada', 'no-existe'):
            self.assertNotIn(hidden, html)
        self.assertEqual(html.count('<img'), 1, 'una sola miniatura en el HTML inicial (fallback sin JS)')
        self.assertNotRegex(html, r'(?i)button|aria-live|data-sp-carousel')

    def test_two_candidates_also_use_selection(self):
        html = self.site([track('a'), track('b')]).hub_music('es')
        self.assertIn('data-sp-covers', html)

    def test_preview_never_exposes_private_soundtracks(self):
        site = self.site([track('rock'), track('borrador', status='private')])
        site.preview = True
        self.assertNotIn('borrador', site.hub_music('es'))

    def test_faces_and_music_share_the_same_frame_and_derivatives(self):
        site = self.site([track('rock')])
        faces, music = site.hub_faces('es'), site.hub_music('es')
        self.assertIn('face-packs-320.webp 320w', faces)
        self.assertIn('rock-nacional-argentino-640.webp 640w', music)
        self.assertIn('alt=""', faces)
        self.assertNotRegex(faces, r'minifaces|V1|V2')

    def test_header_comes_from_latest_and_keeps_anchors(self):
        site = self.site([track('rock')])
        for lang in LANGS:
            page = site.hub(lang)
            html = page if isinstance(page, str) else next(iter(page.values()))
            for anchor in ('id="sp-title"', 'id="latest-pc"', 'id="latest-playstation"', 'id="como-instalar"',
                           f'id="version-{self.latest["season_id"]}-{self.latest["version"].lower()}"'):
                self.assertIn(anchor, html, (lang, anchor))
            self.assertIn(f'<em>{self.latest["version"]}</em>', html)
            self.assertIn(f'src="{self.latest["cover"]}"', html)
            hub = html[html.index('<section class="sp-match"'):html.index('id="versiones-anteriores"')]
            self.assertNotIn('.html"', ' '.join(re.findall(r'href="[^"]*"', hub)))


class SoundtrackCatalogTests(unittest.TestCase):
    """Soundtracks reales del catálogo: PES 2013 avisa sus 4 silencios y ningún botón de Spotify queda vacío."""

    @classmethod
    def setUpClass(cls):
        model = load_published(ROOT)
        cls.site = Site(model, ROOT, latest_version(model))

    def test_pes2013_lists_only_songs_and_explains_silences_before_download(self):
        """Biblioteca 2026-12: el catálogo dice 8 canciones, la ficha lista sólo las 8 y el aviso va bajo la lista, antes de la descarga."""
        s = next(x for x in self.site.catalog['soundtracks'] if x['id'] == 'pes-2013')
        self.assertEqual((len(s['tracks']), s['silent_tracks']), (8, 4))
        for lang in LANGS:
            page = self.site.music_page(lang, 'pes-2013')
            songs = re.search(r'<ol class="sp-songs">(.*?)</ol>', page, re.S).group(1)
            self.assertEqual(songs.count('<li>'), 8, lang)
            self.assertNotIn('data-sp-silent', page)
            self.assertEqual(page.count('"MusicRecording"'), 8)
            self.assertEqual(page.count('class="sp-silent-note"'), 1)
            self.assertLess(page.index('</ol>'), page.index('sp-silent-note'))
            self.assertLess(page.index('sp-silent-note'), page.index('id="descarga"'))
            catalog = self.site.music_catalog(lang)
            self.assertNotIn('sp-warn-silent', catalog)
            self.assertNotIn('sp-silent-note', catalog)
        es = self.site.music_page('es', 'pes-2013')
        self.assertIn('El soundtrack contiene las 8 canciones originales de PES 2013 y 4 pistas silenciosas.', es)
        self.assertIn('mínimo de 12 pistas requerido', es)
        self.assertIn('configuración musical de PES 2018', es)
        self.assertIn('8 canciones', self.site.music_catalog('es'))

    def test_spotify_buttons_and_original_v3_cover(self):
        expected = {'rock-nacional': '40vhIk1Xz2dUlOIBayAIEm', 'fifa-21': '098JCBRrQsT12ZoqF7nTvR',
                    'pes-2013': '2Qg22VyU1Hpj99M84TETis', 'spider-patch-v3': '1LN8PZ4xxAfz5Juf29IPLS'}
        for sid, playlist in expected.items():
            for lang in LANGS:
                page = self.site.music_page(lang, sid)
                self.assertIn(f'id="spotify" href="https://open.spotify.com/playlist/{playlist}" target="_blank" rel="noopener noreferrer"', page)
                self.assertNotRegex(page, r'<iframe|open\.spotify\.com/embed|sdk\.scdn')
        v3 = self.site.music_page('es', 'spider-patch-v3')
        self.assertIn('soundtrack-v3-640.webp 640w', v3)
        self.assertNotIn('sp-a3', v3)

    def test_published_soundtracks_have_download_and_no_empty_spotify(self):
        for s in self.site.soundtracks():
            if s.get('status') != 'published':
                continue
            self.assertTrue(s['download']['url'].startswith('https://'), s['id'])
            page = self.site.music_page('es', s['id'])
            self.assertEqual('id="spotify"' in page, bool(s.get('spotify')), s['id'])


if __name__ == '__main__':
    unittest.main()
