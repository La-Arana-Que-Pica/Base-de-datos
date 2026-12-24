"""
Shootout Cup · cabezas automáticas (prototipo experimental, NO toca el juego).

Genera la cabeza de cada futbolista en las vistas que usan los sprites, sin dibujo manual:
  • Forma y rasgos 3D: la cabeza real de PES 2018 (escaneada, o armada con el editor), con los
    lectores de penales_retratos.py. Las tres vistas salen del MISMO modelo → misma persona.
  • Colores: la miniface actual del jugador (piel, pelo, barba), para que se parezca a cómo
    luce hoy y no a la textura de 2018.
  • Estilo: colores planos con sombreado suave en dos tonos y contorno del propio color, como
    los personajes aprobados (sin tinta negra gruesa, sin textura fotográfica en cuello/nuca).
Vistas: frente (arquero), tres_cuartos (pateador girado: apoyo, remate, carrera…; los zurdos se
espejan) y espalda (espera, festejo, lamento).

Resultado por jugador (caché, se reutiliza): LAqP-externo/Salidas/<proyecto>/cabezas/<ID>/<vista>.png + meta.json

Uso:
  python Herramientas/Generadores/penales_cabezas.py generar ID [ID ...] [--forzar]
  python Herramientas/Generadores/penales_cabezas.py hoja SALIDA_DIR ID [ID ...]   (comparación + sprites)
"""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import penales_retratos as pr  # noqa: E402
from externo import salidas  # noqa: E402

ROOT = pr.ROOT
DB = ROOT / 'database'
CACHE = salidas(ROOT) / 'cabezas'
VERSION = 1
SIZE = 512                       # lado del render (luego se reduce)
SPAN, CY, HEAD_Y = 0.46, 1.70, 1.69    # encuadre fijo (m): de los hombros a lo alto de un afro
VISTAS = {'frente': 0.0, 'tres_cuartos': 140.0, 'espalda': 180.0}
pr.KIND_ID.setdefault('face', 5)


def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ───────────────────────── colores desde la miniface ─────────────────────────

def miniface_path(pid):
    for d in ('players', 'pes_original_minifaces'):
        p = ROOT / 'img' / d / f'player_{pid}.webp'
        if p.exists():
            return p
    return None


def paleta_miniface(path):
    """Piel, pelo y barba de la miniface (128×128, recorte con transparencia, encuadre normalizado).
    Devuelve None en lo que no se pueda medir con confianza (el render usa entonces la textura)."""
    im = np.asarray(Image.open(path).convert('RGBA')).astype(float)
    H, W = im.shape[:2]
    rgb, a = im[..., :3], im[..., 3] > 200
    ycc = cv2.cvtColor(im[..., :3].astype(np.uint8), cv2.COLOR_RGB2YCrCb).astype(float)
    piel = a & (ycc[..., 1] > 133) & (ycc[..., 1] < 180) & (ycc[..., 2] > 77) & (ycc[..., 2] < 135)
    yy, xx = np.mgrid[0:H, 0:W] / H
    lum = rgb @ [0.299, 0.587, 0.114]
    # mejillas: banda bajo los ojos, a los costados de la nariz
    mej = piel & (yy > 0.52) & (yy < 0.66) & (np.abs(xx - 0.5) > 0.08) & (np.abs(xx - 0.5) < 0.2)
    if mej.sum() < 20:
        mej = piel & (yy > 0.4) & (yy < 0.7)
    out = {'skin': None, 'hair': None, 'beard': None, 'bald': False}
    if mej.sum() >= 20:
        out['skin'] = np.median(rgb[mej], 0)
    sk = out['skin'] if out['skin'] is not None else np.median(rgb[a & (yy > 0.45) & (yy < 0.7)], 0)
    sl = float(sk @ [0.299, 0.587, 0.114])
    # pelo: parte de arriba de la cabeza que no es piel
    cols = np.where(a[int(H * 0.45)])[0]
    x0, x1 = (cols.min() / W, cols.max() / W) if len(cols) else (0.3, 0.7)
    filas = np.where(a.any(1))[0]
    top = filas.min() / H if len(filas) else 0.1
    arriba = a & (yy >= top + 0.03) & (yy < top + 0.12) & (np.abs(xx - 0.5) < 0.18)   # sin el borde del recorte
    dif = np.linalg.norm(rgb - sk, axis=-1)
    pelo = arriba
    if arriba.sum() > 30 and np.median(dif[arriba]) > 30:
        px = rgb[pelo]
        # mediana del 60 % central en luminancia (sin brillos ni sombras)
        l = px @ [0.299, 0.587, 0.114]
        lo, hi = np.percentile(l, [45, 90])          # el recorte oscurece: se toman los tonos medios-altos
        out['hair'] = np.median(px[(l >= lo) & (l <= hi)], 0)
    elif arriba.sum():
        out['bald'] = True
    # barba: mentón y mandíbula más oscuros que la piel
    men = a & (yy > 0.78) & (yy < 0.88) & (np.abs(xx - 0.5) < 0.13)       # mentón, bajo la boca
    rojo = rgb[..., 0] > rgb[..., 1] * 1.35
    osc = men & (lum < sl * 0.55)
    if men.sum() and osc.sum() > 0.35 * men.sum():
        out['beard'] = np.median(rgb[osc], 0)
        out['beardCover'] = float(osc.sum() / men.sum())
    return out


