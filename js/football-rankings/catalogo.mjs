// Panel de catálogo (portadas) compartido por la Tier List de juegos y el armado del Top.
//   mark(game) → {text,color}|null dice dónde está ya cada juego · attribute: atributo que lleva el id en cada portada.
import {year} from './catalog.mjs';
import {cover} from './model.mjs';
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const MAIN=['PES / Winning Eleven / eFootball','FIFA / EA SPORTS FC'];
const CORE=/^(Pro Evolution Soccer|eFootball|FIFA|EA SPORTS FC|PES)\b.*\d|^FIFA (Football|International Soccer)/;
const PAGE=24;
export function mountCatalog(root,{catalog,mark,attribute='game',onPick}){
 const input=root.querySelector('[data-cat-search]'),chips=[...root.querySelectorAll('[data-cat-series]')],platform=root.querySelector('[data-cat-platform]'),grid=root.querySelector('[data-cat-grid]'),more=root.querySelector('[data-cat-more]'),empty=root.querySelector('[data-cat-empty]');
 let limit=PAGE,series='',timer;
 // Sin búsqueda: primero las sagas más conocidas y lo más nuevo; los juegos sin portada van al final.
 const order=[...catalog.games].sort((a,b)=>Number(CORE.test(b.title)&&MAIN.includes(b.series))-Number(CORE.test(a.title)&&MAIN.includes(a.series))||Number(MAIN.includes(b.series))-Number(MAIN.includes(a.series))||Number(!!b.cover?.src)-Number(!!a.cover?.src)||year(b).localeCompare(year(a)));
 for(const name of [...new Set(catalog.games.flatMap(g=>g.platforms))].sort((a,b)=>a.localeCompare(b,'es'))){const o=el('option',null,name);o.value=name;platform.append(o);}
 function card(g){
  const b=el('button','cat-game');b.type='button';b.dataset[attribute]=g.id;b.title=g.title;
  const img=el('img');img.src=cover(g);img.alt='';img.width=120;img.height=160;img.loading='lazy';img.decoding='async';img.draggable=false;img.onerror=()=>{img.onerror=null;img.style.visibility='hidden';};
  b.append(img,el('span',null,g.title));badge(b,g);if(onPick)b.onclick=()=>onPick(g);return b;
 }
 function badge(b,g){b.querySelector('i')?.remove();const m=mark(g);b.classList.toggle('is-placed',!!m);if(m){const i=el('i',null,m.text);if(m.color)i.style.background=m.color;b.append(i);}}
 function render(){
  const q=input.value.trim();let found=q?catalog.index.search(q,{limit:Infinity,min:.45}):null;
  if(found){const best=found[0]?.score||0;found=found.filter(r=>r.score>=best*.6).map(r=>r.game);}
  const list=(found||order).filter(g=>(!series||g.series===series)&&(!platform.value||g.platforms.includes(platform.value)));
  grid.replaceChildren(...list.slice(0,limit).map(card));more.hidden=list.length<=limit;empty.hidden=!!list.length;grid.dataset.query=q;
 }
 const reset=()=>{limit=PAGE;render();};
 input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(reset,90);});
 platform.onchange=reset;more.onclick=()=>{limit+=PAGE;render();};
 for(const c of chips)c.onclick=()=>{series=c.dataset.catSeries;for(const x of chips)x.setAttribute('aria-pressed',String(x===c));reset();};
 render();
 return {refresh(){for(const b of grid.querySelectorAll('.cat-game'))badge(b,catalog.gameById.get(b.dataset[attribute]));}};
}
