'use strict';

// Run with node --test Herramientas/Pruebas/analytics.browser.cjs.
// Every request is fulfilled locally or aborted, including the GA4 collector.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')); }

const root = path.resolve(__dirname, '../..');
const origin = 'https://laqp.website';
const id = 'G-M7ZNDRZB27';
const consentKey = 'laqp_cookie_consent_v1';
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv', '.svg': 'image/svg+xml',
};
const tagFixture = `
  const commands = window.dataLayer;
  let configuration;
  function receive(command) {
    if (command[0] === 'config') configuration = { id: command[1], params: command[2] };
    if (command[0] === 'event' && configuration) {
      navigator.sendBeacon('https://www.google-analytics.com/g/collect?' +
        new URLSearchParams({tid: configuration.id, en: command[1], ...command[2]}));
    }
  }
  commands.forEach(receive);
  const push = commands.push.bind(commands);
  commands.push = (...items) => { items.forEach(receive); return push(...items); };
`;
let browser;

test.before(async () => {
  browser = await playwright.chromium.launch({
    ...(process.env.LAQP_CHROMIUM ? { executablePath: process.env.LAQP_CHROMIUM } : { channel: process.env.GA4_BROWSER || 'msedge' }), headless: true,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND'],
  });
});
test.after(async () => browser?.close());

async function site(t, { consent = true, overrides = {} } = {}) {
  const events = [];
  const tags = [];
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  if (consent !== null) {
    await context.addInitScript(({ origin, consentKey, consent }) => {
      if (location.origin === origin && !localStorage.getItem(consentKey)) {
        localStorage.setItem(consentKey, JSON.stringify({ analytics: consent }));
      }
    }, { origin, consentKey, consent });
  }
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === 'www.googletagmanager.com' && /\/gtag\/(js|destination)$/.test(url.pathname)) {
      tags.push(url.searchParams.get('id'));
      await route.fulfill({ contentType: 'text/javascript', body: tagFixture });
    } else if (url.hostname.endsWith('.google-analytics.com') && url.pathname.endsWith('/collect')) {
      events.push(Object.fromEntries(url.searchParams));
      await route.fulfill({ status: 204 });
    } else if ([origin, 'http://localhost'].includes(url.origin)) {
      const pathname = decodeURIComponent(url.pathname);
      let file = path.resolve(root, '.' + pathname);
      if (!file.startsWith(root + path.sep) && file !== root) return route.abort();
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (Object.hasOwn(overrides, pathname)) {
        return route.fulfill(overrides[pathname]);
      }
      if (fs.existsSync(file)) return route.fulfill({ path: file, contentType: mime[path.extname(file)] });
      if (request.isNavigationRequest()) {
        return route.fulfill({ path: path.join(root, '404.html'), status: 404, contentType: mime['.html'] });
      }
      await route.fulfill({ status: 404 });
    } else {
      await route.abort();
    }
  });
  const page = await context.newPage();
  return {
    page, context, events, tags,
    views: () => events.filter(event => event.en === 'page_view'),
    goto: relative => page.goto(origin + relative, { waitUntil: 'domcontentloaded', timeout: 20000 }),
  };
}

async function waitForViews(page, views, count) {
  await page.waitForFunction(number => window.dataLayer?.filter(command => command[1] === 'page_view').length >= number, count,
    { timeout: 12000 });
  await expect.poll(() => views().length, count);
}

// The collector POST is asynchronous even when the tag and route are local.
const expect = {
  async poll(read, target) {
    for (let attempts = 0; attempts < 100 && read() < target; attempts += 1) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.equal(read(), target);
  },
};

test('carga directa, recarga, rechazo y cambio de preferencia', async t => {
  const { page, goto, tags, views } = await site(t, { consent: null });
  await goto('/legal/cookies/');
  await page.locator('[data-cookie-choice="reject"]').click();
  assert.deepEqual(tags, []);
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.deepEqual(views(), []);
  await page.locator('[data-manage-analytics]').click();
  await page.locator('[data-cookie-choice="accept"]').click();
  await waitForViews(page, views, 1);
  assert.deepEqual(tags, [id]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => views().length, 2);
  await page.locator('[data-manage-analytics]').click();
  await page.locator('[data-cookie-choice="reject"]').click();
  await page.evaluate(() => window.LAQPAnalytics.pageView());
  assert.equal(await page.evaluate(key => window[key], 'ga-disable-' + id), true);
  assert.equal(views().length, 2);
  await page.locator('[data-manage-analytics]').click();
  await page.locator('[data-cookie-choice="accept"]').click();
  assert.equal(views().length, 2);
  await page.locator('[data-manage-analytics]').click();
  await page.locator('[data-cookie-choice="reject"]').click();
  await goto('/index.html');
  assert.equal(tags.length, 2);
  assert.equal(views().length, 2);
});


