"""
Shootout Cup · retratos de historieta fieles a cada futbolista (prototipo de la etapa B, v2).

Arma la cabeza 3D de cada jugador con las MISMAS piezas que usa PES 2018 y la dibuja como
historieta (colores planos, luz en escalones y contorno oscuro). Solo lectura: usa los
lectores del Conversor de caras (cpk, fpk, fmdl, ftex) sin modificarlos.

  • Cara escaneada (face/real/<ID> en Facepack LAqP > DLC > juego): face_high + hair_high
    con sus texturas, más los ojos comunes del juego con el color de ojos de la ficha.
  • Cara del editor («montaje» del juego, dt32_g4.cpk/face/montage y edithair):
      cara base     common_package.fpk/facial.fmdl (+ neck.fmdl: cuello, mandíbula y orejas)
      forma         FacePartsNose/MouthU/MouthB/EyelidU/EyelidL/Cheek/UnderChin (vértices de
                    reemplazo de cada zona, mismo orden que la variante XX = base)
      textura       FaceSKIN<piel>00 + Forehead + EyelidU/L + Eyebrow<tipo><grosor> + Beard<NN>
      pelo          edithair/model/<largo>_<estilo>_<flequillo>[_<ondulado>]_<ancho>, o
                    sp_ty<variante> en los peinados «Especial»; capa del cuero cabelludo
                    S_<textura>_<línea>_<ancho>_pt<recortado> y mechones <textura>_sb<n>
  Los valores de la ficha que el juego guarda fuera de esas piezas (raya, sliders de cráneo y
  facciones) quedan pendientes de validación con capturas.

Uso:  python Herramientas/Generadores/penales_retratos.py SALIDA.png ID [ID ...]   (hoja de prueba)
      python Herramientas/Generadores/penales_retratos.py --sprites all|ID,ID   (retratos del juego)
"""
from __future__ import annotations

import csv
import re
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import penales_apariencia as pa  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DB = ROOT / 'database'
DATA = pa.GAME / 'Data'


def to_int(v, d=0):
    return pa.to_int(v, d)


# ───────────────────────── acceso a los archivos del juego ─────────────────────────

class Assets:
    def __init__(self):
        self.faces = pa.FaceSource()          # caras escaneadas + lectores
        Cpk, self.fpk, self.fmdl, self.ftex, self.decode = self.faces.Cpk, self.faces.fpk, self.faces.fmdl, self.faces.ftex, self.faces.decode
        self.c32 = Cpk(DATA / 'dt32_g4.cpk')
        self.c00 = Cpk(DATA / 'dt00_x64.cpk')
        self.montage = {e['ruta'].split('/')[-1]: e for e in self.c32.entradas if '/face/montage/' in e['ruta']}
        self.hairs = {e['ruta'].split('/')[6]: e for e in self.c32.entradas if '/edithair/model/' in e['ruta'] and e['ruta'].endswith('face.fpk')}
        self.edtex = {e['ruta'].split('/')[-1]: e for e in self.c32.entradas if '/edithair/' in e['ruta'] and e['ruta'].endswith('.ftex')}
        self.common_tex = {e['ruta'].split('/')[-1]: e for e in self.c00.entradas if e['ruta'].endswith('.ftex') and '/character/' in e['ruta']}
        pkg = self.fpk.leer(self.c00.leer(next(e for e in self.c00.entradas if e['ruta'].endswith('common_package.fpk'))))
        self.common = {a.nombre.split('/')[-1]: a.datos for a in pkg.archivos}
        self._tex = {}

    def tex(self, cpk, entry_map, name):
        key = (id(cpk), name)
        if key not in self._tex:
            e = entry_map.get(name)
            self._tex[key] = self.decode(self.ftex.leer(cpk.leer(e)))[0] if e else None
        return self._tex[key]

    def mtex(self, name):
        return self.tex(self.c32, self.montage, name)

    def etex(self, name):
        return self.tex(self.c32, self.edtex, name)

    def ctex(self, name):
        return self.tex(self.c00, self.common_tex, name)

    def montage_arrays(self, name):
        b = self.c32.leer(self.montage[name])
        cnt = int(np.frombuffer(b[12:16], '<u4')[0])
        a = np.frombuffer(b[16 + 48:16 + 48 + 48 * cnt], '<f4').reshape(4, cnt, 3)
        return a[0].astype(float), a[1].astype(float)

    def meshes(self, data: bytes, keep=None):
        f = self.fmdl.leer(data)
        d = self.fmdl.describir(f)
        out = []
        for k, m in enumerate(f.bloques.get(3, [])):
            info = d['mallas'][k]
            if keep and not keep(info['material']):
                continue
            v = self.fmdl.vertices(f, m)
            inst = next(i for i in d['instancias'] if i['nombre'] == info['instancia'])
            base = next((t['archivo'] for t in inst['texturas'] if 'base' in t['slot'].lower()), None)
            n = len(v['posicion'])
            out.append({'pos': v['posicion'].astype(float), 'nrm': v.get('normal', np.zeros((n, 4)))[:, :3].astype(float),
                        'uv': v.get('uv0', np.zeros((n, 2))).astype(float), 'tri': self.fmdl.indices(f, m, 0).astype(int),
                        'material': info['material'], 'texname': base})
        return out


