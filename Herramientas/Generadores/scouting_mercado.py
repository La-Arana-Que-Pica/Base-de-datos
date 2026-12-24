"""Perfiles de mercado y vínculos reales para Scouting Master League.

Mide a quién ficha cada club a partir de su historial de transferencias. No inventa perfiles: un club con pocos
fichajes documentados no recibe perfil propio y la herramienta usa el promedio medido de su liga, o ninguno.

  python Herramientas/Generadores/scouting_mercado.py CARPETA AAAA-MM-DD

La fecha es la de publicación de los datos. CARPETA (fuera del repositorio) lleva transfers, players, clubs y competitions .csv.gz de
https://github.com/dcaribou/transfermarkt-datasets (CC0, datos de Transfermarkt). Escribe:
  database/scouting/mercado.json   perfiles por club y por liga, con muestra, período, fuente y fecha
  database/scouting/vinculos.json  clubes anteriores y última llegada de cada jugador de la base
Correr otra vez al actualizar la base o al bajar datos nuevos.
"""
import csv, gzip, json, re, sys, unicodedata
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DESDE, RECIENTE, PESO_VIEJO = '2016-07-01', '2023-07-01', .35   # diez años; las tres últimas temporadas pesan casi el triple
MIN_TOTAL, MIN_RECIENTE = 14, 7                                   # por debajo no hay perfil propio
NACIONALES = {'9001', '9002', '9006', '9007', '9008', '9009'}
SIN_CLUB = {'Without Club', 'Retired', 'Career break', 'Unknown', 'Ban', 'Disqualification'}
SUELTAS = str.maketrans({'ø': 'o', 'Ø': 'o', 'ł': 'l', 'Ł': 'l', 'đ': 'd', 'Đ': 'd', 'ð': 'd', 'Ð': 'd', 'ß': 'ss', 'æ': 'ae', 'Æ': 'ae', 'œ': 'oe', 'ı': 'i', 'þ': 'th'})
FILIAL = re.compile(r'(\bU ?-?\d\d\b|\bII\b|\bB$|\bYth?\.?|Youth|\bC$|\bSub|Res\.|Reserv|Jgd|Prim|Acad|S\d\d$| 2$|Castilla)', re.I)
FIN_DE_PRESTAMO = {'06-30', '12-31', '05-31', '07-01', '01-01', '12-30', '06-29', '11-30', '01-31', '05-30', '07-31', '12-01'}


def palabras(texto):
    texto = unicodedata.normalize('NFD', texto.translate(SUELTAS))
    texto = ''.join(c for c in texto if not unicodedata.combining(c)).lower()
    return re.sub(r'[^a-z0-9. ]', ' ', texto.replace("'", '').replace('-', ' ')).split()


def base(nombre):
    with open(ROOT / f'database/All {nombre} exported.csv', encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f, delimiter=';'))


def dias(a, b):
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


# ---------- Jugadores y clubes de la base en los datos de mercado ----------

