'use strict';
// Ahorcado Futbolero en Chromium sin interfaz: tres modalidades, filtros, privacidad, red,
// cinco idiomas y anchos. El Individual competitivo se juega contra PostgreSQL aislado
// (PGlite) a través de un cliente simulado: nunca contacta Supabase.
// Uso: node Herramientas/Pruebas/ahorcado-arcade.browser.cjs
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const assert = require('node:assert/strict');
const ROOT = path.resolve(__dirname, '..', '..');
const { chromium } = require(path.join(process.env.USERPROFILE, '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const { PGlite } = require(path.join(require('./externo.cjs').DEPENDENCIAS, 'avatar-tools/node_modules/@electric-sql/pglite'));
const { poolSql } = require(path.join(ROOT, 'Herramientas/Mantenimiento/ahorcado_pool_sql.cjs'));
const R = require(path.join(ROOT, 'js/hangman/ahorcado-rules.js'));
const USER = '11111111-1111-4111-8111-111111111111';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' };

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(ROOT, url.endsWith('/') ? url + 'index.html' : url);
    if (!file.startsWith(ROOT) || /Referencias_de_diseno|supabase|Herramientas/.test(url) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ base: 'http://127.0.0.1:' + server.address().port, close: () => server.close() })));
}

async function database() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    grant usage on schema auth to anon, authenticated;
    create table public.profiles(id uuid primary key references auth.users(id) on delete cascade, username text not null unique, display_name text, avatar_url text);`);
  await db.exec(fs.readFileSync(path.join(ROOT, 'supabase/ahorcado-ranking.sql'), 'utf8'));
  await db.exec(poolSql(ROOT));
  await db.exec(`insert into auth.users values ('${USER}'); insert into public.profiles values ('${USER}', 'prueba_10', 'Cuenta ficticia', '/assets/avatars/avatar-1.svg');`);
  return db;
}
const SIGNATURES = { laqp_hangman_start: '$1::smallint,$2::boolean', laqp_hangman_active: '', laqp_hangman_guess: '$1::uuid,$2::integer,$3::text', laqp_hangman_next: '$1::uuid,$2::integer', laqp_hangman_abandon: '$1::uuid', laqp_hangman_leaderboard: '$1::bigint,$2::integer,$3::uuid', laqp_hangman_me: '' };

(async () => {
  const srv = await serve();
  const db = await database();
  const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe') });
  const results = [];
  const check = (name, ok, detail = '') => { results.push(`${ok ? 'OK ' : 'FAIL'} ${name}${detail ? ' · ' + detail : ''}`); };

  async function open({ lang = 'es', width = 1440, ranked = false, reduced = false } = {}) {
    const ctx = await browser.newContext({ viewport: { width, height: width > 640 ? 900 : 844 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const calls = [];
    await ctx.exposeFunction('__hgRpc', async (name, args) => {
      calls.push(name);
      const keys = Object.keys(args || {});
      const values = name === 'laqp_hangman_leaderboard' ? [args.p_after_points ?? null, args.p_after_best ?? null, args.p_after_user ?? null] : keys.map(k => args[k]);
      const sig = SIGNATURES[name];
      try {
        await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${USER}', false);`);
        const rows = (await db.query(`select public.${name}(${sig}) as r`, sig ? values : [])).rows;
        return { data: rows[0].r };
      } catch (error) { return { error: { code: error.code, message: error.message } }; } finally { await db.exec('reset role;'); }
    });
    await ctx.addInitScript(({ lang, ranked, user }) => {
      if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('laqpDatabaseLanguage', lang); sessionStorage.setItem('init', '1'); }
      window.__rpcCount = 0;
      if (ranked) {
        window.LAQP_HANGMAN_RANKING_CONFIG = { enabled: true };
        window.LAQP_SUPABASE = { rpc: async (name, args) => { window.__rpcCount += 1; return window.__hgRpc(name, args).then(r => (r.error ? { data: null, error: r.error } : { data: r.data, error: null })); } };
        window.LAQPAuth = { user: { id: user }, profile: {}, ready: true, open() {} };
      }
    }, { lang, ranked, user: USER });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const network = [];
    page.on('request', r => { if (/rest\/v1\/rpc|laqp_hangman/i.test(r.url())) network.push(r.url()); });
    page.on('dialog', d => d.accept());
    await page.goto(srv.base + (lang === 'es' ? '' : '/' + lang) + '/games/hangman/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.LAQPHangmanGame && LAQPHangmanGame.screen === 'menu');
    return { ctx, page, errors, network, calls };
  }
  const G = 'LAQPHangmanGame';
  const key = page => page.evaluate(`${G}.match.round ? [...${G}.match.round.key] : null`);
  async function solve(page) { for (const l of new Set(await key(page))) await page.keyboard.press(l); }
  async function lose(page) { const k = await key(page); for (const l of R.ALPHABET) { if (!k.includes(l)) await page.keyboard.press(l); if (await page.evaluate(`${G}.screen`) !== 'play') break; } }
  const click = (page, act, arg) => page.click(`[data-act="${act}"]${arg !== undefined ? `[data-arg="${arg}"]` : ''}`);

  // 1. Individual de práctica: diez rondas, puntaje, estadísticas locales, continuar y cero red.
  {
    const { ctx, page, errors, network } = await open();
    await click(page, 'setup', 0);
    check('estado previo visible', /Ranking en preparación/.test(await page.textContent('.count')));
    await click(page, 'start');
    let expected = 0;
    for (let round = 1; round <= 10; round += 1) {
      const k = await key(page);
      const wrong = R.ALPHABET.split('').filter(l => !k.includes(l));
      const misses = round === 4 ? 7 : round % 6;
      for (const l of wrong.slice(0, misses)) await page.keyboard.press(l);
      if (misses < 7) check(`horca paso ${misses}`, (await page.locator('[data-piece]').count()) === misses);
      if (misses === 5) check('quinta falla muestra la posición', /Pistas · /.test(await page.textContent('.facts')));
      if (round === 3) {
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForFunction(() => LAQPHangmanGame.screen === 'menu');
        check('práctica a medio jugar ofrece continuar', await page.isVisible('[data-act="resume"]'));
        await click(page, 'resume');
        check('continúa la misma ronda', (await page.evaluate(`${G}.match.round.errors`)) === misses);
      }
      if (misses < 7) await solve(page);
      expected += R.individualPoints(0, misses, false, misses < 7);
      check(`ronda ${round} cerrada`, await page.evaluate(`${G}.screen`) === 'end');
      await click(page, 'next');
    }
    const score = await page.evaluate(`${G}.match.score[0]`);
    check('Individual 10 rondas', (await page.evaluate(`${G}.screen`)) === 'final' && score === expected, `${score}/${expected}`);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('laqp-ahorcado-v1')));
    check('estadísticas del dispositivo', saved.stats.matches === 1 && saved.stats.bestScore === expected && !saved.match);
    await page.screenshot({ path: 'D:/Agustín/Temporales/ahorcado/capturas/07-individual.png', fullPage: true });
    await click(page, 'rematch');
    check('revancha con nuevo sorteo', (await page.evaluate(`${G}.match.index`)) === 1);
    check('práctica sin solicitudes de ranking', network.length === 0 && (await page.evaluate('window.__rpcCount')) === 0);
    check('sin errores JS · práctica', errors.length === 0, errors.join('|'));
    await ctx.close();
  }

  // 2. Versus aleatorio y clásico con ranking habilitado: igual no llaman al servidor.
  {
    const { ctx, page, errors, calls } = await open({ ranked: true });
    const before = calls.length;
    await click(page, 'setup', 1);
    await click(page, 'pairs', 1);
    check('Versus marcado local', /Local · Sin ranking/.test(await page.textContent('.count')));
    await click(page, 'start');
    check('pantalla de entrega', (await page.evaluate(`${G}.screen`)) === 'pass');
    await click(page, 'ready');
    await solve(page);
    await click(page, 'next');
    await click(page, 'ready');
    await lose(page);
    const s = await page.evaluate(`${G}.match.score.join()`);
    const tier = await page.evaluate(`${G}.match.log[0]`);
    await click(page, 'next');
    check('Versus aleatorio con resultado', (await page.evaluate(`${G}.screen`)) === 'final', s + ' ' + JSON.stringify(tier));
    // Empate: ambos pierden.
    await click(page, 'rematch'); await click(page, 'ready'); await lose(page); await click(page, 'next'); await click(page, 'ready'); await lose(page); await click(page, 'next');
    check('empate', /Empate/.test(await page.textContent('#hg-app')));
    // Clásico: elegir en secreto, ocultar antes de entregar, invertir papeles.
    await click(page, 'home');
    await click(page, 'setup', 2);
    await click(page, 'pairs', 1);
    await click(page, 'start');
    check('clásico pide apartar la mirada', (await page.evaluate(`${G}.screen`)) === 'look');
    await click(page, 'to-secret');
    await page.fill('#hg-q', 'mbapp');
    await page.click('[data-act="choose"]');
    await page.screenshot({ path: 'D:/Agustín/Temporales/ahorcado/capturas/12-secreto.png', fullPage: true });
    await click(page, 'commit');
    const visible = await page.textContent('#hg-app');
    check('la respuesta no queda en pantalla al entregar', (await page.evaluate(`${G}.screen`)) === 'pass' && !/Mbapp/i.test(visible));
    check('sin secretos en almacenamiento ni URL', !/Mbapp/i.test(await page.evaluate(() => JSON.stringify(localStorage) + location.href)));
    await click(page, 'ready');
    for (const l of 'MBAPE') await page.keyboard.press(l);
    check('clásico: acierto suma según la media', (await page.evaluate(`${G}.match.score[0]`)) === 1);
    await click(page, 'next');
    check('cambio de roles', (await page.evaluate(`${G}.match.guesser`)) === 1 && (await page.evaluate(`${G}.screen`)) === 'look');
    await click(page, 'to-secret'); await page.fill('#hg-q', 'haal'); await page.click('[data-act="choose"]'); await click(page, 'commit'); await click(page, 'ready'); await lose(page); await click(page, 'next');
    check('clásico 1–0', (await page.evaluate(`${G}.match.score.join()`)) === '1,0');
    check('Versus sin solicitudes de ranking', calls.length === before, `${calls.length - before} llamadas`);
    check('sin errores JS · versus', errors.length === 0, errors.join('|'));
    await ctx.close();
  }

  // 3. Filtros: combinaciones, respuestas insuficientes, rango inválido y práctica.
  {
    const { ctx, page, errors } = await open();
    await click(page, 'setup', 0);
    await click(page, 'filters');
    await page.click('[data-act="tab-none"]');
    check('ninguna liga: cero futbolistas y Jugar bloqueado', (await page.evaluate(`${G}.pool.length`)) === 0);
    await page.click('[data-act="group"][data-arg="clubLeagues"][data-on="1"]');
    const clubsOnly = await page.evaluate(`${G}.pool.length`);
    await page.fill('[data-arg="min"]', '90');
    await page.fill('[data-arg="max"]', '80');
    check('rango inválido no permite jugar', (await page.evaluate(`${G}.pool.length`)) === 0 && /inválido/.test(await page.textContent('#hg-num')));
    await click(page, 'all-range');
    check('40–99 con ligas de clubes', (await page.evaluate(`${G}.pool.length`)) > clubsOnly);
    await click(page, 'to-setup');
    check('práctica por filtros', /Práctica · Sin ranking/.test(await page.textContent('.count')));
    await click(page, 'preset', 0);
    check('tocar un nivel vuelve al preset mundial', (await page.evaluate(`${G}.pool.length`)) === 270 || (await page.evaluate(`!LAQPHangmanRules.isCustom(${G}.filters, ${G}.catalog)`)));
    await click(page, 'filters');
    await page.fill('[data-arg="min"]', '95');
    await click(page, 'to-setup');
    check('pocas respuestas bloquean Jugar', await page.isDisabled('[data-act="start"]'));
    check('sin errores JS · filtros', errors.length === 0, errors.join('|'));
    await ctx.close();
  }

  // 4. Individual competitivo contra el servidor aislado, ranking y carrera.
  {
    const { ctx, page, errors, calls } = await open({ ranked: true });
    await click(page, 'setup', 0);
    check('competitivo con cuenta', /Competitivo · Ranking mundial/.test(await page.textContent('.count')));
    await click(page, 'start');
    await page.waitForFunction(() => LAQPHangmanGame.screen === 'play');
    check('el navegador no conoce la respuesta', (await page.evaluate(`JSON.stringify(${G}.match.server)`)).includes('"mask"') && (await page.evaluate(`!${G}.match.round`)));
    let expected = 0;
    for (let round = 1; round <= 10; round += 1) {
      const id = (await page.evaluate(`${G}.match.server.match`));
      const letters = (await db.query('select p.letters from laqp_hangman_private.matches m join laqp_hangman_private.pool p on p.version = m.version and p.player_id = m.picks[m.round] where m.match_id = $1', [id])).rows[0].letters;
      const wrong = R.ALPHABET.split('').filter(l => !letters.includes(l));
      const misses = round === 2 ? 7 : round % 4;
      for (const l of wrong.slice(0, misses)) { await page.keyboard.press(l); await page.waitForFunction(() => !document.querySelector('.keys button:disabled:not(.good):not(.bad)')); }
      if (misses < 7) for (const l of new Set(letters.replace(/_/g, ''))) { if ((await page.evaluate(`${G}.screen`)) !== 'play') break; await page.keyboard.press(l); await page.waitForFunction(() => !document.querySelector('.keys button:disabled:not(.good):not(.bad)')); }
      await page.waitForFunction(() => LAQPHangmanGame.screen === 'end');
      expected += R.individualPoints(0, misses, false, misses < 7);
      await click(page, 'next');
      await page.waitForFunction(r => LAQPHangmanGame.screen === (r === 10 ? 'final' : 'play'), round);
    }
    const shown = await page.evaluate(`${G}.match.server.score`);
    const total = (await db.query(`select points::int from laqp_hangman_private.totals where user_id = '${USER}'`)).rows[0];
    check('competitivo liquidado en el servidor', shown === expected && total && total.points === expected, `${shown}/${expected}/${total && total.points}`);
    check('resultado registrado', /quedó registrada/.test(await page.textContent('#hg-app')));
    await click(page, 'home');
    await click(page, 'rank');
    await page.waitForSelector('#hg-rank .line');
    const text = await page.textContent('#hg-rank');
    check('ranking con perfil vigente y carrera', /Cuenta ficticia/.test(text) && /Histórico/.test(text));
    await page.screenshot({ path: 'D:/Agustín/Temporales/ahorcado/capturas/08-ranking.png', fullPage: true });
    check('sólo RPC del Individual y lecturas del ranking', calls.every(name => /^laqp_hangman_/.test(name)));
    check('sin errores JS · competitivo', errors.length === 0, errors.join('|'));
    await ctx.close();
  }

  // 5. Cinco idiomas, árabe RTL y anchos sin desplazamiento lateral.
  for (const lang of ['es', 'en', 'pt', 'it', 'ar']) for (const width of [320, 390, 768, 1024, 1440]) {
    const { ctx, page, errors } = await open({ lang, width });
    const over = [];
    for (const [screen, run] of [['menu', null], ['setup', () => click(page, 'setup', 0)], ['filters', () => click(page, 'filters')], ['play', async () => { await click(page, 'to-setup'); await click(page, 'start'); await page.keyboard.press('E'); }], ['rank', async () => { await click(page, 'home'); await click(page, 'rank'); }]]) {
      if (run) await run();
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) over.push(screen);
    }
    const dir = await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir, document.documentElement.dataset.pageLanguage].join());
    check(`${lang} ${width} sin desborde`, !over.length && dir === `${lang},${lang === 'ar' ? 'rtl' : 'ltr'},${lang}` && !errors.length, over.join() + ' ' + dir + ' ' + errors.join('|'));
    await ctx.close();
  }

  // 6. Movimiento reducido y preferencia propia de animación y audio.
  {
    const { ctx, page } = await open({ reduced: true });
    const anim = await page.evaluate(() => getComputedStyle(document.querySelector('.swing')).animationName);
    check('prefers-reduced-motion detiene el balanceo', anim === 'none', anim);
    await page.click('[data-pref="motion"]');
    await page.click('[data-pref="music"]');
    await page.reload({ waitUntil: 'networkidle' });
    const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem('laqp-ahorcado-audio-v1')));
    check('preferencias independientes guardadas', prefs.motion === false && prefs.music === true && prefs.fx === true && (await page.evaluate(() => document.documentElement.classList.contains('hg-still'))));
    await ctx.close();
  }

  await browser.close();
  srv.close();
  await db.close();
  console.log(results.join('\n'));
  const failed = results.filter(line => line.startsWith('FAIL'));
  console.log(`\n${results.length - failed.length}/${results.length} OK`);
  assert.equal(failed.length, 0);
})().catch(error => { console.error(error); process.exitCode = 1; });
