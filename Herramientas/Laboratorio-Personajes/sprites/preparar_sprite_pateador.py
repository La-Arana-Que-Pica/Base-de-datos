"""Prepara y valida un sprite de pateador para Shootout Cup.

Uso:
  python Herramientas/Generadores/preparar_sprite_pateador.py ENTRADA.png JUGADOR ESTADO
         [--recorte x0,y0,x1,y1] [--sin-sombra] [--suelo-sombra] [--borrar-pelota]
         [--contacto-pelota] [--alto-px N] [--cuadro N] [--fps F] [--altura-m 1.76]
         [--provisional "nota"] [--solo-medir]

Qué hace (no inventa dibujo: sólo limpia, recorta, mide y valida):
  1. Exige fondo transparente (canal alfa real).
  2. Borra el ruido de muy baja opacidad (alfa < 40) y las figuras sueltas.
  3. --borrar-pelota: quita la pelota dibujada (píxeles blancos/grises/negros dentro de su
     círculo; el botín rojo se conserva). --contacto-pelota guarda su centro como punto de
     contacto del remate (el juego alinea ese punto con la pelota real).
  4. --suelo-sombra: toma el centro de la sombra dibujada en el piso como punto de apoyo
     (sirve para poses en el aire o con un pie levantado). --sin-sombra/--suelo-sombra la borran.
  5. --alto-px: alto de referencia del personaje parado en la misma hoja (misma escala para
     todas las poses). Si no se da, se mide la figura.
  6. --cuadro N: guarda varios cuadros por estado (p. ej. la carrera) con --fps.
  7. Guarda assets/penales/pateadores/<JUGADOR>/<ESTADO>[-N].png, actualiza manifest.json e
     index.json e informa advertencias (resolución, figura cortada, figuras sueltas).
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

RAIZ = Path(__file__).resolve().parents[2]
DESTINO = RAIZ / 'assets' / 'penales' / 'pateadores'
ESTADOS = ('idle', 'idle2', 'hop', 'crouch', 'legDown', 'celebrateMid', 'lamentMid', 'runStart', 'run', 'plant', 'kick', 'follow', 'celebrate', 'lament')
MIN_ALTO = 600          # px recomendados del personaje (pantallas 2x)


def _sat_lum(rgb):
    rgb = rgb.astype(int)
    return rgb.max(-1) - rgb.min(-1), rgb.mean(-1)


def _pelota(A):
    """Centro y radio de la pelota dibujada (pentágonos negros en la parte baja) o None."""
    alto = A.shape[0]
    sat, lum = _sat_lum(A[:, :, :3])
    oscuro = (A[:, :, 3] > 200) & (lum < 80) & (sat < 40)
    oscuro[: int(alto * 0.62)] = False
    if oscuro.sum() < 20:
        return None
    grupos, n = ndimage.label(ndimage.binary_dilation(oscuro, iterations=6))
    mejor = None
    for i in range(1, n + 1):
        ys, xs = np.where((grupos == i) & oscuro)
        if len(ys) < 15:
            continue
        w, h = xs.max() - xs.min(), ys.max() - ys.min()
        # la pelota de cada pose está a su derecha (la de la pose vecina, a la izquierda)
        if 0.6 < (w + 1) / (h + 1) < 1.6 and (mejor is None or xs.mean() > mejor[1]):
            mejor = (len(ys), xs.mean(), ys.mean(), max(w, h))
    if not mejor:
        return None
    _, cx, cy, d = mejor
    return float(cx), float(cy), float(d / 2 + 9)


def preparar(entrada, jugador, estado, recorte=None, sin_sombra=False, suelo_sombra=False,
             borrar_pelota=False, contacto_pelota=False, alto_px=None, cuadro=None, fps=None,
             altura_m=None, nota=None, solo_medir=False, halo=False, contacto_botin=False):
    im = Image.open(entrada)
    avisos = []
    if 'A' not in im.getbands():
        raise SystemExit('La imagen no tiene fondo transparente (falta el canal alfa).')
    A = np.array(im.convert('RGBA'))
    if recorte:
        x0, y0, x1, y1 = recorte
        A = A[y0:y1, x0:x1].copy()
    alfa = A[:, :, 3].astype(int)
    ruido = int(((alfa > 0) & (alfa < 40)).sum())
    A[alfa < 40, 3] = 0
    if halo:
        # halo semitransparente (brillo alrededor de la figura): queda lo sólido + 1 px de borde suave
        solido = alfa >= 200
        borde = ndimage.binary_dilation(solido, iterations=1)
        quitar = (A[:, :, 3] > 0) & ~borde
        ruido += int(quitar.sum())
        A[quitar, 3] = 0
        A[borde & ~solido & (alfa >= 40), 3] = np.minimum(A[borde & ~solido & (alfa >= 40), 3], 150)
    contacto = None
    if borrar_pelota or contacto_pelota:
        bola = _pelota(A)
        if bola is None:
            avisos.append('No se encontró una pelota para borrar.')
        else:
            cx, cy, r = bola
            yy, xx = np.mgrid[0:A.shape[0], 0:A.shape[1]]
            sat, _ = _sat_lum(A[:, :, :3])
            dentro = (xx - cx) ** 2 + (yy - cy) ** 2 <= r ** 2
            A[dentro & (sat < 60), 3] = 0          # blanco, gris y negro de la pelota; el botín rojo queda
            contacto = [cx, cy] if contacto_pelota else None
    if contacto_botin:
        # remate sin pelota dibujada: el contacto es la puntera del botín que patea (el más
        # adelantado hacia el lado de la pierna hábil, que en la plantilla es la derecha)
        rgb = A[:, :, :3].astype(float) / 255
        mx_, mn_ = rgb.max(-1), rgb.min(-1)
        sat = np.where(mx_ > 0, (mx_ - mn_) / np.maximum(mx_, 1e-6), 0)
        rojo = (A[:, :, 3] > 200) & (rgb[..., 0] > 0.55) & (rgb[..., 1] < 0.45) & (sat > 0.45)
        rojo[: int(A.shape[0] * 0.55)] = False
        labr, nr = ndimage.label(rojo)
        mejor = None
        for i in range(1, nr + 1):
            ys_, xs_ = np.where(labr == i)
            if len(ys_) > 80 and (mejor is None or xs_.mean() > mejor[0]):
                mejor = (xs_.mean(), ys_, xs_)
        if mejor:
            _, ys_, xs_ = mejor
            punta = xs_ > xs_.max() - (xs_.max() - xs_.min()) * 0.3
            contacto = [float(xs_[punta].mean()), float(ys_[punta].mean())]
    # Sólo la figura principal.
    lab, n = ndimage.label(A[:, :, 3] > 0)
    if n == 0:
        raise SystemExit('No se encontró ninguna figura opaca.')
    tam = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    principal = int(np.argmax(tam)) + 1
    sueltas = sum(1 for i, t in enumerate(tam) if i + 1 != principal and t > 200)
    if sueltas:
        avisos.append(f'Se descartaron {sueltas} figura(s) suelta(s) (otras poses, pelota o restos).')
    A[lab != principal, 3] = 0
    # Sombra dibujada en el piso: gris poco saturado en la franja inferior.
    ancla_sombra = None
    if sin_sombra or suelo_sombra:
        ys_all = np.where(A[:, :, 3] > 0)[0]
        y0 = int(ys_all.max() - (ys_all.max() - ys_all.min()) * 0.09)
        sat, lum = _sat_lum(A[y0:, :, :3])
        gris = (A[y0:, :, 3] > 0) & (sat < 30) & (lum > 95) & (lum < 237)
        if suelo_sombra and gris.sum() > 50:
            gy, gx = np.where(gris)
            ancla_sombra = [float(gx.mean()), float(gy.mean() + y0)]
        A[y0:, :, 3][gris] = 0
        lab, n = ndimage.label(A[:, :, 3] > 0)
        if n > 1:
            tam = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
            A[lab != int(np.argmax(tam)) + 1, 3] = 0
    ys, xs = np.where(A[:, :, 3] > 0)
    top, bot, izq, der = ys.min(), ys.max(), xs.min(), xs.max()
    if izq == 0 or der == A.shape[1] - 1 or top == 0:
        avisos.append('La figura toca el borde de la imagen: puede estar cortada.')
    margen = 8
    oy, ox = max(0, top - margen), max(0, izq - margen)
    A = A[oy:bot + margen + 1, ox:der + margen + 1]
    ys, xs = np.where(A[:, :, 3] > 0)
    figura_px = int(ys.max() - ys.min() + 1)
    if ancla_sombra:
        ancla = [round(ancla_sombra[0] - ox), round(ancla_sombra[1] - oy)]
    else:
        franja = A[ys.max() - max(3, figura_px // 60):ys.max() + 1, :, 3] > 0
        cols = np.where(franja.any(0))[0]
        ancla = [int(round((cols.min() + cols.max()) / 2)), int(ys.max())]
    if contacto:
        contacto = [round(contacto[0] - ox), round(contacto[1] - oy)]
    alto_ref = int(alto_px or figura_px)
    if alto_ref < MIN_ALTO:
        avisos.append(f'Escala: el personaje parado mide {alto_ref} px (recomendado {MIN_ALTO} px o más para pantallas 2x).')
    if ruido:
        avisos.append(f'Se limpiaron {ruido} píxeles de ruido casi transparente.')
    res = {'tamaño': [int(A.shape[1]), int(A.shape[0])], 'figura_px': figura_px, 'alto_ref_px': alto_ref, 'ancla': ancla, 'contacto': contacto, 'avisos': avisos}
    if solo_medir:
        return res
    carpeta = DESTINO / str(jugador)
    carpeta.mkdir(parents=True, exist_ok=True)
    archivo = f'{estado}.png' if cuadro is None else f'{estado}-{cuadro}.png'
    Image.fromarray(A).save(carpeta / archivo, optimize=True)
    man_path = carpeta / 'manifest.json'
    man = json.loads(man_path.read_text(encoding='utf-8')) if man_path.exists() else {'version': 1, 'player': str(jugador), 'states': {}}
    if altura_m:
        man['heightM'] = altura_m
    previo = man['states'].get(estado, {}) if cuadro else {}
    cuadros = list(previo.get('frames', []))
    while cuadro is not None and len(cuadros) <= cuadro:
        cuadros.append(None)
    if cuadro is None:
        cuadros = [archivo]
    else:
        cuadros[cuadro] = archivo
    # Medidas por cuadro (los cuadros de un estado pueden tener tamaños distintos).
    metas = list(previo.get('meta', [])) if cuadro is not None else []
    while len(metas) < len(cuadros):
        metas.append(None)
    meta = {'anchor': ancla, 'size': [int(A.shape[1]), int(A.shape[0])], **({'contact': contacto} if contacto else {})}
    metas[cuadros.index(archivo)] = meta
    st = {
        'frames': cuadros, 'fps': fps if fps is not None else previo.get('fps', 0),
        'heightPx': alto_ref, **meta,
        **({'meta': metas} if cuadro is not None else {}),
        **({'provisional': nota} if nota else {}),
    }
    man['states'][estado] = st
    man_path.write_text(json.dumps(man, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    # índice de jugadores con sprites (el juego no pide manifiestos que no existen)
    idx_path = DESTINO / 'index.json'
    idx = json.loads(idx_path.read_text(encoding='utf-8')) if idx_path.exists() else {'version': 1, 'players': []}
    if str(jugador) not in idx['players']:
        idx['players'].append(str(jugador))
    idx_path.write_text(json.dumps(idx, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    res['archivo'] = str((carpeta / archivo).relative_to(RAIZ))
    return res


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('entrada')
    ap.add_argument('jugador')
    ap.add_argument('estado', choices=ESTADOS)
    ap.add_argument('--recorte', type=lambda v: [int(x) for x in v.split(',')])
    ap.add_argument('--sin-sombra', action='store_true')
    ap.add_argument('--suelo-sombra', action='store_true')
    ap.add_argument('--borrar-pelota', action='store_true')
    ap.add_argument('--contacto-pelota', action='store_true')
    ap.add_argument('--alto-px', type=int)
    ap.add_argument('--cuadro', type=int)
    ap.add_argument('--fps', type=float)
    ap.add_argument('--altura-m', type=float)
    ap.add_argument('--provisional')
    ap.add_argument('--solo-medir', action='store_true')
    ap.add_argument('--halo', action='store_true', help='quita el halo semitransparente alrededor de la figura')
    ap.add_argument('--contacto-botin', action='store_true', help='remate sin pelota: contacto = puntera del botín que patea')
    a = ap.parse_args()
    r = preparar(a.entrada, a.jugador, a.estado, a.recorte, a.sin_sombra, a.suelo_sombra, a.borrar_pelota,
                 a.contacto_pelota, a.alto_px, a.cuadro, a.fps, a.altura_m, a.provisional, a.solo_medir, a.halo, a.contacto_botin)
    print(json.dumps(r, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
