"""Rutas públicas de LAqP.website: redirecciones de las URLs anteriores, sitemap y comprobaciones.

Fuente única: Herramientas/Recursos/rutas.json. GitHub Pages no admite 301; cada URL anterior queda como una página
mínima con meta refresh inmediato + canonical (Google la trata como redirección permanente) y un script que conserva
los parámetros y el fragmento (#s= de alineaciones, ?team=, #community…).

Uso:  python Herramientas/Generadores/rutas.py            escribe las redirecciones y sitemap.xml
      python Herramientas/Generadores/rutas.py --check    sólo informa diferencias (código 1 si hay)
"""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITE = 'https://laqp.website'
LANGS = ('es', 'en', 'pt', 'it', 'ar')
ROUTES = json.loads((ROOT / 'Herramientas/Recursos/rutas.json').read_text('utf-8'))


def guide_route(slug):
    return f'/guides/{ROUTES["guias"].get(slug, slug)}/'


def localized(route, lang):
    return route if lang == 'es' else f'/{lang}{route}'


# Secciones con una versión por idioma: la misma lista que SECTIONS de js/page-i18n.js.
LOCALIZADAS = re.compile(r'<a\b[^>]*?\shref="(?=(/(?:(?:games|tools|editors|guides|managers|tactics|spider-patch|spider-patch-db|about|faq|contact|legal|support'
                         r'|account|profile|news)/[^"]*|[?#][^"]*)?)")[^>]*>')


def localizar_enlaces(src, lang):
    """Los enlaces internos van a la versión del mismo idioma; los del selector de idioma (hreflang) no se tocan."""
    if lang == 'es':
        return src

    def cambiar(m):
        tag = m.group(0)
        return tag if 'hreflang=' in tag else tag.replace(f'href="{m.group(1)}"', f'href="/{lang}{m.group(1)}"', 1)
    return LOCALIZADAS.sub(cambiar, src)


# Cabecera única: el mismo marcado que escribe js/site.js (SITE_NAV_ITEMS), que sólo le agrega el comportamiento.
# Spider Patch · Explorar · Herramientas · Juegos · Guías. Prueba: Herramientas/Pruebas/chrome.test.py.
NAV_TEXT = {
    'es': {'home': 'Ir al inicio de LAqP', 'menu': 'Menú', 'open': 'Abrir menú', 'search': 'Buscar en LAqP', 'account': 'Mi cuenta', 'editors': 'Editores', 'explore': 'Explorar', 'managers': 'Directores técnicos', 'tactics': 'Tácticas históricas', 'tools': 'Herramientas', 'lineups': 'Creador de alineaciones', 'calculator': 'Calculadora de medias', 'games': 'Juegos', 'guides': 'Guías'},
    'en': {'home': 'Go to the LAqP home page', 'menu': 'Menu', 'open': 'Open menu', 'search': 'Search LAqP', 'account': 'My account', 'editors': 'Editors', 'explore': 'Explore', 'managers': 'Managers', 'tactics': 'Historic tactics', 'tools': 'Tools', 'lineups': 'Lineup builder', 'calculator': 'Overall rating calculator', 'games': 'Games', 'guides': 'Guides'},
    'pt': {'home': 'Ir para o início do LAqP', 'menu': 'Menu', 'open': 'Abrir menu', 'search': 'Buscar no LAqP', 'account': 'Minha conta', 'editors': 'Editores', 'explore': 'Explorar', 'managers': 'Treinadores', 'tactics': 'Táticas históricas', 'tools': 'Ferramentas', 'lineups': 'Criador de escalações', 'calculator': 'Calculadora de overall', 'games': 'Jogos', 'guides': 'Guias'},
    'it': {'home': 'Vai alla home di LAqP', 'menu': 'Menu', 'open': 'Apri menu', 'search': 'Cerca in LAqP', 'account': 'Profilo', 'editors': 'Editor', 'explore': 'Esplora', 'managers': 'Allenatori', 'tactics': 'Tattiche storiche', 'tools': 'Strumenti', 'lineups': 'Crea formazioni', 'calculator': 'Calcolatore overall', 'games': 'Giochi', 'guides': 'Guide'},
    'ar': {'home': 'الانتقال إلى الصفحة الرئيسية لـ LAqP', 'menu': 'القائمة', 'open': 'فتح القائمة', 'search': 'البحث في LAqP', 'account': 'حسابي', 'editors': 'أدوات التحرير', 'explore': 'استكشف', 'managers': 'المدربون', 'tactics': 'خطط تاريخية', 'tools': 'الأدوات', 'lineups': 'إنشاء التشكيلات', 'calculator': 'حاسبة التقييم', 'games': 'الألعاب', 'guides': 'الأدلة'},
}
NAV = [('/spider-patch/', 'Spider Patch'),
       ('explore', [('explore', [('/spider-patch-db/', 'Spider Patch DB'), ('/managers/', 'managers'), ('/tactics/', 'tactics')])]),
       ('tools', [('tools', [('/tools/football-lineup-builder/', 'lineups'), ('/tools/scouting-master-league/', 'Scouting Master League'), ('/tools/pes-2018-rating-calculator/', 'calculator')]),
                  ('editors', [('/editors/miniface-studio/', 'Miniface Studio'), ('/editors/kit-color-studio/', 'Kit Color Studio'), ('/editors/soundtrack-maker/', 'Soundtrack Maker')])]),
       ('/games/', 'games'), ('/guides/', 'guides')]