# ───────────────────────── render 3D ─────────────────────────

def malla_jugador(A, M, presets, pid, ap):
    skin_rgb = np.array([int(presets['skin'].get(ap.get('Skin Colour', '3'), '#c19572')[i:i + 2], 16) for i in (1, 3, 5)], float)
    if A.faces.has(pid):
        meshes, own = pr.scan_head(A, pid, ap)
        src = 'escaneada'
        if not own:
            meshes += pr.eyes(A, ap)
    else:
        meshes, name = pr.editor_head(A, M, ap, skin_rgb)
        src = f'editor ({name})'
        meshes += pr.eyes(A, ap)
    # zona de la cara (para detectar barba, cejas y labios sólo ahí, no en el cuello)
    out = []
    for m in meshes:
        if m['kind'] != 'skin':
            out.append(m); continue
        T = m['tri']; c = m['pos'][T].mean(1)
        cara = (c[:, 1] > HEAD_Y - 0.105) & (c[:, 1] < HEAD_Y + 0.06) & (c[:, 2] > 0.035)
        for sel, kind in ((cara, 'face'), (~cara, 'skin')):
            if sel.any():
                out.append({**m, 'tri': T[sel], 'kind': kind})
    return out, src


def girar(meshes, grados):
    t = np.radians(grados)
    R = np.array([[np.cos(t), 0, np.sin(t)], [0, 1, 0], [-np.sin(t), 0, np.cos(t)]])
    piv = np.array([0.0, 0.0, 0.03])
    return [{**m, 'pos': (m['pos'] - piv) @ R.T + piv, 'nrm': m['nrm'] @ R.T} for m in meshes]


def render(meshes, grados, size=SIZE):
    return pr.rasterize(girar(meshes, grados), 'front', size, window=(CY, SPAN))


# ───────────────────────── estilo del juego ─────────────────────────

def cerrar_pelo(alb, kind, zb):
    """Pelo con transparencias (escaneadas): cierra la máscara para no dejar huecos."""
    hair0 = kind == 2
    if not hair0.any():
        return alb, kind
    closed = cv2.morphologyEx(hair0.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) > 0
    fill = closed & ~hair0 & (kind != 4) & (kind != 5)
    alb = alb.copy(); kind = kind.copy()
    alb[fill] = np.median(alb[hair0], 0); kind[fill] = 2
    # huecos del pelo sobre el fondo: también
    return alb, kind


