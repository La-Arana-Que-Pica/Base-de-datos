// Carta de director técnico: una pizarra, no una carta de jugador. El dibujo resume cómo juega su equipo.
import {coachStyle} from '../core/coachStyle.js';
const PLAY={
 // línea defensiva (y), bloque medio (y), delanteros (y) y flechas de la pizarra
 Ofensivo:[66,44,20,['M22 40V14','M50 38V8','M78 40V14']],
 Posesion:[70,48,26,['M24 48L50 62L76 48L50 34Z']],
 Defensivo:[80,66,46,['M12 58H88','M12 73H88']],
 'Presion Alta':[58,36,16,['M20 34L34 14','M50 32V10','M80 34L66 14']],
 Transiciones:[78,62,30,['M30 72Q38 34 80 14']],
 Estratega:[70,50,26,['M24 50H60','M60 50L78 24','M40 68L24 50']],
 Copero:[74,56,30,['M14 64H86','M50 52V22']],
 Motivador:[68,46,22,['M50 64V14','M34 30L50 14L66 30']],
 Revulsivo:[70,50,22,['M92 72Q78 44 62 24','M36 24Q20 44 8 72']],
 'Gestor Fisico':[70,50,28,['M28 50A22 18 0 1 1 72 50A22 18 0 1 1 30 57']],
 'Balon Parado':[72,52,26,['M97 5Q74 6 56 20','M3 5Q26 6 44 20']],
};
export function coachBoardSvg(archetype){
 const [back,mid,front,arrows]=PLAY[archetype]??PLAY.Estratega,dot=(x,y)=>'<circle cx="'+x+'" cy="'+y+'" r="2.700"/>';
 return '<svg class="dt-board" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><marker id="dt-arrow" viewBox="0 0 8 8" refX="5" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M1 1L6 4L1 7" fill="none" stroke="context-stroke" stroke-width="1.400"/></marker></defs><g class="dt-lines"><path d="M3 3H97V97H3ZM3 50H97M28 3V17H72V3M28 97V83H72V97"/><circle cx="50" cy="50" r="11"/></g><g class="dt-dots">'+[14,38,62,86].map(x=>dot(x,back)).join('')+[24,50,76].map(x=>dot(x,mid)).join('')+[22,50,78].map(x=>dot(x,front)).join('')+'</g><g class="dt-arrows">'+arrows.map(d=>'<path d="'+d+'" marker-end="url(#dt-arrow)"/>').join('')+'</g></svg>';
}
const TONE={Defensivo:'solid',Copero:'solid',Transiciones:'solid','Gestor Fisico':'solid',Ofensivo:'bold','Presion Alta':'bold',Revulsivo:'bold',Motivador:'bold'};
export function coachCardHtml(c,{portrait,style,escape:e}){
 const s=coachStyle(c.id),bars=[['Ataque',s.bars[0]],['Defensa',s.bars[1]],['Presión',s.bars[2]]];
 return '<button type="button" class="coach-card dt-card" data-coach-id="'+e(c.id)+'" data-tone="'+(TONE[c.archetype]??'mind')+'"><span class="dt-top">'+coachBoardSvg(c.archetype)+portrait+'</span><span class="dt-name"><strong>'+e(c.name)+'</strong><em>'+e(style)+'</em></span><span class="dt-plan">'+e(s.plan)+'</span><span class="dt-bars">'+bars.map(([label,n])=>'<span><small>'+label+'</small><i data-level="'+n+'">'+'<b></b>'.repeat(5)+'</i></span>').join('')+'</span><span class="dt-ability"><b>'+e(c.ability)+'</b>'+e(c.application||c.description)+'</span></button>';
}
