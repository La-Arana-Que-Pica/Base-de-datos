"""
Shootout Cup · lectura de las caras escaneadas de PES 2018 (SÓLO LECTURA) para medir la cabeza de cada jugador.

Abre `face.fpk` y sus texturas (paquetes del parche, DLC del juego o carpeta original), y hace dos vistas planas y sin
iluminación —de frente y de atrás— con una máscara de pelo exacta. Esas vistas son una FUENTE DE MEDIDAS para
penales_poligonal.py: no se publican ni se importan modelos al juego. Se guardan fuera del repositorio.

  python Herramientas/Generadores/penales_escaneos.py [--ids 7511,…] [--rehacer]
Reutiliza los lectores de formatos del proyecto Conversor de Caras. Vuelve a leer sólo las caras nuevas o cambiadas.
"""
from __future__ import annotations
import argparse,functools,io,json,os,re,struct,sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

RAIZ=Path(__file__).resolve().parents[2]
PES=Path(os.environ.get('LAQP_PES','D:/Program Files/KONAMI/Pro Evolution Soccer 2018'))
TALLER=Path('D:/Agustín/Proyectos codex/Trabajar sobre el PES')
LECTORES=TALLER/'Proyectos/Conversor_Caras/Herramientas/Conversor V3/etapa1_PES2018/herramientas'
ORIGINALES=TALLER/'Datos del juego/Archivos PES 2018 ORIGINAL/Asset/model/character/face/real'
CACHE=Path(os.environ.get('LAQP_CABEZAS','D:/Agustín/Temporales/cabezas-cache'))
PAQUETES=['Spider Patch Facepack V2','dt80_400E_x64','dt80_300E_x64','dt80_200E_x64','dt80_100E_x64']      # de mayor a menor prioridad
LADO,ESCALA,ALTO0=384,1000,1.705                       # píxeles, píxeles por metro y altura de los ojos en el modelo
sys.dont_write_bytecode=True; sys.path.insert(0,str(LECTORES))

def descomprimir(data:bytes)->bytes:
    """CRILAYLA con el flujo de bits en un solo entero corrido (mismo resultado que el lector del Conversor, más rápido)."""
    usize,hoff=struct.unpack_from('<II',data,8); out=bytearray(usize+256); out[:256]=data[hoff+16:hoff+272]
    pos=len(data)-257; w=usize+255; res=0; n=0
    while w>=256:
        while n<24: res=(res<<8)|(data[pos] if pos>=0 else 0); pos-=1; n+=8
        n-=1
        if (res>>n)&1:
            n-=13; off=((res>>n)&8191)+3; ln=3; res&=(1<<n)-1
            for nb in (2,3,5): 
                if n<nb: res=(res<<8)|data[pos]; pos-=1; n+=8
                n-=nb; v=(res>>n)&((1<<nb)-1); ln+=v
                if v!=(1<<nb)-1: break
            else:
                while True:
                    if n<8: res=(res<<8)|data[pos]; pos-=1; n+=8
                    n-=8; v=(res>>n)&255; ln+=v
                    if v!=255: break
            if off>=ln: out[w-ln+1:w+1]=out[w+off-ln+1:w+off+1]; w-=ln
            else:
                for _ in range(ln): out[w]=out[w+off]; w-=1
        else: n-=8; out[w]=(res>>n)&255; w-=1
        res&=(1<<n)-1
    return bytes(out)

@functools.lru_cache(None)
def indice():
    """{jugador: (paquete, {archivo: entrada})}: gana el paquete de mayor prioridad."""
    import cpk
    out={}
    for n in PAQUETES:
        f=PES/'download'/f'{n}.cpk'
        if not f.exists(): continue
        suyos={}
        for e in cpk.Cpk(f).entradas:
            m=re.search(r'face/real/(\d+)/.*?([\w.]+)$',e['ruta'])
            if m: suyos.setdefault(m[1],{})[m[2]]=(e['offset'],e['tam'],e['tam_ext'])
        for k,v in suyos.items(): out.setdefault(k,(str(f),v))
    return out

