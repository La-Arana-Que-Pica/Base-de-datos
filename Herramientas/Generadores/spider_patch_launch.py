"""Página de lanzamiento de una versión de Spider Patch (una por plataforma).

El contenido vive en Recursos/Spider-Patch/lanzamiento-*.json (cada texto: [es, en, pt, it, ar]); los equipos,
escudos, uniformes y cifras se leen de database/ y de database/spdb/routes.json, nunca se escriben a mano.
Las descargas, la contraseña, el video y los comentarios salen del modelo de Spider Patch, como en las demás fichas.
"""
import csv
import json
import re
from functools import lru_cache
from html import escape
from pathlib import Path
from urllib.parse import quote

LANGS = ['es', 'en', 'pt', 'it', 'ar']
RESOURCES = Path(__file__).parents[1] / 'Recursos/Spider-Patch'
SHOTS = '/assets/images/spider-patch/v5/'
LAUNCH_VERSION = '20261224'
YOUTUBE = 'https://www.youtube.com/@L.A.q.P'


def e(value):
    return escape(str(value if value is not None else ''), quote=True)


@lru_cache(maxsize=None)
def load_all():
    found = {}
    for path in sorted(RESOURCES.glob('lanzamiento-*.json')):
        data = json.loads(path.read_text(encoding='utf-8'))
        found[data['version_id']] = data
    return found


def launch_for(version, edition):
    data = load_all().get(version['id'])
    return data if data and edition.get('platform') in data['pages'] else None


@lru_cache(maxsize=None)
def database(root):
    root = Path(root)
    base = root / 'database'
    if not (base / 'All teams exported.csv').is_file():  # raíces de prueba sin la base: se lee la del proyecto
        base = Path(__file__).parents[2] / 'database'
    with open(base / 'All teams exported.csv', encoding='utf-8-sig', newline='') as f:
        teams = {r['Id']: r['Name'].strip() for r in csv.DictReader(f, delimiter=';')}
    leagues = {}
    for line in (base / 'All leagues exported.csv').read_text(encoding='utf-8-sig').splitlines()[1:]:
        if line.strip():
            parts = line.split(';')
            leagues[parts[0]] = (parts[1], [t for p in parts[2:] for t in re.split(r'[,"]', p) if t.strip()])
    routes = json.loads((base / 'spdb/routes.json').read_text(encoding='utf-8'))
    return teams, leagues, routes


def number(value, lang):
    text = f'{value:,}'
    return text if lang == 'en' else text.replace(',', '' if lang == 'ar' else '.')


def size_label(sizes, lang):
    """Suma de pesos escritos como «2 GB» / «842 MB» en el modelo."""
    total = 0
    for s in sizes:
        m = re.match(r'^([\d.,]+)\s*(GB|MB)$', s or '')
        if not m:
            return ''
        total += float(m.group(1).replace(',', '.')) * (1024 if m.group(2) == 'GB' else 1)
    text = f'{total / 1024:.1f}'.removesuffix('.0') + ' GB' if total >= 1024 else f'{total:.0f} MB'
    return text if lang in ('en', 'ar') else text.replace('.', ',')


