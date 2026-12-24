"""
Shootout Cup · personajes poligonales 2D: cabezas y camisetas de facetas.

  Cabeza: una malla FIJA de triángulos, igual para todos, pintada con los colores de cada jugador y una única luz
  desde arriba a la izquierda. Combina tres fuentes, que terminan siempre en el mismo formato:
    1. la miniface (img/players/): ojos, nariz y boca con YuNet (licencia MIT), pelo y piel separados con GrabCut;
    2. la cara escaneada, si tiene (penales_escaneos.py): medidas de frente, tono de piel sin la luz del estudio y nuca real;
    3. los datos del editor (piel, barba, tipo y largo de pelo): deciden cuando la foto es dudosa.
  La nuca de quien no está escaneado se toma del escaneado de peinado más parecido, con su propio color de pelo.
  Uniforme: la textura real de cada prenda se convierte en polígonos (penales_uniformes.py).

Salida:  assets/penales/poligonal/<equipo>.json  {v, h: {jugador: cabeza}, k: {home, away, gk}}   (sólo se baja la de los
         dos equipos del partido) y js/shootout-cup/render/poligonal/malla.js (topología; no editar a mano).
Quien no tiene miniface no aparece: el juego arma su cabeza con los datos de apariencia (poligonal/datos.js).

  python Herramientas/Generadores/penales_poligonal.py [--equipos 50,173] [--calibrar] [--sin-escaneos] [--solo-uniformes] [--modelo RUTA/yunet.onnx]
Modelo: https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet (no se guarda en el repositorio).
"""
from __future__ import annotations
import argparse,json,os,sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import cv2
import numpy as np
from PIL import Image
from scipy.spatial import Delaunay
sys.path.insert(0,str(Path(__file__).resolve().parent))
import penales_escaneos as escaneos
import penales_uniformes as uniformes

RAIZ=Path(__file__).resolve().parents[2]; SALIDA=Path(os.environ.get('LAQP_SALIDA_CABEZAS') or RAIZ/'assets/penales/poligonal'); MODELO='D:/Agustín/Temporales/modelos/yunet.onnx'
# Retratos con los que se fijó la topología: no cambiar sin regenerar todos los equipos.
REFERENCIA='7511 60527 110718 40352 4522 101076 44383 117047 116575 111116 118381 113911 57749 115336 115043 108279'.split()
_det=None
cv2.setNumThreads(1)                       # el paralelismo es por proceso
def det():
    global _det
    if _det is None: _det=cv2.FaceDetectorYN.create('onnx',np.fromfile(MODELO,np.uint8),np.zeros(0,np.uint8),(384,384),0.4)
    return _det
S=384
def ruta(pid): return next((RAIZ/f for f in(f'img/players/player_{pid}.webp',f'img/players/{pid}.webp') if (RAIZ/f).exists()),None)
def abrir(pid):
    f=ruta(pid); return Image.open(f).convert('RGBA') if f else None
