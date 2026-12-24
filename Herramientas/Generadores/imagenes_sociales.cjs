/* Imagen social (Open Graph, 1200 × 630) de cada herramienta: una captura real de la página en uso, con el nombre LAqP que ya trae la cabecera.
   Uso: node Herramientas/Generadores/imagenes_sociales.cjs [scouting|calculadora|minifaces|kits|soundtrack|base|alineaciones|penales]…
   (LAQP_CHROMIUM: ruta del navegador). Salida: assets/images/social/<nombre>.jpg */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright'), sharp = require('sharp');
const ROOT = path.resolve(__dirname, '../..'), OUT = path.join(ROOT, 'assets/images/social');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm', '.csv': 'text/plain; charset=utf-8' };
const archivo = f => path.join(ROOT, f);
const PAGINAS = {
  scouting: ['/tools/scouting-master-league/', async p => { await p.fill('#sc-search', 'river plate'); await p.waitForTimeout(500); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(2500); await p.evaluate(() => scrollTo(0, 0)); }],
  calculadora: ['/tools/pes-2018-rating-calculator/', async p => { await p.fill('#media-calc-player-search', 'messi'); await p.click('[data-media-player]'); await p.waitForTimeout(800); await p.evaluate(() => scrollTo(0, 0)); }],
  minifaces: ['/editors/miniface-studio/', async p => { await p.setInputFiles('#ms-file', ['7511', '4522'].map(id => archivo(`img/players/player_${id}.webp`))); await p.waitForTimeout(1500); }],
  kits: ['/editors/kit-color-studio/', async p => { await p.setInputFiles('input[type=file]', archivo('Herramientas/Pruebas/fixtures/kit-color-studio/kitpack.zip')); await p.waitForTimeout(3000); await p.keyboard.press('Escape'); await p.waitForTimeout(500); }],
  soundtrack: ['/editors/soundtrack-maker/', async () => {}],
  base: ['/spider-patch-db/', async () => {}],
  alineaciones: ['/tools/football-lineup-builder/', async () => {}],
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const pedidos = process.argv.slice(2), quiere = n => !pedidos.length || pedidos.includes(n);
  const servidor = http.createServer((q, r) => {
    let ruta = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (ruta.endsWith('/')) ruta += 'index.html';
    fs.readFile(path.join(ROOT, ruta), (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TIPOS[path.extname(ruta)] || 'application/octet-stream' }).end(b));
  });
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const navegador = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM || undefined });
  const guardar = async (img, n) => { const f = path.join(OUT, `${n}.jpg`); await sharp(img).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 82, mozjpeg: true }).toFile(f); console.log(n, Math.round(fs.statSync(f).size / 1024) + ' KB'); };
  for (const [nombre, [ruta, preparar]] of Object.entries(PAGINAS)) {
    if (!quiere(nombre)) continue;
    const p = await navegador.newPage({ viewport: { width: 1280, height: 672 }, deviceScaleFactor: 1.5 });
    await p.route(u => !u.href.startsWith(base) && u.protocol.startsWith('http'), r => r.abort());
    await p.goto(base + ruta); await p.waitForTimeout(2000); await preparar(p);
    await p.addStyleTag({ content: '[class*=consent],[class*=i18n-prompt]{display:none!important}*{caret-color:transparent!important}' });
    await guardar(await p.screenshot(), nombre); await p.close();
  }
  if (quiere('penales')) await guardar(archivo('img/entretenimiento/shootout-cup.webp'), 'penales');
  await navegador.close(); servidor.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
