// Creador de Tier Lists: elige la modalidad por hash y carga solo el módulo que hace falta.
//   #juegos    → Tier List de videojuegos de fútbol (app.js, catálogo de LAqP Rankings).
//   #jugadores → Tier List de jugadores de un equipo (players.mjs, base del Option File).
// Sin hash (o con el anterior #tier-list) se abre la de juegos.
const MODES={juegos:()=>import('./app.js'),jugadores:()=>import('./players.mjs')};
const loaded={};
function current(){const hash=location.hash.slice(1);return MODES[hash]?hash:'juegos';}
function show(){
 // Enlaces anteriores al Top y al ranking comunitario (también por cambio de hash sin recarga).
 if(location.hash==='#top'||location.hash==='#community'){location.replace('/games/football-games-ranking/'+location.hash);return;}
 const mode=current(),main=document.getElementById('tier-lists'),tray=document.getElementById('tier-tray');
 for(const section of document.querySelectorAll('[data-tier-mode]'))section.hidden=section.dataset.tierMode!==mode;
 for(const link of document.querySelectorAll('[data-mode-link]')){if(link.dataset.modeLink===mode)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}
 main.dataset.tierView=mode;tray.hidden=true;document.body.classList.remove('has-tray');
 if(mode&&!loaded[mode])loaded[mode]=MODES[mode]().catch(error=>{
  delete loaded[mode];
  const target=document.getElementById(mode==='juegos'?'tl-status':'pt-team-hint');
  if(target)target.textContent='No se pudo cargar la Tier List. Recargá la página para reintentar.';
  console.error(error);
 });
}
window.addEventListener('hashchange',show);
show();