test('navegación por documentos conserva el referente y unifica la portada', async t => {
  const { page, goto, views } = await site(t);
  await goto('/index.html');
  await waitForViews(page, views, 1);
  assert.equal(views()[0].page_location, origin + '/');
  await page.locator('a[href="/games/"]').first().click();
  await page.waitForURL('**/games/');
  await expect.poll(() => views().length, 2);
  assert.equal(views()[1].page_referrer, origin + '/');
  await page.goBack();
  await expect.poll(() => views().length, 3);
  assert.equal(views()[2].page_location, origin + '/');
});

test('LAqP Draft mide una sola vista por partida y el servidor local no mide nada', async t => {
  const { page, goto, tags, views } = await site(t);
  await goto('/games/draft/');
  await waitForViews(page, views, 1);
  assert.equal(views()[0].page_location, origin + '/games/draft/');
  await page.locator('[data-draft-play]').first().click();
  await page.waitForTimeout(1500);
  assert.equal(views().length, 1);
  assert.deepEqual(tags, [id]);
  tags.length = 0; const vistas = views().length;
  await page.goto('http://localhost/index.html');
  assert.deepEqual(tags, []);
  assert.equal(views().length, vistas);
});

test('las pantallas de Shootout Cup y el inicio de Ahorcado son interacciones sin otra vista', async t => {
  const { page, goto, views } = await site(t);
  await goto('/games/shootout-cup/');
  await page.locator('[data-go="training"]').click();
  await page.waitForURL('**/games/shootout-cup/#entrenamiento');
  await page.locator('#sc-training').waitFor();
  await page.goBack();
  await page.locator('#sc-home').waitFor();
  await expect.poll(() => views().length, 1);
  await goto('/games/hangman/');
  await page.locator('[data-act="setup"][data-arg="0"]').click();
  await page.locator('[data-act="start"]').click();
  await page.locator('.keys').waitFor();
  await expect.poll(() => views().length, 2);
});

test('Top Global y modalidades Tier tienen vistas propias, con una sola vista al seguir un alias', async t => {
  const { page, goto, views } = await site(t);
  await goto('/games/tier-list/#juegos');
  await page.locator('#tier-lists[data-tier-view="juegos"]').waitFor();
  await waitForViews(page, views, 1);
  await page.evaluate(() => { location.hash = 'jugadores'; });
  await page.locator('#tier-lists[data-tier-view="jugadores"]').waitFor();
  await waitForViews(page, views, 2);
  await page.evaluate(() => { location.hash = 'community'; });
  await page.waitForURL('**/games/football-games-ranking/#community');
  await expect.poll(() => views().length, 3);
  assert.deepEqual(views().map(event => event.page_location), [
    origin + '/games/tier-list/#juegos',
    origin + '/games/tier-list/#jugadores',
    origin + '/games/football-games-ranking/#community',
  ]);
});

test('cada familia de páginas públicas carga una sola etiqueta y registra su vista', async t => {
  const { page, goto, tags, views } = await site(t);
  const routes = [
    '/404.html', '/about/', '/contact/', '/news/', '/faq/',
    '/spider-patch-db/', '/spider-patch-db/players/', '/spider-patch-db/teams/', '/spider-patch-db/competitions/',
    '/en/spider-patch-db/players/', '/managers/', '/managers/scaloni-2026/', '/tactics/', '/ar/tactics/',
    '/tactics/argentina-1986/', '/tools/scouting-master-league/', '/tools/pes-2018-rating-calculator/', '/tools/football-lineup-builder/',
    '/editors/miniface-studio/', '/editors/kit-color-studio/', '/editors/soundtrack-maker/',
    '/spider-patch/soundtracks/', '/spider-patch/soundtracks/rock-nacional/', '/games/', '/spider-patch/',
    '/spider-patch/2026/v4/pc/', '/en/spider-patch/2026/v4/pc/', '/pt/spider-patch/2026/v4/pc/',
    '/ar/spider-patch/2026/v4/pc/', '/it/spider-patch/2026/v4/pc/', '/en/tools/scouting-master-league/',
    '/guides/', '/guides/player-ratings-pes-2018/', '/account/', '/profile/',
    '/legal/privacy-policy/', '/legal/terms/', '/legal/dmca/',
  ];
  for (const [index, route] of routes.entries()) {
    assert.equal((await goto(route)).status(), 200, route);
    await expect.poll(() => views().length, index + 1);
    assert.equal(views()[index].page_location, origin + route);
    assert.equal(tags.length, index + 1, route);
  }
});

