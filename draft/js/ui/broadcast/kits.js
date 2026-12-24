// Color de cada equipo en la transmisión. Si se confunden entre sí, el rival usa su segundo color o blanco.
import {TEAM_COLORS} from '../../data/teamCoaches.js';
const OWN='#ff8b2b';
const channels=hex=>{const n=parseInt(hex.slice(1),16);return [n>>16,n>>8&255,n&255];};
const luminance=hex=>{const [r,g,b]=channels(hex);return (.299*r+.587*g+.114*b)/255;};
export function teamKits(rivalId){
 const own=channels(OWN),options=[...(TEAM_COLORS[rivalId]??[]).map(c=>'#'+c),'#4f9dff'];
 // Sobre fondo oscuro tampoco sirven los colores casi negros.
 const rival=options.find(c=>Math.hypot(...channels(c).map((v,i)=>v-own[i]))>120&&luminance(c)>.24)??'#e8eef1';
 return {user:OWN,rival};
}
