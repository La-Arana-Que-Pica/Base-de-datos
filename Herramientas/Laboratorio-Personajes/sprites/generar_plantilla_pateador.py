"""Plantilla reutilizable del pateador (estilo aprobado) para generar a cualquier jugador.

Toma las poses ilustradas del pateador base (assets/penales/pateadores/<base>/) y produce
assets/penales/pateadores/plantilla/:
  <pose>.png  — "rig" RGBA por píxel: R = capa, G = parte del cuerpo, B = tono (sombra/luz),
                A = opacidad original.
  rig.json    — medidas por pose: tamaño, apoyo, alto de referencia, contacto con la pelota,
                pie de apoyo, cajas del apellido y del número, cabeza, camiseta, línea de cadera
                y pivotes de los hombros (para levantar los brazos en el festejo).

Formato del PNG: R = capa·16 + parte, G = tono, B = opacidad (imagen opaca).
Capas: 1 piel, 2 pelo, 3 camiseta, 4 banda/patrón, 5 vivos (cuello y puños), 6 short,
7 vivos del short, 8 medias, 9 franjas de las medias, 10 botines, 11 otros (suelas, etc.).
Partes: 0 tronco/piernas, 1 brazo izquierdo, 2 brazo derecho, 3 cabeza.
El juego (js/shootout-cup/render/sprites/generator.js) pinta cada capa con los colores del jugador
y su equipo multiplicando por el tono, y escribe su apellido y su número.

Uso: python Herramientas/Generadores/generar_plantilla_pateador.py [--base 115336] [--vista]
"""
import argparse
import colorsys
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

RAIZ = Path(__file__).resolve().parents[2]
CARPETA = RAIZ / 'assets' / 'penales' / 'pateadores'
POSES = {'idle': 'idle.png', 'crouch': 'crouch.png', 'run0': 'run-0.png', 'run1': 'run-1.png', 'run2': 'run-2.png', 'run3': 'run-3.png',
         'plant': 'plant.png', 'kick': 'kick.png', 'follow': 'follow.png', 'legDown': 'legDown.png',
         'celebrateMid': 'celebrateMid.png', 'celebrate': 'celebrate.png', 'lamentMid': 'lamentMid.png', 'lament': 'lament.png'}
CAPAS = {'skin': 1, 'hair': 2, 'shirt': 3, 'sash': 4, 'trim': 5, 'shorts': 6, 'shortsTrim': 7, 'socks': 8, 'sockBand': 9, 'boots': 10, 'other': 11, 'sleeve': 12}
KIT_LAYERS = [CAPAS[k] for k in ('shirt', 'sash', 'trim', 'shorts', 'shortsTrim', 'socks', 'sockBand')]
VISTA = {1: (240, 190, 150), 2: (120, 80, 40), 3: (235, 235, 235), 4: (220, 40, 40), 5: (255, 150, 0), 6: (30, 30, 30),
         7: (120, 120, 255), 8: (190, 255, 190), 9: (255, 0, 200), 10: (150, 0, 0), 11: (0, 200, 200),
         12: (90, 160, 255)}


def hsv(A):
    rgb = A[:, :, :3].astype(float) / 255
    mx, mn = rgb.max(-1), rgb.min(-1)
    v = mx
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    d = np.maximum(mx - mn, 1e-6)
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    h = np.where(mx - mn < 1e-6, 0, h)
    return h, s, v


def componentes(mask):
    lab, n = ndimage.label(mask)
    return lab, n


