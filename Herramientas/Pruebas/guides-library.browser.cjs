/* Local browser checks. Usage: NODE_PATH=<playwright packages> node this-file.
   Start a static server on 8765 first. Never touches production. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')); }
const root = path.resolve(__dirname, '../..');
let base = process.env.GUIDES_TEST_URL;
const output = path.join(require('./externo.cjs').SALIDAS, 'Guias/visual');
const rutas = JSON.parse(fs.readFileSync(path.join(root, 'Herramientas/Recursos/rutas.json'), 'utf8'));
const guides = JSON.parse(fs.readFileSync(path.join(root, 'database/guias.json'), 'utf8'));

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const target = path.resolve(root, '.' + pathname, pathname.endsWith('/') ? 'index.html' : '');
    if (!target.startsWith(root + path.sep) || !fs.existsSync(target)) { response.writeHead(404).end(); return; }
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
    response.setHeader('Content-Type', types[path.extname(target)] || 'application/octet-stream');
    fs.createReadStream(target).pipe(response);
  });
  if (!base) { await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}`; }
  const browser = await playwright.chromium.launch(process.env.LAQP_CHROMIUM ? { executablePath: process.env.LAQP_CHROMIUM } : { headless: true, channel: process.env.GUIDES_BROWSER || 'msedge' });
  try {
    const context = await browser.newContext();
    await context.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      for (const route of ['/guides/', '/guides/configure-kits-pes-2018/']) {
        await page.goto(base + route);
        await page.waitForTimeout(500);
        const cookieReject = page.locator('[data-cookie-choice="reject"]');
        if (await cookieReject.isVisible()) await cookieReject.click();
        const overflow = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
        assert.ok(overflow.scroll <= overflow.width + 1, `${width} ${route}: horizontal overflow ${JSON.stringify(overflow)}`);
        if (route === '/guides/') {
          await page.locator('#guide-search:not([hidden])').waitFor();
          assert.equal(await page.locator('#guide-results .gl-card').count(), guides.length);
        } else {
          const clipped = await page.locator('.gl-figure img').evaluateAll(images => images.some(img => getComputedStyle(img).objectFit === 'cover'));
          assert.equal(clipped, false, 'figures must not crop');
          if (width < 1180) {
            assert.equal(await page.locator('.header-nav').isVisible(), false);
            await page.locator('.header-menu-toggle').click();
            assert.equal(await page.locator('.header-nav').isVisible(), true);
            await page.keyboard.press('Escape');
            assert.equal(await page.locator('.header-menu-toggle').getAttribute('aria-expanded'), 'false');
          }
        }
        if ([390, 1440].includes(width)) await page.screenshot({ path: path.join(output, `${route.includes('/guia/') ? 'kits' : 'biblioteca'}-${width}.png`), fullPage: true });
      }
      console.log(`PASS responsive ${width}px`);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    for (const guide of guides) {
      const response = await page.goto(base + '/guides/' + rutas.guias[guide.id] + '/');
      assert.equal(response.status(), 200);
      assert.equal(await page.locator('h1').textContent(), guide.title);
      assert.equal(await page.locator('[data-laqp-comments]').count(), 0);
      assert.equal(await page.locator('.gl-toc').count(), 0);
    }
    console.log('PASS published articles, semantic structure, contextual resources and no active comments');
    await page.goto(base + '/guides/');
    await page.locator('#guide-search:not([hidden])').waitFor();
    const query = page.locator('#guide-query');
    const scope = page.locator('#guide-scope');
    await query.fill('camisetas');
    await scope.selectOption('title');
    assert.equal(await page.locator('#guide-results .gl-card').count(), 0);
    await scope.selectOption('content');
    assert.equal(await page.locator('#guide-results .gl-card').count(), 1);
    assert.ok(await page.locator('#guide-results mark').count() > 0);
    await scope.selectOption('all');
    assert.equal(await page.locator('#guide-results .gl-card').count(), 1);
    await query.fill('kits'); await scope.selectOption('title');
    assert.equal(await page.locator('#guide-results .gl-card').count(), 1);
    await scope.selectOption('all');
    await query.fill('EDICION'); await page.locator('#guide-search button[type=submit]').click();
    assert.ok(await page.locator('#guide-results .gl-card').count() > 0);
    await page.locator('#guide-clear').click();
    assert.equal(await page.locator('#guide-platform,#guide-category').count(),0);
    await query.fill('camisetas'); await page.locator('#guide-search button[type=submit]').click();
    await page.reload(); await page.locator('#guide-search:not([hidden])').waitFor();
    assert.equal(await page.locator('#guide-query').inputValue(),'camisetas');
    assert.equal(await page.locator('#guide-results .gl-card').count(),1);
    await page.locator('#guide-clear').click(); await page.goBack();
    assert.equal(await page.locator('#guide-query').inputValue(),'camisetas');
    await page.locator('#guide-clear').click();
    await query.fill('<img src=x onerror=alert(1)>'); await page.locator('#guide-search button[type=submit]').click();
    assert.equal(await page.locator('#guide-results img[src=x]').count(), 0);
    console.log('PASS search scopes, accents, no redundant filters, persistence and safe query');
    await page.locator('#guide-clear').click();
    const fullCard=page.locator('#guide-results .gl-card-link').first();
    const destination=await fullCard.getAttribute('href');
    await fullCard.click({position:{x:4,y:4}});
    await page.waitForURL(base+destination);
    assert.equal(await page.locator('.gl-toc').count(),0);
    await page.goto(base+'/guides/');await page.locator('#guide-search:not([hidden])').waitFor();
    await page.locator('#guide-query').fill('medias');await page.locator('#guide-search button[type=submit]').click();
    const found=page.locator('#guide-results .gl-card-link[href="/guides/player-ratings-pes-2018/"]');await found.focus();await page.keyboard.press('Enter');
    await page.waitForURL('**/guides/player-ratings-pes-2018/');
    assert.equal(await page.locator('.gl-resources').count(),1);
    assert.equal(await page.locator('a[href="/tools/pes-2018-rating-calculator/"]').filter({hasText:'Abrir la calculadora'}).count(),1);
    assert.equal(await page.locator('.gl-toc').count(),0);
    for(const width of [390,1440]) {await page.setViewportSize({width,height:1000});await page.screenshot({path:path.join(output,'recursos-'+width+'.png'),fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
    console.log('PASS whole-card padding click, searched card keyboard navigation, conditional resources without duplicate links');

    await page.goto(base + '/guides/configure-kits-pes-2018/');
    const image = page.locator('[data-guide-zoom]').first();
    await image.click(); assert.equal(await page.locator('dialog').isVisible(), true);
    await page.keyboard.press('Escape'); assert.equal(await page.locator('dialog').isVisible(), false);
    assert.equal(await image.evaluate(el => el === document.activeElement), true);
    await image.click(); await page.locator('dialog button').click();
    assert.equal(await page.locator('dialog').isVisible(), false);
    await page.waitForFunction(() => document.activeElement?.matches('[data-guide-zoom]'));
    const summary = page.locator('[data-nav-group=tools] summary');
    await summary.focus(); await page.waitForFunction(() => document.activeElement?.matches('[data-nav-group=tools] summary')); await page.keyboard.press('Enter');
    await page.locator('[data-nav-group=tools][open]').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await summary.evaluate(el => el === document.activeElement), true);
    await page.screenshot({path:path.join(output,'articulo-1440.png')});
    console.log('PASS image zoom, close button, Escape, focus and keyboard dropdown');
    await page.goto(base + '/tutorials.html#videos'); await page.waitForURL('**/guides/#videos');
    assert.ok(await page.locator('#videos a').count() > 0);
    await page.goto(base + '/articulo.html?id=importar-kits-pes-2018'); await page.waitForURL('**/guides/configure-kits-pes-2018/');
    await page.goto(base + '/articulo.html?id=unknown'); await page.waitForURL('**/guides/');
    const noJS = await browser.newContext({ javaScriptEnabled: false });
    await noJS.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    const staticPage = await noJS.newPage(); await staticPage.goto(base + '/guides/');
    assert.equal(await staticPage.locator('#guide-results .gl-card').count(), guides.length);
    assert.equal(await staticPage.locator('#guide-search').isVisible(), false);
    await staticPage.goto(base + '/guides/configure-kits-pes-2018/');
    assert.ok(await staticPage.locator('.gl-figure').count() > 0);
    console.log('PASS legacy routes, video references and static HTML without JS');
    await page.setViewportSize({width:390,height:900});
    await page.goto(base + '/guides/configure-kits-pes-2018/');
    await page.locator('.gl-figure').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({path:path.join(output,'kits-lectura-390.png')});
    await page.setViewportSize({width:1440,height:1000});
    for (const route of ['/index.html','/spider-patch-db/','/tools/pes-2018-rating-calculator/','/account/','/spider-patch/']) {
      await page.goto(base + route); await page.locator('#header.site-header-v2').waitFor();
      assert.equal(await page.locator('.header-nav a[href="/guides/"]').count(),1);
    }
    console.log('PASS shared header on home, database, calculator, account and downloads');
    const touchContext = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    await touchContext.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    const touch = await touchContext.newPage(); await touch.goto(base + '/guides/configure-kits-pes-2018/');
    const reject = touch.locator('[data-cookie-choice="reject"]');
    if (await reject.isVisible()) await reject.tap();
    await touch.locator('.header-menu-toggle').tap();
    assert.equal(await touch.locator('.header-nav').isVisible(),true);
    await touch.locator('.header-menu-toggle').tap();
    await touch.locator('[data-guide-zoom]').first().tap();
    assert.equal(await touch.locator('dialog').isVisible(),true);
    await touch.locator('dialog button').tap();
    assert.equal(await touch.locator('dialog').isVisible(),false);
    await touchContext.close();
    console.log('PASS touch menu and image zoom');
    assert.deepEqual(errors, []);
    console.log('PASS no uncaught browser errors');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
