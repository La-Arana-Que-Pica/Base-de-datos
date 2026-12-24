// Tablero compartido por las dos Tier Lists (juegos y jugadores): filas, bandeja de destino, edición de categorías e imagen.
// Cada modalidad aporta su estado (formato de model.mjs), sus fichas y qué hacer al guardar.
import {colors} from './model.mjs';
import {enableDrag} from './drag.mjs';
export const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
export function button(text,fn,aria,cls){const b=el('button',cls,text);b.type='button';if(aria)b.setAttribute('aria-label',aria);b.onclick=fn;return b;}
const $=s=>document.querySelector(s);
const SWATCHES=['#ff8069','#ffb454','#ece473','#7fdc8a','#3fe0c5','#7fbfff','#a58cff','#ff8fd0','#ff7f7f','#ffbf7f','#bfff7f','#cfcfcf'];
const MAX=20;
const listOf=(state,id)=>state.tiers.find(t=>t.games.includes(id))?.games||(state.pool.includes(id)?state.pool:null);

/* o: {root, board, pool, state(), entry(id)→{title,sub,src,fallback}|null, place(id,target,before), changed(), status(text),
       poolLabel, cardClass, actions(id)→[nodos], canDrag, dragRoot} */
export function createBoard(o){
 const tray=$('#tier-tray');let selected=null;
 function card(id){
  const e=o.entry(id);if(!e)return el('span','tl-missing','Título no disponible: '+id);
  const c=el('div','tl-card'+(o.cardClass?' '+o.cardClass:''));c.dataset.item=id;c.tabIndex=0;c.setAttribute('role','button');c.setAttribute('aria-pressed',String(id===selected));
  c.setAttribute('aria-label',[e.title,e.sub].filter(Boolean).join(' · '));c.title=c.getAttribute('aria-label');
  const img=el('img');img.loading='lazy';img.decoding='async';img.alt='';img.draggable=false;img.src=e.src;img.onerror=()=>{img.onerror=null;if(e.fallback)img.src=e.fallback;else img.style.visibility='hidden';};
  c.append(img);if(o.cardClass)c.append(el('span','pt-name',e.title),el('span','pt-pos',e.sub));
  return c;
 }
 function render(){
  const state=o.state();
  o.board.replaceChildren(...state.tiers.map((tier,index)=>{
   const row=el('div','tl-row'),head=button(tier.label,()=>editTier(api,tier.id),'Editar categoría '+tier.label,'tl-tier-head');head.style.background=tier.color;
   if(tier.label.length>4)head.classList.add('is-long');
   const cards=el('div','tl-cards');cards.dataset.tier=tier.id;cards.dataset.row=index+1;cards.append(...tier.games.map(card));
   row.append(head,cards);return row;
  }));
  if(o.pool)o.pool.replaceChildren(...state.pool.map(card));
  if(selected&&!o.entry(selected))select(null);
  o.root.classList.toggle('has-selection',!!selected);
 }
 function place(raw,target,before){const id=o.resolve?o.resolve(raw):raw;o.place(id,target,before);o.changed();select(null);render();}
 function select(raw,keyboard){
  const id=raw&&o.resolve?o.resolve(raw):raw;selected=id;
  for(const c of o.root.querySelectorAll('[data-item]'))c.setAttribute('aria-pressed',String([raw,id].includes(c.dataset.item)&&!!id));
  o.root.classList.toggle('has-selection',!!id);document.body.classList.toggle('has-tray',!!id);
  if(!id){tray.hidden=true;tray.replaceChildren();return;}
  const e=o.entry(id),state=o.state(),list=listOf(state,id),here=state.tiers.find(t=>t.games.includes(id));
  const img=el('img');img.src=e.src;img.alt='';if(o.cardClass)img.className='is-face';img.onerror=()=>{img.onerror=null;if(e.fallback)img.src=e.fallback;};
  const text=el('div','tray-text');text.append(el('strong',null,e.title),el('small',null,e.sub||''));
  const tiers=el('div','tray-tiers');tiers.setAttribute('role','group');tiers.setAttribute('aria-label','Elegí la categoría');
  for(const t of state.tiers){const b=button(t.label,()=>{place(id,t.id);refocus(id,keyboard);},'Mover a '+t.label);b.style.background=t.color;b.setAttribute('aria-pressed',String(t===here));tiers.append(b);}
  const actions=el('div','tray-actions');
  if(list&&list!==state.pool&&list.length>1)for(const [icon,delta,name] of [['‹',-1,'Mover antes'],['›',1,'Mover después']]){
   const at=list.indexOf(id),b=button(icon,()=>{[list[at],list[at+delta]]=[list[at+delta],list[at]];o.changed();render();select(id,keyboard);},name,'tray-icon');b.disabled=!(at+delta in list);actions.append(b);
  }
  actions.append(...o.actions(id));
  tray.replaceChildren(img,text,button('×',()=>{select(null);refocus(id,true);},'Cerrar','tray-icon tray-close'),tiers,actions);tray.hidden=false;
  if(keyboard)tiers.querySelector('button').focus();
 }
 function refocus(id,keyboard){if(keyboard)[...o.root.querySelectorAll('[data-item]')].find(c=>c.dataset.item===id)?.focus();}
 o.root.addEventListener('click',e=>{
  const item=e.target.closest('[data-item]');
  if(item){const id=item.dataset.item;select((o.resolve?o.resolve(id):id)===selected?null:id,e.detail===0);return;}
  const zone=e.target.closest('[data-tier]');if(selected&&zone)place(selected,zone.dataset.tier);
 });
 o.root.addEventListener('keydown',e=>{const c=e.target.closest('div[data-item]');if(c&&(e.key==='Enter'||e.key===' ')){e.preventDefault();select(c.dataset.item,true);}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&selected&&!document.querySelector('dialog[open]')&&!o.root.closest('[hidden]')){const id=selected;select(null);refocus(id,true);}});
 enableDrag(o.root,{items:'[data-item]',zones:'[data-tier]',onDrop:(id,zone,before)=>place(id,zone.dataset.tier,before)});
 const api={o,render,select,get selected(){return selected;},addTier(){const state=o.state();if(state.tiers.length>=MAX)return o.status(`Máximo: ${MAX} categorías.`);const t=newTier(state);state.tiers.push(t);o.changed();render();editTier(api,t.id,true);}};
 return api;
}

