"""
Shootout Cup · uniformes poligonales: textura real de PES 2018 (SÓLO LECTURA) → prendas de polígonos planos.

Cada prenda se lee de su lugar en la plantilla UV y se reduce a pocos colores sin escudos, marcas ni publicidad:
  b espalda · f frente · m manga (hombro → puño) · n antebrazo de manga larga · p pantalón (costura exterior → interior, cintura → ruedo)
Cada una es [color de fondo, [color, polígono, …], …] con coordenadas 0-100. Además:
  c  colores del cuello [principal, vivo]        s  medias [[hasta, color], …] de arriba hacia abajo (0-100)

Lo usa penales_poligonal.py; no se ejecuta solo salvo para probar:  python penales_uniformes.py 138-home,24-home
"""
from __future__ import annotations
import json,sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image
from scipy import ndimage
sys.path.insert(0,str(Path(__file__).resolve().parent))
from generar_penales_kits import ORIGEN,SLOTS,colores
from pes_ftex import read_ftex

hexa=lambda c:'%02x%02x%02x'%tuple(int(np.clip(round(float(v)),0,255)) for v in c)
# Zonas en la textura reducida a 512 px: (x0, y0, x1, y1)
ZONA=dict(b=(180,14,332,214),f=(180,268,332,466),m=(3,54,168,124),n=(122,178,172,300),p=(4,304,147,486),s=(10,162,90,286),c=(172,467,340,489))

def paleta(px,k,unir,minimo):
    pal=[c for c,s in colores(px.reshape(-1,3),k+3,unir) if s>=minimo][:k]
    return np.array(pal if pal else [np.median(px.reshape(-1,3),0)])

def _linea(g,l=17):
    k=np.zeros((l,l),np.uint8); c=l//2; x,y=np.cos(np.radians(g))*c,np.sin(np.radians(g))*c; cv2.line(k,(int(round(c-x)),int(round(c-y))),(int(round(c+x)),int(round(c+y))),1); return k
