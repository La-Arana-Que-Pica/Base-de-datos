"""
Shootout Cup · cabezas automáticas v2 (experimental, NO toca el juego): la apariencia sale de la
MINIFACE, no del modelo 3D de PES ni de los atributos del EDIT.

Procedimiento (todo local, Stable Diffusion 1.5 en la GPU):
  1. Referencia: la miniface se estiliza (img2img guiado por los bordes de la foto con ControlNet
     Canny) → cabeza de frente en historieta que conserva rasgos, barba, corte y color.
  2. Giro: hoja de 3 paneles [frente fijo | tres cuartos de espalda | espalda]. Los dos paneles
     nuevos se pintan por inpainting EN LA MISMA IMAGEN que el frente (el modelo ve la referencia
     y copia pelo, color y estilo), con IP-Adapter alimentado por la referencia y un maniquí
     genérico (elipsoide, sin rasgos) que sólo indica hacia dónde mira la cabeza (ControlNet Depth).
  3. Post-proceso automático: fondo → transparencia, recorte, misma escala y altura de orejas en
     las tres vistas (el formato del prototipo 1, para reutilizar su integración con las poses).
Nada de PES se usa como forma ni como reemplazo si algo falla: un jugador que falla queda sin
cabeza y se informa.

Caché por jugador: LAqP-externo/Salidas/<proyecto>/cabezas_ia/<ID>/ (frente, tres_cuartos, espalda,
referencia, hoja de giro y meta.json con semilla y parámetros).

Uso:
  python Herramientas/Generadores/penales_cabezas_ia.py generar ID [ID ...] [--forzar] [--semilla N]
  python Herramientas/Generadores/penales_cabezas_ia.py hoja SALIDA_DIR ID [ID ...]
Modelos (gratuitos, ~8 GB, en D:/IA-modelos/hf): Lykon/dreamshaper-8 (+inpainting),
lllyasviel/control_v11p_sd15_canny y control_v11f1p_sd15_depth, h94/IP-Adapter (plus).
"""
from __future__ import annotations

import csv
import json
import os
import sys
import time
from pathlib import Path

os.environ.setdefault('HF_HOME', 'D:/IA-modelos/hf')
os.environ.setdefault('HF_HUB_OFFLINE', '1')

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from externo import salidas  # noqa: E402
import penales_cabezas as v1  # noqa: E402  (miniface por ID, integración con poses, encuadre)

ROOT = v1.ROOT
DB = ROOT / 'database'
CACHE = salidas(ROOT) / 'cabezas_ia'
VERSION = 3
P = 512                      # lado de cada panel
VISTAS = ('frente', 'tres_cuartos', 'espalda')
GIRO = {'frente': 0.0, 'tres_cuartos': 140.0, 'espalda': 180.0}
MARGEN = 70                  # px alrededor del maniquí donde la IA puede dibujar pelo

ESTILO = ('2d cartoon illustration, flat colors, soft cel shading, clean shapes, thin outline, '
          'game character art, plain white background')
NEGATIVO = ('photo, photorealistic, realistic skin texture, 3d render, text, watermark, logo, frame, border, '
            'blurry, deformed, extra heads, hat, cap, headband, hands, multiple people, cropped head, gray background, wall, shadow')


# ───────────────────────── maniquí genérico (sólo orientación) ─────────────────────────

