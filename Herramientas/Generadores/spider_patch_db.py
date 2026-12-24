"""Spider Patch DB: rutas públicas, idiomas, datos livianos y redirecciones.

Las fichas se generan una sola vez en español con las plantillas existentes y
este módulo produce las versiones /en/, /pt/, /it/ y /ar/ de cada página:
traduce los textos marcados con data-i18n, ajusta lang/dir, enlaces internos,
canonical, hreflang y metadatos SEO. Las URLs antiguas (/player/, /team/,
/league/, /database.html y /database/<vista>/) quedan como redirecciones.
"""
from __future__ import annotations

import html
import json
import re
import subprocess
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

from externo import salidas
from rutas import CABECERA_RE, NAV_CSS, cabecera, cabecera_minima, localizar_enlaces

SITE_URL = "https://laqp.website"
ROOT = "spider-patch-db"
LANGUAGES = ("es", "en", "pt", "it", "ar")
SCRIPT_TAG = '<script src="js/spider-patch-db-i18n.js?v=20261218d"></script>'
DATA_DIR = Path("database") / "spdb"
ASSET_VERSION = "20261222"
NAMES = Path(__file__).resolve().parents[1] / "Recursos/Paginas/nombres.json"


@lru_cache
def _names(lang: str) -> dict[str, str]:
    """Países, ligas de selecciones y textos fijos de la ficha que no llevan data-i18n."""
    column = LANGUAGES.index(lang)
    return {row[0]: row[column] for row in json.loads(NAMES.read_text("utf-8"))}


@lru_cache
def interface_phrases(lang: str):
    """Un nombre se reemplaza sólo como texto o atributo completo, nunca dentro de otro; «Escudo de {0}» y similares, en alt."""
    names = _names(lang)
    exact = "|".join(re.escape(name) for name in names if "{0}" not in name)
    return (re.compile(rf'(?<=[>"])(?:{exact})(?=[<"])'),
            [(re.compile('alt="' + name.replace("{0}", '([^"]*)') + '"'), value) for name, value in names.items() if "{0}" in name])

VIEW_SEGMENTS = {"players": "players", "teams": "teams", "leagues": "competitions"}


def localized_path(path: str, lang: str) -> str:
    """'/spider-patch-db/x/' -> '/en/spider-patch-db/x/' (español en la raíz)."""
    path = "/" + path.lstrip("/")
    return path if lang == "es" else f"/{lang}{path}"


def hub_path() -> str:
    return f"/{ROOT}/"


def view_path(view: str) -> str:
    return f"/{ROOT}/{VIEW_SEGMENTS[view]}/"


# ---------------------------------------------------------------------------
# Rutas
# ---------------------------------------------------------------------------

def primary_teams(data, team_paths: dict[str, str]) -> dict[str, str]:
    """Equipo principal de cada jugador: su primer club publicado, si no la selección."""
    primary: dict[str, str] = {}
    national: dict[str, str] = {}
    for team_id in data.rosters:
        if team_id not in team_paths:
            continue
        is_national = data.team_by_id.get(team_id, {}).get("Type") == "2"
        for entry in data.rosters.get(team_id, []):
            pid = entry.player.get("Id", "")
            if not pid:
                continue
            if is_national:
                national.setdefault(pid, team_id)
            else:
                primary.setdefault(pid, team_id)
    for pid, team_id in national.items():
        primary.setdefault(pid, team_id)
    return primary


def build_paths(data, slugify, league_key):
    league_paths = {
        league_key(league): f"/{ROOT}/competitions/{slugify(league['league_name'], 'competicion')}-{quote(league['league_id'])}/"
        for league in data.leagues
    }
    team_paths = {
        team_id: f"/{ROOT}/teams/{slugify(team['Name'], 'equipo')}-{quote(team_id)}/"
        for team_id, team in data.team_by_id.items()
        if team_id in data.team_leagues and team.get("Name", "").strip() not in {"", "-"}
    }
    unique: dict[str, str] = {}
    player_paths: dict[tuple[str, str], str] = {}
    for team_id in data.rosters:
        if team_id not in team_paths:
            continue
        for entry in data.rosters.get(team_id, []):
            pid = entry.player.get("Id", "")
            if not pid:
                continue
            if pid not in unique:
                name = entry.player.get("Name") or f"Jugador {pid}"
                unique[pid] = f"/{ROOT}/players/{slugify(name, 'jugador')}-{quote(pid)}/"
            player_paths[(team_id, pid)] = unique[pid]
    return league_paths, team_paths, player_paths, primary_teams(data, team_paths)


