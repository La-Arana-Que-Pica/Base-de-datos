"""Genera las versiones en inglés, portugués, italiano y árabe de las páginas escritas a mano en español.

Fuentes (todo lo demás es generado):
  <ruta>/index.html                              página en español; se edita directamente
  Herramientas/Recursos/Paginas/paginas.json     páginas localizadas, su ruta y los JavaScript con textos visibles
  Herramientas/Recursos/Paginas/<clave>.json     filas [es, en, pt, it, ar]; comun.json (pie), interfaz.json (cuenta, comentarios, cookies) y nombres.json (países) valen para todas
Con "subpaginas": true ("solo" si la raíz es una redirección) la entrada incluye también cada carpeta de su ruta (clave/carpeta) y todas comparten <clave>.json.

Uso:  python Herramientas/Generadores/paginas_localizadas.py [clave…]   genera (todas si no se indica ninguna)
      … --check      informa textos sin traducir y archivos desactualizados, sin escribir (código 1 si hay)
Después ejecutar rutas.py, que incorpora las versiones nuevas al sitemap.
"""
from __future__ import annotations

import csv
import html
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from rutas import CABECERA_RE, PIE_RE, VOLVER_RE, localizar_enlaces, vestir  # noqa: E402
from textos_html import norm, plano, transformar  # noqa: E402
from textos_js import textos_js  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "Herramientas/Recursos/Paginas"
SITE = "https://laqp.website"
LANGS = ("es", "en", "pt", "it", "ar")
OG = {"es": "es_AR", "en": "en_US", "pt": "pt_BR", "it": "it_IT", "ar": "ar_AR"}


def cargar_paginas() -> dict:
    out = {}
    for clave, p in json.loads((DATA / "paginas.json").read_text("utf-8")).items():
        if p.get("subpaginas") != "solo":
            out[clave] = {**p, "textos": clave}
        if p.get("subpaginas"):
            for hija in sorted((ROOT / p["ruta"].strip("/")).glob("*/index.html")):
                nombre = hija.parent.name
                js = p.get("js_subpaginas", p.get("js", []))
                out[f"{clave}/{nombre}"] = {**p, "ruta": f'{p["ruta"]}{nombre}/', "textos": clave, "js": js}
    return out


PAGINAS = cargar_paginas()
RUTAS = {p["ruta"] for p in PAGINAS.values()}
COMUNES = ("comun", "interfaz", "nombres")  # pie, idiomas; cuenta, comentarios y cookies; ligas de selecciones y países: valen para todas
VERSION = "20261221d"  # js/page-i18n.js y js/i18n/pages/comun.*.js; js/site.js usa la misma
HUECO = re.compile(r"\{\w+\}")


def leer(path: Path) -> str:
    return path.read_text("utf-8").replace("\r\n", "\n")


def existe(ruta: str, lang: str) -> bool:
    return ruta in RUTAS or (ROOT / lang / ruta.strip("/") / "index.html").is_file()


def alternativas(ruta: str) -> str:
    filas = [f'<link rel="alternate" hreflang="{l}" href="{SITE}{"" if l == "es" else "/" + l}{ruta}">' for l in LANGS]
    return "\n  ".join(filas + [f'<link rel="alternate" hreflang="x-default" href="{SITE}{ruta}">'])


def preparar_es(src: str, ruta: str) -> str:
    """Atributos de idioma y hreflang de la página en español."""
    src = re.sub(r'<html lang="es"[^>]*>', '<html lang="es" dir="ltr" data-page-language="es" data-page-locales="es,en,pt,it,ar">', src, count=1)
    src = re.sub(r'\n?[ \t]*<link rel="alternate" hreflang="[^>]*>', "", src)
    src = re.sub(r'(<link rel="canonical"[^>]*>)', lambda m: m.group(1) + "\n  " + alternativas(ruta), src, count=1)
    return vestir(src, "es", ruta)


def filas_de(nombre: str) -> list[list[str]]:
    path = DATA / f"{nombre}.json"
    return json.loads(path.read_text("utf-8")) if path.exists() else []


def filas(clave: str) -> list[list[str]]:
    return [f for nombre in (*COMUNES, clave) for f in filas_de(nombre)]


def nombres_propios(fuentes: list[str]) -> set[str]:
    """Nombres que no se traducen, tomados de los datos: «patrón.csv:columna»."""
    out = set()
    for fuente in fuentes:
        patron, columna = fuente.rsplit(":", 1)
        for archivo in ROOT.glob(patron):
            with archivo.open(encoding="utf-8-sig", newline="") as f:
                out.update(norm(r[columna]) for r in csv.DictReader(f, delimiter=";") if r.get(columna))
    return out


def con_inicial(t: str) -> str:
    """«COSTA DE MARFIL» → «Costa de Marfil», como lo escribe toTitleCaseName() en js/app.js."""
    return " ".join(p if i and p in {"de", "del", "do", "da", "of", "the", "d'"} else "-".join(x[:1].upper() + x[1:] for x in p.split("-"))
                    for i, p in enumerate(t.lower().split()))