def maniqui(grados, size=P):
    """Profundidad de una cabeza genérica (elipsoide + cuello + hombros), sin rasgos ni pelo."""
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    u = (xs - size / 2) / size; v = (ys - size * 0.40) / size      # encuadre de las minifaces
    t = np.radians(grados)
    best = np.full((size, size), -9.0, np.float32)
    zs = np.linspace(0.7, -0.7, 200, dtype=np.float32)
    E = lambda x, y, z, c, r: ((x - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2 < 1
    for z in zs:
        # punto de cámara → cabeza (giro alrededor del eje vertical; +z = hacia donde mira la cara)
        x = u * np.cos(t) - z * np.sin(t); zz = u * np.sin(t) + z * np.cos(t); y = v
        cab = E(x, y, zz, (0, 0, 0), (0.25, 0.31, 0.28))
        nariz = E(x, y, zz, (0, 0.06, 0.27), (0.035, 0.07, 0.06))
        menton = E(x, y, zz, (0, 0.2, 0.13), (0.15, 0.12, 0.13))
        orejas = E(np.abs(x), y, zz, (0.245, 0.04, -0.02), (0.035, 0.075, 0.05))
        cue = ((x / 0.13) ** 2 + ((zz + 0.03) / 0.13) ** 2 < 1) & (y > 0.18) & (y < 0.5)
        hom = E(x, y, zz, (0, 0.68, -0.02), (0.55, 0.2, 0.17))
        hit = (cab | nariz | menton | orejas | cue | hom) & (best < -8)
        best[hit] = z
    d = np.where(best > -8, (best + 0.7) / 1.4, 0)
    d = (0.25 + 0.75 * d) * (best > -8)
    return Image.fromarray((np.clip(d, 0, 1) * 255).astype(np.uint8)).convert('RGB')


# ───────────────────────── modelos ─────────────────────────

_M = {}


def modelos():
    if _M:
        return _M
    import torch
    from diffusers import (ControlNetModel, StableDiffusionControlNetImg2ImgPipeline,
                           StableDiffusionControlNetInpaintPipeline, DPMSolverMultistepScheduler)
    dt = torch.float16
    canny = ControlNetModel.from_pretrained('lllyasviel/control_v11p_sd15_canny', torch_dtype=dt, variant='fp16')
    depth = ControlNetModel.from_pretrained('lllyasviel/control_v11f1p_sd15_depth', torch_dtype=dt, variant='fp16')
    ref = StableDiffusionControlNetImg2ImgPipeline.from_pretrained('Lykon/dreamshaper-8', controlnet=canny, torch_dtype=dt,
                                                                    variant='fp16', safety_checker=None, requires_safety_checker=False)
    gir = StableDiffusionControlNetInpaintPipeline.from_pretrained('Lykon/dreamshaper-8-inpainting', controlnet=depth, torch_dtype=dt,
                                                                    variant='fp16', safety_checker=None, requires_safety_checker=False)
    gir.load_ip_adapter('h94/IP-Adapter', subfolder='models', weight_name='ip-adapter-plus_sd15.safetensors')
    for p in (ref, gir):
        p.scheduler = DPMSolverMultistepScheduler.from_config(p.scheduler.config, algorithm_type='dpmsolver++', solver_type='midpoint', use_karras_sigmas=True)
        p.enable_model_cpu_offload()
        p.set_progress_bar_config(disable=True)
    _M.update(ref=ref, gir=gir, torch=torch)
    return _M


# ───────────────────────── colores de la miniface ─────────────────────────

def paleta(path):
    """Piel (mejillas) y pelo (franja superior, tonos medios) medidos en la miniface."""
    base = v1.paleta_miniface(path)
    a = np.asarray(Image.open(path).convert('RGBA')).astype(float)
    al = a[..., 3] > 200; H = a.shape[0]
    t = np.where(al.any(1))[0].min() / H
    yy, xx = np.mgrid[0:H, 0:H] / H
    m = al & (yy >= t + 0.03) & (yy < t + 0.12) & (np.abs(xx - 0.5) < 0.18)
    pelo = None
    if m.sum() > 30:
        px = a[m][:, :3]; l = px @ [0.299, 0.587, 0.114]
        pelo = np.median(px[(l >= np.percentile(l, 50)) & (l <= np.percentile(l, 70))], 0)
    if base.get('bald'):
        pelo = None
    return {'skin': base.get('skin'), 'hair': pelo, 'beard': base.get('beard')}


def describir(pal):
    """Palabras para el texto de la IA a partir de los colores medidos (no de datos del juego)."""
    out = []
    sk = pal.get('skin')
    if sk is not None:
        y = float(np.dot(sk, [0.299, 0.587, 0.114]))
        out.append('fair skin' if y > 178 else 'light olive skin' if y > 160 else 'brown skin' if y > 140 else 'dark brown skin')
    h = pal.get('hair')
    if h is None:
        out.append('bald')
    else:
        y = float(np.dot(h, [0.299, 0.587, 0.114]))
        out.append('blond hair' if y > 120 else 'light brown hair' if y > 80 else 'dark brown hair' if y > 40 else 'black hair')
    if pal.get('beard') is not None:
        out.append('beard')
    else:
        out.append('clean shaven')
    return ', '.join(out)


def a_lab(rgb):
    return cv2.cvtColor(np.clip(rgb, 0, 255).astype(np.uint8)[None], cv2.COLOR_RGB2LAB)[0].astype(np.float32)


def recolorear(rgba, pal):
    """Iguala el color de pelo y piel de cada vista con la miniface (corrige la deriva de la IA:
    pieles aclaradas, pelos de otro color). Agrupa colores (k-means en Lab), reconoce el grupo del pelo
    (arriba) y el de la piel (orejas, cuello) y desplaza cada uno a su color objetivo, con pesos suaves."""
    a = np.asarray(rgba).astype(np.float32)
    al = a[..., 3] > 128
    if al.sum() < 500:
        return rgba
    lab = cv2.cvtColor(a[..., :3].astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
    X = lab[al]
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5)
    _, lbl, C = cv2.kmeans(X, 5, None, crit, 3, cv2.KMEANS_PP_CENTERS)
    lbl = lbl.ravel()
    ys = np.where(al)[0]
    top, bot = ys.min(), ys.max()
    hgt = bot - top
    arriba = ys < top + 0.18 * hgt
    k_pelo = np.bincount(lbl[arriba], minlength=5).argmax()
    zona_piel = (ys > top + 0.45 * hgt) & (ys < top + 0.8 * hgt) & (lbl != k_pelo)
    cnt = np.bincount(lbl[zona_piel], minlength=5); cnt[k_pelo] = 0
    k_piel = cnt.argmax()
    d = np.linalg.norm(X[:, None, 1:] - C[None, :, 1:], axis=-1) + 0.35 * np.abs(X[:, None, 0] - C[None, :, 0])
    w = np.exp(-(d ** 2) / (2 * 14.0 ** 2)); w /= w.sum(1, keepdims=True) + 1e-6
    Y = X.copy()
    for k, key in ((k_pelo, 'hair'), (k_piel, 'skin')):
        tgt = pal.get(key)
        if tgt is None:
            continue
        T = a_lab(np.asarray(tgt, float)[None])[0]
        shift = T - C[k]
        if key == 'hair':
            shift[0] *= 0.9
        Y += w[:, k:k + 1] * shift[None]
    lab2 = lab.copy(); lab2[al] = Y
    rgb = cv2.cvtColor(np.clip(lab2, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB)
    out = np.dstack([rgb, a[..., 3].astype(np.uint8)])
    return Image.fromarray(out, 'RGBA')


# ───────────────────────── etapas ─────────────────────────

def preparar_miniface(path):
    """Miniface (128 px, recorte con transparencia) sobre blanco, ampliada al panel."""
    im = Image.open(path).convert('RGBA')
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255)); bg.alpha_composite(im)
    big = bg.convert('RGB').resize((P, P), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2, 60, 2))
    return big