ICONOS = {'search': 'M17 17l5 5M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0', 'account': 'M20 21a8 7 0 0 0-16 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
          'menu': 'M3 6h18M3 12h18M3 18h18', 'x': 'M5 5l14 14M5 19L19 5', 'down': 'M6 9l6 6 6-6'}
LOGO = '/assets/images/portada/logo-96.webp'


def icono(n):
    return (f'<svg aria-hidden="true" class="site-icon site-icon-{n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
            f'stroke-linecap="round" stroke-linejoin="round"><path d="{ICONOS[n]}"/></svg>')


def cabecera(lang, ruta='/'):
    """Cabecera completa de una página. `ruta`: la de la página en español, para marcar la sección activa."""
    t, pre = NAV_TEXT[lang], '' if lang == 'es' else f'/{lang}'

    def link(href, k):
        activa = ruta.startswith(href)
        return (f'<a href="{pre}{href}" class="header-nav-link{" active" if activa else ""}"{" aria-current=" + chr(34) + "page" + chr(34) if activa else ""}>'
                f'{html.escape(t.get(k, k))}</a>')

    def grupo(clave, columnas):
        activo = any(ruta.startswith(h) for _, ls in columnas for h, _ in ls)
        return (f'<details class="site-nav-group" data-nav-group="{clave}"><summary{" class=" + chr(34) + "active" + chr(34) if activo else ""}>{html.escape(t[clave])}{icono("down")}</summary>'
                f'<div class="site-nav-panel{" site-nav-columns" if len(columnas) > 1 else ""}">'
                + ''.join(f'<div class="site-nav-column"><small>{html.escape(t[n])}</small>{"".join(link(h, k) for h, k in ls)}</div>' for n, ls in columnas) + '</div></details>')
    nav = ''.join(link(a, b) if isinstance(b, str) else grupo(a, b) for a, b in NAV)
    return (f'<header id="header" class="site-header-v2"><a href="{pre}/" class="header-logo-link" aria-label="{t["home"]}">'
            f'<img class="logo" src="{LOGO}" alt="" width="47" height="47"><span class="header-title"><bdi>LAqP</bdi></span></a>'
            f'<nav class="header-nav" id="site-main-nav" aria-label="{t["menu"]}" data-nav-static>{nav}'
            f'<div class="site-nav-mobile"><a class="header-nav-link site-account-fallback" href="{pre}/account/">{t["account"]}</a></div></nav>'
            f'<button type="button" class="site-search-button" aria-label="{t["search"]}" aria-haspopup="dialog">{icono("search")}</button>'
            f'<a class="site-account-pill" href="{pre}/account/">{icono("account")}<span>{t["account"]}</span></a>'
            f'<button type="button" class="header-menu-toggle" aria-label="{t["open"]}" aria-controls="site-main-nav" aria-expanded="false">{icono("menu")}{icono("x")}</button></header>')


