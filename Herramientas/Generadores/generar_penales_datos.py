"""
LAqP Arcade · Tanda Final (juego de penales): genera los datos compactos del juego.

Lee únicamente archivos locales (no modifica la base):
  database/index.json                     → equipos, ligas y jugadores publicados (stats)
  database/All players exported.csv       → Shirt, Penalty Kick (estilo de carrera)
  database/All appeaarances exported.csv  → piel, pelo, barba, guantes, mangas
  database/All teams exported.csv         → Team Color 1/2 (escala 0-63), nombres de equipos extra
  database/All squads exported.csv        → dorsales y planteles de los equipos extra
  database/All leagues exported.csv       → ligas actuales (exportación más reciente de la base)
  img/kits_preview/<id>/<id>_DEF_*.webp   → camisetas: se analizan colores y patrón (respaldo)
  Herramientas/Recursos/Penales/kits-ftex.json → equipaciones reales (texturas del juego, ver
                                          generar_penales_kits.py): reemplazan al análisis anterior
  img/appearance/skin_colour, hair_colour → muestras de color de los presets
Escribe:
  database/penales/equipos.json

Uso:  python Herramientas/Generadores/generar_penales_datos.py
Volver a ejecutarlo después de regenerar la base de datos o los kits.

Formato (schemaVersion 1): ver js/shootout-cup/README.md.

Competiciones (Shootout Cup): cada equipo lleva `country` (código FIFA de 3 letras),
`div` (1 = primera división, 2 = ascenso) y, en selecciones, `conf` (confederación).
La pertenencia a ligas sale de «All leagues exported.csv» (más reciente que index.json).
Los equipos que la base tiene pero index.json no publica (p. ej. Ajax, Benfica, Galatasaray,
el ascenso argentino y brasileño de «Otros latinoamericanos») se agregan con las
estadísticas de «All players exported.csv». Ningún equipo ni jugador es inventado.
"""
from __future__ import annotations

import csv
import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
DB = ROOT / 'database'
OUT = DB / 'penales' / 'equipos.json'

KICKERS_PER_TEAM = 11
KEEPERS_PER_TEAM = 2

# Correcciones manuales de colores que la imagen no permite deducir (pantalón, medias).
# Clave: id de equipo. Valores parciales; se mezclan sobre el kit detectado.
KIT_OVERRIDES = {
    '50': {'home': {'shorts': '#141a33', 'socks': '#ffffff'}},           # Argentina
    '138': {'home': {'shorts': '#111111', 'socks': '#ffffff'}},          # River Plate
    '139': {'home': {'shorts': '#0b2a6b', 'socks': '#0b2a6b'}},          # Boca Juniors
    '45': {'home': {'shorts': '#1450a8', 'socks': '#ffffff'}},           # Brasil
    '8': {'home': {'shorts': '#ffffff', 'socks': '#d0202e'}},            # Francia
    '14': {'home': {'shorts': '#111111', 'socks': '#ffffff'}},           # Alemania
    '7': {'home': {'shorts': '#0e2a6b', 'socks': '#111111'}},            # España
    '49': {'home': {'shorts': '#111111', 'socks': '#111111'}},           # Uruguay
    '108': {'home': {'shorts': '#0e2a6b', 'socks': '#0e2a6b'}},          # Barcelona
    '109': {'home': {'shorts': '#ffffff', 'socks': '#ffffff'}},          # Real Madrid
}