# ───────────────────────── colores de la ficha ─────────────────────────

def rgb63(row, prefix):
    return np.array([pa.pes63(row.get(f'{prefix} {c}')) for c in 'RGB'])


def tinted(tex, color):
    """Textura gris del juego (pelo, barba, cejas) teñida con el color de la ficha."""
    t = tex.astype(float)
    lum = t[..., :3].mean(-1, keepdims=True) / 255.0
    # El juego le suma brillo al pelo: el color de la ficha se aclara un poco.
    rgb = np.clip(color[None, None, :] * (0.95 + 0.7 * lum) + 10, 0, 255)
    return np.concatenate([rgb, t[..., 3:4]], -1).astype(np.uint8)


def over(base, layer, k=1.0):
    a = layer[..., 3:4].astype(float) / 255.0 * k
    out = base.copy().astype(float)
    out[..., :3] = out[..., :3] * (1 - a) + layer[..., :3].astype(float) * a
    return out.astype(np.uint8)


def resize_to(t, shape):
    if t.shape[:2] == shape[:2]:
        return t
    return cv2.resize(t, (shape[1], shape[0]), interpolation=cv2.INTER_LINEAR)


# ───────────────────────── armado: cara del editor ─────────────────────────

def hair_model_name(ap):
    style, L = to_int(ap['Overall - Style']), to_int(ap['Overall - Length'])
    var, wave = to_int(ap['Overall - Hair Variation']), to_int(ap['Overall - Wave Level'])
    font = {1: 'up', 2: 'dw', 3: 'bk'}.get(to_int(ap['Font - Style']), 'up')
    width = {1: 'NW', 2: 'NM', 3: 'WD'}.get(to_int(ap['Font - Forehead Width']), 'NM')
    if style == 7:
        return f'sp_ty{max(1, var):03d}'
    length = {0: 'st', 1: 'vs', 2: 'vs', 3: 'st', 4: 'md', 5: 'lg'}.get(L, 'st')
    kind = {0: 'nr', 1: 'nr', 2: 'sg', 3: 'mh', 4: 'af', 5: 'dd', 6: 'cr'}.get(style, 'nr')
    if kind in ('nr', 'sg'):
        return f"{length}_{kind}_{font}_{['00', '19', '37', '55', '73', '91'][min(5, round(wave * 5 / 7))]}_{width}"
    return f'{length}_{kind}_{font}_{width}'


WAVE_TEX = ['st1', 'st1', 'st2', 'wa1', 'wa2', 'wa3', 'cl1', 'cl2']


def strand_family(ap):
    style = to_int(ap['Overall - Style'])
    return {4: 'af', 5: 'dd', 6: 'cr'}.get(style) or WAVE_TEX[max(0, min(7, to_int(ap['Overall - Wave Level'])))]


def shell_name(ap):
    fam = WAVE_TEX[max(0, min(7, to_int(ap['Overall - Wave Level'])))]
    line = {1: 'M', 2: 'O', 3: 'V'}.get(to_int(ap['Font - Hairline']), 'M')
    width = {1: 'NW', 2: 'NM', 3: 'WD'}.get(to_int(ap['Font - Forehead Width']), 'NM')
    pt = {0: 'pt01', 1: 'pt01', 2: 'pt05', 3: 'pt10', 4: 'pt91', 5: 'pt92', 6: 'pt93'}.get(to_int(ap['Side/Back - Cropped']), 'pt01')
    # Variante rapada «sh»: NO es el recortado 4 (Pavlidis lo tiene y su nuca está llena; la nuca
    # la rapa el nivel de recortado, como en Henderson y Hall). Cuándo la usa el juego: pendiente.
    sh = ''
    return f'S_{sh}{fam}_{line}_{width}_{pt}_bsm_alp.ftex'


