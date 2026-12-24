/* Traduce lo que escribe el JavaScript de una página localizada (avisos, etiquetas, diálogos).
 * El HTML ya llega traducido desde el generador (Herramientas/Generadores/paginas_localizadas.py); este archivo y su
 * diccionario (js/i18n/pages/<página>.<idioma>.js) sólo se cargan en /en/, /pt/, /it/ y /ar/.
 * Para textos que no pasan por el DOM (canvas, PDF, portapapeles) el código usa window.laqpT(texto). */
(() => {
  'use strict';
  if (!window.LAQP_COMMON_STRINGS || window.laqpT) return;
  const dictionary = { ...window.LAQP_COMMON_STRINGS, ...window.LAQP_PAGE_STRINGS };
  const ATTRIBUTES = ['title', 'aria-label', 'placeholder', 'alt', 'aria-roledescription', 'label'];
  // Secciones con una versión por idioma (LOCALIZADAS en Herramientas/Generadores/rutas.py): los enlaces que arma el JavaScript van a la del idioma de la página.
  const LANGUAGE = document.documentElement.dataset.pageLanguage || document.documentElement.lang;
  const SECTIONS = /^\/(?:games|tools|editors|guides|managers|tactics|spider-patch-db|about|faq|contact|legal|support|account|profile|news)\//;
  const SLOT = /\{\w+\}/g;
  const exact = new Map(), patterns = [], cache = new Map(), written = new WeakMap();
  const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  for (const [source, target] of Object.entries(dictionary)) {
    exact.set(source, target);
    const slots = source.match(SLOT);
    if (!slots) continue;
    const literal = source.replace(SLOT, '');
    if (!/\p{L}{2}/u.test(literal)) continue;
    patterns.push({
      size: literal.length, slots, target,
      test: new RegExp('^' + source.split(SLOT).map(escape).join('([\\s\\S]*?)') + '$')
    });
  }
  patterns.sort((a, b) => b.size - a.size);

  // En árabe cada tramo separado por « · » conserva su propia dirección (nombres y cifras en latino).
  const isolate = (part, separator) => LANGUAGE === 'ar' && separator === ' · ' ? `\u2068${part}\u2069` : part;

  function lookup(text, depth) {
    if (exact.has(text)) return exact.get(text);
    if (!/\p{L}/u.test(text)) return null;
    for (const pattern of patterns) {
      const match = pattern.test.exec(text);
      if (!match) continue;
      const values = {};
      pattern.slots.forEach((slot, index) => { values[slot] = depth < 3 ? translate(match[index + 1], depth + 1) : match[index + 1]; });
      return pattern.target.replace(SLOT, slot => values[slot] ?? '');
    }
    for (const separator of [' · ', '. ', ': ', ', ', ' - ']) {
      if (!text.includes(separator)) continue;
      const parts = text.split(separator);
      const done = parts.map((part, index) => {
        const tail = separator === '. ' && index < parts.length - 1 ? '.' : '';
        const found = part ? lookup(part + tail, depth + 1) : null;
        return found == null ? null : tail && found.endsWith('.') ? found.slice(0, -1) : found;
      });
      if (done.some(part => part != null)) return parts.map((part, index) => isolate(done[index] ?? part, separator)).join(separator);
    }
    return null;
  }

  function translate(value, depth = 0) {
    const text = String(value ?? '');
    const core = text.trim().replace(/\s+/g, ' ');
    if (!core) return text;
    let result = cache.get(core);
    if (result === undefined) {
      result = lookup(core, depth);
      if (cache.size > 4000) cache.clear();
      cache.set(core, result);
    }
    return result == null ? text : text.match(/^\s*/)[0] + result + text.match(/\s*$/)[0];
  }

  const skip = element => !element || element.closest('script,style,textarea,[contenteditable="true"],[data-no-i18n]');
  function textNode(node) {
    if (written.get(node) === node.data || skip(node.parentElement)) return;
    const next = translate(node.data);
    if (next !== node.data) node.data = next;
    written.set(node, node.data);
  }
  function attributes(element) {
    if (element.localName === 'a' && !element.hreflang && !element.lang) {
      const href = element.getAttribute('href');
      if (href && SECTIONS.test(href)) element.setAttribute('href', `/${LANGUAGE}${href}`);
    }
    for (const name of ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (!value) continue;
      const next = translate(value);
      if (next !== value) element.setAttribute(name, next);
    }
  }
  function walk(root) {
    if (root.nodeType === Node.TEXT_NODE) return textNode(root);
    if (root.nodeType !== Node.ELEMENT_NODE || skip(root)) return;
    attributes(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    while (walker.nextNode()) walker.currentNode.nodeType === Node.TEXT_NODE ? textNode(walker.currentNode) : attributes(walker.currentNode);
  }

  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'characterData') textNode(record.target);
      else if (record.type === 'attributes') { if (!skip(record.target)) attributes(record.target); }
      else record.addedNodes.forEach(walk);
    }
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRIBUTES, 'href'] });

  for (const name of ['alert', 'confirm', 'prompt']) {
    const native = window[name].bind(window);
    window[name] = (message, ...rest) => native(translate(message), ...rest);
  }
  window.laqpT = translate;
  // Portadas, Spider Patch y su DB lo cargan tarde desde js/site.js, con la cabecera y los avisos ya escritos.
  if (!window.LAQP_PAGE_STRINGS && document.body) walk(document.body);
})();
