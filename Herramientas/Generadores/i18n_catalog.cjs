'use strict';
// Vuelca el catálogo de traducciones que ve el navegador (mensajes y mapas) como JSON.
// Lo usa el generador de Spider Patch DB para escribir las páginas estáticas de cada idioma con
// exactamente los mismos textos que después aplica i18n.js. Uso: node i18n_catalog.cjs <raíz del sitio>
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
const files = ['js/pes2018-translations.js', 'js/i18n.js', 'js/spider-patch-db-i18n.js'];
const storage = new Map();
const element = () => ({ dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, appendChild() {}, querySelectorAll: () => [], querySelector: () => null });
const context = {
  console,
  URL,
  URLSearchParams,
  CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
  navigator: { language: 'es', languages: ['es'] },
  localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) },
  location: { pathname: '/spider-patch-db/', search: '', hash: '', href: 'https://laqp.website/spider-patch-db/' },
  document: { documentElement: element(), body: element(), querySelector: () => null, querySelectorAll: () => [], createElement: element, addEventListener() {}, currentScript: null },
  addEventListener() {},
  dispatchEvent: () => true,
};
context.window = context;
vm.createContext(context);
for (const file of files) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) continue;
  vm.runInContext(fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, ''), context, { filename: file });
}
const catalog = vm.runInContext('({ languages: I18N_LANGUAGES, messages: I18N_MESSAGES, maps: I18N_MAPS })', context);
// Read the same editor definitions used on the interactive page.
const playerSource = path.join(root, 'js/player.js');
if (fs.existsSync(playerSource)) {
  const source = fs.readFileSync(playerSource, 'utf8').replace(/\r/g,'');
  for (const name of ['APPEARANCE_SECTIONS','BOOT_MAPPING','GLOVES_MAPPING']) {
    const start = source.indexOf('const '+name+' = ');
    if (start >= 0) catalog[name] = vm.runInContext(source.slice(start,source.indexOf(';\n',start)+1)+'\n'+name,context);
  }
}
process.stdout.write(JSON.stringify(catalog));
