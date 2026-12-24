// Sonido de la transmisión. Usa los mismos archivos que Shootout Cup (no hay copias); el grito de gol y la fanfarria se sintetizan.
// LEVEL empareja los efectos entre sí (sonoridad medida, no a ojo): silbatos ≈ −23 LUFS, red y lamentos ≈ −25, gol propio ≈ −19,
// gol rival ≈ −24, ambiente ≈ −35. El que llama sólo elige la intensidad del momento.
const BASE='/assets/audio/penales/',KEY='laqp-draft-sound',FILES={whistle:'whistle-1.mp3',end:'whistle-2.mp3',kick:'kick.mp3',net:'net.mp3',save:['glove-catch-1.mp3','glove-catch-2.mp3','glove-catch-3.mp3'],miss:'crowd-miss.mp3',crowd:'crowd-ambience.mp3'};
const LEVEL={whistle:.85,end:.76,kick:3,net:1.5,save:2.6,miss:1.05,roar:.62,fanfare:.19,crowd:.44};
let on=true;try{on=localStorage.getItem(KEY)!=='off';}catch{}
export const soundOn=()=>on;
export function createSound(){
 const Context=globalThis.AudioContext||globalThis.webkitAudioContext;let ctx=null,master=null,ambience=null,closed=false,shout=null;const buffers=new Map(),playing=new Map();
 function open(){
  if(ctx||!on||!Context||closed)return;
  try{ctx=new Context();master=ctx.createGain();master.gain.value=.5;
   // Limitador: gol, red, silbato y tribuna a la vez no saturan (la salida compensa los 4 dB que el compresor agrega solo).
   const limit=ctx.createDynamicsCompressor?.();if(limit){limit.threshold.value=-13;limit.knee.value=9;limit.ratio.value=5;limit.attack.value=.004;limit.release.value=.22;const out=ctx.createGain();out.gain.value=.62;master.connect(limit).connect(out).connect(ctx.destination);}else master.connect(ctx.destination);
   ctx.resume?.().catch(()=>{});for(const name of Object.keys(FILES))load(name).then(()=>{if(name==='crowd')crowd();});}catch{ctx=null;}
 }
 const fetchAudio=file=>fetch(BASE+file).then(r=>r.ok?r.arrayBuffer():Promise.reject()).then(b=>ctx?.decodeAudioData(b)).catch(()=>null);
 const load=name=>{if(!buffers.has(name))buffers.set(name,Promise.all([].concat(FILES[name]).map(fetchAudio)));return buffers.get(name).then(list=>{const ready=list.filter(Boolean);return ready[Math.floor(Math.random()*ready.length)]||null;});};
 async function crowd(){const b=await load('crowd');if(!b||!ctx||ambience||closed)return;const s=ctx.createBufferSource(),g=ctx.createGain(),t=ctx.currentTime;s.buffer=b;s.loop=true;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(LEVEL.crowd,t+1.2);s.connect(g).connect(master);s.start();ambience={s,g};}
 /** La tribuna de fondo sube con el gol y vuelve sola, sin cortes. */
 function swell(seconds,amount){if(!ambience)return;const g=ambience.g.gain,t=ctx.currentTime;g.cancelScheduledValues(t);g.setTargetAtTime(LEVEL.crowd*(1+amount*2.4),t,.12);g.setTargetAtTime(LEVEL.crowd,t+seconds*.55,seconds*.3);}
 const release=(voice,seconds=.12)=>{if(!voice)return;try{const t=ctx.currentTime;voice.g.gain.cancelScheduledValues(t);voice.g.gain.setTargetAtTime(.0001,t,seconds/3);voice.s.stop(t+seconds*2);}catch{}};
 async function play(name,volume=1){
  if(!on||closed)return;open();if(!ctx)return;const b=await load(name);if(!b||!ctx||closed||!on)return;
  release(playing.get(name));                    // el mismo efecto no se apila: el anterior se apaga
  const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=b;g.gain.value=volume*(LEVEL[name]??1);if(name==='kick'||name==='save'||name==='net')s.playbackRate.value=.96+Math.random()*.08;
  s.connect(g).connect(master);s.start();playing.set(name,{s,g});
 }
 /** Rugido de la tribuna: ruido filtrado con ataque rápido y caída larga. */
 function roar(seconds=2.8,volume=.55){
  if(!on||closed)return;open();if(!ctx)return;release(shout,.2);swell(seconds,volume);volume*=LEVEL.roar;const n=Math.floor(ctx.sampleRate*seconds),b=ctx.createBuffer(1,n,ctx.sampleRate),d=b.getChannelData(0);let last=0;for(let i=0;i<n;i++){last=last*.86+(Math.random()*2-1)*.14;d[i]=last*5;}
  const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain(),t=ctx.currentTime;s.buffer=b;f.type='bandpass';f.frequency.setValueAtTime(520,t);f.frequency.linearRampToValueAtTime(980,t+.35);f.frequency.linearRampToValueAtTime(620,t+seconds);f.Q.value=.55;
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.26);g.gain.setValueAtTime(volume,t+seconds*.45);g.gain.exponentialRampToValueAtTime(.0001,t+seconds);s.connect(f).connect(g).connect(master);s.start();shout={s,g};
 }
 /** Fanfarria corta del campeón: tres acordes de metales. */
 function fanfare(){
  if(!on||closed)return;open();if(!ctx)return;const t0=ctx.currentTime+.05;
  [[0,.28,[392,494,587]],[.3,.28,[392,494,587]],[.6,.28,[440,554,659]],[.95,1.9,[523,659,784,1047]]].forEach(([at,long,notes])=>notes.forEach(hz=>{const o=ctx.createOscillator(),f=ctx.createBiquadFilter(),g=ctx.createGain(),t=t0+at;o.type='sawtooth';o.frequency.value=hz;f.type='lowpass';f.frequency.setValueAtTime(700,t);f.frequency.linearRampToValueAtTime(2600,t+.08);f.frequency.linearRampToValueAtTime(1100,t+long);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(LEVEL.fanfare,t+.04);g.gain.setValueAtTime(LEVEL.fanfare,t+long*.6);g.gain.exponentialRampToValueAtTime(.0001,t+long);o.connect(f).connect(g).connect(master);o.start(t);o.stop(t+long+.05);}));
 }
 return {open,play,roar,fanfare,
  toggle(){on=!on;try{localStorage.setItem(KEY,on?'on':'off');}catch{}if(master)master.gain.value=on?.5:0;if(on)open();return on;},
  pause(hidden){if(ctx)(hidden?ctx.suspend():ctx.resume()).catch?.(()=>{});},
  dispose(){closed=true;ctx?.close?.().catch(()=>{});ctx=null;}};
}