def cabecera_minima(lang):
    """La misma cabecera para las fichas de jugador (más de 50.000): marca y secciones; js/site.js completa el menú."""
    t, pre = NAV_TEXT[lang], '' if lang == 'es' else f'/{lang}'
    enlaces = (('/spider-patch/', 'Spider Patch'), ('/spider-patch-db/', 'Spider Patch DB'), ('/managers/', t['managers']),
               ('/tools/football-lineup-builder/', t['lineups']), ('/games/', t['games']), ('/guides/', t['guides']))
    nav = ''.join(f'<a href="{pre}{href}" class="header-nav-link">{html.escape(texto)}</a>' for href, texto in enlaces)
    return (f'<header id="header" class="site-header-v2"><a href="{pre}/" class="header-logo-link" aria-label="{t["home"]}">'
            f'<img class="logo" src="{LOGO}" alt="" width="47" height="47"><span class="header-title"><bdi>LAqP</bdi></span></a>'
            f'<nav class="header-nav" id="site-main-nav" aria-label="{t["menu"]}" data-nav-min>{nav}</nav></header>')


# Pie único del sitio: Herramientas/Recursos/Sitio/pie.json. Todos los generadores llaman a pie() o poner_pie(); js/site.js
# lleva el mismo HTML (sincronizar_pie) y lo coloca en las páginas que no lo traen escrito (Spider Patch DB, 404).
PIE = json.loads((ROOT / 'Herramientas/Recursos/Sitio/pie.json').read_text('utf-8'))
PIE_RE = re.compile(r'\s*<footer class="[^"]*site-footer.*?</footer>|\s*<div class="[^"]*" data-laqp-support-slot></div>', re.S)
CABECERA_RE = re.compile(r'<header id="header".*?</header>', re.S)
NAV_CSS = '/css/site-navigation.css?v=20261222'  # js/site.js (NAV_CSS) usa la misma
SIN_FRANJA = '/support/'  # la página de apoyo no se invita a sí misma


def pie(lang, ruta='{RUTA}'):
    """Franja de apoyo + pie en el idioma de la página. `ruta`: la de la página en español («/games/»)."""
    t = {k: html.escape(v) for k, v in PIE['textos'][lang].items()}
    pre = '' if lang == 'es' else f'/{lang}'
    apoyo = (f'<section class="laqp-support-strip" id="apoyar-laqp" aria-labelledby="laqp-support-strip-title"><div class="laqp-support-strip-copy">'
             f'<h2 class="laqp-support-strip-title" id="laqp-support-strip-title">{t["apoyo_titulo"]} <span aria-hidden="true">❤️</span></h2>'
             f'<p class="laqp-support-strip-body">{t["apoyo_texto"]}</p></div>'
             f'<a class="laqp-support-strip-cta" href="{pre}/support/">{t["apoyo_boton"]}</a></section>') if ruta != SIN_FRANJA else ''
    redes = ''.join(f'<a href="{url}" target="_blank" rel="noopener noreferrer">{n}</a>' for n, url in PIE['redes'])
    enlaces = ''.join(f'<a href="{pre}{url}">{t[k]}</a>' for k, url in PIE['enlaces'])
    idiomas = ''.join(f'<a href="{"" if l == "es" else "/" + l}{ruta}" hreflang="{l}" lang="{l}" data-laqp-language="{l}"{" aria-current=" + chr(34) + "true" + chr(34) if l == lang else ""}>{n}</a>'
                      for l, n in PIE['idiomas'].items())
    return (f'<footer class="site-footer" id="site-footer">{apoyo}<div class="site-footer-inner">'
            f'<a class="site-footer-brand" href="{pre}/" aria-label="{t["inicio"]}"><img src="{LOGO}" alt="" width="40" height="40" loading="lazy"><bdi>LAqP</bdi></a>'
            f'<nav class="site-footer-links" aria-label="{t["sitio"]}">{enlaces}</nav>'
            f'<nav class="site-footer-social" aria-label="{t["redes"]}">{redes}</nav>'
            f'<nav class="site-footer-languages" aria-label="{t["idioma"]}">{idiomas}</nav></div></footer>')


