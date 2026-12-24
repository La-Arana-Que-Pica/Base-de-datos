"""Divide una página HTML en textos traducibles y vuelve a armarla con otra versión de cada texto.

Un texto puede incluir etiquetas de énfasis o enlaces (<strong>, <code>, <a>…), que viajan dentro de la traducción.
"""
from __future__ import annotations

import html
import re

INLINE = {"strong", "em", "b", "code", "kbd", "a", "br", "small", "abbr"}
ATTRS = ("title", "aria-label", "placeholder", "alt", "aria-roledescription", "label", "data-label")
META = re.compile(r'(?:name|property)="(?:description|og:title|og:description|og:image:alt|twitter:title|twitter:description|twitter:image:alt)"')
SIMBOLO = r'<span aria-hidden="true">[^<\w/]{1,3}</span>'
TOKEN = re.compile(SIMBOLO + r"|<!--.*?-->|<script\b.*?</script>|<style\b.*?</style>|<svg\b.*?</svg>|<[^>]+>|[^<]+", re.S | re.I)


def norm(t: str) -> str:
    return re.sub(r"\s+", " ", t).strip()


def con_letras(t: str) -> bool:
    return bool(re.search(r"[^\W\d_]{2}", html.unescape(re.sub(r"<[^>]+>", "", t))))


def plano(t: str) -> str:
    return norm(html.unescape(re.sub(r"<[^>]+>", "", t)))


def transformar(src: str, traducir) -> str:
    """Recorre la página y reemplaza cada texto por traducir(texto). Conserva espacios y estructura."""
    salida, tramo = [], []

    def emitir(t):
        antes, despues = re.match(r"\s*", t).group(0), re.search(r"\s*$", t).group(0)
        n = norm(t)
        return t if not n or not con_letras(n) else antes + traducir(n) + despues

    def atributos(tag):
        def r(m):
            v = html.unescape(m.group(2))
            return m.group(0) if not con_letras(v) else f'{m.group(1)}"{html.escape(traducir(norm(v)), quote=True)}"'
        tag = re.sub(r'(\s(?:%s)=)"([^"]*)"' % "|".join(ATTRS), r, tag)
        if tag.lower().startswith("<meta") and META.search(tag):
            tag = re.sub(r'(\scontent=)"([^"]*)"', r, tag)
        return tag

    def cerrar():
        if not tramo:
            return
        fuera, prof = "", 0
        for t in tramo:
            if t.startswith("<"):
                if re.fullmatch(SIMBOLO, t) or t.lower().startswith("<br"):
                    continue
                prof += -1 if t.startswith("</") else 1
            elif prof == 0:
                fuera += t
        # Etiquetas sin cerrar dentro del tramo: se tratan por separado.
        if con_letras(fuera) and prof == 0:
            salida.append(emitir("".join(tramo)))
        else:
            salida.extend(atributos(t) if t.startswith("<") else emitir(t) for t in tramo)
        tramo.clear()

    for m in TOKEN.finditer(src):
        t = m.group(0)
        nombre = re.match(r"</?([a-zA-Z0-9]+)", t)
        if re.fullmatch(SIMBOLO, t) and tramo and con_letras("".join(tramo)):
            # Un símbolo en medio de una frase («con ⇅ intercambiás…») viaja con ella.
            tramo.append(t)
        elif not t.startswith("<") or (nombre and nombre.group(1).lower() in INLINE and "aria-hidden" not in t):
            tramo.append(t)
        else:
            cerrar()
            salida.append(atributos(t) if t.startswith("<") and not re.match(r"<(!--|script|style|svg)", t, re.I) else t)
    cerrar()
    return "".join(salida)


def textos(src: str) -> list[str]:
    vistos = {}
    transformar(src, lambda t: vistos.setdefault(t, t) or t)
    return list(vistos)
