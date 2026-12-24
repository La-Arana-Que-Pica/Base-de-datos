// Tier List de jugadores de un equipo. Fuente única: /database/builder-player-index.json (base del Option File,
// la misma que usan el Ahorcado y el Creador de alineaciones). No se copian ni se inventan futbolistas:
// cada lista pertenece a un solo equipo y solo puede contener IDs de su plantilla actual.
// Es una opinión personal: no toca la API ni el Top Global del Ranking de juegos de fútbol.
import {colors,validate,move,placed} from './model.mjs';
import {createBoard,el,exportImage} from './board.mjs';

export const PLAYER_KEY='laqp-player-tier-list-v1';
const DATA_URL='/database/builder-player-index.json',DEFAULT_FACE='/img/players/default.webp',RESULTS=80;
const $=s=>document.querySelector(s);
const norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
let db=null,store={version:1,current:'',lists:{}},state=null,team=null,blocked=false;

/* ---------- Datos ---------- */
async function loadData(){
 const response=await fetch(DATA_URL);
 if(!response.ok)throw Error('No se pudo cargar la base de equipos. Recargá la página para reintentar.');
 const data=await response.json();
 if(data.schemaVersion!==1||!Array.isArray(data.teams)||!Array.isArray(data.players))throw Error('Base de equipos incompatible. Recargá la página.');
 const players=new Map(data.players.map(p=>[String(p.id),p])),leagues=new Map((data.leagues||[]).map(l=>[String(l.id),l.name]));
 const posOrder=new Map((data.positions||[]).map((p,i)=>[p,i]));
 const teams=data.teams.filter(t=>Array.isArray(t.playerIds)&&t.playerIds.length).map(t=>{
  const leagueNames=(t.leagueIds||[]).map(id=>leagues.get(String(id))).filter(Boolean);
  // Solo IDs presentes en la base: nunca se muestra un jugador sin ficha.
  const squad=t.playerIds.map(String).filter(id=>players.has(id));
  return {id:String(t.id),name:t.name,crest:t.crest?'/'+t.crest.replace(/^\/+/,''):'',leagueIds:(t.leagueIds||[]).map(String),leagueNames,squad,search:norm(t.name+' '+leagueNames.join(' '))};
 }).filter(t=>t.squad.length).sort((a,b)=>a.name.localeCompare(b.name,'es'));
 return {players,leagues,posOrder,teams,teamById:new Map(teams.map(t=>[t.id,t]))};
}
const player=id=>db.players.get(id);
const face=p=>p?.miniface?'/'+String(p.miniface).replace(/^\/+/,''):DEFAULT_FACE;
const squadOrder=t=>[...t.squad].sort((a,b)=>{const pa=player(a),pb=player(b);return (db.posOrder.get(pa.position)??99)-(db.posOrder.get(pb.position)??99)||(pb.overall||0)-(pa.overall||0)||pa.name.localeCompare(pb.name,'es');});

/* ---------- Estado por equipo ---------- */
function blank(t){return {version:1,title:(window.laqpT||String)('Mi Tier List de '+t.name),tiers:['S','A','B','C','D'].map((label,i)=>({id:'tier-'+i,label,color:colors[i],games:[]})),pool:squadOrder(t),covers:{}};}
// Mantiene la lista alineada con la plantilla: quita a quien ya no está en el equipo y suma a los nuevos en «Sin clasificar».
function sync(s,t){
 const allowed=new Set(t.squad);
 for(const tier of s.tiers)tier.games=tier.games.filter(id=>allowed.has(id));
 s.pool=s.pool.filter(id=>allowed.has(id));
 const present=new Set(placed(s));
 s.pool.push(...squadOrder(t).filter(id=>!present.has(id)));
 s.covers={};return s;
}
function readStore(){
 try{
  const raw=localStorage.getItem(PLAYER_KEY);if(!raw)return;
  const value=JSON.parse(raw);
  if(!value||value.version!==1||typeof value.lists!=='object'||Array.isArray(value.lists))throw Error();
  const lists={};for(const [id,list] of Object.entries(value.lists)){try{lists[id]=validate(list);}catch{}}
  store={version:1,current:typeof value.current==='string'?value.current:'',lists};
 }catch{blocked=true;status('No se pudo recuperar el guardado anterior. Se conserva sin sobrescribir.');}
}
function persist(){try{localStorage.setItem(PLAYER_KEY,JSON.stringify(store));return true;}catch{status('No se pudo guardar: almacenamiento lleno o deshabilitado.');return false;}}
function save(){
 if(blocked||!team||!state)return counts();
 store.lists[team.id]=state;store.current=team.id;if(persist())status('Guardado en este navegador');counts();
}
function counts(){$('#pt-tray-title span').textContent=state.pool.length;$('#pt-empty').hidden=!!state.pool.length;$('#pt-export').disabled=!state.tiers.some(t=>t.games.length);}
const status=text=>{$('#pt-status').textContent=text;};

