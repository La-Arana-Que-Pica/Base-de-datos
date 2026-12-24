// Cabecera y pie únicos: mismas medidas, enlaces e idiomas en todos los tipos de página, cinco idiomas y cuatro anchos.
// Uso: node Herramientas/Pruebas/chrome-comun.browser.cjs [idiomas] [anchos]
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../..');
const RUTAS = ['', 'spider-patch/', 'spider-patch/2026/v4/pc/', 'spider-patch/soundtracks/', 'spider-patch-db/', 'spider-patch-db/players/', 'spider-patch-db/players/l-messi-7511/', 'spider-patch-db/teams/arsenal-fc-101/',
  'spider-patch-db/competitions/premier-league-204/', 'managers/', 'managers/xabi-alonso-2026/', 'tactics/', 'tactics/brasil-1970/', 'tools/football-lineup-builder/', 'tools/scouting-master-league/',
  'tools/pes-2018-rating-calculator/', 'editors/miniface-studio/', 'editors/kit-color-studio/', 'editors/soundtrack-maker/', 'games/', 'games/hangman/', 'games/shootout-cup/', 'games/tier-list/',
  'games/football-games-ranking/', 'guides/', 'guides/create-minifaces-pes-2018/', 'about/', 'contact/', 'faq/', 'news/', 'support/', 'account/', 'profile/', 'legal/terms/', '404.html'];
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const langs = (process.argv[2] || 'es,en,pt,it,ar').split(','), anchos = (process.argv[3] || '1440,1024,768,375').split(',').map(Number);

function servir() {
  const s = http.createServer((q, r) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT)) return r.writeHead(403).end();
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    fs.readFile(f, (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream' }).end(b));
  });
  return new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s)));
}

const medir = () => {
  const caja = e => { const q = e.getBoundingClientRect(); return [q.left, q.top + scrollY, q.width, q.height].map(n => Math.round(n)); };
  const cab = document.getElementById('header'), pie = document.querySelectorAll('footer#site-footer'), marca = cab.querySelector('.header-logo-link'), nombre = marca.querySelector('.header-title');
  // Recorte de la «P»: el contenedor no oculta nada y reserva lugar para la inclinación.
  let recorta = false;
  for (let n = nombre; n && n !== cab.parentElement; n = n.parentElement) if (getComputedStyle(n).overflowX !== 'visible') recorta = n.className || n.id;
  const nav = () => { const n = cab.querySelector('.header-nav'); return n.offsetWidth ? caja(n).filter((_, i) => i !== 1) : caja(cab.querySelector('.header-menu-toggle')).filter((_, i) => i !== 1); };
  const estados = {};
  const poner = (clase, dentro) => { cab.querySelector('#laqp-account-control')?.remove(); const c = document.createElement('div'); c.id = 'laqp-account-control'; c.className = 'laqp-account-control ' + clase; c.innerHTML = dentro; cab.append(c); };
  const previo = cab.querySelector('#laqp-account-control'); previo?.remove();
  estados.simple = nav();
  poner('is-loading', ''); estados.cargando = nav();
  poner('', '<button class="laqp-login-button">Iniciar sesión</button>'); estados.anonimo = nav();
  poner('', '<details class="laqp-user-menu"><summary class="laqp-user-summary"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="><span>Un nombre de usuario larguísimo</span></summary></details>'); estados.sesion = nav();
  cab.querySelector('#laqp-account-control').remove();
  const p = pie[0], r = p && p.getBoundingClientRect(), doc = document.documentElement;
  return {
    selectorArriba: !!cab.querySelector('select,.language-switcher,[hreflang]'), pies: document.querySelectorAll('.site-footer,body>footer').length, recorta,
    cabecera: [caja(cab), caja(marca), caja(marca.querySelector('img')), caja(nombre)], nav: estados.simple, estados,
    menu: [...cab.querySelectorAll('.header-nav a,.header-nav summary')].filter(a => !/support|discord/.test(a.className)).map(a => a.textContent.trim() + '>' + (a.getAttribute('href') || '')),
    pie: p && [...p.querySelectorAll('.site-footer-inner a')].map(a => a.textContent.trim() + '>' + (a.hreflang ? a.hreflang : a.getAttribute('href'))), franja: !!p?.querySelector('#apoyar-laqp'),
    idiomas: p && [...p.querySelectorAll('[data-laqp-language]')].map(a => new URL(a.href).pathname),
    medidasPie: p && [Math.round(r.left), Math.round(r.width), caja(p.querySelector('.site-footer-inner'))[3]], pieAlFinal: p && doc.scrollHeight > innerHeight && doc.scrollHeight - Math.round(r.bottom + scrollY),
    desborde: doc.scrollWidth - doc.clientWidth,
  };
};

