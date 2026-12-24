// Entrada pública de LAqP Draft (/games/draft/). El menú es HTML de la página; el juego se descarga recién al elegir los clubes.
const $=s=>document.querySelector(s),menu=$('#draft-menu'),juego=$('#draft-game'),aviso=$('#draft-status'),botones=[...document.querySelectorAll('[data-draft-play]')];
const ESTILOS=['draft','quick-classic','broadcast','match','acquisition','fullscreen','rewards','finals','staff','director','legends','menus','card-face','arcade'];
let carga=null,state=null;

const cargarEstilos=()=>new Promise((ok,error)=>{
 // En una capa: los estilos del juego nunca pisan la cabecera ni el pie del sitio.
 const style=document.createElement('style');style.textContent=ESTILOS.map(n=>`@import url("/draft/css/${n}.css?v=20261223") layer(draft);`).join('');
 style.onload=ok;style.onerror=()=>error(Error('css'));document.head.append(style);
});
async function cargarJuego(){
 // El juego usa rutas relativas a /draft/.
 document.querySelectorAll('a[href^="#"]').forEach(a=>a.setAttribute('href',location.pathname+a.getAttribute('href')));
 document.querySelector('base').href='/draft/';
 const [{installMinifaceImages},main,estado]=await Promise.all([import('../ui/minifaceImages.js'),import('../main.js'),import('../state.js'),cargarEstilos()]);
 state=estado.state;installMinifaceImages();
 main.init({quickClassic:true,persistence:false,sessionOnly:true,renderStart:volverAlMenu});
 const paso=()=>state.currentScreen+(state.currentScreen==='FORMATION'&&state.formationConfirmed?'-DT':'');let pantalla=paso();
 state.subscribe(()=>{if(paso()!==pantalla){pantalla=paso();if(pantalla!=='START')requestAnimationFrame(()=>scrollTo({top:0,behavior:'instant'}));}});
}
const enCurso=()=>state&&state.currentScreen!=='START'&&!['champion','eliminated'].includes(state.tournament?.status);
function volverAlMenu(contenedor){
 contenedor.replaceChildren();document.body.classList.remove('is-playing');menu.hidden=false;juego.hidden=true;
}
async function jugar(region,boton){
 aviso.textContent='';botones.forEach(b=>b.disabled=true);boton.classList.add('is-loading');
 try{
  await(carga??=cargarJuego());
  state.setRegion(region);state.prepareFormationOffer();
  document.body.classList.add('is-playing');menu.hidden=true;juego.hidden=false;dispatchEvent(new Event('resize'));scrollTo(0,0);$('#app').focus({preventScroll:true});
 }catch(error){
  console.error(error);carga=null;aviso.textContent='No se pudo cargar el juego. Revisá tu conexión y volvé a intentar.';
 }finally{botones.forEach(b=>b.disabled=false);boton.classList.remove('is-loading');}
}
botones.forEach(b=>b.addEventListener('click',()=>jugar(b.dataset.draftPlay,b)));
const T=t=>window.laqpT?.(t)??t;
document.addEventListener('click',event=>{
 // «Salir al menú» de la barra y «Volver al menú» de la pantalla final.
 if(!event.target.closest('#draft-exit,[data-menu-home]'))return;
 if(enCurso()&&!confirm(T('¿Salir al menú? Vas a perder este Draft.')))return;
 state.activeMatch?.playback?.dispose?.();document.exitFullscreen?.().catch(()=>{});state.reset();state.setScreen('START');scrollTo(0,0);botones[0].focus({preventScroll:true});
});
addEventListener('beforeunload',event=>{if(enCurso())event.preventDefault();});