def estilizar(buf, pal, out_size=256):
    alb, lig, kind, zb = buf
    alb, kind = cerrar_pelo(alb, kind, zb)
    mask = kind > 0
    # huecos finos entre piezas
    closed = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    holes = closed & ~mask
    if holes.any():
        near = cv2.dilate(kind, np.ones((5, 5), np.uint8))
        kind = np.where(holes, near, kind).astype(np.uint8)
        lig = np.where(holes, cv2.dilate(lig.astype(np.float32), np.ones((5, 5), np.uint8)), lig)
        alb = cv2.inpaint(np.clip(alb, 0, 255).astype(np.uint8), holes.astype(np.uint8), 3, cv2.INPAINT_TELEA).astype(float)
        mask = kind > 0
    lum = alb @ np.array([0.299, 0.587, 0.114])
    cara = kind == 5
    pielm = (kind == 1) | cara | (kind == 3)
    tex_skin = np.median(alb[cara if cara.sum() > 50 else pielm], 0) if pielm.any() else np.array([200, 150, 120.])
    skin = pal.get('skin'); skin = np.asarray(skin if skin is not None else tex_skin, float)
    hair = pal.get('hair')
    tex_hair = np.median(alb[kind == 2], 0) if (kind == 2).any() else skin * 0.4
    hair = np.asarray(hair if hair is not None else tex_hair, float)
    ref = np.median(lum[cara]) if cara.sum() > 50 else (np.median(lum[pielm]) if pielm.any() else 128)
    rel = np.where(cara, lum / max(ref, 1), 1.0)
    rel_s = cv2.GaussianBlur(rel.astype(np.float32), (0, 0), 1.2)
    # vello facial (barba, cejas, bigote) y labios, leídos de la textura de la cara
    con_barba = pal.get('beard') is not None or not pal
    vello = (ss(0.80, 0.55, rel_s) if con_barba else ss(0.55, 0.40, rel_s)) * cara
    # pelo pintado sobre el cuero cabelludo (rapados, degradés, nuca): piel oscura por encima de la nuca
    Hh = lum.shape[0]
    yw = CY + SPAN * (0.5 - (np.arange(Hh)[:, None] + 0.5) / Hh)
    relp = np.where(kind == 1, lum / max(ref, 1), 1.0)
    relp = cv2.GaussianBlur(relp.astype(np.float32), (0, 0), 1.5)
    pint = ss(0.78, 0.5, relp) * (kind == 1) * ss(HEAD_Y - 0.075, HEAD_Y - 0.06, yw)
    vello = cv2.GaussianBlur(vello.astype(np.float32), (0, 0), 1.0)
    r, g, b = alb[..., 0], alb[..., 1], alb[..., 2]
    labio = cara & (r > g * 1.32) & (rel_s > 0.55) & (rel_s < 0.98)
    labio = cv2.morphologyEx(labio.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    beard = pal.get('beard')
    beard = np.asarray(beard, float) if beard is not None else hair * 0.85
    # sombreado: dos tonos con transición suave + un brillo leve (estilo aprobado)
    luz = 0.80 + 0.20 * ss(0.02, 0.30, lig) + 0.05 * ss(0.62, 0.82, lig)
    col = np.zeros(alb.shape, float)
    col[pielm] = skin
    # relieve suave de la textura en la cara (nariz, ojeras) para que se reconozca
    det = np.clip(rel_s, 0.82, 1.08) ** 0.6
    col *= np.where(cara, det, 1.0)[..., None]
    col = col * (1 - vello[..., None]) + beard * vello[..., None]
    col[labio] = col[labio] * 0.55 + np.array([196, 110, 100]) * 0.45
    col = col * (1 - pint[..., None]) + hair * pint[..., None]
    pel = kind == 2
    if pel.any():
        hl = lum[pel] / max(np.median(lum[pel]), 1)
        col[pel] = hair * np.clip(hl, 0.8, 1.2)[:, None] ** 0.5
    ojo = kind == 4
    col[ojo] = alb[ojo]
    col = col * np.where(ojo, 1.0, luz)[..., None]
    # contorno del propio color (más oscuro), en la silueta y en saltos de profundidad/material
    km = np.where((kind == 3) | (kind == 5), 1, kind).astype(np.uint8)
    z = np.where(mask, zb, -10.0).astype(np.float32)
    H, W = z.shape
    zp = np.pad(z, 1, mode='edge'); kp = np.pad(km, 1, mode='edge')
    borde = np.zeros((H, W), bool)
    for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        zn = zp[1 + dy:1 + dy + H, 1 + dx:1 + dx + W]; kn = kp[1 + dy:1 + dy + H, 1 + dx:1 + dx + W]
        borde |= (np.abs(z - zn) > 0.012) & ((km != kn) | (km == 2))
    borde &= mask
    borde = cv2.dilate(borde.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    rgba = np.zeros((H, W, 4), np.float32)
    rgba[..., :3] = np.clip(col, 0, 255)
    oscuro = cv2.erode(rgba[..., :3], np.ones((5, 5), np.uint8)) * 0.55
    rgba[borde, :3] = oscuro[borde]
    rgba[..., 3] = np.where(mask | borde, 255, 0)
    im = Image.fromarray(rgba.astype(np.uint8))
    return im.resize((out_size, out_size), Image.LANCZOS)


# ───────────────────────── generación con caché ─────────────────────────

_CTX = {}


def contexto():
    if not _CTX:
        _CTX['A'] = pr.Assets(); _CTX['M'] = pr.Montage(_CTX['A']); _CTX['presets'] = pr.pa.load_presets()
        _CTX['ap'] = {r['Id']: r for r in csv.DictReader(open(DB / 'All appeaarances exported.csv', encoding='utf-8-sig'), delimiter=';')}
    return _CTX


def generar(pid, forzar=False, size=256):
    d = CACHE / str(pid)
    meta_p = d / 'meta.json'
    if not forzar and meta_p.exists():
        meta = json.loads(meta_p.read_text(encoding='utf-8'))
        if meta.get('version') == VERSION and all((d / f'{v}.png').exists() for v in VISTAS):
            return meta
    c = contexto()
    ap = c['ap'][str(pid)]
    meshes, src = malla_jugador(c['A'], c['M'], c['presets'], str(pid), ap)
    mf = miniface_path(pid)
    pal = paleta_miniface(mf) if mf else {}
    d.mkdir(parents=True, exist_ok=True)
    for v, gr in VISTAS.items():
        estilizar(render(meshes, gr), pal, size).save(d / f'{v}.png')
    j = lambda x: None if x is None else [int(round(float(t))) for t in x]
    meta = {'version': VERSION, 'id': str(pid), 'fuente3d': src, 'miniface': mf.name if mf else None,
            'paleta': {k: j(pal.get(k)) for k in ('skin', 'hair', 'beard')}, 'calvo': bool(pal.get('bald')),
            'encuadre': {'span': SPAN, 'centroY': CY, 'cabezaY': HEAD_Y, 'lado': size}}
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding='utf-8')
    return meta


# ───────────────────────── integración con las plantillas de sprites ─────────────────────────

POSE_VISTA = {'idle': 'espalda', 'celebrate': 'espalda', 'lament': 'espalda', 'lamentMid': 'espalda',
              'crouch': 'tres_cuartos', 'run0': 'tres_cuartos', 'run2': 'tres_cuartos', 'plant': 'tres_cuartos',
              'kick': 'tres_cuartos', 'follow': 'tres_cuartos', 'celebrateMid': 'tres_cuartos'}
ANCHO_CABEZA_M = 0.17     # ancho del pelo de la plantilla en metros de PES (calibrado en la espera)
CENTRO_K = 0.92           # altura de HEAD_Y: tope del pelo + K·ancho del pelo (≈ altura de las orejas)


def plantilla_color(tpl_dir, pose, rig):
    m = rig['poses'][pose]
    a = np.asarray(Image.open(tpl_dir / f'{pose}.png').convert('RGBA')).astype(float)
    lay = a[..., 0].astype(int) >> 4
    tone = a[..., 1] / 255 * 1.6
    out = np.zeros(a.shape[:2] + (4,), np.float32)
    for L, c in m['baseColors'].items():
        s = lay == int(L)
        c = np.array(c, float)
        t = tone[s][:, None]
        out[s, :3] = np.where(t <= 1, c * t, c + (255 - c) * np.minimum(1, t - 1))
    out[..., 3] = a[..., 2]
    return out, lay


def integrar_pateador(cabezas, pose, rig, tpl_dir):
    """Reemplaza la cabeza de la plantilla por la generada: cabeza → cuerpo (la camiseta tapa el
    cuello) → manos que pasan por delante de la cabeza (lamento)."""
    body, lay = plantilla_color(tpl_dir, pose, rig)
    H, W = lay.shape
    alpha = body[..., 3] > 0
    pelo = alpha & (lay == 2)
    ys, xs = np.where(pelo)
    hx0, hx1, hy0, hy1 = xs.min(), xs.max(), ys.min(), ys.max()
    hw = hx1 - hx0
    ropa = alpha & ~np.isin(lay, [1, 2])
    tope = np.where(ropa.any(0), np.argmax(ropa, 0), H)          # cuello de la camiseta por columna
    yy, xx = np.mgrid[0:H, 0:W]
    zona = (xx > hx0 - 0.15 * hw) & (xx < hx1 + 0.15 * hw) & (yy < tope[None, :] + 2)
    piel = alpha & (lay == 1)
    mano = piel & zona & (yy < hy0 + 0.55 * (hy1 - hy0)) & (xx > hx0 + 0.05 * hw) & (xx < hx1 - 0.05 * hw)
    mano = cv2.morphologyEx(mano.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)) > 0
    quitar = (pelo | (piel & zona)) & ~mano
    cuerpo = body.copy(); cuerpo[quitar, 3] = 0
    cab = cabezas[POSE_VISTA.get(pose, 'espalda')]
    ppm = hw / ANCHO_CABEZA_M
    lado = cab.width
    esc = ppm * SPAN / lado
    nuevo = cab.resize((max(1, round(lado * esc)),) * 2, Image.LANCZOS)
    # centro de la cabeza PES en la imagen de la cabeza
    cy_img = (0.5 - (HEAD_Y - CY) / SPAN) * nuevo.height
    cx = (hx0 + hx1) / 2; cy = hy0 + CENTRO_K * hw
    lienzo = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    lienzo.alpha_composite(nuevo, (int(round(cx - nuevo.width / 2)), int(round(cy - cy_img)))) if True else None
    out = lienzo
    out.alpha_composite(Image.fromarray(np.clip(cuerpo, 0, 255).astype(np.uint8)))
    manos = body.copy(); manos[~mano, 3] = 0
    out.alpha_composite(Image.fromarray(np.clip(manos, 0, 255).astype(np.uint8)))
    return out, (hx0, hy0, hx1, hy1)