# ---------------------------------------------------------------------------
# Catálogo de traducciones (el mismo que usa el navegador)
# ---------------------------------------------------------------------------

def load_catalog(project_root: Path, issues=None) -> dict:
    """Lee mensajes y mapas de i18n.js mediante Node; usa la última copia si Node falta."""
    cache = salidas(project_root) / "spider-patch-db" / "i18n-catalog.json"
    script = Path(__file__).with_name("i18n_catalog.cjs")
    try:
        completed = subprocess.run(
            ["node", str(script), str(project_root)], capture_output=True, check=True, timeout=120,
        )
        catalog = json.loads(completed.stdout.decode("utf-8"))
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(catalog, ensure_ascii=False), encoding="utf-8")
        return catalog
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError) as error:
        if cache.is_file():
            if issues:
                issues.warning(f"Spider Patch DB: no se pudo leer i18n con Node ({error}); se usa {cache}.")
            return json.loads(cache.read_text(encoding="utf-8"))
        raise


class Translator:
    def __init__(self, catalog: dict, lang: str) -> None:
        self.lang = lang
        self.messages = catalog["messages"]
        self.maps = catalog["maps"]

    def t(self, key: str, params: dict | None = None, fallback: str | None = None) -> str:
        raw = self.messages.get(self.lang, {}).get(key) or self.messages.get("es", {}).get(key)
        if not raw:
            return fallback if fallback is not None else key
        for name, value in (params or {}).items():
            raw = raw.replace("{" + name + "}", str(value))
        return raw

    def lookup(self, group: str, key: str, fallback: str) -> str:
        table = self.maps.get(group, {}).get(self.lang)
        if isinstance(table, dict) and table.get(key):
            return table[key]
        return fallback


# ---------------------------------------------------------------------------
# Localización de HTML
# ---------------------------------------------------------------------------

_TEXT_RE = re.compile(r'(<([a-zA-Z][a-zA-Z0-9]*)\b([^<>]*?)\bdata-i18n="([^"]+)"([^<>]*)>)([^<]*)(</\2>)')
_MAP_RE = re.compile(r'(<([a-zA-Z][a-zA-Z0-9]*)\b[^<>]*?\bdata-i18n-map="([^"]+)"[^<>]*?\bdata-i18n-key="([^"]*)"[^<>]*>)([^<]*)(</\2>)')
_ATTR_RE = {
    attr: re.compile(r'<[a-zA-Z][^<>]*\bdata-i18n-' + attr + r'="([^"]+)"[^<>]*>')
    for attr in ("placeholder", "title", "alt", "aria-label")
}
_PARAMS_RE = re.compile(r"""data-i18n-params=(?:'([^']*)'|"([^"]*)")""")


def _params(tag: str) -> dict:
    match = _PARAMS_RE.search(tag)
    if not match:
        return {}
    try:
        return json.loads(html.unescape(match.group(1) or match.group(2) or "{}"))
    except json.JSONDecodeError:
        return {}


def translate_markup(content: str, tr: Translator) -> str:
    def text(match: re.Match) -> str:
        opening = match.group(1)
        value = tr.t(match.group(4), _params(opening), fallback=html.unescape(match.group(6)))
        return opening + html.escape(value, quote=False) + match.group(7)

    def mapped(match: re.Match) -> str:
        value = tr.lookup(match.group(3), html.unescape(match.group(4)), html.unescape(match.group(5)))
        return match.group(1) + html.escape(value, quote=False) + match.group(6)

    content = _TEXT_RE.sub(text, content)
    content = _MAP_RE.sub(mapped, content)
    for attr, pattern in _ATTR_RE.items():
        def attribute(match: re.Match, attr=attr) -> str:
            tag = match.group(0)
            value = html.escape(tr.t(match.group(1), _params(tag)), quote=True)
            target = attr
            if re.search(r'\s' + re.escape(target) + r'="[^"]*"', tag):
                return re.sub(r'(\s' + re.escape(target) + r'=")[^"]*(")', lambda m: m.group(1) + value + m.group(2), tag, count=1)
            return tag[:-1].rstrip("/") + f' {target}="{value}">'
        content = pattern.sub(attribute, content)
    return content


def _set_meta(content: str, selector: str, value: str) -> str:
    escaped = html.escape(value, quote=True)
    pattern = re.compile(r'(<meta\s+' + selector + r'\s+content=")[^"]*(")')
    return pattern.sub(lambda m: m.group(1) + escaped + m.group(2), content)