/* ---------- Edición de una categoría (un solo diálogo para las dos modalidades) ---------- */
let current=null,editing=null;
const tierOf=()=>current?.o.state().tiers.find(t=>t.id===editing);
const newTier=state=>({id:'tier-'+crypto.randomUUID(),label:window.laqpT?.('Nueva')||'Nueva',color:colors[state.tiers.length%colors.length],games:[]});
const commit=()=>{current.o.changed();current.render();};
function editTier(api,id,focusName){
 current=api;editing=id;api.select(null);const state=api.o.state(),tier=tierOf();if(!tier)return;const index=state.tiers.indexOf(tier);
 $('#tier-name').value=tier.label;$('#tier-color').value=tier.color;press(tier.color);
 $('#tier-up').disabled=index===0;$('#tier-down').disabled=index===state.tiers.length-1;$('#tier-clear').disabled=!tier.games.length;$('#tier-delete').disabled=state.tiers.length===1;
 if(!$('#tier-dialog').open)$('#tier-dialog').showModal();if(focusName)$('#tier-name').select();
}
function press(color){for(const b of document.querySelectorAll('#tier-swatches button'))b.setAttribute('aria-pressed',String(b.dataset.color===color.toLowerCase()));}
function setColor(color){const t=tierOf();if(!t)return;t.color=color;$('#tier-color').value=color;press(color);commit();}
$('#tier-swatches').replaceChildren(...SWATCHES.map(color=>{const b=button('',()=>setColor(color),'Color '+color,'lr-swatch');b.dataset.color=color;b.style.background=color;return b;}));
$('#tier-color').oninput=e=>setColor(e.target.value);
$('#tier-name').oninput=e=>{const t=tierOf(),name=e.target.value.trim();if(!t||!name)return;t.label=name;commit();};
$('#tier-name').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#tier-dialog').close();}};
for(const [name,delta] of [['up',-1],['down',1]])$('#tier-'+name).onclick=()=>{const tiers=current.o.state().tiers,i=tiers.findIndex(t=>t.id===editing),j=i+delta;if(i<0||!(j in tiers))return;[tiers[i],tiers[j]]=[tiers[j],tiers[i]];commit();editTier(current,editing);};
$('#tier-clear').onclick=()=>{const t=tierOf();if(!t)return;current.o.state().pool.push(...t.games);t.games=[];commit();$('#tier-dialog').close();};
$('#tier-delete').onclick=()=>{const t=tierOf(),state=current.o.state();if(!t||state.tiers.length===1)return;state.pool.push(...t.games);state.tiers=state.tiers.filter(x=>x!==t);$('#tier-dialog').close();commit();};
for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',e=>{if(e.target===d)d.close();});

