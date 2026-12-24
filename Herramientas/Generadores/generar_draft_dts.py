"""DT real y colores de cada equipo para LAqP Draft: draft/js/data/teamCoaches.js.

Sale de la exportación de la base (equipos y entrenadores). Si el DT es uno de los 50 entrenadores aprobados del
Draft se enlaza su ficha; si no, sólo se guarda el nombre y el plan lo decide el plantel (coachStyle.squadStyle).
"""
import csv, json, re, unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]


def limpio(texto):
    return ''.join(c for c in unicodedata.normalize('NFD', texto.lower()) if c.isalpha() or c == ' ').split()


def leer(nombre):
    with open(RAIZ / 'database' / nombre, encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f, delimiter=';'))


def main():
    dts = {r['Id']: r['Name'].strip() for r in leer('All coachs exported.csv')}
    fichas = re.findall(r'"id": "(\d+)",\s*"name": "([^"]+)"', (RAIZ / 'draft/js/data/coaches.js').read_text('utf8'))

    def ficha(nombre):
        partes = limpio(nombre)
        for id_, completo in fichas:
            otro = limpio(completo)
            if partes and partes[-1] == otro[-1] and partes[0][0] == otro[0][0] and len(partes) > 1:
                return id_
        return None

    datos, colores, enlazados = {}, {}, 0
    for equipo in leer('All teams exported.csv'):
        # La base guarda cada canal de 0 a 63.
        colores[equipo['Id']] = [''.join('%02x' % round(int(equipo[f'Team Color {n} {c}']) * 255 / 63) for c in 'RGB') for n in (1, 2)]
        nombre = dts.get(equipo['Coach'], '')
        if not nombre:
            continue
        id_ = ficha(nombre)
        enlazados += id_ is not None
        datos[equipo['Id']] = [nombre, id_] if id_ else [nombre]
    salida = '// Generado por Herramientas/Generadores/generar_draft_dts.py: [nombre en la base, ficha del Draft si existe]\nexport const TEAM_COACHES=' + json.dumps(datos, ensure_ascii=False, separators=(',', ':')) + ';\n// Colores principales del club en la base\nexport const TEAM_COLORS=' + json.dumps(colores, separators=(',', ':')) + ';\n'
    (RAIZ / 'draft/js/data/teamCoaches.js').write_text(salida, 'utf8', newline='\n')
    print(len(datos), 'equipos con DT ·', enlazados, 'con ficha ·', len(salida) // 1024, 'KB')


if __name__ == '__main__':
    main()