def integrar_arquero(cab, rig, tpl_dir, pose='ready'):
    m = rig['poses'][pose]
    a = np.asarray(Image.open(tpl_dir / f'{pose}.png').convert('RGBA')).astype(float)
    lay = a[..., 0].astype(int) >> 4
    tone = a[..., 1] / 255 * 1.6
    out = np.zeros(a.shape[:2] + (4,), np.float32)
    for L, c in m.get('baseColors', {}).items():
        s = lay == int(L); c = np.array(c, float); t = tone[s][:, None]
        out[s, :3] = np.where(t <= 1, c * t, c + (255 - c) * np.minimum(1, t - 1))
    out[..., 3] = a[..., 2]
    hd = m['head']
    H, W = lay.shape
    yy, xx = np.mgrid[0:H, 0:W]
    cxh, cyh = hd['center']; r = hd['radius']
    zona = np.hypot(xx - cxh, yy - cyh) < r * 1.35
    quitar = (out[..., 3] > 0) & np.isin(lay, [1, 2, 8]) & zona & (yy < cyh + r * 1.0)
    out[quitar, 3] = 0
    ppm = 2 * r / 0.23
    esc = ppm * SPAN / cab.width
    nuevo = cab.resize((max(1, round(cab.width * esc)),) * 2, Image.LANCZOS)
    cy_img = (0.5 - (HEAD_Y - CY) / SPAN) * nuevo.height
    lienzo = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    lienzo.alpha_composite(nuevo, (int(round(cxh - nuevo.width / 2)), int(round(cyh + 0.45 * r - cy_img))))
    lienzo.alpha_composite(Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)))
    return lienzo