LINEAS=[_linea(g) for g in range(0,180,15)]
def letras(idx):
    """Texto de publicidad: muchas más alternancias de color por fila que el resto de la misma columna, en una mancha baja."""
    h,w=idx.shape; t=np.zeros((h,w),np.float32); t[:,1:]=np.diff(idx,axis=1)!=0; d=cv2.blur(t,(max(9,w//5),max(5,h//22)),borderType=cv2.BORDER_REFLECT); m=(d>np.median(d,0)+.07)&(d>.13)
    r=np.zeros((h,w),bool); m=ndimage.binary_dilation(m,np.ones((3,5))); lab,q=ndimage.label(m)
    for i,sl in enumerate(ndimage.find_objects(lab),1):
        dy,dx=sl[0].stop-sl[0].start,sl[1].stop-sl[1].start
        if dy<h*.36 and w*.1<dx<w*.97 and sl[0].stop<h-2: r[sl]|=lab[sl]==i
    # trazos cortos en todas las direcciones: letras pegadas a una banda, que por color forman una sola mancha con ella
    base=int(np.argmax(np.bincount(idx.ravel()))); corto=np.zeros((h,w),bool)
    for j in np.unique(idx):
        if j==base: continue
        m=(idx==j).astype(np.uint8); largo=np.zeros((h,w),np.uint8)
        for g in LINEAS: largo|=cv2.morphologyEx(cv2.copyMakeBorder(m,9,9,9,9,cv2.BORDER_REPLICATE),cv2.MORPH_OPEN,g)[9:-9,9:-9]
        corto|=(m>0)&(largo==0)
    lab,q=ndimage.label(ndimage.binary_dilation(corto,np.ones((3,7))))
    for i,sl in enumerate(ndimage.find_objects(lab),1):
        dy,dx=sl[0].stop-sl[0].start,sl[1].stop-sl[1].start; z=(lab[sl]==i)&corto[sl]
        if h*.03<dy<h*.24 and w*.2<dx<w*.9 and z.sum()>25 and sl[0].stop<h-2: r[sl]|=z
    return r

def limpiar(idx,n,frente):
    """Máscara de lo que no es diseño: letras, escudos, marcas y componentes sueltas que no llegan a un borde ni ocupan media prenda.
    Devuelve (máscara de logos, máscara con además las esquirlas sueltas)."""
    h,w=idx.shape; logo=letras(idx); base=int(np.argmax(np.bincount(idx.ravel(),minlength=n))); suelto=np.zeros((h,w),bool)
    for j in range(n):
        m=(idx==j)&~logo
        if not m.any(): continue
        lab,q=ndimage.label(ndimage.binary_dilation(m,np.ones((3,3))) if j!=base else m,np.ones((3,3)))   # las casillas de un damero se tocan en diagonal: cuentan como una
        lab[~m]=0
        for i,sl in enumerate(ndimage.find_objects(lab,q),1):
            if not sl: continue
            z=lab[sl]==i; a=z.sum(); dy,dx=sl[0].stop-sl[0].start,sl[1].stop-sl[1].start; e=2; lado=sl[1].start<=e or sl[1].stop>=w-e
            borde=lado or sl[0].stop>=h-e or sl[0].start<=e; escudo=frente and sl[0].start>e and sl[0].stop<h*.24 and dx<w*.34 and dy<h*.2 and not lado
            if j==base:
                if not borde and a<h*w*.02: logo[sl]|=z
            elif escudo or (borde and not lado and dy<h*.1 and dx<w*.75 and a<dy*dx*.62): logo[sl]|=z
            elif (a<h*w*.0012) or (not borde and (max(dy/h,dx/w)<.55 or dy<h*.17)): suelto[sl]|=z
    return logo,suelto|logo

def rellenar(idx,fuera):
    """Completa lo sacado siguiendo la dirección del dibujo: a lo largo de los bastones o de las franjas."""
    if not fuera.any() or fuera.all(): return idx,None
    ok=~fuera; gx=(np.diff(idx,axis=1)!=0)&ok[:,1:]&ok[:,:-1]; gy=(np.diff(idx,axis=0)!=0)&ok[1:]&ok[:-1]; r=(gx.sum()+5)/(gy.sum()+5); esc=(.25,1.) if r>1.8 else (1.,.25) if r<.55 else (1.,1.)
    _,(iy,ix)=ndimage.distance_transform_edt(fuera,sampling=esc,return_indices=True); return idx[iy,ix],(iy,ix)

def mayoria(idx,n,k):
    return np.argmax(np.stack([cv2.blur((idx==j).astype(np.float32),(k,k),borderType=cv2.BORDER_REPLICATE) for j in range(n)]),0)

def poligonos(q,P,eps,minimo=.0018):
    h,w=q.shape; n=len(P); cuenta=np.bincount(q.ravel(),minlength=n); orden=np.argsort(-cuenta); out=[hexa(P[orden[0]])]; pts=figuras=0; z=4
    for j in orden[1:]:
        if cuenta[j]<w*h*.006: continue
        ps=[]; lab,m=ndimage.label(q==j)          # vecindad de 4: cada casilla de un damero es su propio cuadrado
        for i,sl in enumerate(ndimage.find_objects(lab),1):
            c0=(lab==i)
            if c0.sum()<w*h*minimo: continue
            m=np.kron(c0.astype(np.uint8),np.ones((z,z),np.uint8)); m=cv2.copyMakeBorder(m,z,z,z,z,cv2.BORDER_REPLICATE); cs,_=cv2.findContours(m,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE)
            for c in cs:
                if cv2.contourArea(c)<w*h*z*z*minimo: continue
                a=cv2.approxPolyDP(c,eps*z*.8,True).reshape(-1,2)
                if len(a)>2: ps.append([int(round(v)) for x,y in a for v in((x-z)/(w*z)*100,(y-z)/(h*z)*100)]); pts+=len(a); figuras+=1
        if ps: out.append([hexa(P[j]),*ps])
    return out,pts,figuras

def dibujo(rgb,k=4,unir=30,minimo=.02,tope=200,ancho=96,frente=False,estampa=False):
    """Región → polígonos. `tope` = máximo de puntos. Un estampado (esquirlas, ondas, degradé) se vuelve un camuflado de tonos medios, sin sus logos."""
    h=int(round(rgb.shape[0]*ancho/rgb.shape[1])); im0=cv2.resize(rgb,(ancho,h),interpolation=cv2.INTER_AREA).astype(np.float32); im=cv2.bilateralFilter(im0,5,28,3)
    P=paleta(im,k,unir,minimo); separar=lambda P:np.argmin(((im[:,:,None]-P[None,None])**2).sum(-1),2); idx=separar(P)
    for c in range(len(P)-1,-1,-1):             # un tono a mitad de camino entre otros dos y sin zonas llenas es el borde desenfocado entre ellos
        if len(P)<3: break
        otros=[p for i,p in enumerate(P) if i!=c]; m=idx==c; medio=min(np.linalg.norm(np.cross(b-a,P[c]-a))/max(1,np.linalg.norm(b-a)) if 0<(P[c]-a)@(b-a)<(b-a)@(b-a) else 999 for x,a in enumerate(otros) for b in otros[x+1:])
        if medio<22 and ndimage.binary_opening(m,np.ones((5,5))).sum()<m.sum()*.3: P=np.array(otros); idx=separar(P)
    n=len(P); logo=np.zeros(idx.shape,bool)
    if n>1:
        for j in range(n):                      # el píxel mezclado del borde entre dos colores no es un tercer color
            m=idx==j; fino=m&~ndimage.binary_opening(m,np.ones((3,3)))
            if fino.sum()>m.sum()*.75 and m.sum()<ancho*h*.03: r=mayoria(np.where(m,-1,idx),n,3); idx=np.where(fino,r,idx)
        logo,todo=limpiar(idx,n,frente); perdido=(todo&~logo).mean(); q,_=rellenar(idx,todo)
        damero=not estampa and min((np.diff(q,axis=1)!=0).mean(),(np.diff(q,axis=0)!=0).mean())>.06
        if not(estampa and perdido>.012):
            for suave,eps in((0,1.),(0,1.6),(3,1.3)):
                out,pts,fig=poligonos(mayoria(q,n,suave) if suave else q,P,eps)
                if pts<=tope or (pts<=tope*4 and pts<fig*8) or (damero and pts<520): return out
    elif not estampa: return [hexa(P[0])]
    # estampado: fuera los logos, y después tonos medios en planos grandes
    _,o=rellenar(idx,ndimage.binary_dilation(logo,np.ones((3,3))))
    if o: im0=im0[o]
    im=cv2.GaussianBlur(im0,(0,0),2.6*ancho/96); m=im.mean((0,1)); im=m+(im-m)*1.45; P=paleta(im,4,13,.03); q=np.argmin(((im[:,:,None]-P[None,None])**2).sum(-1),2)
    for suave,eps in((5,1.7),(7,2.4),(11,3.2)):
        out,pts,_=poligonos(mayoria(q,len(P),suave),P,eps,.004)
        if pts<=tope: break
    return out

def corte(img,z,espejo=False):
    x0,y0,x1,y1=ZONA[z]
    if espejo: x0,x1=512-x1,512-x0
    return np.ascontiguousarray(img[y0:y1,x0:x1])

def franjas(img):
    """Medias: franjas horizontales de arriba hacia abajo, sin el escudo ni la marca."""
    r=corte(img,'s').astype(np.float32); r=cv2.resize(r,(40,60),interpolation=cv2.INTER_AREA); P=paleta(r,4,34,.03); idx=np.argmin(((r[:,:,None]-P[None,None])**2).sum(-1),2)
    fila=[int(np.argmax(np.bincount(f,minlength=len(P)))) for f in idx]; out=[]
    for i,j in enumerate(fila):
        if out and out[-1][1]==j: out[-1][0]=i+1
        else: out.append([i+1,j])
    fin=[]; ini=0
    for hasta,j in out:                         # una franja de menos de dos filas es ruido
        if hasta-ini<2 and fin: fin[-1][0]=hasta
        elif fin and fin[-1][1]==j: fin[-1][0]=hasta
        else: fin.append([hasta,j])
        ini=hasta
    if len(fin)>7: j=int(np.bincount(fila).argmax()); fin=[fin[0],[60,j]] if fin[0][1]!=j else [[60,j]]
    return [[int(round(a/60*100)),hexa(P[j])] for a,j in fin]

def cuello(img):
    r=corte(img,'c').astype(np.float32); cs=colores(r.reshape(-1,3),4,40); out=[hexa(cs[0][0])]
    if len(cs)>1 and cs[1][1]>.16: out.append(hexa(cs[1][0]))
    return out

def uniforme(tid,slot,origen=ORIGEN):
    """Prendas de un equipo ('home', 'away' o 'gk'), o None si no hay textura."""
    f=Path(origen)/f'u{int(tid):04d}{SLOTS[slot]}.ftex'
    if not f.exists(): return None
    img=np.asarray(read_ftex(f,1).convert('RGB').resize((512,512),Image.LANCZOS)); G=slot=='gk'; T=dict(tope=170,estampa=G,unir=26 if G else 30)
    manga=np.rot90(corte(img,'m'),1)            # hombro arriba, puño abajo
    ante=np.rot90(corte(img,'n'),1); p=np.rot90(corte(img,'p'),1); p=p[:,:p.shape[1]//2][:,::-1]     # mitad trasera: de la costura exterior a la interior
    return dict(b=dibujo(np.ascontiguousarray(np.rot90(corte(img,'b'),2)),**T),f=dibujo(corte(img,'f'),frente=True,**T),m=dibujo(np.ascontiguousarray(manga),k=3,tope=110,ancho=72,minimo=.03,estampa=G),
        n=dibujo(np.ascontiguousarray(ante),k=3,tope=24,ancho=48,minimo=.06),p=dibujo(np.ascontiguousarray(p),k=3,tope=36,ancho=48,minimo=.03),c=cuello(img),s=franjas(img))

if __name__=='__main__':
    for x in sys.argv[1].split(','):
        k=uniforme(*x.split('-')); print(x,len(json.dumps(k,separators=(',',':'))),{a:(len(v),v[0]) for a,v in k.items()},k['s'],k['c'])
