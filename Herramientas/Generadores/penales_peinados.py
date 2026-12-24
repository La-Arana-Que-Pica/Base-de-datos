"""
Shootout Cup · biblioteca de peinados (sistema híbrido, etapa 1: jugadores NO escaneados).

  referencias  Arma el paquete para generar peinados: 3 cabezas canónicas (espalda, tres cuartos
               de espaldas, frente) en 1024×1024, máscaras, anclajes, guías y plantilla visual.
  calva        Valida y normaliza la cabeza calva generada (paso 1) contra la referencia.
  procesar     Toma el peinado entregado (pelo en tonos verdes sobre la cabeza calva, fondo magenta),
               lo alinea por la silueta de cabeza/cuello/hombros (no píxel a píxel), separa el pelo
               por color, limpia halos y lo guarda como tono en grises + alfa (recoloreable).
  prueba       Prueba técnica del procesamiento con el pelo del dibujo base desalineado a propósito.

Sólo lee las ilustraciones del juego; escribe en la carpeta de salida indicada.
"""
from __future__ import annotations

import argparse
import json
import shutil
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
PAQ = ROOT / 'Herramientas' / 'Recursos' / 'Sprites-Penales' / 'paquete-2026-11-17'
LIENZO = 1024
ANCHO_CABEZA = 300          # ancho del cráneo (sin orejas) en la referencia, en px
CENTRO = (512, 430)         # centro del cráneo en la referencia: deja lugar arriba (afro) y abajo (pelo largo)
MAGENTA = (255, 0, 255)

VISTAS = {
    # vista: (archivo fuente, uso en el juego)
    'espalda': (PAQ / 'Pateador' / '01_festejo_transicion.png', 'pateador: espera, festejo, lamento, carrera'),
    'tres_cuartos': (PAQ / 'Pateador' / '09_remate_contacto.png', 'pateador: apoyo, remate, finalización (cara girada a la derecha)'),
    'frente': (PAQ / 'Arquero' / '10_preparacion_referencia.png', 'arquero: todas las poses (en estiradas se rota)'),
}


# ───────────────────────── segmentación de la cabeza ─────────────────────────

