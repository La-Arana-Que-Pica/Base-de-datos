"""Plantilla reutilizable del arquero (vista de frente, estilo aprobado) para todos los arqueros.

Toma la hoja de poses del arquero de referencia y produce assets/penales/arqueros/plantilla/:
  <pose>.png — imagen opaca: R = capa·16 + zona, G = tono (0…1,6 → 0…255), B = opacidad.
  rig.json   — por pose: tamaño, apoyo (pies), alto de referencia, centros de los guantes,
               cabeza (centro, radio, orientación) y caja del pelo.

Capas: 1 piel, 2 pelo, 3 camiseta, 10 short, 4 detalle del uniforme (franjas, escudo), 5 medias,
6 guantes, 7 botines, 8 rasgos de la cara (ojos, cejas, boca; se mantienen), 9 otros.
Zona: 1 = barba (mandíbula y mentón, para dibujar barba según el jugador).

Uso: python Herramientas/Generadores/generar_plantilla_arquero.py HOJA.png [--vista]
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

RAIZ = Path(__file__).resolve().parents[2]
DESTINO = RAIZ / 'assets' / 'penales' / 'arqueros' / 'plantilla'
CAPAS = {'skin': 1, 'hair': 2, 'kit': 3, 'kitAccent': 4, 'socks': 5, 'gloves': 6, 'boots': 7, 'face': 8, 'other': 9, 'shorts': 10}
KIT_LAYERS = [CAPAS[k] for k in ('kit', 'kitAccent', 'shorts', 'socks')]
# Poses de la hoja (en orden de lectura) y su nombre en el juego.
NOMBRES = ['stand', 'ready', 'set', 'stepL', 'diveHighL', 'diveLowL', 'stepR', 'diveLowR', 'diveHighR']
VISTA = {10: (60, 120, 255), 1: (240, 190, 150), 2: (90, 60, 30), 3: (250, 200, 0), 4: (150, 110, 0), 5: (120, 230, 120), 6: (255, 255, 255), 7: (40, 40, 40), 8: (255, 0, 255), 9: (0, 200, 200)}


def hsv(A):
    rgb = A[:, :, :3].astype(float) / 255
    mx, mn = rgb.max(-1), rgb.min(-1)
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    d = np.maximum(mx - mn, 1e-6)
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return np.where(mx - mn < 1e-6, 0, h), s, mx


def figuras(A):
    a = A[:, :, 3].astype(int)
    sol = a >= 200
    lab, n = ndimage.label(sol)
    sz = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    cajas = []
    for i in np.argsort(sz)[::-1][:9]:
        ys, xs = np.where(lab == i + 1)
        cajas.append((int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())))
    cajas.sort(key=lambda b: (round(b[1] / 250), b[0]))
    return cajas


def limpiar(A):
    a = A[:, :, 3].astype(int)
    sol = a >= 200
    borde = ndimage.binary_dilation(sol, iterations=1)
    A = A.copy()
    A[~borde, 3] = 0
    A[borde & ~sol & (a >= 40), 3] = np.minimum(A[borde & ~sol & (a >= 40), 3], 150)
    A[borde & ~sol & (a < 40), 3] = 0
    lab, n = ndimage.label(A[:, :, 3] > 0)
    if n > 1:
        sz = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
        A[lab != int(np.argmax(sz)) + 1, 3] = 0
    return A


def segmentar(A):
    alto = A.shape[0]
    op = A[:, :, 3] > 0
    h, s, v = hsv(A)
    capa = np.zeros(A.shape[:2], np.uint8)
    amarillo = op & (h >= 35) & (h <= 65) & (s > 0.45) & (v > 0.35)
    piel = op & (h >= 8) & (h < 35) & (s > 0.18) & (s < 0.62) & (v > 0.55)
    blanco = op & (s < 0.2) & (v > 0.66)
    oscuro = op & (v < 0.42) & ~amarillo
    # uniforme: amarillo claro = base; amarillo oscuro = franjas/escudo
    vk = np.median(v[amarillo]) if amarillo.any() else 1
    capa[amarillo] = CAPAS['kit']
    capa[amarillo & (v < vk * 0.84)] = CAPAS['kitAccent']
    # medias: manchas amarillas separadas del cuerpo (la más grande es camiseta + short)
    capa[piel & (capa == 0)] = CAPAS['skin']
    # guantes: las dos manchas blancas grandes
    labw, nw = ndimage.label(blanco & (capa == 0))
    sz = ndimage.sum(np.ones_like(labw), labw, range(1, nw + 1)) if nw else []
    guantes = []
    for i in np.argsort(sz)[::-1][:2] if nw else []:
        if sz[i] > alto * 0.8:
            m = labw == i + 1
            capa[m] = CAPAS['gloves']
            ys, xs = np.where(m)
            guantes.append([float(xs.mean()), float(ys.mean())])
    # oscuro: pelo (mancha principal), botines (manchas grandes lejos del pelo), rasgos (chicos)
    labd, nd = ndimage.label(oscuro & (capa == 0))
    szd = ndimage.sum(np.ones_like(labd), labd, range(1, nd + 1)) if nd else []
    pelo_id = None
    if nd:
        # el pelo: mancha oscura grande con más piel alrededor (la cara)
        mejor = -1
        for i in range(1, nd + 1):
            if szd[i - 1] < alto * 0.8:
                continue
            m = labd == i
            anillo = ndimage.binary_dilation(m, iterations=4) & ~m
            score = (capa[anillo] == CAPAS['skin']).mean() * szd[i - 1]
            if score > mejor:
                mejor, pelo_id = score, i
    for i in range(1, nd + 1):
        m = labd == i
        if i == pelo_id:
            capa[m] = CAPAS['hair']
        elif szd[i - 1] > alto * 1.2:
            capa[m] = CAPAS['boots']
        else:
            capa[m] = CAPAS['face']
    capa[op & (capa == 0)] = CAPAS['other']
    # camiseta / short / medias según el eje del cuerpo (de la cabeza a los pies), así funciona
    # también en las estiradas: t < 0,46 camiseta, t < 0,66 short, el resto (y lo que toca
    # los botines) medias.
    ys_h, xs_h = np.where(capa == CAPAS['hair'])
    ys_b, xs_b = np.where(capa == CAPAS['boots'])
    if len(ys_h) and len(ys_b):
        cab = np.array([xs_h.mean(), ys_h.mean()])
        pies = np.array([xs_b.mean(), ys_b.mean()])
        eje = pies - cab
        L2 = float(eje @ eje) or 1.0
        yy, xx = np.mgrid[0:capa.shape[0], 0:capa.shape[1]]
        t = ((xx - cab[0]) * eje[0] + (yy - cab[1]) * eje[1]) / L2
        uni = capa == CAPAS['kit']
        capa[uni & (t >= 0.46)] = CAPAS['shorts']
        # medias = lo de abajo que está conectado a un botín (la rodilla, de piel, las separa del short)
        botines = ndimage.binary_dilation(capa == CAPAS['boots'], iterations=3)
        labk, nk = ndimage.label(capa == CAPAS['shorts'])
        for i in range(1, nk + 1):
            m = labk == i
            if (m & botines).any():
                # si la media se pega al short (pierna flexionada), se corta por el eje del cuerpo
                capa[m & (t >= 0.7)] = CAPAS['socks']
    # medias: también lo amarillo-oscuro pegado a una media (franjas)
    if (capa == CAPAS['socks']).any():
        cerca = ndimage.binary_dilation(capa == CAPAS['socks'], iterations=2)
        labs, ns = ndimage.label(capa == CAPAS['kitAccent'])
        for i in range(1, ns + 1):
            m = labs == i
            if (m & cerca).sum() > 0.3 * m.sum():
                capa[m] = CAPAS['kitAccent']
    return capa, guantes


def cabeza(capa):
    """Centro, radio y orientación de la cabeza (del pelo hacia la cara) + zona de barba."""
    ys, xs = np.where(capa == CAPAS['hair'])
    if not len(ys):
        return None, np.zeros_like(capa, bool)
    hc = np.array([xs.mean(), ys.mean()])
    r = max(xs.max() - xs.min(), ys.max() - ys.min()) / 2
    yy, xx = np.mgrid[0:capa.shape[0], 0:capa.shape[1]]
    cerca = (xx - hc[0]) ** 2 + (yy - hc[1]) ** 2 <= (r * 1.9) ** 2
    cara = cerca & np.isin(capa, [CAPAS['skin'], CAPAS['face']])
    lab, n = ndimage.label(cara)
    if n > 1:
        sz = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
        # la cara es la mancha de piel más cercana al pelo
        dist = [np.hypot(*(np.array(ndimage.center_of_mass(lab == i + 1))[::-1] - hc)) for i in range(n)]
        cand = [i for i in range(n) if sz[i] > r * r * 0.4]
        k = min(cand or range(n), key=lambda i: dist[i])
        cara = lab == k + 1
    fy, fx = np.where(cara)
    if not len(fy):
        return None, np.zeros_like(capa, bool)
    fc = np.array([fx.mean(), fy.mean()])
    d = fc - hc
    d = d / (np.hypot(*d) or 1)
    proj = (fx - hc[0]) * d[0] + (fy - hc[1]) * d[1]
    pmax = proj.max()
    barba = np.zeros_like(capa, bool)
    sel = proj > hc @ d * 0 + (proj.min() + (pmax - proj.min()) * 0.58)
    barba[fy[sel], fx[sel]] = True
    barba &= capa == CAPAS['skin']
    centro = (hc + fc) / 2
    radio = float(np.hypot(*(fc - hc)) + r)
    return {'center': [float(centro[0]), float(centro[1])], 'radius': radio * 0.62, 'dir': [float(d[0]), float(d[1])],
            'hairBox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]}, barba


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
    lum = A[:, :, :3].astype(float) @ np.array([0.299, 0.587, 0.114])
    t = np.ones(capa.shape)
    base = {}
    for c in range(1, 10):
        m = capa == c
        if not m.any():
            continue
        ref = np.percentile(lum[m], 75)
        base[c] = [int(x) for x in np.median(A[:, :, :3][m], axis=0)]
        t[m] = lum[m] / max(ref, 1)
    return np.clip(t, 0, 1.6), base


# Poses sueltas (paquete de poses): archivo → nombre. Las que tienen lado se verifican por
# geometría (guantes o cabeza respecto del cuerpo, en la PANTALLA), no por el nombre del archivo.
EXTRA = {
    '01_espera_referencia': 'set2', '02_atajada_central_media': 'centerMid', '03_atajada_central_baja': 'centerLow',
    '04_atajada_central_alta': 'centerHigh', '05_estirada_media_izquierda': 'diveMid?', '06_estirada_media_derecha': 'diveMid?',
    '07_caida_izquierda': 'fall?', '08_caida_derecha': 'fall?', '09_levantandose': 'getUp', '10_preparacion_referencia': 'ready2',
}


def procesar(A, nombre, rig, vista):
    capa, guantes = segmentar(A)
    info, barba = cabeza(capa)
    t, base = tono(A, capa)
    t = tono_limpio(t, capa)
    op = A[:, :, 3] > 0
    ys, xs = np.where(op)
    bys, bxs = np.where(capa == CAPAS['boots'])
    apoyo = [float(bxs.mean()), float(bys.max())] if len(bys) else [float(xs.mean()), float(ys.max())]
    if '?' in nombre:
        # lado en pantalla: hacia dónde quedan los guantes (estirada) o la cabeza (caída)
        cx = xs.mean()
        if nombre.startswith('dive') and guantes:
            lado = 'L' if np.mean([g[0] for g in guantes]) < cx else 'R'
        else:
            lado = 'L' if info and info['center'][0] < cx else 'R'
        nombre = nombre.replace('?', lado)
    out = np.zeros_like(A)
    out[:, :, 0] = capa.astype(np.uint16) * 16 + barba.astype(np.uint8)
    out[:, :, 1] = np.clip(np.round(t / 1.6 * 255), 0, 255).astype(np.uint8)
    out[:, :, 2] = A[:, :, 3]
    out[:, :, 3] = 255
    out[~op, :2] = 0
    Image.fromarray(out).save(DESTINO / f'{nombre}.png', optimize=True)
    guantes.sort()
    rig['poses'][nombre] = {
        'size': [int(A.shape[1]), int(A.shape[0])], 'anchor': apoyo, 'gloves': guantes,
        'head': info, 'bottom': int(ys.max()), 'baseColors': {str(k): v for k, v in base.items()},
    }
    if vista:
        V = np.zeros_like(A)
        for c, col in VISTA.items():
            V[capa == c, :3] = col
        V[barba, :3] = (255, 120, 0)
        V[:, :, 3] = A[:, :, 3]
        Image.fromarray(V).save(DESTINO.parent / f'_vista-{nombre}.png')
    ancho_pelo = (info['hairBox'][2] - info['hairBox'][0] + 1) if info else None
    return nombre, int(ys.max() - ys.min() + 1), ancho_pelo


def recortar(A0):
    ys, xs = np.where(A0[:, :, 3] >= 200)
    m = 6
    return limpiar(A0[max(0, ys.min() - m):ys.max() + m + 1, max(0, xs.min() - m):xs.max() + m + 1])


def construir(hoja, vista=False, extra=None):
    A0 = np.array(Image.open(hoja).convert('RGBA'))
    if A0[:, :, 3].min() == 255:
        raise SystemExit('La hoja no tiene fondo transparente.')
    DESTINO.mkdir(parents=True, exist_ok=True)
    cajas = figuras(A0)
    if len(cajas) != 9:
        raise SystemExit(f'Se esperaban 9 poses y se encontraron {len(cajas)}.')
    rig = {'version': 2, 'layers': CAPAS, 'poses': {}}
    alto_ref, pelos = None, []
    for nombre, (x0, y0, x1, y1) in zip(NOMBRES, cajas):
        m = 6
        A = limpiar(A0[max(0, y0 - m):y1 + m + 1, max(0, x0 - m):x1 + m + 1])
        n, alto, pelo = procesar(A, nombre, rig, vista)
        if n == 'stand':
            alto_ref = alto
        if pelo:
            pelos.append(pelo)
    for p in rig['poses'].values():
        p['heightPx'] = alto_ref
    if extra:
        # otra escala de dibujo: se iguala por el tamaño de la cabeza (igual en todas las poses)
        nuevos, pelos2 = [], []
        for archivo, nombre in EXTRA.items():
            f = Path(extra) / f'{archivo}.png'
            if not f.exists():
                print('falta', f.name)
                continue
            A1 = np.array(Image.open(f).convert('RGBA'))
            n, _, pelo = procesar(recortar(A1), nombre, rig, vista)
            nuevos.append((archivo, n))
            if pelo:
                pelos2.append(pelo)
        escala = float(np.median(pelos2) / np.median(pelos))
        for _, n in nuevos:
            rig['poses'][n]['heightPx'] = round(alto_ref * escala)
        rig['extra'] = {a: n for a, n in nuevos}
        print('poses nuevas', rig['extra'], 'escala', round(escala, 3))
    (DESTINO / 'rig.json').write_text(json.dumps(rig, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return rig


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('hoja')
    ap.add_argument('--vista', action='store_true')
    ap.add_argument('--extra', help='carpeta con poses sueltas (paquete de poses del arquero)')
    a = ap.parse_args()
    r = construir(a.hoja, a.vista, a.extra)
    for k, p in r['poses'].items():
        print(k, 'guantes', [[round(v) for v in g] for g in p['gloves']], 'cabeza', p['head'] and [round(v) for v in p['head']['center']], 'apoyo', [round(v) for v in p['anchor']], 'alto', p['heightPx'])
