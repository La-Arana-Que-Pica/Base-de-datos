/* Shootout Cup en el navegador: competición con once y camisetas, los dos modos de un dispositivo, entrenamiento, ajustes, controles,
   Finalissima, árabe y celular. Los casos corren a la vez, cada uno en su propio contexto.
   Uso: node Herramientas/Pruebas/shootout-cup.browser.cjs [caso]…  (LAQP_CHROMIUM: ruta del navegador; CAPTURAS: carpeta opcional) */
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../..'), OUT = process.env.CAPTURAS;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };

const clic = (p, s) => p.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error('No está ' + s); e.click(); }, s);
const ir = (p, n) => clic(p, `[data-go="${n}"]`);
const visible = (p, s) => p.waitForFunction(s => !!document.querySelector(s)?.getClientRects().length, s);
const desborde = async (p, donde) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `desborde horizontal en ${donde}`);
const rapido = p => p.evaluate(() => { const o = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => o(t => f(t * 3)); });

/** Juega la tanda en curso. `ganar`: patea colocado y ataja con ventaja; si no, la tira arriba. Devuelve al empezar las escenas. */
const jugar = (p, ganar) => p.evaluate(async ganar => {
  const T = window.__tandaFinal;
  for (let i = 0; i < 6000; i += 1) {
    const g = T.game, t = g?.turn;
    if (t?.phase === 'scene') return g.score();
    if (t && ['dir', 'height', 'power'].includes(t.phase)) {
      const b = t.bars[t.phase], v = ganar ? { dir: 0.72 * (i % 2 ? 1 : -1), height: 0.4, power: 0.55 }[t.phase] : { dir: 1, height: 1, power: 1 }[t.phase];
      if (!b.fijo) { Object.defineProperty(b, 'value', { get: () => v }); b.fijo = true; }
      g.press();
    }
    if (ganar && t?.phase === 'shot' && t.side === 'away' && t.shot) g.nudge(t.shot.target.x - g.pointer.x, t.shot.target.y - g.pointer.y);
    await new Promise(r => setTimeout(r, 16));
  }
  throw new Error('la tanda no terminó: ' + T.game?.turn?.phase);
}, ganar);

async function elegirEquipo(p, texto) {
  await visible(p, '#sc-picker');
  const directo = await p.evaluate(texto => { const t = [...document.querySelectorAll('.sc-team-tile')].find(x => x.textContent.includes(texto)); t?.click(); return !!t; }, texto);
  if (directo) return;
  await p.locator('#sc-picker input[type=search]').fill(texto); await p.waitForTimeout(250);
  await clic(p, '.sc-team-tile');
}
async function empezarCopa(p, id, equipo) {
  await ir(p, 'competitions'); await clic(p, `.sc-comp[data-id="${id}"]`); await elegirEquipo(p, equipo);
  await visible(p, '[data-lu-ok]');
}
const cerrarEscenas = async p => { await visible(p, '#tf-skip'); await clic(p, '#tf-skip'); await visible(p, '#tf-final'); };