def bordes(img):
    g = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2GRAY)
    g = cv2.GaussianBlur(g, (0, 0), 1.6)
    e = cv2.Canny(g, 40, 110)
    return Image.fromarray(np.dstack([e] * 3))


def referencia(foto, semilla, desc, fuerza=0.52):
    M = modelos()
    g = M['torch'].Generator('cpu').manual_seed(semilla)
    return M['ref'](prompt=f'portrait of a man, {desc}, head and neck, front view, ' + ESTILO, negative_prompt=NEGATIVO,
                    image=foto, control_image=bordes(foto), strength=fuerza, controlnet_conditioning_scale=0.9,
                    num_inference_steps=28, guidance_scale=7.0, generator=g).images[0]


VISTA_TXT = {
    'tres_cuartos': ('three-quarter rear view of his head turned to the right, we see the back of his head, '
                     'his right ear and only the edge of his cheek, eyes not visible'),
    'espalda': 'rear view of his head, back of the head and nape, both ears from behind, no face visible',
}


INTENTOS = 5
_CASC = {}


def tiene_cara(img):
    """Control automático de las vistas de espaldas: ¿se ve una cara u ojos? (Haar de OpenCV)"""
    if not _CASC:
        d = cv2.data.haarcascades
        _CASC.update(f=cv2.CascadeClassifier(d + 'haarcascade_frontalface_alt2.xml'),
                     e=cv2.CascadeClassifier(d + 'haarcascade_eye.xml'), p=cv2.CascadeClassifier(d + 'haarcascade_profileface.xml'))
    g = cv2.cvtColor(np.asarray(img.convert('RGB')), cv2.COLOR_RGB2GRAY)
    n = len(_CASC['f'].detectMultiScale(g, 1.1, 5, minSize=(80, 80))) + len(_CASC['e'].detectMultiScale(g, 1.1, 8, minSize=(20, 20)))
    n += len(_CASC['p'].detectMultiScale(g, 1.1, 5, minSize=(80, 80))) + len(_CASC['p'].detectMultiScale(np.ascontiguousarray(g[:, ::-1]), 1.1, 5, minSize=(80, 80)))
    return n > 0


