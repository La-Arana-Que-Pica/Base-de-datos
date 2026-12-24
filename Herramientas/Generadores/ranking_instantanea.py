"""Escribe en la página del ranking el Top real de la comunidad, para que se lea sin JavaScript (buscadores incluidos).

    python Herramientas/Generadores/ranking_instantanea.py               usa la última instantánea guardada
    python Herramientas/Generadores/ranking_instantanea.py --actualizar  la vuelve a pedir (la misma lectura pública que hace la página)

No inventa posiciones: agrupa por juego los votos publicados, con el mismo orden que js/football-rankings/model.mjs (gameRows).
Con la página abierta, el JavaScript reemplaza esta lista por los datos del momento. Después: paginas_localizadas.py y rutas.py.
"""
import html,json,re,sys,urllib.request
from pathlib import Path
RAIZ=Path(__file__).resolve().parents[2]
DATOS=RAIZ/'Herramientas/Recursos/ranking-instantanea.json'
PAGINA=RAIZ/'games/football-games-ranking/index.html'
SAGAS={'pes':'PES / Winning Eleven / eFootball','fifa':'FIFA / EA SPORTS FC'}

def pedir():
    config=(RAIZ/'js/football-rankings/config.js').read_text('utf-8')
    url=re.search(r"endpoint:'([^']+)'",config)[1];clave=re.search(r"publishableKey:'([^']+)'",config)[1]
    with urllib.request.urlopen(urllib.request.Request(url+'?action=results',headers={'apikey':clave}),timeout=30) as r:datos=json.load(r)
    por={}
    for f in datos['rows']:
        gid=f.get('game_id') or f['id'];g=por.setdefault(gid,{'id':gid,'points':0,'voters':0})
        g['points']+=f['points'];g['voters']+=f['voters']
    orden=sorted(por.values(),key=lambda g:(-g['points'],-g['voters'],g['id']))
    DATOS.write_text(json.dumps({'ballots':datos['ballots'],'games':[g['id'] for g in orden]},ensure_ascii=False,indent=1)+'\n','utf-8',newline='\n')

def fila(g,n,clase=''):
    e=html.escape;anio=(g['releases'][0]['date'][:4] if g['releases'] else '');port=(g.get('cover') or {}).get('src','')
    img=f'<img src="{e(port)}" alt="" width="45" height="60" loading="lazy">' if port else '<span class="lr-noimg"></span>'
    return f'<li{clase}><b>{n}</b>{img}<span>{e(g["title"])}</span><small>{anio}</small></li>'

def main():
    if '--actualizar' in sys.argv:pedir()
    datos=json.loads(DATOS.read_text('utf-8'));juegos={g['id']:g for g in json.loads((RAIZ/'database/football-games.json').read_text('utf-8'))['games']}
    top=[juegos[i] for i in datos['games'] if i in juegos]
    bloques={'top':top[:20],**{k:[g for g in top if g['series']==s][:8] for k,s in SAGAS.items()}}
    s=PAGINA.read_text('utf-8')
    for k,lista in bloques.items():
        cuerpo=''.join(fila(g,n) for n,g in enumerate(lista,1))
        s,n=re.subn(rf'(<!--ranking:{k}-->).*?(<!--/ranking-->)',lambda m:m[1]+cuerpo+m[2],s,count=1,flags=re.S);assert n==1,k
    lista=json.dumps({'@type':'ItemList','name':'Los mejores juegos de fútbol de la historia','itemListOrder':'https://schema.org/ItemListOrderAscending','numberOfItems':len(top[:20]),'itemListElement':[{'@type':'ListItem','position':n,'name':g['title']} for n,g in enumerate(top[:20],1)]},ensure_ascii=False)
    s,n=re.subn(r'\{"@type": ?"ItemList".*?\]\}',lambda m:lista,s,count=1,flags=re.S);assert n==1,'ItemList'
    # Los títulos de los juegos son nombres propios: se registran como textos que no se traducen.
    textos=RAIZ/'Herramientas/Recursos/Paginas/ranking.json';filas=json.loads(textos.read_text('utf-8'));vistos={f[0] for f in filas}
    filas+=[[t] for t in dict.fromkeys(g['title'] for l in bloques.values() for g in l) if t not in vistos]
    textos.write_text('[\n'+',\n'.join(json.dumps(f,ensure_ascii=False) for f in filas)+'\n]\n','utf-8',newline='\n')
    PAGINA.write_text(s,'utf-8',newline='\n');print('ranking:',len(top),'juegos votados,',datos['ballots'],'votaciones')
if __name__=='__main__':main()
