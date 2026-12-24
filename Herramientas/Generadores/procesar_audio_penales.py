"""
Shootout Cup · procesa los sonidos originales y genera las versiones optimizadas del juego.

Fuente (no se publica):  Herramientas/Recursos/Audio-Penales/originales/*.mp3
Salida (juego):          assets/audio/penales/*.mp3  (+ local/ para material sin licencia verificada)

Cada clip: recorte del fragmento útil, fundido de entrada/salida, nivelación y codificación MP3
VBR de alta calidad (-q:a 2, ~190 kbps). Las decisiones de recorte salen del análisis de
envolventes documentado en Herramientas/Recursos/Audio-Penales/PROCEDENCIA.md.

Uso: python Herramientas/Generadores/procesar_audio_penales.py [clip ...]   (requiere ffmpeg en el PATH)
     p. ej. `... procesar_audio_penales.py menu-music.mp3` procesa sólo la música.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'Herramientas' / 'Recursos' / 'Audio-Penales' / 'originales'
OUT = ROOT / 'assets' / 'audio' / 'penales'
SR = 44100

# nombre de salida: (original, inicio s, fin s, fade-in s, fade-out s, nivel, canales)
#   nivel: ('peak', dBFS) → pico máximo · ('rms', dBFS) → volumen medio (con tope de pico -1 dBFS)
CLIPS = {
    # Impacto seco del botín; se descarta el ruido secundario que aparece a los 0,6 s.
    'kick.mp3':            ('kick.mp3', 0.070, 0.300, 0.004, 0.060, ('peak', -3.0), 1),
    # Primer golpe de red solamente (el archivo trae un segundo golpe a los 0,9 s).
    'net.mp3':             ('net.mp3', 0.120, 0.820, 0.004, 0.180, ('peak', -3.0), 2),
    # Golpe metálico y resonancia corta.
    'post.mp3':            ('post.mp3', 0.050, 0.420, 0.003, 0.090, ('peak', -3.0), 2),
    # Tres impactos de guantes elegidos del paquete (los más limpios y aislados).
    'glove-catch-1.mp3':   ('glove-catch.mp3', 22.905, 23.140, 0.003, 0.060, ('peak', -3.0), 1),
    'glove-catch-2.mp3':   ('glove-catch.mp3', 19.625, 19.860, 0.003, 0.060, ('peak', -3.0), 1),
    'glove-catch-3.mp3':   ('glove-catch.mp3', 17.320, 17.555, 0.003, 0.060, ('peak', -3.0), 1),
    # Dos pitazos cortos del paquete de silbatos.
    'whistle-1.mp3':       ('whistle.mp3', 12.770, 13.690, 0.010, 0.080, ('peak', -6.0), 1),
    'whistle-2.mp3':       ('whistle.mp3', 0.815, 1.390, 0.010, 0.080, ('peak', -6.0), 1),
    # «¡Uuuh!» de decepción: subida, pico y caída natural (≈2,5 s).
    'crowd-miss.mp3':      ('crowd-miss.mp3', 0.250, 2.750, 0.050, 0.450, ('rms', -18.0), 2),
    # Ambiente: sin el silencio/fundido inicial; el motor lo repite con fundido cruzado.
    'crowd-ambience.mp3':  ('crowd-ambience.mp3', 1.000, 25.900, 0.300, 0.300, ('rms', -22.0), 2),
    # Grito de gol: el estallido (desde 11,2 s del original), 3,5 s con salida suave.
    # Licencia NO verificada → carpeta local/ (no se publica ni se versiona).
    'local/crowd-goal.mp3': ('crowd-goal.mp3', 11.200, 14.700, 0.060, 1.300, ('rms', -17.0), 2),
    # Música de los menús (en bucle con <audio loop>). El original trae 0,1 s de silencio al
    # inicio y, tras el golpe final (54,5-56,4 s), una cola de ruido y ~1 s de silencio: se recorta
    # justo después del golpe para que el bucle vuelva a la intro sin hueco. Nivel: el original
    # viene a -10 LUFS con picos que saturan (+0,8 dBFS); se baja ~6 dB (sin compresión): queda en -16,6 LUFS, pico -4,8 dBFS.
    'menu-music.mp3':      ('menu-music.mp3', 0.095, 56.450, 0.004, 0.060, ('rms', -18.0), 2),
}


def decode(path: Path, channels: int) -> np.ndarray:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', str(channels), '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, channels).copy()


def process(name: str, spec) -> dict:
    src, start, end, fin, fout, (mode, target), ch = spec
    x = decode(SRC / src, ch)[int(start * SR):int(end * SR)]
    n = len(x)
    ramp = np.ones(n, np.float32)
    a, b = int(fin * SR), int(fout * SR)
    if a:
        ramp[:a] = np.linspace(0, 1, a, dtype=np.float32) ** 2
    if b:
        ramp[-b:] *= np.linspace(1, 0, b, dtype=np.float32) ** 2
    x = x * ramp[:, None]
    peak = float(np.abs(x).max())
    rms = float(np.sqrt((x ** 2).mean()))
    if mode == 'peak':
        gain_db = target - 20 * np.log10(peak + 1e-12)
    else:
        gain_db = target - 20 * np.log10(rms + 1e-12)
        gain_db = min(gain_db, -1.0 - 20 * np.log10(peak + 1e-12))  # tope de pico
    x = x * (10 ** (gain_db / 20))
    out = OUT / name
    out.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-',
                    '-c:a', 'libmp3lame', '-q:a', '2', '-map_metadata', '-1', str(out)],
                   input=x.astype(np.float32).tobytes(), check=True)
    return {'dur': n / SR, 'gain': gain_db, 'peak': 20 * np.log10(np.abs(x).max() + 1e-12),
            'rms': 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12), 'kb': out.stat().st_size / 1024}


def main(only: list[str]) -> int:
    """Sin argumentos procesa todo; con nombres (p. ej. menu-music.mp3) sólo esos."""
    clips = {k: v for k, v in CLIPS.items() if not only or k in only}
    unknown = sorted(set(only) - set(CLIPS))
    if unknown:
        print('Clips desconocidos:', ', '.join(unknown))
        return 1
    missing = sorted({spec[0] for spec in clips.values() if not (SRC / spec[0]).exists()})
    if missing:
        print('Faltan originales:', ', '.join(missing))
        return 1
    for name, spec in clips.items():
        r = process(name, spec)
        print(f"{name:22s} {r['dur']:5.2f} s  ganancia {r['gain']:+5.1f} dB  pico {r['peak']:5.1f} dBFS  rms {r['rms']:5.1f} dBFS  {r['kb']:6.1f} KB")
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