def hsv(a: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    rgb = a[..., :3].astype(float) / 255
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn + 1e-9
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    s = np.where(mx > 0, d / (mx + 1e-9), 0)
    return h, s, mx


def segmentar(a: np.ndarray) -> dict[str, np.ndarray]:
    """Pelo (castaño), piel (beige/rosada) y el resto, sólo en píxeles opacos."""
    op = a[..., 3] > 128
    h, s, v = hsv(a)
    pelo = op & (h >= 8) & (h <= 40) & (s > 0.35) & (v < 0.62)
    piel = op & ~pelo & (h >= 5) & (h <= 40) & (s > 0.14) & (s < 0.62) & (v > 0.5)
    # limpiar: componentes chicas
    for m in (pelo, piel):
        lab, n = ndimage.label(m)
        if n:
            tam = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
            m &= np.isin(lab, 1 + np.where(tam >= 30)[0])
    return {'op': op, 'pelo': pelo, 'piel': piel}


def recorte_cabeza(path: Path) -> tuple[Image.Image, dict]:
    """Recorta cabeza, cuello y hombros, y la normaliza: cráneo de ANCHO_CABEZA px centrado."""
    im = Image.open(path).convert('RGBA')
    a = np.asarray(im)
    seg = segmentar(a)
    ys, xs = np.where(seg['op'])
    top = ys.min()
    alto_fig = ys.max() - top
    # zona de la cabeza: franja superior de la figura alrededor del pelo
    franja = np.zeros_like(seg['op'])
    franja[top:top + int(alto_fig * 0.2)] = True
    pelo = seg['pelo'] & franja
    lab, n = ndimage.label(pelo)
    tam = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    pelo = lab == (int(np.argmax(tam)) + 1)
    py, px = np.where(pelo)
    # el cráneo: ancho del pelo en la mitad superior (sin orejas)
    hy0, hy1 = py.min(), py.max()
    cx = float(px.mean())
    filas = (py > hy0 + (hy1 - hy0) * 0.25) & (py < hy0 + (hy1 - hy0) * 0.55)
    ancho = float(np.percentile(px[filas], 98) - np.percentile(px[filas], 2))
    cy = hy0 + ancho * 0.55
    k = ANCHO_CABEZA / ancho
    nw, nh = int(round(im.width * k)), int(round(im.height * k))
    big = im.resize((nw, nh), Image.LANCZOS)
    ox, oy = int(round(CENTRO[0] - cx * k)), int(round(CENTRO[1] - cy * k))
    out = Image.new('RGBA', (LIENZO, LIENZO), (0, 0, 0, 0))
    out.paste(big, (ox, oy), big)
    # recorte inferior: hasta los hombros (lo de abajo no hace falta)
    return out, {'fuente': str(path.relative_to(ROOT)).replace('\\', '/'), 'escala': round(k, 4), 'desplazamiento': [ox, oy]}


def anclajes(img: Image.Image, vista: str = 'espalda') -> tuple[dict, dict[str, np.ndarray]]:
    a = np.asarray(img)
    seg = segmentar(a)
    pelo, piel, op = seg['pelo'], seg['piel'], seg['op']
    lab, n = ndimage.label(pelo)
    tam = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    pelo = lab == (int(np.argmax(tam)) + 1)
    py, px = np.where(pelo)
    cx = int(round(px.mean()))
    corona = [cx, int(py.min())]
    # orejas: piel a los costados del cráneo, a la altura media de la cabeza
    hy0, hy1 = py.min(), py.max()
    zona = np.zeros_like(piel)
    zona[hy0 + int((hy1 - hy0) * 0.35):hy1 + 40] = True
    orejas = {}
    for lado, sel in (('izq', lambda x: x < cx - ANCHO_CABEZA * 0.3), ('der', lambda x: x > cx + ANCHO_CABEZA * 0.3)):
        m = piel & zona
        ys, xs = np.where(m)
        k = sel(xs)
        if k.sum() > 40:
            orejas[lado] = [int(np.median(xs[k])), int(np.median(ys[k]))]
    # nuca (de espaldas) o línea del pelo sobre la frente (de frente): borde inferior del pelo en el centro
    col = pelo[:, cx - 20:cx + 20]
    nuca_y = int(np.where(col.any(1))[0].max())
    # una «oreja» por debajo de la nuca es cuello o mandíbula (la oreja de ese lado no se ve)
    if vista != 'frente':
        orejas = {k: v for k, v in orejas.items() if v[1] < nuca_y}
    if vista == 'frente':
        info = {
            'centroCraneo': list(CENTRO), 'anchoCraneo': ANCHO_CABEZA, 'corona': corona,
            'lineaDelPelo': [cx, nuca_y], 'orejas': orejas,
            'cajaPeloBase': [int(px.min()), int(py.min()), int(px.max()), int(py.max())],
        }
        return info, {'pelo': pelo, 'piel': piel, 'op': op}
    piel_bajo = piel[nuca_y:nuca_y + 160]
    ys, xs = np.where(piel_bajo)
    cuello = None
    if len(ys):
        fila = ys.min() + 25
        xx = xs[ys == min(fila, ys.max())]
        cuello = {'y': int(nuca_y + fila), 'izq': int(xx.min()), 'der': int(xx.max())}
    # cuello de la camiseta: primera fila no piel ni pelo debajo de la nuca, en el centro
    camiseta = op & ~piel & ~pelo
    cc = camiseta[nuca_y:, cx - 10:cx + 10].any(1)
    collar_y = int(nuca_y + np.argmax(cc)) if cc.any() else None
    info = {
        'centroCraneo': list(CENTRO), 'anchoCraneo': ANCHO_CABEZA,
        'corona': corona, 'nuca': [cx, nuca_y], 'orejas': orejas, 'cuello': cuello, 'cuelloCamiseta': collar_y,
        'cajaPeloBase': [int(px.min()), int(py.min()), int(px.max()), int(py.max())],
    }
    return info, {'pelo': pelo, 'piel': piel, 'op': op}


def regiones(info: dict, m: dict[str, np.ndarray]) -> np.ndarray:
    """Zonas donde puede ir el pelo (las usa el código para variantes: rapado de costados, nuca, etc.).

    1 = coronilla, 2 = costado izquierdo, 3 = costado derecho, 4 = nuca, 5 = flequillo/frente
    (sólo vista de frente). Se definen alrededor del cráneo canónico, no del pelo de Beltrán.
    """
    H = W = LIENZO
    yy, xx = np.mgrid[0:H, 0:W]
    cx, cy = info['centroCraneo']
    r = info['anchoCraneo'] / 2
    oy = np.mean([p[1] for p in info['orejas'].values()]) if info['orejas'] else cy + r * 0.5
    reg = np.zeros((H, W), np.uint8)
    halo = ((xx - cx) / (r * 1.75)) ** 2 + ((yy - cy) / (r * 1.85)) ** 2 <= 1      # hasta donde llega un afro
    arriba = yy < oy - r * 0.35
    reg[halo & arriba] = 1
    lado = halo & ~arriba & (yy < oy + r * 0.45)
    reg[lado & (xx < cx - r * 0.55)] = 2
    reg[lado & (xx > cx + r * 0.55)] = 3
    if 'lineaDelPelo' in info:
        # de frente: la «nuca» no se ve; el flequillo cae sobre la frente, hasta las cejas
        fy = info['lineaDelPelo'][1]
        reg[(np.abs(xx - cx) <= r * 0.85) & (yy >= oy - r * 0.35) & (yy < fy + r * 0.3) & ~(reg > 1)] = 5
        return reg
    nuca = (np.abs(xx - cx) <= r * 1.2) & ~arriba & (yy < info['nuca'][1] + r * 1.6) & (reg == 0)
    reg[nuca] = 4
    return reg


COLORES_REG = {1: (255, 196, 0), 2: (0, 170, 255), 3: (0, 230, 140), 4: (255, 80, 160), 5: (170, 120, 255)}


def guia(img: Image.Image, info: dict, reg: np.ndarray, vista: str) -> Image.Image:
    g = Image.new('RGBA', img.size, (236, 236, 236, 255))
    capa = np.zeros((*reg.shape, 4), np.uint8)
    for k, c in COLORES_REG.items():
        capa[reg == k] = (*c, 70)
    g.alpha_composite(Image.fromarray(capa))
    g.alpha_composite(img)
    d = ImageDraw.Draw(g)
    cx, cy = info['centroCraneo']
    r = info['anchoCraneo'] / 2
    d.ellipse((cx - r, cy - r * 1.12, cx + r, cy + r * 1.12), outline=(0, 120, 255, 255), width=2)
    pts = {'corona': info['corona'], **({'nuca': info['nuca']} if 'nuca' in info else {'linea del pelo': info['lineaDelPelo']}), **{f'oreja {k}': v for k, v in info['orejas'].items()}}
    for name, (x, y) in pts.items():
        d.line((x - 12, y, x + 12, y), fill=(255, 0, 0, 255), width=3)
        d.line((x, y - 12, x, y + 12), fill=(255, 0, 0, 255), width=3)
        d.text((x + 14, y - 8), name, fill=(200, 0, 0, 255))
    if info.get('cuelloCamiseta'):
        d.line((cx - 200, info['cuelloCamiseta'], cx + 200, info['cuelloCamiseta']), fill=(120, 120, 120, 255), width=1)
    d.rectangle((0, 0, LIENZO - 1, LIENZO - 1), outline=(80, 80, 80, 255), width=2)
    d.text((14, 12), f'{vista} · {LIENZO}x{LIENZO} · craneo {ANCHO_CABEZA}px · azul = craneo canonico', fill=(40, 40, 40, 255))
    return g


def en_verde(img: Image.Image, pelo: np.ndarray) -> Image.Image:
    """Ejemplo del FORMATO de entrega: el pelo pintado en tonos verdes (conserva luces y sombras)
    sobre la cabeza, fondo magenta. Usa el pelo actual sólo como muestra del formato."""
    a = np.asarray(img).copy()
    lum = a[..., :3].astype(float) @ np.array([0.299, 0.587, 0.114])
    a[pelo, 0] = (lum[pelo] * 0.45).astype(np.uint8)
    a[pelo, 1] = np.clip(lum[pelo] * 1.25, 0, 255).astype(np.uint8)
    a[pelo, 2] = (lum[pelo] * 0.5).astype(np.uint8)
    out = Image.new('RGBA', img.size, (*MAGENTA, 255))
    out.alpha_composite(Image.fromarray(a))
    return out


def referencias(salida: Path) -> Path:
    if salida.exists():
        shutil.rmtree(salida)
    salida.mkdir(parents=True)
    todo = {'lienzo': [LIENZO, LIENZO], 'anchoCraneo': ANCHO_CABEZA, 'centroCraneo': list(CENTRO), 'vistas': {}}
    hojas = []
    for vista, (src, uso) in VISTAS.items():
        img, meta = recorte_cabeza(src)
        info, m = anclajes(img, vista)
        reg = regiones(info, m)
        img.save(salida / f'cabeza_{vista}.png')
        guia(img, info, reg, vista).convert('RGB').save(salida / f'guia_{vista}.png')
        rg = np.zeros((*reg.shape, 4), np.uint8)
        for k, c in COLORES_REG.items():
            rg[reg == k] = (*c, 255)
        Image.fromarray(rg).save(salida / f'regiones_{vista}.png')
        Image.fromarray((m['pelo'] * 255).astype(np.uint8)).save(salida / f'mascara_pelo_actual_{vista}.png')
        en_verde(img, m['pelo']).convert('RGB').save(salida / f'ejemplo_formato_entrega_{vista}.png')
        fondo = Image.new('RGBA', img.size, (*MAGENTA, 255)); fondo.alpha_composite(img)
        fondo.convert('RGB').save(salida / f'cabeza_{vista}_fondo_magenta.png')
        todo['vistas'][vista] = {'uso': uso, **meta, **info}
        hojas.append((vista, img, en_verde(img, m['pelo'])))
    (salida / 'anclajes.json').write_text(json.dumps(todo, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    plantilla_visual(hojas).save(salida / 'plantilla_visual.png')
    estilo_actual().save(salida / 'estilo_del_personaje.png')
    return salida


def damero(size, cell=24):
    a = np.full((size[1], size[0], 3), 255, np.uint8)
    yy, xx = np.mgrid[0:size[1], 0:size[0]]
    a[((yy // cell + xx // cell) % 2) == 1] = 225
    return Image.fromarray(a).convert('RGBA')


def plantilla_visual(hojas) -> Image.Image:
    t = 340
    W, H = 3 * t + 40, len(hojas) * (t + 30) + 60
    out = Image.new('RGB', (W, H), (250, 250, 250))
    d = ImageDraw.Draw(out)
    d.text((10, 10), 'Plantilla: 1) referencia actual  2) cabeza calva (paso 1, a generar)  3) formato de entrega: pelo en tonos VERDES sobre la cabeza calva, fondo MAGENTA, mismo lienzo', fill=(20, 20, 20))
    for i, (vista, img, pelo) in enumerate(hojas):
        y = 40 + i * (t + 30)
        d.text((10, y), vista, fill=(20, 20, 20))
        ref = Image.new('RGBA', img.size, (236, 236, 236, 255)); ref.alpha_composite(img)
        out.paste(ref.resize((t, t)).convert('RGB'), (10, y + 16))
        calva = Image.new('RGBA', img.size, (236, 236, 236, 255))
        dd = ImageDraw.Draw(calva)
        dd.text((380, 500), '(cabeza calva:\n se genera en el paso 1)', fill=(120, 120, 120))
        out.paste(calva.resize((t, t)).convert('RGB'), (20 + t, y + 16))
        out.paste(pelo.resize((t, t)).convert('RGB'), (30 + 2 * t, y + 16))
    return out


def estilo_actual() -> Image.Image:
    fs = ['01_festejo_transicion', '06_carrera_apoyo_derecho', '09_remate_contacto']
    ims = [Image.open(PAQ / 'Pateador' / f'{f}.png').convert('RGBA') for f in fs] + [Image.open(PAQ / 'Arquero' / '10_preparacion_referencia.png').convert('RGBA')]
    h = 700
    ims = [i.resize((int(i.width * h / i.height), h)) for i in ims]
    out = Image.new('RGBA', (sum(i.width for i in ims), h), (255, 255, 255, 255))
    x = 0
    for i in ims:
        out.alpha_composite(i, (x, 0)); x += i.width
    return out.convert('RGB')


# ───────────────────────── procesamiento de entregas ─────────────────────────

VERDE = (60, 150)      # tono (grados) del pelo dibujado como máscara: no se confunde con piel, camiseta ni magenta


def es_pelo_verde(a: np.ndarray) -> np.ndarray:
    h, sat, v = hsv(a)
    return (a[..., 3] > 0) & (h >= VERDE[0]) & (h <= VERDE[1]) & (sat > 0.18) & (v > 0.08)


def quitar_fondo(a: np.ndarray) -> tuple[np.ndarray, str]:
    """Alfa: transparencia real, fondo magenta o damero «falso» (lo que suele exportar una IA)."""
    rgb = a[..., :3].astype(int)
    alpha = a[..., 3].copy()
    if (alpha < 250).mean() > 0.2:
        return alpha, 'transparente'
    mag = (rgb[..., 0] > 190) & (rgb[..., 1] < 90) & (rgb[..., 2] > 190)
    if mag.mean() > 0.2:
        alpha[mag] = 0
        return alpha, 'magenta'
    gris = (np.abs(rgb[..., 0] - rgb[..., 1]) < 8) & (np.abs(rgb[..., 1] - rgb[..., 2]) < 8) & (rgb[..., 0] > 195)
    lab, _ = ndimage.label(gris)
    borde = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    alpha[np.isin(lab, list(borde))] = 0
    return alpha, 'damero/fondo claro'


def limpiar_halo(a: np.ndarray) -> np.ndarray:
    """Sin halos: alfa firme (≥ 200) + 1 px de borde suave que toma el color de adentro."""
    alpha = a[..., 3]
    firme = alpha >= 200
    lab, n = ndimage.label(firme)
    if n:
        tam = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
        firme = np.isin(lab, 1 + np.where(tam >= max(40, tam.max() * 0.01))[0])
    borde = ndimage.binary_dilation(firme) & ~firme & (alpha > 40)
    out = a.copy()
    _, (iy, ix) = ndimage.distance_transform_edt(~firme, return_indices=True)
    out[borde, :3] = a[iy[borde], ix[borde], :3]
    out[..., 3] = 0
    out[firme, 3] = 255
    out[borde, 3] = 128
    return out


def registrar(mov_rgba: np.ndarray, mov_pelo: np.ndarray, ref_rgba: np.ndarray, ref_pelo: np.ndarray) -> np.ndarray:
    """Similitud (escala + traslación) que lleva la imagen entregada al marco de la referencia.

    Compara la imagen en grises (bordes de orejas, cuello, cuello de la camiseta, rasgos), sin el
    pelo de ninguna de las dos: tolera que la IA cambie un poco la cabeza porque busca el mejor
    encaje global, no la igualdad píxel a píxel. Primero escala por búsqueda gruesa y después ECC."""
    import cv2

    def gris(a, pelo):
        g = (a[..., :3].astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)) / 255
        g[(a[..., 3] < 128) | pelo] = 0
        return cv2.GaussianBlur(g, (0, 0), 2)
    fuera = ~ndimage.binary_dilation(ref_pelo | mov_pelo, iterations=10)
    T = gris(ref_rgba, ref_pelo)
    I = gris(mov_rgba, mov_pelo)
    mask = (fuera & (ref_rgba[..., 3] > 0)).astype(np.uint8)
    c = LIENZO / 2
    mejor = None
    # búsqueda gruesa (1/4 de resolución) de escala y traslación
    t4 = cv2.resize(T, (256, 256), interpolation=cv2.INTER_AREA)
    m4 = cv2.resize(mask.astype(np.float32), (256, 256), interpolation=cv2.INTER_AREA) > 0.5
    for sc in np.arange(0.8, 1.26, 0.02):
        M = np.array([[sc, 0, (1 - sc) * c], [0, sc, (1 - sc) * c]], np.float32)
        w = cv2.warpAffine(I, M, (LIENZO, LIENZO), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)
        w4 = cv2.resize(w, (256, 256), interpolation=cv2.INTER_AREA)
        # traslación por correlación de fase sobre la zona válida
        (dx, dy), resp = cv2.phaseCorrelate((t4 * m4).astype(np.float64), (w4 * m4).astype(np.float64))
        if mejor is None or resp > mejor[0]:
            mejor = (resp, sc, dx * 4, dy * 4)
    _, sc, dx, dy = mejor
    W = np.array([[sc, 0, (1 - sc) * c + dx], [0, sc, (1 - sc) * c + dy]], np.float32)
    try:
        _, W = cv2.findTransformECC(T, I, W, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-7), mask, 3)
    except cv2.error:
        pass
    sc = float(np.sqrt(abs(np.linalg.det(W[:, :2]))))
    tx = W[0, 0] * c + W[0, 1] * c + W[0, 2] - sc * c
    ty = W[1, 0] * c + W[1, 1] * c + W[1, 2] - sc * c
    return np.array([[sc, 0, tx], [0, sc, ty]], np.float32)


def a_tono(a: np.ndarray) -> np.ndarray:
    """Tono relativo (sombra < 1 < luz), igual que la plantilla: al pintar, color × tono."""
    lum = a[..., :3].astype(float) @ np.array([0.299, 0.587, 0.114])
    m = a[..., 3] > 0
    ref = np.percentile(lum[m], 60) if m.any() else 1
    return np.clip(lum / max(ref, 1), 0, 1.6)


def procesar(entrada: Path, vista: str, paquete: Path, salida: Path) -> dict:
    """Entrega recomendada: pelo (en tonos verdes) dibujado SOBRE la cabeza de referencia, fondo
    magenta. También acepta sólo el pelo con fondo transparente (sin cabeza no hay registro: se
    asume el mismo encuadre y se verifica que tape la coronilla)."""
    import cv2
    info = json.loads((paquete / 'anclajes.json').read_text(encoding='utf-8'))['vistas'][vista]
    im = Image.open(entrada).convert('RGBA')
    avisos = []
    if im.size != (LIENZO, LIENZO):
        avisos.append(f'lienzo {im.size}: se lleva a {LIENZO}x{LIENZO} sin deformar')
        lado = max(im.size)
        sq = Image.new('RGBA', (lado, lado), (0, 0, 0, 0))
        sq.paste(im, ((lado - im.width) // 2, (lado - im.height) // 2))
        im = sq.resize((LIENZO, LIENZO), Image.LANCZOS)
    a = np.asarray(im).copy()
    alpha, fondo = quitar_fondo(a)
    a[..., 3] = alpha
    verde = es_pelo_verde(a)
    pelo_rgba = a.copy()
    if verde.sum() > 500:
        pelo_rgba[~verde, 3] = 0
        modo = 'pelo verde'
    else:
        modo = 'pelo por color natural'
        if fondo != 'transparente':
            pelo_rgba[~segmentar(a)['pelo'], 3] = 0
    W = np.array([[1, 0, 0], [0, 1, 0]], np.float32)
    cuerpo = (alpha > 128) & ~verde
    if fondo != 'transparente' and cuerpo.sum() > 2000:
        calva = paquete / f'calva_{vista}.png'
        ref = np.asarray(Image.open(calva if calva.exists() else paquete / f'cabeza_{vista}.png'))
        ref_pelo = np.zeros(ref.shape[:2], bool) if calva.exists() else segmentar(ref)['pelo']
        W = registrar(a, pelo_rgba[..., 3] > 0, ref, ref_pelo)
    else:
        avisos.append('sin cabeza en la imagen: se asume el mismo encuadre de la referencia')
    out = cv2.warpAffine(pelo_rgba, W, (LIENZO, LIENZO), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderValue=(0, 0, 0, 0))
    o = limpiar_halo(out)
    t = a_tono(o)
    # control: el pelo tiene que tapar la parte de arriba del cráneo canónico
    cx, cy = info['centroCraneo']
    r = info['anchoCraneo'] / 2
    yy, xx = np.mgrid[0:LIENZO, 0:LIENZO]
    tapa = (((xx - cx) / r) ** 2 + ((yy - cy) / (r * 1.12)) ** 2 <= 1) & (yy < cy - r * 0.3)
    cubre = float(((o[..., 3] > 0) & tapa).sum() / max(1, tapa.sum()))
    gris = np.dstack([np.clip(t / 1.6 * 255, 0, 255).astype(np.uint8)] * 3 + [o[..., 3]])
    salida.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(gris).save(salida)          # recurso final: tono en gris + alfa (se recolorea en el juego)
    return {'fondo': fondo, 'modo': modo, 'escala': round(float(W[0, 0]), 3),
            'desplazamiento': [round(float(W[0, 2]), 1), round(float(W[1, 2]), 1)],
            'cubreCoronilla': round(cubre, 3), 'avisos': avisos, 'ok': cubre > 0.85}


def prueba(paquete: Path, carpeta: Path) -> list[dict]:
    """Prueba técnica: el pelo del dibujo base, pintado de verde, sobre la cabeza con fondo magenta,
    movido y escalado (y con la cabeza levemente alterada), tiene que volver a su lugar sin halos."""
    import cv2
    carpeta.mkdir(parents=True, exist_ok=True)
    res = []
    for vista in VISTAS:
        cab = np.asarray(Image.open(paquete / f'cabeza_{vista}.png')).copy()
        seg = segmentar(cab)
        ref_pelo = seg['pelo']
        verde = cab.copy()
        lum = cab[..., :3].astype(float) @ np.array([0.299, 0.587, 0.114])
        verde[ref_pelo, 0] = (lum[ref_pelo] * 0.45).astype(np.uint8)
        verde[ref_pelo, 1] = np.clip(lum[ref_pelo] * 1.25, 0, 255).astype(np.uint8)
        verde[ref_pelo, 2] = (lum[ref_pelo] * 0.5).astype(np.uint8)
        casos = {'movido': (1.12, 25, -18, False), 'achicado': (0.88, -20, 22, False), 'cabeza_alterada': (1.05, 12, 8, True)}
        for caso, (sc, dx, dy, altera) in casos.items():
            img = verde.copy()
            if altera:
                # la IA «redibuja» la cabeza: piel más clara y orejas un poco más grandes
                img[seg['piel'], :3] = np.clip(img[seg['piel'], :3].astype(int) + 18, 0, 255)
                orejas = ndimage.binary_dilation(seg['piel'] & (np.mgrid[0:LIENZO, 0:LIENZO][0] < 600), iterations=4) & ~ref_pelo
                img[orejas] = img[seg['piel']].mean(0).astype(np.uint8)
            M = np.array([[sc, 0, (1 - sc) * 512 + dx], [0, sc, (1 - sc) * 512 + dy]], np.float32)
            mov = cv2.warpAffine(img, M, (LIENZO, LIENZO), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
            base = Image.new('RGBA', (LIENZO, LIENZO), (*MAGENTA, 255))
            base.alpha_composite(Image.fromarray(mov))
            entrada = carpeta / f'entrada_{vista}_{caso}.png'
            base.save(entrada)
            salida = carpeta / f'salida_{vista}_{caso}.png'
            rep = procesar(entrada, vista, paquete, salida)
            sa = np.asarray(Image.open(salida))[..., 3] > 128
            iou = (sa & ref_pelo).sum() / max(1, (sa | ref_pelo).sum())
            res.append({'vista': vista, 'caso': caso, 'iou': round(float(iou), 3), **rep})
    return res


def calva(entrada: Path, vista: str, paquete: Path) -> dict:
    """Valida la cabeza calva generada: tiene que mantener encuadre, escala y orejas/cuello/camiseta
    de la referencia. Se registra contra la referencia (sin el pelo) y se guarda normalizada como
    calva_<vista>.png (fondo transparente). Si la IA la movió o la agrandó, queda corregida."""
    import cv2
    im = Image.open(entrada).convert('RGBA')
    if im.size != (LIENZO, LIENZO):
        lado = max(im.size)
        sq = Image.new('RGBA', (lado, lado), (0, 0, 0, 0)); sq.paste(im, ((lado - im.width) // 2, (lado - im.height) // 2))
        im = sq.resize((LIENZO, LIENZO), Image.LANCZOS)
    a = np.asarray(im).copy()
    alpha, fondo = quitar_fondo(a)
    a[..., 3] = alpha
    ref = np.asarray(Image.open(paquete / f'cabeza_{vista}.png'))
    rp = segmentar(ref)['pelo']
    W = registrar(a, np.zeros(a.shape[:2], bool), ref, rp)
    out = cv2.warpAffine(a, W, (LIENZO, LIENZO), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderValue=(0, 0, 0, 0))
    out = limpiar_halo(out)
    # control: ¿quedó pelo? (castaño o verde) y ¿el cráneo respeta el óvalo canónico?
    resto = segmentar(out)['pelo'] | es_pelo_verde(out)
    info = json.loads((paquete / 'anclajes.json').read_text(encoding='utf-8'))['vistas'][vista]
    cx, cy = info['centroCraneo']; r = info['anchoCraneo'] / 2
    ys, xs = np.where(out[..., 3] > 0)
    top = int(ys[np.abs(xs - cx) < 20].min()) if len(ys) else 0
    Image.fromarray(out).save(paquete / f'calva_{vista}.png')
    rep = {'vista': vista, 'fondo': fondo, 'escala': round(float(W[0, 0]), 3),
           'desplazamiento': [round(float(W[0, 2]), 1), round(float(W[1, 2]), 1)],
           'peloQueQueda': int(resto.sum()), 'topeCraneo': top, 'topeEsperado': round(cy - r * 1.12),
           'ok': abs(W[0, 0] - 1) < 0.08 and resto.sum() < 800 and abs(top - (cy - r * 1.12)) < r * 0.2}
    return rep


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)
    r = sub.add_parser('referencias'); r.add_argument('salida'); r.add_argument('--zip')
    p = sub.add_parser('procesar'); p.add_argument('entrada'); p.add_argument('vista', choices=list(VISTAS)); p.add_argument('paquete'); p.add_argument('salida')
    t = sub.add_parser('prueba'); t.add_argument('paquete'); t.add_argument('carpeta')
    c = sub.add_parser('calva'); c.add_argument('entrada'); c.add_argument('vista', choices=list(VISTAS)); c.add_argument('paquete')
    a = ap.parse_args()
    if a.cmd == 'referencias':
        out = referencias(Path(a.salida))
        if a.zip:
            with zipfile.ZipFile(a.zip, 'w', zipfile.ZIP_DEFLATED) as z:
                for f in sorted(out.iterdir()):
                    z.write(f, f.name)
        print('OK', out)
    elif a.cmd == 'procesar':
        print(json.dumps(procesar(Path(a.entrada), a.vista, Path(a.paquete), Path(a.salida)), ensure_ascii=False))
    elif a.cmd == 'calva':
        print(json.dumps(calva(Path(a.entrada), a.vista, Path(a.paquete)), ensure_ascii=False))
    else:
        for row in prueba(Path(a.paquete), Path(a.carpeta)):
            print(json.dumps(row, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