PLAYER_JS = Path(__file__).resolve().parents[2] / "js/player.js"


@lru_cache
def look_columns() -> tuple[str, ...]:
    """Columnas de apariencia, en el orden en que js/player.js las vuelve a leer (LOOK_COLS)."""
    return tuple(re.search(r"const LOOK_COLS = '([^']+)'", PLAYER_JS.read_text("utf-8"))[1].split(";"))


def look_data(row: dict) -> str:
    """Apariencia de la ficha: sólo los valores, una vez. Los nombres y el diseño los pone js/player.js."""
    if not row:
        return ""
    if set(row) != set(look_columns()):
        raise ValueError("Las columnas de apariencia no coinciden con LOOK_COLS de js/player.js")
    values = [str(row[column]) for column in look_columns()]
    if any(re.search(r"[;<\r\n]", value) for value in values):
        raise ValueError(f"Apariencia con separadores: {row.get('Id')}")
    return '<script id="spdb-look" type="text/plain">' + ";".join(values) + "</script>"


def slim(content: str, lang: str) -> str:
    """Quita lo repetido en todas las fichas sin cambiar lo que se ve: el texto ya está en el idioma de la página."""
    content = CABECERA_RE.sub(lambda m: cabecera_minima(lang), content, count=1)
    content = re.sub(r""" data-i18n(?:-[a-z]+)*=(?:"[^"]*"|'[^']*')""", "", content)
    # Un JSON dentro de un atributo va entre comillas simples: cada &quot; ocupa seis veces lo que una comilla.
    content = re.sub(r'="([^"\'<>]*&quot;[^"\'<>]*)"', lambda m: "='" + m[1].replace("&quot;", '"') + "'", content)
    return re.sub(r"\n\s+", "\n", re.sub(r">[ \t]*\n\s*<", "><", content))


def slim_player(content: str, lang: str) -> str:
    """Último paso de una ficha de jugador (más de 50.000 archivos).

    Los idiomas alternativos están en los sitemaps y Twitter toma título, texto e imagen de Open Graph.
    """
    content = re.sub(r'<link rel="alternate" hreflang="[^>]*>', "", content)
    content = re.sub(r'\s*<meta name="twitter:(?:title|description|image)"[^>]*>', "", content)
    content = re.sub(r'(<table class="static-stats-table">)(.*?)(</table>)',
                     lambda m: m[1] + re.sub(r'</?span>| scope="row"', "", m[2]) + m[3], content, flags=re.S)
    return slim(content, lang)


