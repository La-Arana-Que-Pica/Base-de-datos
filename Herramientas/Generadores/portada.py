"""Portadas de LAqP: /, /en/, /pt/, /it/ y /ar/ (diseño aprobado «Inicio y navegación general»).

Uso:  python Herramientas/Generadores/portada.py [--output CARPETA]

Textos y tácticas: Herramientas/Recursos/Portada/portada.json.
Última edición de Spider Patch: el modelo publicado (la misma que muestra /spider-patch/).
Derivados de imagen: assets/images/portada/ (se crean si faltan o si el original cambió).
La cabecera común la completa js/site.js; la franja de colaboración la monta js/laqp-support.js
una sola vez en [data-laqp-support-slot], antes del pie.
"""
import argparse
import json
import sys
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Herramientas/SpiderPatch'))
sys.path.insert(0, str(ROOT / 'Herramientas/Generadores'))
from model import load_published  # noqa: E402
from spider_patch import latest_version  # noqa: E402
from rutas import localizar_enlaces, vestir  # noqa: E402
from spider_patch_site import sp, platform_rel, strip_title  # noqa: E402

SITE = 'https://laqp.website'
DATA = ROOT / 'Herramientas/Recursos/Portada/portada.json'
LANGS = ('es', 'en', 'pt', 'it', 'ar')
NAMES = {'es': 'Español', 'en': 'English', 'pt': 'Português', 'it': 'Italiano', 'ar': 'العربية'}
LOCALES = {'es': 'es_AR', 'en': 'en_US', 'pt': 'pt_BR', 'it': 'it_IT', 'ar': 'ar_AR'}
IMG = '/assets/images/portada/'
VERSION = '20261224'
ICONS = {
    'down': 'M6 9l6 6 6-6', 'arrow': 'M4 12h16m-7-7 7 7-7 7', 'download': 'M12 3v11m-5-5 5 5 5-5M4 15v5h16v-5',
    'db': 'M3 6c0-5 18-5 18 0s-18 5-18 0v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0',
    'pitch': 'M2 5h20v14H2zM12 5v14m3-7a3 3 0 1 1-6 0 3 3 0 1 1 6 0', 'edit': 'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4',
    'star': 'M12 2v20M2 12h20M5 5l14 14M5 19L19 5',
}
HOME_LABEL = {'es': 'Ir al inicio de LAqP', 'en': 'Go to the LAqP home page', 'pt': 'Ir para o início do LAqP',
              'it': 'Vai alla home di LAqP', 'ar': 'الانتقال إلى الصفحة الرئيسية لـ LAqP'}
SPANISH_ONLY = {'en': 'Available in Spanish', 'pt': 'Disponível em espanhol', 'it': 'Disponibile in spagnolo', 'ar': 'متاح بالإسبانية'}
DRAFT_NAME = 'LAqP Draft'
LANG_LABEL = {'es': 'Idioma', 'en': 'Language', 'pt': 'Idioma', 'it': 'Lingua', 'ar': 'اللغة'}

# Derivados locales: (original, destino, ancho). Los originales no se modifican.
TACTIC_SOURCES = {'river-2018-2019': 'river-2018-2019.jpg', 'boca-2000-2001': 'boca-2000-2001.jpg',
                  'barcelona-2010-2011': 'barcelona-2010-2011.webp', 'brasil-1970': 'brasil-1970.jpg',
                  'river-maquina-1941-1945': 'river-maquina-1941-1945.jpg', 'argentina-1986': 'argentina-1986.jpg'}
GUIDES = (('guideKits', '/guides/configure-kits-pes-2018/', 'configurar-kits'),
          ('guideFaces', '/guides/create-faces-pes-2018/', 'consejos-caras'),
          ('guideOverall', '/guides/player-ratings-pes-2018/', 'sistema-medias'))


def derivatives():
    out = [('assets/images/home-banner-main-2.webp', 'julian-768.webp', 768), ('assets/images/home-banner-main-2.webp', 'julian-1280.webp', 1280),
           ('img/logo.webp', 'logo-48.webp', 48), ('img/logo.webp', 'logo-96.webp', 96)]
    for slug, name in TACTIC_SOURCES.items():
        out += [(f'assets/images/tacticas/{name}', f'tactica-{slug}-{w}.webp', w) for w in (480, 800)]
    for _, _, name in GUIDES:
        out += [(f'assets/images/guias/optimized/{name}.webp', f'guia-{name}-{w}.webp', w) for w in (96, 192)]
    return out


