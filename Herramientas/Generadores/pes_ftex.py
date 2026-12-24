"""Lector de texturas FTEX de PES 2018 (motor Fox), SÓLO LECTURA.

Formato (verificado con u0138p1.ftex del Spider Patch):
  0  'FTEX'   4  float versión (2.03)
  8  uint16 formato (0 = RGBA8, 1 = L8?, 2 = DXT1, 3 = DXT3, 4 = DXT5)
  10 uint16 ancho, 12 uint16 alto, 14 uint16 profundidad
  16 byte cantidad de mipmaps ...
  64 tabla de mipmaps (16 bytes c/u): uint32 offset, uint32 tamaño sin comprimir,
     uint32 tamaño comprimido, byte índice, byte n.º de ftexs, uint16 cantidad de bloques
  En cada mipmap: tabla de bloques (8 bytes c/u: uint16 comprimido, uint16 sin comprimir,
  uint32 offset relativo al mipmap; bit 31 = bloque sin comprimir) y los bloques zlib.

Se arma un DDS en memoria y lo decodifica Pillow. No escribe nada en la carpeta del juego.
"""
from __future__ import annotations

import io
import struct
import zlib
from pathlib import Path

from PIL import Image

FOURCC = {2: b'DXT1', 3: b'DXT3', 4: b'DXT5'}


def _mip_bytes(d: bytes, entry: tuple) -> bytes:
    off, raw_size, comp_size, _idx, _n, chunks = entry
    if chunks == 0:
        data = d[off:off + comp_size]
        return data if comp_size == raw_size else zlib.decompress(data)
    out = bytearray()
    for i in range(chunks):
        csz, usz, coff = struct.unpack_from('<HHI', d, off + 8 * i)
        raw = bool(coff & 0x80000000)
        coff &= 0x7FFFFFFF
        block = d[off + coff:off + coff + csz]
        out += block if raw or csz == usz else zlib.decompress(block)
    return bytes(out)


def read_ftex(path: Path | str, mip: int = 0) -> Image.Image:
    d = Path(path).read_bytes()
    if d[:4] != b'FTEX':
        raise ValueError(f'{path}: no es FTEX')
    fmt, w, h = struct.unpack_from('<HHH', d, 8)
    n = d[16]
    mip = min(mip, n - 1)
    entry = struct.unpack_from('<IIIBBH', d, 64 + 16 * mip)
    data = _mip_bytes(d, entry)
    w, h = max(1, w >> mip), max(1, h >> mip)
    if fmt == 0:
        return Image.frombuffer('RGBA', (w, h), data, 'raw', 'BGRA', 0, 1)
    if fmt not in FOURCC:
        raise ValueError(f'{path}: formato FTEX {fmt} no soportado')
    pitch = max(1, (w + 3) // 4) * (8 if fmt == 2 else 16)
    pf = struct.pack('<II4sIIIII', 32, 0x4, FOURCC[fmt], 0, 0, 0, 0, 0)
    header = struct.pack('<4sIIIIIII', b'DDS ', 124, 0x81007, h, w, pitch * ((h + 3) // 4), 0, 1)
    header += b'\0' * 44 + pf + struct.pack('<IIIII', 0x1000, 0, 0, 0, 0)
    return Image.open(io.BytesIO(header + data)).convert('RGBA')


if __name__ == '__main__':
    import sys
    img = read_ftex(sys.argv[1], int(sys.argv[3]) if len(sys.argv) > 3 else 1)
    img.save(sys.argv[2])
    print(img.size)