def fuente(pid,ind):
    if pid in ind:
        ruta,arch=ind[pid]
        def leer(n):
            o,t,x=arch[n]
            with open(ruta,'rb') as f: f.seek(o); b=f.read(t)
            return descomprimir(b) if x!=t else b
        return leer,f'{Path(ruta).stem}:{arch["face.fpk"][0]}:{arch["face.fpk"][1]}'
    d=ORIGINALES/pid
    if not (d/'#Win/face.fpk').exists(): return None,None
    return (lambda n:(d/('#Win' if n.startswith('face.fpk') else 'sourceimages/#windx11')/n).read_bytes()),f'original:{(d/"#Win/face.fpk").stat().st_size}'

def textura(b,lado=512):
    import ftex
    t=ftex.leer(b); i=0
    while i+1<t.n_mips and max(t.ancho,t.alto)>>i>lado: i+=1
    dat=ftex.datos_mip(t,i); w,h=max(1,t.ancho>>i),max(1,t.alto>>i); fcc={2:b'DXT1',3:b'DXT3',4:b'DXT5'}.get(t.formato); cab=bytearray(124)
    if fcc: struct.pack_into('<II4s',cab,72,32,4,fcc)
    else: fcc=b'DX10'; struct.pack_into('<II4s',cab,72,32,4,fcc)
    struct.pack_into('<IIIIIII',cab,0,124,0x1007,h,w,0,0,1); struct.pack_into('<I',cab,104,0x1000)
    ext=struct.pack('<IIIII',{0:28,8:80,9:83,10:95,11:98,1:61}[t.formato],3,0,1,0) if fcc==b'DX10' else b''
    return np.array(Image.open(io.BytesIO(b'DDS '+bytes(cab)+ext+dat)).convert('RGBA'))

def mallas(fpk_b):
    import fmdl,fpk
    piel,ojo=[],None
    for a in fpk.leer(fpk_b).archivos:
        if Path(a.nombre).name not in('face_high.fmdl','hair_high.fmdl'): continue
        m=fmdl.leer(a.datos); d=fmdl.describir(m)
        for k,x in enumerate(d['mallas']):
            tx=[t['archivo'] for i in d['instancias'] if i['nombre']==x['instancia'] for t in i['texturas']]; tx=(tx or ['?'])[0].split('.')[0]; tec=x['tecnica']
            if 'EyeOcclusion' in tec: ojo=fmdl.vertices(m,m.bloques[3][k])['posicion'][:,:3].astype(np.float32); continue
            if tx not in('face_bsm_alp','hair_parts_bsm_alp') or 'Wet' in tec: continue
            v=fmdl.vertices(m,m.bloques[3][k]); piel.append((v['posicion'][:,:3].astype(np.float32),v['uv0'].astype(np.float32),fmdl.indices(m,m.bloques[3][k]).astype(int),tx,'Hair' in tec,a.nombre.startswith('hair')))
    return piel,ojo