class Traductor:
    """Texto exacto, después patrones «{0}» y por último tramos separados por « · » (igual que js/page-i18n.js)."""

    def __init__(self, dic: dict[str, str], propios: set[str], lang: str):
        self.dic, self.propios, self.lang = dic, propios, lang
        self.palabras = {p for n in propios for p in n.split()}
        self.patrones = sorted(
            ((len(HUECO.sub("", k)), HUECO.findall(k), re.compile("([\\s\\S]*?)".join(map(re.escape, HUECO.split(k)))), v)
             for k, v in dic.items() if HUECO.search(k) and re.search(r"[^\W\d_]{2}", HUECO.sub("", k))), key=lambda p: -p[0])

    def es_nombre(self, t: str) -> bool:
        """«Messi», «De Napoli»: parte de un nombre propio de los datos."""
        return t not in self.dic and all(p in self.palabras for p in t.split())

    def __call__(self, t: str) -> str | None:
        if t in self.dic:
            return self.dic[t]
        if t in self.propios or not re.search(r"[^\W\d_]{2}", t):
            return t
        m = re.fullmatch(r"(.+) (\d{4}(?:-\d{2,4})?)", t)
        if m and m.group(1) in self.propios and m.group(1) not in self.dic:
            return t  # equipo o entrenador con su temporada
        for _, huecos, patron, destino in self.patrones:
            m = patron.fullmatch(t)
            if m:
                valores = {h: v if self.es_nombre(v) else self(v) for h, v in zip(huecos, m.groups())}
                if None not in valores.values():
                    return HUECO.sub(lambda h: valores[h.group(0)], destino)
        enlace = re.fullmatch(r"(<a [^>]*>)([^<]+)(</a>)", t)
        if enlace:
            texto = self(enlace.group(2))
            return texto and enlace.group(1) + texto + enlace.group(3)
        if " · " in t:
            partes = [self(p) for p in t.split(" · ")]
            if None not in partes:
                return " · ".join(f"\u2068{p}\u2069" if self.lang == "ar" else p for p in partes)
        if " - " in t and "<" not in t:  # «jugador - posición»
            partes = [self(p) for p in t.split(" - ")]
            if None not in partes:
                return " - ".join(partes)
        return None


