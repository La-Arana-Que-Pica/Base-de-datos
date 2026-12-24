/* Miniatura de Shootout Cup: una escena armada con las piezas reales del juego (personajes, camisetas y pelota), sin textos.
   Uso: node Herramientas/Generadores/captura_shootout.cjs  (LAQP_CHROMIUM: ruta del navegador)
   Salida: img/entretenimiento/shootout-cup.webp (1280 × 720) y shootout-cup-640.webp. Después: imagenes_sociales.cjs penales */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright'), sharp = require('sharp');
const ROOT = path.resolve(__dirname, '../..'), OUT = path.join(ROOT, 'img/entretenimiento'), TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

const ESCENA = `<body style="margin:0;background:#07101f"><canvas id="c" width="2560" height="1440" style="width:1280px;height:720px;display:block"></canvas><script type="module">
import { loadRoster } from '/js/shootout-cup/data/roster.js';
import { polyCharacters as chars } from '/js/shootout-cup/render/poligonal/index.js';
import { kickerFrame } from '/js/shootout-cup/render/animations.js';
import { divePose, jointsOf } from '/js/shootout-cup/render/keeper-anim.js';
import { ballOrientation, paintBall, spinBall } from '/js/shootout-cup/render/ball.js';
const PATEA = '50', ATAJA = '45';
const { roster } = await loadRoster(); await chars.preload([PATEA, ATAJA]); await document.fonts.ready;
const g = document.getElementById('c').getContext('2d'), W = 1280, H = 720; g.scale(2, 2);
let seed = 7; const azar = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const forma = (p, c) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.fill(); };
const HOR = 452;
// Noche de estadio: cielo, tribuna en facetas y dos torres de luz.
let f = g.createLinearGradient(0, 0, 0, HOR); f.addColorStop(0, '#0a1430'); f.addColorStop(0.55, '#123a63'); f.addColorStop(1, '#0f5a66'); g.fillStyle = f; g.fillRect(0, 0, W, HOR);
for (let y = 0; y < 13; y += 1) for (let x = -1; x < 46; x += 1) {
  const s = 30, px = x * s + (y % 2) * 15, py = 96 + y * 25 + Math.abs(px - W / 2) * -0.05, k = azar();
  if (k < 0.16) continue;
  g.globalAlpha = 0.22 + y * 0.035; const c = ['#7fc4ea', '#ffffff', '#f7f9fc', '#ff9c3a', '#2fd6bd', '#284f86', '#1c3c6d'][Math.floor(azar() * 7)];
  forma([[px + 6, py + 26], [px + 8, py + 9], [px + 22, py + 9], [px + 24, py + 26]], c); forma([[px + 10, py + 1], [px + 15, py - 4], [px + 20, py + 1], [px + 18, py + 8], [px + 12, py + 8]], ['#f0c39c', '#b9805a', '#7b4f35'][Math.floor(azar() * 3)]);
}
g.globalAlpha = 1;
f = g.createLinearGradient(0, 60, 0, HOR); f.addColorStop(0, '#0a1430'); f.addColorStop(0.5, '#0a143000'); f.addColorStop(1, '#07182acc'); g.fillStyle = f; g.fillRect(0, 0, W, HOR);
for (const [x, d] of [[120, 1], [1160, -1]]) {
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const [a, c] of [[0.2, '#ff9c3a'], [0.55, '#2fd6bd'], [0.95, '#ffffff']]) { const b = g.createLinearGradient(x, 40, x + d * 620 * a, 700); b.addColorStop(0, c + '55'); b.addColorStop(1, c + '00'); forma([[x - 40, 40], [x + 40, 40], [x + d * 620 * a + 120, 720], [x + d * 620 * a - 120, 720]], b); }
  g.restore();
  forma([[x - 92, 14], [x + 92, 14], [x + 80, 78], [x - 80, 78]], '#0b1322');
  for (let i = 0; i < 10; i += 1) { const cx = x - 66 + (i % 5) * 33, cy = 32 + Math.floor(i / 5) * 28; forma([[cx - 11, cy], [cx - 6, cy - 10], [cx + 6, cy - 10], [cx + 11, cy], [cx + 6, cy + 10], [cx - 6, cy + 10]], '#fffbe8'); }
}
// Carteles y césped en franjas con perspectiva.
forma([[0, HOR - 46], [W, HOR - 46], [W, HOR], [0, HOR]], '#0c1c33'); forma([[0, HOR - 46], [W, HOR - 46], [W, HOR - 40], [0, HOR - 40]], '#ff8a1f'); forma([[0, HOR - 6], [W, HOR - 6], [W, HOR], [0, HOR]], '#1fc7ae');
f = g.createLinearGradient(0, HOR, 0, H); f.addColorStop(0, '#1d7a4c'); f.addColorStop(1, '#0f4a39'); g.fillStyle = f; g.fillRect(0, HOR, W, H - HOR);
g.globalAlpha = 0.16; for (let i = -9; i < 10; i += 2) forma([[640 + i * 92, HOR], [640 + (i + 1) * 92, HOR], [640 + (i + 1) * 240, H], [640 + i * 240, H]], '#7dffb0'); g.globalAlpha = 1;
// Arco en ángulo recto a la derecha: red de rombos y palos con dos caras.
const A = { l: 470, r: 1236, t: 128, b: 500 };
g.strokeStyle = '#e8f6ff40'; g.lineWidth = 2; g.beginPath();
for (let x = A.l; x <= A.r + 1; x += 32) { g.moveTo(x, A.t); g.lineTo(x + (853 - x) * 0.1, A.b - 34); }
for (let y = A.t; y < A.b - 30; y += 30) { const k = (y - A.t) / (A.b - A.t) * 0.1; g.moveTo(A.l + (853 - A.l) * k, y); g.lineTo(A.r - (A.r - 853) * k, y); }
g.stroke();
const caño = (p, c1, c2) => { forma(p[0], c1); forma(p[1], c2); };
caño([[[A.l - 9, A.t - 9], [A.l + 1, A.t - 9], [A.l + 1, A.b], [A.l - 9, A.b]], [[A.l + 1, A.t], [A.l + 8, A.t + 2], [A.l + 8, A.b], [A.l + 1, A.b]]], '#ffffff', '#b8c9da');
caño([[[A.r, A.t - 9], [A.r + 10, A.t - 9], [A.r + 10, A.b], [A.r, A.b]], [[A.r - 7, A.t], [A.r, A.t], [A.r, A.b], [A.r - 7, A.b]]], '#ffffff', '#b8c9da');
caño([[[A.l - 9, A.t - 9], [A.r + 10, A.t - 9], [A.r + 10, A.t + 1], [A.l - 9, A.t + 1]], [[A.l + 1, A.t + 1], [A.r, A.t + 1], [A.r - 7, A.t + 8], [A.l + 8, A.t + 8]]], '#ffffff', '#b8c9da');
const camara = (x0, y0, s) => ({ scaleAt: () => s, project: (x, y) => ({ x: x0 + x * s, y: y0 - y * s, s }) });
// Estela y pelota.
const P0 = [380, 668], P1 = [1190, 640], P2 = [1156, 190], q = (t) => [0, 1].map(i => (1 - t) ** 2 * P0[i] + 2 * t * (1 - t) * P1[i] + t * t * P2[i]);
const tira = (ancho, c) => { const L = [], R = []; for (let i = 0; i <= 24; i += 1) { const t = i / 24, [x, y] = q(t), [a, b] = q(Math.min(1, t + 0.01)), [m, n] = q(Math.max(0, t - 0.01)), h = Math.hypot(a - m, b - n), w = ancho * t; L.push([x - (b - n) / h * w, y + (a - m) / h * w]); R.unshift([x + (b - n) / h * w, y - (a - m) / h * w]); } forma([...L, ...R], c); };
let e = g.createLinearGradient(...P0, ...P2); e.addColorStop(0, '#ff8a1f00'); e.addColorStop(0.6, '#ff8a1fb0'); e.addColorStop(1, '#ffc04d'); tira(40, e);
e = g.createLinearGradient(...P0, ...P2); e.addColorStop(0.2, '#fff3c400'); e.addColorStop(1, '#fff3c4'); tira(20, e);

// Arquero volando al ángulo.
const eq2 = roster.team(ATAJA), arq = roster.player(eq2.xi.find(id => roster.player(id).pos === 0)), d = divePose({ x: 1.5, y: 1.72 });
chars.drawKeeper(g, camara(700, 560, 232), { gloves: { x: 1.5, y: 1.72 }, joints: { ...jointsOf(d.pose), stretch: d.stretch }, player: arq, kit: eq2.kits.gk2 || eq2.kits.gk, number: eq2.numbers?.[arq.id] || 1, expr: 'effort' });
let R = ballOrientation(); for (let i = 0; i < 3; i += 1) R = spinBall(R, [-1, 0.4, 0.2], 0.4); paintBall(g, P2[0], P2[1], 52, R);
// Pateador en primer plano.
const eq = roster.team(PATEA), pat = roster.player(eq.xi.find(id => eq.numbers?.[id] === 10) || eq.xi[10]), izq = !!(pat.left || pat.foot === 'L');
let cuadro = kickerFrame(0.06, { runup: 1.2, left: izq, clock: 0, variant: 0 }); cuadro = { ...cuadro, x: 0, z: 0 };
chars.drawKicker(g, camara(250, 700, 335), { frame: cuadro, player: pat, kit: eq.kits.home, number: 10 });
window.listo = pat.name + ' / ' + arq.name;
</script>`;

(async () => {
  const servidor = http.createServer((q, r) => {
    const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (u === '/escena') return r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(ESCENA);
    fs.readFile(path.join(ROOT, u), (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TIPOS[path.extname(u)] || 'application/octet-stream' }).end(b));
  });
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  const navegador = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM });
  const pagina = await navegador.newPage({ viewport: { width: 1280, height: 720 } });
  pagina.on('pageerror', e => { console.error(e.message); process.exit(1); });
  await pagina.goto(`http://127.0.0.1:${servidor.address().port}/escena`); await pagina.waitForFunction(() => window.listo);
  console.log(await pagina.evaluate(() => window.listo));
  const datos = await pagina.evaluate(() => document.getElementById('c').toDataURL('image/png')), png = Buffer.from(datos.split(',')[1], 'base64');
  const salida = process.env.SALIDA || OUT;
  for (const [w, s] of [[1280, ''], [640, '-640']]) await sharp(png).resize(w).webp({ quality: 84, effort: 6 }).toFile(path.join(salida, `shootout-cup${s}.webp`));
  await navegador.close(); servidor.close();
})();
