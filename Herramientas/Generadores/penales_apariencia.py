"""
Shootout Cup · apariencia cartoon de cada futbolista (descripción simplificada y unificada).

Dos fuentes, UNA sola descripción («look») para el motor de dibujo 2D:
  • Cara escaneada: existe `face/real/<ID>` en los paquetes que carga el juego (Facepack LAqP >
    DLC > juego base). El peinado, la barba y los colores salen de la geometría (hair_high,
    face_high) y de las texturas de la cara, leídas con las herramientas del Conversor de caras
    (solo lectura). El juego usa la textura del pelo tal cual (Pedri se ve rubio).
  • Cara del editor: parámetros de «All appeaarances exported.csv», interpretados con capturas
    reales del editor (Pavlidis, Henderson, Trincão, Saqid, Milla, Simakan, Lauriente, Grabara,
    Bardeli, Diaby, Hall, Savić, Catamo; 2026-11-16).
El color de ojos y el cuerpo (altura, peso, hombros) salen siempre de la base: el juego aplica
el color de ojos de la ficha también sobre las caras escaneadas (confirmado en Conversor_Caras).

Descripción (claves cortas, ver js/shootout-cup/render/cartoon/look.js):
  src 'scan'|'editor' · skin, hair, beardColor, brow, eyes (#hex)
  head {jaw 0-1}
  hairStyle {kind bald|buzz|short|medium|long|mohawk|curly|afro|dreads|braids,
             top 0-1, sides 0-3 (0 llenos … 3 rapados), back 0-3 (0 degradé … 3 hombros),
             fringe none|up|down|back|side, part -1|0|1, recede 0-2, bun, tail, band, shaggy}
  brows {thick 0-2, shape 0-2} · beard {kind none|stubble|goatee|chin|strap|full, must 0-2, density 0-1}
  body {h (cm), build -1..1, shoulders -1..1}

Uso (laboratorio de personajes, no toca el juego):
  python Herramientas/Generadores/penales_apariencia.py --lab ID [ID ...]
"""
from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
DB = ROOT / 'database'
LAB = ROOT / 'Herramientas' / 'Laboratorio-Personajes'
GAME = Path(r'D:/Program Files/KONAMI/Pro Evolution Soccer 2018')
V3 = Path(r'D:/Agustín/Proyectos codex/Trabajar sobre el PES/Proyectos/Conversor_Caras/Herramientas/Conversor V3')

# ───────────────────────── utilidades de color ─────────────────────────

def hexrgb(rgb) -> str:
    r, g, b = (max(0, min(255, int(round(float(c))))) for c in rgb)
    return f'#{r:02x}{g:02x}{b:02x}'


def pes63(v) -> float:
    try:
        x = max(0.0, min(63.0, float(v))) / 63.0
    except (TypeError, ValueError):
        return 0.0
    return 255.0 * (x ** 0.72)


def to_int(v, d=0) -> int:
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return d