def beard_layer(A: Assets, fh: int):
    """Vello facial del editor (catálogo 1-20). 1-14 = Beard00-13 (verificado contra el catálogo:
    2-6 candados, 7-14 barbas completas). 15-20 no tienen textura propia: se recortan zonas de
    las existentes (bigote, perilla, línea del mentón, barba bajo el labio, contorno)."""
    if fh <= 1:
        return None
    if fh <= 14:
        return A.mtex(f'Beard{fh - 1:02d}.ftex')
    full, goatee = A.mtex('Beard10.ftex'), A.mtex('Beard05.ftex')
    if full is None or goatee is None:
        return None
    H, W = full.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]
    out = full.copy(); out[..., 3] = 0
    def take(src, m):
        out[m] = np.maximum(out[m], src[m]) if False else src[m]
    must = (yy > 0.6) & (yy < 0.69) & (np.abs(xx - 0.5) < 0.12)
    soul = (yy > 0.73) & (yy < 0.79) & (np.abs(xx - 0.5) < 0.035)
    strip = (yy > 0.73) & (yy < 0.9) & (np.abs(xx - 0.5) < 0.035)
    chin = (yy > 0.76) & (np.abs(xx - 0.5) < 0.16)
    ring = ((np.hypot((xx - 0.5) / 0.36, (yy - 0.6) / 0.33) > 0.9)) & (yy > 0.45)
    masks = {15: [(full, must), (goatee, strip)], 16: [(goatee, soul)], 17: [(goatee, strip)], 18: [(full, chin)],
             19: [(A.mtex('Beard13.ftex'), ring)], 20: [(A.mtex('Beard13.ftex'), ring), (full, must)]}
    for src, m in masks.get(fh, []):
        out[m] = src[m]
    return out


class Montage:
    """Cara base del editor y correspondencia de sus vértices con las piezas de forma."""

    def __init__(self, A: Assets):
        self.A = A
        self.facial = A.meshes(A.common['facial.fmdl'], keep=lambda m: 'skin_montage' in m)
        self.neck = A.meshes(A.common['neck.fmdl'], keep=lambda m: m == 'pes_3ddf_skin')
        base, _ = A.montage_arrays('Skin_1_00.bin')
        self.skin_tree = cKDTree(base)
        # Vértice de cada malla facial → índice en la lista Skin (exacto, salvo duplicados de costura).
        self.map = []
        for m in self.facial:
            d, i = self.skin_tree.query(m['pos'])
            self.map.append(np.where(d < 2e-4, i, -1))
        self.part_index = {}

    def part_vertices(self, family, variant):
        """Posiciones de reemplazo de la zona `family` (p. ej. 'Nose') en su variante."""
        name = f'FaceParts{family}{variant}.bin'
        if name not in self.A.montage:
            return None
        if family not in self.part_index:
            # La variante XX es la cara base (mismo orden de vértices). Si no existe (párpados),
            # se ubica cada vértice por cercanía con la propia variante (desplazamientos de mm).
            ref = f'FaceParts{family}XX.bin' if f'FaceParts{family}XX.bin' in self.A.montage else name
            base, _ = self.A.montage_arrays(ref)
            d, i = self.skin_tree.query(base)
            self.part_index[family] = (i, d < 3e-3)
        pos, nrm = self.A.montage_arrays(name)
        idx, ok = self.part_index[family]
        return idx[ok], pos[ok], nrm[ok]