def localize_page(content: str, lang: str, path: str, catalog: dict, seo: dict | None) -> str:
    """Devuelve la página para `lang`; `path` es la ruta española canónica."""
    tr = Translator(catalog, lang)
    content = re.sub(r"<html\b[^>]*>", f'<html lang="{lang}" dir="{"rtl" if lang == "ar" else "ltr"}">', content, count=1)
    if lang != "es":
        # También dentro de data-i18n-params, que es de donde el navegador vuelve a armar la frase.
        content = re.sub(r"&quot;([^&]+)&quot;", lambda m: f"&quot;{_names(lang).get(m.group(1), m.group(1))}&quot;", content)
        content = translate_markup(content, tr)
        # Enlaces internos de la sección: absolutos, relativos a <base href="/"> y URLs completas.
        content = re.sub(r'(?<![\w/.-])/' + ROOT + r'/', f'/{lang}/{ROOT}/', content)
        content = re.sub(r'((?:href|content|src)=["\'])' + ROOT + r'/', rf'\g<1>{lang}/{ROOT}/', content)
        content = content.replace(f"{SITE_URL}/{ROOT}/", f"{SITE_URL}/{lang}/{ROOT}/")
    if seo:
        # Un parámetro {"map", "key", "fallback"} se traduce con los mapas (p. ej. posiciones).
        params = {name: tr.lookup(value["map"], value["key"], value["fallback"]) if isinstance(value, dict) else value
                  for name, value in (seo.get("params") or {}).items()}
        if lang != "es":
            names = _names(lang)
            params = {name: names.get(value, value) for name, value in params.items()}
        title = tr.t(seo["title"], params)
        description = tr.t(seo["description"], params)
        content = re.sub(r"<title>[^<]*</title>", lambda m: f"<title>{html.escape(title, quote=False)}</title>", content, count=1)
        content = _set_meta(content, 'name="description"', description)
        for selector in ('property="og:title"', 'name="twitter:title"'):
            content = _set_meta(content, selector, title)
        for selector in ('property="og:description"', 'name="twitter:description"'):
            content = _set_meta(content, selector, description)
    own = SITE_URL + localized_path(path, lang)
    content = re.sub(r'<link rel="canonical" href="[^"]*"\s*/?>', f'<link rel="canonical" href="{own}">', content, count=1)
    content = _set_meta(content, 'property="og:url"', own)
    content = re.sub(r'\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*">', "", content)
    alternates = "".join(
        f'<link rel="alternate" hreflang="{code}" href="{SITE_URL}{localized_path(path, code)}">' for code in LANGUAGES
    ) + f'<link rel="alternate" hreflang="x-default" href="{SITE_URL}{localized_path(path, "es")}">'
    content = content.replace(f'<link rel="canonical" href="{own}">', f'<link rel="canonical" href="{own}">{alternates}', 1)
    locale = {"es": "es_ES", "en": "en_US", "pt": "pt_BR", "it": "it_IT", "ar": "ar_AR"}[lang]
    if 'property="og:locale"' not in content:
        content = content.replace('<meta property="og:url"', f'<meta property="og:locale" content="{locale}"><meta property="og:url"', 1)
    # Scripts y estilos que cambiaron con Spider Patch DB: versión nueva para evitar cachés viejas.
    content = re.sub(r'((?:src|href)="/?(?:js/(?:i18n|site|app|player|league|team|club)\.js|css/(?:database-system|style)\.css))(?:\?v=[^"]*)?"',
                     rf'\g<1>?v={ASSET_VERSION}"', content)
    if SCRIPT_TAG not in content:
        content = re.sub(r'(<script src="js/i18n\.js[^"]*"></script>)', lambda m: m.group(1) + SCRIPT_TAG, content, count=1)
    if seo and "editor" in seo:
        content = content.replace("<!-- SPDB_EDITOR -->", look_data(seo["editor"]))
    if seo and seo["title"] in ("spdb.seo.playerTitle", "spdb.seo.teamTitle"):
        person = "name" in params
        entity = {"@context": "https://schema.org", "@type": "Person" if person else "SportsTeam",
                  "name": params["name" if person else "team"], "url": own}
        graph = json.dumps(entity, ensure_ascii=False).replace("<", r"\u003c")
        content = content.replace("</head>", f'<script type="application/ld+json" data-spdb-schema>{graph}</script></head>')
    # Cabecera única del sitio, ya armada: sin salto al cargar. El pie lo agrega js/site.js (son más de 60.000 páginas).
    content = CABECERA_RE.sub(lambda m: cabecera(lang, "/" + path.lstrip("/")), content, count=1)
    if NAV_CSS not in content:
        content = content.replace("</head>", f'<link rel="stylesheet" href="{NAV_CSS}" data-site-navigation></head>', 1)
    content = localizar_enlaces(content, lang)
    if lang != "es":
        exact, patterns = interface_phrases(lang)
        content = exact.sub(lambda m: _names(lang)[m.group(0)], content)
        for pattern, translated in patterns:
            content = pattern.sub(lambda m: f'alt="{translated.replace("{0}", _names(lang).get(m.group(1), m.group(1)))}"', content)
    if seo and "editor" in seo:
        return slim_player(content, lang)
    if seo and seo["title"] == "spdb.seo.teamTitle":
        # El español sale de la plantilla: se fija con el mismo catálogo que usaba el navegador.
        return slim(content if lang != "es" else translate_markup(content, tr), lang)
    return content


@dataclass
class SpdbWriter:
    """Escribe cada página en los cinco idiomas mediante el registrador del generador."""
    output_root: Path
    catalog: dict
    record_write: object
    pages: list[str] = field(default_factory=list)

    def target(self, path: str, lang: str) -> Path:
        relative = localized_path(path, lang).strip("/")
        # Las rutas salen de slugify (sin '..' ni separadores raros); se valida sin tocar el disco.
        if ".." in relative.split("/") or "\\" in relative:
            raise ValueError(f"Ruta fuera de la salida: {path}")
        return self.output_root / relative / "index.html"

    def write(self, path: str, content: str, seo: dict | None = None) -> bool:
        ok = True
        for lang in LANGUAGES:
            ok = self.record_write(self.target(path, lang), localize_page(content, lang, path, self.catalog, seo)) and ok
        self.pages.append(path)
        return ok


# ---------------------------------------------------------------------------
# Datos livianos para las páginas (los CSV completos siguen intactos)
# ---------------------------------------------------------------------------