def ensure_images(root):
    """Crea los derivados que falten o estén desactualizados. Devuelve los nombres escritos."""
    from PIL import Image
    folder = root / 'assets/images/portada'
    folder.mkdir(parents=True, exist_ok=True)
    written = []
    for src, name, width in derivatives():
        source, target = root / src, folder / name
        if target.exists() and target.stat().st_mtime >= source.stat().st_mtime:
            continue
        with Image.open(source) as im:
            im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
            if im.width > width:
                im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
            im.save(target, 'WEBP', quality=80 if width > 200 else 86, method=6)
        written.append(name)
    return written


def icon(name):
    return (f'<svg aria-hidden="true" class="{name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
            f'stroke-linecap="round" stroke-linejoin="round"><path d="{ICONS[name]}"/></svg>')


def prefix(lang):
    return '' if lang == 'es' else '/' + lang


def home_url(lang):
    return prefix(lang) + '/'


def link(href, text, cls='', extra=''):
    return f'<a{f" class={chr(34)}{cls}{chr(34)}" if cls else ""} href="{escape(href)}"{extra}>{text}</a>'


def picture(src_base, alt='', sizes='', lazy=True, deferred=False, width=None, height=None):
    srcset = f'{IMG}{src_base}-480.webp 480w, {IMG}{src_base}-800.webp 800w'
    src = f'{IMG}{src_base}-800.webp'
    dims = f' width="{width}" height="{height}"' if width else ''
    if deferred:
        return f'<img data-src="{src}" data-srcset="{srcset}" sizes="{sizes}" alt="{alt}"{dims} decoding="async">'
    return f'<img src="{src}" srcset="{srcset}" sizes="{sizes}" alt="{alt}"{dims}{" loading=" + chr(34) + "lazy" + chr(34) if lazy else ""} decoding="async">'


def plain_img(src, deferred=False, width=None, height=None):
    dims = f' width="{width}" height="{height}"' if width else ''
    return f'<img data-src="{src}" alt=""{dims} decoding="async">' if deferred else f'<img src="{src}" alt=""{dims} loading="lazy" decoding="async">'


def rotation_head(t, title, total):
    arrow = icon('arrow')
    return (f'<div class="rot-title"><h2>{escape(title)}</h2><div class="rot-nav"><button type="button" aria-label="{escape(t["prev"])} · {escape(title)}">{arrow}</button>'
            f'<bdi>1 / {total}</bdi><button type="button" aria-label="{escape(t["next"])} · {escape(title)}">{arrow}</button></div></div>')


def tactics_block(t, lang, tactics):
    arrow = icon('arrow')
    cards = ''
    for i, tc in enumerate(tactics):
        name = f'{tc["name"]} {tc["year"]}'
        title = escape(t['riverTitle']) if tc['slug'] == 'river-2018-2019' else f'<bdi>{escape(name)}</bdi>'
        formation = f'<bdi>{escape(tc["formation"])}</bdi>'
        blurb = f'Formación {formation} · PES 2018' if lang == 'es' else escape(t['tacticBlurb']).replace('{f}', formation)
        photo = picture('tactica-' + tc['slug'], sizes='(max-width:640px) 92vw, (max-width:820px) 50vw, 380px', deferred=i > 0, width=800, height=450)
        cards += (f'<a href="/tactics/{tc["slug"]}/" class="feature" data-name="{escape(name)}" style="--pitch:{tc["pitch"]};--paper:{tc["paper"]};--edge:{tc["edge"]}">'
                  f'<div><small>{escape(t["tactics"])}</small><h3>{title}</h3><p>{blurb}</p><strong>{escape(t["seeTactic"])}{arrow}</strong></div>'
                  f'<div class="team-photo">{photo}</div></a>')
    under = link('/tactics/', escape(t['tactics'])) + link('/managers/', escape(t['managers'])) + link('/tools/scouting-master-league/', escape(t['scouting']))
    return f'<div class="rotation tactics">{rotation_head(t, t["fieldTitle"], len(tactics))}<div class="deck">{cards}</div><div class="under">{under}</div></div>'