def editor_head(A: Assets, M: Montage, ap: dict, skin_rgb):
    skin_n = max(1, min(6, to_int(ap['Skin Colour'], 3)))
    base, base_n = A.montage_arrays('Skin_1_00.bin')
    pos, nrm = base.copy(), base_n.copy()
    parts = [('Nose', f"{max(1, min(7, to_int(ap['Nose Type'], 1))):02d}"),
             ('MouthU', f"{max(0, min(3, to_int(ap['Upper Lip Type'], 1) - 1)):02d}"),
             ('MouthB', f"{max(0, min(3, to_int(ap['Lower Lip Type'], 1) - 1)):02d}"),
             ('EyelidU', f"{max(1, min(8, to_int(ap['Upper Eyelid Type'], 1))):02d}"),
             ('EyelidL', f"{max(1, min(7, to_int(ap['Bottom Eyelid Type'], 1))):02d}"),
             ('Cheek', f"{0 if to_int(ap['Cheek Type'], 1) <= 1 else 1:02d}")]
    for fam, var in parts:
        r = M.part_vertices(fam, var)
        if r is not None:
            i, p, n = r
            pos[i], nrm[i] = p, n
    # Textura compuesta (todas las capas comparten el mismo plano de la cara)
    face = A.mtex(f'FaceSKIN{skin_n}00Montage.ftex')
    if face is None:
        face = A.mtex('FaceSKIN100Montage.ftex')
    face = face.copy()
    for layer, k in ((A.mtex(f"Forehead{max(1, min(7, to_int(ap['Forehead'], 1))):02d}C{skin_n}.ftex"), 0.8),
                     (A.mtex(f"EyelidU{max(1, min(8, to_int(ap['Upper Eyelid Type'], 1))):02d}C{skin_n}.ftex"), 1.0),
                     (A.mtex(f"EyelidL{max(1, min(7, to_int(ap['Bottom Eyelid Type'], 1))):02d}C{skin_n}.ftex"), 1.0)):
        if layer is not None:
            face = over(face, resize_to(layer, face.shape), k)
    thick = ['Thin', 'Middle', 'Thick'][max(0, min(2, to_int(ap['Eyebrow Thickness'])))]
    brow = A.mtex(f"Eyebrow{max(1, min(8, to_int(ap['Eyebrow Type'], 1))):03d}{thick}.ftex")
    if brow is not None:
        face = over(face, resize_to(tinted(brow, rgb63(ap, 'Eyebrow Colour')), face.shape), 1.0)
    beard = beard_layer(A, to_int(ap['Facial Hair Type'], 1))
    if beard is not None:
        dens = [0.55, 0.75, 0.9, 1.0][max(0, min(3, to_int(ap['Thickness'])))]
        layer = tinted(beard, rgb63(ap, 'Facial Hair Colour'))
        layer[..., 3] = np.clip(layer[..., 3].astype(float) * 3.2 * dens, 0, 255).astype(np.uint8)
        face = over(face, resize_to(layer, face.shape), 1.0)
    # El cuello y el cuero cabelludo toman el tono real de la textura de la cara (mejillas).
    h, w = face.shape[:2]
    skin_rgb = np.median(face[int(h * 0.45):int(h * 0.6), int(w * 0.18):int(w * 0.32), :3].reshape(-1, 3), 0).astype(float)
    meshes = []
    for m, mp in zip(M.facial, M.map):
        mm = dict(m)
        ok = mp >= 0
        mm['pos'] = m['pos'].copy(); mm['nrm'] = m['nrm'].copy()
        mm['pos'][ok] = pos[mp[ok]]; mm['nrm'][ok] = nrm[mp[ok]]
        mm.update(tex=face, kind='skin')
        meshes.append(mm)
    for m in M.neck:
        meshes.append({**m, 'tex': None, 'flat': skin_rgb, 'kind': 'skin'})
    # Pelo real del editor
    name = hair_model_name(ap)
    hair_rgb = rgb63(ap, 'Hair Colour')
    hp = ap.get('Hair Colour', '')
    if hp in {str(i) for i in range(1, 9)}:
        hair_rgb = np.array([int(pa.load_presets()['hair'][hp][i:i + 2], 16) for i in (1, 3, 5)], float)
    if name in A.hairs:
        hf = A.fpk.leer(A.c32.leer(A.hairs[name]))
        hb = next(x.datos for x in hf.archivos if x.nombre.endswith('hair_high.fmdl'))
        shell = A.etex(shell_name(ap))
        # Mechones: sb0 completa; sb1-sb3 recortan cada vez más la nuca y los costados. Hipótesis
        # validada con capturas (Henderson 4/3 → nuca rapada; Pavlidis 4/1 → nuca llena):
        # con estilo lateral «Recortado» (4) la variante es el nivel de recortado (1-3); si no, sb0.
        crop = to_int(ap['Side/Back - Cropped'])
        sb = min(3, crop) if to_int(ap['Side/Back - Style'], 1) == 4 and 1 <= crop <= 3 else 0
        fam = strand_family(ap) if not name.startswith('sp_') else name
        strands = A.etex(f'{fam}_sb{sb}_bsm_alp.ftex')
        if strands is None:
            strands = A.etex(f'{fam}_bsm_alp.ftex')
        for m in A.meshes(hb):
            if 'skin' in m['material'] or '3ddc_hair' in m['material']:
                # Cuero cabelludo: piel + capa de pelo pintado (recortado, línea del pelo, ancho de frente)
                if shell is not None:
                    sk = np.zeros(shell.shape, np.uint8); sk[..., :3] = skin_rgb; sk[..., 3] = 255
                    layer = tinted(shell, hair_rgb)
                    meshes.append({**m, 'tex': over(sk, layer), 'kind': 'skin' if 'skin' in m['material'] else 'shell'})
                else:
                    meshes.append({**m, 'tex': None, 'flat': skin_rgb, 'kind': 'skin'})
            else:
                # Color plano de la ficha (aclarado como en el juego); la textura sólo recorta la silueta.
                meshes.append({**m, 'tex': strands, 'flat': np.clip(hair_rgb * 1.35 + 14, 0, 255), 'kind': 'hair',
                               'cut': strands is not None, 'alpha_only': True})
    return meshes, name