def cruzar(jugadores, planteles, clubes, tm, hoy):
    """Vincula uno a uno. Exige nombre y además edad con nacionalidad, altura o club; ante la duda, no vincula."""
    propio = {r[f'Player {k}']: r['Id'] for r in planteles if r['Id'] in clubes for k in range(1, 33) if r[f'Player {k}'] not in ('0', '')}
    claves, datos = defaultdict(set), {}
    for i, p in enumerate(tm):
        n = [x for x in (x.replace('.', '') for x in palabras(p['name'])) if x]
        nace = p['date_of_birth'][:10]
        if not n or not nace or int(p['last_season'] or 0) < 2023:
            continue
        datos[i] = (dias(nace, hoy) / 365.25, int(p['height_in_cm'] or 0), p['country_of_citizenship'], p['current_club_id'])
        claves[' '.join(n)].add(i)
        for a in range(1, len(n)):
            claves[f'{n[0][0]}. ' + ' '.join(n[a:])].add(i)
        for a in range(2, len(n)):
            for resto in (n[a:], n[1:a]):
                claves[f'{n[0]} ' + ' '.join(resto)].add(i)
            claves[f'{n[0][0]}. ' + ' '.join(n[1:a])].add(i)

    def clave(nombre):
        n = palabras(nombre)
        if len(n) > 1 and re.fullmatch(r'([a-z]\.)+', n[0]):
            return f'{n[0][0]}. ' + ' '.join(x.replace('.', '') for x in n[1:])
        return ' '.join(x.replace('.', '') for x in n)

    pais, club, votos = {}, {}, {}

    def pasada(minimo):
        out = {}
        for p in jugadores:
            opciones = []
            for i in claves.get(clave(p['Name']), ()):
                edad, alto, nac, actual = datos[i]
                diferencia = abs(edad - int(p['Age']) - .5)
                if diferencia > 1.6:
                    continue
                mismo = p['Id'] in propio and club.get(propio[p['Id']]) == actual
                opciones.append(((3 if mismo else 0) + (2 if pais.get(p['Country']) == nac else 0) + bool(alto and abs(alto - int(p['Height'])) <= 3) + (diferencia <= 1.01), i))
            opciones.sort(reverse=True)
            if opciones and opciones[0][0] >= minimo and (len(opciones) == 1 or opciones[0][0] > opciones[1][0]):
                out[p['Id']] = opciones[0][1]
        return out

    por_id = {p['Id']: p for p in jugadores}
    vinculo = pasada(2)
    for _ in range(3):
        paises, equipos = defaultdict(Counter), defaultdict(Counter)
        for a, i in vinculo.items():
            paises[por_id[a]['Country']][datos[i][2]] += 1
            if a in propio:
                equipos[propio[a]][datos[i][3]] += 1
        pais = {k: c.most_common(1)[0][0] for k, c in paises.items()}
        votos = {k: c.most_common(1)[0] for k, c in equipos.items() if c.most_common(1)[0][1] >= max(4, sum(c.values()) * .3)}
        club = {k: v[0] for k, v in votos.items()}
        vinculo = pasada(4)
    veces, mejor = Counter(vinculo.values()), {}
    for t, (c, n) in votos.items():   # dos clubes de la base no pueden ser el mismo: gana el que comparte más jugadores
        mejor[c] = max(mejor.get(c, (0, '')), (n, t))
    return {a: i for a, i in vinculo.items() if veces[i] == 1}, pais, {t: c for c, (_, t) in mejor.items()}


# ---------- Movimientos ----------

def clasificar(transferencias, nacidos, pais_de, corte):
    """Separa fichajes de regresos de préstamo, juveniles y renovaciones de una misma cesión."""
    salidas, hacia, sin_precio = Counter(), defaultdict(Counter), Counter()
    for t in transferencias:
        salidas[t['from_club_id']] += 1
        hacia[t['from_club_id']][t['to_club_id']] += 1
        sin_precio[t['from_club_id'], t['to_club_id']] += t['transfer_fee'] == ''
    # Filial con nombre propio (Bilbao Athletic, CABJ U20): casi todo lo que sale va al mismo club y sin precio.
    filial = {a: b for a, c in hacia.items() for b, n in c.most_common(1) if n >= 4 and n / salidas[a] >= .2 and sin_precio[a, b] / n >= .85}
    por_jugador, llegadas = defaultdict(list), defaultdict(list)
    for t in transferencias:
        if t['transfer_date'] <= corte:
            por_jugador[t['player_id']].append(t)
    for quien, lista in por_jugador.items():
        lista.sort(key=lambda t: t['transfer_date'])
        nace, nac = nacidos.get(quien, ('', ''))
        for i, t in enumerate(lista):
            dia, a, de = t['transfer_date'], t['to_club_id'], t['from_club_id']
            raiz = {w for w in palabras(t['to_club_name']) if len(w) > 2}
            propia = lambda u: filial.get(u['to_club_id']) == a or (FILIAL.search(u['to_club_name']) and raiz & set(palabras(u['to_club_name'])))
            if dia < DESDE or t['to_club_name'] in SIN_CLUB:
                continue
            gratis = t['transfer_fee'] in ('', '0.000')
            ida = [u for u in lista[:i] if u['from_club_id'] == a and u['to_club_id'] == de and u['transfer_date'] < dia]
            tipo = 'fichaje'
            if filial.get(de) == a or (FILIAL.search(t['from_club_name']) and raiz & set(palabras(t['from_club_name']))):
                tipo = 'juvenil'
            elif ida and gratis and dias(ida[-1]['transfer_date'], dia) <= 800 and dia[5:] in FIN_DE_PRESTAMO:
                tipo = 'regreso'
            elif any(u['from_club_id'] == de and u['to_club_id'] == a and dias(u['transfer_date'], dia) <= 900 for u in lista[:i]):
                tipo = 'repetido'
            vuelta = [u for u in lista[i + 1:] if u['from_club_id'] == a and u['to_club_id'] == de and u['transfer_fee'] in ('', '0.000') and dias(dia, u['transfer_date']) <= 800]
            libre = t['from_club_name'] in SIN_CLUB
            llegadas[a].append({'tipo': tipo, 'dia': dia, 'nombre': t['player_name'], 'de': t['from_club_name'], 'de_id': de, 'nac': nac,
                                'edad': dias(nace, dia) / 365.25 if nace else None, 'pais': None if libre else pais_de(de),
                                'ex': any(u['from_club_id'] == a or u['to_club_id'] == a or propia(u) for u in lista[:i]), 'cesion': bool(gratis and vuelta)})
    return por_jugador, llegadas, filial