(async () => {
  const servidor = await servir(), base = 'http://127.0.0.1:' + servidor.address().port, errores = [], patron = {};
  const navegador = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM });
  const trabajos = langs.flatMap(l => RUTAS.filter(r => r !== '404.html' || l === 'es').map(r => [l, r])); let hechas = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    const pagina = await navegador.newPage();
    await pagina.route(u => !u.href.startsWith(base) && !u.href.startsWith('data:') && !u.href.startsWith('blob:'), q => q.abort());
    while (trabajos.length) {
      const [l, r] = trabajos.shift(), donde = '/' + (l === 'es' ? '' : l + '/') + r;
      await pagina.setViewportSize({ width: anchos[0], height: 900 });
      await pagina.goto(base + donde, { waitUntil: 'load' }); await pagina.waitForSelector('#site-footer'); await pagina.waitForTimeout(350);
      for (const w of anchos) {
        await pagina.setViewportSize({ width: w, height: 900 }); await pagina.waitForTimeout(60);
        const m = await pagina.evaluate(medir), falla = (que, x) => errores.push(`${donde} @${w}: ${que} ${JSON.stringify(x)}`); hechas++;
        if (m.selectorArriba) falla('selector de idioma en la cabecera');
        if (m.pies !== 1) falla('pies', m.pies);
        if (m.recorta) falla('recorta la marca', m.recorta);
        if (m.desborde > 0) falla('desborde horizontal', m.desborde);
        if (m.pieAlFinal > 1) falla('hay algo debajo del pie', m.pieAlFinal);
        if (r !== 'support/' && !m.franja) falla('falta la franja de apoyo');
        for (const [e, v] of Object.entries(m.estados)) if (String(v) !== String(m.nav)) falla('la navegación se corre con la cuenta «' + e + '»', [m.nav, v]);
        const esperado = ['es', 'en', 'pt', 'it', 'ar'].map(x => (x === 'es' ? '' : '/' + x) + '/' + r);
        if (r !== '404.html' && String(m.idiomas) !== String(esperado)) falla('idiomas', m.idiomas);
        const clave = l + w; patron[clave] ??= [donde, m];
        for (const k of ['cabecera', 'nav', 'menu', 'pie', 'medidasPie']) if (JSON.stringify(m[k]) !== JSON.stringify(patron[clave][1][k])) falla(k + ' distinto de ' + patron[clave][0], [m[k], patron[clave][1][k]]);
      }
    }
  }));
  // Cambiar de idioma conserva la página, sus parámetros y la preferencia.
  const p = await navegador.newPage(); await p.route(u => !u.href.startsWith(base), q => q.abort());
  await p.goto(base + '/guides/create-minifaces-pes-2018/?x=1#contenido'); await p.click('#site-footer [data-laqp-language=pt]'); await p.waitForURL('**/pt/**');
  assert.strictEqual(new URL(p.url()).pathname + new URL(p.url()).search + new URL(p.url()).hash, '/pt/guides/create-minifaces-pes-2018/?x=1#contenido');
  assert.strictEqual(await p.evaluate(() => localStorage.getItem('laqpDatabaseLanguage')), 'pt');
  await navegador.close(); servidor.close();
  console.log(errores.slice(0, 60).join('\n')); console.log(`Cabecera y pie: ${hechas} combinaciones, ${errores.length} diferencias`);
  process.exit(errores.length ? 1 : 0);
})();