def tools_block(t):
    arrow = icon('arrow')
    groups = [('buildTeam', 'tools', [('/tools/football-lineup-builder/', 'lineups'), ('/tools/scouting-master-league/', 'scouting'), ('/tools/pes-2018-rating-calculator/', 'calculator')]),
              ('editors', 'editors', [('/editors/miniface-studio/', 'miniface'), ('/editors/kit-color-studio/', 'kitColor'), ('/editors/soundtrack-maker/', 'soundtrack')])]
    switch = (f'<div class="switch" role="group" aria-label="{escape(t["tools"])}" hidden><button type="button" aria-pressed="true" aria-controls="home-tools-0">{icon("pitch")}{escape(t["buildTeam"])}</button>'
              f'<button type="button" aria-pressed="false" aria-controls="home-tools-1">{icon("edit")}{escape(t["editors"])}</button></div>')
    lists = ''.join(f'<small class="list-label">{escape(t[label])}</small><div class="list" id="home-tools-{j}">'
                    + ''.join(link(href, f'<span>0{i + 1}</span>{escape(t[key])}{arrow}') for i, (href, key) in enumerate(links)) + '</div>'
                    for j, (label, _, links) in enumerate(groups))
    return f'<div class="tools"><h2>{escape(t["tools"])}</h2>{switch}{lists}</div>'


def arcade_block(t):
    arrow = icon('arrow')
    img = '/img/entretenimiento/'
    items = [('cup', '/games/shootout-cup/', 'shootout-cup', 'Shootout Cup', t['shootoutDesc'], t['playCta']),
             ('word', '/games/hangman/', 'ahorcado-futbolero', t['hangman'], t['hangmanDesc'], t['playCta']),
             ('cards', '/games/draft/', 'laqp-draft', DRAFT_NAME, t['draftDesc'], t['playCta']),
             ('tiers', '/games/tier-list/', 'tier-list', t['tiersTitle'], t['tiersDesc'], t['createList']),
             ('rank', '/games/football-games-ranking/', 'ranking-juegos-futbol', t['rankTitle'], t['rankDesc'], t['voteCta'])]
    cards = ''
    for i, (key, href, art, title, desc, cta) in enumerate(items):
        new = f'<small>{escape(t["newTag"])}</small>' if key == 'cup' else ''
        cards += (f'<a href="{href}" class="games {key}" data-name="{escape(title)}"><div class="pixel">{plain_img(f"{img}{art}-640.webp", i > 0, 640, 360)}</div>'
                  f'<div>{new}<h3>{escape(title)}</h3><p>{escape(desc)}</p></div><strong class="more">{escape(cta)}{arrow}</strong></a>')
    under = link('/games/', escape(t['allGames']) + arrow)
    return f'<section class="rotation arcade" aria-label="{escape(t["playTitle"])}">{rotation_head(t, t["playTitle"], len(items))}<div class="deck">{cards}</div><div class="under">{under}</div></section>'


def latest_block(t, lang, latest):
    """Última edición de Spider Patch con sus enlaces de instalación."""
    if not latest:
        return ''
    pc = next((e for e in latest['editions'] if e.get('platform') == 'pc'), None)
    ps = next((e for e in latest['editions'] if e.get('platform') == 'playstation'), None)
    out = link(sp(lang), f'<small>{escape(t["latest"])}</small><bdi>{escape(strip_title(latest["title"]))}</bdi>{icon("arrow")}', 'news')
    installs = ''.join(link(sp(lang, platform_rel(latest, ed)) + anchor, label) for ed, anchor, label in ((pc, '#pc-instalacion', 'PC'), (ps, '#ps-instalacion', 'PS4 / PS5')) if ed)
    return out + (f'<div class="install">{escape(t["install"])} {installs}</div>' if installs else '')


def news_block(t, lang, latest, update):
    """Novedades: la actualización del sitio (portada.json → update) y la última edición."""
    arrow = icon('arrow')
    cards = ''.join(f'<li>{link(item["href"], f"<h4>{escape(item["title"][lang])}{arrow}</h4><p>{escape(item["text"][lang])}</p>")}</li>' for item in update['highlights'])
    more = ''.join(f'<li>{escape(line[lang])}</li>' for line in update['more'])
    details = f'<details><summary>{escape(update["moreLabel"][lang])}{icon("down")}</summary><ul>{more}</ul></details>' if more else ''
    return (f'<section class="update" aria-labelledby="home-news"><h2 id="home-news">{escape(t["news"])}</h2><div class="update-grid">'
            f'<div class="update-intro"><small><time datetime="{update["date"]}">{escape(update["dateLabel"][lang])}</time></small>'
            f'<h3>{escape(update["title"][lang])}</h3><p>{escape(update["lead"][lang])}</p>{latest_block(t, lang, latest)}</div>'
            f'<div class="update-list"><ul>{cards}</ul>{details}</div></div></section>')