def medir(fichajes, casa, numero):
    """Proporciones ponderadas. `casa` es el país del club (o None en una liga)."""
    peso = lambda f: 1 if f['dia'] >= RECIENTE else PESO_VIEJO
    total = sum(map(peso, fichajes))
    parte = lambda ok: round(sum(peso(f) for f in fichajes if ok(f)) / total, 3)

    def reparto(campo):
        c = Counter()
        for f in fichajes:
            if f[campo] in numero:
                c[numero[f[campo]]] += peso(f)
        return {k: round(v / total, 3) for k, v in c.most_common(12) if v / total >= .02}

    edades = sorted((f['edad'], peso(f)) for f in fichajes if f['edad'])
    suma, cortes, acumulado = sum(p for _, p in edades), [.1, .25, .5, .75, .9], 0
    edad = []
    for e, p in edades:
        acumulado += p
        while cortes and acumulado >= suma * cortes[0]:
            edad.append(round(e, 1)); cortes.pop(0)
    hogar = (lambda f: f['casa']) if casa is None else (lambda f: casa)
    return {'paises': reparto('pais'), 'nac': reparto('nac'), 'edad': edad,
            'local': parte(lambda f: f['pais'] == hogar(f)), 'repatria': parte(lambda f: f['nac'] == hogar(f) and f['pais'] not in (hogar(f), None)),
            'extranjeros': parte(lambda f: f['nac'] != hogar(f)), 'ex': parte(lambda f: f['ex']), 'cesion': parte(lambda f: f['cesion']),
            'jovenes': parte(lambda f: f['edad'] and f['edad'] < 22), 'veteranos': parte(lambda f: f['edad'] and f['edad'] >= 30)}