# No hay migas de pan. Las fichas de una sección llevan un botón para volver a ella, en el lugar que marca la página con
# <a class="laqp-back"></a>; el texto y el destino los pone vestir() en el idioma de la página. El resto usa la cabecera.
VOLVER = {'/guides/': 'guides', '/tactics/': 'tactics', '/managers/': 'managers'}
VOLVER_A = {'es': 'Volver a {}', 'en': 'Back to {}', 'pt': 'Voltar para {}', 'it': 'Torna a {}', 'ar': 'العودة إلى {}'}
VOLVER_RE = re.compile(r'<a class="laqp-back"[^>]*>.*?</a>')


def volver(lang, ruta):
    seccion = '/' + ruta.strip('/').split('/')[0] + '/'
    if ruta == seccion or seccion not in VOLVER:
        return ''
    texto = VOLVER_A[lang].format(NAV_TEXT[lang][VOLVER[seccion]])
    return f'<a class="laqp-back" href="{localized(seccion, lang)}">{html.escape(texto)}</a>'


def vestir(src, lang, ruta):
    """Cabecera, pie, estilos comunes e icono de cualquier página. Es lo último que hace cada generador."""
    src = CABECERA_RE.sub(lambda m: cabecera(lang, ruta), src, count=1)
    src = VOLVER_RE.sub(lambda m: volver(lang, ruta), src, count=1)
    src = PIE_RE.sub('', src)
    # El pie va después del contenido y antes de los scripts y diálogos finales.
    fin = src.rindex('</main>') + len('</main>')
    contenedor = re.match(r'\s*</div><!-- /layout -->', src[fin:])
    fin += contenedor.end() if contenedor else 0
    src = src[:fin] + '\n' + pie(lang, ruta) + src[fin:]
    src = re.sub(r'\s*<link rel="stylesheet" href="/css/site-navigation\.css[^>]*>', '', src)
    hojas = list(re.finditer(r'<link rel="stylesheet"[^>]*>', src[:src.index('</head>')]))
    pos = hojas[-1].end() if hojas else src.index('</head>')
    src = src[:pos] + f'\n<link rel="stylesheet" href="{NAV_CSS}" data-site-navigation>' + src[pos:]
    return re.sub(r'<link rel="icon"[^>]*href="/?img/logo\.webp"[^>]*>', f'<link rel="icon" href="{LOGO}" type="image/webp">', src)


SITE_JS_PIE = re.compile(r'(/\* pie:inicio.*?\*/\n).*?(\n/\* pie:fin \*/)', re.S)


def sincronizar_pie(src):
    datos = json.dumps({l: pie(l) for l in LANGS}, ensure_ascii=False, separators=(',', ':'))
    return SITE_JS_PIE.sub(lambda m: m[1] + 'const LAQP_FOOTER_HTML = ' + datos + ';' + m[2], src)


def redirect_page(target, script=''):
    url = html.escape(target, quote=True)
    go = script or ("var t=new URL(%s,location.origin);t.search=location.search;"
                    "if(location.hash)t.hash=location.hash;location.replace(t.href);" % json.dumps(target))
    return ('<!DOCTYPE html>\n<html lang="es"><head><meta charset="utf-8"><title>LAqP.website</title>\n'
            f'<link rel="canonical" href="{SITE}{html.escape(target.split("#")[0], quote=True)}">\n'
            f"<script>document.documentElement.dataset.analyticsRedirect='true';{go}</script>\n"
            f'<meta http-equiv="refresh" content="0; url={url}">\n'
            f'</head><body><p>Esta página se mudó: <a href="{url}">{html.escape(target)}</a></p></body></html>\n')


