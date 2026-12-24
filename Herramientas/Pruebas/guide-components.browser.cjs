// Vista temporal generada por test_guide_components.py --preview. Sin publicación.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')); }
const root = path.resolve(__dirname, '../..');
const output = path.join(require('./externo.cjs').SALIDAS, 'guide-components');
const preview = '/__vista/preview.html';

(async () => {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = pathname === preview ? path.join(output, 'preview.html') : path.resolve(root, '.' + pathname, pathname.endsWith('/') ? 'index.html' : '');
    if (pathname !== preview && !file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
    res.setHeader('Content-Type', ({ '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' })[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await playwright.chromium.launch({headless:true,...(process.env.LAQP_CHROMIUM?{executablePath:process.env.LAQP_CHROMIUM}:{channel:'msedge'})});
    const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    const errors = [], resources = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => resources.push(req.url()));
    // Evitar peticiones de analítica y servicios ajenos durante pruebas locales.
    await context.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base + preview);
      await page.locator('[data-component-ready=true]').first().waitFor();
      const reject = page.locator('[data-cookie-choice="reject"]');
      if (await reject.isVisible()) await reject.click();
      const host = page.locator('[data-guide-component]').first();
      await host.locator('input').fill("D:\\Minifaces á [1] O'Brien $() ` ’");
      await host.locator('button[type=submit]').click();
      assert.match(await host.locator('textarea').inputValue(), /FromBase64String/);
      assert.equal(await page.locator('[data-guide-component]').nth(1).locator('.gl-component-result').isVisible(), false);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `overflow ${width}`);
      assert.equal(await host.locator('button[type=submit]').evaluate(el => el.getBoundingClientRect().height >= 44), true);
      if ([390, 1440].includes(width)) { await host.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(output, `component-${width}.png`), fullPage: true }); }
    }
    console.log('PASS seis anchos; código desplazable dentro del campo; instancias independientes');
    const host = page.locator('[data-guide-component]').first();
    await host.locator('[data-copy]').click();
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'), await host.locator('textarea').inputValue());
    assert.match(await host.locator('[role=status]').textContent(), /Código copiado/);
    await host.locator('input').fill('ruta relativa');
    assert.equal(await host.locator('.gl-component-result').isVisible(), false);
    await host.locator('input').focus(); await page.keyboard.press('Enter');
    assert.equal(await host.locator('input').getAttribute('aria-invalid'), 'true');
    assert.match(await host.locator('[role=status]').textContent(), /ruta completa/);
    await host.locator('input').fill('D:\\Mis Minifaces');
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    assert.equal(await host.locator('.gl-component-result').isVisible(), true);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } }));
    await host.locator('[data-copy]').click();
    assert.match(await host.locator('[role=status]').textContent(), /No pudimos copiar/);
    assert.equal(await host.locator('textarea').evaluate(el => el.selectionEnd === el.value.length), true);
    console.log('PASS portapapeles real, error de copia, validación y teclado');
    resources.length = 0;
    const guides = JSON.parse(fs.readFileSync(path.join(root, 'database/guias.json'), 'utf8'));
    for (const guide of guides) {
      assert.equal((await page.goto(base + '/guia/' + guide.id + '/')).status(), 200);
      assert.equal(await page.locator('h1').textContent(), guide.title);
    }
    assert.equal(resources.some(url => /guide-components/.test(url)), false);
    const noJS = await browser.newContext({ javaScriptEnabled: false });
    const staticPage = await noJS.newPage(); await staticPage.goto(base + preview);
    assert.match(await staticPage.locator('[data-guide-component]').first().textContent(), /necesita JavaScript/);
    assert.equal(await staticPage.locator('[data-guide-component] button').count(), 0);
    await noJS.close();
    const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const touch = await touchContext.newPage();
    await touch.goto(base + preview);
    const touchHost = touch.locator('[data-component-ready=true]').first(); await touchHost.waitFor();
    const reject = touch.locator('[data-cookie-choice="reject"]'); if (await reject.isVisible()) await reject.tap();
    await touchHost.locator('input').fill('D:\\Minifaces');
    await touchHost.locator('button[type=submit]').tap();
    assert.equal(await touchHost.locator('textarea').isVisible(), true);
    await touchContext.close();
    assert.deepEqual(errors, []);
    console.log('PASS seis guías sin recursos adicionales, fallback sin JS, pulsación móvil y sin errores JS');
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
