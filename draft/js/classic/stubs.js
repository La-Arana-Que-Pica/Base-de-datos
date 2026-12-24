// Draft Clásico público (/games/draft/): sustituye, mediante el importmap de la página, a los módulos de los otros modos
// (Carrera, Supervivencia, cuentas, álbum y economía). El código original sigue en su lugar y no se descarga al jugar.
import {escapeHtml as e} from '../ui/html.js';
const nada=()=>{};
export const ARGENTINA_SPECIALS=[],ARCHIVED_ARGENTINA_SPECIALS=[];
export const argentinaSpecialLabel=()=>'',argentinaPreviewEnabled=()=>false,laboratorySubject=()=>'sandbox-A',campaignSaveController=()=>null;
export const recordExpansionSelection=nada,observeClassic=nada,initCampaignSaveControls=nada,refreshCampaignSaveUi=nada,localAlbumFor=nada,configureAlbumIdentity=nada,
 installMenuShell=nada,renderMainMenu=nada,refreshMainMenu=nada,setMenuActivity=nada;
export function menuDialog(title,body,actions=''){
 document.querySelector('#menu-dialog')?.remove();
 const dialog=document.createElement('dialog');dialog.id='menu-dialog';dialog.className='menu-dialog';
 dialog.innerHTML='<header><h2>'+e(title)+'</h2><button type="button" class="menu-secondary" data-menu-dialog-close aria-label="Cerrar">×</button></header>'+body+'<div class="menu-dialog-actions">'+actions+'</div>';
 document.body.append(dialog);dialog.addEventListener('click',event=>{if(event.target.closest('[data-menu-dialog-close]'))dialog.close();});dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();return dialog;
}