def giro(ref_img, semilla, desc):
    """Cada vista se pinta al lado del frente fijo (díptico): el modelo ve la referencia en la misma
    imagen y copia pelo, color y estilo; IP-Adapter refuerza la identidad; el maniquí, la orientación."""
    M = modelos()
    W = 2 * P
    paneles = [ref_img]; intentos = {}
    for k, v in enumerate(('tres_cuartos', 'espalda')):
        hoja = Image.new('RGB', (W, P), (255, 255, 255)); hoja.paste(ref_img, (0, 0))
        # sólo se pinta la zona del maniquí (con margen para el volumen del pelo): el fondo sigue blanco
        man = maniqui(GIRO[v])
        zona = cv2.dilate((np.asarray(man)[..., 0] > 0).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * MARGEN + 1,) * 2))
        zona = cv2.GaussianBlur(zona.astype(np.float32) * 255, (0, 0), 6)
        mask = Image.new('L', (W, P), 0); mask.paste(Image.fromarray(zona.astype(np.uint8)), (P, 0))
        ctrl = Image.new('RGB', (W, P)); ctrl.paste(maniqui(0), (0, 0)); ctrl.paste(man, (P, 0))
        for intento in range(INTENTOS):
            g = M['torch'].Generator('cpu').manual_seed(semilla + 1 + k + 1000 * intento)
            M['gir'].set_ip_adapter_scale(0.45)
            out = M['gir'](prompt=(f'{VISTA_TXT[v]}, two views of the same man ({desc}), left: front view, '
                                   'identical hairstyle, hair length and hair color in both views, ' + ESTILO),
                           negative_prompt=NEGATIVO + ', face on the right, eyes, nose, mouth, different hairstyle',
                           image=hoja, mask_image=mask, control_image=ctrl, ip_adapter_image=ref_img, width=W, height=P,
                           strength=1.0, controlnet_conditioning_scale=0.85, control_guidance_end=0.75,
                           num_inference_steps=30, guidance_scale=7.5, generator=g).images[0]
            if not tiene_cara(out.crop((P, 0, W, P))):
                break
            print(f'  {v}: la IA dibujó una cara de espaldas, reintento {intento + 1}', flush=True)
        else:
            raise RuntimeError(f'vista {v}: {INTENTOS} intentos con cara visible (no se usa)')
        intentos[v] = intento + 1
        paneles.append(out.crop((P, 0, W, P)))
    hoja = Image.new('RGB', (3 * P, P), (255, 255, 255))
    for k, im in enumerate(paneles):
        hoja.paste(im, (k * P, 0))
    return hoja, intentos


# ───────────────────────── post-proceso ─────────────────────────

_MODNET = {}


def modnet_alfa(img):
    """Recorte con el MODNet que ya usa Miniface Studio (js/vendor/modnet, ONNX)."""
    import onnxruntime as ort
    if 'sess' not in _MODNET:
        _MODNET['sess'] = ort.InferenceSession(str(ROOT / 'js' / 'vendor' / 'modnet' / 'modnet-portrait-fp16.onnx'),
                                               providers=['CPUExecutionProvider'])
    sess = _MODNET['sess']
    x = np.asarray(img.convert('RGB').resize((512, 512), Image.BILINEAR)).astype(np.float32) / 127.5 - 1
    x = x.transpose(2, 0, 1)[None]
    name = sess.get_inputs()[0].name
    a = sess.run(None, {name: x})[0][0, 0].astype(np.float32)
    return cv2.resize(a, img.size, interpolation=cv2.INTER_LINEAR)