def swatches(folder: str, mode: str) -> dict[str, str]:
    out = {}
    for p in (ROOT / 'img' / 'appearance' / folder).glob('*.webp'):
        im = Image.open(p).convert('RGB')
        if mode == 'center':
            out[p.stem] = hexrgb(im.getpixel((im.width // 2, im.height // 2)))
        else:
            out[p.stem] = hexrgb(np.asarray(im).reshape(-1, 3).mean(0))
    return out


def darker(hexc: str, k: float) -> str:
    n = int(hexc[1:], 16)
    return hexrgb([((n >> 16) & 255) * k, ((n >> 8) & 255) * k, (n & 255) * k])


# ───────────────────────── cuerpo (ambas fuentes) ─────────────────────────

def body_of(pl: dict, ap: dict) -> dict:
    h = to_int(pl.get('Height'), 180) or 180
    w = to_int(pl.get('Weight'), 75) or 75
    bmi = w / (h / 100) ** 2
    build = max(-1.0, min(1.0, (bmi - 23.0) / 3.0 + 0.08 * to_int(ap.get('Chest Measurement'))))
    shoulders = max(-1.0, min(1.0, to_int(ap.get('Shoulder Width')) / 5.0))
    return {'h': h, 'build': round(build, 2), 'shoulders': round(shoulders, 2)}


# ───────────────────────── cara del editor ─────────────────────────

# Peinados «Especial» (estilo 7): variante → forma (catálogo img/appearance/hair_variation).
SPECIAL = {
    1: {'kind': 'bald'}, 2: {'kind': 'buzz'}, 3: {'kind': 'buzz'}, 4: {'kind': 'buzz'}, 5: {'kind': 'buzz'}, 6: {'kind': 'buzz'},
    7: {'kind': 'short', 'recede': 2}, 8: {'kind': 'medium', 'shaggy': True}, 9: {'kind': 'mohawk', 'band': True},
    10: {'kind': 'long', 'tail': True, 'fringe': 'back'}, 11: {'kind': 'long', 'tail': True, 'fringe': 'back'},
    12: {'kind': 'medium', 'curly': True}, 13: {'kind': 'medium', 'fringe': 'down'}, 14: {'kind': 'short', 'shaggy': True, 'fringe': 'down'},
    15: {'kind': 'medium', 'fringe': 'side'}, 16: {'kind': 'short', 'fringe': 'back'}, 17: {'kind': 'medium', 'fringe': 'up', 'shaggy': True},
    18: {'kind': 'dreads', 'tail': True}, 19: {'kind': 'braids', 'tail': True}, 20: {'kind': 'long', 'tail': True},
    21: {'kind': 'medium', 'tail': True, 'fringe': 'back'}, 22: {'kind': 'medium', 'tail': True, 'fringe': 'back'},
    23: {'kind': 'long'}, 24: {'kind': 'medium', 'band': True}, 25: {'kind': 'short', 'fringe': 'back', 'band': True},
    26: {'kind': 'medium', 'bun': True, 'fringe': 'back'}, 27: {'kind': 'short', 'fringe': 'back'},
    28: {'kind': 'short', 'fringe': 'back', 'recede': 2}, 29: {'kind': 'medium', 'band': True},
}
TOP_BY_LEN = {0: 0.3, 1: 0.04, 2: 0.14, 3: 0.28, 4: 0.42, 5: 0.5}
BACK_BY_LEN = {0: 1, 1: 0, 2: 0, 3: 1, 4: 2, 5: 3}
# Vello facial (catálogo img/appearance/facial_hair, 1-20) → forma cartoon.
FACIAL = {
    1: ('none', 0), 2: ('goatee', 1), 3: ('goatee', 1), 4: ('goatee', 1), 5: ('goatee', 1), 6: ('goatee', 1),
    7: ('full', 1), 8: ('full', 1), 9: ('full', 1), 10: ('full', 1), 11: ('full', 1), 12: ('full', 1), 13: ('full', 1), 14: ('full', 1),
    15: ('chin', 1), 16: ('chin', 0), 17: ('chin', 0), 18: ('chin', 0), 19: ('strap', 0), 20: ('strap', 1),
}


def hair_editor(ap: dict) -> dict:
    style, L = to_int(ap.get('Overall - Style')), to_int(ap.get('Overall - Length'))
    var, wave = to_int(ap.get('Overall - Hair Variation')), to_int(ap.get('Overall - Wave Level'))
    font, parted, hairline = to_int(ap.get('Font - Style')), to_int(ap.get('Font - Parted')), to_int(ap.get('Font - Hairline'))
    sb, cropped = to_int(ap.get('Side/Back - Style')), to_int(ap.get('Side/Back - Cropped'))
    h = {'kind': 'short', 'top': TOP_BY_LEN.get(L, 0.28), 'sides': 0, 'back': BACK_BY_LEN.get(L, 1),
         'fringe': {1: 'up', 2: 'down', 3: 'back'}.get(font, 'up'),
         'part': -1 if parted in (2, 3) else 1 if parted in (5, 6) else 0,
         'recede': 2 if hairline == 3 else 1 if hairline == 2 else 0,
         'bun': False, 'tail': False, 'band': False, 'shaggy': False, 'curly': wave >= 5}
    if style == 7:
        sp = SPECIAL.get(var, {'kind': 'short'})
        h.update({k: v for k, v in sp.items()})
        if h['kind'] in ('bald', 'buzz'):
            h.update(top=0.0 if h['kind'] == 'bald' else 0.04, sides=3, back=0)
        elif h['kind'] == 'long':
            h.update(top=0.45, back=3)
        elif h['kind'] == 'medium':
            h.update(top=0.38, back=2 if not (h['tail'] or h['bun']) else 1)
        return h
    if style == 3:
        h.update(kind='mohawk', top=0.65 + 0.05 * max(0, L - 3), sides=3, back=0, fringe='up')
    elif style == 4:
        h.update(kind='curly' if L <= 3 else 'afro', top=0.32 if L <= 3 else 0.7, curly=True)
    elif style == 5:
        h.update(kind='dreads', top=0.3, back=max(1, BACK_BY_LEN.get(L, 1)))
    elif style == 6:
        h.update(kind='braids', top=0.1, back=max(1, BACK_BY_LEN.get(L, 1)), fringe='back')
    else:
        h['kind'] = {1: 'buzz', 2: 'short', 3: 'short', 4: 'medium', 5: 'long'}.get(L, 'short')
        if style == 2:   # «Seco»: un escalón más de largo, volumen y puntas irregulares (Trincão)
            h.update(kind={'short': 'medium', 'medium': 'long'}.get(h['kind'], h['kind']), shaggy=True,
                     top=h['top'] + 0.1, back=min(3, h['back'] + 1))
        if h['kind'] == 'buzz':
            h.update(sides=2, back=0)
    # Costados «Recortado» (y menos volumen/menos lateral): mandan sobre el largo (Henderson).
    if style != 3 and h['kind'] not in ('buzz',):
        if sb == 4:
            h['sides'] = 3 if cropped >= 3 else 2
            h['back'] = 0 if cropped >= 2 else min(h['back'], 1)
        elif sb in (2, 3):
            h['sides'] = max(h['sides'], 1)
    return h


def look_editor(ap: dict, pl: dict, presets: dict) -> dict:
    hp = ap.get('Hair Colour', '')
    # Presets 1-8 = colores fijos del juego; 9 = color propio (RGB de la ficha).
    hair = (presets['hair'].get(hp) if hp in {str(i) for i in range(1, 9)} else None) or hexrgb([pes63(ap.get(f'Hair Colour {c}')) for c in 'RGB'])
    kind, must = FACIAL.get(to_int(ap.get('Facial Hair Type'), 1), ('none', 0))
    density = [0.3, 0.55, 0.8, 1.0][max(0, min(3, to_int(ap.get('Thickness'))))]
    if kind != 'none' and density <= 0.3 and kind == 'full':
        kind = 'stubble'
    jaw = max(0.0, min(1.0, 0.5 + (to_int(ap.get('Jawline')) + to_int(ap.get('Chin Width'))) / 28))
    return {
        'src': 'editor',
        'skin': presets['skin'].get(ap.get('Skin Colour', ''), presets['skin'].get('3', '#c19572')),
        'hair': hair,
        'beardColor': hexrgb([pes63(ap.get(f'Facial Hair Colour {c}')) for c in 'RGB']),
        'brow': hexrgb([pes63(ap.get(f'Eyebrow Colour {c}')) for c in 'RGB']),
        'eyes': presets['iris'].get(ap.get('Iris Colour', ''), '#5a4632'),
        'head': {'jaw': round(jaw, 2)},
        'hairStyle': hair_editor(ap),
        'brows': {'thick': max(0, min(2, to_int(ap.get('Eyebrow Thickness')))), 'shape': {1: 1, 2: 2, 3: 0, 4: 1, 5: 1, 6: 0, 7: 2, 8: 0}.get(to_int(ap.get('Eyebrow Type'), 1), 1)},
        'beard': {'kind': kind, 'must': must, 'density': density if kind != 'none' or must else 0},
    }


# ───────────────────────── cara escaneada ─────────────────────────

def _readers():
    for p in (V3 / 'etapa1_PES2018' / 'herramientas', V3 / 'conversor', V3 / 'etapa2_reconstruccion' / 'herramientas'):
        if str(p) not in sys.path:
            sys.path.insert(0, str(p))
    from cpk import Cpk
    import fpk, fmdl, ftex
    from conversor_v3 import decodificar_mips
    return Cpk, fpk, fmdl, ftex, decodificar_mips


class FaceSource:
    """Índice de caras reales por ID, con la prioridad de carga del juego."""
    PAT = re.compile(r'model/character/face/real/(\d+)/', re.I)

    def __init__(self):
        self.Cpk, self.fpk, self.fmdl, self.ftex, self.decode = _readers()
        order = [GAME / 'download' / 'Facepack LAqP PES 2018 V1.cpk'] + sorted((GAME / 'download').glob('dt80_*.cpk'), reverse=True) + [GAME / 'Data' / 'dt36_g4.cpk']
        self.index: dict[str, tuple] = {}
        self.cpks = {}
        for p in order:
            if not p.exists():
                continue
            c = self.cpks[p] = self.Cpk(p)
            local: dict[str, dict] = {}
            for e in c.entradas:
                m = self.PAT.search(e['ruta'] + '/')
                if m:
                    local.setdefault(m.group(1), {})[e['nombre'].lower()] = e
            for pid, files in local.items():
                self.index.setdefault(pid, (p, files))   # el primero en la lista manda

    def has(self, pid: str) -> bool:
        return pid in self.index and 'face.fpk' in self.index[pid][1]

    def read(self, pid, name):
        p, files = self.index[pid]
        e = files.get(name.lower())
        return self.cpks[p].leer(e) if e else None

    def texture(self, pid, name):
        if not name:
            return None
        b = self.read(pid, name.lower().replace('.dds', '.ftex').replace('.tga', '.ftex'))
        return self.decode(self.ftex.leer(b))[0] if b else None

    def meshes(self, pid):
        fp = self.fpk.leer(self.read(pid, 'face.fpk'))
        parts = {a.nombre.split('/')[-1].lower(): a.datos for a in fp.archivos}
        out = []
        for part in ('face_high.fmdl', 'hair_high.fmdl'):
            if part not in parts:
                continue
            f = self.fmdl.leer(parts[part])
            d = self.fmdl.describir(f)
            for k, m in enumerate(f.bloques.get(3, [])):
                v = self.fmdl.vertices(f, m)
                info = d['mallas'][k]
                inst = next(i for i in d['instancias'] if i['nombre'] == info['instancia'])
                tex = next((t['archivo'] for t in inst['texturas'] if 'base' in t['slot'].lower() or 'diffuse' in t['slot'].lower()), None)
                out.append({'part': part, 'material': info['material'], 'tex': tex, 'pos': v['posicion'].astype(float),
                            'uv': v.get('uv0', np.zeros((len(v['posicion']), 2))).astype(float), 'tri': self.fmdl.indices(f, m, 0).astype(int)})
        return out


def _sample(tex, uv):
    if tex is None or not len(uv):
        return np.zeros((0, 4))
    th, tw = tex.shape[:2]
    return tex[np.clip((uv[:, 1] % 1) * th, 0, th - 1).astype(int), np.clip((uv[:, 0] % 1) * tw, 0, tw - 1).astype(int)].astype(float)


def look_scan(src: FaceSource, pid: str) -> tuple[dict, dict]:
    ms = src.meshes(pid)
    face = [m for m in ms if m['part'] == 'face_high.fmdl' and 'skin' in m['material']]
    # Pelo = mallas de hair_high con textura de pelo. Las capas con textura de la cara (degradés
    # y rapados, como Pedri) no son pelo: se cuentan aparte como «costados rapados».
    hairm = [m for m in ms if m['part'] == 'hair_high.fmdl' and any(w in (m['tex'] or '').lower() for w in ('hair', 'beard', 'cap'))]
    shells = [m for m in ms if m['part'] == 'hair_high.fmdl' and 'face_bsm' in (m['tex'] or '').lower()]
    F = np.concatenate([m['pos'] for m in face])
    top_skull = F[:, 1].max()
    ftex = src.texture(pid, face[0]['tex'])
    FU = np.concatenate([m['uv'] for m in face])
    def region(cond):
        sel = cond(F)
        return _sample(ftex, FU[sel])[:, :3]
    cheek = region(lambda P: (P[:, 1] > 1.64) & (P[:, 1] < 1.69) & (np.abs(P[:, 0]) > 0.035) & (np.abs(P[:, 0]) < 0.07) & (P[:, 2] > 0.12))
    forehead = region(lambda P: (P[:, 1] > 1.735) & (P[:, 1] < 1.775) & (np.abs(P[:, 0]) < 0.045) & (P[:, 2] > 0.15))
    chin = region(lambda P: (P[:, 1] > 1.565) & (P[:, 1] < 1.605) & (np.abs(P[:, 0]) < 0.035) & (P[:, 2] > 0.13))
    jawr = region(lambda P: (P[:, 1] > 1.58) & (P[:, 1] < 1.63) & (np.abs(P[:, 0]) > 0.045) & (np.abs(P[:, 0]) < 0.08) & (P[:, 2] > 0.08))
    lip = region(lambda P: (P[:, 1] > 1.628) & (P[:, 1] < 1.645) & (np.abs(P[:, 0]) < 0.022) & (P[:, 2] > 0.17))
    brow = region(lambda P: (P[:, 1] > 1.705) & (P[:, 1] < 1.725) & (np.abs(P[:, 0]) > 0.02) & (np.abs(P[:, 0]) < 0.06) & (P[:, 2] > 0.15))
    # Piel: frente y mejillas, tonos claros (percentil 70): la textura trae sombras y barba incorporadas.
    skin_px = np.concatenate([x for x in (forehead, cheek) if len(x)]) if (len(forehead) or len(cheek)) else np.zeros((0, 3))
    if len(skin_px):
        lumv = skin_px @ np.array([0.299, 0.587, 0.114])
        skin = skin_px[lumv >= np.percentile(lumv, 70)].mean(0)
    else:
        skin = np.array([193, 149, 114])
    # La textura es el color base sin la luz del juego: se aclara para igualar los tonos del editor.
    skin = np.clip(skin * 1.2, 0, 255)
    lum = lambda c: float(np.dot(c, [0.299, 0.587, 0.114])) if len(c) else 0.0
    sk = lum(skin)
    dark = lambda reg: max(0.0, (sk - lum(np.median(reg, 0))) / max(30.0, sk)) if len(reg) else 0.0
    # Pelo: geometría (sin la barba, que está adelante y abajo).
    H = np.concatenate([m['pos'] for m in hairm]) if hairm else np.zeros((0, 3))
    hcol = []
    for m in hairm:
        t = src.texture(pid, m['tex'])
        s = _sample(t, m['uv'])
        if len(s):
            hcol.append(s[s[:, 3] > 60][:, :3])
    hcol = np.concatenate(hcol) if hcol else np.zeros((0, 3))
    beard_geo = H[(H[:, 1] < 1.655) & (H[:, 2] > 0.09)] if len(H) else H
    scalp = H[~((H[:, 1] < 1.655) & (H[:, 2] > 0.09))] if len(H) else H
    m = {'n_pelo': int(len(scalp)), 'n_barba_geo': int(len(beard_geo)), 'capas_piel': len(shells)}
    if len(scalp) < 30:
        hs = {'kind': 'bald', 'top': 0.0, 'sides': 3, 'back': 0}
    else:
        top = float(scalp[:, 1].max() - top_skull)
        side_band = scalp[(scalp[:, 1] > 1.64) & (scalp[:, 1] < 1.74) & (scalp[:, 2] < 0.12)]
        side_w = float(np.abs(side_band[:, 0]).max()) if len(side_band) else 0.0
        back = scalp[scalp[:, 2] < 0.03]
        low_back = float(back[:, 1].min()) if len(back) else 1.75
        behind = scalp[scalp[:, 2] < -0.075]
        front = scalp[(scalp[:, 2] > 0.15) & (scalp[:, 1] < top_skull - 0.03)]
        width = float(np.abs(scalp[:, 0]).max())
        m.update(top=round(top, 3), side_w=round(side_w, 3), low_back=round(low_back, 3), behind=int(len(behind)), front=int(len(front)), width=round(width, 3))
        backn = 3 if low_back < 1.55 else 2 if low_back < 1.61 else 1 if low_back < 1.665 else 0
        sides = 0 if side_w > 0.104 else 1 if side_w > 0.099 else 2 if side_w > 0.09 else 3
        if shells:
            sides = max(sides, 2)
        thin = top < 0.012 and width < 0.1
        if thin:
            kind = 'buzz'
        elif backn >= 2 and side_w > 0.11:
            kind = 'long'
        elif width > 0.118 and top > 0.035 and backn <= 2:
            kind = 'afro'
        elif backn >= 3:
            kind = 'long'
        elif top > 0.04 and sides >= 2 and width < 0.1:
            kind = 'mohawk' if width < 0.09 else 'short'
        elif top > 0.022 or backn >= 2:
            kind = 'medium'
        else:
            kind = 'short'
        hs = {'kind': kind, 'top': round(min(1.0, max(0.03, top / 0.07)), 2), 'sides': sides, 'back': backn,
              'fringe': 'down' if len(front) > 40 else 'up', 'part': 0, 'recede': 0,
              'bun': bool(len(behind) > 30 and behind[:, 1].mean() > 1.75), 'tail': bool(len(behind) > 30 and behind[:, 1].mean() <= 1.75),
              'band': any('accessory' in (mm['material'] or '') for mm in ms), 'shaggy': False, 'curly': False}
    hair_hex = hexrgb(np.median(hcol, 0)) if len(hcol) else '#2a221c'
    beard_d = max(dark(chin), dark(jawr) * 0.9)
    must_d = dark(lip)
    m.update(barba=round(beard_d, 2), bigote=round(must_d, 2))
    if len(beard_geo) > 300 or beard_d > 0.35:
        bk = 'full'
    elif beard_d > 0.2:
        bk = 'stubble' if dark(jawr) > 0.15 else 'goatee'
    elif dark(chin) > 0.2:
        bk = 'chin'
    else:
        bk = 'none'
    look = {
        'src': 'scan',
        'skin': hexrgb(skin),
        'hair': hair_hex,
        'beardColor': darker(hair_hex, 0.9),
        'brow': darker(hair_hex, 0.85) if len(brow) else hair_hex,
        'head': {'jaw': 0.5},
        'hairStyle': hs,
        'brows': {'thick': 2 if dark(brow) > 0.45 else 1 if dark(brow) > 0.25 else 0, 'shape': 1},
        'beard': {'kind': bk, 'must': 1 if must_d > 0.18 else 0, 'density': round(min(1.0, max(0.3, beard_d * 1.2)), 2) if bk != 'none' else 0},
    }
    return look, m


# ───────────────────────── laboratorio ─────────────────────────

REVISION = Path(__file__).with_name('penales_apariencia_revision.json')


def apply_revision(pid: str, look: dict) -> dict:
    rev = json.loads(REVISION.read_text(encoding='utf-8')).get('players', {}).get(pid) if REVISION.exists() else None
    if rev:
        for key in ('hairStyle', 'beard'):
            if key in rev:
                look[key] = {**look[key], **rev[key]}
        look['revisado'] = rev.get('nota', True)
    return look


def load_presets() -> dict:
    return {'skin': swatches('skin_colour', 'center'), 'hair': swatches('hair_colour', 'mean'), 'iris': swatches('iris_colour', 'center')}


def main(argv: list[str]) -> int:
    if not argv or argv[0] != '--lab':
        print(__doc__)
        return 1
    ids = argv[1:]
    ap = {r['Id']: r for r in csv.DictReader(open(DB / 'All appeaarances exported.csv', encoding='utf-8-sig'), delimiter=';')}
    pl = {r['Id']: r for r in csv.DictReader(open(DB / 'All players exported.csv', encoding='utf-8-sig'), delimiter=';')}
    presets = load_presets()
    src = FaceSource()
    out = {}
    for pid in ids:
        a, p = ap[pid], pl[pid]
        base = look_editor(a, p, presets)
        if src.has(pid):
            look, metrics = look_scan(src, pid)
            look = apply_revision(pid, look)
            look['eyes'] = base['eyes']            # el juego aplica el color de ojos de la ficha
            look['head'] = base['head']
        else:
            look, metrics = base, {}
        look['body'] = body_of(p, a)
        out[pid] = {'name': p.get('Name') or pid, 'look': look, 'metrics': metrics, 'source': src.index[pid][0].name if src.has(pid) else 'editor'}
        print(f"{pid} {out[pid]['name']}: {look['src']} · pelo {look['hairStyle']} · barba {look['beard']} · {metrics}")
    LAB.mkdir(parents=True, exist_ok=True)
    (LAB / 'personajes.json').write_text(json.dumps({'players': out}, ensure_ascii=False, indent=1), encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