def analizar(im):
    im=im.resize((S,S),Image.LANCZOS); a=np.array(im); rgb=a[...,:3].astype(np.float32); al=a[...,3]
    m=(al/255.)[...,None]; comp=(rgb*m+128*(1-m)).astype(np.uint8); bgr=comp[...,::-1].copy()
    _,f=det().detect(bgr)
    if f is None or not len(f): return None
    f=f[np.argmax(f[:,2]*f[:,3]*f[:,14])]
    p=f[4:14].reshape(5,2)   # ojo der (izq imagen), ojo izq, nariz, boca der, boca izq
    e0,e1,n,b0,b1=p
    ang=np.arctan2(e1[1]-e0[1],e1[0]-e0[0]); 
    if abs(ang)>.5: ang=0
    ce=(e0+e1)/2; cb=(b0+b1)/2; D=np.linalg.norm(cb-ce)
    # imagen normalizada: D=72 px, origen en (200,190), 400x460
    K=72/D; c,s=np.cos(-ang)*K,np.sin(-ang)*K; O=(200,200)
    M=np.array([[c,-s,O[0]-c*ce[0]+s*ce[1]],[s,c,O[1]-s*ce[0]-c*ce[1]]],np.float32)
    im2=cv2.warpAffine(np.dstack([comp[...,:3],al]),M,(400,420),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    out_of=cv2.warpAffine(np.full((S,S),255,np.uint8),M,(400,420))
    T=lambda q:((M@np.array([q[0],q[1],1.]))-np.array(O))/72
    box=[T((f[0],f[1])),T((f[0]+f[2],f[1]+f[3]))]
    return dict(img=im2[...,:3],al=np.where(out_of>0,im2[...,3],0),lm=[T(q) for q in p],chin=box[1][1],top=box[0][1],conf=float(f[14]))
O=np.array([200,200.])
px=lambda q:(np.asarray(q)*72+O)
def muestra(img,al,poly,excl=None,q=50):
    x0,y0=np.floor(poly.min(0)).astype(int); x1,y1=np.ceil(poly.max(0)).astype(int)+1
    x0,y0=max(0,x0),max(0,y0); x1,y1=min(400,x1),min(420,y1)
    if x1<=x0 or y1<=y0: return None
    m=np.zeros((y1-y0,x1-x0),np.uint8); cv2.fillPoly(m,[np.round((poly-[x0,y0])).astype(np.int32)],255)
    sel=(m>0)&(al[y0:y1,x0:x1]>200)
    if excl is not None:
        s2=sel&~excl[y0:y1,x0:x1]
        if s2.sum()>6: sel=s2
    v=img[y0:y1,x0:x1][sel]
    if len(v)<4: return None
    lum=v.mean(1); lo,hi=np.percentile(lum,[15,85]); w=v[(lum>=lo)&(lum<=hi)]
    return (w if len(w) else v).mean(0)
def analizar_escaneo(pid):
    """Vista de frente de la cara escaneada, en las mismas unidades que una miniface y con la máscara de pelo exacta."""
    f=escaneos.CACHE/f'{pid}.npz'
    if not f.exists(): return None
    z=np.load(f); img=z['f'].copy(); et=z['ef']; e0,e1=z['ojos'].astype(float); S0=escaneos.LADO; vis=img.copy(); vis[et==0]=128
    for e in(e0,e1): cv2.ellipse(vis,tuple(np.round(e).astype(int).tolist()),(9,4),0,0,360,(225,220,215),-1); cv2.circle(vis,tuple(np.round(e).astype(int).tolist()),4,(45,30,25),-1)
    _,r=det().detect(vis[...,::-1].copy())
    if r is None or not len(r): return None
    r=r[np.argmax(r[:,2]*r[:,3]*r[:,14])]; p=r[4:14].reshape(5,2).astype(float); p[0],p[1]=e0,e1
    ce=(e0+e1)/2; cb=(p[3]+p[4])/2; D=np.linalg.norm(cb-ce)
    if not 45<D<95: return None
    K=72/D; M=np.array([[K,0,200-K*ce[0]],[0,K,200-K*ce[1]]],np.float32); Mb=np.array([[K,0,200-K*(S0-ce[0])],[0,K,200-K*ce[1]]],np.float32)
    w=lambda a,m,i=cv2.INTER_LINEAR:cv2.warpAffine(a,m,(400,420),flags=i); T=lambda q:((M@np.array([q[0],q[1],1.]))-np.array([200,200]))/72
    im2=w(vis,M); al=(w((et>0).astype(np.uint8)*255,M)>128).astype(np.uint8)*255; Y=(np.mgrid[0:420,0:400][0]-200)/72.
    menton=float(np.clip(T((r[0],r[1]+r[3]))[1],1.5,1.95)); al[Y>menton+.75]=0
    return dict(img=im2,al=al,lm=[T(q) for q in p],chin=menton,top=T((r[0],r[1]))[1],conf=1.,mascara=w((et==2).astype(np.uint8)*255,M)>110,
        atras=(w(z['b'],Mb),w((z['eb']>0).astype(np.uint8)*255,Mb)>128,w((z['eb']==2).astype(np.uint8)*255,Mb)>110))
ARC=[172,155,138,120,103,90,77,60,42,25,8]          # grados, izquierda → derecha
FIL=[1.95,1.45,.95,.45]                                  # filas para pelo largo (unidades D)
def construir(d):
    img,al=d['img'],d['al']; e0,e1,n,b0,b1=d['lm']; nx=n[0]
    lab=cv2.cvtColor(img,cv2.COLOR_RGB2LAB).astype(np.float32)
    chin=np.clip(d['chin'],1.5,1.95)
    # borde de la silueta por fila
    def borde(y,lado,mask):
        r=int(round(y*72+200)); 
        if not 0<=r<420: return 0
        xs=np.where(mask[r]>0)[0]
        if not len(xs): return 0
        return ((xs.min() if lado<0 else xs.max())-200)/72
    A=(al>128).astype(np.uint8)
    # piel y pelo: semillas y grabCut
    def parche(cx,cy,r=.13):
        x,y=px((cx,cy)).astype(int); k=int(r*72); return lab[max(0,y-k):y+k,max(0,x-k):x+k].reshape(-1,3)
    piel=np.concatenate([parche(e0[0]*.9,.42),parche(e1[0]*.9,.42),parche(nx*.6,.3,.09)])
    sk=np.median(piel,0)
    gm=np.full((420,400),cv2.GC_BGD,np.uint8)
    yy,xx=np.mgrid[0:420,0:400]; X=(xx-200)/72.; Y=(yy-200)/72.
    dist=np.linalg.norm((lab-sk)*np.array([.6,1.3,1.3]),axis=2)
    er=cv2.erode(A,np.ones((5,5)),iterations=1)
    tope=np.argmax(A,axis=0); prof=(yy-tope[None,:])/72.
    cand=(A>0)&(Y<2.2)
    gm[cand]=cv2.GC_PR_BGD
    alto=(A>0)&(Y<-.5)&(prof<.35)
    gm[alto&(dist>14)]=cv2.GC_PR_FGD
    gm[(A>0)&(Y<-.75)&(prof<.16)&(prof>.03)&(dist>20)]=cv2.GC_FGD
    gm[(A>0)&(Y<0)&(dist>45)&(np.abs(X)>.95)]=cv2.GC_PR_FGD
    cara=((X/.78)**2+((Y-.55)/.92)**2<1)
    gm[cara&(A>0)]=cv2.GC_BGD
    gm[(Y>chin)&(np.abs(X)<.75)&(A>0)]=cv2.GC_BGD
    hay=((gm==cv2.GC_FGD).sum())
    pelo=np.zeros((420,400),bool)
    fc=d.get('cache_pelo')                      # la separación es lo más lento: se guarda por foto y se reutiliza
    if fc and fc.exists(): pelo=np.unpackbits(np.fromfile(fc,np.uint8))[:420*400].reshape(420,400)>0
    elif hay>120 and d.get('mascara') is None:
        g=gm.copy(); 
        try:
            cv2.grabCut(d.get('foto',img)[...,::-1].copy(),g,None,np.zeros((1,65)),np.zeros((1,65)),4,cv2.GC_INIT_WITH_MASK); pelo=(g==1)|(g==3)
        except cv2.error: pelo=gm==cv2.GC_FGD
        if fc: np.packbits(pelo).tofile(fc)
    if pelo.any():
        pelo&=(A>0); pelo=cv2.medianBlur(pelo.astype(np.uint8)*255,7)>0
        # sólo el pelo conectado con la parte de arriba
        nl,lb=cv2.connectedComponents(pelo.astype(np.uint8)); 
        if nl>1:
            sup=np.bincount(lb[(Y<-.6)&pelo],minlength=nl); sup[0]=0; pelo=np.isin(lb,np.where(sup>40)[0])&pelo
    if d.get('mascara') is not None:         # escaneo: máscara exacta más el pelo rapado, que va pintado sobre la piel
        zona=(A>0)&(Y<np.where(np.abs(X)>.78,.35,-.42)); pelo=(d['mascara']&((Y<-.1)|(np.abs(X)>.8)))|(zona&(dist>30)); pelo=cv2.medianBlur(pelo.astype(np.uint8)*255,9)>0
    # ropa: debajo del mentón, distinta de piel → cortar pelo largo por parecido de color
    if pelo.any():
        hc=np.median(lab[pelo&(Y<-.4)],0) if (pelo&(Y<-.4)).any() else sk
        dh=np.linalg.norm((lab-hc)*np.array([.5,1.2,1.2]),axis=2); pelo&=~((Y>.9)&(dh>30))
        if d.get('ap',{}).get('hl',0)>=3 or d.get('ap',{}).get('hs') in('dreads','braids'):   # melena o rastas: mechones al costado del cuello que el recorte dejó afuera
            m=pelo|((A>0)&(np.abs(X)>.78)&(Y>-.2)&(Y<1.8)&(dh<24)&(dist>16)); m=cv2.morphologyEx(m.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((5,5),np.uint8)); k,lb=cv2.connectedComponents(m)
            v=np.bincount(lb[pelo&(Y<-.4)],minlength=k); v[0]=0; pelo=(np.isin(lb,np.where(v>60)[0]))&(m>0)
    # contorno superior por ángulo
    C=np.array([0,.0]); out=[];lin=[]
    def rayo(g,mask,desde=0,hasta=3.2,ultimo=True):
        t=np.arange(desde,hasta,.012); q=C+np.c_[np.cos(np.radians(g))*t,-np.sin(np.radians(g))*t]; u=np.round(q*72+O).astype(int)
        ok=(u[:,0]>=0)&(u[:,0]<400)&(u[:,1]>=0)&(u[:,1]<420); v=np.zeros(len(t),bool); v[ok]=mask[u[ok,1],u[ok,0]]>0
        return t,v
    for g in ARC:
        t,v=rayo(g,A); i=np.where(v)[0]; ro=t[i.max()] if len(i) else 1.4
        t,h=rayo(g,pelo.astype(np.uint8)); hh=np.where(h&(t>.45)&(t<=ro))[0]
        if len(hh)>3:
            # primera racha de pelo de al menos 5 muestras
            ri=ro
            for k in hh:
                if h[k:k+6].all(): ri=t[k];break
        else: ri=ro
        out.append(ro); lin.append(min(ri,ro))
    out=np.array(out); lin=np.array(lin)
    # suavizado leve de la línea de nacimiento
    l2=lin.copy()
    for i in range(1,len(lin)-1): l2[i]=np.median(lin[i-1:i+2])*.5+lin[i]*.5
    lin=np.minimum(l2,out)
    calvo=np.mean(out[2:9]-lin[2:9])<.06
    # ancho de cara: a la altura de la boca (sin pelo)
    noP=(A>0)&~pelo
    def ancho(y,lado):
        w=[abs(borde(yy_,lado,noP.astype(np.uint8))) for yy_ in(y-.05,y,y+.05)]; return float(np.median(w))
    wb=[np.clip(ancho(.95,-1),.72,1.12),np.clip(ancho(.95,1),.72,1.12)]
    # orejas: saliente entre los ojos y la nariz
    oreja=[]
    for k,l in((0,-1),(1,1)):
        w=np.median([abs(borde(y,l,A)) for y in(.0,.1,.2,.3)]); wp=np.median([abs(borde(y,l,noP.astype(np.uint8))) for y in(.0,.1,.2,.3)])
        oreja.append(float(np.clip(wp,0,1.5)) if w-wp<.12 else 0.)
    largo=[]
    for k,l in((0,-1),(1,1)):
        fila=[]
        for y in FIL:
            w=abs(borde(y,l,(pelo&(np.sign(X)==l)).astype(np.uint8))); fila.append(w if w>wb[k]+.1 else 0.)
        # continuidad de arriba hacia abajo
        if fila[3]==0: fila=[0,0,0,0]
        for i in(2,1,0):
            if fila[i+1]==0: fila[i]=0
        largo.append(fila)
    d.update(pelo=pelo,arc=out,lin=lin,wb=wb,chin=float(chin),oreja=oreja,largo=largo,calvo=bool(calvo),sk=sk)
    return d
NA=len(ARC)
pol=lambda g,r:np.array([np.cos(np.radians(g))*r,-np.sin(np.radians(g))*r])
# nombres de vértices: A* contorno del pelo, M* anillo medio, L* nacimiento del pelo, resto cara
NOM=[f'A{i}' for i in range(NA)]+[f'M{i}' for i in range(NA)]+[f'L{i}' for i in range(NA)]+['CkL','CkR','J1L','J1R','J2L','J2R','ChL','ChR','BiL','BiR','BpL','BpR','BoL','BoR','ElL','ElR','G','N','NlL','NlR','CbL','CbR','bL','bR','U','Lw','Cc','F']
IX={n:i for i,n in enumerate(NOM)}
def vertices(d):
    e0,e1,n,b0,b1=d['lm']; wb=d['wb']; ch=d['chin']; V={}
    for i,g in enumerate(ARC):
        ro,ri=d['arc'][i],d['lin'][i]
        V[f'A{i}']=pol(g,ro); V[f'L{i}']=pol(g,ri); V[f'M{i}']=pol(g+(4 if i%2 else -4),ri+(ro-ri)*(.62 if i%2 else .42))
    mx=(b0[0]+b1[0])/2; my=(b0[1]+b1[1])/2
    for k,l,s in((0,-1,'L'),(1,1,'R')):
        e=(e0,e1)[k]; b=(b0,b1)[k]; w=wb[k]
        V['Ck'+s]=np.array([l*w*1.0,.36]); V['J1'+s]=np.array([l*w*.92,.98]); V['J2'+s]=np.array([l*w*.6,ch-.22]); V['Ch'+s]=np.array([l*.23+mx*.4,ch])
        V['Bi'+s]=np.array([e[0]*.52+n[0]*.1,-.2]); V['Bp'+s]=np.array([e[0]*1.05,-.34]); V['Bo'+s]=np.array([e[0]+l*.36,-.18])
        V['El'+s]=np.array([e[0],.22]); V['Nl'+s]=np.array([n[0]*.8+l*.24,n[1]+.1]); V['Cb'+s]=np.array([e[0]+l*.2,.58]); V['b'+s]=np.array(b)
    V['G']=np.array([n[0]*.35,-.02]); V['N']=np.array(n); V['U']=np.array([mx,my-.12]); V['Lw']=np.array([mx,my+.17]); V['Cc']=np.array([mx*.7,(my+.17+ch)/2])
    V['F']=np.array([0,(-d['lin'][5]*.5-.34*.5)])
    # suaviza asimetrías de la foto en la cara (no en el pelo)
    for a in('Ck','J1','J2','Ch','Bi','Bp','Bo','El','Nl','Cb'):
        L,R=V[a+'L'],V[a+'R']; cx=(L[0]+R[0])/2*.5; w=(R[0]-L[0])/2; y=(L[1]+R[1])/2; V[a+'L']=np.array([cx-w,y]); V[a+'R']=np.array([cx+w,y])
    return np.array([V[n] for n in NOM])
ESP={i:IX[(f'{n[0]}{NA-1-int(n[1:])}' if n[0] in 'AML' and n[1:].isdigit() else n[:-1]+{'L':'R','R':'L'}[n[-1]] if n[-1] in 'LR' and len(n)>1 else n)] for i,n in enumerate(NOM)}
def espejo(m,T):
    m=(m+m[[ESP[i] for i in range(len(m))]]*[-1,1])/2; c=np.array([m[t].mean(0) for t in T]); q=c*[-1,1]; return [int(np.argmin(((c-z)**2).sum(1))) for z in q],c
LUZ=np.array([-.55,-.83])
def normalizar(C,med,esp,cen,kl,kc,sim,luz):
    '''C → simétrico, croma cercano a la mediana, luminancia comprimida y una luz única desde arriba a la izquierda.'''
    C=C*(1-sim)+C[esp]*sim; lab=cv2.cvtColor((C[None]/255).astype(np.float32),cv2.COLOR_RGB2LAB)[0]; ml=cv2.cvtColor((np.asarray(med)[None,None]/255).astype(np.float32),cv2.COLOR_RGB2LAB)[0,0]
    dl=lab[:,0]-ml[0]; dl=np.where(dl<-12,dl*1.0+0,dl*kl); lab[:,0]=ml[0]+dl; lab[:,1:]=ml[1:]+(lab[:,1:]-ml[1:])*kc
    jit=np.array([((i*37)%11-5)/5 for i in range(len(C))])
    lab[:,0]+=luz*((cen-cen.mean(0))@LUZ)+jit*2.0
    lab[:,0]=np.clip(lab[:,0],3,97); return cv2.cvtColor(lab[None].astype(np.float32),cv2.COLOR_LAB2RGB)[0]*255
def topologia(muestras):
    m=np.mean(muestras,0); cara=[IX[n] for n in NOM if n[0] not in'AM']
    per=[IX[n] for n in [f'L{i}' for i in range(NA)]+['CkR','J1R','J2R','ChR','ChL','J2L','J1L','CkL']]
    # separa el nacimiento para que la triangulación media no degenere
    T=Delaunay(m[cara]).simplices; per2=(m[per]*72+O).astype(np.float32).reshape(-1,1,2); tris=[]
    for t in T:
        idx=[cara[i] for i in t]; c=m[idx].mean(0)*72+O
        if cv2.pointPolygonTest(per2,(float(c[0]),float(c[1])),True)>.5: tris.append(idx)
    pel=[]
    for i in range(NA-1):
        for a,b in(('L','M'),('M','A')):
            p,q,r,s=IX[f'{a}{i}'],IX[f'{a}{i+1}'],IX[f'{b}{i}'],IX[f'{b}{i+1}']
            pel+=[[p,q,r],[q,s,r]] if (i+(a=='M'))%2 else [[p,q,s],[p,s,r]]
    return tris,pel
def color(d,V,tris,pel):
    img,al=d['img'],d['al']; e0,e1,n,b0,b1=d['lm']
    yy,xx=np.mgrid[0:420,0:400]; X=(xx-200)/72.; Y=(yy-200)/72.; ojos=np.zeros((420,400),bool)
    for e in(e0,e1): ojos|=((X-e[0])/.3)**2+((Y-e[1])/.15)**2<1; ojos|=(np.abs(X-e[0])<.42)&(np.abs(Y+.27)<.13)
    mx,my=(b0+b1)/2; hw=abs(b1[0]-b0[0])/2; boca=((X-mx)/(hw+.06))**2+((Y-my-.02)/.17)**2<1
    ex=ojos|boca|d['pelo']; base=np.array([185,140,115.]); 
    q=muestra(img,al,px(np.array([[-.6,.3],[.6,.3],[.4,.75],[-.4,.75]])),ex); piel=q if q is not None else base
    def lote(ts,excl,ref):
        C=[]
        for t in ts:
            c=muestra(img,al,px(V[t]),excl); C.append(c if c is not None else np.full(3,np.nan))
        C=np.array(C); med=np.nanmedian(C,0) if np.isfinite(C).any() else ref
        C=np.where(np.isfinite(C),C,med); return C,med
    cara,mc=lote(tris,ex,piel); img=d.get('img_pelo',img); cp,mp=lote(pel,~d['pelo'],piel*.5)
    return cara,cp,piel,mp
def ceja(d,k):
    img,al=d['img'],d['al']; e=d['lm'][k]; l=(-1,1)[k]; L=img.mean(2); r=[]
    for dx in(-.28,-.1,.1,.28):
        x=e[0]+dx; a,b=px((x,-.52)).astype(int),px((x,-.13)).astype(int); col=L[a[1]:b[1],max(0,a[0]-2):a[0]+3].mean(1)
        if len(col)<5: return None
        base=np.percentile(col,80); w=np.clip(base-col-6,0,None)
        if w.sum()<30: r.append((-.28,.05)); continue
        t=np.arange(len(col))/72-.52; c=(w*t).sum()/w.sum(); r.append((c,np.clip(np.sqrt((w*(t-c)**2).sum()/w.sum())*1.5,.03,.085)))
    x0,y0=px((e[0]-.3,-.5)).astype(int); x1,y1=px((e[0]+.3,-.12)).astype(int); z=img[y0:y1,x0:x1].reshape(-1,3); z=z[z.mean(1)<=np.percentile(z.mean(1),15)]
    # forma creíble: pendiente suave y grosor parejo
    cs=np.array([c for c,_ in r]); cs=np.clip(cs,-.42,-.17); li=np.polyval(np.polyfit([0,1,2,3],cs,1),[0,1,2,3]); arco=np.array([.02,-.02,-.02,.025]); cs=li*.75+cs*.25+arco; w=float(np.clip(np.median([w for _,w in r]),.045,.08)); f=[1.05,1.1,.9,.45] if l>0 else [.45,.9,1.1,1.05]
    r=[(c,w*k_) for c,k_ in zip(cs,f)]
    return dict(p=[[round(float(e[0]+dx),3),round(float(c),3),round(float(w),3)] for dx,(c,w) in zip((-.28,-.1,.1,.28),r)],c=z.mean(0))
def cejas(d):
    """Las dos cejas, casi simétricas: la foto de costado no las deja torcidas."""
    ce=[ceja(d,k) for k in(0,1)]
    if not all(ce): return None
    L,R=(np.array(c['p']) for c in ce); s=R[::-1]*[-1,1,1]; my=(L[:,1:]+s[:,1:])/2; L[:,1:]=L[:,1:]*.2+my*.8; R[:,1:]=(R[::-1][:,1:]*.2+my*.8)[::-1]; c=(ce[0]['c']+ce[1]['c'])/2
    return [dict(p=L.tolist(),c=c),dict(p=R.tolist(),c=c)]
ZONAS_BARBA=('bigote','menton','mandibula','patilla')
def barba(d,piel,pelo):
    """Densidad de barba por zona (0 a 1) y su color. Mide la foto; el editor de PES dice si hay que esperarla."""
    img=d['img']; al=d['al']; lab=cv2.cvtColor((img/255.).astype(np.float32),cv2.COLOR_RGB2LAB); e0,e1,n,b0,b1=d['lm']; mx,my=(b0+b1)/2; ch=d['chin']; w=d['wb']; ap=d.get('ap') or {}
    q=lambda *r:px(np.array(r)); esp_=lambda r,l:[[l*x,y] for x,y in r]
    ref=[muestra(lab*1.,al,q(*esp_([[.3,.4],[.62,.38],[.6,.72],[.34,.72]],l)),d['pelo']) for l in(-1,1)]; ref=[r for r in ref if r is not None]
    if not ref: return None
    Lr=float(np.mean([r[0] for r in ref])); W=(w[0]+w[1])/2
    Z=dict(bigote=[q([mx-.26,my-.13],[n[0]-.14,n[1]+.17],[n[0]+.14,n[1]+.17],[mx+.26,my-.13])],menton=[q([mx-.28,my+.36],[mx+.28,my+.36],[.24+mx*.4,ch+.02],[-.24+mx*.4,ch+.02])],
        mandibula=[q(*esp_([[.52,1.14],[W*.84,1.],[W*.68,ch-.36],[.42,ch-.08]],l)) for l in(-1,1)],patilla=[q(*esp_([[W*.76,.42],[W*.93,.4],[W*.9,.85],[W*.74,.88]],l)) for l in(-1,1)])
    v={}; osc=[]
    for k,ps in Z.items():
        c=[]
        for p in ps:
            m=np.zeros(al.shape,np.uint8); cv2.fillPoly(m,[np.round(p).astype(np.int32)],255); t=img[(m>0)&(al>200)]
            if (m>0).sum()>20 and len(t)>20: c.append(float(np.percentile(lab[...,0][(m>0)&(al>200)],38)))
            if len(t)>20: osc.append(t[t.mean(1)<=np.percentile(t.mean(1),25)].mean(0))
        v[k]=Lr-(max(c) if len(c)>1 and max(c)-min(c)<14 else float(np.mean(c))) if c else 0.
    fondo=dict(bigote=3.,menton=5.,mandibula=6.,patilla=5.); hay=ap.get('beard','none')!='none' or ap.get('must',0); rango=max(16.,Lr-22.); piso=.12 if hay else .5; r={}
    for k in ZONAS_BARBA: x=(v[k]-fondo[k])/rango; r[k]=float(np.clip(x*1.5,0,.92)) if x>piso else 0.
    if os.environ.get('VER_BARBA'): print({k:round(x,1) for k,x in v.items()},round(Lr,1),piso)
    if v['menton']<9 and not hay: r['mandibula']=0.                             # mandíbula oscura con mentón limpio: es sombra o pelo
    if r['mandibula']>.25: r['menton']=max(r['menton'],r['mandibula']*.9)       # barba llena: el mentón nunca queda más pelado que la mandíbula
    if not r['mandibula']: r['patilla']=0.
    if not any(r.values()): return None
    c=np.mean(osc,0) if osc else pelo; return [r[k] for k in ZONAS_BARBA],c*.6+np.asarray(pelo)*.4
def boca(d):
    img=d['img']; b0,b1=d['lm'][3:]; x0,x1=px(b0)[0],px(b1)[0]; my=px((b0+b1)/2)[1]
    z=img[int(my-9):int(my+12),int(x0+5):int(x1-4)].reshape(-1,3).astype(float); 
    sat=z.max(1)-z.min(1); lum=z.mean(1); piel=np.median(lum)
    d1=(lum>max(115,np.percentile(lum,40)))&(sat<62); dientes=float(d1.mean())
    lab=z[~d1] if (~d1).sum()>10 else z; rojo=lab[lab[:,0]-lab[:,1]>=np.percentile(lab[:,0]-lab[:,1],50)]
    return dict(d=dientes,c=rojo.mean(0),o=z[lum<=np.percentile(lum,10)].mean(0))
ESPT={}
hexa=lambda c:'%02x%02x%02x'%tuple(int(np.clip(round(float(v)),0,255)) for v in c)
# ── Tono de piel: la luz roja, azul o amarilla de la foto se corrige hacia los tonos medidos en las caras escaneadas ──
PIELES=None
def tono_real(piel,ap):
    """Corrimiento Lab que lleva el tono de la foto a la franja de pieles reales de esa claridad."""
    lab=cv2.cvtColor((np.asarray(piel,np.float32)[None,None]/255),cv2.COLOR_RGB2LAB)[0,0]
    if not PIELES: return np.zeros(3)
    L=float(np.clip(lab[0],*PIELES['rango'])); obj=np.array([np.polyval(PIELES['a'],L),np.polyval(PIELES['b'],L)]); dif=obj-lab[1:]; lim=np.array(PIELES['banda']); exc=np.sign(dif)*np.maximum(np.abs(dif)-lim,0)
    ref=PIELES['claridad'].get((ap or {}).get('skin'),L); dl=ref-lab[0]; dl=np.sign(dl)*max(abs(dl)-9,0)*.6
    return np.array([dl,exc[0],exc[1]])
def a_plena_luz(d,c):
    """Cuánto más clara es la piel iluminada (frente, pómulos, mentón) que la mejilla, donde suele caer la sombra: así se percibe el tono."""
    lab=cv2.cvtColor((d['img']/255.).astype(np.float32),cv2.COLOR_RGB2LAB); m=cv2.cvtColor((np.asarray(c,np.float32)[None,None]/255),cv2.COLOR_RGB2LAB)[0,0]
    yy,xx=np.mgrid[0:420,0:400]; X=(xx-200)/72.; Y=(yy-200)/72.; z=((X/.74)**2+((Y-.4)/1.)**2<1)&(d['al']>200)&(np.hypot(lab[...,1]-m[1],lab[...,2]-m[2])<13)&(lab[...,0]>m[0]-8)
    return float(np.clip(np.percentile(lab[...,0][z],72)-m[0],0,12)) if z.sum()>400 else 0.
def de_frente(V):
    """Foto de costado: cara de la malla media y, del jugador, el volumen del peinado (promedio de los dos lados)."""
    mm=TOPO[2]; V=(V+V[[ESP[i] for i in range(len(V))]]*[-1,1])/2; k=np.array([.45 if n[0] in 'AML' and n[1:].isdigit() else .1 for n in NOM])[:,None]; return V*k+mm*(1-k)
def corregir(img,dlab):
    if np.abs(dlab).max()<.8: return img
    lab=cv2.cvtColor((img/255.).astype(np.float32),cv2.COLOR_RGB2LAB); k=np.clip(lab[...,0]/45.,0,1); lab[...,0]+=dlab[0]*k; lab[...,1]+=dlab[1]*k; lab[...,2]+=dlab[2]*k; lab[...,0]=np.clip(lab[...,0],0,100); return np.clip(cv2.cvtColor(lab,cv2.COLOR_LAB2RGB)*255,0,255).astype(np.uint8)
# ── Nuca: anillo de 16 puntos (contorno de arriba + 5 de abajo) y 48 facetas, siempre las mismas ──
NUCAX=(1.,.66,.06,-.62,-1.)
def malla_nuca(arc,bajo,w):
    ring=[pol(g,r)*[-1,1] for g,r in list(zip(ARC,arc))[::-1]]+[np.array([x*w,y]) for x,y in zip(NUCAX,bajo)]; cor=np.array([.06,min(-.45,ring[5][1]*.52)])
    inn=[cor+(p-cor)*(.6 if i%2 else .46)+[0,.03] for i,p in enumerate(ring)]; T=[]
    for i in range(len(ring)):
        j=(i+1)%len(ring); T+=[[ring[i],ring[j],inn[i]],[ring[j],inn[j],inn[i]],[inn[i],inn[j],cor]]
    return np.array(T)
def nuca(d,arc,w):
    """Largo del pelo en la nuca y, por faceta, cuánta piel se ve (degradé) y cuánto se aclara u oscurece."""
    img,al,pel=d['atras']; lab=cv2.cvtColor(img,cv2.COLOR_RGB2LAB).astype(np.float32); X=(np.mgrid[0:420,0:400][1]-200)/72.; Y=(np.mgrid[0:420,0:400][0]-200)/72.
    z=lab[(np.abs(X)<.3)&(Y>1.45)&(Y<1.75)&al&~pel]; z=z if len(z)>50 else lab[al&(Y>1.6)&(Y<2.)]; sk=np.median(z,0); hp=al&(Y<.1)&(Y>-1.2)&(np.abs(X)<.7); hc=np.median(lab[hp],0)
    eje=hc-sk; n=float(eje@eje)
    if n<120: return None                      # rapado al ras: no hay contraste con la piel
    f=np.clip(((lab-sk)@eje)/n,0,1.3); hay=cv2.medianBlur(((f>.4)&al&(Y<2.1)).astype(np.uint8)*255,7)>0; bajo=[]
    for x in NUCAX:
        c=int(round(x*w*.9*72+200)); col=hay[:,max(0,c-3):c+4].mean(1)>.5; r=np.where(col[128:])[0]; y=(r.max()+128-200)/72 if len(r) else .3
        # el pelo tiene que ser continuo desde la coronilla
        ini=np.where(~col[180:])[0]; y=min(y,(ini.min()+180-200)/72) if len(ini) and ini.min()>0 else y; bajo.append(float(np.clip(y,.12,1.95)))
    bajo[0]=bajo[4]=(bajo[0]+bajo[4])/2; bajo[1]=bajo[3]=(bajo[1]+bajo[3])/2; T=malla_nuca(arc,bajo,w); q=[]
    for t in T:
        c=muestra(img,al.astype(np.uint8)*255,px(t)); 
        if c is None: q.append((0.,0.)); continue
        l=cv2.cvtColor(np.round(c).clip(0,255).astype(np.uint8)[None,None],cv2.COLOR_RGB2LAB)[0,0].astype(float); k=float(np.clip(1-((l-sk)@eje)/n,-.4,1)); q.append((max(k,0.),float(np.clip(-min(k,0.),0,.4))))
    return dict(bajo=bajo,piel=[a for a,_ in q],luz=[b for _,b in q])
def codigo_nuca(n): return [*[int(round(v*100)) for v in n['bajo']],''.join(chr(97+int(round(np.clip(a,0,1)*20))) for a in n['piel']),''.join(chr(97+int(round(np.clip(b,0,.4)*50))) for b in n['luz'])]
def mechones(d,tono):
    """Rastas o trenzas que caen detrás de la oreja: el largo de cada costado, o None. Se ven en la foto aunque el recorte las separe del resto."""
    if any(f[3] for f in d['largo']): return None
    lab=cv2.cvtColor((d['img']/255.).astype(np.float32),cv2.COLOR_RGB2LAB); h,s=(cv2.cvtColor((np.asarray(c,np.float32)[None,None]/255),cv2.COLOR_RGB2LAB)[0,0] for c in tono)
    if h[0]>45 or s[0]-h[0]<10: return None
    yy,xx=np.mgrid[0:420,0:400]; X=(xx-200)/72.; Y=(yy-200)/72.; W=float(np.mean(d['wb'])); m=(d['al']>200)&(lab[...,0]<(h[0]+s[0])/2-2)&(np.hypot(lab[...,1]-h[1],lab[...,2]-h[2])<16); r=[]
    for l in(-1,1):
        z=m&(X*l>W*.86)&(Y>.45)&(Y<1.4); filas=z.sum(1)>=4; n=np.where(filas)[0]; r.append(round(float((n.max()-200)/72),2) if len(n)>34 else 0.)
    hs=(d.get('ap') or {}).get('hs') in('dreads','braids'); return r if (min(r)>0 or (hs and max(r)>0)) else None
def rasgos_pelo(d,ap):
    hs={'normal':0,'afro':1,'dreads':2,'braids':3}.get(ap.get('hs'),0); return [*(np.array(d['arc'])*2.2),*((np.array(d['arc'])-d['lin'])*2.),float(ap.get('hl',2))*.55,*[1.3*(hs==i) for i in range(4)],float(d['calvo'])*2]
def exportar(pid,d,tris,pel):
    V=vertices(d); cara,cp,piel,mp=color(d,V,tris,pel); ec,cc=ESPT['cara']; eh,ch_=ESPT['pelo']
    giro=(d['lm'][2][0])/max(.4,d['lm'][1][0]-d['lm'][0][0]); costado=abs(giro)>.2
    if costado:
        V=de_frente(V); x,y=.47,0.; ojos0=[d['lm'][0].copy(),d['lm'][1].copy()]
    Lp=cp.mean(1); lm=np.median(Lp); malo=(Lp>lm+max(45,lm*.6)); cp[malo]=mp
    s_=.5 if not costado else 1.; cara=normalizar(cara,piel,ec,cc,.55 if not costado else .2,.45,s_,7.5); cp=normalizar(cp,mp,eh,ch_,.9,.7,.3 if not costado else 1.,7)
    lar=[]
    for k,l in((0,-1),(1,1)):
        fila=[]
        for i,(y,w) in enumerate(zip(FIL,d['largo'][k])):
            if not w: fila.append(None); continue
            y1=y+.3; q=px(np.array([[l*w,y-.22],[l*d['wb'][k],y-.22],[l*d['wb'][k],y1],[l*w,y1]])); c=muestra(d.get('img_pelo',d['img']),d['al'],q,~d['pelo']); fila.append([round(float(w),2),hexa(c if c is not None else mp)])
        lar.append(fila)
    orej=[]
    for k,l in((0,-1),(1,1)):
        w=d['oreja'][k]
        if not w or w<d['wb'][k]+.03: orej.append(None); continue
        c=muestra(d['img'],d['al'],px(np.array([[l*d['wb'][k]*1.02,0],[l*w,.0],[l*w,.35],[l*d['wb'][k]*1.02,.4]])),d['pelo']); orej.append([round(w,2),hexa((c*.35+piel*.9*.65) if c is not None else piel*.85)])
    b=boca(d)
    pal,ci=paleta(cara,9); tx=''.join(chr(97+i) for i in ci)
    if not d['calvo']: p2,c2=paleta(cp,6); tx+=''.join(chr(97+len(pal)+i) for i in c2); pal=np.vstack([pal,p2])
    cen=lambda q:int(np.clip(round(float(q)*100),-999,999))
    r=dict(v=[cen(x) for x in V.reshape(-1)],p=''.join(hexa(c) for c in pal),t=tx,s=hexa(piel),h=hexa(mp if not d['calvo'] else piel*.8),e=[cen(v) for k in(0,1) for v in ([(-1,1)[k]*x,y] if costado else d['lm'][k])],
        b=[round(b['d'],2),hexa(b['c'])],o=[[cen(o[0]),o[1]] if o else 0 for o in orej])
    ce=cejas(d)
    if ce and costado:                       # las cejas acompañan a los ojos centrados
        for k in(0,1): ce[k]['p']=[[q[0]-ojos0[k][0]+(-1,1)[k]*x,[-.27,-.31,-.31,-.27][n],q[2]] for n,q in enumerate(ce[k]['p'])]
    if ce: r['c']=[[cen(v) for q in c['p'] for v in q]+[hexa(c['c'])] for c in ce]
    ba=barba(d,piel,mp if not d['calvo'] else piel*.4)
    if ba: r['m']=[*[int(round(v*100)) for v in ba[0]],hexa(ba[1])]
    me=mechones(d,(mp,piel)) if not d['calvo'] else None
    if me: r['d']=[int(v*100) for v in me]
    if d.get('nuca'): r['k']=codigo_nuca(d['nuca'])
    if any(f[3] for f in lar): r['l']=[[[cen(f[0]),f[1]] if f else 0 for f in fila] for fila in lar]
    return r
def paleta(C,k):
    """Reduce los colores de las facetas a k tonos: planos limpios y archivo chico."""
    C=np.asarray(C,np.float32); k=min(k,len(np.unique(C.round(),axis=0)))
    if k<2: return C[:1],[0]*len(C)
    cv2.setRNGSeed(7); _,l,c=cv2.kmeans(C,k,None,(3,30,.5),3,cv2.KMEANS_PP_CENTERS); return c,l.ravel().tolist()
def prendas(x):
    """(equipo, 'home'|'away'|'gk') → uniforme vectorizado desde la textura real; None si el parche no la tiene."""
    try: return uniformes.uniforme(*x)
    except Exception as e: print('  sin uniforme',x,type(e).__name__,e,file=sys.stderr); return None
TOPO=None
def arrancar(modelo,pieles,topo,espt):
    global PIELES,TOPO,MODELO
    MODELO=modelo; PIELES=pieles; TOPO=topo; ESPT.update(espt)       # la topología se calcula una sola vez
def preparar(modelo=None):
    global TOPO,MODELO
    if modelo: MODELO=modelo
    if TOPO is None:
        MV=[vertices(construir(analizar(abrir(p)))) for p in REFERENCIA]; mm=np.mean(MV,0); mm=(mm+mm[[ESP[i] for i in range(len(mm))]]*[-1,1])/2
        tris,pel=topologia([mm]); ESPT.update(cara=espejo(mm,tris),pelo=espejo(mm,pel)); TOPO=(tris,pel,mm)
    return TOPO
PIEL_JSON=RAIZ/'Herramientas/Recursos/Penales/pieles.json'
def _tono(x):
    """Tono medio de las mejillas (Lab) de la foto y del escaneo de un jugador."""
    pid,ap=x; r=[]
    for d in(analizar(abrir(pid)) if abrir(pid) else None,analizar_escaneo(pid)):
        c=d and muestra(d['img'],d['al'],px(np.array([[-.6,.3],[.6,.3],[.4,.75],[-.4,.75]])),None); r.append(None if c is None else cv2.cvtColor((np.asarray(c,np.float32)[None,None]/255),cv2.COLOR_RGB2LAB)[0,0].tolist())
    return ap.get('skin'),r[0],r[1]
def calibrar(jug,procesos):
    """Franja de pieles reales a partir de las fotos (lo común a todas) y corrimiento medio entre escaneo y foto."""
    con=[i for i in jug if (escaneos.CACHE/f'{i}.npz').exists()][::3][:220]; sin=[i for i in jug if i not in set(con)]; L=[(i,jug[i]) for i in con+sin[::max(1,len(sin)//450)]]
    with ProcessPoolExecutor(procesos,initializer=arrancar,initargs=(MODELO,None,TOPO,ESPT)) as ex: R=list(ex.map(_tono,L,chunksize=25))
    F=np.array([f for _,f,_ in R if f]); G=[(np.array(f)-e) for _,f,e in R if f and e]; ok=np.ones(len(F),bool)
    for _ in range(4):
        a,b=np.polyfit(F[ok,0],F[ok,1],2),np.polyfit(F[ok,0],F[ok,2],2); ra,rb=F[:,1]-np.polyval(a,F[:,0]),F[:,2]-np.polyval(b,F[:,0]); sa,sb=1.48*np.median(np.abs(ra)),1.48*np.median(np.abs(rb)); ok=(np.abs(ra)<2*sa)&(np.abs(rb)<2*sb)
    cl={}
    for s in{s for s,_,_ in R}:
        v=[f[0] for q,f,_ in R if q==s and f]
        if len(v)>=15: cl[s]=round(float(np.median(v)),1)
    d=dict(a=a.tolist(),b=b.tolist(),banda=[round(float(sa*.6),2),round(float(sb*.6),2)],rango=np.percentile(F[:,0],[1,99]).round(1).tolist(),claridad=cl,escaneo=np.median(G,0).round(2).tolist() if G else [0,0,0])
    PIEL_JSON.write_text(json.dumps(d,indent=1),encoding='utf-8',newline='\n'); return d
def cabeza(x):
    """x = (jugador, apariencia del editor, fuente del frente). Devuelve (parámetros, rasgos de pelo, nuca medida)."""
    pid,ap,frente=x
    try:
        topo=preparar()[:2]; im=abrir(pid); foto=im and analizar(im); esc=analizar_escaneo(pid)
        d=esc if (esc and (frente=='escaneo' or not foto)) else foto
        if not d: return None
        d['ap']=ap or {}
        if d is foto: f=ruta(pid); s=f.stat(); d['cache_pelo']=escaneos.CACHE/'pelo'/f'{pid}-{s.st_size:x}.bin'; d['foto']=d['img'].copy()
        if d is esc and PIELES: d['img']=corregir(d['img'],np.array(PIELES['escaneo']))
        c=muestra(d['img'],d['al'],px(np.array([[-.6,.3],[.6,.3],[.4,.75],[-.4,.75]])),None)
        if c is not None:                       # el pelo lleva sólo parte del corrimiento: el rubio con luz cálida no se vuelve rosado
            t=tono_real(c,ap); d['img_pelo']=corregir(d['img'],t*[1,.35,.35]); d['img']=corregir(d['img'],t+[a_plena_luz(d,c),0,0])
        construir(d); d['nuca']=nuca(esc,d['arc'],float(np.mean(d['wb']))) if esc else None
        return exportar(pid,d,*topo),rasgos_pelo(d,d['ap']),d['nuca']
    except Exception as e: print('  sin cabeza',pid,type(e).__name__,e,file=sys.stderr); return None
NUCAS=RAIZ/'Herramientas/Recursos/Penales/nucas.json'
def completar_nucas(C,guardar=False):
    """A quien no está escaneado le toca la nuca del escaneado de peinado más parecido (contorno, nacimiento, tipo y largo)."""
    red=lambda v:[round(float(x),2) for x in v]
    banco=[[red(C[i][1]),{k:red(v) for k,v in C[i][2].items()}] for i in C if C[i] and C[i][2]]
    if guardar and len(banco)>200: NUCAS.write_text(json.dumps(banco,separators=(',',':')),encoding='utf-8',newline='\n')
    elif NUCAS.exists(): banco=json.loads(NUCAS.read_text('utf-8'))
    if not banco: return
    B=np.array([b[0] for b in banco])
    for i,c in C.items():
        if c and not c[2]:
            v=np.argsort(((B-c[1])**2).sum(1))[:3]; n=[banco[j][1] for j in v]; bajo=np.median([m['bajo'] for m in n],0); c[0]['k']=codigo_nuca(dict(bajo=bajo,piel=n[0]['piel'],luz=n[0]['luz']))
def vestuario(eq):
    L=[(t['id'],n) for t in eq for n in('home','away','gk') if t['kits'].get(n,{}).get('art')]; r={t['id']:{} for t in eq}
    with ProcessPoolExecutor(max(1,min(10,(os.cpu_count() or 4)-4))) as ex:
        for (i,n),k in zip(L,ex.map(prendas,L,chunksize=6)):
            if k: r[i][n]=k
    return r
def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--equipos'); ap.add_argument('--modelo',default=MODELO); ap.add_argument('--frente',choices=['foto','escaneo'],default='foto'); ap.add_argument('--sin-escaneos',action='store_true'); ap.add_argument('--calibrar',action='store_true'); ap.add_argument('--solo-uniformes',action='store_true',help='conserva las cabezas ya generadas'); a=ap.parse_args()
    d=json.loads((RAIZ/'database/penales/equipos.json').read_text('utf-8')); eq=[t for t in d['teams'] if not a.equipos or str(t['id']) in a.equipos.split(',')]
    if a.solo_uniformes:
        U=vestuario(eq); n=0
        for t in eq:
            f=SALIDA/f"{t['id']}.json"
            if f.exists(): j=json.loads(f.read_text('utf-8')); f.write_text(json.dumps(dict(v=3,h=j['h'],k=U[t['id']]),separators=(',',':')),encoding='utf-8',newline='\n'); n+=1
        print('uniformes de',n,'equipos'); return
    tris,pel,mm=preparar(a.modelo); js=RAIZ/'js/shootout-cup/render/poligonal/malla.js'; js.parent.mkdir(parents=True,exist_ok=True)
    js.write_text('/* Generado por Herramientas/Generadores/penales_poligonal.py: topología común a todas las cabezas. No editar. */\n'
        f'export const NOMBRES = {json.dumps(NOM)};\nexport const CARA = {json.dumps([[int(i) for i in t] for t in tris])};\nexport const PELO = {json.dumps([[int(i) for i in t] for t in pel])};\n'
        f'export const FILAS = {json.dumps(FIL)};\nexport const MEDIA = {json.dumps([int(round(float(x)*100)) for x in mm.reshape(-1)])};\n',encoding='utf-8',newline='\n')
    P=d['players']; ids=sorted({str(i) for t in eq for k in('kickers','keepers','squadIds','xi') for i in t.get(k,[])}); print(len(eq),'equipos,',len(ids),'jugadores'); procesos=max(1,min(10,(os.cpu_count() or 4)-4))
    if not a.sin_escaneos: er=escaneos.actualizar(sorted(P)); print('escaneos con error:',len(er))
    global PIELES
    PIELES=json.loads(PIEL_JSON.read_text('utf-8')) if PIEL_JSON.exists() and not a.calibrar else calibrar({i:P[i]['ap'] for i in sorted(P)},procesos)
    (escaneos.CACHE/'pelo').mkdir(parents=True,exist_ok=True)
    with ProcessPoolExecutor(procesos,initializer=arrancar,initargs=(a.modelo,PIELES,TOPO,ESPT)) as ex: R=dict(zip(ids,ex.map(cabeza,[(i,P[i]['ap'],a.frente) for i in ids],chunksize=8)))
    completar_nucas(R,guardar=not a.equipos); C={i:R[i][0] if R[i] else None for i in ids}
    SALIDA.mkdir(parents=True,exist_ok=True); tot=0; U=vestuario(eq)
    for t in eq:
        h={i:C[i] for i in dict.fromkeys(str(i) for k in('kickers','keepers','squadIds','xi') for i in t.get(k,[])) if C.get(i)}
        s=json.dumps(dict(v=3,h=h,k=U[t['id']]),separators=(',',':')); (SALIDA/f"{t['id']}.json").write_text(s,encoding='utf-8',newline='\n'); tot+=len(s)
    print('cabezas',sum(v is not None for v in C.values()),'sin miniface útil',sum(v is None for v in C.values()),'·',tot//1024,'KB,',tot//1024//max(1,len(eq)),'KB por equipo')
if __name__=='__main__': main()