test('un clic de descarga de Spider Patch conserva su evento y no abre otra vista local', async t => {
  const { page, goto, events, views } = await site(t);
  await goto('/spider-patch/2026/v4/pc/');
  await waitForViews(page, views, 1);
  await page.locator('a[href*="sharemods.com"]').first().click();
  await expect.poll(() => events.filter(event => event.en === 'external_download_click').length, 1);
  assert.equal(views().length, 1);
});

test('el redireccionamiento del subdominio mantiene UTMs válidas y omite datos ajenos', async () => {
  const { canonicalEntry } = await import('../../draft/release/subdomain/redirect.js');
  const link = canonicalEntry('https://draft.laqp.website/clasico/?utm_source=youtube&utm_campaign=draft%2Fv1&email=demo%40example.invalid');
  assert.equal(link, origin + '/draft/clasico/?utm_source=youtube&utm_campaign=draft%2Fv1');
});

test('enlaces anteriores de descarga, tutorial y artículo conservan la campaña al llegar al destino', async t => {
  const { page, goto, views } = await site(t);
  const campaign = '?utm_source=youtube&utm_campaign=spider%2Fv4';
  for (const [index, [alias, target, hash]] of [
    ['/download/laqp-sp-2026-v4-pc/', '/spider-patch/2026/v4/pc/', ''],
    ['/tutorials.html', '/guides/', '#videos'],
    ['/articulo.html?id=sistema-medias-pes-2018', '/guides/player-ratings-pes-2018/', '#faq'],
  ].entries()) {
    const source = new URL(origin + alias);
    for (const [name, value] of new URLSearchParams(campaign)) source.searchParams.set(name, value);
    source.searchParams.set('email', 'demo@example.invalid');
    source.hash = hash;
    await goto(source.pathname + source.search + source.hash).catch(error => {
      if (!error.message.includes('net::ERR_ABORTED')) throw error;
    });
    await page.waitForURL(url => url.pathname === target && url.hash === hash && url.searchParams.get('utm_source') === 'youtube');
    await expect.poll(() => views().length, index + 1);
    // La medición nunca recibe parámetros ajenos (acá, un correo).
    assert.equal(views()[index].page_location, origin + target + campaign);
  }
});

test('el alta voluntaria conserva campaña y omite parámetros ajenos', async t => {
  const { page, goto, views } = await site(t);
  await goto('/?utm_source=youtube&utm_medium=video&utm_campaign=spider%2Fv4&email=demo%40example.invalid#access_token=no');
  await waitForViews(page, views, 1);
  assert.equal(views()[0].tid, id);
  assert.equal(views()[0].page_location, origin + '/?utm_source=youtube&utm_medium=video&utm_campaign=spider%2Fv4');
});

test('base de datos distingue vistas de cambios de filtro y restaura el historial', async t => {
  const { page, goto, views } = await site(t);
  await goto('/spider-patch-db/');
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.loaded, null, { timeout: 20000 });
  await waitForViews(page, views, 1);
  await page.evaluate(() => showAllPlayers());
  await waitForViews(page, views, 2);
  await page.locator('#flt-name').fill('Messi');
  await page.evaluate(() => showTeamsView());
  await waitForViews(page, views, 3);
  await page.goBack();
  await waitForViews(page, views, 4);
  assert.deepEqual(views().map(item => new URL(item.page_location).pathname),
    ['/spider-patch-db/', '/spider-patch-db/players/', '/spider-patch-db/teams/', '/spider-patch-db/players/']);
  assert.equal(views()[3].page_referrer, origin + '/spider-patch-db/teams/');
});