# País de cada liga de un solo país (código FIFA).
LEAGUE_COUNTRY = {
    '204': 'ENG', '29': 'ENG', '236': 'ESP', '30': 'ESP', '215': 'ITA', '32': 'ITA', '208': 'FRA',
    '210': 'GER', '1000': 'NED', '1001': 'POR', '146': 'BRA', '144': 'ARG', '147': 'CHI', '31': 'KSA', '68': 'FRA',
}
# Segundas divisiones (las listas de la base de primera ya incluyen a los ascendidos).
SECOND_DIVISION = {'29', '30', '32', '68'}
# Ligas mixtas: país por id de club (el campo Country de la base no es confiable en clubes).
CLUB_COUNTRY = {
    # Otras ligas europeas
    '4021': 'POL', '199': 'POL', '130': 'TUR', '197': 'TUR', '273': 'TUR',
    '4022': 'AUT', '269': 'BEL', '1196': 'BEL', '174': 'BEL', '1203': 'CRO', '5189': 'CZE', '1207': 'DEN', '4090': 'DEN',
    '270': 'GRE', '133': 'GRE', '198': 'GRE', '1212': 'GRE', '210': 'HUN', '2350': 'MDA', '2357': 'NOR', '1216': 'ROU',
    '135': 'RUS', '1218': 'RUS', '1217': 'RUS', '4013': 'SCO', '2353': 'SCO', '2356': 'SRB', '1702': 'SWE',
    '1706': 'SUI', '1950': 'SUI', '134': 'UKR', '1232': 'UKR',
    # CONCACAF Leagues Cup
    '4040': 'MEX', '2694': 'MEX', '4001': 'MEX', '4041': 'MEX', '4005': 'MEX', '2480': 'MEX', '2501': 'MEX',
    '2478': 'USA', '2488': 'USA', '4043': 'USA', '2496': 'USA', '4004': 'USA', '4042': 'USA', '4044': 'USA',
    # Otros latinoamericanos
    '2695': 'BOL', '4000': 'BOL',
    '2490': 'COL', '2481': 'COL', '2193': 'COL', '4039': 'COL', '1258': 'COL', '2497': 'COL',
    '4038': 'ECU', '2245': 'ECU', '2483': 'ECU',
    '4002': 'PAR', '4046': 'PAR', '4045': 'PAR',
    '2287': 'PER', '2216': 'PER', '2514': 'PER', '2473': 'PER',
    '4003': 'URU', '4037': 'URU',
    '2484': 'VEN', '2494': 'VEN',
    '2708': 'CHI',
    '1921': 'ARG', '4996': 'ARG', '1923': 'ARG', '1924': 'ARG', '4999': 'ARG', '2540': 'ARG',
    '2729': 'ARG', '4910': 'ARG', '1925': 'ARG',
    '2451': 'BRA', '2452': 'BRA', '2465': 'BRA', '1936': 'BRA',
}
# Clubes de «Otros latinoamericanos» que no están en la primera división de su país.
LOWER_DIVISION_CLUBS = {'2708', '1921', '4996', '1923', '1924', '4999', '2540', '2729', '4910', '1925',
                        '2451', '2452', '2465', '1936'}
# Selecciones: confederación por liga de selecciones (Nueva Zelanda es OFC).
NATIONAL_CONF = {'9009': 'UEFA', '9001': 'CONMEBOL', '9006': 'CAF', '9007': 'CONCACAF', '9008': 'AFC'}
NATIONAL_CONF_OVERRIDE = {'1141': 'OFC'}
NATIONAL_CODE = {
    '7': 'ESP', '14': 'GER', '9': 'BEL', '8': 'FRA', '12': 'ITA', '5': 'ENG', '6': 'POR', '10': 'NED',
    '24': 'CRO', '11': 'SUI', '16': 'NOR', '21': 'AUT', '1170': 'BIH', '13': 'CZE', '3': 'SCO', '17': 'SWE',
    '29': 'TUR', '38': 'SEN', '32': 'MAR', '1040': 'ALG', '1051': 'CIV', '34': 'EGY', '1058': 'GHA',
    '37': 'RSA', '33': 'TUN', '39': 'USA', '40': 'MEX', '1113': 'PAN', '50': 'ARG', '1128': 'BOL',
    '45': 'BRA', '47': 'CHI', '44': 'COL', '51': 'ECU', '48': 'PAR', '46': 'PER', '49': 'URU',
    '1129': 'VEN', '52': 'JPN', '53': 'KOR', '57': 'AUS', '55': 'IRN', '1010': 'IRQ', '1011': 'JOR',
    '1026': 'QAT', '56': 'KSA', '1184': 'UZB', '1141': 'NZL',
}
# Un club entra al juego cuando tiene su uniforme real (kits-ftex.json). Excepciones que ya estaban, con camiseta aproximada:
SIN_UNIFORME_REAL = {'2547', '2543', '4321', '2714', '2542', '2360', '2708', '1921', '4999', '2540'}

# La exportación trae este nombre con un carácter dañado.
TEAM_NAME_FIX = {'1255': 'SÃO PAULO FC'}


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding='utf-8-sig', newline='') as fh:
        return list(csv.DictReader(fh, delimiter=';'))


def hexrgb(rgb) -> str:
    r, g, b = (max(0, min(255, int(round(c)))) for c in rgb)
    return f'#{r:02x}{g:02x}{b:02x}'


def pes63(v) -> float:
    """Canal PES (0-63) → 0-255 con la curva que coincide con las muestras de color del juego."""
    try:
        x = max(0.0, min(63.0, float(v))) / 63.0
    except (TypeError, ValueError):
        return 0.0
    return 255.0 * (x ** 0.72)