# ───────────────────────── armado: cara escaneada ─────────────────────────

def scan_head(A: Assets, pid: str, ap: dict):
    ms = A.faces.meshes(pid)
    out = []
    own_eyes = False
    for m in ms:
        if m['material'] == 'pes_3ddf_eye':
            # Ojo propio de la cara escaneada: misma geometría, dibujado de historieta.
            own_eyes = True
            iris = max(1, min(11, to_int(ap.get('Iris Colour'), 1)))
            out.append({'pos': m['pos'], 'nrm': None, 'uv': m['uv'], 'tri': m['tri'], 'tex': eye_texture(IRIS[iris - 1]), 'kind': 'eye'})
            continue
        if any(x in m['material'] for x in ('translucent', 'eyeocclusion', '3ddc_basic', 'wet', 'eye')):
            continue
        t = A.faces.texture(pid, m['tex'])
        if t is not None and m['part'] == 'face_high.fmdl':
            # La textura es el color base sin la luz del juego: se aclara un poco.
            t = t.copy(); t[..., :3] = np.clip(t[..., :3].astype(float) * 1.15 + 6, 0, 255).astype(np.uint8)
        hair = m['part'] == 'hair_high.fmdl' and 'face_bsm' not in (m['tex'] or '').lower()
        out.append({'pos': m['pos'], 'nrm': None, 'uv': m['uv'], 'tri': m['tri'], 'tex': t, 'kind': 'hair' if hair else 'skin', 'cut': hair})
    # Normales: el lector de caras escaneadas no las expone en penales_apariencia; se recalculan.
    for m in out:
        m['nrm'] = vertex_normals(m['pos'], m['tri'])
    return out, own_eyes


def vertex_normals(pos, tri):
    n = np.zeros_like(pos)
    fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    for k in range(3):
        np.add.at(n, tri[:, k], fn)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)


IRIS = [(70, 45, 28), (96, 62, 36), (130, 92, 55), (150, 110, 40), (70, 74, 78), (110, 116, 122), (150, 156, 160),
        (70, 120, 190), (110, 100, 60), (80, 130, 80), (110, 80, 140)]


def eye_texture(iris_rgb, size=256):
    """Ojo de historieta sobre el plano UV del ojo del juego (iris centrado)."""
    yy, xx = np.mgrid[0:size, 0:size] / size - 0.5
    r = np.hypot(xx, yy)
    t = np.zeros((size, size, 4), np.uint8)
    t[..., :3] = (246, 244, 238)
    iris = r < 0.25
    t[iris, :3] = iris_rgb
    t[(r > 0.215) & iris, :3] = (np.array(iris_rgb) * 0.6).astype(np.uint8)
    t[r < 0.11, :3] = (18, 16, 20)
    t[np.hypot(xx + 0.07, yy + 0.08) < 0.05, :3] = (255, 255, 255)
    t[..., 3] = 255
    return t


def eyes(A: Assets, ap: dict):
    m = A.meshes(A.common['eye.fmdl'])[0]
    iris = max(1, min(11, to_int(ap.get('Iris Colour'), 1)))
    return [{**m, 'tex': eye_texture(IRIS[iris - 1]), 'kind': 'eye'}]


# ───────────────────────── dibujo de historieta ─────────────────────────

LIGHT = np.array([-0.4, 0.55, 0.73]); LIGHT /= np.linalg.norm(LIGHT)
INK = (30, 27, 36)
KIND_ID = {'skin': 1, 'hair': 2, 'shell': 3, 'eye': 4}


# Encuadre fijo de los retratos del juego: misma escala y anclaje para todos (metros, marco de la
# cabeza de PES: centro de la cabeza ≈ (0, 1.69)). El juego dibuja el retrato de SPRITE_SPAN m de
# lado con su centro desplazado SPRITE_CENTER_Y − 1.69 m sobre el centro de la cabeza del esqueleto.
SPRITE_SPAN = 0.34
SPRITE_CENTER_Y = 1.725
HEAD_CENTER_Y = 1.69


