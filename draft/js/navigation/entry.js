import {installLegacyFenceWatcher} from '../personal/legacyFence.js';
import {personalRequested} from '../personal/context.js';
import {DRAFT_BASE,readRoute} from './routes.js';
import {configureDraftDeployment} from '../deployment.js';
import {installMinifaceImages} from '../ui/minifaceImages.js';

function startAnalytics(route) {
 const params = route.url.searchParams;
 if (!route.legacy && !personalRequested()
     && !params.has('draftTest') && params.get('recompensasLab') !== '1'
     && params.get('transferLab') !== '1') {
   void import('/js/consent-mode.js?v=20261117-ga4').catch(() => {});
 }
}

function mountWebsiteNavigation(){
 const header=document.createElement('header');
 header.id='header';
 header.className='site-header-v2 draft-website-header';
 header.innerHTML='<a class="header-logo-link" href="/" aria-label="Inicio LAqP"><img class="logo" src="/img/logo.webp" alt="LAqP" width="38" height="38"></a><nav class="header-nav" aria-label="Navegación de LAqP Website"><a class="header-nav-link" href="/games/">Entretenimiento</a></nav>';
 document.body.prepend(header);
 const script=document.createElement('script');
 script.src='/js/site.js';
 script.dataset.laqpNavigationOnly='';
 try{
  if(!window.LAQPAuth&&localStorage.getItem('laqp-auth-v1')){
   script.dataset.laqpRestoreSession='';
   document.body.dataset.arcadeAccountLoading='';
   script.addEventListener('load',async()=>{
    try{
     await window.LAQPAccountReady;
     if(document.body.dataset.menuShell!=='career'&&await configureDraftDeployment()){
      const {installAccountIntegration}=await import('../accounts/bootstrap.js');
      installAccountIntegration();
     }
    }catch{ /* The free modes keep running independently of the account. */ }
    finally{
     delete document.body.dataset.arcadeAccountLoading;
     document.dispatchEvent(new Event('laqp-auth-change'));
    }
   });
   script.addEventListener('error',()=>{
    delete document.body.dataset.arcadeAccountLoading;
    document.dispatchEvent(new Event('laqp-auth-change'));
   });
  }
 }catch{ /* Storage can be disabled while guest play remains available. */ }
 document.head.append(script);
}
// Every public folder boots one of three shared shells, not a copy of the game.
async function boot(){installMinifaceImages();const {prepareLaboratoryDefinitions,rewardLaboratoryRequested,REWARD_LAB_SUBJECT}=await import('../expansion/laboratory.js');prepareLaboratoryDefinitions();const route=readRoute();if(route.legacy){location.replace(route.canonical);return;}if(location.pathname!==route.url.pathname||location.href.endsWith('/index.html'))history.replaceState(history.state,'',route.canonical);
 const mode=route.mode,params=route.url.searchParams,freeMode=mode!=='career',personal=!freeMode&&personalRequested(),development=['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&(params.get('draftTest')==='1'||rewardLaboratoryRequested());
 if(!freeMode)await configureDraftDeployment();
 const shell=mode==='career'?'career':mode.startsWith('survival')?'survival':'classic',response=await fetch(DRAFT_BASE+'shells/'+shell+'.html');if(!response.ok)throw Error('No se pudo cargar la aplicación compartida');const parsed=new DOMParser().parseFromString(await response.text(),'text/html');
 const styles=[];for(const node of [...parsed.head.children]){if(node.tagName==='SCRIPT'){if(node.type==='importmap'||node.type==='module')continue;const script=document.createElement('script');for(const attr of node.attributes)script.setAttribute(attr.name,attr.value);script.textContent=node.textContent;document.head.append(script);}else if(node.tagName!=='TITLE'&&node.tagName!=='META'){const copy=document.importNode(node,true);if(copy.tagName==='LINK'&&copy.rel==='stylesheet')styles.push(new Promise((resolve,reject)=>{copy.onload=resolve;copy.onerror=()=>reject(Error('No se pudo cargar '+copy.getAttribute('href')));}));document.head.append(copy);}}
 if(personal){const link=document.createElement('link');link.rel='stylesheet';link.href=DRAFT_BASE+'css/personal.css';document.head.append(link);}
 const arcade=document.createElement('link');arcade.rel='stylesheet';arcade.href=DRAFT_BASE+'css/arcade.css';document.head.append(arcade);
 await Promise.all(styles);document.body.replaceChildren(...[...parsed.body.children].filter(n=>n.tagName!=='SCRIPT').map(n=>document.importNode(n,true)));document.body.dataset.menuShell=shell;document.body.dataset.routeEntry='true';mountWebsiteNavigation();if(mode==='survivalDream')document.body.dataset.draftVariant='dream';
 const {readNavigationActive}=await import('./checkpoints.js'),active=readNavigationActive();let hooks={},main;if(personal){const booted=await(await import('../personal/game.js')).bootPersonalGame({mode});hooks=booted.hooks;main=booted.main;}else if(!freeMode&&window.LAQP_DRAFT_ACCOUNT_CONFIG?.enabled===true&&!rewardLaboratoryRequested()){const booted=await(await import('../accounts/game.js')).bootAccountGame({mode});hooks=booted.hooks;main=booted.main;}else if(shell==='career'&&development){hooks=await(await import('../career/boot.js')).bootCareer({resumeRegion:active.career?.active&&active.career.subject===(rewardLaboratoryRequested()?REWARD_LAB_SUBJECT:sessionStorage.getItem('laqp-career-menu-subject')||'sandbox-A')?active.career.region:null});main=await import('../main.js');}else if(shell==='survival'){hooks=await(await import('../survival/boot.js')).bootSurvival({resume:!!active[mode]?.active});main=await import('../main.js');}else if(shell==='classic'){main=await import('../main.js?v=rewards-redesign-1');main.init({quickClassic:true,persistence:false,sessionOnly:true});}else{main=await import('../main.js');hooks=null;}
 if(!hooks&&shell!=='classic'){const {installMenuShell}=await import('../ui/menuShell.js');installMenuShell({mode:shell});main.init({persistence:false,renderStart:container=>{container.innerHTML='<section class="menu-home"><h1>'+ (shell==='career'?'MODO CARRERA':'SUPERVIVENCIA')+'</h1><p>Este modo forma parte de la beta de cuentas y todavía no está habilitado para tu cuenta. Tu progreso local se conserva. Si tenés acceso, iniciá sesión en LAqP Website y volvé a abrir Draft.</p></section>';}});}
 if(new URLSearchParams(location.search).get('recompensasLab')==='1'){const badge=document.createElement('p');badge.className='reward-laboratory-banner';badge.textContent='BORRADOR / LABORATORIO · Perfil aislado rewards-lab · No modifica tus recompensas consolidadas';document.querySelector('.draft-header')?.after(badge);}
 if(!freeMode&&!personal)installLegacyFenceWatcher();
 const {installDraftRouter}=await import('./router.js');await installDraftRouter({mode,main,sessionOnly:mode==='classic',...hooks}).ready;window.dispatchEvent(new Event('laqp-route-ready'));
}
const initialRoute=readRoute();
boot().catch(error=>{const node=document.createElement('p');node.setAttribute('role','alert');node.textContent=error.message+' · Los guardados se conservan.';document.body.append(node);console.error(error);})
 .finally(()=>startAnalytics(initialRoute));