def a_alfa(img):
    """Fondo → transparente: MODNet (Miniface Studio) + componente principal + borde suave."""
    a = np.asarray(img.convert('RGB'))
    alpha = np.clip(modnet_alfa(img), 0, 1)
    n, lab, st, _ = cv2.connectedComponentsWithStats((alpha > 0.5).astype(np.uint8))
    if n > 1:
        k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
        keep = cv2.dilate((lab == k).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
        alpha = alpha * keep
    alpha = np.where(alpha > 0.92, 1.0, np.where(alpha < 0.08, 0.0, alpha))
    return Image.fromarray(np.dstack([a, (alpha * 255).astype(np.uint8)]), 'RGBA')


def normalizar(rgba, lado=256):
    """Lleva la cabeza al encuadre del prototipo 1: ancho a la altura de las orejas = 0.17 m y esa
    altura en la fila de HEAD_Y. Corta debajo del cuello (los hombros los pone el cuerpo)."""
    al = np.asarray(rgba)[..., 3] > 128
    filas = np.where(al.any(1))[0]
    if not len(filas):
        raise ValueError('panel vacío')
    top = filas.min()
    ancho = np.array([np.ptp(np.where(r)[0]) if r.any() else 0 for r in al])
    # cuello: fila más angosta entre el 45 % y el 85 % de la altura de la imagen
    lo, hi = int(top + 0.25 * (al.shape[0] - top)), int(al.shape[0] * 0.9)
    seg = ancho[lo:hi]
    cuello = lo + int(np.argmin(np.where(seg > 0, seg, 9999))) if len(seg) else hi
    # orejas: fila más ancha entre el tope y el cuello (sin los hombros)
    oreja = top + int(np.argmax(ancho[top:cuello])) if cuello > top else top
    w_oreja = max(1, ancho[oreja])
    px_m = lado / v1.SPAN
    esc = 0.17 * px_m / w_oreja
    fila_obj = (0.5 - (v1.HEAD_Y - v1.CY) / v1.SPAN) * lado
    cols = np.where(al[oreja])[0]; cx = (cols.min() + cols.max()) / 2
    corte = min(al.shape[0], int(cuello + 0.35 * w_oreja))
    im = rgba.crop((0, 0, rgba.width, corte))
    # el corte del cuello se desvanece (lo tapa la camiseta)
    a = np.asarray(im).copy(); n = int(0.12 * w_oreja)
    if n > 1:
        a[-n:, :, 3] = (a[-n:, :, 3] * np.linspace(1, 0, n)[:, None]).astype(np.uint8)
    im = Image.fromarray(a)
    im = im.resize((max(1, round(im.width * esc)), max(1, round(im.height * esc))), Image.LANCZOS)
    out = Image.new('RGBA', (lado, lado), (0, 0, 0, 0))
    out.alpha_composite(im, (int(round(lado / 2 - cx * esc)), int(round(fila_obj - oreja * esc))))
    return out, {'tope': int(top), 'oreja': int(oreja), 'cuello': int(cuello), 'anchoOreja': int(w_oreja)}


# ───────────────────────── generación con caché ─────────────────────────

def generar(pid, forzar=False, semilla=None):
    d = CACHE / str(pid)
    mp = d / 'meta.json'
    if not forzar and mp.exists():
        meta = json.loads(mp.read_text(encoding='utf-8'))
        if meta.get('version') == VERSION and meta.get('ok') and all((d / f'{v}.png').exists() for v in VISTAS):
            return meta
    mf = v1.miniface_path(pid)
    if not mf:
        raise FileNotFoundError(f'{pid}: sin miniface (no se genera nada)')
    semilla = int(semilla if semilla is not None else pid) % 2 ** 31
    d.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    foto = preparar_miniface(mf)
    pal = paleta(mf)
    desc = describir(pal)
    ref = referencia(foto, semilla, desc)
    ref.save(d / 'referencia.png')
    hoja, intentos = giro(ref, semilla, desc)
    hoja.save(d / 'hoja_giro.png')
    info = {}
    for k, v in enumerate(VISTAS):
        panel = hoja.crop((k * P, 0, (k + 1) * P, P))
        norm, inf = normalizar(recolorear(a_alfa(panel), pal))
        norm.save(d / f'{v}.png'); info[v] = inf
    j = lambda x: None if x is None else [int(round(float(t))) for t in x]
    meta = {'version': VERSION, 'id': str(pid), 'ok': True, 'miniface': mf.name, 'semilla': semilla, 'descripcion': desc, 'intentos': intentos,
            'paleta': {k: j(pal.get(k)) for k in ('skin', 'hair', 'beard')},
            'segundos': round(time.time() - t0, 1), 'paneles': info, 'modelo': 'dreamshaper-8 + ControlNet canny/depth + IP-Adapter plus'}
    mp.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding='utf-8')
    return meta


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
        try:
            meta = generar(pid)
        except Exception as e:  # se informa, no se reemplaza por nada
            print('FALLÓ', pid, e, flush=True); continue
        d = CACHE / str(pid)
        cab = {v: Image.open(d / f'{v}.png').convert('RGBA') for v in VISTAS}
        fila = Image.new('RGBA', (2660, 560), (226, 232, 238, 255))
        g = ImageDraw.Draw(fila)
        name = pl.get(str(pid), {}).get('Name', pid)
        g.text((12, 8), f'{name} · ID {pid} · v2 desde la miniface · {meta["segundos"]} s', fill=(20, 20, 20), font=F)
        x = 12
        fila.alpha_composite(Image.open(v1.miniface_path(pid)).convert('RGBA').resize((240, 240)), (x, 50))
        g.text((x, 300), 'miniface', fill=(60, 60, 60), font=f2); x += 255
        for v in VISTAS:
            fila.alpha_composite(cab[v].resize((240, 240)), (x, 50)); g.text((x, 300), f'v2 · {v}', fill=(60, 60, 60), font=f2); x += 250
        for p in poses:
            im, (hx0, hy0, hx1, hy1) = v1.integrar_pateador(cab, p, rig, tp)
            cx = (hx0 + hx1) // 2
            fila.alpha_composite(im.crop((cx - 150, 0, cx + 150, 300)).resize((220, 220), Image.LANCZOS), (x, 60))
            g.text((x, 300), p, fill=(60, 60, 60), font=f2); x += 225
        k = v1.integrar_arquero(cab['frente'], riga, ta)
        fila.alpha_composite(k.crop((20, 0, 123, 103)).resize((220, 220), Image.LANCZOS), (x, 60))
        g.text((x, 300), 'arquero', fill=(60, 60, 60), font=f2)
        # fila inferior: hoja de giro cruda y versión anterior (PES) para comparar
        g.text((12, 330), 'hoja de giro generada (sin procesar)', fill=(60, 60, 60), font=f2)
        fila.paste(Image.open(d / 'hoja_giro.png').convert('RGB').resize((600, 200)), (12, 350))
        d1 = v1.CACHE / str(pid)
        if all((d1 / f'{v}.png').exists() for v in VISTAS):
            g.text((640, 330), 'versión anterior (modelo 3D de PES)', fill=(60, 60, 60), font=f2)
            for j, v in enumerate(VISTAS):
                fila.alpha_composite(Image.open(d1 / f'{v}.png').convert('RGBA').resize((200, 200)), (640 + j * 205, 350))
        filas.append(fila)
        for p in ('idle', 'kick'):
            v1.integrar_pateador(cab, p, rig, tp)[0].save(salida / f'{pid}_{p}.png')
        print('ok', pid, name, meta['segundos'], 's', flush=True)
    out = Image.new('RGB', (2660, 560 * max(1, len(filas))), (255, 255, 255))
    for i, f in enumerate(filas):
        out.paste(f.convert('RGB'), (0, 560 * i))
    out.save(salida / 'comparacion_cabezas_v2.png')


def main(argv):
    if not argv:
        print(__doc__); return 1
    args = [a for a in argv[1:] if not a.startswith('--')]
    semilla = None
    if '--semilla' in argv:
        semilla = int(argv[argv.index('--semilla') + 1]); args = [a for a in args if a != str(semilla)]
    if argv[0] == 'generar':
        for pid in args:
            try:
                m = generar(pid, '--forzar' in argv, semilla)
                print(pid, 'ok', m['segundos'], 's', flush=True)
            except Exception as e:
                print(pid, 'FALLÓ', e, flush=True)
        return 0
    if argv[0] == 'hoja':
        hoja(Path(args[0]), args[1:]); return 0
    print(__doc__); return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