const CASOS = {
  /** Copa América completa: once una sola vez, camisetas en una pantalla, campeón, Finalissima. */
  async copa(p, foto) {
    await empezarCopa(p, 'copa-america', 'Argentina');
    assert.equal(await p.locator('.sc-lu-slot').count(), 11); assert.equal(await p.locator('.sc-lu-order li').count(), 11);
    await clic(p, '.sc-lu-slot:nth-child(10)'); await visible(p, '.sc-lu-pick'); await clic(p, '.sc-lu-pick:not([aria-pressed="true"])'); await visible(p, '.sc-lu-order');
    const orden = await p.locator('.sc-lu-order li strong').allTextContents();
    await clic(p, '.sc-lu-order li:nth-child(2) .sc-lu-move');
    const movido = await p.locator('.sc-lu-order li strong').allTextContents();
    assert.deepEqual(movido.slice(0, 2), [orden[1], orden[0]], 'subir cambia el turno');
    await clic(p, '[data-lu-ok]'); await visible(p, '[data-cup-play]');
    let estado = 'playing', rondas = 0;
    while (estado === 'playing' && rondas < 6) {
      await clic(p, '[data-cup-play]'); await visible(p, '[data-pm-start]');
      if (!rondas) { assert.ok(await p.locator('#sc-prematch canvas').count() >= 6, 'las camisetas de los dos en una pantalla'); await foto('camisetas'); }
      await clic(p, '[data-pm-start]'); await visible(p, '#tf-canvas');
      assert.ok(!await p.locator('[data-lu-ok]').isVisible(), 'el once no se vuelve a pedir');
      const pateador = await p.locator('#tf-card-kicker').textContent();
      if (!rondas && await p.evaluate(() => __tandaFinal.game.turn.side) === 'home') assert.ok(pateador.includes(movido[0]), `patea primero ${movido[0]}: ${pateador}`);
      await jugar(p, true); if (rondas === 2) { await p.waitForTimeout(2500); await foto('campeones'); }
      await cerrarEscenas(p); await clic(p, '#tf-final-cup'); await visible(p, '#sc-cup');
      estado = await p.evaluate(() => __tandaFinal.cup.status); rondas += 1;
    }
    assert.equal(estado, 'champion'); assert.equal(rondas, 3, 'cuartos, semifinal y final');
    assert.match(await p.locator('#sc-cup').textContent(), /Finalissima/); await foto('campeon');
    await clic(p, '[data-fin-play]'); await visible(p, '[data-cup-play]');
    const fin = await p.evaluate(() => { const c = __tandaFinal.cup, r = __tandaFinal.roster; return { id: c.competitionId, rival: r.team(c.participants.find(x => x.id !== c.userTeamId).id).conf }; });
    assert.equal(fin.id, 'finalissima'); assert.equal(fin.rival, 'UEFA');
    await clic(p, '[data-cup-play]'); await visible(p, '[data-pm-start]'); await clic(p, '[data-pm-start]');
    await jugar(p, false); await cerrarEscenas(p); await clic(p, '#tf-final-cup'); await visible(p, '#sc-cup');
    assert.equal(await p.evaluate(() => __tandaFinal.cup.status), 'eliminated');
  },
  /** Eliminación en una copa de clubes, el torneo sigue y la partida se recupera al recargar. */
  async eliminado(p, foto, base) {
    await empezarCopa(p, 'dfb-pokal', 'Augsburg'); await clic(p, '[data-lu-auto]'); await clic(p, '[data-lu-ok]'); await visible(p, '#sc-cup');
    const once = await p.evaluate(() => JSON.stringify(__tandaFinal.cup.lineup)); assert.ok(once.length > 20, 'el once queda guardado');
    await p.reload(); await p.waitForFunction(() => document.getElementById('tf-loading')?.hidden); await rapido(p);
    await ir(p, 'continue'); await visible(p, '.sc-save-card'); await clic(p, '.sc-save-card [data-go="cup"]'); await visible(p, '[data-cup-play]');
    assert.equal(await p.evaluate(() => JSON.stringify(__tandaFinal.cup.lineup)), once, 'mismo once al volver');
    await clic(p, '[data-cup-play]'); await visible(p, '[data-pm-start]'); await clic(p, '[data-pm-start]');
    const r = await jugar(p, false); assert.equal(r.winner, 'away'); await p.waitForTimeout(1500); await foto('eliminado');
    await cerrarEscenas(p); await clic(p, '#tf-final-cup'); await visible(p, '[data-cup-end]'); await clic(p, '[data-cup-end]');
    await p.waitForFunction(() => __tandaFinal.cup.champion); await desborde(p, 'cuadro');
  },
  /** Intuición: las elecciones no se muestran hasta la jugada. */
  async intuicion(p, foto) {
    await ir(p, 'duel'); await visible(p, '#sc-duel'); await p.locator('input[value="intuition"]').check({ force: true }); await clic(p, '#sc-duel-form [type=submit]');
    await visible(p, '[data-pm-start]'); await clic(p, '[data-pm-start]');
    let pases = 0, revisado = false; const potencias = new Set();
    for (let i = 0; i < 4000; i += 1) {
      const t = await p.evaluate(() => { const t = __tandaFinal.game?.turn; return t && { fase: t.phase, lado: t.side }; });
      if (!t || t.fase === 'scene') break;
      if (t.fase === 'pass') { pases += 1; assert.equal(await p.locator('#tf-choice').isVisible(), false, 'la elección no asoma en el traspaso'); await clic(p, '#tf-pass-ok'); continue; }
      if (t.fase === 'aim' || t.fase === 'guess') {
        await p.waitForTimeout(40);
        const punto = await p.evaluate(k => { const c = __tandaFinal.renderer.camera, q = c.project([-2.6, 0.4, 2.5][k % 3], [0.5, 1.6, 1.1][k % 3], 0), b = document.getElementById('tf-canvas').getBoundingClientRect(), s = b.width / c.W; return { x: b.x + q.x * s, y: b.y + q.y * s }; }, pases + (t.fase === 'guess' ? 1 : 0));
        await p.mouse.click(punto.x, punto.y);
        if (t.fase === 'aim') { const n = pases % 4; await clic(p, `#tf-power button:nth-child(${n + 1})`); potencias.add(n); }
        else {
          assert.equal(await p.locator('#tf-power').isVisible(), false, 'el que ataja no ve la potencia');
          const texto = await p.locator('#tf-play').innerText(); assert.ok(!/Suave|Excesiva|Fuerte/.test(texto), 'sin pistas del remate');
          if (!revisado) { revisado = true; await foto('adivinar'); }
        }
        await clic(p, '#tf-choice-ok'); continue;
      }
      if (t.fase === 'result') await p.evaluate(() => __tandaFinal.game.press());
      await p.waitForTimeout(25);
    }
    const s = await p.evaluate(() => __tandaFinal.game.score()); assert.ok(s.finished && s.kicks.home.length >= 3);
    assert.equal(pases, (s.kicks.home.length + s.kicks.away.length) * 2, 'dos traspasos por penal'); await cerrarEscenas(p);
    assert.match(await p.locator('#tf-final').innerText(), /jugador [12]/i);
  },
  /** Reflejos: uno prepara a escondidas, el otro ataja en vivo; los roles se alternan. */
  async reflejos(p, foto) {
    await ir(p, 'duel'); await visible(p, '#sc-duel'); await clic(p, '#sc-duel-form [type=submit]'); await visible(p, '[data-pm-start]'); await clic(p, '[data-pm-start]');
    const lados = [];
    for (let i = 0; i < 2500; i += 1) {
      const t = await p.evaluate(() => {
        const g = __tandaFinal.game, t = g?.turn; if (!t) return null;
        if (['dir', 'height', 'power'].includes(t.phase)) { const b = t.bars[t.phase], v = t.side === 'home' ? { dir: 0.7, height: 0.3, power: 0.5 }[t.phase] : 1; if (!b.fijo) { Object.defineProperty(b, 'value', { get: () => v }); b.fijo = true; } g.press(); }
        return { fase: t.phase, lado: t.side, n: g.score().kicks.home.length + g.score().kicks.away.length };
      });
      if (!t || t.fase === 'scene') break;
      if (t.fase === 'pass') { if (lados[t.n] === undefined) lados[t.n] = t.lado; await clic(p, '#tf-pass-ok'); }
      await p.waitForTimeout(20);
    }
    assert.ok(lados.length >= 6, `penales ${lados.length}`); lados.slice(1, 5).forEach((l, i) => assert.notEqual(l, lados[i], 'los roles se alternan'));
    await foto('festejo'); await cerrarEscenas(p);
  },
  /** Prácticas sin pasos intermedios, ajustes que quedan guardados y carteles sin km/h. */
  async practica(p, foto) {
    await ir(p, 'settings'); await visible(p, '#sc-settings');
    for (const estilo of ['clasico', 'cartoon']) if (await p.locator(`input[value="${estilo}"]`).count()) { await p.locator(`input[value="${estilo}"]`).check({ force: true }); }
    const elegido = await p.evaluate(() => [...document.querySelectorAll('#sc-settings input:checked')].map(i => i.value).join());
    await p.reload(); await p.waitForFunction(() => document.getElementById('tf-loading')?.hidden); await rapido(p); await ir(p, 'settings');
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#sc-settings input:checked')].map(i => i.value).join()), elegido, 'ajustes guardados');
    await clic(p, '#sc-settings [data-go="home"]');
    for (const modo of ['practice-kick', 'practice-save']) {
      await ir(p, 'training'); await visible(p, '#sc-training'); await p.locator(`input[name="mode"][value="${modo}"]`).check({ force: true }); await clic(p, '#tf-start'); await visible(p, '#tf-canvas');
      await p.evaluate(async () => { for (let i = 0; i < 500; i += 1) { const g = __tandaFinal.game; if (g.turn.phase === 'result') return; if (['dir', 'height', 'power'].includes(g.turn.phase)) g.press(); await new Promise(r => setTimeout(r, 16)); } throw new Error('sin resultado'); });
      await p.waitForTimeout(250); await foto(modo); assert.ok(!/km\/h/i.test(await p.locator('#tf-play').innerText()));
      await clic(p, '#tf-pause'); await visible(p, '#tf-pause-panel'); await clic(p, '#tf-menu-btn'); await visible(p, '#sc-training');
      await p.evaluate(() => [...document.querySelectorAll('[data-go="home"]')].find(b => b.offsetParent)?.click());
    }
  },
  /** Puntero común al patear y sólo los guantes al atajar, con mouse; el estilo descartado no se descarga. */
  async controles(p, foto) {
    const pedidos = []; p.on('request', r => pedidos.push(r.url()));
    const cursor = () => p.evaluate(() => { const c = document.getElementById('tf-canvas'); return { modo: c.dataset.cursor, css: getComputedStyle(c).cursor }; });
    const empezar = async modo => { await ir(p, 'training'); await visible(p, '#sc-training'); await p.locator(`input[name="mode"][value="${modo}"]`).check({ force: true }); await clic(p, '#tf-start'); await visible(p, '#tf-canvas'); };
    await empezar('practice-kick'); await p.waitForFunction(() => __tandaFinal.game.turn.phase === 'dir'); await p.waitForTimeout(150);
    const patear = await cursor(); assert.equal(patear.modo, 'arrow'); assert.ok(!/none|crosshair/.test(patear.css) && /url|default/.test(patear.css), patear.css); await foto('puntero');
    await clic(p, '#tf-pause'); await visible(p, '#tf-pause-panel'); await clic(p, '#tf-menu-btn'); await p.evaluate(() => [...document.querySelectorAll('[data-go="home"]')].find(b => b.offsetParent)?.click());
    await empezar('practice-save');
    const caja = await p.locator('#tf-canvas').boundingBox(); await p.mouse.move(caja.x + caja.width * 0.4, caja.y + caja.height * 0.45);
    await p.waitForFunction(() => document.getElementById('tf-canvas').dataset.cursor === 'gloves'); assert.equal((await cursor()).css, 'none', 'sin puntero sobre los guantes'); await foto('guantes');
    assert.ok(!pedidos.some(u => /sprites\/|recortado|anime\//.test(u)), 'no se descarga el generador de figuras que no se usa');
  },
  /** Todas las competiciones abren el selector por ligas y sólo ofrecen equipos admitidos; teclado y búsqueda. */
  async selector(p) {
    await ir(p, 'competitions'); const ids = await p.locator('.sc-comp').evaluateAll(n => n.map(x => x.dataset.id)); assert.ok(ids.length === 20 || (ids.length === 19 && !ids.includes('kings-cup')), 'con los datos de la V4 no hay clubes para la King’s Cup');
    await desborde(p, 'competiciones');
    for (const id of ids) {
      await clic(p, `.sc-comp[data-id="${id}"]`); await visible(p, '#sc-picker'); assert.ok(await p.locator('.sc-league-tile, .sc-team-tile').count() > 0, id);
      await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('#sc-picker')?.getClientRects().length);
    }
    await clic(p, '.sc-comp[data-id="champions"]'); await visible(p, '#sc-picker');
    await p.locator('#sc-picker input[type=search]').fill('real mad'); await p.waitForTimeout(250); assert.match(await p.locator('.sc-team-tile').first().innerText(), /Real Madrid/);
    await p.locator('#sc-picker input[type=search]').fill('river'); await p.waitForTimeout(250); assert.equal(await p.locator('.sc-team-tile').count(), 0, 'River no juega la Champions');
    const rotas = await p.evaluate(() => [...document.images].filter(i => i.complete && !i.naturalWidth && i.offsetParent).map(i => i.src)); assert.deepEqual(rotas, []);
  },
  /** Árabe: dirección, textos y tanda completa sin español a la vista. */
  async arabe(p, foto) {
    assert.equal(await p.evaluate(() => document.documentElement.dir), 'rtl');
    const vistos = [], leer = async () => vistos.push(await p.evaluate(() => document.querySelector('main').innerText));
    for (const n of ['duel', 'training', 'settings']) { await ir(p, n); await leer(); await desborde(p, n); await p.evaluate(() => [...document.querySelectorAll('[data-go="home"]')].find(b => b.offsetParent)?.click()); }
    await ir(p, 'competitions'); await leer(); await clic(p, '.sc-comp[data-id="mundial"]'); await leer(); await clic(p, '.sc-league-tile, .sc-team-tile'); await p.waitForTimeout(200);
    if (await p.locator('#sc-picker').isVisible()) { await leer(); await clic(p, '.sc-team-tile'); }
    await visible(p, '[data-lu-ok]'); await leer(); await foto('once'); await clic(p, '[data-lu-ok]'); await visible(p, '[data-cup-play]'); await leer();
    await clic(p, '[data-cup-play]'); await visible(p, '[data-pm-start]'); await leer(); await clic(p, '[data-pm-start]'); await jugar(p, false); await p.waitForTimeout(1200); await foto('escena'); await cerrarEscenas(p); await leer();
    const fugas = vistos.join('\n').split('\n').filter(l => /[áéíóúñ¿¡]|\b(de la|del|los|las|puntos|equipo|tanda|jugador|patea|elegí)\b/i.test(l) && !/^[\p{Lu}][\p{L}'’.-]*( [\p{L}'’.-]+){0,4}$/u.test(l.trim()));
    assert.deepEqual([...new Set(fugas)], [], 'textos en español');
  },
};
const ENTORNO = { copa: [1366, 860], eliminado: [390, 844], intuicion: [390, 844], reflejos: [820, 1180], practica: [1024, 760], controles: [1366, 800], selector: [375, 720], arabe: [390, 844] };