/* ---------- Selector de equipo ---------- */
function teamButton(t){
 const li=el('li'),b=el('button','pt-team');b.type='button';b.dataset.team=t.id;
 const img=el('img');img.src=t.crest||DEFAULT_FACE;img.alt='';img.width=36;img.height=36;img.loading='lazy';img.decoding='async';img.onerror=()=>{img.onerror=null;img.style.visibility='hidden';};
 const text=el('span','pt-team-text');text.append(el('strong',null,t.name),el('small',null,(t.leagueNames.join(' · ')||'Sin liga')+' · '+t.squad.length+' jugadores'));
 b.append(img,text);if(store.lists[t.id])b.append(el('span','pt-team-saved','Guardada'));
 b.onclick=()=>openTeam(t.id,true);li.append(b);return li;
}
function renderTeams(){
 const q=norm($('#pt-team-search').value),league=$('#pt-team-league').value,words=q?q.split(' '):[];
 let found=db.teams.filter(t=>(!league||t.leagueIds.includes(league))&&words.every(w=>t.search.includes(w)));
 if(q)found=found.sort((a,b)=>Number(!norm(a.name).startsWith(q))-Number(!norm(b.name).startsWith(q))||a.name.localeCompare(b.name,'es'));
 const list=$('#pt-team-results');list.replaceChildren(...found.slice(0,RESULTS).map(teamButton));
 $('#pt-team-hint').textContent=!found.length?'No encontramos equipos con esa búsqueda. Probá con otro nombre o liga.':found.length>RESULTS?'Mostramos '+RESULTS+' de '+found.length+' equipos. Escribí para filtrar.':found.length===1?'1 equipo.':found.length+' equipos.';
}
function showPicker(){$('#pt-team-picker').hidden=false;$('#pt-editor').hidden=true;$('#pt-tools').hidden=true;board.select(null);renderTeams();$('#pt-team-search').focus({preventScroll:true});}
function openTeam(id,focus){
 const t=db.teamById.get(id);if(!t)return showPicker();
 team=t;state=sync(store.lists[id]?structuredClone(store.lists[id]):blank(t),t);
 $('#pt-team-picker').hidden=true;$('#pt-editor').hidden=false;$('#pt-tools').hidden=false;
 const crest=$('#pt-team-crest');crest.src=t.crest||DEFAULT_FACE;crest.onerror=()=>{crest.onerror=null;crest.style.visibility='hidden';};crest.style.visibility='';
 $('#pt-team-name').textContent=t.name;$('#pt-team-meta').textContent=t.leagueNames.join(' · ')||'Sin liga';
 board.render();counts();$('#pt-title').value=state.title;status('');
 if(!blocked){store.current=t.id;persist();}
 if(focus)$('#pt-change-team').focus({preventScroll:true});
}

/* ---------- Tablero ---------- */
const entry=id=>{const p=player(id);return p?{title:p.name,sub:[p.position,p.overall].filter(Boolean).join(' · '),src:face(p),fallback:DEFAULT_FACE}:null;};
const board=createBoard({root:$('#jugadores'),board:$('#pt-board'),pool:$('#pt-pool'),state:()=>state,entry,status,cardClass:'pt-card',changed:save,
 place:(id,target,before)=>{if(team.squad.includes(id))move(state,id,target,before);},
 actions:id=>{
  const profile=el('a','tray-link','Ver ficha');profile.href='/player.html?id='+encodeURIComponent(id)+'&team='+encodeURIComponent(team.id);profile.target='_blank';profile.rel='noopener';
  if(state.pool.includes(id))return [profile];
  const back=el('button','tray-link','Quitar');back.type='button';back.onclick=()=>{move(state,id,'pool');save();board.select(null);board.render();};return [back,profile];
 }});

/* ---------- Barra ---------- */
$('#pt-title').oninput=e=>{if(!state)return;state.title=e.target.value.slice(0,100);save();};
$('#pt-title').onkeydown=e=>{if(e.key==='Enter')e.target.blur();};
$('#pt-change-team').onclick=showPicker;
$('#pt-add-tier').onclick=()=>board.addTier();
$('#pt-reset').onclick=()=>{$('#pt-menu').removeAttribute('open');if(!team||!confirm('¿Reiniciar la Tier List de '+team.name+'? Todos los jugadores vuelven a «Sin clasificar».'))return;state=blank(team);blocked=false;save();board.render();$('#pt-title').value=state.title;};
let searchTimer;
$('#pt-team-search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(renderTeams,60);});
$('#pt-team-search').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('#pt-team-results button')?.click();}});
$('#pt-team-league').onchange=renderTeams;
$('#pt-export').onclick=async()=>{const b=$('#pt-export');b.disabled=true;try{
 await exportImage({state,entry,title:state.title||(window.laqpT||String)('Mi Tier List'),subtitle:team.name,names:true,file:'laqp-tier-list-'+norm(team.name).replace(/ /g,'-')+'.png',analytics:'tier_list_players'});status('Imagen descargada.');
}catch(e){status('No se pudo exportar: '+e.message);}finally{b.disabled=false;}};

/* ---------- Inicio ---------- */
try{
 db=await loadData();
 const leagueSelect=$('#pt-team-league'),used=new Set(db.teams.flatMap(t=>t.leagueIds));
 leagueSelect.append(...[...db.leagues].filter(([id])=>used.has(id)).sort((a,b)=>a[1].localeCompare(b[1],'es')).map(([id,name])=>{const o=el('option',null,name);o.value=id;return o;}));
 readStore();
 if(store.current&&db.teamById.has(store.current))openTeam(store.current,false);else showPicker();
}catch(e){$('#pt-team-hint').textContent=e.message;$('#pt-team-search').disabled=true;}