def redirects():
    out = {}
    def add(old, new, script=''):
        out[old.strip('/') + ('' if old.endswith('.html') else '/index.html')] = redirect_page(new, script)
    for page in ROUTES['paginas'].values():
        for old in page['antes']:
            add(old, page['ruta'])
    ids = {slug: guide_route(slug) for slug in ROUTES['guias']}
    add('/articulo.html', '/guides/', "var r=%s,q=new URLSearchParams(location.search),i=q.get('id');q.delete('id');q=q.toString();"
        "location.replace((r[i]||'/guides/')+(q?'?'+q:'')+location.hash);" % json.dumps(ids))
    for old, new in ids.items():
        add(f'/guia/{old}/', new)
    add('/guia/', '/guides/')
    for directory in sorted((ROOT / 'managers').glob('*/index.html')):
        slug = directory.parent.name
        old = next((d.name for d in (ROOT / 'database/DTs').iterdir() if d.is_dir() and d.name.replace(' ', '-') == slug), slug)
        add(f'/database/DTs/{old}/', f'/managers/{slug}/')
    for old, new in ROUTES['otras_redirecciones'].items():
        add(old, new)
    return out


def page_files():
    """Rutas indexables con su archivo; las localizadas se detectan por existencia."""
    keys = [p['ruta'] for p in ROUTES['paginas'].values() if not p.get('noindex')]
    keys += [f'/tactics/{d.parent.name}/' for d in sorted((ROOT / 'tactics').glob('*/index.html'))]
    keys += [f'/managers/{d.parent.name}/' for d in sorted((ROOT / 'managers').glob('*/index.html'))]
    keys += [f'/guides/{d.parent.name}/' for d in sorted((ROOT / 'guides').glob('*/index.html'))]
    keys += ['/', '/support/']
    return keys


def sitemap():
    old = {}
    path = ROOT / 'sitemap.xml'
    if path.exists():
        old = dict(re.findall(r'<loc>([^<]+)</loc>\s*<lastmod>([^<]+)</lastmod>', path.read_text('utf-8')))
    rows = []
    for route in sorted(dict.fromkeys(page_files())):
        langs = [l for l in LANGS if (ROOT / localized(route, l).strip('/') / 'index.html').is_file()]
        for lang in langs:
            file = ROOT / localized(route, lang).strip('/') / 'index.html'
            text = file.read_text('utf-8')
            if re.search(r'name="robots" content="[^"]*noindex', text):
                continue
            url = SITE + localized(route, lang)
            alt = ''.join(f'<xhtml:link rel="alternate" hreflang="{l}" href="{SITE}{localized(route, l)}"/>' for l in langs)
            alt += f'<xhtml:link rel="alternate" hreflang="x-default" href="{SITE}{route}"/>'
            date = re.search(r'"dateModified":\s*"(\d{4}-\d\d-\d\d)', text)
            date = date[1] if date else old.get(url) or ROUTES['actualizado']
            rows.append(f'  <url><loc>{url}</loc><lastmod>{date}</lastmod>{alt if len(langs) > 1 else ""}</url>')
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
            'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + '\n'.join(rows) + '\n</urlset>\n')


def main():
    crudo = (ROOT / 'js/site.js').read_bytes().decode('utf-8')
    files = {**redirects(), 'sitemap.xml': sitemap(), 'js/site.js': sincronizar_pie(crudo.replace('\r\n', '\n'))}
    changed = [n for n, t in files.items() if not (ROOT / n).is_file() or (ROOT / n).read_text('utf-8') != t]
    if '--check' in sys.argv:
        print('\n'.join(changed) or 'Rutas al día')
        return int(bool(changed))
    for name in changed:
        target = ROOT / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(files[name], 'utf-8', newline='\n')
    print(f'Rutas: {len(files) - 2} redirecciones y sitemap · {len(changed)} archivos actualizados')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