/* ---------- Imagen PNG ---------- */
const T=text=>window.laqpT?window.laqpT(text):text;
function fit(ctx,text,width){let t=text;while(ctx.measureText(t).width>width&&t.length>2)t=t.slice(0,-1);return t===text?t:t.trimEnd()+'…';}
function wrap(ctx,text,cx,cy,width,lh,max=3){const lines=[];let line='';for(const w of text.split(' ')){if(line&&ctx.measureText(line+' '+w).width>width){lines.push(line);line=w;}else line+=(line?' ':'')+w;}lines.push(line);const shown=lines.slice(0,max).map(l=>fit(ctx,l,width));shown.forEach((l,i)=>ctx.fillText(l,cx,cy+(i-(shown.length-1)/2)*lh));}
/* names: true escribe el nombre debajo de cada ficha (jugadores). */
export async function exportImage({state,entry,title,subtitle='',names=false,file,analytics}){
 const W=1200,label=132,cw=names?84:72,ih=names?84:96,ch=ih+(names?22:0),gap=6,pad=6,cols=Math.floor((W-label-pad*2+gap)/(cw+gap)),rowH=t=>Math.max(1,Math.ceil(t.games.length/cols))*(ch+gap)+pad*2-gap,top=subtitle?100:76,H=top+state.tiers.reduce((n,t)=>n+rowH(t)+4,0)+44;
 if(H>16000)throw Error('La clasificación es demasiado alta para PNG. Dividila en menos juegos.');
 const c=el('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d'),font=(w,s)=>w+' '+s+'px "Segoe UI", Arial, sans-serif';
 ctx.fillStyle='#111111';ctx.fillRect(0,0,W,H);ctx.fillStyle='#ff963f';ctx.fillRect(0,0,W,5);
 ctx.fillStyle='#ffffff';ctx.font='italic 40px Impact, "Arial Narrow Bold", "Segoe UI", sans-serif';ctx.fillText(fit(ctx,title,W-40),20,54);
 if(subtitle){ctx.fillStyle='#30dfc4';ctx.font=font(600,18);ctx.fillText(fit(ctx,subtitle,W-40),20,84);}
 const images=new Map();await Promise.all(state.tiers.flatMap(t=>t.games).map(async id=>{const e=entry(id);for(const src of [e?.src,e?.fallback].filter(Boolean)){const img=new Image();img.src=src;try{await img.decode();images.set(id,img);return;}catch{}}}));
 let y=top;for(const t of state.tiers){
  const h=rowH(t);ctx.fillStyle='#202020';ctx.fillRect(0,y,W,h);ctx.fillStyle=t.color;ctx.fillRect(0,y,label,h);
  ctx.fillStyle='#111111';ctx.font=font(800,t.label.length>4?20:34);ctx.textAlign='center';ctx.textBaseline='middle';wrap(ctx,t.label,label/2,y+h/2,label-14,24);
  t.games.forEach((id,j)=>{const x=label+pad+(j%cols)*(cw+gap),gy=y+pad+Math.floor(j/cols)*(ch+gap),img=images.get(id);ctx.fillStyle='#2c2c2c';ctx.fillRect(x,gy,cw,ch);if(img)ctx.drawImage(img,x,gy,cw,ih);if(names){ctx.fillStyle='#ffffff';ctx.font=font(600,12);ctx.fillText(fit(ctx,entry(id)?.title||'',cw-6),x+cw/2,gy+ih+12);}});
  ctx.textAlign='left';ctx.textBaseline='alphabetic';y+=h+4;
 }
 ctx.fillStyle='#9a9a9a';ctx.font=font(400,15);ctx.fillText(T('Hecha en laqp.website/games/tier-list/'),20,H-16);
 const blob=await new Promise(r=>c.toBlob(r,'image/png'));if(!blob)throw Error('El navegador no pudo crear la imagen.');download(blob,file,analytics);
}
export function download(blob,name,analytics='tier_list'){const u=URL.createObjectURL(blob),a=el('a');a.href=u;a.download=name;a.click();window.LAQPAnalytics?.download(analytics,name);setTimeout(()=>URL.revokeObjectURL(u),10000);}
