"""Carpeta externa para todo lo que no es la web: respaldos, vistas previas, cachés y registros.

Regla del proyecto: dentro de la carpeta principal sólo vive lo que hace falta para que la
web se vea, funcione, se mantenga o se genere. Lo demás va a `LAqP-externo`, dos niveles
arriba del proyecto (D:/Agustín/LAqP-externo), o a la carpeta que indique LAQP_EXTERNO.
"""
from pathlib import Path
import os

ROOT = Path(__file__).resolve().parents[2]
NOMBRE = 'LAqP-externo'


def externo(root=ROOT):
    if os.environ.get('LAQP_EXTERNO'):
        return Path(os.environ['LAQP_EXTERNO'])
    root = Path(root).resolve()
    dentro = next((p for p in root.parents if p.name == NOMBRE), None)
    return dentro or root.parents[min(1, len(root.parents) - 1)] / NOMBRE


def salidas(root=ROOT):
    """Salidas de las herramientas. Una copia de prueba conserva las suyas adentro, aisladas."""
    root = Path(root).resolve()
    if root == ROOT or (root / '.git').exists():
        return externo(root) / 'Salidas' / root.name
    return root / 'Herramientas' / 'Salidas'
