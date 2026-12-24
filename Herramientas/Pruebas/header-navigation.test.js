'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..', '..');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function publicHtmlFiles() {
  return require('../Mantenimiento/repository-release.cjs').inventory(ROOT).files.filter(file => file.endsWith('.html')).map(file => path.join(ROOT, file));
}

test('el menú principal usa rutas absolutas desde cualquier nivel', () => {
  const source = read('js/site.js');
  const navBlock = source.match(/const SITE_NAV_ITEMS = \[([\s\S]*?)\n\];/)?.[1] || '';
  const hrefs = [...navBlock.matchAll(/href: '([^']+)'/g)].map(match => match[1]);

  // Menú general (corrección 2026-12-21): Spider Patch · Explorar · Herramientas · Juegos · Guías.
  assert.equal(hrefs.length, 12);
  assert.ok(hrefs.every(href => href.startsWith('/')), 'rutas desde la raíz');
  assert.deepEqual(hrefs, ['/spider-patch/', '/spider-patch-db/', '/managers/', '/tactics/', '/tools/football-lineup-builder/', '/tools/scouting-master-league/', '/tools/pes-2018-rating-calculator/', '/editors/miniface-studio/', '/editors/kit-color-studio/', '/editors/soundtrack-maker/', '/games/', '/guides/']);
  // Dos desplegables: Explorar (Spider Patch DB, DT y tácticas) y Herramientas (herramientas, con Scouting Master League, y editores).
  const groups = [...navBlock.matchAll(/\{ text: '([^']+)', key: '[^']+', children/g)].map(match => match[1]);
  assert.deepEqual(groups, ['explore', 'tools']);
  assert.equal([...navBlock.matchAll(/column: 'editors'/g)].length, 3);
  // Juegos es un enlace directo; Spider Patch DB vive dentro de Explorar y no como categoría propia.
  assert.match(navBlock, /\{ href: '\/games\/', text: 'games', key: 'entertainment' \}/);
  assert.match(navBlock, /\{ text: 'explore', key: 'explore', children: \[\r?\n    \{ href: '\/spider-patch-db\/', text: 'spdb', key: 'database', localized: true \},\r?\n    \{ href: '\/managers\/', text: 'managers', key: 'dts' \},\r?\n    \{ href: '\/tactics\/', text: 'tactics', key: 'tactics' \},\r?\n  \] \}/);
  assert.doesNotMatch(source, /squad-organizer|text: 'football'/);
  assert.match(source, /scouting: 'Scouting Master League'/);
  assert.match(source, /SITE_NAV_DESKTOP_QUERY = '\(min-width: 1101px\)'/);
  assert.match(read('css/site-navigation.css'), /@media\(max-width:1100px\)/);

});

test('el menú visible de escritorio acepta clicks', () => {
  // La cabecera entera vive en site-navigation.css; style.css ya no la toca.
  assert.match(read('css/site-navigation.css'), /\.header-nav\{[^}]*pointer-events:auto!important/);
  assert.doesNotMatch(read('css/style.css'), /#header\b|\.header-(?:nav|title)|\.site-footer/);
});

test('el logo del header siempre vuelve al inicio principal', () => {
  const siteSource = read('js/site.js');
  const databaseSource = read('Herramientas/Generadores/templates/spider-patch-db/hub.html');

  // El logo vuelve al inicio del idioma activo: «/» en español y /en/, /pt/, /it/ o /ar/ en las versiones traducidas.
  assert.match(siteSource, /logoLink\.setAttribute\('href', laqpHomeUrl\(lang\)\)/);
  assert.match(siteSource, /return lang === 'es' \? '\/' : '\/' \+ lang \+ '\/';/);
  // La plantilla lleva el marcador vacío: rutas.cabecera() pone la cabecera común al generar.
  assert.match(databaseSource, /<header id="header" class="site-header-v2"><\/header>/);
  assert.match(read('spider-patch-db/index.html'), /<a href="\/" class="header-logo-link"/);
  assert.doesNotMatch(databaseSource, /onclick="goHome\(\)"/);
});

// Son más de 60.000 páginas: se leen todas en paralelo.
test('ninguna página pública conserva un logo relativo a su subcarpeta', async () => {
  const files = publicHtmlFiles();
  let next = 0, checked = 0;
  await Promise.all(Array.from({ length: 48 }, async () => {
    while (next < files.length) {
      const file = files[next++];
      const source = await fs.promises.readFile(file, 'utf8');
      if (!source.includes('id="header"')) continue;
      checked++;
      if (!/<a href="\/(?:index\.html|(?:en|pt|it|ar)\/)?" class="header-logo-link"/.test(source)) assert.fail(`${path.relative(ROOT, file)} no vuelve al index principal`);
      if (source.includes('<a href="index.html" class="header-logo-link"')) assert.fail(`${path.relative(ROOT, file)} conserva un destino relativo`);
    }
  }));
  assert.ok(checked > 1000, 'se revisaron páginas');
});

test('los generadores conservan el destino absoluto del logo', () => {
  const sources = [
    'Herramientas/Generadores/templates/player.html',
    'Herramientas/Generadores/templates/team.html',
    'Herramientas/Generadores/templates/league.html',
    'Herramientas/Generadores/generador_secciones.py',
    'Herramientas/Mantenimiento/build-player-pages.js',
    'Herramientas/Mantenimiento/build-site.js',
    'Herramientas/Mantenimiento/create-missing-database-html.js',
  ];

  for (const file of sources) {
    const source = read(file);
    assert.doesNotMatch(source, /<a href="index\.html" class="header-logo-link"/, `${file} todavía genera un logo relativo`);
  }
});

test('sin migas de pan en ningún idioma; el botón de volver sólo en los detalles', () => {
  const langs = ['', 'en/', 'pt/', 'it/', 'ar/'];
  const detail = ['guides/create-minifaces-pes-2018', 'tactics/brasil-1970', 'managers/xabi-alonso-2026'];
  const plain = ['guides', 'tactics', 'managers', 'about', 'contact', 'faq', 'news', 'legal/terms', 'games/shootout-cup', 'spider-patch', 'spider-patch/soundtracks', 'spider-patch-db/players'];
  const labels = new Set();
  for (const lang of langs) for (const page of [...detail, ...plain]) {
    const file = `${lang}${page}/index.html`, body = read(file).replace(/<script[\s\S]*?<\/script>/g, '');
    assert.doesNotMatch(body, /<nav[^>]*breadcrumb|class="[^"]*\bbreadcrumbs\b/i, file);
    const back = body.match(/<a class="laqp-back"[^>]*href="([^"]+)"[^>]*>[\s\S]*?<\/a>/g) || [];
    assert.equal(back.length, detail.includes(page) ? 1 : 0, 'volver en ' + file);
    if (back.length) { assert.ok(back[0].includes(`href="/${lang}${page.split('/')[0]}/"`), back[0]); if (page === detail[0]) labels.add(back[0].replace(/<[^>]+>/g, '').trim()); }
  }
  assert.equal(labels.size, 5, 'cada idioma con su texto: ' + [...labels]);
  // La ruta sigue en los datos estructurados para los buscadores.
  assert.match(read('guides/create-minifaces-pes-2018/index.html'), /BreadcrumbList/);
});