(async () => {
  const servidor = http.createServer((q, r) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith(path.sep)) f = path.join(f, 'index.html');
    fs.readFile(f, (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream' }).end(b));
  });
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + servidor.address().port, navegador = await chromium.launch(process.env.LAQP_CHROMIUM ? { executablePath: process.env.LAQP_CHROMIUM } : { channel: 'msedge' });
  const pedidos = process.argv.slice(2), nombres = Object.keys(CASOS).filter(n => !pedidos.length || pedidos.includes(n));
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  let fallas = 0;
  const correr = async nombre => {
    const [width, height] = ENTORNO[nombre], movil = width < 700, contexto = await navegador.newContext({ viewport: { width, height }, isMobile: movil, hasTouch: movil }), p = await contexto.newPage(), errores = [];
    p.on('pageerror', e => errores.push(e.message)); p.on('response', r => r.status() === 404 && errores.push('404 ' + r.url().slice(base.length)));
    await contexto.route(u => !u.href.startsWith(base) && u.protocol.startsWith('http'), r => r.abort());
    p.setDefaultTimeout(15000);
    const foto = n => (OUT ? p.screenshot({ path: path.join(OUT, `${nombre}-${n}.png`) }) : null);
    try {
      await p.goto(`${base}${nombre === 'arabe' ? '/ar' : ''}/games/shootout-cup/?debug`); await p.waitForFunction(() => document.getElementById('tf-loading')?.hidden && window.__tandaFinal, null, { timeout: 30000 });
      await rapido(p); await desborde(p, 'inicio'); await CASOS[nombre](p, foto, base); await desborde(p, 'final');
      assert.deepEqual(errores, [], 'errores en la consola'); console.log(`✔ ${nombre} (${width}×${height})`);
    } catch (e) { fallas += 1; console.log(`✖ ${nombre}: ${e.message}\n${(e.stack || '').split('\n').filter(l => l.includes('shootout-cup.browser')).slice(0, 3).join('\n')}\n${errores.join('\n')}`); if (OUT) await p.screenshot({ path: path.join(OUT, `${nombre}-falla.png`) }).catch(() => {}); }
    await contexto.close();
  };
  const cola = [...nombres];                  // de a tres: más pestañas dibujando a la vez saturan el equipo
  await Promise.all([0, 1, 2].map(async () => { while (cola.length) await correr(cola.shift()); }));
  await navegador.close(); servidor.close(); process.exitCode = fallas ? 1 : 0;
})();
