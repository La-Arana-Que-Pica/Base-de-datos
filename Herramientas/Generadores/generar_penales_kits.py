"""
Shootout Cup: equipaciones reales de PES 2018 → diseño cartoon (SÓLO LECTURA de los archivos del juego).

Fuente: texturas de uniforme del Spider Patch desempaquetado
  <UNIFORMES>/u0<idEquipo>p1.ftex  titular      (mismo id que la base de datos)
  <UNIFORMES>/u0<idEquipo>p2.ftex  suplente
  <UNIFORMES>/u0<idEquipo>g1.ftex  arquero
  <UNIFORMES>/u0<idEquipo>p1_back.ftex / _name.ftex  tipografía del dorsal y del apellido

Plantilla UV de PES 2018 (verificada con River, Boca, Man United, Barcelona, Irlanda y arqueros;
coordenadas en la textura reducida a 512 px):
  espalda  (182, 12)–(330, 202)  invertida (cuello abajo) → se gira 180°; sin la zona del cuello
  frente   (182, 276)–(330, 466)
  manga    (24, 24)–(150, 120)   (y su espejo a la derecha)
  medias   (8, 150)–(88, 282)    (y su espejo)
  pantalón (18, 300)–(148, 490)  (y su espejo)

Del dibujo de la espalda se hace una versión plana: pocos colores, sin logos ni publicidad
(manchas chicas absorbidas por el color de alrededor), en una imagen chica con paleta. El juego
la pinta sobre la camiseta de la plantilla del pateador (que se ve de espaldas).

Escribe:
  assets/penales/kits/<id>-<home|away|gk>.png   diseño plano de la espalda
  assets/penales/kits/<id>-gkf.png              frente del buzo del arquero
  Herramientas/Recursos/Penales/kits-ftex.json  colores por kit (lo lee generar_penales_datos.py)

Uso:  python Herramientas/Generadores/generar_penales_kits.py [--origen CARPETA] [--equipos 138,139]
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pes_ftex import read_ftex  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
ORIGEN = Path(r'D:\Agustín\Proyectos codex\Trabajar sobre el PES\Spider_Patch_V5\Asset\model\character\uniform\texture\#windx11')
DESTINO = ROOT / 'assets' / 'penales' / 'kits'
SALIDA = ROOT / 'Herramientas' / 'Recursos' / 'Penales' / 'kits-ftex.json'
SLOTS = {'home': 'p1', 'away': 'p2', 'gk': 'g1'}
R = {
    'back': (182, 12, 330, 202), 'front': (182, 276, 330, 466),
    'sleeve': (24, 24, 150, 120), 'socks': (8, 150, 88, 282), 'shorts': (18, 300, 148, 490),
}
ART_SIZE = (40, 56)            # ancho × alto del diseño plano (proporción del torso)
MAX_COLORS = 4
# Texturas que no corresponden al club: 1600 Avellino trae la camiseta de Arezzo. 19 Polonia no está en las 48 del Mundial.
NO_USAR = {'1600', '19'}


def hexrgb(c) -> str:
    return '#%02x%02x%02x' % tuple(int(max(0, min(255, round(v)))) for v in c[:3])


def espejo(box, w=512):
    x0, y0, x1, y1 = box
    return (w - x1, y0, w - x0, y1)


def _kmeans(px: np.ndarray, k: int, iters: int = 14) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(7)
    k = min(k, len(px))
    c = px[rng.choice(len(px), k, replace=False)].astype(float)
    for _ in range(iters):
        lab = np.argmin(((px[:, None, :] - c[None]) ** 2).sum(-1), 1)
        for j in range(k):
            if (lab == j).any():
                c[j] = px[lab == j].mean(0)
    lab = np.argmin(((px[:, None, :] - c[None]) ** 2).sum(-1), 1)
    return c, lab


def colores(px: np.ndarray, k: int = 4, unir: float = 48) -> list[tuple[np.ndarray, float]]:
    """Colores principales (fusionando tonos parecidos), ordenados por proporción."""
    if len(px) > 6000:
        px = px[np.random.default_rng(3).choice(len(px), 6000, replace=False)]
    c, lab = _kmeans(px.astype(float), k)
    n = np.bincount(lab, minlength=len(c)).astype(float)
    grupos: list[list[int]] = []
    for j in np.argsort(-n):
        for g in grupos:
            if np.linalg.norm(c[j] - c[g[0]]) < unir:
                g.append(j)
                break
        else:
            grupos.append([j])
    out = [(np.average(c[g], axis=0, weights=n[g] + 1e-9), n[g].sum() / n.sum()) for g in grupos]
    return sorted(out, key=lambda t: -t[1])


def region(img: np.ndarray, box, ambos=True) -> np.ndarray:
    x0, y0, x1, y1 = box
    px = [img[y0:y1, x0:x1].reshape(-1, 3)]
    if ambos:
        a0, b0, a1, b1 = espejo(box)
        px.append(img[b0:b1, a0:a1].reshape(-1, 3))
    return np.concatenate(px).astype(float)


def plano(rgb: np.ndarray, size=ART_SIZE) -> tuple[np.ndarray, list[np.ndarray]]:
    """Diseño plano: pocos colores, sin logos chicos. Devuelve (índices, paleta)."""
    small = np.asarray(Image.fromarray(rgb).resize(size, Image.LANCZOS)).astype(float)
    pal = [c for c, share in colores(small.reshape(-1, 3), 6, 42) if share >= 0.03][:MAX_COLORS]
    P = np.array(pal)
    idx = np.argmin(((small[:, :, None, :] - P[None, None]) ** 2).sum(-1), 2)
    # filtro de mayoría (3×3) dos veces: bordes limpios, sin texto
    for _ in range(2):
        votos = np.stack([ndimage.uniform_filter((idx == j).astype(float), 3, mode='nearest') for j in range(len(P))])
        idx = np.argmax(votos, 0)
    # trazos finos (letras de la publicidad, marcas): no sobreviven a una apertura de 1 px
    dominante = int(np.argmax(np.bincount(idx.ravel(), minlength=len(P))))
    for j in range(len(P)):
        if j == dominante:
            continue
        m = idx == j
        fino = m & ~ndimage.binary_opening(m, iterations=1)
        if fino.any():
            votos = np.stack([ndimage.uniform_filter(((idx == q) & ~fino).astype(float), 5, mode='nearest') for q in range(len(P))])
            votos[j] = -1
            idx[fino] = np.argmax(votos, 0)[fino]
    # manchas chicas (escudos, marcas, publicidad): al color vecino más común
    minimo = size[0] * size[1] * 0.03
    for j in range(len(P)):
        lab, n = ndimage.label(idx == j)
        for i in range(1, n + 1):
            m = lab == i
            if m.sum() < minimo:
                borde = ndimage.binary_dilation(m, iterations=1) & ~m
                vec = np.bincount(idx[borde], minlength=len(P))
                vec[j] = 0
                if vec.any():
                    idx[m] = int(np.argmax(vec))
    # un color secundario es parte del diseño sólo si alguna mancha cruza buena parte de la
    # camiseta (franjas, bastones, bandas, mitades); si no, es un logo o una publicidad
    h, w = idx.shape
    dominante = int(np.argmax(np.bincount(idx.ravel(), minlength=len(P))))
    for j in range(len(P)):
        if j == dominante:
            continue
        lab, n = ndimage.label(idx == j)
        cruza = False
        for sl in ndimage.find_objects(lab):
            if sl and ((sl[0].stop - sl[0].start) >= 0.5 * h or (sl[1].stop - sl[1].start) >= 0.85 * w):
                cruza = True
                break
        if not cruza and (idx == j).any():
            m = idx == j
            votos = np.stack([ndimage.uniform_filter(((idx == q) & ~m).astype(float), 9, mode='nearest') for q in range(len(P))])
            votos[j] = -1
            idx[m] = np.argmax(votos, 0)[m]
    usados = sorted(set(idx.ravel().tolist()), key=lambda j: -(idx == j).sum())
    remap = {j: i for i, j in enumerate(usados)}
    idx = np.vectorize(remap.get)(idx)
    return idx.astype(np.uint8), [P[j] for j in usados]


def guardar_plano(idx: np.ndarray, pal: list[np.ndarray], path: Path):
    im = Image.fromarray(idx, 'P')
    flat = []
    for c in pal:
        flat += [int(round(v)) for v in c]
    im.putpalette(flat + [0] * (768 - len(flat)))
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, optimize=True)


def tipografia(path: Path) -> tuple[str, str | None] | None:
    """Relleno y contorno del dorsal o del apellido (píxeles opacos de la tipografía del kit)."""
    if not path.exists():
        return None
    a = np.asarray(read_ftex(path, 1)).astype(float)
    px = a[a[..., 3] > 200][:, :3]
    if len(px) < 50:
        return None
    cs = colores(px, 4, 60)
    fill = hexrgb(cs[0][0])
    out = hexrgb(cs[1][0]) if len(cs) > 1 and cs[1][1] > 0.08 else None
    return fill, out


def analizar(tid: str, slot: str, origen: Path) -> dict | None:
    f = origen / f'u{int(tid):04d}{SLOTS[slot]}.ftex'
    if not f.exists():
        return None
    img = np.asarray(read_ftex(f, 1).convert('RGB').resize((512, 512), Image.LANCZOS))
    back = np.rot90(img[R['back'][1]:R['back'][3], R['back'][0]:R['back'][2]], 2)
    front = img[R['front'][1]:R['front'][3], R['front'][0]:R['front'][2]]
    # espalda: la ve el pateador (también el arquero cuando patea el undécimo penal)
    idx, pal = plano(np.ascontiguousarray(back))
    guardar_plano(idx, pal, DESTINO / f'{tid}-{slot}.png')
    if slot == 'gk':
        # frente del buzo: para el arquero atajando (de frente)
        fidx, fpal = plano(np.ascontiguousarray(front))
        guardar_plano(fidx, fpal, DESTINO / f'{tid}-gkf.png')
    share = np.bincount(idx.ravel(), minlength=len(pal)) / idx.size
    sleeve = colores(region(img, R['sleeve']), 3)
    shorts = colores(region(img, R['shorts']), 3)
    socks = colores(region(img, R['socks']), 3)
    kit = {
        'base': hexrgb(pal[0]),
        'accent': hexrgb(pal[1]) if len(pal) > 1 else hexrgb(pal[0]),
        'sleeves': hexrgb(sleeve[0][0]),
        'shorts': hexrgb(shorts[0][0]),
        'shortsTrim': hexrgb(shorts[1][0]) if len(shorts) > 1 and shorts[1][1] > 0.06 else None,
        'socks': hexrgb(socks[0][0]),
        'sockBand': hexrgb(socks[1][0]) if len(socks) > 1 and socks[1][1] > 0.06 else None,
        'art': f'{tid}-{slot}', **({'artFront': f'{tid}-gkf'} if slot == 'gk' else {}), 'artColors': len(pal), 'artShare': [round(float(s), 3) for s in share],
        'src': 'ftex',
    }
    num = tipografia(origen / f'u{int(tid):04d}{SLOTS[slot]}_back.ftex')
    if num:
        kit['numColor'], kit['numOutline'] = num
    nom = tipografia(origen / f'u{int(tid):04d}{SLOTS[slot]}_name.ftex')
    if nom:
        kit['nameColor'] = nom[0]
    return {k: v for k, v in kit.items() if v is not None}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--origen', default=str(ORIGEN))
    ap.add_argument('--equipos', help='ids separados por coma (por defecto, todos los del juego)')
    a = ap.parse_args()
    origen = Path(a.origen)
    if not origen.exists():
        print('No existe la carpeta de uniformes:', origen)
        return 1
    # Todos los equipos de la base con textura propia: no depende de los que ya estén en el juego.
    with (ROOT / 'database' / 'All leagues exported.csv').open(encoding='utf-8-sig', newline='') as fh:
        ligas = [t.strip() for lg in csv.DictReader(fh, delimiter=';') for t in lg['team_ids'].split(',') if t.strip()]
    ids = a.equipos.split(',') if a.equipos else [t for t in dict.fromkeys(ligas) if t not in NO_USAR and (origen / f'u{int(t):04d}p1.ftex').exists()]
    previo = json.loads(SALIDA.read_text(encoding='utf-8')) if SALIDA.exists() and a.equipos else {}
    faltan = []
    for tid in ids:
        kits = {}
        for slot in SLOTS:
            try:
                k = analizar(tid, slot, origen)
            except Exception as e:  # textura dañada o formato no soportado: se usa el análisis anterior
                print('error', tid, slot, e)
                k = None
            if k:
                kits[slot] = k
            else:
                faltan.append(f'{tid}-{slot}')
        if kits:
            previo[tid] = kits
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(json.dumps(previo, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'OK {len(previo)} equipos con texturas; sin textura: {len(faltan)} {faltan[:20]}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
