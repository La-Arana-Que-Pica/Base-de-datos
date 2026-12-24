// Tier List de videojuegos de fútbol: catálogo de portadas a un lado, tablero al otro.
import {KEY,initial,validate,move,remove,placed} from './model.mjs';
import {createBoard,button,el,exportImage,download} from './board.mjs';
import {loadCatalog,year} from '../football-rankings/catalog.mjs';
import {mountCatalog} from '../football-rankings/catalogo.mjs';
import {openPicker} from '../football-rankings/picker.mjs';
import {versions,cover} from '../football-rankings/model.mjs';
const $=s=>document.querySelector(s);
let state=initial(),catalog=null,panel=null,blocked=false,detail=null;
const status=text=>$('#tl-status').textContent=text;
// Una ficha es un juego («LAQP-GAME-0201») o una versión elegida a propósito («LAQP-GAME-0201:PS3»).
function find(id){const v=catalog.versionById.get(id);if(v)return {game:v.game,platform:v.platform};const g=catalog.gameById.get(id);return g?{game:g,platform:''}:null;}
const gameId=id=>find(id)?.game.id;
function entry(id){const e=find(id);return e?{title:e.game.title,sub:[year(e.game),e.platform].filter(Boolean).join(' · '),src:state.covers[id]||cover(e.game)}:null;}
// Desde el catálogo llega el juego: si ya está en la lista (en la versión que sea) se mueve esa ficha.
const resolve=id=>{const all=placed(state);return all.includes(id)?id:all.find(x=>gameId(x)===id)||id;};
function mark(game){for(const t of state.tiers)if(t.games.some(id=>gameId(id)===game.id))return {text:t.label,color:t.color};return state.pool.some(id=>gameId(id)===game.id)?{text:'•'}:null;}
function save(){
 if(!blocked)try{localStorage.setItem(KEY,JSON.stringify(state));const n=placed(state).length;status(n?'Guardado en este navegador':'');}
 catch{status('No se pudo guardar: almacenamiento lleno o deshabilitado. Descargá una copia JSON para conservar los cambios.');}
 $('#tray-games').hidden=!state.pool.length;$('#export-png').disabled=!placed(state).length;panel?.refresh();
}
const board=createBoard({root:$('#juegos'),board:$('#board'),pool:$('#pool'),state:()=>state,entry,resolve,status,changed:save,
 place:(id,target,before)=>move(state,id,target,before),
 actions:id=>placed(state).includes(id)?[button('Quitar',()=>{remove(state,id);delete state.covers[id];save();board.select(null);board.render();},null,'tray-link'),button('Detalles',()=>openGame(id),null,'tray-link')]:[]});
const refresh=()=>{save();board.render();if(document.activeElement!==$('#list-title'))$('#list-title').value=state.title;};

/* ---------- Detalles del juego ---------- */
function openGame(id){
 const e=find(id);if(!e)return;detail=id;const g=e.game,many=versions(g).length>1;board.select(null);
 $('#game-title').textContent=g.title;$('#game-cover').src=entry(id).src;
 $('#game-info').textContent=[e.platform,year(g),g.series!=='Independientes'?g.series:''].filter(Boolean).join(' · ');
 $('#game-cover-credit').textContent=g.cover?.src&&g.cover.credit?'Portada: '+g.cover.credit:'';
 $('#change-version').hidden=!many;$('#add-version').hidden=!many;$('#remove-cover').hidden=!state.covers[id];
 $('#game-sources').replaceChildren(...g.sources.filter(url=>/^https:\/\//.test(url)).map((url,i)=>{const a=el('a',null,'Fuente '+(i+1));a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}));
 $('#game-dialog').showModal();
}
const listWith=id=>state.tiers.find(t=>t.games.includes(id))?.games||(state.pool.includes(id)?state.pool:null);
function pickVersion(add){
 const old=detail,e=find(old);if(!e)return;$('#game-dialog').close();
 openPicker({title:'Elegí la versión',startGame:e.game,current:!add&&e.platform?old:undefined,takenWhere:'en tu Tier List',taken:id=>id!==(add?null:old)&&placed(state).includes(id)?'Ya en tu lista':null,
  onPick:v=>{const list=listWith(old);if(!list||placed(state).includes(v.id))return {close:true};
   if(add)list.splice(list.indexOf(old)+1,0,v.id);else{list[list.indexOf(old)]=v.id;if(state.covers[old]){state.covers[v.id]=state.covers[old];delete state.covers[old];}}
   refresh();return {close:true};}});
}
$('#change-version').onclick=()=>pickVersion(false);$('#add-version').onclick=()=>pickVersion(true);
$('#custom-cover').onchange=async ev=>{try{
 const f=ev.target.files[0];if(!f)return;if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>10*1024**2)throw Error('Elegí PNG, JPEG o WebP de hasta 10 MB.');
 const bitmap=await createImageBitmap(f),c=el('canvas');c.width=180;c.height=240;const scale=Math.max(180/bitmap.width,240/bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;
 c.getContext('2d').drawImage(bitmap,(180-w)/2,(240-h)/2,w,h);bitmap.close();state.covers[detail]=c.toDataURL('image/jpeg',.85);refresh();$('#game-cover').src=state.covers[detail];$('#remove-cover').hidden=false;
}catch(error){status('No se pudo cargar la carátula: '+error.message);}finally{ev.target.value='';}};
$('#remove-cover').onclick=()=>{delete state.covers[detail];refresh();$('#game-cover').src=entry(detail).src;$('#remove-cover').hidden=true;};

/* ---------- Barra ---------- */
const closeMenu=()=>$('#tl-menu').removeAttribute('open');
$('#list-title').oninput=e=>{state.title=e.target.value;save();};
$('#add-tier').onclick=()=>board.addTier();
$('#backup').onclick=()=>{closeMenu();download(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),'laqp-tier-list.json');};
$('#restore').onchange=async e=>{closeMenu();try{const file=e.target.files[0];if(!file)return;if(file.size>8*1024**2)throw Error('Copia demasiado grande (máximo 8 MB).');const value=validate(JSON.parse(await file.text()));if(!placed(state).length||confirm('¿Reemplazar tu clasificación con esta copia?')){state=value;blocked=false;refresh();}}catch(error){status(error instanceof SyntaxError?'Copia incompatible o inválida.':error.message);}finally{e.target.value='';}};
$('#reset').onclick=()=>{closeMenu();if(confirm('¿Reiniciar la clasificación? Se vacían todas las categorías.')){state=initial();blocked=false;refresh();}};
$('#export-png').onclick=async()=>{const b=$('#export-png');b.disabled=true;try{await exportImage({state,entry,title:state.title||(window.laqpT||String)('Mi Tier List de fútbol'),file:'laqp-tier-list.png'});status('Imagen descargada.');}catch(e){status('No se pudo exportar: '+e.message);}finally{b.disabled=false;}};
try{
 catalog=await loadCatalog();
 try{const raw=localStorage.getItem(KEY);if(raw)state=validate(JSON.parse(raw));}catch{blocked=true;}
 panel=mountCatalog($('#tl-catalog'),{catalog,mark,attribute:'item'});
 board.render();$('#list-title').value=state.title;$('#tray-games').hidden=!state.pool.length;$('#export-png').disabled=!placed(state).length;
 status(blocked?'No se pudo recuperar el guardado. Se conserva sin sobrescribir: abrí una copia o reiniciá para habilitar el guardado.':'');
}catch(e){status(e.message);$('#export-png').disabled=true;}