def _filter_lines(path: Path, keep_ids: set[str], columns: tuple[str, ...] | None = None) -> tuple[str, int]:
    """Filtra filas por Id conservando el formato del exportador (';', sin comillas)."""
    lines = path.read_text(encoding="utf-8-sig").replace("\r\n", "\n").split("\n")
    header = lines[0].split(";")
    indexes = [header.index(column) for column in columns] if columns else None
    out = [";".join(columns) if columns else lines[0]]
    for line in lines[1:]:
        if not line.strip():
            continue
        first = line.split(";", 1)[0].strip()
        if first not in keep_ids:
            continue
        if indexes is not None:
            values = line.split(";")
            line = ";".join(values[i] if i < len(values) else "" for i in indexes)
        out.append(line)
    return "\n".join(out) + "\n", len(out) - 1


def write_data_shards(project_root: Path, output_root: Path, data, team_paths, record_write) -> dict[str, int]:
    """Jugadores, apariencias y nombres originales solo de los planteles publicados.

    Los CSV completos de database/ no se tocan: otras herramientas (alineaciones,
    Draft, minijuegos) los siguen leyendo.
    """
    published = {entry.player.get("Id", "") for tid in team_paths for entry in data.rosters.get(tid, [])}
    published.discard("")
    database = project_root / "database"
    counts: dict[str, int] = {}
    text, counts["players"] = _filter_lines(database / "All players exported.csv", published)
    record_write(output_root / DATA_DIR / "players.csv", text)
    appearance_path = database / "All appeaarances exported.csv"
    text, counts["appearances"] = _filter_lines(appearance_path, published)
    record_write(output_root / DATA_DIR / "appearances.csv", text)
    face_ids = set()
    for line in text.split("\n")[1:]:
        values = line.split(";")
        if len(values) > 1:
            face_ids.add(values[0])
    header = appearance_path.read_text(encoding="utf-8-sig").split("\n", 1)[0].strip().split(";")
    if "Id_Face" in header:
        position = header.index("Id_Face")
        face_ids = {line.split(";")[position] for line in text.split("\n")[1:] if len(line.split(";")) > position}
    face_ids -= {"", "0"}
    # Jugadores cuya cara es la de otro (Id_Face != 0): lo usan los listados para el ícono de procedencia.
    copies = sorted((pid, source) for pid, source in getattr(data, "copied_face_ids", {}).items() if pid in published)
    record_write(output_root / DATA_DIR / "face_copies.csv",
                 "Id;Id_Face\n" + "".join(f"{pid};{source}\n" for pid, source in copies))
    counts["face_copies"] = len(copies)
    original = database / "players_original.csv"
    if original.is_file():
        text, counts["original_names"] = _filter_lines(original, published | face_ids, ("Id", "Name"))
        record_write(output_root / DATA_DIR / "players_original.csv", text)
    return counts


# ---------------------------------------------------------------------------
# Redirecciones permanentes (GitHub Pages: página mínima con canonical y refresh)
# ---------------------------------------------------------------------------

def redirect_page(target: str, *, query_script: str = "") -> str:
    url = SITE_URL + target
    script = query_script or f"location.replace({json.dumps(target)}+location.search+location.hash);"
    return (
        '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">'
        f'<title>Spider Patch DB</title><link rel="canonical" href="{url}">'
        '<meta name="robots" content="noindex,follow">'
        f'<meta http-equiv="refresh" content="0; url={html.escape(target, quote=True)}">'
        f'<script>{script}</script></head><body>'
        f'<p>Esta página se mudó a <a href="{html.escape(target, quote=True)}">Spider Patch DB</a>.</p>'
        '</body></html>\n'
    )


_ID_META = {
    "player": re.compile(r'<meta name="laqp-player-id" content="([^"]+)">'),
    "team": re.compile(r'<meta name="laqp-team-id" content="([^"]+)">'),
    "league": re.compile(r'<meta name="laqp-league-id" content="([^"]+)">'),
}


def _legacy_id(directory: Path, kind: str) -> str:
    match = re.search(r"-(\d+)$", directory.name)
    if match:
        return match.group(1)
    page = directory / "index.html"
    if page.is_file():
        found = _ID_META[kind].search(page.read_text(encoding="utf-8", errors="ignore")[:4000])
        if found:
            return found.group(1)
    return ""