def swatch_colors(folder: str, count: int, mode: str) -> dict[str, str]:
    out = {}
    for i in range(1, count + 1):
        p = ROOT / 'img' / 'appearance' / folder / f'{i}.webp'
        if not p.exists():
            continue
        im = Image.open(p).convert('RGB')
        if mode == 'center':
            out[str(i)] = hexrgb(im.getpixel((im.width // 2, im.height // 2)))
        else:
            out[str(i)] = hexrgb(im.resize((1, 1), Image.BOX).getpixel((0, 0)))
    return out


# ───────────────────────── Análisis de camisetas ─────────────────────────

def _kmeans(px: np.ndarray, k: int, iters: int = 12) -> tuple[np.ndarray, np.ndarray]:
    # Inicialización determinística: percentiles de luminancia.
    lum = px @ np.array([0.299, 0.587, 0.114])
    order = np.argsort(lum)
    centers = np.array([px[order[int((i + 0.5) / k * (len(px) - 1))]] for i in range(k)], dtype=float)
    labels = np.zeros(len(px), dtype=int)
    for _ in range(iters):
        d = ((px[:, None, :] - centers[None, :, :]) ** 2).sum(-1)
        labels = d.argmin(1)
        for j in range(k):
            sel = px[labels == j]
            if len(sel):
                centers[j] = sel.mean(0)
    return centers, labels


def _dist(a, b) -> float:
    return float(np.sqrt(((np.asarray(a, float) - np.asarray(b, float)) ** 2).sum()))


def _unshade(c) -> np.ndarray:
    """Compensa la iluminación del render del preview (los blancos salen grises)."""
    return np.clip(np.asarray(c, float) * 1.16 + 6, 0, 255)


def _dominant(px: np.ndarray) -> np.ndarray:
    if not len(px):
        return np.array([200, 200, 200], float)
    centers, labels = _kmeans(px, 2, 8)
    counts = np.bincount(labels, minlength=2)
    return centers[counts.argmax()]


def _transitions(profile: np.ndarray, thr: float = 0.5) -> int:
    if len(profile) >= 7:  # suavizado: logos y sombras no deben contar como rayas
        profile = np.convolve(profile, np.ones(5) / 5, mode='valid')
    on = profile > thr
    return int(np.count_nonzero(on[1:] != on[:-1]))


def analyse_shirt(path: Path) -> dict | None:
    """Detecta base, acento y patrón (solid, stripes, hoops, sash, halves) de una camiseta 256x256."""
    if not path.exists():
        return None
    im = np.asarray(Image.open(path).convert('RGBA').resize((128, 128), Image.BILINEAR)).astype(float)
    rgb, alpha = im[..., :3], im[..., 3]
    # Cuerpo: zona central sin mangas ni cuello.
    y0, y1, x0, x1 = 34, 118, 38, 90
    body = rgb[y0:y1, x0:x1]
    body_a = alpha[y0:y1, x0:x1] > 200
    px = body[body_a]
    if len(px) < 200:
        return None
    centers, labels = _kmeans(px, 3)
    counts = np.bincount(labels, minlength=3).astype(float)
    # Fusionar sombras del mismo color.
    groups = []
    for j in np.argsort(-counts):
        for g in groups:
            if _dist(centers[j], centers[g[0]]) < 62:
                g.append(j)
                break
        else:
            groups.append([j])
    gcount = [counts[g].sum() for g in groups]
    gcolor = [np.average(centers[g], axis=0, weights=counts[g]) for g in groups]
    order = np.argsort(gcount)[::-1]
    base = gcolor[order[0]]
    total = counts.sum()
    accent = gcolor[order[1]] if len(order) > 1 else base
    accent_share = (gcount[order[1]] / total) if len(order) > 1 else 0.0

    # Mangas (lado izquierdo de la imagen).
    sleeve_px = rgb[34:52, 8:26][alpha[34:52, 8:26] > 200]
    sleeves = _dominant(sleeve_px) if len(sleeve_px) > 20 else base

    pattern, stripes, sash_dir = 'solid', 0, 0
    if accent_share >= 0.14 and _dist(base, accent) > 70:
        db = ((body - base) ** 2).sum(-1)
        da = ((body - accent) ** 2).sum(-1)
        mask = ((da < db) & body_a).astype(float)
        valid = body_a.astype(float)
        h, w = mask.shape
        yy, xx = np.mgrid[0:h, 0:w]

        def profile(coord, bins):
            idx = np.clip(((coord - coord.min()) / (np.ptp(coord) + 1e-9) * (bins - 1)).round().astype(int), 0, bins - 1)
            num = np.bincount(idx.ravel(), weights=mask.ravel(), minlength=bins)
            den = np.bincount(idx.ravel(), weights=valid.ravel(), minlength=bins)
            return np.where(den > 3, num / np.maximum(den, 1), np.nan)

        profiles = {
            'v': profile(xx, w),          # varía por columna → bastones verticales
            'h': profile(yy, h),          # varía por fila → franjas horizontales
            'd1': profile(xx + yy, w + h),  # banda «\»
            'd2': profile(xx - yy, w + h),  # banda «/»
        }
        scores = {k: float(np.nanvar(p)) for k, p in profiles.items()}
        best = max(scores, key=scores.get)
        prof = profiles[best][~np.isnan(profiles[best])]
        trans = _transitions(prof)
        if scores[best] < 0.03:
            pattern = 'solid'
        elif best == 'v':
            if trans <= 1:
                pattern = 'halves'
            else:
                # El cuerpo analizado cubre ~72% del torso: se extrapola al ancho completo.
                pattern, stripes = 'stripes', max(3, round((trans + 1) / 2 * 1.4))
        elif best == 'h':
            pattern, stripes = ('band', 1) if trans <= 2 else ('hoops', max(2, round((trans + 1) / 2)))
        else:
            pattern = 'sash'
            # d1 crece con x+y: banda de arriba-izquierda a abajo-derecha (en pantalla).
            sash_dir = 1 if best == 'd1' else -1
    return {
        'pattern': pattern,
        'base': hexrgb(_unshade(base)),
        'accent': hexrgb(_unshade(accent)),
        'sleeves': hexrgb(_unshade(sleeves)),
        'stripes': int(stripes),
        'sashDir': int(sash_dir),
    }


def team_colors(row: dict | None) -> tuple[str, str]:
    if not row:
        return '#dddddd', '#333333'
    c1 = [pes63(row.get(f'Team Color 1 {c}')) for c in 'RGB']
    c2 = [pes63(row.get(f'Team Color 2 {c}')) for c in 'RGB']
    return hexrgb(c1), hexrgb(c2)


def _hexdist(a: str, b: str) -> float:
    return _dist([int(a[i:i + 2], 16) for i in (1, 3, 5)], [int(b[i:i + 2], 16) for i in (1, 3, 5)])


def build_kit(team_id: str, slot: str, colors: tuple[str, str]) -> dict:
    path = ROOT / 'img' / 'kits_preview' / team_id / f'{team_id}_DEF_{slot}.webp'
    kit = analyse_shirt(path)
    c1, c2 = colors
    if kit is None:
        kit = {'pattern': 'solid', 'base': c1, 'accent': c2, 'sleeves': c1, 'stripes': 0, 'sashDir': 0, 'fallback': True}
    # Pantalón y medias: el preview no los muestra → color de equipo que contraste con la base.
    alt = c2 if _hexdist(c2, kit['base']) > 60 else c1
    kit.setdefault('shorts', alt)
    kit.setdefault('socks', kit['base'] if kit['pattern'] == 'solid' else alt)
    return kit


# ───────────────────────── Jugadores ─────────────────────────

FACIAL_HAIR = {  # tipo PES → categoría de dibujo
    '1': 'none', '2': 'goatee', '3': 'goatee', '4': 'goatee', '5': 'goatee', '6': 'goatee',
    '7': 'beard', '8': 'beard', '9': 'full', '10': 'full', '11': 'full', '12': 'full',
    '13': 'full', '14': 'full', '15': 'stubble', '16': 'stubble', '17': 'stubble',
    '18': 'goatee', '19': 'stubble', '20': 'stubble',
}
MUSTACHE = {'2', '3', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '20'}
# «Overall - Style» del editor (0-7). Los nombres de cada valor TODAVÍA NO están verificados con el
# editor (pendiente de capturas). El 3 NO es cresta: lo usan Modrić, Kimmich, Di María, Mané; por eso
# queda «normal». Hoy sólo «mohawk» cambia el dibujo (pelo rapado más claro); el resto no se usa.
HAIR_STYLE = {'0': 'normal', '1': 'normal', '2': 'normal', '3': 'normal', '4': 'afro', '5': 'dreads', '6': 'braids', '7': 'normal'}
HAIR_LENGTH = {'0': 3, '1': 0, '2': 1, '3': 2, '4': 3, '5': 4}  # 0 rapado … 4 largo


def to_int(v, default=0) -> int:
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return default


def appearance(row: dict | None, skin_presets: dict, hair_presets: dict) -> dict | None:
    if not row:
        return None
    hair_preset = row.get('Hair Colour', '')
    if hair_preset in hair_presets:
        hair = hair_presets[hair_preset]
    else:
        hair = hexrgb([pes63(row.get(f'Hair Colour {c}')) for c in 'RGB'])
    fh_type = row.get('Facial Hair Type', '1')
    style = row.get('Overall - Style', '1')
    ap = {
        'skin': skin_presets.get(row.get('Skin Colour', ''), skin_presets.get('3')),
        'hair': hair,
        'hs': HAIR_STYLE.get(style, 'normal'),
        'hl': HAIR_LENGTH.get(row.get('Overall - Length', '3'), 2) if style != '7' else 2,
        'beard': FACIAL_HAIR.get(fh_type, 'none'),
        'must': 1 if fh_type in MUSTACHE else 0,
        'bc': hexrgb([pes63(row.get(f'Facial Hair Colour {c}')) for c in 'RGB']),
        'bt': to_int(row.get('Thickness'), 0),
        'gloves': 1 if row.get('Player Gloves') == '1' else 0,
        'ls': 1 if row.get('Sleeves') in ('2', '3') else 0,
        # contextura del editor (−7…+7): hombros, pecho, cintura, muslo, gemelo, brazo, largo de pierna
        'body': [to_int(row.get(c), 0) for c in ('Shoulder Width', 'Chest Measurement', 'Waist Size', 'Thigh Size', 'Calf Size', 'Arm Size', 'Leg Length')],
    }
    if style == '7':
        ap['approx'] = 1  # peinado especial (archivo propio): se usa un corte genérico
    return ap


FORMATION_SLOTS = 11
# Puestos de PES en el orden de la exportación (0 = arquero … 12 = centrodelantero).
POSITIONS = ('GK', 'CB', 'LB', 'RB', 'DMF', 'CMF', 'LMF', 'RMF', 'AMF', 'LWF', 'RWF', 'SS', 'CF')


def other_positions(p: dict) -> list[int]:
    """Puestos que el jugador también puede ocupar (aptitud B o A en la base), sin contar el propio."""
    own = to_int(p.get('POS'))
    return [i for i, name in enumerate(POSITIONS) if i != own and to_int(p.get(name)) >= 1]


def formation_slots(f: dict) -> list[list[int]]:
    """Formación principal del equipo: once lugares [puesto, x, y] en la escala de PES (x: arco propio → rival, y: izquierda → derecha)."""
    return [[to_int(f.get(f'Posicion {n} F1')), to_int(f.get(f'Ubicacion X{n} F1')), to_int(f.get(f'Ubicacion Y{n} F1'))]
            for n in range(1, FORMATION_SLOTS + 1)]
FIGHTING_SPIRIT = 'S28'   # «Espíritu de lucha» (PES 2018 no tiene la habilidad «especialista en penales»)


def pk_rating(p: dict) -> float:
    """Orden de los pateadores: precisión a balón parado, definición, potencia y media."""
    return (0.45 * to_int(p.get('Place Kicking')) + 0.3 * to_int(p.get('Finishing'))
            + 0.15 * to_int(p.get('Kicking Power')) + 0.1 * p['_ovr']
            + (1.5 if str(p.get(FIGHTING_SPIRIT)) == 'True' else 0))


def gk_rating(p: dict) -> float:
    return (0.4 * to_int(p.get('Reflexes')) + 0.3 * to_int(p.get('Coverage'))
            + 0.3 * to_int(p.get('Goalkeeping')))


def read_squads() -> tuple[dict[str, list[str]], dict[str, list[str]], dict[str, dict[str, int]]]:
    """Plantel actual de cada equipo desde All squads exported.csv: ids (sin huecos), los 32
    lugares tal cual (las formaciones apuntan a esos índices) y los dorsales."""
    squads: dict[str, list[str]] = {}
    slots: dict[str, list[str]] = {}
    numbers: dict[str, dict[str, int]] = {}
    with (DB / 'All squads exported.csv').open(encoding='utf-8-sig', newline='') as fh:
        rows = csv.reader(fh, delimiter=';')
        next(rows, None)
        for row in rows:
            if len(row) < 65 or not row[0].strip():
                continue
            ids, nums = [x.strip() for x in row[1:33]], row[33:65]
            slots[row[0]] = ids
            squads[row[0]] = [pid for pid in ids if pid not in ('', '0')]
            numbers[row[0]] = {pid: to_int(n) for pid, n in zip(ids, nums) if pid not in ('', '0') and to_int(n) > 0}
    return squads, slots, numbers


def starting_keepers(slots: dict[str, list[str]], players: dict[str, dict]) -> dict[str, str]:
    """Arquero titular de cada equipo según su formación guardada (All formations exported.csv)."""
    path = DB / 'All formations exported.csv'
    if not path.exists():
        return {}
    out = {}
    for f in read_csv(path):
        tid = f.get('Id', '').strip()
        squad_slots = slots.get(tid)
        if not squad_slots:
            continue
        for n in range(1, FORMATION_SLOTS + 1):
            k = to_int(f.get(f'Indice Jugador {n}'), -1)
            if 0 <= k < len(squad_slots):
                pid = squad_slots[k]
                if pid in players and str(players[pid].get('POS')) == '0':
                    out[tid] = pid
                    break
    return out


def starting_lineups(slots: dict[str, list[str]], players: dict[str, dict]) -> dict[str, dict]:
    """Once titular guardado (All formations exported.csv: «Indice Jugador 1…11» apuntan a los
    lugares del plantel) y pateador de penales designado («Penalti»: posición dentro del once)."""
    path = DB / 'All formations exported.csv'
    if not path.exists():
        return {}
    out = {}
    for f in read_csv(path):
        tid = f.get('Id', '').strip()
        squad_slots = slots.get(tid)
        if not squad_slots:
            continue
        xi = []
        for n in range(1, FORMATION_SLOTS + 1):
            k = to_int(f.get(f'Indice Jugador {n}'), -1)
            pid = squad_slots[k] if 0 <= k < len(squad_slots) else None
            xi.append(pid if pid in players else None)
        pen = to_int(f.get('Penalti'), -1)
        out[tid] = {'xi': xi, 'slots': formation_slots(f), 'pk': xi[pen] if 0 <= pen < len(xi) else None}
    return out


def lineup_for(tid: str, roster: list[dict], saved: dict | None) -> tuple[list[str], str | None]:
    """Once para la tanda: 10 de campo + 1 arquero, sin repetidos. Primero el once guardado en la
    base; lo que falte (lugares vacíos, dos arqueros) se completa con los mejores del plantel."""
    by_id = {str(p['Id']): p for p in roster}
    xi = [pid for pid in (saved or {}).get('xi', []) if pid in by_id]
    seen, field, gk = set(), [], None
    for pid in xi:
        if pid in seen:
            continue
        seen.add(pid)
        if str(by_id[pid].get('POS')) == '0' and gk is None:
            gk = pid
        elif str(by_id[pid].get('POS')) != '0':
            field.append(pid)
    if gk is None:
        gks = sorted([p for p in roster if str(p.get('POS')) == '0'], key=lambda p: (-gk_rating(p), -p['_ovr']))
        gk = str(gks[0]['Id']) if gks else None
    rest = sorted([p for p in roster if str(p.get('POS')) != '0' and str(p['Id']) not in field], key=lambda p: -p['_ovr'])
    field += [str(p['Id']) for p in rest][:max(0, 10 - len(field))]
    return field[:10] + ([gk] if gk else []), (saved or {}).get('pk')


def data_version(payload: bytes) -> str:
    import hashlib
    return hashlib.sha1(payload).hexdigest()[:10]


def stamp_version(version: str) -> list[str]:
    """Actualiza el ?v= de equipos.json en el juego: cada regeneración invalida la caché del navegador."""
    import re
    changed = []
    for rel in ('js/shootout-cup/data/roster.js', 'games/shootout-cup/index.html'):
        path = ROOT / rel
        if not path.exists():
            continue
        text = path.read_text(encoding='utf-8')
        new = re.sub(r'(equipos\.json\?v=)[\w-]+', rf'\g<1>{version}', text)
        if new != text:
            with path.open('w', encoding='utf-8', newline='') as fh:
                fh.write(new)
            changed.append(rel)
    return changed


def main() -> int:
    if any(x in ('-h', '--help') for x in sys.argv[1:]):
        print(__doc__)
        return 0
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from pes2018_overall import overall_from_laqp_row  # misma media que la web de la base de datos

    index = json.loads((DB / 'index.json').read_text(encoding='utf-8'))
    players_csv = {r['Id']: r for r in read_csv(DB / 'All players exported.csv')}
    for r in players_csv.values():
        try:
            r['_ovr'] = overall_from_laqp_row(r)
        except (KeyError, TypeError, ValueError):
            r['_ovr'] = to_int(r.get('OverallStats'), 60)
    appearances = {r['Id']: r for r in read_csv(DB / 'All appeaarances exported.csv')}
    teams_csv = {r['Id']: r for r in read_csv(DB / 'All teams exported.csv')}
    squads, slots, numbers = read_squads()
    first_keeper = starting_keepers(slots, players_csv)
    lineups = starting_lineups(slots, players_csv)
    ftex_path = ROOT / 'Herramientas' / 'Recursos' / 'Penales' / 'kits-ftex.json'
    ftex_kits = json.loads(ftex_path.read_text(encoding='utf-8')) if ftex_path.exists() else {}
    shirts_path = DB / 'ahorcado-camisetas.json'
    shirt_overrides = json.loads(shirts_path.read_text(encoding='utf-8')).get('shirts', {}) if shirts_path.exists() else {}

    skin_presets = swatch_colors('skin_colour', 6, 'center')
    hair_presets = swatch_colors('hair_colour', 8, 'mean')

    # Ligas: la exportación CSV es la más reciente (temporada actual); index.json como respaldo.
    league_of = {}
    csv_leagues = read_csv(DB / 'All leagues exported.csv')
    for lg in csv_leagues:
        for tid in lg['team_ids'].split(','):
            if tid.strip():
                league_of.setdefault(tid.strip(), lg['league_id'])
    for lg in index['leagues']:
        for tid in lg['teamIds']:
            league_of.setdefault(str(tid), lg['id'])

    # Nombres publicados en la web (index.json) cuando existen; si no, el de la base.
    published_names = {str(t['id']): t for t in index['teams']}
    team_list = []
    for tid in league_of:
        row = teams_csv.get(tid)
        pub = published_names.get(tid)
        if not row and not pub:
            continue
        team_list.append({
            'id': tid,
            # Manda la exportación más reciente (la misma que publica Spider Patch DB); index.json es el respaldo.
            'name': TEAM_NAME_FIX.get(tid) or ((row or {}).get('Name') or '').strip() or (pub or {}).get('displayName') or tid,
            'abbr': (row or {}).get('Abbreviation') or (pub or {}).get('abbreviation', ''),
            'type': (row or {}).get('Type') or (pub or {}).get('type'),
        })

    # Control de calidad: jugadores en más de un club (un jugador puede estar en su club y su selección).
    club_of: dict[str, list[str]] = {}
    for tid, ids in squads.items():
        if teams_csv.get(tid, {}).get('Type') == '2':
            continue
        for pid in ids:
            club_of.setdefault(pid, []).append(tid)
    duplicated = {pid: ts for pid, ts in club_of.items() if len(ts) > 1}

    sin_uniforme = []
    out_players: dict[str, dict] = {}
    out_teams = []
    issues = []
    stats_missing_app = 0
    for t in team_list:
        tid = t['id']
        squad_ids = squads.get(tid, [])
        missing = [pid for pid in squad_ids if pid not in players_csv]
        roster = [players_csv[pid] for pid in squad_ids if pid in players_csv]
        gks = sorted([p for p in roster if str(p.get('POS')) == '0'], key=lambda p: (-gk_rating(p), -p['_ovr']))
        outfield = [p for p in roster if str(p.get('POS')) != '0']
        starter = first_keeper.get(tid)
        if starter:
            gks.sort(key=lambda p: 0 if p['Id'] == starter else 1)
        kickers = sorted(outfield, key=pk_rating, reverse=True)[:KICKERS_PER_TEAM]
        keepers = gks[:KEEPERS_PER_TEAM]
        problems = []
        if not squad_ids:
            problems.append('sin plantel en All squads exported.csv')
        if missing:
            problems.append(f'{len(missing)} jugadores del plantel no están en All players exported.csv')
        if squad_ids and not keepers:
            problems.append('sin arquero')
        if squad_ids and len(kickers) < 5:
            problems.append(f'sólo {len(kickers)} jugadores de campo')
        excluded = not keepers or len(kickers) < 5
        if problems:
            issues.append({'id': tid, 'name': t['name'], 'players': len(roster), 'problems': problems, 'excluded': excluded})
        if excluded:
            continue
        if tid not in ftex_kits and tid not in SIN_UNIFORME_REAL:
            sin_uniforme.append(t['name'])
            continue
        xi, pk_taker = lineup_for(tid, roster, lineups.get(tid))
        # plantel completo (para elegir el once antes del partido): todos los jugadores del club
        for p in kickers + keepers + roster:
            pid = str(p['Id'])
            if pid in out_players:
                continue
            shirt = (shirt_overrides.get(pid) or p.get('Shirt') or '').strip()
            ap = appearance(appearances.get(pid), skin_presets, hair_presets)
            if ap is None:
                stats_missing_app += 1
            out_players[pid] = {
                'n': (p.get('Name') or '').strip() or shirt.title() or f'Jugador {pid}',
                'sh': shirt,
                'pos': to_int(p.get('POS')),
                **({'alt': other_positions(p)} if other_positions(p) else {}),
                'ovr': p['_ovr'],
                'left': 1 if str(p.get('Foot')) == 'True' else 0,
                'h': to_int(p.get('Height'), 180),
                'wt': to_int(p.get('Weight'), 75),
                'pkStyle': to_int(p.get('Penalty Kick'), 1),
                'st': {
                    'pk': to_int(p.get('Place Kicking')), 'fin': to_int(p.get('Finishing')),
                    'kp': to_int(p.get('Kicking Power')), 'bc': to_int(p.get('Ball Control')),
                    'gk': to_int(p.get('Goalkeeping')), 'ref': to_int(p.get('Reflexes')),
                    'cat': to_int(p.get('Catching')), 'cov': to_int(p.get('Coverage')),
                    'jmp': to_int(p.get('Jump')),
                },
                'ap': ap,
            }
        colors = team_colors(teams_csv.get(tid))
        kits = {
            'home': build_kit(tid, '1st', colors),
            'away': build_kit(tid, '2nd', (colors[1], colors[0])),
            'gk': build_kit(tid, 'GK1st', ('#2b2b2b', '#e5e5e5')),
            'gk2': build_kit(tid, 'GK2nd', ('#f2c200', '#111111')),
        }
        for slot, patch in KIT_OVERRIDES.get(tid, {}).items():
            kits[slot].update(patch)
        # Equipaciones reales (texturas FTEX del juego, generar_penales_kits.py): colores de
        # camiseta, mangas, pantalón, medias y dorsal, más el diseño plano de la espalda.
        for slot, real in ftex_kits.get(tid, {}).items():
            if slot in kits:
                kits[slot].update({k: v for k, v in real.items() if k not in ('artShare', 'artColors')})
                kits[slot].pop('fallback', None)
        national = str(t.get('type')) == '2'
        league = league_of.get(tid, '')
        meta = {}
        if national:
            meta = {'country': NATIONAL_CODE.get(tid, ''), 'conf': NATIONAL_CONF_OVERRIDE.get(tid, NATIONAL_CONF.get(league, ''))}
        elif league != '9002':  # equipos especiales: sin país (no juegan competiciones)
            meta = {'country': CLUB_COUNTRY.get(tid) or LEAGUE_COUNTRY.get(league, ''),
                    'div': 2 if (league in SECOND_DIVISION or tid in LOWER_DIVISION_CLUBS) else 1}
        team_numbers = numbers.get(tid, {})
        out_teams.append({
            'id': tid,
            'name': t['name'],
            'abbr': t['abbr'],
            'national': national,
            'league': league,
            **meta,
            'colors': list(colors),
            'kits': kits,
            'squad': len(roster),
            'kickers': [str(p['Id']) for p in kickers],
            'numbers': {str(p['Id']): team_numbers[str(p['Id'])] for p in roster if team_numbers.get(str(p['Id']))},
            'keepers': [str(p['Id']) for p in keepers],
            # once titular (10 de campo + arquero al final) y plantel completo para la previa
            'xi': xi,
            **({'pk': pk_taker} if pk_taker in xi else {}),
            # formación original y quién ocupa cada lugar en la base (null = lugar vacío)
            **({'form': lineups[tid]['slots'], 'formXi': lineups[tid]['xi']} if tid in lineups else {}),
            'squadIds': [str(p['Id']) for p in roster],
        })

    used = {t['league'] for t in out_teams}
    leagues_out = [{'id': lg['league_id'], 'name': lg['league_name']}
                   for lg in csv_leagues if lg['league_id'] in used]
    missing_country = [t['id'] for t in out_teams if t['league'] != '9002' and not t.get('country')]
    if missing_country:
        print('AVISO: equipos sin país:', missing_country)
    exports = {name: datetime.fromtimestamp((DB / name).stat().st_mtime, timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
               for name in ('All players exported.csv', 'All squads exported.csv', 'All teams exported.csv',
                            'All leagues exported.csv', 'All appeaarances exported.csv', 'All formations exported.csv')
               if (DB / name).exists()}
    data = {
        'schemaVersion': 1,
        'generatedAt': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'source': {'exports': exports, 'teams': len(out_teams), 'players': len(out_players)},
        'leagues': leagues_out,
        'teams': out_teams,
        'players': out_players,
        'issues': {'squads': issues, 'duplicatedClubPlayers': duplicated},
    }
    # La versión depende sólo del contenido: regenerar sin cambios en la base no invalida la caché.
    version = data_version(json.dumps({k: v for k, v in data.items() if k not in ('generatedAt', 'source')},
                                      ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
    data['source']['version'] = version
    if '--check' in sys.argv[1:]:
        # Sin escribir nada: ¿el juego está al día con la base? Sale con 1 si hay que regenerar.
        current = json.loads(OUT.read_text(encoding='utf-8'))['source'].get('version') if OUT.exists() else None
        print('Al día con la base.' if current == version else f'DESACTUALIZADO: el juego tiene {current} y la base da {version}. Corré este generador sin --check.')
        return 0 if current == version else 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    stamped = stamp_version(version)
    patterns = {}
    for t in out_teams:
        patterns[t['kits']['home']['pattern']] = patterns.get(t['kits']['home']['pattern'], 0) + 1
    print(f'OK {OUT.relative_to(ROOT)}: {len(out_teams)} equipos, {len(out_players)} jugadores, '
          f'{OUT.stat().st_size // 1024} KB; sin apariencia: {stats_missing_app}; patrones local: {patterns}')
    print(f'Versión de datos: {version}' + (f' (actualizada en {", ".join(stamped)})' if stamped else ' (sin cambios)'))
    if sin_uniforme:
        print(f'Fuera del juego por no tener uniforme real: {len(sin_uniforme)} clubes')
    for it in issues:
        print(f"  {'EXCLUIDO' if it['excluded'] else 'AVISO'}: {it['name']} ({it['id']}): {'; '.join(it['problems'])}")
    for pid, ts in duplicated.items():
        print(f'  AVISO: el jugador {pid} figura en más de un club: {", ".join(ts)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