def hoja(salida: Path, ids):
    salida.mkdir(parents=True, exist_ok=True)
    tp = ROOT / 'assets' / 'penales' / 'pateadores' / 'plantilla'
    ta = ROOT / 'assets' / 'penales' / 'arqueros' / 'plantilla'
    rig = json.loads((tp / 'rig.json').read_text(encoding='utf-8'))
    riga = json.loads((ta / 'rig.json').read_text(encoding='utf-8'))
    pl = {r['Id']: r for r in csv.DictReader(open(DB / 'All players exported.csv', encoding='utf-8-sig'), delimiter=';')}
    try:
        F = ImageFont.truetype('arial.ttf', 22); f2 = ImageFont.truetype('arial.ttf', 15)
    except OSError:
        F = f2 = ImageFont.load_default()
    poses = ['idle', 'plant', 'kick', 'celebrate', 'lament']
    filas = []
    for pid in ids:
        meta = generar(pid)
        d = CACHE / str(pid)
        cab = {v: Image.open(d / f'{v}.png').convert('RGBA') for v in VISTAS}
        mf = miniface_path(pid)
        fila = Image.new('RGBA', (2400, 330), (226, 232, 238, 255))
        g = ImageDraw.Draw(fila)
        name = pl.get(str(pid), {}).get('Name', pid)
        g.text((12, 8), f'{name} · ID {pid} · 3D: {meta["fuente3d"]}', fill=(20, 20, 20), font=F)
        x = 12
        if mf:
            fila.alpha_composite(Image.open(mf).convert('RGBA').resize((240, 240)), (x, 50))
        g.text((x, 300), 'miniface', fill=(60, 60, 60), font=f2); x += 260
        for v in VISTAS:
            fila.alpha_composite(cab[v].resize((240, 240)), (x, 50)); g.text((x, 300), v, fill=(60, 60, 60), font=f2); x += 250
        # pateador en poses (recorte superior, misma escala)
        for p in poses:
            im, (hx0, hy0, hx1, hy1) = integrar_pateador(cab, p, rig, tp)
            cx = (hx0 + hx1) // 2
            crop = im.crop((cx - 150, 0, cx + 150, 300)).resize((220, 220), Image.LANCZOS)
            fila.alpha_composite(crop, (x, 60)); g.text((x, 300), p, fill=(60, 60, 60), font=f2); x += 225
        k = integrar_arquero(cab['frente'], riga, ta)
        fila.alpha_composite(k.crop((20, 0, 123, 103)).resize((220, 220), Image.LANCZOS), (x, 60))
        g.text((x, 300), 'arquero', fill=(60, 60, 60), font=f2)
        filas.append(fila)
        # sprite completo de la espera y del remate, a tamaño de plantilla
        for p in ('idle', 'kick'):
            integrar_pateador(cab, p, rig, tp)[0].save(salida / f'{pid}_{p}.png')
        print('ok', pid, name, meta['fuente3d'], meta['paleta'], flush=True)
    out = Image.new('RGBA', (2400, 330 * len(filas)), (255, 255, 255, 255))
    for i, f in enumerate(filas):
        out.alpha_composite(f, (0, 330 * i))
    out.convert('RGB').save(salida / 'comparacion_cabezas.png')


def main(argv):
    if not argv:
        print(__doc__); return 1
    if argv[0] == 'generar':
        forzar = '--forzar' in argv
        for pid in [a for a in argv[1:] if a != '--forzar']:
            m = generar(pid, forzar)
            print(pid, m['fuente3d'], m['paleta'])
        return 0
    if argv[0] == 'hoja':
        hoja(Path(argv[1]), argv[2:])
        return 0
    print(__doc__); return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
