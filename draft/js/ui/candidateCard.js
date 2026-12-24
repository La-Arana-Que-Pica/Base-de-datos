import {cardFamily,renderCardFace} from './cardFace.js';
import {escapeHtml as e} from './html.js';
export function specialCardClass(p){const variant=p?.variant==='global99'?' album-ultimate-card':p?.variant==='club2'?' album-reward-card':'';return variant+(p?.specialType==='ICON'?' legend-card legend-historical':p?.specialType==='LEGEND'?' legend-card legend-'+(p.legendFranchise==='METEGOL'?'metegol':'o11ce'):p?.specialType==='CHARACTER'?' album-character-card':'');}

export function candidateStyle(player) {
 const tier=cardFamily(player);
 const variant=[...String(player.id)].reduce((sum,c)=>sum+c.charCodeAt(0),0)%3;
 return {tier,variant};
}
export function renderCandidateCard(player) {
 const {tier,variant}=candidateStyle(player);
 return '<div role="button" tabindex="0" class="player-card candidate-card draft-card-host quality-'+tier+' finish-'+variant+specialCardClass(player)+'" aria-pressed="false" data-player-id="'+e(player.id)+'" aria-label="'+e('Elegir '+player.name+', '+player.overall+' OVR, '+player.primaryPosition+', '+player.teamName+', '+player.nationality)+'">'+renderCardFace(player)+'</div>';
}