def bottom_block(t, lang):
    arrow = icon('arrow')
    note = f'<span class="lang-note">{escape(SPANISH_ONLY[lang])}</span>' if lang in SPANISH_ONLY else ''
    hreflang = '' if lang == 'es' else ' hreflang="es"'
    guides = ''.join(f'<a class="guide" href="{href}"{hreflang}><img src="{IMG}guia-{img}-192.webp" srcset="{IMG}guia-{img}-96.webp 96w, {IMG}guia-{img}-192.webp 192w" sizes="84px" alt="" width="84" height="56" loading="lazy" decoding="async"><span>{escape(t[key])}{note}</span>{arrow}</a>'
                     for key, href, img in GUIDES)
    under = (link('/guides/#videos', escape(t['videos']))
             + '<a href="/" data-home-discord hidden target="_blank" rel="noopener noreferrer">Discord</a>'
             + link('https://www.youtube.com/@L.A.q.P', 'YouTube', '', ' target="_blank" rel="noopener noreferrer"'))
    return (f'<section class="bottom"><div class="heading"><h2>{escape(t["guidesTitle"])}</h2>{link("/guides/", escape(t["seeAll"]) + arrow)}</div>'
            f'<div class="guide-row">{guides}</div><div class="under">{under}</div></section>')


def head(t, lang):
    url = SITE + home_url(lang)
    alternates = ''.join(f'<link rel="alternate" hreflang="{code}" href="{SITE}{home_url(code)}">' for code in LANGS) + f'<link rel="alternate" hreflang="x-default" href="{SITE}/">'
    graph = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'WebSite', '@id': SITE + '/#website', 'url': SITE + '/', 'name': 'LAqP', 'alternateName': 'La Araña Que Pica',
         'inLanguage': list(LANGS), 'publisher': {'@id': SITE + '/#organization'}},
        {'@type': 'Organization', '@id': SITE + '/#organization', 'name': 'LAqP', 'alternateName': 'La Araña Que Pica', 'url': SITE + '/',
         'logo': SITE + '/img/logo.png', 'sameAs': ['https://www.youtube.com/@L.A.q.P', 'https://www.instagram.com/laaranapicante/', 'https://www.tiktok.com/@laaraniapicante']},
        {'@type': 'WebPage', '@id': url + '#webpage', 'url': url, 'name': t['title'], 'description': t['description'], 'inLanguage': lang,
         'isPartOf': {'@id': SITE + '/#website'}, 'about': {'@id': SITE + '/#organization'}}]}
    og_image = SITE + '/assets/images/home-banner.png'
    return (f'<head>\n<script defer src="/js/consent-mode.js?v=20261113-ga4"></script>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            f'<title>{escape(t["title"])}</title>\n<meta name="description" content="{escape(t["description"])}">\n<link rel="canonical" href="{url}">\n{alternates}\n'
            f'<meta property="og:type" content="website"><meta property="og:site_name" content="LAqP"><meta property="og:url" content="{url}">'
            f'<meta property="og:title" content="{escape(t["title"])}"><meta property="og:description" content="{escape(t["description"])}">'
            f'<meta property="og:locale" content="{LOCALES[lang]}"><meta property="og:image" content="{og_image}"><meta property="og:image:alt" content="LAqP · PES 2018">\n'
            f'<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{escape(t["title"])}"><meta name="twitter:description" content="{escape(t["description"])}"><meta name="twitter:image" content="{og_image}">\n'
            f'<link rel="icon" href="/img/logo.webp" type="image/webp">\n'
            f'<link rel="preload" as="image" href="{IMG}julian-1280.webp" type="image/webp" media="(min-width: 641px)">'
            f'<link rel="preload" as="image" href="{IMG}julian-768.webp" type="image/webp" media="(max-width: 640px)">\n'
            f'<link rel="stylesheet" href="/css/home.css?v={VERSION}">\n'
            f'<link rel="stylesheet" href="/css/analytics-consent.css">\n'
            f'<script type="application/ld+json">{json.dumps(graph, ensure_ascii=False)}</script>\n</head>')