def write_legacy_redirects(output_root: Path, player_by_id: dict[str, str], team_paths: dict[str, str],
                           league_by_id: dict[str, str], record_write) -> dict[str, int]:
    """Convierte cada ficha antigua en redirección a su URL nueva (o al listado)."""
    counts = {"player": 0, "team": 0, "league": 0, "other": 0}
    targets = {
        "player": (player_by_id, view_path("players")),
        "team": (team_paths, view_path("teams")),
        "league": (league_by_id, view_path("leagues")),
    }
    for kind, (paths, fallback) in targets.items():
        root = output_root / kind
        if not root.is_dir():
            continue
        pages = sorted(root.rglob("index.html"))
        for page in pages:
            directory = page.parent
            item_id = _legacy_id(directory, kind)
            target = paths.get(item_id, fallback)
            if record_write(page, redirect_page(target), alias=True):
                counts[kind] += 1
    view_script = (
        "var q=new URLSearchParams(location.search),v=q.get('view');q.delete('view');var QS=(q+='')?'?'+q:'';"
        "var m={players:'players/',teams:'teams/',leagues:'competitions/',league:'competitions/'};"
        f"location.replace('/{ROOT}/'+(m[v]||'')+QS+location.hash);"
    )
    stubs = {
        Path("database.html"): redirect_page(hub_path(), query_script=view_script),
        Path("database") / "players" / "index.html": redirect_page(view_path("players")),
        Path("database") / "teams" / "index.html": redirect_page(view_path("teams")),
        Path("database") / "leagues" / "index.html": redirect_page(view_path("leagues")),
    }
    lookup = (
        "var q=new URLSearchParams(location.search),id=q.get('id')||'';q.delete('id');var QS=(q+='')?'?'+q:'';"
        "fetch('/database/spdb/routes.json').then(function(r){return r.json()}).then(function(m){"
        "location.replace((m[KIND][id]||FALLBACK)+QS+location.hash)}).catch(function(){location.replace(FALLBACK+QS)});"
    )
    for name, kind, fallback in (("player.html", "players", view_path("players")),
                                 ("team.html", "teams", view_path("teams")),
                                 ("league.html", "competitions", view_path("leagues"))):
        script = lookup.replace("KIND", json.dumps(kind)).replace("FALLBACK", json.dumps(fallback))
        stubs[Path(name)] = redirect_page(fallback, query_script=script).replace(
            '<meta http-equiv="refresh" content="0; url=' + fallback + '">', "")
    for relative, content in stubs.items():
        if record_write(output_root / relative, content, alias=True):
            counts["other"] += 1
    return counts


def write_routes(output_root: Path, player_by_id, team_paths, league_by_id, record_write) -> None:
    """Mapa id -> URL para redirigir las URLs antiguas con parámetros (?id=)."""
    routes = {"players": player_by_id, "teams": team_paths, "competitions": league_by_id}
    record_write(output_root / DATA_DIR / "routes.json", json.dumps(routes, ensure_ascii=False, separators=(",", ":")))


# ---------------------------------------------------------------------------
# Sitemaps por idioma con hreflang
# ---------------------------------------------------------------------------

def sitemap_xml(paths: list[str]) -> str:
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
    for path in paths:
        alternates = "".join(
            f'<xhtml:link rel="alternate" hreflang="{code}" href="{SITE_URL}{localized_path(path, code)}"/>' for code in LANGUAGES
        ) + f'<xhtml:link rel="alternate" hreflang="x-default" href="{SITE_URL}{path}"/>'
        for lang in LANGUAGES:
            lines.append(f"<url><loc>{SITE_URL}{html.escape(localized_path(path, lang))}</loc>{alternates}</url>")
    lines.append("</urlset>")
    return "\n".join(lines) + "\n"


def write_sitemaps(output_root: Path, section_paths: list[str], player_paths: list[str], record_write) -> list[str]:
    """sitemap-spider-patch-db.xml (portada, listados, equipos, competiciones) y jugadores en bloques."""
    names = []
    record_write(output_root / "sitemap-spider-patch-db.xml", sitemap_xml(sorted(set(section_paths))))
    names.append("sitemap-spider-patch-db.xml")
    players = sorted(set(player_paths))
    # 5 URLs por jugador: bloques de 6.000 jugadores quedan por debajo de 50.000 URLs.
    chunk = 6000
    for index in range(0, max(len(players), 1), chunk):
        name = f"sitemap-spider-patch-db-players-{index // chunk + 1}.xml"
        record_write(output_root / name, sitemap_xml(players[index:index + chunk]))
        names.append(name)
    return names
