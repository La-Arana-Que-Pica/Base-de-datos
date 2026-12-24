// Arrastre único para mouse, lápiz y dedo. Con el dedo empieza al mantener apretado, así deslizar sigue moviendo la página.
//   items: selector de lo que se arrastra (con data-item) · zones: selector de los destinos (con data-tier)
//   onDrop(id, zona, antesDe): antesDe es el data-item sobre el que se soltó, si lo hay.
const HOLD=230;
export function enableDrag(root,{items,zones,onDrop}){
 let press=null,suppress=false;
 const end=()=>{if(!press)return;clearTimeout(press.timer);cancelAnimationFrame(press.frame);press.ghost?.remove();press.item.classList.remove('is-dragging');document.documentElement.classList.remove('is-dragging-item');mark(null);press=null;};
 function mark(zone,before){for(const x of document.querySelectorAll('.is-drop,.is-before'))x.classList.remove('is-drop','is-before');zone?.classList.add('is-drop');before?.classList.add('is-before');}
 function start(){
  const box=press.item.getBoundingClientRect(),ghost=press.item.cloneNode(true);
  ghost.removeAttribute('id');ghost.className+=' tl-ghost';ghost.setAttribute('aria-hidden','true');ghost.style.width=box.width+'px';ghost.style.height=box.height+'px';
  document.body.append(ghost);press.dx=press.x-box.left;press.dy=press.y-box.top;press.ghost=ghost;press.active=true;
  press.item.classList.add('is-dragging');document.documentElement.classList.add('is-dragging-item');
  if(press.touch)navigator.vibrate?.(12);
  follow();scrollEdge();
 }
 function target(){const at=document.elementFromPoint(press.x,press.y),zone=at?.closest(zones);if(!zone)return {};const before=at.closest('[data-item]');return {zone,before:before&&zone.contains(before)&&before!==press.item?before:null};}
 function follow(){press.ghost.style.transform=`translate(${press.x-press.dx}px,${press.y-press.dy}px) scale(1.06)`;const t=target();mark(t.zone,t.before);}
 function scrollEdge(){if(!press?.active)return;const top=90,bottom=innerHeight-70;const by=press.y<top?(press.y-top)/6:press.y>bottom?(press.y-bottom)/6:0;if(by){scrollBy(0,by);follow();}press.frame=requestAnimationFrame(scrollEdge);}
 root.addEventListener('pointerdown',e=>{
  if(e.button>0||!e.isPrimary)return;const item=e.target.closest(items);if(!item||!root.contains(item))return;
  end();suppress=false;press={item,id:item.dataset.item,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,touch:e.pointerType==='touch',pointer:e.pointerId};
  if(press.touch)press.timer=setTimeout(()=>press&&start(),HOLD);
 });
 document.addEventListener('pointermove',e=>{
  if(!press||e.pointerId!==press.pointer)return;press.x=e.clientX;press.y=e.clientY;
  if(press.active)return follow();
  if(Math.hypot(e.clientX-press.x0,e.clientY-press.y0)<7)return;
  if(press.touch)end();else start();
 });
 document.addEventListener('pointerup',e=>{
  if(!press||e.pointerId!==press.pointer)return;
  if(!press.active)return end();
  const {zone,before}=target(),id=press.id;suppress=true;setTimeout(()=>{suppress=false;},50);end();
  if(zone)onDrop(id,zone,before?.dataset.item);
 });
 document.addEventListener('pointercancel',end);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&press?.active)end();});
 // Al soltar, el navegador todavía manda un clic: no debe seleccionar lo que se acaba de mover.
 root.addEventListener('click',e=>{if(suppress){suppress=false;e.preventDefault();e.stopPropagation();}},true);
 root.addEventListener('touchmove',e=>{if(press?.active)e.preventDefault();},{passive:false});
 root.addEventListener('contextmenu',e=>{if(press?.touch)e.preventDefault();});
 root.addEventListener('dragstart',e=>e.preventDefault());
}