def rasterize(meshes, view, size, window=None):
    if window:
        c = np.array([0.0, window[0], 0.05]); span = window[1]
    else:
        allp = np.concatenate([m['pos'] for m in meshes])
        sel = allp[allp[:, 1] > 1.52]
        lo, hi = sel.min(0), sel.max(0)
        span = max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 1.08
        c = (lo + hi) / 2
        c[1] = lo[1] + span * 0.48
    R = {'front': np.eye(3), 'back': np.diag([-1, 1, -1]), 'side': np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]])}[view]
    alb = np.zeros((size, size, 3)); lig = np.zeros((size, size)); kind = np.zeros((size, size), np.uint8)
    zb = np.full((size, size), -1e9)
    L = R @ LIGHT if view == 'front' else LIGHT
    for m in meshes:
        P = (m['pos'] - c) @ R.T
        N = m['nrm'] @ R.T
        sx = (P[:, 0] / span + 0.5) * size
        sy = (0.5 - P[:, 1] / span) * size
        tex = m.get('tex'); flat = m.get('flat')
        kid = KIND_ID[m['kind']]
        T = m['tri']
        X, Y, Z = sx[T], sy[T], P[:, 2][T]
        x0s = np.clip(np.floor(X.min(1)), 0, size - 1).astype(int); x1s = np.clip(np.ceil(X.max(1)), 0, size - 1).astype(int)
        y0s = np.clip(np.floor(Y.min(1)), 0, size - 1).astype(int); y1s = np.clip(np.ceil(Y.max(1)), 0, size - 1).astype(int)
        for t in range(len(T)):
            x0, x1, y0, y1 = x0s[t], x1s[t], y0s[t], y1s[t]
            if x1 < x0 or y1 < y0:
                continue
            xs, ys = X[t], Y[t]
            d = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
            if abs(d) < 1e-9:
                continue
            gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
            w0 = ((ys[1] - ys[2]) * (gx - xs[2]) + (xs[2] - xs[1]) * (gy - ys[2])) / d
            w1 = ((ys[2] - ys[0]) * (gx - xs[2]) + (xs[0] - xs[2]) * (gy - ys[2])) / d
            w2 = 1 - w0 - w1
            ins = (w0 >= -1e-3) & (w1 >= -1e-3) & (w2 >= -1e-3)
            if not ins.any():
                continue
            z = w0 * Z[t, 0] + w1 * Z[t, 1] + w2 * Z[t, 2]
            zsub = zb[y0:y1 + 1, x0:x1 + 1]
            ok = ins & (z > zsub)
            if not ok.any():
                continue
            a, b, cc = T[t]
            if tex is not None:
                u = w0 * m['uv'][a, 0] + w1 * m['uv'][b, 0] + w2 * m['uv'][cc, 0]
                v = w0 * m['uv'][a, 1] + w1 * m['uv'][b, 1] + w2 * m['uv'][cc, 1]
                th, tw = tex.shape[:2]
                col = tex[np.clip((v % 1) * th, 0, th - 1).astype(int), np.clip((u % 1) * tw, 0, tw - 1).astype(int)].astype(float)
                if m.get('cut'):
                    ok &= col[..., 3] > 80
                rgb = np.broadcast_to(np.asarray(flat, float), ok.shape + (3,)) if m.get('alpha_only') else col[..., :3]
            else:
                rgb = np.broadcast_to(np.asarray(flat, float), ok.shape + (3,))
            n = w0[..., None] * N[a] + w1[..., None] * N[b] + w2[..., None] * N[cc]
            n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
            zsub[ok] = z[ok]
            alb[y0:y1 + 1, x0:x1 + 1][ok] = rgb[ok]
            lig[y0:y1 + 1, x0:x1 + 1][ok] = (n @ L)[ok]
            kind[y0:y1 + 1, x0:x1 + 1][ok] = kid
    return alb, lig, kind, zb


