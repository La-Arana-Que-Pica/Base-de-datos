"""Extrae los textos en español que un módulo JavaScript puede mostrar (cadenas, plantillas y HTML embebido).

Los valores interpolados se numeran como {0}, {1}… igual que en js/page-i18n.js.
"""
from __future__ import annotations

import re
from html.parser import HTMLParser

ATTRS = ("title", "aria-label", "placeholder", "alt", "aria-roledescription", "data-tooltip", "label")
INLINE = {"strong", "em", "b", "i", "small", "code", "kbd", "a", "span", "br", "abbr", "time"}


def cadenas(src: str) -> list[str]:
    """Literales del archivo; las concatenaciones y ${…} quedan como {n}."""
    out, i, n = [], 0, len(src)

    def literal(i):
        q = src[i]
        i += 1
        buf, k = [], 0
        while i < n and src[i] != q:
            c = src[i]
            if c == "\\":
                e = src[i + 1]
                if e == "u":
                    m = re.match(r"u\{?([0-9a-fA-F]{4,5})\}?", src[i + 1:])
                    buf.append(chr(int(m.group(1), 16)) if m else "")
                    i += 1 + (m.end() if m else 1)
                    continue
                buf.append({"n": "\n", "t": " ", "\n": ""}.get(e, e))
                i += 2
                continue
            if q == "`" and src.startswith("${", i):
                depth, j = 1, i + 2
                while j < n and depth:
                    if src[j] in "'\"`":
                        j, inner = literal(j)
                        out.append(inner)
                        continue
                    depth += {"{": 1, "}": -1}.get(src[j], 0)
                    j += 1
                buf.append("{%d}" % k)
                k += 1
                i = j
                continue
            if c == "\n" and q != "`":
                break
            buf.append(c)
            i += 1
        return i + 1, "".join(buf)

    prev = ""
    while i < n:
        c = src[i]
        if src.startswith("//", i):
            i = src.find("\n", i)
            if i < 0:
                break
            continue
        if src.startswith("/*", i):
            i = src.find("*/", i) + 2
            continue
        if c in "'\"`":
            i, texto = literal(i)
            out.append(texto)
            prev = "x"
            continue
        if c == "/" and prev in "(,=:[!&|?{};+\n" or c == "/" and src[max(0, i - 7):i].strip().endswith("return"):
            j, clase = i + 1, False
            while j < n and src[j] != "\n" and (clase or src[j] != "/"):
                clase = True if src[j] == "[" else False if src[j] == "]" else clase
                j += 2 if src[j] == "\\" else 1
            i = j + 1
            prev = "x"
            continue
        if not c.isspace():
            prev = c
        i += 1
    return out


class _Nodos(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.textos, self.omitir = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.omitir += 1
        for k, v in attrs:
            if k in ATTRS and v:
                self.textos.append(v)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.omitir:
            self.omitir -= 1

    def handle_data(self, data):
        if not self.omitir:
            self.textos.append(data)


def renumerar(t: str) -> str:
    orden = {}
    return re.sub(r"\{(\d+)\}", lambda m: "{%d}" % orden.setdefault(m.group(1), len(orden)), t)


def limpiar(t: str) -> str:
    return renumerar(re.sub(r"\s+", " ", t).strip())


def visible(t: str) -> bool:
    letras = re.sub(r"\{\w+\}", "", t)
    if not re.search(r"[A-Za-zÁÉÍÓÚÑáéíóúñ]{2}", letras):
        return False
    if re.search(r"^[.#\[]|=>|[;{}]\s*$|^--|^/|^https?:|\\|^[a-z]+[A-Z]\w*$|^[\w-]+/[\w/.-]*$|!important|var\(--|^\w+\.\w+$|\w:\w+-|^data-", letras.strip()):
        return False
    if " " not in t.strip():
        # Una sola palabra: solo si empieza en mayúscula (o lleva tilde) y no es un identificador.
        return bool(re.fullmatch(r"[A-ZÁÉÍÓÚÑ¿¡«][a-záéíóúñü]+[:.…?!»]?|[a-z]*[áéíóúñ][a-záéíóúñ]*", letras.strip()))
    if re.fullmatch(r"[a-z0-9 _:,.#>\[\]=\"'()*+-]+", letras) and not re.search(r"\b(de|la|el|los|las|en|un|una|por|para|con|sin|no|al|del|que|ya|se)\b", letras):
        return False
    return True


def textos_js(src: str) -> list[str]:
    vistos = {}
    for c in cadenas(src):
        partes = [c]
        if "<" in c and re.search(r"<\/?[a-z]", c):
            p = _Nodos()
            p.feed(c)
            p.close()
            partes = p.textos
        for t in partes:
            for linea in t.split("\n") if "\n" in t and "<" not in t else [t]:
                t2 = limpiar(linea)
                if t2 and visible(t2):
                    vistos.setdefault(t2, None)
    return list(vistos)