def generar(clave: str, faltan: dict) -> dict[Path, str]:
    pagina = PAGINAS[clave]
    ruta = pagina["ruta"]
    origen = ROOT / ruta.strip("/") / "index.html"
    es = preparar_es(leer(origen), ruta)
    salida = {origen: es}
    textos_de = pagina["textos"]
    tabla = filas(textos_de)
    propios = nombres_propios(pagina.get("propios", []))
    js = {}
    for patron in pagina.get("js", []):
        for archivo in sorted(ROOT.glob(patron)):
            js.update(dict.fromkeys(textos_js(leer(archivo))))
    for i, lang in enumerate(LANGS[1:], 1):
        dic = {f[0]: f[i] for f in tabla if len(f) > 1}
        for f in tabla:
            dic.setdefault(f[0], f[0])  # fila de un solo texto: igual en todos los idiomas
        sin_marcas = {plano(k): plano(v) for k, v in dic.items()}

        buscar = Traductor(dic, propios, lang)
        buscar_plano = Traductor(sin_marcas, propios, lang)

        def tr(t):
            for texto, vuelta in ((t, str), (html.unescape(t), lambda v: html.escape(v, quote=False))):
                hecho = buscar(texto)
                if hecho is not None:
                    return vuelta(hecho)
            faltan.setdefault(textos_de, {})[t] = None
            return t

        def ld(valor):
            if isinstance(valor, dict):
                return {k: ld_campo(k, v) for k, v in valor.items()}
            return [ld(v) for v in valor] if isinstance(valor, list) else sin_marcas.get(norm(valor), valor) if isinstance(valor, str) else valor

        def ld_campo(k, v):
            if k in ("url", "item", "mainEntityOfPage", "target") and isinstance(v, str) and v.startswith(SITE):
                r = v[len(SITE):]
                base = r.split("#")[0].split("?")[0]
                return f"{SITE}/{lang}{r}" if existe(base, lang) or base == "/" else v
            if k == "inLanguage":
                return v if isinstance(v, list) else lang
            if k in ("name", "description", "text", "headline") and isinstance(v, str) and re.search(r"[^\W\d_]{2}", v):
                n = norm(plano(v))
                hecho = buscar_plano(n)
                if hecho is None:
                    faltan.setdefault(textos_de, {})["[JSON-LD] " + n] = None
                return v if hecho is None else hecho
            return ld(v)

        # La cabecera y el pie no se traducen: rutas.vestir() los escribe en el idioma de la página.
        # Lo mismo el botón de volver.
        cuerpo = PIE_RE.sub("", CABECERA_RE.sub("<!--CABECERA-->", es, count=1))
        cuerpo = VOLVER_RE.sub('<a class="laqp-back"></a>', cuerpo)
        cuerpo = re.sub(r'(<script type="application/ld\+json">)(.*?)(</script>)',
                        lambda m: m.group(1) + json.dumps(ld(json.loads(m.group(2))), ensure_ascii=False).replace("</", "<\\/") + m.group(3), cuerpo, flags=re.S)
        if pagina.get("sin_data_i18n"):  # evita que js/i18n.js escriba su texto encima del traducido
            cuerpo = re.sub(r' data-i18n(?:-[\w-]+)?="[^"]*"', "", cuerpo)
        cuerpo = transformar(cuerpo, tr).replace("<!--CABECERA-->", '<header id="header"></header>')
        cuerpo = localizar_enlaces(cuerpo, lang)
        direccion = "rtl" if lang == "ar" else "ltr"
        cuerpo = cuerpo.replace('<html lang="es" dir="ltr" data-page-language="es"', f'<html lang="{lang}" dir="{direccion}" data-page-language="{lang}"', 1)
        cuerpo = re.sub(r'<link rel="canonical"[^>]*>', f'<link rel="canonical" href="{SITE}/{lang}{ruta}">', cuerpo, count=1)
        cuerpo = cuerpo.replace(f'property="og:url" content="{SITE}{ruta}"', f'property="og:url" content="{SITE}/{lang}{ruta}"')
        cuerpo = re.sub(r'(property="og:locale" content=)"[^"]*"', rf'\1"{OG[lang]}"', cuerpo)
        if not pagina.get("sin_ejecucion"):  # el pie, la cabecera y los avisos los escribe el JavaScript común
            textos = {}
            for t in js:
                if t in dic:
                    if dic[t] != t:
                        textos[t] = dic[t]
                elif t not in pagina.get("ignorar_js", []):
                    faltan.setdefault(textos_de, {})["[JS] " + t] = None
            textos.update({f[0]: f[i] for f in filas_de(textos_de) if len(f) == 6 and f[i] != f[0]})
            comunes = {f[0]: f[i] for n in COMUNES for f in filas_de(n) if len(f) == 6 and f[i] != f[0]}
            comunes.update({con_inicial(f[0]): con_inicial(f[i]) for f in filas_de("nombres") if len(f) == 6 and f[0].isupper() and f[i] != f[0]})
            salida[ROOT / f"js/i18n/pages/comun.{lang}.js"] = "window.LAQP_COMMON_STRINGS=" + json.dumps(comunes, ensure_ascii=False, separators=(",", ":")) + ";\n"
            nombre = f"js/i18n/pages/{textos_de}.{lang}.js"
            salida[ROOT / nombre] = "window.LAQP_PAGE_STRINGS=" + json.dumps(textos, ensure_ascii=False, separators=(",", ":")) + ";\n"
            carga = f'<script src="/js/i18n/pages/comun.{lang}.js?v={VERSION}"></script>\n  <script src="/{nombre}?v={pagina["version"]}"></script>\n  <script src="/js/page-i18n.js?v={VERSION}"></script>\n  '
            primero = re.search(r'<script (?:defer |type="module" )?src="/js/(?!consent-mode)', cuerpo)
            cuerpo = cuerpo[:primero.start()] + carga + cuerpo[primero.start():]
        salida[ROOT / lang / ruta.strip("/") / "index.html"] = vestir(cuerpo, lang, ruta)
        if clave == "guides":  # el buscador de guías trabaja sobre el texto del idioma de la página
            indice = json.loads(leer(ROOT / "database/guides-search.json"))
            for doc in indice["documents"]:
                doc["url"] = f'/{lang}{doc["url"]}'
                for campo in ("title", "description", "category", "readTime"):
                    doc[campo] = tr(norm(doc[campo]))
                doc["content"] = "\n".join(tr(norm(linea)) for linea in doc["content"].split("\n") if linea.strip())
            salida[ROOT / f"database/guides-search.{lang}.json"] = json.dumps(indice, ensure_ascii=False, separators=(",", ":")) + "\n"
    return salida


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    check = "--check" in sys.argv
    faltan, viejos = {}, []
    for clave in [c for c in PAGINAS if not args or c in args or c.split("/")[0] in args]:
        for path, texto in generar(clave, faltan).items():
            if path.exists() and leer(path) == texto:
                continue
            viejos.append(path.relative_to(ROOT).as_posix())
            if not check:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(texto, "utf-8", newline="\n")
    for clave, textos in faltan.items():
        print(f"{clave}: {len(textos)} textos sin traducir")
        for t in textos:
            print("  -", t)
    print(("Desactualizados: " if check else "Escritos: ") + str(len(viejos)))
    return int(bool(faltan or (check and viejos)))


if __name__ == "__main__":
    raise SystemExit(main())