def main(carpeta, corte):
    leer = lambda n: list(csv.DictReader(gzip.open(Path(carpeta) / f'{n}.csv.gz', 'rt', encoding='utf-8')))
    tm, transferencias, competencias = leer('players'), leer('transfers'), {c['competition_id']: c['country_name'] for c in leer('competitions')}
    competencias.setdefault('COL1', 'Colombia')
    clubes_tm = {c['club_id']: c for c in leer('clubs')}
    jugadores, planteles, ligas = base('players'), base('squads'), base('leagues')
    liga = {t: l['league_id'] for l in ligas for t in l['team_ids'].split(',') if l['league_id'] not in NACIONALES}
    vinculo, pais, club = cruzar(jugadores, planteles, set(liga), tm, corte)
    numero = {}
    for k, v in pais.items():   # si dos números apuntan al mismo país, vale el que usa más gente
        if v not in numero or sum(p['Country'] == k for p in jugadores) > sum(p['Country'] == numero[v] for p in jugadores):
            numero[v] = k

    nacidos = {p['player_id']: (p['date_of_birth'][:10], p['country_of_citizenship']) for p in tm}
    paso, vistos = defaultdict(Counter), set()
    for t in transferencias:
        for c in (t['from_club_id'], t['to_club_id']):
            if (c, t['player_id']) not in vistos and nacidos.get(t['player_id'], ('', ''))[1]:
                vistos.add((c, t['player_id'])); paso[c][nacidos[t['player_id']][1]] += 1

    def pais_de(c):
        """País de la liga; si el club no figura, el de la mayoría de sus jugadores (acierta en el 99 % de los conocidos)."""
        if c in clubes_tm and clubes_tm[c]['domestic_competition_id'] in competencias:
            return competencias[clubes_tm[c]['domestic_competition_id']]
        n, total = paso[c].most_common(1)[0] if paso[c] else (None, 0), sum(paso[c].values())
        return n[0] if total >= 4 and n[1] / total >= .5 else None

    por_jugador, llegadas, filial = clasificar(transferencias, nacidos, pais_de, corte)
    nuestro = {c: t for t, c in club.items()}
    perfiles, de_liga = {}, defaultdict(list)
    for t, c in club.items():
        casa, fichajes = pais_de(c), sorted((f for f in llegadas[c] if f['tipo'] == 'fichaje'), key=lambda f: f['dia'])
        for f in fichajes:
            de_liga[liga[t]].append({**f, 'casa': casa})
        recientes = sum(f['dia'] >= RECIENTE for f in fichajes)
        # Sólo clubes de países cuya liga cubre la fuente: en el resto faltan fichajes y el perfil saldría torcido.
        if c not in clubes_tm or len(fichajes) < MIN_TOTAL or recientes < MIN_RECIENTE:
            continue
        perfiles[t] = {'tm': c, 'pais': numero.get(casa, ''), 'n': len(fichajes), 'r': recientes, **medir(fichajes, casa, numero),
                       'ejemplos': [[f['nombre'], f['de'], int(f['dia'][:4])] for f in fichajes if not f['cesion']][-6:]}
    medias = {l: {'n': len(f), **medir(f, None, numero)} for l, f in de_liga.items() if len(f) >= 150 and sum(t in perfiles for t in liga if liga[t] == l) >= 3}

    # Lugar de nacimiento: sólo para los clubes con una política pública que depende de él (identidad.json).
    zonas = json.loads((ROOT / 'database/scouting/identidad.json').read_text(encoding='utf-8'))['zonas']
    vinculos = {}
    for a, i in vinculo.items():
        lista, clubes, ultimo = por_jugador.get(tm[i]['player_id'], []), {}, None
        for t in lista:
            for c, d in ((t['from_club_id'], t['transfer_date']), (t['to_club_id'], t['transfer_date'])):
                madre = c if c in nuestro else filial.get(c)
                if madre in nuestro:
                    clubes[nuestro[madre]] = max(clubes.get(nuestro[madre], 0), int(d[:4]))
        origen = (lista[0]['from_club_id'] if lista[0]['from_club_id'] in nuestro else filial.get(lista[0]['from_club_id'])) if lista else None
        firmas = [t for t in lista if t['to_club_id'] == tm[i]['current_club_id']]
        if firmas:
            ultimo = firmas[-1]['transfer_date'][:7]
        fila = {'c': clubes} if clubes else {}
        if origen in nuestro:
            fila['f'] = nuestro[origen]
        for z, regla in zonas.items():
            if tm[i]['country_of_birth'].strip() in regla['paises'] and tm[i]['city_of_birth'].strip() in regla['localidades']:
                fila['z'] = z
        if ultimo and ultimo >= '2026-01':
            fila['u'] = ultimo
        if fila:
            vinculos[a] = fila
    meta = {'fuente': 'Transfermarkt', 'datos': 'https://github.com/dcaribou/transfermarkt-datasets', 'licencia': 'CC0-1.0', 'hasta': corte, 'desde': DESDE,
            'reciente': RECIENTE, 'pesoAnterior': PESO_VIEJO, 'actualizado': date.today().isoformat()}
    destino = ROOT / 'database/scouting'
    volcar = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    (destino / 'mercado.json').write_text('{"meta":' + volcar(meta) + ',\n"ligas":{\n' + ',\n'.join(f'"{k}":{volcar(v)}' for k, v in medias.items()) + '},\n"clubes":{\n' + ',\n'.join(f'"{k}":{volcar(v)}' for k, v in perfiles.items()) + '}}\n', encoding='utf-8', newline='\n')
    (destino / 'vinculos.json').write_text(volcar(vinculos) + '\n', encoding='utf-8', newline='\n')
    en_club = {r[f'Player {k}'] for r in planteles if r['Id'] in liga for k in range(1, 33)} - {'0', ''}
    print(f'jugadores vinculados {len(set(vinculo) & en_club)} de {len(en_club)} · clubes vinculados {len(club)} · con perfil propio {len(perfiles)} · ligas con promedio {len(medias)} · datos hasta {corte}')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