class LaunchPage:
    def __init__(self, site, lang, version, edition, data, ui, sp, version_rel, platform_rel, provider, youtube_id):
        self.site, self.lang, self.v, self.ed, self.data = site, lang, version, edition, data
        self.site_ui, self.sp, self.version_rel, self.platform_rel = ui, sp, version_rel, platform_rel
        self.provider, self.youtube_id = provider, youtube_id
        self.i = LANGS.index(lang)
        self.pc = edition['platform'] == 'pc'
        self.c = data['pages'][edition['platform']]
        self.teams, self.leagues, self.routes = database(str(site.root))
        self.new = set(data['new_teams'])
        listed = {t for _, ts in self.leagues.values() for t in ts}
        self.vars = {'teams': number(len(listed), lang), 'cups': number(data['competition_files'], lang),
                     'euro': number(sum(t in self.new for t in self.leagues['9003'][1]), lang)}
        self.counts = {'teams': len(listed), 'players': len(self.routes['players']), 'leagues': len(data['new_leagues']),
                       'added': len(self.new & listed), 'cups': data['competition_files']}
        self.primary = next(d for d in edition['downloads'] if d.get('kind') == 'complete')

    # ── Textos ──
    def t(self, leaf, **values):
        text = leaf[self.i]
        for key, value in {**self.vars, **values}.items():
            text = text.replace('{' + key + '}', str(value))
        return text

    def u(self, key, **values):
        return self.t(self.data['ui'][key], **values)

    def rich(self, leaf):
        """Texto con los nombres de archivos y carpetas aislados (se leen de izquierda a derecha también en árabe)."""
        text = e(self.t(leaf))
        return re.sub(r'(?<![\w>])((?:PES2018 DpFileList Generator 1\.4\.exe|PES2018\.exe|Spider_Patch_V5\.cpk|DpFileList\.bin|EDIT00000000|WEPES|KONAMI|LAqP|DLC v2\.0))(?!\w)',
                      r'<bdi class="sl-file">\1</bdi>', text)

    def badge(self, item):
        kind = item.get('b')
        if kind not in ('n', 'm'):
            return ''
        return f'<span class="sl-badge sl-{"new" if kind == "n" else "better"}">{e(self.u("new" if kind == "n" else "improved"))}</span>'

    def head(self, hid, title, lead=''):
        return f'<header class="sl-head"><h2 id="{hid}">{e(title)}</h2>' + (f'<p>{e(lead)}</p>' if lead else '') + '</header>'

    def shot(self, name, alt, cls='', width=1280, height=720, sizes='(max-width:700px) 92vw, 580px'):
        src = f'{SHOTS}{name}.webp'
        small = f'{SHOTS}{name}-640.webp'
        srcset = f' srcset="{small} 640w, {src} {width}w" sizes="{sizes}"' if (self.site.root / small.lstrip('/')).is_file() else ''
        return (f'<a class="sl-shot{" " + cls if cls else ""}" href="{src}" data-sl-shot aria-label="{e(self.u("open_image"))}: {e(alt)}">'
                f'<img src="{small if srcset else src}"{srcset} alt="{e(alt)}" width="{width}" height="{height}" loading="lazy" decoding="async"></a>')

    # ── Secciones ──
    def hero(self):
        files = self.primary['files']
        name = 'PC' if self.pc else 'PS4 · PS5'
        meta = f'{self.provider(files[0]["url"])} · {size_label([f.get("size") for f in files], self.lang)}'
        cover = self.site.picture(self.v['cover'], self.u('cover_alt'), 1280, 720, '(max-width:960px) 94vw, 660px', (480, 640, 960), eager=True)
        return (f'<section class="sl-hero" aria-labelledby="sp-title"><div class="sl-hero-copy">'
                f'<p class="sl-kicker"><span>{e(self.u("kicker"))}</span><bdi>{name}</bdi></p>'
                f'<h1 id="sp-title"><span class="sl-name">Spider Patch <em>V5</em></span> <span class="sl-sub">{e(self.t(self.c["h1"]))}</span></h1>'
                f'<p class="sl-lead">{e(self.t(self.c["lead"]))}</p>'
                f'<div class="sl-actions"><a class="sl-cta" href="#descarga"><span>{e(self.u("download"))}</span><small><bdi>{e(meta)}</bdi></small></a>'
                f'<a class="sl-cta sl-ghost" href="#como-instalar">{e(self.u("how"))}</a></div></div>'
                f'<div class="sl-hero-art">{cover}</div></section>')

    def stats(self):
        keys = ['teams', 'players', 'leagues', 'added' if self.pc else 'cups']
        cells = ''.join(f'<div><dd>{number(self.counts[k], self.lang)}</dd><dt>{e(self.u("s_" + k))}</dt></div>' for k in keys)
        return f'<section class="sl-stats" aria-label="{e(self.u("numbers"))}"><dl>{cells}</dl></section>'

    def nav(self, gallery):
        items = [('novedades', 'n_news'), ('ligas', 'n_leagues'), ('caracteristicas', 'n_features'), ('capturas' if self.pc else 'uniformes', 'n_gallery' if self.pc else 'n_kits'),
                 ('descarga', 'n_download'), *([('face-pack', '')] if self.c.get('facepack') else []), ('como-instalar', 'n_install'), ('preguntas', 'n_faq')]
        links = ''.join(f'<a class="sl-key" href="#face-pack">Face Pack V2</a>' if h == 'face-pack' else f'<a href="#{h}"{" class=sl-key" if h == "descarga" else ""}>{e(self.u(k))}</a>' for h, k in items).replace('class=sl-key', 'class="sl-key"')
        return f'<nav class="sl-nav" aria-label="{e(self.u("nav"))}"><div>{links}</div></nav>'

    def league_name(self, lid):
        names = self.data['league_names'].get(lid)
        return self.t(names) if names else self.leagues[lid][0]

    def dark(self, lid):
        """Logos blancos: necesitan fondo oscuro."""
        return ' sl-dark' if lid in self.data.get('dark_logos', []) else ''

    def news(self):
        cards = []
        for lid in self.data['new_leagues']:
            ids = self.leagues[lid][1]
            name = self.league_name(lid)
            cards.append(f'<li><a href="{self.league_url(lid)}"><span class="sl-logo{self.dark(lid)}"><img src="/img/leagues/{lid}.webp" alt="" width="96" height="96" loading="lazy" decoding="async"></span>'
                         f'<b><bdi>{e(name)}</bdi></b><small>{e(self.u("clubs_n", n=len(ids)))}</small></a></li>')
        rows = ''.join(f'<li>{self.badge(x)}<span>{e(self.t(x["t"]))}</span></li>' for x in self.c['news'])
        return (f'<section class="sl-section sl-news" id="novedades" aria-labelledby="novedades-title">{self.head("novedades-title", self.u("news_title"), self.u("news_lead"))}'
                f'<ul class="sl-new-leagues">{"".join(cards)}</ul>'
                f'<h3>{e(self.u("news_more"))}</h3><ul class="sl-changes">{rows}</ul></section>')

    def league_url(self, lid):
        return ('' if self.lang == 'es' else '/' + self.lang) + self.routes['competitions'][lid]

    def leagues_section(self):
        """Sólo las ligas, por región; los equipos se ven en Spider Patch DB."""
        rows = ''
        for region in self.data['regions']:
            items = ''.join(f'<li><a href="{self.league_url(lid)}"><span class="sl-tile{self.dark(lid)}"><img src="/img/leagues/{lid}.webp" alt="" width="28" height="28" loading="lazy" decoding="async"></span>'
                            f'<bdi>{e(self.league_name(lid))}</bdi> <small>{len(self.leagues[lid][1])}</small></a></li>' for lid in region['leagues'])
            note = f'<p class="sl-note">{e(self.t(region["note"]))}</p>' if region['id'] == 'america' else ''
            rows += f'<section><h3>{e(self.t(region["label"]))}</h3><div><ul>{items}</ul>{note}</div></section>'
        return (f'<section class="sl-section" id="ligas" aria-labelledby="ligas-title">{self.head("ligas-title", self.u("leagues_title"), self.u("leagues_lead"))}'
                f'<div class="sl-leagues">{rows}</div></section>')

    def features(self):
        blocks = []
        for group in self.data['shared_features'] + self.c['features']:
            rows = ''.join(f'<li><span>{e(self.t(x["t"]))}</span>{self.badge(x)}</li>' for x in group['items'])
            blocks.append(f'<section><h3>{e(self.t(group["title"]))}</h3><ul>{rows}</ul></section>')
        return (f'<section class="sl-section" id="caracteristicas" aria-labelledby="caracteristicas-title">{self.head("caracteristicas-title", self.u("features_title"), self.u("features_lead"))}'
                f'<div class="sl-features">{"".join(blocks)}</div></section>')

    def gallery(self):
        if self.pc:
            figs = ''.join(f'<figure>{self.shot(x["src"], self.t(x["t"]))}<figcaption>{e(self.t(x["t"]))}</figcaption></figure>' for x in self.c['gallery'])
            return (f'<section class="sl-section" id="capturas" aria-labelledby="capturas-title">{self.head("capturas-title", self.t(self.c["gallery_title"]), self.t(self.c["gallery_lead"]))}'
                    f'<div class="sl-gallery">{figs}</div></section>')
        prefix = '' if self.lang == 'es' else '/' + self.lang
        figs = []
        for tid in self.c['kits']:
            name = self.teams[tid]
            figs.append(f'<figure><a href="{prefix}{self.routes["teams"][tid]}"><img src="/img/kits_preview/{tid}/{tid}_DEF_1st.webp" alt="{e(self.t(self.c["kit_alt"], t=name))}" width="256" height="256" loading="lazy" decoding="async"></a>'
                        f'<figcaption><bdi>{e(name)}</bdi></figcaption></figure>')
        return (f'<section class="sl-section" id="uniformes" aria-labelledby="uniformes-title">{self.head("uniformes-title", self.t(self.c["kits_title"]), self.t(self.c["kits_lead"]))}'
                f'<div class="sl-kits">{"".join(figs)}</div></section>')

    def facepack(self):
        block = self.c.get('facepack')
        if not block:
            return ''
        pack = next(f for f in self.site.catalog['face_packs'] if f['id'] == self.data['facepack_id'])
        prov = self.provider(pack['files'][0]['url'])
        parts = ''.join(f'<li><a class="sl-part sl-part-face" href="{e(f["url"])}" target="_blank" rel="noopener noreferrer"><b>{e(self.u("part", n=n))}</b><small><bdi>Face Pack V2 · {e(prov)}</bdi></small>'
                        f'<span class="sp-sr"> ({e(self.site_ui["new_tab"])})</span></a></li>' for n, f in enumerate(pack['files'], 1))
        return (f'<section class="sl-face" id="face-pack" aria-labelledby="face-pack-title"><div class="sl-face-top">{self.shot("facepack-doue", self.t(block["alt"]))}'
                f'<div><p class="sl-kicker"><span>Face Pack V2</span><bdi>{e(self.u("optional"))}</bdi></p><h3 id="face-pack-title">{e(self.t(block["title"]))}</h3>'
                f'<p>{e(self.t(block["text"]))}</p><p class="sl-caution">{e(self.t(block["warn"]))}</p></div></div>'
                f'<ul class="sl-parts sl-parts-face">{parts}</ul>{self.site.password(self.lang, pack)}'
                f'<a class="sl-link" href="{self.sp(self.lang, "face-packs/" + pack["slug"] + "/")}">{e(self.t(block["button"]))}</a></section>')

    def downloads(self):
        files = self.primary['files']
        prov = self.provider(files[0]['url'])
        many = len(files) > 1
        buttons = []
        for n, f in enumerate(files, 1):
            label = self.u('part', n=n) if many else f'{self.u("download")} Option File'
            size = size_label([f.get('size')], self.lang)
            buttons.append(f'<li><a class="sl-part" href="{e(f["url"])}" target="_blank" rel="noopener noreferrer"><b>{e(label)}</b><small><bdi>{e(prov)} · {e(size)}</bdi></small>'
                           f'<span class="sp-sr"> ({e(self.site_ui["new_tab"])})</span></a></li>')
        total = f'<p class="sl-total">{e(self.u("size_total", s=size_label([f.get("size") for f in files], self.lang)))}</p>' if many else ''
        return (f'<section class="sl-section sl-download" id="descarga" aria-labelledby="descarga-title">{self.head("descarga-title", self.u("download_title"), self.t(self.c["download_lead"]))}'
                f'<ul class="sl-parts{"" if many else " sl-single"}">{"".join(buttons)}</ul>{total}{self.site.password(self.lang, self.primary)}{self.facepack()}</section>')

    def step(self, n, s):
        must = s.get('b') == 'must'
        tag = f'<span class="sl-badge sl-must">{e(self.u("mandatory"))}</span>' if must else f'<span class="sl-badge sl-soft">{e(self.u("if_needed"))}</span>' if s.get('b') == 'maybe' else ''
        body = ''.join(f'<p>{self.rich(x)}</p>' for x in s.get('d', []))
        if s.get('menu'):
            path = ''.join(f'<li>{e(x.strip())}</li>' for x in self.t(s['menu']).split('>'))
            body += f'<ol class="sl-path">{path}</ol>'
        if s.get('list'):
            body += '<ul>' + ''.join(f'<li>{self.rich(x)}</li>' for x in s['list']) + '</ul>'
        if s.get('code'):
            body += '<ul class="sl-code" dir="ltr">' + ''.join(f'<li><code>{e(x)}</code></li>' for x in s['code']) + '</ul>'
        if s.get('order'):
            rows = ''.join(f'<li{" class=sl-main" if x.startswith("*") else ""}><code dir="ltr">{e(x.lstrip("*"))}</code></li>'.replace('class=sl-main', 'class="sl-main"') for x in s['order'])
            body += f'<ol class="sl-order">{rows}<li class="sl-extra">{e(self.t(s["order_last"]))}</li></ol>'
        if s.get('after'):
            body += f'<p>{self.rich(s["after"])}</p>'
        if s.get('teams_link'):
            body += f'<p><a class="sl-link" href="{"" if self.lang == "es" else "/" + self.lang}/spider-patch-db/">{e(self.u("db_link"))}</a></p>'
        if s.get('image'):
            body += self.shot(s['image'], 'PES2018 DpFileList Generator 1.4 · DLC v2.0', 'sl-tool', 1134, 1008, '(max-width:700px) 86vw, 560px')
        return f'<li class="sl-step{" sl-critical" if must else ""}" id="paso-{n}"><h3><span>{self.rich(s["t"])}</span>{tag}</h3>{body}</li>'

    def install(self):
        # Anclas históricas de la portada: #pc-instalacion y #ps-instalacion.
        anchor = 'pc-instalacion' if self.pc else 'ps-instalacion'
        need = ''.join(f'<li>{self.rich(x)}</li>' for x in self.c['need'])
        free = ''.join(f'<li>{self.rich(x)}</li>' for x in self.c['no_need'])
        warn = ''.join(f'<li>{self.rich(x)}</li>' for x in self.c['warnings'])
        steps = ''.join(self.step(n, s) for n, s in enumerate(self.c['steps'], 1))
        return (f'<section class="sl-section" id="requisitos" aria-labelledby="requisitos-title">{self.head("requisitos-title", self.u("requirements"))}'
                f'<div class="sl-needs"><section><h3>{e(self.u("need"))}</h3><ul class="sl-yes">{need}</ul></section><section><h3>{e(self.u("no_need"))}</h3><ul class="sl-no">{free}</ul></section></div>'
                f'<ul class="sl-warnings">{warn}</ul></section>'
                f'<section class="sl-section" id="como-instalar" aria-labelledby="como-instalar-title">{self.head("como-instalar-title", self.u("install_title"))}'
                f'{self.video()}<ol class="sl-steps" id="{anchor}">{steps}</ol></section>')

    def video(self):
        """Aparece sola cuando la edición tiene la dirección del video oficial en el modelo."""
        tut = self.ed.get('tutorial') or {}
        vid = self.youtube_id(tut.get('url'))
        if not vid:
            return ''
        start = int(tut.get('start_seconds') or 0)
        return (f'<div class="sl-video sp-official" id="tutorial">' + self.site.picture(self.v['cover'], '', 1280, 720, '(max-width:900px) 92vw, 820px', (480, 640, 960))
                + f'<button type="button" class="sp-play" data-sp-video="{e(vid)}" data-start="{start}" data-title="{e(self.u("video"))}"><span aria-hidden="true">▶</span> <span>{e(self.u("video"))}</span></button></div>')

    def faq(self):
        rows = ''.join(f'<details><summary>{e(self.t(x["q"]))}</summary><p>{self.rich(x["a"])}</p></details>' for x in self.c['faq'])
        return f'<section class="sl-section" id="preguntas" aria-labelledby="preguntas-title">{self.head("preguntas-title", self.u("faq"))}<div class="sl-faq">{rows}</div></section>'

    def closing(self):
        prefix = '' if self.lang == 'es' else '/' + self.lang
        links = [(prefix + '/spider-patch-db/', 'Spider Patch DB', self.u('l_db'), '')]
        if self.pc:
            links.append((self.sp(self.lang, 'soundtracks/'), 'Soundtracks', self.u('l_st'), ''))
        links += [(YOUTUBE, 'YouTube', self.u('l_yt'), f' target="_blank" rel="noopener noreferrer"'),
                  (prefix + '/support/', self.u('l_support_t'), self.u('l_support'), ''),
                  (self.sp(self.lang) + '#versiones-anteriores', self.u('l_versions_t'), self.u('l_versions'), '')]
        more = ''.join(f'<li><a href="{e(h)}"{x}><b>{e(t)}</b><span>{e(d)}</span></a></li>' for h, t, d, x in links)
        credits = ''.join(f'<li>{e(self.t(x))}</li>' for x in self.c['credits'])
        return (f'<section class="sl-section" aria-labelledby="mas-title">{self.head("mas-title", self.u("more"))}<ul class="sl-more">{more}</ul></section>'
                f'<section class="sl-section sl-credits" id="creditos" aria-labelledby="creditos-title">{self.head("creditos-title", self.u("credits"))}<ul>{credits}</ul></section>')

    def comments(self):
        ui = self.site_ui
        return (f'<section class="sl-section sp-community" aria-labelledby="comunidad-title"><h2 id="comunidad-title">{e(ui["community"])}</h2>'
                f'<section aria-label="{e(ui["comments_label"])}" class="sp-comments" data-laqp-comments="" data-page-id="{e(self.ed["comments_id"])}" data-page-type="download" id="comentarios" tabindex="-1">'
                f'<h3>{e(ui["comments"])}</h3><p class="sp-comments-placeholder">{e(ui["comments_off"])}</p><noscript><p>{e(ui["comments_js"])}</p></noscript></section></section>')

    def body(self):
        dialog = (f'<dialog class="sl-viewer" aria-label="{e(self.u("n_gallery"))}"><button type="button" data-sl="close" aria-label="{e(self.u("close"))}">×</button>'
                  f'<button type="button" data-sl="prev" aria-label="{e(self.u("prev"))}">‹</button><figure><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt=""><figcaption></figcaption></figure>'
                  f'<button type="button" data-sl="next" aria-label="{e(self.u("next"))}">›</button></dialog>') if self.pc else ''
        return (f'<div class="sl sl-{"pc" if self.pc else "ps"}" id="{e(self.ed["slug"])}">' + self.hero() + self.stats() + self.nav(None) + self.news() + self.leagues_section()
                + self.features() + self.gallery() + self.downloads() + self.install() + self.faq() + self.closing() + self.comments() + dialog + '</div>'
                + f'<script src="/js/spider-patch-launch.js?v={LAUNCH_VERSION}" defer></script>')

    def graph(self, site_url):
        title = self.v['title'].split(' — ')[0]
        rel = self.platform_rel(self.v, self.ed)
        page = {'@type': 'WebPage', '@id': site_url + self.sp(self.lang, rel), 'name': f'Spider Patch V5: {self.t(self.c["h1"])}', 'description': self.t(self.c['lead']),
                'datePublished': self.v['published_at'],
                'primaryImageOfPage': {'@type': 'ImageObject', 'url': site_url + quote(self.v['cover'], safe='/'), 'width': 1280, 'height': 720},
                'breadcrumb': {'@type': 'BreadcrumbList', 'itemListElement': [
                    {'@type': 'ListItem', 'position': 1, 'name': 'Spider Patch', 'item': site_url + self.sp(self.lang)},
                    {'@type': 'ListItem', 'position': 2, 'name': title, 'item': site_url + self.sp(self.lang, self.version_rel(self.v))},
                    {'@type': 'ListItem', 'position': 3, 'name': 'PC' if self.pc else 'PS4 · PS5', 'item': site_url + self.sp(self.lang, rel)}]}}
        return page

    def seo(self):
        return self.t(self.c['seo_title']), self.t(self.c['seo_desc'])