def pintar(ms,T,s):
    """Proyección ortográfica por lotes. s=1 de frente, −1 de atrás. Devuelve color y etiqueta (0 nada · 1 piel · 2 pelo)."""
    I,Z,C,E=[],[],[],[]
    for p,uv,tri,tx,pelo,_ in ms:
        t=T.get(tx)
        if t is None or not len(tri): continue
        h,w=t.shape[:2]; P=np.c_[LADO/2+s*p[:,0]*ESCALA,LADO*.46-(p[:,1]-ALTO0)*ESCALA].astype(np.float32)[tri]; z=(p[:,2]*s)[tri]; U=uv[tri]
        lo=np.floor(P.min(1)).astype(int); tam=(np.ceil(P.max(1)).astype(int)+1-lo).max(1); a,b,c=P[:,0],P[:,1],P[:,2]
        den=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1]); util=np.abs(den)>1e-6
        for k0,k in((0,6),(6,12),(12,24),(24,48),(48,400)):
            q=np.where(util&(tam>k0)&(tam<=k))[0]
            for i0 in range(0,len(q),max(1,400000//(k*k))):
                j=q[i0:i0+max(1,400000//(k*k))]; g=np.arange(k); X=lo[j,0,None,None]+g[None,None,:]; Y=lo[j,1,None,None]+g[None,:,None]; e=lambda v:v[j,None,None]
                u=((e(b[:,1])-e(c[:,1]))*(X-e(c[:,0]))+(e(c[:,0])-e(b[:,0]))*(Y-e(c[:,1])))/e(den); v=((e(c[:,1])-e(a[:,1]))*(X-e(c[:,0]))+(e(a[:,0])-e(c[:,0]))*(Y-e(c[:,1])))/e(den); r=1-u-v
                n,y,x=np.where((u>=-1e-4)&(v>=-1e-4)&(r>=-1e-4)); u,v,r=u[n,y,x],v[n,y,x],r[n,y,x]; m=j[n]; xx=lo[m,0]+x; yy=lo[m,1]+y
                tu=((u*U[m,0,0]+v*U[m,1,0]+r*U[m,2,0])%1*w).astype(int).clip(0,w-1); tv=((u*U[m,0,1]+v*U[m,1,1]+r*U[m,2,1])%1*h).astype(int).clip(0,h-1); c4=t[tv,tu]
                ok=(xx>=0)&(xx<LADO)&(yy>=0)&(yy<LADO)&((c4[:,3]>95) if pelo else True)
                I.append((yy*LADO+xx)[ok]); Z.append((u*z[m,0]+v*z[m,1]+r*z[m,2])[ok]); C.append(c4[ok,:3]); E.append(np.full(ok.sum(),2 if pelo else 1,np.uint8))
    img=np.zeros((LADO*LADO,3),np.uint8); et=np.zeros(LADO*LADO,np.uint8)
    if I: I,Z,C,E=map(np.concatenate,(I,Z,C,E)); o=np.argsort(Z,kind='stable'); img[I[o]]=C[o]; et[I[o]]=E[o]
    return img.reshape(LADO,LADO,3),et.reshape(LADO,LADO)

def leer(pid,ind=None):
    f,firma=fuente(pid,ind if ind is not None else indice())
    if not f: return None
    ms,ojo=mallas(f('face.fpk')); T={n:textura(f(n+'.ftex')) for n in{m[3] for m in ms}}
    a,ea=pintar(ms,T,1); b,eb=pintar(ms,T,-1)
    pro=lambda q:[float(LADO/2+q[0]*ESCALA),float(LADO*.46-(q[1]-ALTO0)*ESCALA)]
    ojos=[pro((ojo[l].min(0)+ojo[l].max(0))/2) for l in(ojo[:,0]<0,ojo[:,0]>0)] if ojo is not None and (ojo[:,0]<0).any() and (ojo[:,0]>0).any() else [[LADO/2-32,LADO*.46],[LADO/2+32,LADO*.46]]
    return dict(f=a,ef=ea,b=b,eb=eb,ojos=np.array(ojos,np.float32),firma=np.array(firma))
def firma_de(pid):
    try: return str(np.load(CACHE/f'{pid}.npz')['firma'])
    except Exception: return None
def _uno(x):
    pid,ent=x
    try:
        r=leer(pid,{pid:ent} if ent else {})
        if r: np.savez_compressed(CACHE/f'{pid}.npz',**r)
        return pid,None if r else 'sin archivos'
    except Exception as e: return pid,f'{type(e).__name__}: {e}'
def actualizar(ids,rehacer=False,procesos=8):
    """Lee las caras nuevas o cambiadas. Devuelve {jugador: error}."""
    CACHE.mkdir(parents=True,exist_ok=True); ind=indice(); lista=[(i,ind.get(i)) for i in ids if (i in ind or (ORIGINALES/i).is_dir()) and (rehacer or firma_de(i)!=fuente(i,ind)[1])]
    print('caras escaneadas por leer:',len(lista))
    with ProcessPoolExecutor(procesos) as ex: return {p:e for p,e in ex.map(_uno,lista,chunksize=4) if e}
def main():
    ap=argparse.ArgumentParser(description=__doc__.split('\n')[1]); ap.add_argument('--ids'); ap.add_argument('--rehacer',action='store_true'); a=ap.parse_args()
    ids=a.ids.split(',') if a.ids else sorted(json.loads((RAIZ/'database/penales/equipos.json').read_text('utf-8'))['players'])
    er=actualizar(ids,a.rehacer); print('errores:',len(er),dict(list(er.items())[:10]),'· en caché:',len(list(CACHE.glob('*.npz'))))
if __name__=='__main__': main()