def toonify(alb, lig, kind, zb, out_size):
    # Pelo con transparencias (caras escaneadas): se cierra la máscara para no dejar puntos sueltos.
    hair0 = kind == 2
    if hair0.any():
        closed = cv2.morphologyEx(hair0.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)) > 0
        fill = closed & ~hair0 & (kind != 4)
        hc0 = np.median(alb[hair0], 0)
        alb = alb.copy(); alb[fill] = hc0
        kind = kind.copy(); kind[fill] = 2
        zb = zb.copy(); zb[fill & (zb < -1e8)] = np.nan
        zb = np.where(np.isnan(zb), cv2.dilate(np.nan_to_num(zb, nan=-1e9).astype(np.float32), np.ones((7, 7), np.uint8)), zb)
    # Huecos finos entre piezas (cara del editor ↔ cuello): se rellenan con el color vecino.
    mask0 = kind > 0
    closed = cv2.morphologyEx(mask0.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    holes = closed & ~mask0
    if holes.any():
        alb = cv2.inpaint(np.nan_to_num(alb).clip(0, 255).astype(np.uint8), holes.astype(np.uint8), 3, cv2.INPAINT_TELEA).astype(float)
        near = cv2.dilate(kind, np.ones((5, 5), np.uint8))
        kind = np.where(holes, near, kind).astype(np.uint8)
        lig = np.where(holes, cv2.dilate(lig.astype(np.float32), np.ones((5, 5), np.uint8)), lig)
        zb = np.where(holes, cv2.dilate(np.where(mask0, zb, -1e9).astype(np.float32), np.ones((5, 5), np.uint8)), zb)
    mask = kind > 0
    a = alb.astype(np.uint8)
    # Colores planos: suavizado que respeta bordes + segmentación por color (mean shift).
    a = cv2.bilateralFilter(a, 9, 40, 9)
    a = cv2.pyrMeanShiftFiltering(a, 9, 22)
    a = a.astype(float)
    hair = kind == 2
    if hair.any():   # pelo: dos tonos del color medio
        hc = np.median(a[hair], 0)
        lum = a[..., :3].mean(-1)
        a[hair] = np.where((lum[hair] > np.percentile(lum[hair], 65))[:, None], np.clip(hc * 1.25 + 8, 0, 255), hc)
    a = np.clip(a * 1.12 + 4, 0, 255)
    band = np.where(lig > 0.5, 1.0, np.where(lig > 0.05, 0.84, 0.68))
    band[kind == 4] = 1.0   # ojos sin sombra
    band = cv2.GaussianBlur(band.astype(np.float32), (0, 0), 0.8)
    col = np.clip(a * band[..., None], 0, 255)
    # Contornos: silueta, saltos de profundidad, borde pelo/piel y rasgos (ojos, cejas, labios, nariz)
    z = np.where(mask, zb, -10.0).astype(np.float32)
    # Saltos de profundidad grandes (orejas, mentón, pelo sobre la frente); las uniones entre
    # piezas de piel (cara, cuello, cuero cabelludo) quedan a pocos mm y no se marcan.
    # Material de contorno: el cuero cabelludo (3) cuenta como piel (1).
    km = np.where(kind == 3, 1, kind).astype(np.uint8)
    zp = np.pad(z, 1, mode='edge'); kp = np.pad(km, 1, mode='edge')
    depth_edge = np.zeros(z.shape, bool)
    H, W = z.shape
    for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        zn = zp[1 + dy:1 + dy + H, 1 + dx:1 + dx + W]; kn = kp[1 + dy:1 + dy + H, 1 + dx:1 + dx + W]
        # Las piezas de piel (cara, cuello, cuero cabelludo) no se separan con línea aunque no
        # estén a la misma profundidad; sí el pelo sobre la piel, las orejas sobre el pelo, etc.
        depth_edge |= (np.abs(z - zn) > 0.012) & ((km != kn) | (km == 2))
    kind_edge = cv2.Canny((km * 60).astype(np.uint8), 10, 30) > 0
    lumi = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2GRAY)
    feat = (cv2.Canny(lumi, 40, 90) > 0) & (kind == 1)
    feat &= ~(cv2.dilate((kind == 4).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
    edge = depth_edge | kind_edge
    k = max(1, out_size * 0 + 1)
    edge = cv2.dilate(edge.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=k) > 0
    out = np.zeros(alb.shape[:2] + (4,), np.uint8)
    out[..., :3] = col.astype(np.uint8)
    out[..., 3] = np.where(mask | edge, 255, 0)
    out[feat, :3] = (out[feat, :3] * 0.55).astype(np.uint8)
    out[edge, :3] = INK
    img = Image.fromarray(out)
    return img.resize((out_size, out_size), Image.LANCZOS)


def portrait(A, M, pid, ap, presets, views=('front', 'side', 'back'), size=256, window=None):
    skin_rgb = np.array([int(presets['skin'].get(ap.get('Skin Colour', '3'), '#c19572')[i:i + 2], 16) for i in (1, 3, 5)], float)
    if A.faces.has(pid):
        meshes, own_eyes = scan_head(A, pid, ap)
        src = 'escaneada'
        if not own_eyes:
            meshes += eyes(A, ap)
    else:
        meshes, src = editor_head(A, M, ap, skin_rgb)
        src = f'editor · pelo {src}'
        meshes += eyes(A, ap)
    return [toonify(*rasterize(meshes, v, size * 2, window), size) for v in views], src


# ───────────────────────── lote para el juego ─────────────────────────

_W = {}


def _init_worker():
    _W['A'] = Assets(); _W['M'] = Montage(_W['A']); _W['presets'] = pa.load_presets()
    _W['ap'] = {r['Id']: r for r in csv.DictReader(open(DB / 'All appeaarances exported.csv', encoding='utf-8-sig'), delimiter=';')}


def _render_player(args):
    pid, size = args
    try:
        views, src = portrait(_W['A'], _W['M'], pid, _W['ap'][pid], _W['presets'], views=('front', 'back'), size=size,
                              window=(SPRITE_CENTER_Y, SPRITE_SPAN))
        out = []
        for im in views:
            import io
            b = io.BytesIO(); im.save(b, 'PNG'); out.append(b.getvalue())
        return pid, out, src.split(' ')[0]
    except Exception as e:  # un jugador que falla no frena el lote: el juego usa la cabeza simple
        return pid, None, f'error: {e}'


def build_sprites(team_ids=None, size=112, jobs=14):
    """Retratos de frente/espalda de los pateadores y arqueros de cada equipo (una imagen por
    equipo: fila = jugador, columnas = frente, espalda) + índice JSON."""
    import io, json, time
    from multiprocessing import Pool
    data = json.loads((DB / 'penales' / 'equipos.json').read_text(encoding='utf-8'))
    teams = [t for t in data['teams'] if not team_ids or t['id'] in team_ids]
    players = sorted({pid for t in teams for pid in t['kickers'] + t['keepers']})
    out_dir = ROOT / 'assets' / 'penales' / 'retratos'
    out_dir.mkdir(parents=True, exist_ok=True)
    t0 = time.time(); imgs = {}; fuentes = {}
    with Pool(jobs, initializer=_init_worker) as pool:
        for k, (pid, views, src) in enumerate(pool.imap_unordered(_render_player, [(p, size) for p in players], chunksize=4)):
            if views:
                imgs[pid] = [Image.open(io.BytesIO(v)).convert('RGBA') for v in views]
            fuentes[src] = fuentes.get(src, 0) + 1
            if (k + 1) % 100 == 0:
                print(f'{k + 1}/{len(players)} · {time.time() - t0:.0f} s', flush=True)
    index = {'version': 1, 'cell': size, 'span': SPRITE_SPAN, 'offsetY': round(SPRITE_CENTER_Y - HEAD_CENTER_Y, 3), 'teams': {}}
    for t in teams:
        ids = [pid for pid in dict.fromkeys(t['kickers'] + t['keepers']) if pid in imgs]
        if not ids:
            continue
        sheet = Image.new('RGBA', (2 * size, len(ids) * size), (0, 0, 0, 0))
        for row, pid in enumerate(ids):
            for col, im in enumerate(imgs[pid]):
                sheet.paste(im, (col * size, row * size))
        sheet.save(out_dir / f"{t['id']}.webp", 'WEBP', quality=86, method=6)
        index['teams'][t['id']] = {'rows': {pid: r for r, pid in enumerate(ids)}}
    (out_dir / 'index.json').write_text(json.dumps(index, separators=(',', ':')), encoding='utf-8')
    total = sum(f.stat().st_size for f in out_dir.glob('*.webp'))
    print(f'OK {len(imgs)}/{len(players)} jugadores, {len(index["teams"])} equipos, {total // 1024} KB en {time.time() - t0:.0f} s · {fuentes}')


def main(argv):
    if argv and argv[0] == '--sprites':
        teams = argv[1].split(',') if len(argv) > 1 and argv[1] != 'all' else None
        build_sprites(teams)
        return 0
    out, ids = Path(argv[0]), argv[1:]
    ap = {r['Id']: r for r in csv.DictReader(open(DB / 'All appeaarances exported.csv', encoding='utf-8-sig'), delimiter=';')}
    pl = {r['Id']: r for r in csv.DictReader(open(DB / 'All players exported.csv', encoding='utf-8-sig'), delimiter=';')}
    presets = pa.load_presets()
    A = Assets(); M = Montage(A)
    tiles = []
    for pid in ids:
        views, src = portrait(A, M, pid, ap[pid], presets)
        tiles.append((f"{pl[pid]['Name']} · {src}", views))
        print('ok', pid, src, flush=True)
    W = 256
    sheet = Image.new('RGB', (W * 3 + 40, len(tiles) * (W + 26) + 8), (61, 111, 158))
    d = ImageDraw.Draw(sheet)
    for k, (name, views) in enumerate(tiles):
        d.text((10, k * (W + 26) + 6), name, fill=(255, 255, 255))
        for j, im in enumerate(views):
            sheet.paste(im, (10 + j * (W + 10), k * (W + 26) + 22), im)
    sheet.save(out)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
