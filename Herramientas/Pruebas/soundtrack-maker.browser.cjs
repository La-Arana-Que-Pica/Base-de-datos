'use strict';
// Prueba local y aislada de Soundtrack Maker en Chrome: importar MP3 (ffmpeg genera los de prueba), avisos, orden,
// edición y generación del CPK, que después se revisa por dentro. Sin pedidos externos ni escrituras en producción.
// Uso: node Herramientas/Pruebas/soundtrack-maker.browser.cjs [carpeta para capturas]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')); }
const root = path.resolve(__dirname, '../..');
const shots = process.argv[2];

function makeFixtures(dir) {
  const names = [];
  for (let i = 1; i <= 13; i++) {
    const file = path.join(dir, `pista_${String(i).padStart(2, '0')}.mp3`);
    const title = i === 3 ? 'Canción ñandú & más' : `Tema ${i}`;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${200 + i * 37}:duration=${2 + (i % 3)}:sample_rate=44100`, '-ac', '2',
      '-metadata', `title=${title}`, '-metadata', `artist=Artista ${i}`, '-id3v2_version', '3', '-b:a', '128k', file]);
    names.push(file);
  }
  fs.writeFileSync(path.join(dir, 'no_es_mp3.wav'), Buffer.alloc(64));
  fs.copyFileSync(names[0], path.join(dir, 'repetida.mp3'));
  return names;
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'laqp-soundtrack-'));
  const mp3s = makeFixtures(tmp);
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = path.resolve(root, '.' + pathname, pathname.endsWith('/') ? 'index.html' : '');
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404).end(); return; }
    response.setHeader('Content-Type', ({ '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' })[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await playwright.chromium.launch({ headless: true, channel: 'chrome' });
    const context = await browser.newContext({ acceptDownloads: true });
    await context.route('**/*', route => (route.request().url().startsWith(base + '/') ? route.continue() : route.abort()));
    const page = await context.newPage();
    const errors = [], missing = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.url().startsWith(base + '/') && r.status() >= 400) missing.push(r.status() + ' ' + r.url()); });
    await page.setViewportSize({ width: 1440, height: 900 });
    page.on('dialog', dialog => dialog.accept());
    await page.goto(base + '/editors/soundtrack-maker/');
    await page.waitForSelector('body[data-ready=true]');
    const reject = page.locator('[data-cookie-choice=reject]');
    if (await reject.count()) await reject.first().click();

    // Navegación: Explorar y Herramientas, con la página activa dentro de Herramientas.
    await page.waitForSelector('[data-nav-group=tools]');
    assert.deepEqual(await page.locator('.header-nav details summary').allTextContents().then(t => t.map(s => s.replace(/\s*⌄\s*$/, '').trim())), ['Explorar', 'Herramientas']);
    assert.equal(await page.locator('[data-nav-group=tools] a[aria-current=page]').textContent(), 'Soundtrack Maker');
    assert.deepEqual(await page.locator('[data-nav-group=tools] a').allTextContents(), ['Creador de alineaciones', 'Scouting Master League', 'Calculadora de medias', 'Miniface Studio', 'Kit Color Studio', 'Soundtrack Maker']);

    // Colección vacía al empezar.
    assert.equal(await page.locator('#sm-count').textContent(), '0/32');
    assert.ok(await page.locator('#sm-empty').isVisible());
    assert.ok(await page.locator('#sm-generate').isDisabled());
    if (shots) await page.screenshot({ path: path.join(shots, 'soundtrack-vacio.png'), fullPage: false });

    // 11 canciones: falta una para el mínimo.
    await page.setInputFiles('#sm-file', mp3s.slice(0, 11));
    await page.waitForFunction(() => document.querySelector('#sm-count').textContent === '11/32');
    assert.ok(await page.locator('#sm-generate').isDisabled());
    assert.match(await page.locator('#sm-summary').textContent(), /Faltan 1/);
    assert.equal(await page.locator('.sm-song').nth(2).locator('[data-field=title]').inputValue(), 'Canción ñandú & más');
    assert.equal(await page.locator('.sm-song').nth(2).locator('[data-field=artist]').inputValue(), 'Artista 3');

    // Repetida y no MP3: se rechazan con aviso; la 12.ª entra.
    await page.setInputFiles('#sm-file', [path.join(tmp, 'repetida.mp3'), path.join(tmp, 'no_es_mp3.wav'), mp3s[11]]);
    await page.waitForFunction(() => document.querySelector('#sm-count').textContent === '12/32');
    const status = await page.locator('#sm-status').textContent();
    assert.match(status, /Ya estaban en la colección: repetida\.mp3/);
    assert.match(status, /No son MP3: no_es_mp3\.wav/);
    assert.ok(await page.locator('#sm-generate').isEnabled());

    // Orden y edición: la 1.ª baja un lugar; un título vacío bloquea; un título largo avisa.
    await page.locator('.sm-song').first().locator('[data-action=down]').click();
    assert.equal(await page.locator('.sm-song').first().locator('[data-field=title]').inputValue(), 'Tema 2');
    const fourth = page.locator('.sm-song').nth(3).locator('[data-field=title]');
    await fourth.fill('');
    assert.ok(await page.locator('#sm-generate').isDisabled());
    assert.ok(await page.locator('.sm-song.has-error').count() === 1);
    await fourth.fill('Mi tema editado');
    await page.locator('.sm-song').nth(4).locator('[data-field=artist]').fill('A'.repeat(70));
    assert.match(await page.locator('.sm-song').nth(4).locator('.sm-song-issues').textContent(), /se recortará/);
    await page.locator('.sm-song').nth(4).locator('[data-field=artist]').fill('Artista largo');
    // Teclado sobre la manija: la última sube un lugar.
    await page.locator('.sm-song').nth(11).locator('.sm-handle').focus();
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.locator('.sm-song').nth(10).locator('[data-field=title]').inputValue(), 'Tema 12');
    // Quitar y volver a agregar.
    await page.locator('.sm-song').nth(11).locator('[data-action=remove]').click();
    assert.equal(await page.locator('#sm-count').textContent(), '11/32');
    await page.setInputFiles('#sm-file', [mp3s[12]]);
    await page.waitForFunction(() => document.querySelector('#sm-count').textContent === '12/32');
    if (shots) await page.screenshot({ path: path.join(shots, 'soundtrack-lista.png'), fullPage: false });
    // Mayúscula con tilde: el juego no arranca (SND-08). Se bloquea y «Corregir» la cambia por la letra sin tilde.
    const artist6 = page.locator('.sm-song').nth(5).locator('[data-field=artist]');
    await artist6.fill('Árbol');
    assert.ok(await page.locator('#sm-generate').isDisabled(), 'con «Á» no se puede generar');
    assert.match(await page.locator('.sm-song').nth(5).locator('.sm-song-issues').textContent(), /«Á»/);
    assert.ok(await page.locator('#sm-fix-all').isVisible());
    await page.locator('.sm-song').nth(5).locator('[data-action=fix-text]').click();
    assert.equal(await artist6.inputValue(), 'Arbol');
    assert.ok(await page.locator('#sm-generate').isEnabled());
    assert.ok(await page.locator('#sm-fix-all').isHidden());
    await page.locator('.sm-song').nth(6).locator('[data-field=title]').fill('ÑANDÚ’s');
    await page.click('#sm-fix-all');
    assert.equal(await page.locator('.sm-song').nth(6).locator('[data-field=title]').inputValue(), "NANDU's");
    await page.locator('.sm-song').nth(6).locator('[data-field=title]').fill('Tema 7');
    await artist6.fill('Artista 6');
    const titlesNow = () => page.locator('.sm-song [data-field=title]').evaluateAll(inputs => inputs.map(i => i.value));
    const artistsNow = () => page.locator('.sm-song [data-field=artist]').evaluateAll(inputs => inputs.map(i => i.value));

    // Ordenar alfabéticamente (por título y por artista) y deshacer.
    const beforeSort = await titlesNow();
    await page.click('#sm-sort');
    await page.click('#sm-sort-menu [data-sort=title]');
    const byTitle = await titlesNow();
    const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true, ignorePunctuation: true });
    assert.deepEqual(byTitle, [...beforeSort].sort(collator.compare));
    assert.ok(await page.locator('#sm-sort-undo').isVisible());
    await page.click('#sm-sort-undo');
    assert.deepEqual(await titlesNow(), beforeSort);
    await page.click('#sm-sort');
    await page.click('#sm-sort-menu [data-sort=artist]');
    const byArtist = await artistsNow();
    assert.deepEqual(byArtist, [...byArtist].sort(collator.compare));
    await page.click('#sm-sort-undo');
    assert.deepEqual(await titlesNow(), beforeSort);

    // Mover escribiendo la posición: la 1.ª pasa a ser la 5.ª.
    const first = beforeSort[0];
    await page.locator('.sm-song').first().locator('.sm-song-num').fill('5');
    await page.keyboard.press('Enter');
    assert.equal((await titlesNow())[4], first);
    assert.equal(await page.locator('.sm-song').nth(4).locator('.sm-song-num').inputValue(), '5');

    // Intercambiar la 1.ª con la 3.ª con el botón ⇅.
    const pre = await titlesNow();
    await page.locator('.sm-song').nth(0).locator('[data-action=swap]').click();
    assert.ok(await page.locator('.sm-song.is-swap-source').count() === 1);
    await page.locator('.sm-song').nth(2).locator('[data-action=swap]').click();
    const post = await titlesNow();
    assert.equal(post[0], pre[2]);
    assert.equal(post[2], pre[0]);
    assert.ok(await page.locator('.sm-song.is-swap-source').count() === 0);
    // Esc cancela un intercambio a medio elegir.
    await page.locator('.sm-song').nth(1).locator('[data-action=swap]').click();
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('.sm-song.is-swap-source').count() === 0);

    // Guardar el proyecto, recargar la página (se pierde todo) y abrirlo: vuelve igual.
    const orderBeforeSave = await titlesNow();
    const artistsBeforeSave = await artistsNow();
    const [projectDownload] = await Promise.all([page.waitForEvent('download'), page.click('#sm-project-save')]);
    assert.match(projectDownload.suggestedFilename(), /\.laqpst$/);
    const projectPath = path.join(tmp, projectDownload.suggestedFilename());
    await projectDownload.saveAs(projectPath);
    await page.reload();
    await page.waitForSelector('body[data-ready=true]');
    assert.equal(await page.locator('#sm-count').textContent(), '0/32');
    await page.setInputFiles('#sm-project-file', projectPath);
    await page.waitForFunction(() => document.querySelector('#sm-count').textContent === '12/32');
    assert.deepEqual(await titlesNow(), orderBeforeSave);
    assert.deepEqual(await artistsNow(), artistsBeforeSave);
    assert.match(await page.locator('#sm-source-list').textContent(), /Se recuperaron/);
    assert.ok(await page.locator('#sm-generate').isEnabled());
    if (shots) await page.screenshot({ path: path.join(shots, 'soundtrack-proyecto.png'), fullPage: false });

    const expectedTitles = await page.locator('.sm-song [data-field=title]').evaluateAll(inputs => inputs.map(i => i.value));

    // Con la lista recorrida hasta el final, el panel de generación sigue a la vista (escritorio).
    await page.locator('.sm-song').last().scrollIntoViewIfNeeded();
    const box = await page.locator('#sm-generate').boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= 900, `botón Generar fuera de la vista: ${JSON.stringify(box)}`);

    // Generar y descargar.
    await page.fill('#sm-cpk-name', 'Mi Soundtrack');
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#sm-generate')]);
    assert.equal(download.suggestedFilename(), 'Mi_Soundtrack.cpk');
    const cpkPath = path.join(tmp, download.suggestedFilename());
    await download.saveAs(cpkPath);
    await page.waitForSelector('#sm-result:not([hidden])');
    if (shots) await page.screenshot({ path: path.join(shots, 'soundtrack-generado.png'), fullPage: false });

    // Revisión del CPK por dentro (TOC → archivos; ACB; MD5 del AWB; orden de Playlist.xml).
    const load = f => import(pathToFileURL(path.join(root, 'js/soundtrack-maker', f)).href);
    const { readUtf } = await load('utf.js');
    const { inspectAcb } = await load('bank.js');
    const cpk = fs.readFileSync(cpkPath);
    const header = readUtf(new Uint8Array(cpk.subarray(16, 16 + Number(cpk.readBigUInt64LE(8))))).rows[0];
    const tocOffset = Number(header.TocOffset);
    const toc = readUtf(new Uint8Array(cpk.subarray(tocOffset + 16, tocOffset + 16 + Number(cpk.readBigUInt64LE(tocOffset + 8)))));
    const files = Object.fromEntries(toc.rows.map(r => {
      const dir = r.DirName ?? toc.columns.find(c => c.name === 'DirName').value;
      const start = 0x800 + Number(r.FileOffset);
      return [`${dir}/${r.FileName}`, cpk.subarray(start, start + r.FileSize)];
    }));
    assert.deepEqual(Object.keys(files).sort(), ['common/sound/menu/acb/BGM_P2P.acb', 'common/sound/menu/awb/BGM_P2P.awb', 'common/sound/menu/playlist/Playlist.xml']);
    const acb = inspectAcb(new Uint8Array(files['common/sound/menu/acb/BGM_P2P.acb']));
    assert.ok(acb.cueIdsAscending);
    assert.equal(acb.waveCount, 12);
    assert.equal(crypto.createHash('md5').update(files['common/sound/menu/awb/BGM_P2P.awb']).digest('hex'), Buffer.from(acb.md5).toString('hex'));
    const xml = files['common/sound/menu/playlist/Playlist.xml'].toString('utf8');
    const titles = [...xml.matchAll(/Title="([^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&'));
    assert.deepEqual(titles, expectedTitles, 'Playlist.xml respeta el orden y los títulos de la interfaz');
    assert.ok(xml.includes('Artist="Artista largo"'));

    // Cargar el CPK generado: canciones, títulos y orden vuelven tal cual.
    const { loadSoundtrack } = await load('soundtrack-reader.js');
    await page.setInputFiles('#sm-cpk-file', cpkPath);
    await page.waitForFunction(() => /Playlist.xml encontrado/.test(document.querySelector('#sm-source-list').textContent));
    assert.match(await page.locator('#sm-source-list').textContent(), /Playlist\.xml encontrado/);
    assert.deepEqual(await page.locator('.sm-song [data-field=title]').evaluateAll(inputs => inputs.map(i => i.value)), expectedTitles);
    assert.equal(await page.locator('#sm-cpk-name').inputValue(), 'Mi_Soundtrack_editado');
    assert.equal(await page.locator('.sm-song-badge').first().textContent(), 'Del CPK');
    if (shots) await page.screenshot({ path: path.join(shots, 'soundtrack-cpk-cargado.png'), fullPage: false });

    // Escuchar una canción del CPK (HCA → WAV en un Worker) y pausarla.
    await page.locator('.sm-song').first().locator('[data-action=play]').click();
    await page.waitForFunction(() => { const a = document.querySelector('#sm-audio'); return a.src.startsWith('blob:') && !a.paused && a.currentTime > 0; }, null, { timeout: 30000 });
    assert.ok(await page.locator('.sm-song').first().locator('.sm-play.is-playing').count() === 1);
    const previewSeconds = await page.evaluate(() => document.querySelector('#sm-audio').duration);
    assert.ok(Math.abs(previewSeconds - 4) < 2, `duración de la escucha: ${previewSeconds}`);
    await page.locator('.sm-song').first().locator('[data-action=play]').click();
    await page.waitForFunction(() => document.querySelector('#sm-audio').paused);

    // Reemplazar la 2.ª por un MP3, deshacer y volver a reemplazar.
    const replaceSecond = async () => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.sm-song').nth(1).locator('[data-action=replace]').click()]);
      await chooser.setFiles(mp3s[10]); // «Tema 11», que ya no está en la lista
      await page.waitForFunction(() => document.querySelectorAll('.sm-song')[1].querySelector('[data-field=title]').value === 'Tema 11');
    };
    const secondBefore = await page.locator('.sm-song').nth(1).locator('[data-field=title]').inputValue();
    await replaceSecond();
    assert.equal(await page.locator('.sm-song').nth(1).locator('.sm-song-badge').textContent(), 'Reemplazada');
    await page.locator('.sm-song').nth(1).locator('[data-action=undo-replace]').click();
    assert.equal(await page.locator('.sm-song').nth(1).locator('[data-field=title]').inputValue(), secondBefore);
    assert.equal(await page.locator('.sm-song').nth(1).locator('.sm-song-badge').textContent(), 'Del CPK');
    await replaceSecond();
    await page.locator('.sm-song').nth(2).locator('[data-field=artist]').fill('Artista corregido');

    // Generar: el CPK editado refleja el cambio y las canciones no tocadas conservan su audio exacto.
    const [edited] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#sm-generate')]);
    assert.equal(edited.suggestedFilename(), 'Mi_Soundtrack_editado.cpk');
    const editedPath = path.join(tmp, 'editado.cpk');
    await edited.saveAs(editedPath);
    const before = await loadSoundtrack(await fs.openAsBlob(cpkPath));
    const after = await loadSoundtrack(await fs.openAsBlob(editedPath));
    assert.equal(after.songs.length, 12);
    assert.equal(after.songs[1].title, 'Tema 11');
    assert.equal(after.songs[2].artist, 'Artista corregido');
    const sha = async blob => crypto.createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex');
    for (const i of [0, 2, 11]) assert.equal(await sha(after.songs[i].hca), await sha(before.songs[i].hca), `audio de la canción ${i + 1}`);
    assert.notEqual(await sha(after.songs[1].hca), await sha(before.songs[1].hca));

    // CPK sin Playlist.xml: lo avisa y se crea uno nuevo con nombres provisorios.
    const { createCpkParts } = await load('cpk-parts.js');
    const original = await loadSoundtrack(await fs.openAsBlob(cpkPath));
    assert.equal(original.xml, 'ok');
    const noXmlPath = path.join(tmp, 'sin_lista.cpk');
    const pick = name => { const file = files[name]; return { path: name, parts: [new Uint8Array(file)] }; };
    const noXml = createCpkParts([pick('common/sound/menu/acb/BGM_P2P.acb'), pick('common/sound/menu/awb/BGM_P2P.awb')]);
    fs.writeFileSync(noXmlPath, Buffer.from(await new Blob(noXml).arrayBuffer()));
    await page.setInputFiles('#sm-cpk-file', noXmlPath);
    await page.waitForFunction(() => /No se encontró Playlist\.xml/.test(document.querySelector('#sm-source-list').textContent));
    assert.equal(await page.locator('.sm-song').first().locator('[data-field=title]').inputValue(), 'Pista 01');
    assert.ok(await page.locator('#sm-generate').isEnabled());
    if (shots) await page.screenshot({ path: path.join(shots, 'soundtrack-sin-xml.png'), fullPage: false });
    const [fresh] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#sm-generate')]);
    const freshPath = path.join(tmp, 'con_lista_nueva.cpk');
    await fresh.saveAs(freshPath);
    const rebuilt = await loadSoundtrack(await fs.openAsBlob(freshPath));
    assert.equal(rebuilt.xml, 'ok');
    assert.equal(rebuilt.songs[0].title, 'Pista 01');

    // CPK sin música: error claro y la lista queda como estaba.
    const noMusicPath = path.join(tmp, 'sin_musica.cpk');
    fs.writeFileSync(noMusicPath, Buffer.from(await new Blob(createCpkParts([{ path: 'common/etc/otro.bin', parts: [new Uint8Array(4000)] }])).arrayBuffer()));
    await page.setInputFiles('#sm-cpk-file', noMusicPath);
    await page.waitForFunction(() => /no trae el audio/.test(document.querySelector('#sm-status').textContent));
    assert.equal(await page.locator('#sm-count').textContent(), '12/32');

    // Móvil: sin desbordes horizontales.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 1, `desborde horizontal en móvil: ${overflow}px`);
    if (shots) await page.screenshot({ path: path.join(shots, 'soundtrack-movil.png'), fullPage: false });

    assert.deepEqual(errors, [], 'sin errores de JavaScript');
    assert.deepEqual(missing, [], 'sin recursos faltantes');
    if (process.env.SOUNDTRACK_KEEP_CPK) fs.copyFileSync(cpkPath, process.env.SOUNDTRACK_KEEP_CPK);
    console.log(`Soundtrack Maker OK: ${titles.length} canciones, CPK ${cpk.length} bytes`);
  } finally {
    await browser?.close();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
