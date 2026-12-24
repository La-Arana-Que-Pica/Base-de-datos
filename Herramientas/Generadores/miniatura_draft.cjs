/* Imágenes de LAqP Draft hechas con las cartas reales del juego (mismo HTML y CSS que ve el jugador).
   Salen: draft-cartas{,-640}.webp (abanico con fondo transparente, menú del juego) y laqp-draft{,-640}.webp (miniatura 16:9).
   Uso: node Herramientas/Generadores/miniatura_draft.cjs  (LAQP_CHROMIUM: ruta del navegador) */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright'), sharp = require('sharp');
const ROOT = path.resolve(__dirname, '../..'), OUT = path.join(ROOT, 'img/entretenimiento');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const JUGADORES = ['J. Bellingham', 'Lamine Yamal', 'L. Messi', 'K. Mbappé', 'E. Haaland']; // de izquierda a derecha; el del medio va adelante
const HTML = `<!doctype html><html lang="es"><meta charset="utf-8"><base href="/draft/">
<link rel="stylesheet" href="css/card-face.css">
<style>html,body{margin:0;background:none!important}body::before,body::after{display:none!important}
#escena{position:fixed;inset:0;width:1280px;height:720px;overflow:hidden}
#escena.mini{background:linear-gradient(#0a1c3d66,#07142ccc),url(assets/ui/backgrounds/stadium-night.webp) 50% 60%/cover}
.draft-card-face{position:absolute!important;left:50%;top:50%;width:318px!important;filter:drop-shadow(0 16px 20px #0009)}</style>
<body><div id="escena"></div>
<script type="module">
import {DATASET} from '/draft/js/data/dataset.js';import {CONCACAF_SUBSET} from '/draft/js/data/concacaf-subset.js';
import {getPlayerById} from '/draft/js/data/adapter.js';import {renderCardFace} from '/draft/js/ui/cardFace.js';
const todos=[...DATASET.players,...CONCACAF_SUBSET.players].sort((a,b)=>b.overall-a.overall);
const grid=document.querySelector('#escena');
grid.innerHTML=${JSON.stringify(JUGADORES)}.map(n=>renderCardFace(getPlayerById(todos.find(p=>p.name===n).id))).join('');
[...grid.children].forEach((c,i)=>{const d=i-2;c.style.setProperty('transform','translate(-50%,-50%) translate('+d*205+'px,'+(Math.abs(d)**1.6*22-6)+'px) rotate('+d*7+'deg) scale('+(1.16-Math.abs(d)*.1)+')','important');c.style.zIndex=9-Math.abs(d);});
await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));window.listo=true;
</script>`;
(async () => {
  const servidor = http.createServer((q, r) => {
    const ruta = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (ruta === '/__cartas') return r.writeHead(200, { 'content-type': 'text/html' }).end(HTML);
    fs.readFile(path.join(ROOT, ruta), (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TIPOS[path.extname(ruta)] || 'application/octet-stream' }).end(b));
  });
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + servidor.address().port, navegador = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM });
  const pagina = await navegador.newPage({ viewport: { width: 1280, height: 720 } });
  await pagina.goto(base + '/__cartas'); await pagina.waitForFunction(() => window.listo, null, { timeout: 60000 }); await pagina.waitForTimeout(400);
  const cartas = await pagina.screenshot({ omitBackground: true });
  for (const [width, s] of [[1200, ''], [640, '-640']]) await sharp(await sharp(cartas).trim().toBuffer()).resize({ width }).webp({ quality: 84, effort: 6 }).toFile(path.join(OUT, `draft-cartas${s}.webp`));
  await pagina.evaluate(() => document.querySelector('#escena').classList.add('mini')); await pagina.waitForTimeout(500);
  const mini = await pagina.screenshot();
  for (const [w, s] of [[1280, ''], [640, '-640']]) await sharp(mini).resize(w).webp({ quality: 82, effort: 6 }).toFile(path.join(OUT, `laqp-draft${s}.webp`));
  await navegador.close(); servidor.close();
})();