def page(data, lang, latest):
    t = dict(data['text'][lang])
    t.update({'miniface': 'Miniface Studio', 'kitColor': 'Kit Color Studio', 'soundtrack': 'Soundtrack Maker'})
    arrow = icon('arrow')
    hero = (f'<section class="hero" aria-labelledby="home-title"><div class="scene"></div><div class="copy"><small>{icon("star")} <bdi>LA ARAÑA QUE PICA</bdi></small>'
            f'<h1 id="home-title">{escape(t["h1a"])}<br><em>{escape(t["h1b"])}</em></h1><p>{escape(t["lead"])}</p></div></section>')
    launch = ('<div class="launch">'
              + link(sp(lang), f'{icon("download")}<div><b>Spider Patch</b><span>{escape(t["patchDesc"])}</span></div>{arrow}', 'patch')
              + link(prefix(lang) + '/spider-patch-db/', f'{icon("db")}<div><b>Database Spider Patch</b><span>{escape(t["dbDesc"])}</span></div>{arrow}', 'base')
              + '</div>')
    main = (f'<main class="wrap" id="main">{hero}{launch}<section class="pair">{tactics_block(t, lang, data["tactics"])}{tools_block(t)}</section>'
            f'{arcade_block(t)}{news_block(t, lang, latest, data['update'])}{bottom_block(t, lang)}</main>')
    body = (f'<body class="laqp-home">\n<a class="home-skip" href="#main">{escape(t["skip"])}</a>\n<header id="header"></header>\n{main}\n'
            f'<script defer src="/js/site.js?v={VERSION}"></script>\n<script defer src="/js/home-page.js?v={VERSION}"></script>\n</body>')
    return vestir(f'<!DOCTYPE html>\n<html lang="{lang}" dir="{"rtl" if lang == "ar" else "ltr"}" data-page-language="{lang}">\n'
            f'{head(t, lang)}\n{body}\n</html>\n', lang, '/')


def patch_sitemap(text, changed, today):
    """Agrega las cinco portadas al sitemap general; la fecha cambia solo si cambió la página."""
    import re
    for lang in LANGS:
        loc = SITE + home_url(lang)
        entry = re.compile(r'  <url><loc>' + re.escape(loc) + r'</loc>(?:<lastmod>([^<]*)</lastmod>)?</url>\n?')
        found = entry.search(text)
        stamp = today if lang in changed or not found or not found.group(1) else found.group(1)
        line = f'  <url><loc>{loc}</loc><lastmod>{stamp}</lastmod></url>\n'
        if found:
            text = text[:found.start()] + line + text[found.end():]
        else:
            # Después de la portada del idioma anterior (o al principio de la lista).
            before = LANGS[LANGS.index(lang) - 1] if lang != 'es' else None
            anchor = text.find(f'<loc>{SITE}{home_url(before)}</loc>') if before else -1
            insert = text.find('\n', anchor) + 1 if anchor > 0 else text.find('  <url>')
            insert = insert if insert > 0 else text.rfind('</urlset>')
            text = text[:insert] + line + text[insert:]
    return text


def build(root=ROOT, output=None, today=None):
    from datetime import date
    data = json.loads(DATA.read_text(encoding='utf-8'))
    model = load_published(root)
    latest = latest_version(model)
    output = Path(output or root)
    pages, changed = {}, set()
    for lang in LANGS:
        rel = 'index.html' if lang == 'es' else f'{lang}/index.html'
        pages[rel] = page(data, lang, latest)
        if lang != 'es':  # enlaza la versión del mismo idioma cuando existe
            from rutas import localizar_enlaces
            pages[rel] = localizar_enlaces(pages[rel], lang)
        previous = output / rel if (output / rel).exists() else root / rel
        if not previous.exists() or previous.read_text(encoding='utf-8') != pages[rel]:
            changed.add(lang)
    for rel, html in pages.items():
        target = output / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(html, encoding='utf-8', newline='\n')
    sitemap = output / 'sitemap.xml' if (output / 'sitemap.xml').exists() else root / 'sitemap.xml'
    if sitemap.exists():
        text = sitemap.read_text(encoding='utf-8')
        new = patch_sitemap(text, changed, today or date.today().isoformat())
        if new != text or sitemap.parent != output:
            (output / 'sitemap.xml').write_text(new, encoding='utf-8', newline='\n')
    return pages


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--output', help='Carpeta de salida (por defecto, la raíz del sitio).')
    args = parser.parse_args()
    written = ensure_images(ROOT)
    pages = build(ROOT, args.output)
    print(f'Portadas: {len(pages)} páginas · derivados nuevos: {len(written)}')


if __name__ == '__main__':
    main()