def segmentar(A):
    alto, ancho = A.shape[:2]
    op = A[:, :, 3] > 0
    h, s, v = hsv(A)
    rojo = op & ((h < 14) | (h > 340)) & (s > 0.45) & (v > 0.35)
    blanco = op & (s < 0.16) & (v > 0.62)
    oscuro = op & (v < 0.34) & ~rojo
    calido = op & (h >= 10) & (h <= 45) & ~rojo & ~blanco & ~oscuro
    piel = calido & (s < 0.52) & (v > 0.62)
    pelo = calido & ~piel
    capa = np.zeros((alto, ancho), np.uint8)
    capa[piel] = CAPAS['skin']
    capa[pelo] = CAPAS['hair']
    blancos_y = np.where(blanco.any(1))[0]
    techo_camiseta = blancos_y.min() if len(blancos_y) else alto
    yy = np.arange(alto)[:, None]
    capa[pelo & (yy > techo_camiseta + alto * 0.03)] = CAPAS['skin']
    # el pelo es la mancha principal; tonos cálidos oscuros sueltos (sombras de manos/brazos) son piel
    labp, npel = componentes(ndimage.binary_closing(capa == CAPAS['hair'], iterations=2))
    if npel > 1:
        tam = ndimage.sum(np.ones_like(labp), labp, range(1, npel + 1))
        principal = int(np.argmax(tam)) + 1
        capa[(capa == CAPAS['hair']) & (labp != principal)] = CAPAS['skin']
    # Short: la mancha oscura más grande. El resto de lo oscuro arriba del short es texto.
    lab, n = componentes(oscuro)
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1)) if n else []
    short_id = int(np.argmax(sizes)) + 1 if n else 0
    shorts = lab == short_id
    sy, sx = np.where(shorts)
    s_top, s_bot = sy.min(), sy.max()
    s_x0, s_x1 = sx.min(), sx.max()
    capa[shorts] = CAPAS['shorts']
    # Blancos: medias (debajo del short), vivos del short (dentro de su caja) o camiseta.
    labw, nw = componentes(blanco)
    for i in range(1, nw + 1):
        m = labw == i
        ys, xs = np.where(m)
        cy = ys.mean()
        dentro_short = (ys.min() >= s_top - 2) and (ys.max() <= s_bot + 2) and (xs.min() >= s_x0 - 2) and (xs.max() <= s_x1 + 2)
        borde = ndimage.binary_dilation(m, iterations=2) & ~m
        rodeado = (borde & shorts).sum() / max(1, borde.sum())
        if dentro_short and rodeado > 0.2:
            capa[m] = CAPAS['shortsTrim']
        elif cy > s_bot - 4:
            capa[m] = CAPAS['socks']
        else:
            capa[m] = CAPAS['shirt']
    # Rojos: banda (la más grande arriba del short), vivos de camiseta, franjas de medias o botines.
    labr, nr = componentes(rojo)
    rojos_arriba = []
    for i in range(1, nr + 1):
        m = labr == i
        ys, xs = np.where(m)
        anillo_r = ndimage.binary_dilation(m, iterations=3) & ~m
        camiseta_cerca = (anillo_r & blanco & (np.arange(alto)[:, None] < s_bot)).sum() / max(1, anillo_r.sum())
        if ys.mean() < s_bot - 4 and camiseta_cerca > 0.12:
            rojos_arriba.append((m.sum(), i))
        else:
            # botín si llega al pie (abajo de todo o con media sólo arriba); si no, franja de la media
            fondo = np.where(op.any(1))[0].max()
            debajo = np.zeros_like(m); debajo[3:] = m[:-3]          # píxeles 3 filas por debajo
            media_debajo = ((capa == CAPAS['socks']) | blanco) & debajo & ~m
            cerca_suelo = ys.max() > fondo - alto * 0.05
            anillo = ndimage.binary_dilation(m, iterations=max(2, alto // 160)) & ~m
            media_alrededor = (((capa == CAPAS['socks']) | blanco) & anillo).sum() / max(1, anillo.sum())
            # botín: llega al piso, o no tiene media debajo ni alrededor (pie levantado)
            grosor = ndimage.distance_transform_edt(m).max()
            fina = grosor < alto * 0.0125                      # una franja es más fina que un botín
            es_botin = cerca_suelo or (not fina and media_debajo.sum() < 0.05 * m.sum() and media_alrededor < 0.3)
            capa[m] = CAPAS['boots'] if es_botin else CAPAS['sockBand']
    grosor_min = max(2.5, alto / 120)
    for _, i in rojos_arriba:
        m = labr == i
        grosor = ndimage.distance_transform_edt(m).max()
        capa[m] = CAPAS['sash'] if grosor >= grosor_min else CAPAS['trim']
    # Texto (oscuro arriba del short) → se repinta como lo que tiene alrededor; guardamos su caja.
    texto = oscuro & ~shorts & (np.arange(alto)[:, None] < s_top)
    # el borde claro del número (sobre la banda o una camiseta de color) también es texto
    r = max(2, int(round(alto / 220)))
    cerca = ndimage.binary_dilation(texto, iterations=r)
    rojo_cerca = ndimage.binary_dilation(rojo & ~texto, iterations=r + 2)
    texto |= cerca & blanco & rojo_cerca
    capa[texto] = 0
    resto = op & (capa == 0) & ~texto
    capa[resto] = CAPAS['other']
    return capa, texto, (s_top, s_bot, s_x0, s_x1)


def franja_banda(capa, excluir=None):
    """Región de la banda diagonal: recta central y ancho ajustados a los tramos de banda que
    no tapa el dorsal (el número la corta en pedazos y deformaría el ajuste)."""
    m = capa == CAPAS['sash']
    if excluir is not None and (m & ~excluir).sum() > 200:
        m = m & ~excluir
    ys, xs = np.where(m)
    if len(ys) < 50:
        return None
    pts = np.stack([xs, ys], 1).astype(float)
    c = pts.mean(0)
    _, _, vt = np.linalg.svd(pts - c, full_matrices=False)
    d = vt[0]; n = np.array([-d[1], d[0]])
    dist = (pts - c) @ n
    lo, hi = np.percentile(dist, 2), np.percentile(dist, 98)
    yy, xx = np.mgrid[0:capa.shape[0], 0:capa.shape[1]]
    dd = (xx - c[0]) * n[0] + (yy - c[1]) * n[1]
    return (dd >= lo - 1) & (dd <= hi + 1)


def rellenar_texto(capa, texto, cajas=()):
    """El texto (y sus bordes) toma lo que hay debajo: banda (dentro de la franja) o camiseta."""
    alto = capa.shape[0]
    camiseta_antes = np.isin(capa, [CAPAS['shirt'], CAPAS['sash']])
    for caja in cajas:
        if not caja:
            continue
        x0, y0, x1, y1 = caja
        m = max(2, alto // 200)
        sl = (slice(max(0, y0 - m), y1 + m + 1), slice(max(0, x0 - m), x1 + m + 1))
        zona = capa[sl]
        texto[sl] |= (zona != CAPAS['shirt']) & (zona != CAPAS['sash']) & (zona != CAPAS['skin']) & (zona != CAPAS['hair'])
    zona_txt = np.zeros_like(texto)
    for caja in cajas:
        if caja:
            x0, y0, x1, y1 = caja
            mm = max(3, alto // 80)
            zona_txt[max(0, y0 - mm):y1 + mm + 1, max(0, x0 - mm):x1 + mm + 1] = True
    banda = franja_banda(capa, zona_txt) if alto >= 600 else None
    if banda is None and alto < 600:
        # poses chicas: cada píxel de texto toma la capa de la camiseta/banda más cercana
        fuente = np.isin(capa, [CAPAS['shirt'], CAPAS['sash']]) & ~texto
        _, (iy, ix) = ndimage.distance_transform_edt(~fuente, return_indices=True)
        capa[texto] = capa[iy[texto], ix[texto]]
    dentro_camiseta = ndimage.binary_fill_holes(ndimage.binary_closing(camiseta_antes | texto, iterations=3))
    if banda is None:
        if alto >= 600:
            capa[texto] = CAPAS['shirt']
    else:
        capa[texto] = np.where(banda[texto], CAPAS['sash'], CAPAS['shirt'])
        # dentro de la zona del dorsal manda la franja geométrica (banda continua, sin huecos)
        zona = np.zeros_like(texto)
        for caja in cajas:
            if caja:
                x0, y0, x1, y1 = caja
                m = max(3, alto // 80)
                zona[max(0, y0 - m):y1 + m + 1, max(0, x0 - m):x1 + m + 1] = True
        cam = zona & dentro_camiseta & np.isin(capa, [CAPAS['shirt'], CAPAS['sash'], CAPAS['trim'], CAPAS['other']])
        capa[zona & dentro_camiseta & np.isin(capa, [CAPAS['trim'], CAPAS['other']])] = CAPAS['shirt']
        capa[cam] = np.where(banda[cam], CAPAS['sash'], CAPAS['shirt'])
    # dentro de la zona del dorsal no puede quedar nada que no sea camiseta (bordes del número)
    capa[zona_txt & dentro_camiseta & np.isin(capa, [CAPAS['trim'], CAPAS['other'], CAPAS['sash']])] = CAPAS['shirt']
    # bordes suavizados del número que salieron «piel» o «pelo» (beige/marrón): manchas chicas
    # encerradas en la camiseta → camiseta
    labs, ns = componentes(np.isin(capa, [CAPAS['skin'], CAPAS['hair']]) & zona_txt & dentro_camiseta)
    for i in range(1, ns + 1):
        m = labs == i
        if m.sum() < alto * 1.5:
            capa[m] = CAPAS['shirt']
    # puntitos rojos sueltos dentro de la camiseta (no vivos del cuello/puños): camiseta o banda
    lab, n = componentes(capa == CAPAS['trim'])
    borde_fig = ~ndimage.binary_erosion(capa > 0, iterations=max(2, alto // 150))
    piel_pelo = ndimage.binary_dilation(np.isin(capa, [CAPAS['skin'], CAPAS['hair']]), iterations=max(2, alto // 150))
    for i in range(1, n + 1):
        m = lab == i
        if m.sum() < (alto / 90) ** 2 * 3 or not (m & (borde_fig | piel_pelo)).any():
            capa[m] = CAPAS['sash'] if banda is not None and banda[m].mean() > 0.5 else CAPAS['shirt']


def cajas_texto(texto):
    """Número = grupo de texto más grande; apellido = renglón más chico encima."""
    lab, n = componentes(ndimage.binary_dilation(texto, structure=np.ones((1, 9), bool)))
    grupos = []
    for i in range(1, n + 1):
        ys, xs = np.where((lab == i) & texto)
        if len(ys) < 8:
            continue
        grupos.append([int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()), len(ys)])
    if not grupos:
        return None, None
    numero = max(grupos, key=lambda g: (g[3] - g[1]) * (g[2] - g[0]))
    altura = numero[3] - numero[1]
    # dígitos del número: grupos de alto parecido a la misma altura
    digitos = [g for g in grupos if abs(g[1] - numero[1]) < altura * 0.3 and (g[3] - g[1]) > altura * 0.6]
    numero = [min(g[0] for g in digitos), min(g[1] for g in digitos), max(g[2] for g in digitos), max(g[3] for g in digitos)] + [0]
    nombre_partes = [g for g in grupos if g not in digitos and g[3] <= numero[1] + 4 and (g[3] - g[1]) < altura * 0.6]
    nombre = None
    if nombre_partes:
        nombre = [min(g[0] for g in nombre_partes), min(g[1] for g in nombre_partes), max(g[2] for g in nombre_partes), max(g[3] for g in nombre_partes)]
    return numero[:4], nombre


def _marco(px, h, v):
    """Centro y medidas de los píxeles `px` (N×2, x/y) en la base (h, v), no necesariamente ortogonal."""
    B = np.array([h, v]).T                       # columnas: h, v
    ab = np.linalg.solve(B, px.T.astype(float)).T
    a0, a1 = np.percentile(ab[:, 0], [1, 99])
    b0, b1 = np.percentile(ab[:, 1], [1, 99])
    c = B @ np.array([(a0 + a1) / 2, (b0 + b1) / 2])
    return [round(float(c[0]), 1), round(float(c[1]), 1)], round(float(a1 - a0), 1), round(float(b1 - b0), 1)


def superficie_texto(texto, numero, nombre):
    """Superficie de la espalda donde está estampado el dorsal en el dibujo base de cada pose.

    El ilustrador dibujó el número y el apellido con la perspectiva de la espalda: de esas marcas se
    toman el eje horizontal (línea que une los dígitos / renglón del apellido), el eje vertical
    (inclinación de los trazos de los dígitos) y el ancho y alto aparentes. El juego escribe sobre
    esa superficie el número y el apellido de cada jugador (transformación afín por pose)."""
    if not numero:
        return None, None
    alto_n = numero[3] - numero[1]
    x0, y0, x1, y1 = numero
    m = max(2, alto_n // 10)
    caja_n = np.zeros_like(texto)
    caja_n[max(0, y0 - m):y1 + m + 1, max(0, x0 - m):x1 + m + 1] = True
    lab, n = componentes(texto & caja_n)
    dig = []
    for i in range(1, n + 1):
        ys, xs = np.where(lab == i)
        if ys.max() - ys.min() > alto_n * 0.6:
            dig.append(np.stack([xs, ys], 1))
    if not dig:
        return None, None
    # eje vertical: eje principal de cada dígito (ponderado por tamaño), apuntando hacia abajo
    vs, pesos = [], []
    for d in dig:
        q = d - d.mean(0)
        w_, V = np.linalg.eigh(np.cov(q.T))
        e = V[:, 1]
        if e[1] < 0:
            e = -e
        vs.append(e); pesos.append(len(d))
    v = np.average(vs, axis=0, weights=pesos); v /= np.linalg.norm(v)
    # eje horizontal: de un dígito al otro (con un dígito solo: perpendicular al vertical)
    if len(dig) >= 2:
        dig.sort(key=lambda d: d[:, 0].mean())
        def medio(d):
            # punto medio entre el pie y la cabeza del dígito (el centroide del «1» queda alto)
            pr = d @ v
            lo, hi = np.percentile(pr, [4, 96])
            return (d[pr <= lo].mean(0) + d[pr >= hi].mean(0)) / 2
        h = medio(dig[-1]) - medio(dig[0])
    else:
        h = np.array([v[1], -v[0]])
    h = h / np.linalg.norm(h)
    if h[0] < 0:
        h = -h
    todos = np.concatenate(dig)
    c, w, hg = _marco(todos, h, v)
    num = {'c': c, 'h': [round(float(h[0]), 4), round(float(h[1]), 4)], 'v': [round(float(v[0]), 4), round(float(v[1]), 4)], 'w': w, 'hgt': hg}
    nom = None
    if nombre:
        x0, y0, x1, y1 = nombre
        caja_a = np.zeros_like(texto)
        caja_a[max(0, y0 - 2):y1 + 3, max(0, x0 - 2):x1 + 3] = True
        lab, n = componentes(texto & caja_a)
        cs = []
        for i in range(1, n + 1):
            ys, xs = np.where(lab == i)
            if len(ys) >= 6:
                cs.append((xs.mean(), ys.max(), len(ys)))
        px = np.stack(np.where(texto & caja_a)[::-1], 1)
        if len(cs) >= 3 and len(px):
            cs = np.array(cs)
            # renglón: recta por el pie de las letras (robusta a letras partidas)
            pend = np.polyfit(cs[:, 0], cs[:, 1], 1, w=np.sqrt(cs[:, 2]))[0]
            ha = np.array([1.0, pend]); ha /= np.linalg.norm(ha)
            # vertical de las letras: la misma inclinación relativa que los dígitos
            ang = np.arctan2(ha[1], ha[0]) - np.arctan2(h[1], h[0])
            R = np.array([[np.cos(ang), -np.sin(ang)], [np.sin(ang), np.cos(ang)]])
            va = R @ v
            c2, w2, hg2 = _marco(px, ha, va)
            nom = {'c': c2, 'h': [round(float(ha[0]), 4), round(float(ha[1]), 4)], 'v': [round(float(va[0]), 4), round(float(va[1]), 4)], 'w': w2, 'hgt': hg2}
    return num, nom


def separar_mangas(capa):
    """Caja del torso (sin brazos levantados ni mangas sueltas) para ubicar el diseño del club."""
    alto = capa.shape[0]
    cam = capa == CAPAS['shirt']
    r = max(4, int(alto * 0.024))
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    disco = (yy * yy + xx * xx) <= r * r
    abierta = ndimage.binary_opening(cam, structure=disco)
    lab, n = componentes(abierta)
    if not n:
        return capa, caja(cam)
    tam = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    torso = lab == (int(np.argmax(tam)) + 1)
    torso = ndimage.binary_dilation(torso, iterations=max(2, r // 3)) & cam
    # Las mangas cortas son casi tan anchas como el brazo: la apertura no las separa de forma
    # confiable en todas las poses, así que NO se recolorean (quedan con el diseño del torso).
    # Sólo se usa la caja del torso para ubicar el diseño del club.
    return capa, caja(torso)


def tono_limpio(t, capa, sucio=None):
    """Tono de la ropa sin marcas del dibujo base: en los bordes entre capas de la ropa (banda,
    franjas, vivos) y donde estaban el número y el apellido, los píxeles de transición tienen un
    tono intermedio que dejaría «fantasmas» al pintar otro equipo. Ahí se usa el tono de la tela
    de alrededor (promedio ponderado de los píxeles confiables de la misma prenda)."""
    ropa = np.isin(capa, KIT_LAYERS)
    vecinos_iguales = np.ones_like(ropa)
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-2, -1, 0, 1, 2):
            vecinos_iguales &= np.roll(np.roll(capa, dy, 0), dx, 1) == capa
    confiable = ropa & vecinos_iguales
    if sucio is not None:
        confiable &= ~ndimage.binary_dilation(sucio, iterations=3)
    sigma = max(1.5, capa.shape[0] / 260)
    num = ndimage.gaussian_filter(np.where(confiable, t, 0.0), sigma)
    den = ndimage.gaussian_filter(confiable.astype(float), sigma)
    suave = np.where(den > 1e-3, num / np.maximum(den, 1e-3), 1.0)
    # agujeros grandes (sin vecinos confiables cerca): tono neutro
    suave = np.where(den > 0.02, suave, 1.0)
    t = t.copy()
    t[ropa & ~confiable] = suave[ropa & ~confiable]
    return t


def tono(A, capa):
    """Tono de cada píxel relativo al color típico de su capa (sombra < 1 < luz)."""
    lum = A[:, :, :3].astype(float) @ np.array([0.299, 0.587, 0.114])
    t = np.ones(capa.shape)
    base = {}
    for c in range(1, 12):
        m = capa == c
        if not m.any():
            continue
        ref = np.percentile(lum[m], 75)
        base[c] = [int(x) for x in np.median(A[:, :, :3][m], axis=0)]
        t[m] = lum[m] / max(ref, 1)
    return np.clip(t, 0, 1.6), base


def partes(capa, short_box, op):
    """Brazos (piel lateral + manga encima) y cabeza (encima del cuello de la camiseta)."""
    alto, ancho = capa.shape
    s_top, s_bot, s_x0, s_x1 = short_box
    parte = np.zeros_like(capa)
    camiseta = np.isin(capa, [CAPAS['shirt'], CAPAS['sash'], CAPAS['trim']])
    cy, cx = np.where(camiseta)
    c_top = cy.min()
    centro = (s_x0 + s_x1) / 2
    yy = np.arange(alto)[:, None]
    xx = np.arange(ancho)[None, :]
    piel_brazos = (capa == CAPAS['skin']) & (yy > c_top + alto * 0.04) & (yy < s_bot)
    lab, n = componentes(piel_brazos)
    piv = {}
    for i in range(1, n + 1):
        m = lab == i
        if m.sum() < alto * 0.5:
            continue
        ys, xs = np.where(m)
        lado = 1 if xs.mean() < centro else 2
        top = ys.min()
        borde_int = xs[ys < top + 4].max() if lado == 1 else xs[ys < top + 4].min()
        manga_alto = int(alto * 0.1)
        manga = camiseta & (yy >= top - manga_alto) & (yy <= top + 3) & ((xx <= borde_int + 2) if lado == 1 else (xx >= borde_int - 2))
        # sólo la parte de la manga que queda por fuera del tronco (diagonal hombro → axila)
        y_rel = (yy - (top - manga_alto)) / max(1, manga_alto)
        limite = borde_int + (1 if lado == 1 else -1) * (alto * 0.03) * (1 - y_rel)
        manga &= (xx <= limite) if lado == 1 else (xx >= limite)
        parte[(m | manga) & (parte == 0)] = lado
        mys, mxs = np.where(manga)
        if len(mys):
            piv['L' if lado == 1 else 'R'] = [int(np.median(mxs)), int(mys.min() + manga_alto * 0.35)]
    cabeza = op & (yy < c_top + 3) & np.isin(capa, [CAPAS['skin'], CAPAS['hair'], CAPAS['other']])
    parte[cabeza] = 3
    hy, hx = np.where(parte == 3)
    caja_cabeza = [int(hx.min()), int(hy.min()), int(hx.max()), int(hy.max())] if len(hy) else None
    return parte, piv, caja_cabeza, int(c_top), [int(cx.min()), int(cy.min()), int(cx.max()), int(cy.max())]


def caja(m):
    ys, xs = np.where(m)
    return [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(ys) else None


def pie_apoyo(capa):
    ys, xs = np.where(capa == CAPAS['boots'])
    if not len(ys):
        return None
    yb = ys.max()
    sel = ys > yb - 8
    return [int(xs[sel].mean()), int(yb)]


def construir(base_id, vista=False):
    origen = CARPETA / str(base_id)
    man = json.loads((origen / 'manifest.json').read_text(encoding='utf-8'))
    destino = CARPETA / 'plantilla'
    destino.mkdir(parents=True, exist_ok=True)
    estados = {p: ('run' if p.startswith('run') else p) for p in POSES}
    rig = {'version': 1, 'base': str(base_id), 'layers': CAPAS, 'poses': {}}
    for pose, archivo in POSES.items():
        A = np.array(Image.open(origen / archivo).convert('RGBA'))
        st = man['states'][estados[pose]]
        meta = st['meta'][int(pose[3:])] if pose.startswith('run') and 'meta' in st else st
        capa, texto, short_box = segmentar(A)
        numero, nombre = cajas_texto(texto)
        op_ = A[:, :, 3] > 0
        texto &= op_
        sup_num, sup_nom = superficie_texto(texto, numero, nombre)
        rellenar_texto(capa, texto, (numero, nombre))
        ropa = np.isin(capa, KIT_LAYERS)
        otros_dentro = (capa == CAPAS['other']) & ndimage.binary_fill_holes(ndimage.binary_closing(ropa, iterations=2))
        if otros_dentro.any():
            _, (iy, ix) = ndimage.distance_transform_edt(~ropa, return_indices=True)
            capa[otros_dentro] = capa[iy[otros_dentro], ix[otros_dentro]]
        texto &= op_
        t, base_cols = tono(A, capa)
        t[texto] = 1.0                      # el número y el apellido originales no dejan marca
        # restos de la banda roja que quedaron en la capa «camiseta» (junto al número): su tono,
        # medido contra la tela blanca, sale muy oscuro y al pintar otro equipo es una mancha negra
        rgb = A[:, :, :3].astype(int)
        rojo = (rgb[:, :, 0] - np.maximum(rgb[:, :, 1], rgb[:, :, 2])) > 45
        banda_suelta = (capa == CAPAS['shirt']) & rojo
        t[banda_suelta] = 1.0
        t = tono_limpio(t, capa, texto | banda_suelta)
        # la banda del dibujo base no se conserva: la camiseta es una sola capa (el juego dibuja
        # el patrón de cada equipo, banda incluida); así no quedan restos de la banda ni del dorsal
        capa[capa == CAPAS['sash']] = CAPAS['shirt']
        # piezas de «camiseta» separadas del torso que tocan un botín: son la media de la pierna
        # que patea (queda a la altura de la camiseta); su parte roja es la franja
        labc, nc = componentes(capa == CAPAS['shirt'])
        if nc > 1:
            tam = ndimage.sum(np.ones_like(labc), labc, range(1, nc + 1))
            torso = int(np.argmax(tam)) + 1
            botin = ndimage.binary_dilation(capa == CAPAS['boots'], iterations=4)
            rgbf = A[:, :, :3].astype(float)
            rojo_px = (rgbf[..., 0] > 140) & (rgbf[..., 1] < 110) & (rgbf[..., 2] < 110)
            for i in range(1, nc + 1):
                m = labc == i
                if i != torso and (m & botin).any():
                    capa[m] = CAPAS['socks']
                    capa[m & rojo_px] = CAPAS['sockBand']
        # vivos rojos pegados a una media y no al torso: franja de la media (pierna levantada)
        medias = ndimage.binary_dilation(capa == CAPAS['socks'], iterations=3)
        torso_m = ndimage.binary_dilation(capa == CAPAS['shirt'], iterations=3)
        labt, nt = componentes(capa == CAPAS['trim'])
        for i in range(1, nt + 1):
            m = labt == i
            if (m & medias).any() and not (m & torso_m).any():
                capa[m] = CAPAS['sockBand']
        # «botín» que no llega al piso, con media de un lado y piel del otro: franja (rodilla flexionada)
        fondo = np.where((A[:, :, 3] > 0).any(1))[0].max()
        piel_d = ndimage.binary_dilation(capa == CAPAS['skin'], iterations=3)
        labb, nb = componentes(capa == CAPAS['boots'])
        for i in range(1, nb + 1):
            m = labb == i
            ys_b = np.where(m)[0]
            if ys_b.max() < fondo - A.shape[0] * 0.12 and (m & medias).any() and (m & piel_d).any() and ndimage.distance_transform_edt(m).max() < A.shape[0] * 0.017:
                capa[m] = CAPAS['sockBand']
        op = A[:, :, 3] > 0
        parte, piv, cabeza, collar, camiseta = partes(capa, short_box, op)
        capa, torso = separar_mangas(capa)
        if pose != 'idle':
            parte[parte != 3] = 0       # brazos recortables sólo en la espera (festejo)
            piv = {}
        # Imagen opaca (el navegador no altera los datos en bordes semitransparentes):
        # R = capa·16 + parte, G = tono (0…1,6 → 0…255), B = opacidad original.
        out = np.zeros_like(A)
        out[:, :, 0] = capa.astype(np.uint16) * 16 + parte
        out[:, :, 1] = np.clip(np.round(t / 1.6 * 255), 0, 255).astype(np.uint8)
        out[:, :, 2] = A[:, :, 3]
        out[:, :, 3] = 255
        out[A[:, :, 3] == 0, :2] = 0
        Image.fromarray(out).save(destino / f'{pose}.png', optimize=True)
        rig['poses'][pose] = {
            'size': [int(A.shape[1]), int(A.shape[0])], 'anchor': meta['anchor'], 'heightPx': st['heightPx'],
            **({'contact': meta['contact']} if meta.get('contact') else {}),
            'torso': torso,
            'support': pie_apoyo(capa), 'number': numero, 'name': nombre, 'head': cabeza,
            'numberSurface': sup_num, 'nameSurface': sup_nom,
            'collarY': collar,
            'hair': caja(capa == CAPAS['hair']), 'shirt': camiseta, 'shorts': [int(short_box[2]), int(short_box[0]), int(short_box[3]), int(short_box[1])],
            'hipY': int(short_box[1]), 'pivots': piv, 'baseColors': {str(k): v for k, v in base_cols.items()},
        }
        if vista:
            V = np.zeros((*capa.shape, 4), np.uint8)
            for c, col in VISTA.items():
                V[capa == c, :3] = col
            V[:, :, 3] = A[:, :, 3]
            V[(parte == 1) & op, :3] = V[(parte == 1) & op, :3] // 2 + np.array([0, 60, 0], np.uint8)
            V[(parte == 2) & op, :3] = V[(parte == 2) & op, :3] // 2 + np.array([0, 0, 90], np.uint8)
            Image.fromarray(V).save(destino.parent / f'_vista-{pose}.png')
    (destino / 'rig.json').write_text(json.dumps(rig, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return rig


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default='115336')
    ap.add_argument('--vista', action='store_true')
    a = ap.parse_args()
    r = construir(a.base, a.vista)
    for k, p in r['poses'].items():
        print(k, 'número', p['numberSurface'], 'apellido', p['nameSurface'])
