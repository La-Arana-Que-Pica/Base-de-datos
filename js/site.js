'use strict';

const laqpNavigationOnly = document.currentScript?.hasAttribute('data-laqp-navigation-only');
const laqpRestoreSession = document.currentScript?.hasAttribute('data-laqp-restore-session');

if (document.querySelector('#player-page, #team-page, #league-page, #layout #main')) {
  import('/js/face-badge-preference.js');
}

let laqpPes2018OverallPromise = null;
window.LAQPEnsurePes2018Overall = function ensurePes2018Overall() {
  if (window.PES2018Overall) return Promise.resolve(window.PES2018Overall);
  if (laqpPes2018OverallPromise) return laqpPes2018OverallPromise;
  laqpPes2018OverallPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'js/pes2018-overall.js?v=20261003a';
    script.onload = () => resolve(window.PES2018Overall);
    script.onerror = () => reject(new Error('No se pudo cargar el algoritmo PES 2018'));
    document.head.appendChild(script);
  });
  return laqpPes2018OverallPromise;
};

// Navegación común (diseño aprobado de Inicio y navegación general).
// Grupos: Explorar (una columna) y Herramientas (dos columnas: Herramientas · Editores).
// Las claves internas de cada sección se conservan para marcar la página activa.
const SITE_NAV_ITEMS = [
  { href: '/spider-patch/', text: 'spiderPatch', key: 'downloads', spiderLocalized: true },
  { text: 'explore', key: 'explore', children: [
    { href: '/spider-patch-db/', text: 'spdb', key: 'database', localized: true },
    { href: '/managers/', text: 'managers', key: 'dts' },
    { href: '/tactics/', text: 'tactics', key: 'tactics' },
  ] },
  { text: 'tools', key: 'tools', children: [
    { href: '/tools/football-lineup-builder/', text: 'lineups', key: 'lineups' },
    { href: '/tools/scouting-master-league/', text: 'scouting', key: 'rankings' },
    { href: '/tools/pes-2018-rating-calculator/', text: 'calculator', key: 'calculator' },
    { href: '/editors/miniface-studio/', text: 'miniface', key: 'miniface-studio', column: 'editors' },
    { href: '/editors/kit-color-studio/', text: 'kitColor', key: 'kit-color-studio', column: 'editors' },
    { href: '/editors/soundtrack-maker/', text: 'soundtrack', key: 'soundtrack-maker', column: 'editors' },
  ] },
  { href: '/games/', text: 'games', key: 'entertainment' },
  { href: '/guides/', text: 'guides', key: 'guides' },
];
const NAV_CSS = '/css/site-navigation.css?v=20261222'; // la misma que rutas.py
const SITE_NAV_DESKTOP_QUERY = '(min-width: 1101px)';
const SITE_NAV_LANGS = ['es', 'en', 'pt', 'it', 'ar'];
const SITE_NAV_FIXED = { spiderPatch: 'Spider Patch', spdb: 'Spider Patch DB', scouting: 'Scouting Master League', miniface: 'Miniface Studio', kitColor: 'Kit Color Studio', soundtrack: 'Soundtrack Maker', top: 'Top 5 / Top 10', tierList: 'Tier List', discord: 'Discord' };
const SITE_NAV_TEXT = {
  es: { explore: 'Explorar', database: 'Base de datos', tools: 'Herramientas', games: 'Juegos', guides: 'Guías', account: 'Mi cuenta', tactics: 'Tácticas históricas', managers: 'Directores técnicos', lineups: 'Creador de alineaciones', calculator: 'Calculadora de medias', editors: 'Editores', hangman: 'Ahorcado Futbolero', gameRanking: 'Ranking de juegos', videos: 'Videos', support: 'Colaborá con LAqP', menu: 'Menú', open: 'Abrir menú', closeMenu: 'Cerrar menú', close: 'Cerrar', search: 'Buscar en LAqP', placeholder: 'Escribí un nombre de herramienta o sección', none: 'Sin resultados', count: '{n} resultados', one: '1 resultado', home: 'Ir al inicio de LAqP', guideKits: 'Importá los kits de tu equipo', guideFaces: 'Creá caras con el editor interno', guideOverall: 'Cómo se calcula la media' },
  en: { explore: 'Explore', database: 'Database', tools: 'Tools', games: 'Games', guides: 'Guides', account: 'My account', tactics: 'Historic tactics', managers: 'Managers', lineups: 'Lineup builder', calculator: 'Overall rating calculator', editors: 'Editors', hangman: 'Football Hangman', gameRanking: 'Game rankings', videos: 'Videos', support: 'Support LAqP', menu: 'Menu', open: 'Open menu', closeMenu: 'Close menu', close: 'Close', search: 'Search LAqP', placeholder: 'Type a tool or section name', none: 'No results', count: '{n} results', one: '1 result', home: 'Go to the LAqP home page', guideKits: "Import your team's kits", guideFaces: 'Create faces with the in-game editor', guideOverall: 'How overall ratings work' },
  pt: { explore: 'Explorar', database: 'Base de dados', tools: 'Ferramentas', games: 'Jogos', guides: 'Guias', account: 'Minha conta', tactics: 'Táticas históricas', managers: 'Treinadores', lineups: 'Criador de escalações', calculator: 'Calculadora de overall', editors: 'Editores', hangman: 'Forca do futebol', gameRanking: 'Ranking de jogos', videos: 'Vídeos', support: 'Apoie o LAqP', menu: 'Menu', open: 'Abrir menu', closeMenu: 'Fechar menu', close: 'Fechar', search: 'Buscar no LAqP', placeholder: 'Digite uma ferramenta ou seção', none: 'Sem resultados', count: '{n} resultados', one: '1 resultado', home: 'Ir para o início do LAqP', guideKits: 'Importe os uniformes do seu time', guideFaces: 'Crie faces com o editor do jogo', guideOverall: 'Como o overall é calculado' },
  it: { explore: 'Esplora', database: 'Database', tools: 'Strumenti', games: 'Giochi', guides: 'Guide', account: 'Profilo', tactics: 'Tattiche storiche', managers: 'Allenatori', lineups: 'Crea formazioni', calculator: 'Calcolatore overall', editors: 'Editor', hangman: 'L’impiccato del calcio', gameRanking: 'Classifica giochi', videos: 'Video', support: 'Sostieni LAqP', menu: 'Menu', open: 'Apri menu', closeMenu: 'Chiudi menu', close: 'Chiudi', search: 'Cerca in LAqP', placeholder: 'Scrivi il nome di uno strumento o sezione', none: 'Nessun risultato', count: '{n} risultati', one: '1 risultato', home: 'Vai alla home di LAqP', guideKits: 'Importa le divise della squadra', guideFaces: 'Crea volti con l’editor interno', guideOverall: 'Come si calcola l’overall' },
  ar: { explore: 'استكشف', database: 'قاعدة البيانات', tools: 'الأدوات', games: 'الألعاب', guides: 'الأدلة', account: 'حسابي', tactics: 'خطط تاريخية', managers: 'المدربون', lineups: 'إنشاء التشكيلات', calculator: 'حاسبة التقييم', editors: 'أدوات التحرير', hangman: 'لعبة تخمين اللاعبين', gameRanking: 'ترتيب الألعاب', videos: 'الفيديوهات', support: 'ادعم LAqP', menu: 'القائمة', open: 'فتح القائمة', closeMenu: 'إغلاق القائمة', close: 'إغلاق', search: 'البحث في LAqP', placeholder: 'اكتب اسم أداة أو قسم', none: 'لا توجد نتائج', count: '{n} نتائج', one: 'نتيجة واحدة', home: 'الانتقال إلى الصفحة الرئيسية لـ LAqP', guideKits: 'استيراد أطقم فريقك', guideFaces: 'صناعة الوجوه بمحرر اللعبة', guideOverall: 'كيف يُحسب التقييم' },
};
// Índice local del buscador: solo destinos publicados; jugadores y equipos se buscan dentro de la DB.
// alias: intención de búsqueda (sin tildes), nunca contenido de la base de jugadores.
const SITE_SEARCH_ENTRIES = [
  { text: 'spiderPatch', href: '/spider-patch/', spiderLocalized: true, alias: 'pes 2018 patch parche pc ps4 ps5 option file descargas downloads kits soundtracks face packs' },
  { text: 'database', href: '/spider-patch-db/', localized: true, alias: 'spider patch db jugadores players equipos teams competiciones stats caras faces minifaces plantillas' },
  { text: 'lineups', href: '/tools/football-lineup-builder/', alias: 'alineacion formacion lineup escalacao formazione' },
  { text: 'miniface', href: '/editors/miniface-studio/', alias: 'minifaces caras faces cpk' },
  { text: 'kitColor', href: '/editors/kit-color-studio/', alias: 'kits camisetas uniformes colores' },
  { text: 'soundtrack', href: '/editors/soundtrack-maker/', alias: 'musica music canciones cpk' },
  { text: 'tactics', href: '/tactics/', alias: 'formaciones tacticas river boca' },
  { text: 'managers', href: '/managers/', alias: 'dt dts entrenadores coaches' },
  { text: 'scouting', href: '/tools/scouting-master-league/', alias: 'scouting master league rankings fichajes jovenes promesas' },
  { text: 'calculator', href: '/tools/pes-2018-rating-calculator/', alias: 'media overall valoracion calculadora pes' },
  { text: 'games', href: '/games/', alias: 'juegos rankings entretenimiento minijuegos' },
  { text: 'hangman', href: '/games/hangman/', alias: 'ahorcado hangman forca impiccato' },
  { text: 'top', href: '/games/tier-list/#top', alias: 'votar votacion top 5 top 10' },
  { text: 'gameRanking', href: '/games/tier-list/#community', alias: 'ranking comunidad' },
  { text: 'tierList', href: '/games/tier-list/#tier-list', alias: 'tier list' },
  { text: 'guides', href: '/guides/', alias: 'tutoriales guias' },
  { text: 'guideKits', href: '/guides/configure-kits-pes-2018/', alias: 'kits uniformes' },
  { text: 'guideFaces', href: '/guides/create-faces-pes-2018/', alias: 'caras faces editor' },
  { text: 'guideOverall', href: '/guides/player-ratings-pes-2018/', alias: 'media overall' },
  { text: 'videos', href: '/guides/#videos', alias: 'youtube' },
  { text: 'support', href: '/support/', alias: 'apoyar donar colaborar support' },
  { text: 'account', href: '/account/', alias: 'cuenta perfil login account' },
];
const SITE_ICON_PATHS = {
  search: 'M17 17l5 5M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  account: 'M20 21a8 7 0 0 0-16 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  menu: 'M3 6h18M3 12h18M3 18h18',
  x: 'M5 5l14 14M5 19L19 5',
  down: 'M6 9l6 6 6-6',
};
function siteIcon(name) {
  return '<svg aria-hidden="true" class="site-icon site-icon-' + name + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + SITE_ICON_PATHS[name] + '"/></svg>';
}
function siteEscape(value) {
  return String(value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// Nombres históricos (.html) → ruta actual. Fuente: Herramientas/Recursos/rutas.json.
const LAQP_PRETTY_PATHS = {
  'index.html': '/',
  'downloads.html': '/spider-patch/',
  'guias.html': '/guides/',
  'tutorials.html': '/guides/#videos',
  'rankings.html': '/tools/scouting-master-league/',
  'tactics.html': '/tactics/',
  'calculadora-medias.html': '/tools/pes-2018-rating-calculator/',
  'alineaciones.html': '/tools/football-lineup-builder/',
  'miniface-studio.html': '/editors/miniface-studio/',
  'kit-color-studio.html': '/editors/kit-color-studio/',
  'soundtrack-maker.html': '/editors/soundtrack-maker/',
  'entretenimiento.html': '/games/',
  'ahorcado-futbolero.html': '/games/hangman/',
  'penales.html': '/games/shootout-cup/',
  'tier-list.html': '/games/tier-list/',
  'ranking-juegos-futbol.html': '/games/football-games-ranking/',
};

function laqpSlugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\x00-\x7f]/g, '') // igual que slugify() del generador: ø, ł, ı… se omiten
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

function laqpPageUrl(page) {
  if (page === 'database.html' || page === '/spider-patch-db/') return laqpDatabaseUrl('');
  const path = String(page || '');
  return LAQP_PRETTY_PATHS[path] || (path.startsWith('/') ? path : '/' + path);
}

function laqpRouteParts(prefix) {
  const parts = window.location.pathname.split('/').filter(Boolean);
  return parts[0] === prefix ? parts.slice(1) : [];
}

function laqpFirstRoutePart(prefix, queryParam) {
  const parts = laqpRouteParts(prefix);
  if (parts[0]) return decodeURIComponent(parts[0]);
  return new URLSearchParams(window.location.search).get(queryParam || 'id');
}

// Spider Patch DB: español en la raíz y /en/, /pt/, /it/, /ar/ para el resto.
const LAQP_SPDB_LANGS = ['en', 'pt', 'it', 'ar'];
function laqpSpdbLanguage(pathname = window.location.pathname) {
  const match = String(pathname || '').match(/^\/(en|pt|it|ar)\/spider-patch-db(?:\/|$)/);
  return match ? match[1] : 'es';
}
function laqpIsSpdbPage(pathname = window.location.pathname) {
  return /^\/(?:(?:en|pt|it|ar)\/)?spider-patch-db(?:\/|$)/.test(String(pathname || ''));
}
function laqpSpdbBase(lang = laqpSpdbLanguage()) {
  return `${LAQP_SPDB_LANGS.includes(lang) ? `/${lang}` : ''}/spider-patch-db`;
}

// Spider Patch: español en /spider-patch/ y /en/, /pt/, /it/, /ar/ para el resto.
function laqpIsSpiderPatchPage(pathname = window.location.pathname) {
  return /^\/(?:(?:en|pt|it|ar)\/)?spider-patch(?:\/|$)/.test(String(pathname || ''));
}
function laqpSpiderPatchBase(pathname = window.location.pathname) {
  const match = String(pathname || '').match(/^\/(en|pt|it|ar)\//);
  return `${match ? `/${match[1]}` : ''}/spider-patch`;
}

function laqpTeamUrl(teamId, teamName) {
  return `${laqpSpdbBase()}/teams/${laqpSlugify(teamName)}-${encodeURIComponent(teamId)}/`;
}

function laqpLeagueUrl(leagueId, leagueName) {
  return `${laqpSpdbBase()}/competitions/${laqpSlugify(leagueName)}-${encodeURIComponent(leagueId)}/`;
}

// Una única ficha por jugador: el equipo se conserva solo por compatibilidad de firma.
function laqpPlayerUrl(playerId, teamId, playerName) {
  return `${laqpSpdbBase()}/players/${laqpSlugify(playerName)}-${encodeURIComponent(playerId)}/`;
}

function laqpDatabaseUrl(view) {
  const base = laqpSpdbBase();
  const paths = {
    players: `${base}/players/`,
    teams: `${base}/teams/`,
    leagues: `${base}/competitions/`,
    competitions: `${base}/competitions/`,
    dts: '/managers/',
  };
  return paths[view] || `${base}/`;
}

// Identificador histórico de cada guía -> carpeta actual («guias» en Herramientas/Recursos/rutas.json).
const LAQP_GUIDE_SLUGS = {"como-crear-minifaces-pes-2018-sin-photoshop": "create-minifaces-pes-2018", "consejos-crear-caras-pes-2018-editor-interno": "create-faces-pes-2018", "diferencia-option-file-parche-pes": "option-file-vs-patch-pes-2018", "importar-kits-pes-2018": "configure-kits-pes-2018", "instalar-option-file-pes-2018-2026": "install-option-file-pes-2018", "sider-y-cpk-pes-2018": "cpk-vs-sider-pes-2018", "sistema-medias-pes-2018": "player-ratings-pes-2018"};
function laqpArticleUrl(articleId, title) {
  return LAQP_GUIDE_SLUGS[articleId] ? laqpPageUrl(`/guides/${LAQP_GUIDE_SLUGS[articleId]}/`) : laqpPageUrl('/guides/');
}

function laqpDownloadUrl(downloadId, title) {
  return `/download/${encodeURIComponent(downloadId)}/`;
}

function laqpOptionFileUrl(slug) {
  return `/option-files/${encodeURIComponent(slug)}/`;
}

function laqpAbsoluteUrl(path) {
  return `https://laqp.website${path.startsWith('/') ? path : `/${path}`}`;
}

function siteText(key, fallback) {
  if (typeof t !== 'function') return fallback;
  const value = t(key);
  return value && value !== key ? value : fallback;
}

// Páginas con versión propia por idioma: español en la raíz y /en/, /pt/, /it/, /ar/ para el resto.
function laqpBasePath(pathname = window.location.pathname) {
  return String(pathname || '/').replace(/^\/(en|pt|it|ar)(?=\/|$)/, '') || '/';
}
const LAQP_PAGE_KEYS = {
  'tools/football-lineup-builder': 'lineups', 'tools/pes-2018-rating-calculator': 'calculator', 'tools/scouting-master-league': 'rankings',
  'editors/miniface-studio': 'miniface-studio', 'editors/kit-color-studio': 'kit-color-studio', 'editors/soundtrack-maker': 'soundtrack-maker',
};
const LAQP_SECTION_KEYS = {
  games: 'entertainment', draft: 'entertainment', guides: 'guides', managers: 'dts', tactics: 'tactics', about: 'about', news: 'news', faq: 'faq',
  downloads: 'downloads', download: 'downloads', 'option-files': 'downloads', database: 'database', player: 'database', team: 'database', league: 'database',
};
function currentPageKey() {
  if (laqpIsSpdbPage()) return 'database';
  if (laqpIsSpiderPatchPage()) return 'downloads';
  const parts = laqpBasePath().toLowerCase().split('/').filter(Boolean);
  if (!parts.length || parts[0] === 'index.html') return 'index';
  return LAQP_PAGE_KEYS[parts.slice(0, 2).join('/')] || LAQP_SECTION_KEYS[parts[0].replace(/\.html$/, '')] || '';
}

// Configuración pública de comunidad (Discord y enlaces de apoyo): un único pedido por página.
let laqpCommunityConfigPromise = null;
function laqpCommunityConfig() {
  if (!laqpCommunityConfigPromise) {
    laqpCommunityConfigPromise = fetch('/database/community.json')
      .then(response => (response.ok ? response.json() : {}))
      .catch(() => ({}));
  }
  return laqpCommunityConfigPromise;
}
window.laqpCommunityConfig = laqpCommunityConfig;

// Idioma de la navegación: el de la página. Todas las secciones tienen una versión por idioma.
function laqpNavLanguage() {
  const root = document.documentElement;
  const declared = root.dataset.pageLanguage || root.dataset.spiderLanguage;
  if (SITE_NAV_LANGS.includes(declared)) return declared;
  if (laqpIsSpdbPage()) return laqpSpdbLanguage();
  return 'es';
}
function siteNavText(key, lang = laqpNavLanguage()) {
  return SITE_NAV_FIXED[key] || (SITE_NAV_TEXT[lang] || SITE_NAV_TEXT.es)[key] || SITE_NAV_TEXT.es[key] || key;
}
function siteNavHref(item, lang = laqpNavLanguage()) {
  const prefix = lang === 'es' ? '' : '/' + lang;
  if (item.localized) return laqpIsSpdbPage() ? laqpSpdbBase() + '/' : prefix + item.href;
  if (item.spiderLocalized) return laqpIsSpiderPatchPage() ? laqpSpiderPatchBase() + '/' : prefix + item.href;
  return prefix + item.href;
}
function laqpHomeUrl(lang = laqpNavLanguage()) {
  return lang === 'es' ? '/' : '/' + lang + '/';
}

function siteNavMarkup(active) {
  const lang = laqpNavLanguage();
  const link = item => {
    const current = item.key === active;
    return '<a href="' + siteNavHref(item, lang) + '" class="header-nav-link' + (current ? ' active' : '') + '"' + (current ? ' aria-current="page"' : '') + '>' + siteEscape(siteNavText(item.text, lang)) + '</a>';
  };
  const items = SITE_NAV_ITEMS.map(item => {
    if (!item.children) return link(item);
    const selected = item.children.some(child => child.key === active);
    const columns = [];
    for (const child of item.children) {
      const name = child.column || item.text;
      let column = columns.find(c => c.name === name);
      if (!column) columns.push(column = { name, links: [] });
      column.links.push(link(child));
    }
    return '<details class="site-nav-group" data-nav-group="' + item.key + '"><summary' + (selected ? ' class="active"' : '') + '>' + siteEscape(siteNavText(item.text, lang)) + siteIcon('down') + '</summary>'
      + '<div class="site-nav-panel' + (columns.length > 1 ? ' site-nav-columns' : '') + '">'
      + columns.map(c => '<div class="site-nav-column"><small>' + siteEscape(siteNavText(c.name, lang)) + '</small>' + c.links.join('') + '</div>').join('')
      + '</div></details>';
  }).join('');
  // Grupo exclusivo del menú desplegado en celular: cuenta, Discord (si hay invitación) y colaboración.
  return items + '<div class="site-nav-mobile"><a class="header-nav-link site-account-fallback" href="' + (lang === 'es' ? '' : '/' + lang) + '/account/">' + siteEscape(siteNavText('account', lang)) + '</a></div>';
}

async function renderMainNav() {
  const nav = document.querySelector('.header-nav');
  if (!nav) return;
  const lang = laqpNavLanguage();
  nav.setAttribute('aria-label', siteNavText('menu', lang));
  // Las páginas traen este mismo menú en el HTML (rutas.cabecera): se mejora sin repintarlo. Sólo la DB lo recibe acá.
  if (!nav.hasAttribute('data-nav-static')) nav.innerHTML = siteNavMarkup(currentPageKey());
  nav.removeAttribute('data-nav-min');
  ensureHeaderControls(nav);
  ensureMobileNavToggle(nav);
  // Community is a Discord invitation, never an avatar/account control.
  try {
    const invite = (await laqpCommunityConfig()).discord?.inviteUrl;
    if (!invite || nav.querySelector('.site-discord-link')) return;
    const parsed = new URL(invite);
    if (parsed.protocol !== 'https:' || !['discord.gg', 'discord.com'].includes(parsed.hostname) || !parsed.pathname.slice(1) || (parsed.hostname === 'discord.com' && !parsed.pathname.startsWith('/invite/'))) return;
    const community = document.createElement('a'); community.className = 'header-nav-link site-discord-link';
    community.href = parsed.href; community.textContent = 'Discord'; community.target = '_blank'; community.rel = 'noopener noreferrer';
    const group = nav.querySelector('.site-nav-mobile') || nav;
    group.insertBefore(community, group.querySelector('.site-account-fallback')?.nextSibling || null);
  } catch { /* No invitation configured: no fake or inactive link. */ }
}

// Lupa y acceso a la cuenta. El componente real de cuentas (#laqp-account-control) reemplaza al acceso simple.
function ensureHeaderControls(nav) {
  const header = document.querySelector('#header');
  if (!header) return;
  const lang = laqpNavLanguage();
  let find = header.querySelector('.site-search-button');
  if (!find) {
    find = document.createElement('button');
    find.type = 'button'; find.className = 'site-search-button';
    find.innerHTML = siteIcon('search');
    nav.after(find);
  }
  find.setAttribute('aria-label', siteNavText('search', lang));
  find.setAttribute('aria-haspopup', 'dialog');
  find.onclick = () => openSiteSearch(find);
  if (!header.querySelector('.site-account-pill')) {
    const pill = document.createElement('a');
    pill.className = 'site-account-pill'; pill.href = laqpHomeUrl() + 'account/';
    pill.innerHTML = siteIcon('account') + '<span>' + siteEscape(siteNavText('account', lang)) + '</span>';
    find.after(pill);
  }
}

function siteSearchFold(value) {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
function openSiteSearch(trigger) {
  const lang = laqpNavLanguage();
  let dialog = document.getElementById('site-search');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'site-search'; dialog.className = 'site-search';
    dialog.lang = lang; dialog.dir = lang === 'ar' ? 'rtl' : 'ltr';
    dialog.setAttribute('aria-labelledby', 'site-search-title');
    const results = SITE_SEARCH_ENTRIES.map(entry => '<a href="' + siteNavHref(entry, lang) + '" data-search="'
      + siteEscape(siteSearchFold(siteNavText(entry.text, lang) + ' ' + siteNavText(entry.text, 'es') + ' ' + entry.alias)) + '">'
      + siteEscape(siteNavText(entry.text, lang)) + '</a>').join('');
    dialog.innerHTML = '<button type="button" class="site-search-close" aria-label="' + siteEscape(siteNavText('close', lang)) + '">' + siteIcon('x') + '</button>'
      + '<h2 id="site-search-title">' + siteEscape(siteNavText('search', lang)) + '</h2>'
      + '<input type="search" autocomplete="off" aria-labelledby="site-search-title" placeholder="' + siteEscape(siteNavText('placeholder', lang)) + '">'
      + '<p class="site-search-status" role="status" aria-live="polite"></p>'
      + '<div class="site-search-results">' + results + '<p class="site-search-empty" hidden>' + siteEscape(siteNavText('none', lang)) + '</p></div>';
    document.body.appendChild(dialog);
    const input = dialog.querySelector('input');
    const status = dialog.querySelector('.site-search-status');
    const links = [...dialog.querySelectorAll('.site-search-results a')];
    let timer = 0;
    dialog.filter = () => {
      const query = siteSearchFold(input.value);
      let shown = 0;
      links.forEach(a => { const match = !query || a.dataset.search.includes(query); a.hidden = !match; if (match) shown++; });
      dialog.querySelector('.site-search-empty').hidden = shown > 0;
      // El contador se anuncia sin interrumpir mientras se escribe.
      clearTimeout(timer);
      timer = setTimeout(() => {
        status.textContent = !query ? '' : shown === 1 ? siteNavText('one', lang) : shown ? siteNavText('count', lang).replace('{n}', shown) : siteNavText('none', lang);
      }, 350);
    };
    input.addEventListener('input', dialog.filter);
    dialog.querySelector('.site-search-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => { if (dialog.trigger?.isConnected) dialog.trigger.focus(); });
  }
  document.querySelector('#header')?.dispatchEvent(new CustomEvent('laqp-close-menu'));
  dialog.trigger = trigger;
  const input = dialog.querySelector('input');
  input.value = '';
  dialog.filter();
  if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  input.focus();
}

function renderHeaderBrand() {
  const header = document.querySelector('#header');
  if (!header) return;
  const lang = laqpNavLanguage();
  let logoLink = header.querySelector('.header-logo-link');
  if (!logoLink) {
    logoLink = document.createElement('a');
    logoLink.className = 'header-logo-link';
    logoLink.innerHTML = '<img class="logo" src="/assets/images/portada/logo-96.webp" alt="">';
    header.prepend(logoLink);
  }
  logoLink.setAttribute('href', laqpHomeUrl(lang));
  logoLink.setAttribute('aria-label', siteNavText('home', lang));
  const logo = logoLink.querySelector('img');
  if (logo) { logo.alt = ''; logo.setAttribute('width', '47'); logo.setAttribute('height', '47'); }
  // El nombre va dentro del enlace del logo: «LAqP», sin «PES 2018» como parte de la marca.
  let title = logoLink.querySelector('.header-title');
  if (!title) {
    header.querySelectorAll('.header-title').forEach(old => old.remove());
    title = document.createElement('span');
    logoLink.appendChild(title);
  }
  title.className = 'header-title';
  title.innerHTML = '<bdi>LAqP</bdi>';
  header.classList.add('site-header-v2');
  if (!document.querySelector('link[data-site-navigation], link[href*="/css/site-navigation.css"]')) {
    const style = document.createElement('link');
    style.rel = 'stylesheet'; style.href = NAV_CSS;
    style.dataset.siteNavigation = ''; document.head.appendChild(style);
  }
}

function ensureMobileNavToggle(nav) {
  const header = document.querySelector('#header');
  if (!header || !nav) return;
  const lang = laqpNavLanguage();
  nav.id = nav.id || 'site-main-nav';
  let button = header.querySelector('.header-menu-toggle');
  if (!button) {
    button = document.createElement('button'); button.type = 'button';
    button.className = 'header-menu-toggle';
    (header.querySelector('#laqp-account-control') || header.querySelector('.site-account-pill') || nav).after(button);
  }
  button.setAttribute('aria-controls', nav.id);
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = siteIcon('menu') + siteIcon('x');
  button.setAttribute('aria-label', siteNavText('open', lang));
  const closeGroups = () => nav.querySelectorAll('details[open]').forEach(group => { group.open = false; });
  const closeMenu = (focus = false) => {
    header.classList.remove('nav-open'); button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', siteNavText('open', lang)); closeGroups();
    if (focus) button.focus();
  };
  header.onlaqpclose = closeMenu;
  if (!header.dataset.navCloseBound) {
    header.dataset.navCloseBound = '';
    header.addEventListener('laqp-close-menu', () => header.onlaqpclose?.());
  }
  button.onclick = () => {
    const open = button.getAttribute('aria-expanded') !== 'true';
    header.classList.toggle('nav-open', open); button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', siteNavText(open ? 'closeMenu' : 'open', lang));
    if (open) nav.querySelector('a, summary')?.focus();
    else closeGroups();
  };
  nav.onclick = event => { if (event.target.closest('a')) closeMenu(); };
  nav.querySelectorAll('details').forEach(group => { group.ontoggle = () => {
    if (group.open) nav.querySelectorAll('details').forEach(other => { if (other !== group) other.open = false; });
  }; });
  if (!window.__laqpMobileNavBound) {
    window.__laqpMobileNavBound = true;
    const close = () => header.onlaqpclose?.();
    document.addEventListener('pointerdown', event => { if (!header.contains(event.target)) close(); });
    document.addEventListener('focusin', event => { if (!header.contains(event.target) && !event.target.closest?.('dialog')) close(); });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      const open = nav.querySelector('details[open]');
      if (open) { open.open = false; open.querySelector('summary').focus(); }
      else if (header.classList.contains('nav-open')) { header.onlaqpclose?.(true); }
    });
    window.matchMedia(SITE_NAV_DESKTOP_QUERY).addEventListener('change', close);
  }
}

/* pie:inicio — lo escribe rutas.py desde Herramientas/Recursos/Sitio/pie.json. No editar acá. */
const LAQP_FOOTER_HTML = {"es":"<footer class=\"site-footer\" id=\"site-footer\"><section class=\"laqp-support-strip\" id=\"apoyar-laqp\" aria-labelledby=\"laqp-support-strip-title\"><div class=\"laqp-support-strip-copy\"><h2 class=\"laqp-support-strip-title\" id=\"laqp-support-strip-title\">Ayudanos a seguir haciendo crecer LAqP <span aria-hidden=\"true\">❤️</span></h2><p class=\"laqp-support-strip-body\">Detrás de cada parche, herramienta y actualización hay muchas horas de trabajo. Si disfrutás de lo que hacemos, tu apoyo nos ayuda a seguir creando contenido gratuito para todos.</p></div><a class=\"laqp-support-strip-cta\" href=\"/support/\">Quiero apoyar el proyecto</a></section><div class=\"site-footer-inner\"><a class=\"site-footer-brand\" href=\"/\" aria-label=\"Inicio de LAqP\"><img src=\"/assets/images/portada/logo-96.webp\" alt=\"\" width=\"40\" height=\"40\" loading=\"lazy\"><bdi>LAqP</bdi></a><nav class=\"site-footer-links\" aria-label=\"Sobre el sitio\"><a href=\"/about/\">Acerca de LAqP</a><a href=\"/contact/\">Contacto</a><a href=\"/faq/\">Ayuda</a><a href=\"/legal/privacy-policy/\">Privacidad</a><a href=\"/legal/cookies/\">Cookies</a><a href=\"/legal/terms/\">Términos</a><a href=\"/legal/dmca/\">DMCA</a></nav><nav class=\"site-footer-social\" aria-label=\"Redes\"><a href=\"https://www.youtube.com/@L.A.q.P\" target=\"_blank\" rel=\"noopener noreferrer\">YouTube</a><a href=\"https://www.instagram.com/laaranapicante/\" target=\"_blank\" rel=\"noopener noreferrer\">Instagram</a><a href=\"https://www.tiktok.com/@laaraniapicante\" target=\"_blank\" rel=\"noopener noreferrer\">TikTok</a></nav><nav class=\"site-footer-languages\" aria-label=\"Idioma\"><a href=\"{RUTA}\" hreflang=\"es\" lang=\"es\" data-laqp-language=\"es\" aria-current=\"true\">Español</a><a href=\"/en{RUTA}\" hreflang=\"en\" lang=\"en\" data-laqp-language=\"en\">English</a><a href=\"/pt{RUTA}\" hreflang=\"pt\" lang=\"pt\" data-laqp-language=\"pt\">Português</a><a href=\"/it{RUTA}\" hreflang=\"it\" lang=\"it\" data-laqp-language=\"it\">Italiano</a><a href=\"/ar{RUTA}\" hreflang=\"ar\" lang=\"ar\" data-laqp-language=\"ar\">العربية</a></nav></div></footer>","en":"<footer class=\"site-footer\" id=\"site-footer\"><section class=\"laqp-support-strip\" id=\"apoyar-laqp\" aria-labelledby=\"laqp-support-strip-title\"><div class=\"laqp-support-strip-copy\"><h2 class=\"laqp-support-strip-title\" id=\"laqp-support-strip-title\">Help us keep growing LAqP <span aria-hidden=\"true\">❤️</span></h2><p class=\"laqp-support-strip-body\">Behind every patch, tool and update there are many hours of work. If you enjoy what we do, your support helps us keep creating free content for everyone.</p></div><a class=\"laqp-support-strip-cta\" href=\"/en/support/\">I want to support the project</a></section><div class=\"site-footer-inner\"><a class=\"site-footer-brand\" href=\"/en/\" aria-label=\"LAqP home\"><img src=\"/assets/images/portada/logo-96.webp\" alt=\"\" width=\"40\" height=\"40\" loading=\"lazy\"><bdi>LAqP</bdi></a><nav class=\"site-footer-links\" aria-label=\"About this site\"><a href=\"/en/about/\">About LAqP</a><a href=\"/en/contact/\">Contact</a><a href=\"/en/faq/\">Help</a><a href=\"/en/legal/privacy-policy/\">Privacy</a><a href=\"/en/legal/cookies/\">Cookies</a><a href=\"/en/legal/terms/\">Terms</a><a href=\"/en/legal/dmca/\">DMCA</a></nav><nav class=\"site-footer-social\" aria-label=\"Social media\"><a href=\"https://www.youtube.com/@L.A.q.P\" target=\"_blank\" rel=\"noopener noreferrer\">YouTube</a><a href=\"https://www.instagram.com/laaranapicante/\" target=\"_blank\" rel=\"noopener noreferrer\">Instagram</a><a href=\"https://www.tiktok.com/@laaraniapicante\" target=\"_blank\" rel=\"noopener noreferrer\">TikTok</a></nav><nav class=\"site-footer-languages\" aria-label=\"Language\"><a href=\"{RUTA}\" hreflang=\"es\" lang=\"es\" data-laqp-language=\"es\">Español</a><a href=\"/en{RUTA}\" hreflang=\"en\" lang=\"en\" data-laqp-language=\"en\" aria-current=\"true\">English</a><a href=\"/pt{RUTA}\" hreflang=\"pt\" lang=\"pt\" data-laqp-language=\"pt\">Português</a><a href=\"/it{RUTA}\" hreflang=\"it\" lang=\"it\" data-laqp-language=\"it\">Italiano</a><a href=\"/ar{RUTA}\" hreflang=\"ar\" lang=\"ar\" data-laqp-language=\"ar\">العربية</a></nav></div></footer>","pt":"<footer class=\"site-footer\" id=\"site-footer\"><section class=\"laqp-support-strip\" id=\"apoyar-laqp\" aria-labelledby=\"laqp-support-strip-title\"><div class=\"laqp-support-strip-copy\"><h2 class=\"laqp-support-strip-title\" id=\"laqp-support-strip-title\">Ajude-nos a continuar fazendo o LAqP crescer <span aria-hidden=\"true\">❤️</span></h2><p class=\"laqp-support-strip-body\">Por trás de cada patch, ferramenta e atualização há muitas horas de trabalho. Se você curte o que fazemos, seu apoio nos ajuda a continuar criando conteúdo gratuito para todos.</p></div><a class=\"laqp-support-strip-cta\" href=\"/pt/support/\">Quero apoiar o projeto</a></section><div class=\"site-footer-inner\"><a class=\"site-footer-brand\" href=\"/pt/\" aria-label=\"Início do LAqP\"><img src=\"/assets/images/portada/logo-96.webp\" alt=\"\" width=\"40\" height=\"40\" loading=\"lazy\"><bdi>LAqP</bdi></a><nav class=\"site-footer-links\" aria-label=\"Sobre o site\"><a href=\"/pt/about/\">Sobre o LAqP</a><a href=\"/pt/contact/\">Contato</a><a href=\"/pt/faq/\">Ajuda</a><a href=\"/pt/legal/privacy-policy/\">Privacidade</a><a href=\"/pt/legal/cookies/\">Cookies</a><a href=\"/pt/legal/terms/\">Termos</a><a href=\"/pt/legal/dmca/\">DMCA</a></nav><nav class=\"site-footer-social\" aria-label=\"Redes sociais\"><a href=\"https://www.youtube.com/@L.A.q.P\" target=\"_blank\" rel=\"noopener noreferrer\">YouTube</a><a href=\"https://www.instagram.com/laaranapicante/\" target=\"_blank\" rel=\"noopener noreferrer\">Instagram</a><a href=\"https://www.tiktok.com/@laaraniapicante\" target=\"_blank\" rel=\"noopener noreferrer\">TikTok</a></nav><nav class=\"site-footer-languages\" aria-label=\"Idioma\"><a href=\"{RUTA}\" hreflang=\"es\" lang=\"es\" data-laqp-language=\"es\">Español</a><a href=\"/en{RUTA}\" hreflang=\"en\" lang=\"en\" data-laqp-language=\"en\">English</a><a href=\"/pt{RUTA}\" hreflang=\"pt\" lang=\"pt\" data-laqp-language=\"pt\" aria-current=\"true\">Português</a><a href=\"/it{RUTA}\" hreflang=\"it\" lang=\"it\" data-laqp-language=\"it\">Italiano</a><a href=\"/ar{RUTA}\" hreflang=\"ar\" lang=\"ar\" data-laqp-language=\"ar\">العربية</a></nav></div></footer>","it":"<footer class=\"site-footer\" id=\"site-footer\"><section class=\"laqp-support-strip\" id=\"apoyar-laqp\" aria-labelledby=\"laqp-support-strip-title\"><div class=\"laqp-support-strip-copy\"><h2 class=\"laqp-support-strip-title\" id=\"laqp-support-strip-title\">Aiutaci a far crescere LAqP <span aria-hidden=\"true\">❤️</span></h2><p class=\"laqp-support-strip-body\">Dietro ogni patch, strumento e aggiornamento ci sono molte ore di lavoro. Se ti piace quello che facciamo, il tuo sostegno ci aiuta a continuare a creare contenuti gratuiti per tutti.</p></div><a class=\"laqp-support-strip-cta\" href=\"/it/support/\">Voglio sostenere il progetto</a></section><div class=\"site-footer-inner\"><a class=\"site-footer-brand\" href=\"/it/\" aria-label=\"Home di LAqP\"><img src=\"/assets/images/portada/logo-96.webp\" alt=\"\" width=\"40\" height=\"40\" loading=\"lazy\"><bdi>LAqP</bdi></a><nav class=\"site-footer-links\" aria-label=\"Informazioni sul sito\"><a href=\"/it/about/\">Informazioni su LAqP</a><a href=\"/it/contact/\">Contatti</a><a href=\"/it/faq/\">Aiuto</a><a href=\"/it/legal/privacy-policy/\">Privacy</a><a href=\"/it/legal/cookies/\">Cookie</a><a href=\"/it/legal/terms/\">Termini</a><a href=\"/it/legal/dmca/\">DMCA</a></nav><nav class=\"site-footer-social\" aria-label=\"Social\"><a href=\"https://www.youtube.com/@L.A.q.P\" target=\"_blank\" rel=\"noopener noreferrer\">YouTube</a><a href=\"https://www.instagram.com/laaranapicante/\" target=\"_blank\" rel=\"noopener noreferrer\">Instagram</a><a href=\"https://www.tiktok.com/@laaraniapicante\" target=\"_blank\" rel=\"noopener noreferrer\">TikTok</a></nav><nav class=\"site-footer-languages\" aria-label=\"Lingua\"><a href=\"{RUTA}\" hreflang=\"es\" lang=\"es\" data-laqp-language=\"es\">Español</a><a href=\"/en{RUTA}\" hreflang=\"en\" lang=\"en\" data-laqp-language=\"en\">English</a><a href=\"/pt{RUTA}\" hreflang=\"pt\" lang=\"pt\" data-laqp-language=\"pt\">Português</a><a href=\"/it{RUTA}\" hreflang=\"it\" lang=\"it\" data-laqp-language=\"it\" aria-current=\"true\">Italiano</a><a href=\"/ar{RUTA}\" hreflang=\"ar\" lang=\"ar\" data-laqp-language=\"ar\">العربية</a></nav></div></footer>","ar":"<footer class=\"site-footer\" id=\"site-footer\"><section class=\"laqp-support-strip\" id=\"apoyar-laqp\" aria-labelledby=\"laqp-support-strip-title\"><div class=\"laqp-support-strip-copy\"><h2 class=\"laqp-support-strip-title\" id=\"laqp-support-strip-title\">ساعدنا على مواصلة تنمية LAqP <span aria-hidden=\"true\">❤️</span></h2><p class=\"laqp-support-strip-body\">وراء كل باتش وأداة وتحديث ساعات طويلة من العمل. إذا كنت تستمتع بما نقدمه، فإن دعمك يساعدنا على مواصلة إنشاء محتوى مجاني للجميع.</p></div><a class=\"laqp-support-strip-cta\" href=\"/ar/support/\">أريد دعم المشروع</a></section><div class=\"site-footer-inner\"><a class=\"site-footer-brand\" href=\"/ar/\" aria-label=\"الصفحة الرئيسية لـ LAqP\"><img src=\"/assets/images/portada/logo-96.webp\" alt=\"\" width=\"40\" height=\"40\" loading=\"lazy\"><bdi>LAqP</bdi></a><nav class=\"site-footer-links\" aria-label=\"عن الموقع\"><a href=\"/ar/about/\">عن LAqP</a><a href=\"/ar/contact/\">اتصل بنا</a><a href=\"/ar/faq/\">المساعدة</a><a href=\"/ar/legal/privacy-policy/\">الخصوصية</a><a href=\"/ar/legal/cookies/\">ملفات تعريف الارتباط</a><a href=\"/ar/legal/terms/\">الشروط</a><a href=\"/ar/legal/dmca/\">DMCA</a></nav><nav class=\"site-footer-social\" aria-label=\"وسائل التواصل\"><a href=\"https://www.youtube.com/@L.A.q.P\" target=\"_blank\" rel=\"noopener noreferrer\">YouTube</a><a href=\"https://www.instagram.com/laaranapicante/\" target=\"_blank\" rel=\"noopener noreferrer\">Instagram</a><a href=\"https://www.tiktok.com/@laaraniapicante\" target=\"_blank\" rel=\"noopener noreferrer\">TikTok</a></nav><nav class=\"site-footer-languages\" aria-label=\"اللغة\"><a href=\"{RUTA}\" hreflang=\"es\" lang=\"es\" data-laqp-language=\"es\">Español</a><a href=\"/en{RUTA}\" hreflang=\"en\" lang=\"en\" data-laqp-language=\"en\">English</a><a href=\"/pt{RUTA}\" hreflang=\"pt\" lang=\"pt\" data-laqp-language=\"pt\">Português</a><a href=\"/it{RUTA}\" hreflang=\"it\" lang=\"it\" data-laqp-language=\"it\">Italiano</a><a href=\"/ar{RUTA}\" hreflang=\"ar\" lang=\"ar\" data-laqp-language=\"ar\" aria-current=\"true\">العربية</a></nav></div></footer>"};
/* pie:fin */

// Pie único del sitio, con el único selector de idioma. Las páginas generadas ya lo traen en el HTML; el resto lo recibe acá.
function renderSiteFooter() {
  let footer = document.getElementById('site-footer');
  if (!footer) {
    const lang = laqpNavLanguage();
    const box = document.createElement('template');
    box.innerHTML = LAQP_FOOTER_HTML[lang].replaceAll('{RUTA}', document.querySelector('[data-404]') ? '/' : laqpBasePath());
    document.querySelectorAll('.site-footer').forEach(old => old.remove());
    document.body.append(box.content);
    footer = document.getElementById('site-footer');
  }
  footer.querySelectorAll('[data-laqp-language]').forEach(link => {
    // La página equivalente, con sus parámetros: si no existe en otro idioma, cada enlace ya apunta a la ruta base.
    link.addEventListener('click', event => {
      try { localStorage.setItem('laqpDatabaseLanguage', link.dataset.laqpLanguage); } catch { /* sin almacenamiento */ }
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
      link.href = new URL(link.href).pathname + window.location.search + window.location.hash;
    });
  });
}

function getDatabaseDirectoryView() {
  const metaView = document.querySelector('meta[name="laqp-database-view"]')?.content;
  if (metaView) return metaView;
  const path = window.location.pathname.replace(/\/+$/, '/').toLowerCase();
  if (path.endsWith('/database/players/') || path.endsWith('/spider-patch-db/players/')) return 'players';
  if (path.endsWith('/database/teams/') || path.endsWith('/spider-patch-db/teams/')) return 'teams';
  if (path.endsWith('/database/leagues/') || path.endsWith('/spider-patch-db/competitions/')) return 'leagues';
  return '';
}

function getDatabaseDirectoryTarget(view) {
  const params = new URLSearchParams(window.location.search);
  params.set('view', view);
  return `${laqpDatabaseUrl('')}?${params.toString()}`;
}

function rescueDatabaseDirectoryPage() {
  const view = getDatabaseDirectoryView();
  if (!view) return;

  const targetId = view === 'teams' ? 'teams-grid-view' : `${view}-view`;
  const activeView = document.getElementById(targetId)?.classList.contains('active');
  if (activeView) return;

  document.documentElement.classList.add('laqp-js');

  const main = document.getElementById('main');
  const fallback = document.querySelector('.js-prerender-fallback') || document.querySelector('#main > .guides-library-panel');
  if (fallback) fallback.style.display = 'none';

  let loader = document.getElementById('loading-overlay');
  if (!loader && main) {
    loader = document.createElement('div');
    loader.id = 'loading-overlay';
    loader.innerHTML = '<div class="spinner"></div><span class="loading-message">Cargando base de datos...</span>';
    main.prepend(loader);
  }
  if (loader) {
    loader.classList.add('js-hydration-loader');
    loader.style.display = 'flex';
  }

  const hasAppScript = Array.from(document.scripts).some(script => {
    const src = script.getAttribute('src') || '';
    return src.includes('js/app.js');
  });
  const hasInteractiveShell = !!document.getElementById(targetId);
  const delay = hasAppScript && hasInteractiveShell ? 6000 : 250;

  window.clearTimeout(window.__laqpDatabaseDirectoryRescueTimer);
  window.__laqpDatabaseDirectoryRescueTimer = window.setTimeout(() => {
    const hydrated = document.getElementById(targetId)?.classList.contains('active');
    if (!hydrated) window.location.replace(getDatabaseDirectoryTarget(view));
  }, delay);
}

function initSiteNavigation() {
  renderHeaderBrand();
  renderMainNav();
}

// Cuenta, comentarios, cookies y pie en el idioma de la página. Las páginas de paginas_localizadas.py ya traen el
// traductor; las portadas, Spider Patch y su DB lo cargan acá. En español no se descarga nada.
const LAQP_PAGE_I18N_VERSION = '20261221d';
function laqpLoadInterfaceTranslations() {
  const language = laqpNavLanguage();
  window.LAQP_DATE_LOCALE = { es: 'es-AR', en: 'en-GB', pt: 'pt-BR', it: 'it-IT', ar: 'ar-u-nu-latn' }[language];
  if (language === 'es' || window.laqpT) return;
  laqpLoadScript(`/js/i18n/pages/comun.${language}.js?v=${LAQP_PAGE_I18N_VERSION}`)
    .then(() => laqpLoadScript(`/js/page-i18n.js?v=${LAQP_PAGE_I18N_VERSION}`))
    .catch(() => {});
}

if (laqpNavigationOnly) initSiteNavigation();
else document.addEventListener('DOMContentLoaded', () => {
  initSiteNavigation();
  laqpLoadInterfaceTranslations();
  renderSiteFooter();
  // Apoyo voluntario: acceso secundario en el menú e invitación tras las descargas (la franja es parte del pie).
  laqpLoadScript('/js/laqp-support.js?v=20261222').catch(() => {});
  if (['database', 'dts'].includes(currentPageKey())) {
    import('/js/database-donation.js?v=20261113-ga4')
      .then(({ startDatabaseDonation }) => startDatabaseDonation()).catch(() => {});
  }
  if (typeof applyI18nToDocument === 'function') applyI18nToDocument();
  if (typeof renderLanguagePrompt === 'function') {
    renderLanguagePrompt();
  }
  rescueDatabaseDirectoryPage();
});

window.addEventListener('pageshow', rescueDatabaseDirectoryPage);

/* Cuentas globales -------------------------------------------------------
 * Se carga de forma progresiva para conservar el sitio estático y evitar
 * requests de comentarios en páginas que no los tienen.
 */
function laqpLoadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-laqp-src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') resolve();
      else {
        existing.addEventListener('load', resolve, { once: true });
        existing.addEventListener('error', reject, { once: true });
      }
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.dataset.laqpSrc = src;
    script.addEventListener('load', () => { script.dataset.loaded = 'true'; resolve(); }, { once: true });
    script.addEventListener('error', reject, { once: true });
    document.head.appendChild(script);
  });
}

function laqpLoadAccountStyles() {
  if (document.querySelector('link[data-laqp-account-styles]')) return;
  // Mi cuenta, perfiles y moderación suman su propia hoja; el resto del sitio no la descarga.
  const community = document.querySelector('[data-laqp-account-page], [data-laqp-public-profile], #admin-comments-content');
  ['laqp-account', ...(community ? ['laqp-community'] : [])].forEach(name => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `/css/${name}.css?v=20261223e`;
    link.dataset.laqpAccountStyles = '';
    document.head.appendChild(link);
  });
}

function laqpCommentContext() {
  const path = window.location.pathname.replace(/\/+$/, '');
  const parts = path.split('/').filter(Boolean);
  const playerId = document.querySelector('meta[name="laqp-player-id"]')?.content;
  const spdbKind = laqpIsSpdbPage() ? parts[parts[0] === 'spider-patch-db' ? 1 : 2] : '';
  if ((parts[0] === 'player' || spdbKind === 'players' || /player\.html$/i.test(path)) && playerId) {
    return { pageType: 'player', pageId: playerId };
  }
  const teamId = document.querySelector('meta[name="laqp-team-id"]')?.content;
  if ((parts[0] === 'team' || spdbKind === 'teams' || /team\.html$/i.test(path)) && teamId) {
    return { pageType: 'team', pageId: teamId };
  }
  if (parts[0] === 'tactics' && parts[1]) {
    return { pageType: 'tactic', pageId: decodeURIComponent(parts[1]) };
  }
  // Spider Patch: la identidad de comentarios y valoraciones es el slug histórico, igual en los cinco idiomas.
  if (laqpIsSpiderPatchPage()) {
    const host = document.querySelector('[data-laqp-comments][data-page-type="download"][data-page-id]');
    return host ? { pageType: 'download', pageId: host.dataset.pageId } : null;
  }
  if (parts[0] === 'option-files' && parts[1] && !parts[2]) {
    return { pageType: 'download', pageId: decodeURIComponent(parts[1]) };
  }
  const managerId = document.querySelector('[data-laqp-manager-id]')?.dataset.laqpManagerId;
  if (parts[0] === 'managers' && parts[1] && managerId) {
    return { pageType: 'manager', pageId: managerId };
  }
  return null;
}

function laqpEnsureCommentHost() {
  const context = laqpCommentContext();
  if (!context) return null;
  const hosts = [...document.querySelectorAll('[data-laqp-comments]')];
  let host = hosts.find(candidate => candidate.dataset.pageType === context.pageType && candidate.dataset.pageId === context.pageId) || hosts[0] || null;
  hosts.forEach(candidate => {
    if (candidate !== host) candidate.remove();
  });
  if (!host) {
    host = document.createElement('section');
    host.dataset.laqpComments = '';
    const mount = document.querySelector('#player-page, #team-page, #tactics-page, #downloads-page, #dts-page, main');
    (mount || document.body).appendChild(host);
  }
  host.dataset.pageType = context.pageType;
  host.dataset.pageId = context.pageId;
  return host;
}

function laqpRefreshSocialComponents() {
  const host = laqpEnsureCommentHost();
  if (!host) return;
  document.dispatchEvent(new CustomEvent('laqp-social-refresh'));
}

// La campana sólo se descarga con la sesión iniciada; sin sesión no hay ninguna consulta.
function laqpWatchNotifications() {
  if (laqpNavigationOnly) return;
  const start = () => {
    if (!window.LAQPAuth?.user || !window.LAQPAuth.profile || window.LAQPNotifications) return;
    laqpLoadScript('/js/community.js?v=20261223d')
      .then(() => laqpLoadScript('/js/notifications.js?v=20261223d')).catch(() => {});
  };
  document.addEventListener('laqp-auth-change', start);
  start();
}

async function laqpBootstrapAccounts() {
  const publicProfilePage = document.querySelector('[data-laqp-public-profile]');
  const accountPage = document.querySelector('[data-laqp-account-page]');
  try {
    if (accountPage || publicProfilePage) laqpLoadAccountStyles();
    if (!window.supabase) await laqpLoadScript(laqpNavigationOnly
      ? '/draft/vendor/supabase-sdk.js'
      : 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js');
    await laqpLoadScript('/js/supabaseClient.js?v=20261005c');
    if (!window.LAQP_SUPABASE_CONFIG?.configured) {
      console.warn('[LAqP] Cuentas y comentarios desactivados: configurá SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY en js/supabaseClient.js.');
      if (accountPage) accountPage.textContent = 'Las cuentas todavía no están habilitadas.';
      if (publicProfilePage) publicProfilePage.textContent = 'Los perfiles públicos todavía no están habilitados.';
      return { configured: false };
    }
    laqpLoadAccountStyles();
    const supabaseClient = window.LAQP_SUPABASE || window.LAQPCreateSupabaseClient?.();
    if (!supabaseClient) throw new Error('No se pudo inicializar el cliente de Supabase.');
    if (!window.LAQPAuth) await laqpLoadScript('/js/auth.js?v=20261223d');
    const commentHost = laqpEnsureCommentHost();
    const moderationPage = document.querySelector('#admin-comments-content');
    if (accountPage || publicProfilePage || moderationPage || commentHost) await laqpLoadScript('/js/community.js?v=20261223d');
    if (accountPage || publicProfilePage || moderationPage) await laqpLoadScript('/js/content-index.js?v=20261008a');
    if (accountPage || publicProfilePage) await laqpLoadScript('/js/public-profile.js?v=20261223f');
    if (accountPage) await laqpLoadScript('/js/account-page.js?v=20261223f');
    if (commentHost) {
      await laqpLoadScript('/js/user-content.js?v=20261221c');
      await laqpLoadScript('/js/comments.js?v=20261223d');
      laqpRefreshSocialComponents();
    }
    laqpWatchNotifications();
    return { configured: true, client: window.LAQP_SUPABASE };
  } catch (error) {
    console.warn('[LAqP] Cuentas y comentarios no están disponibles; el resto del sitio continúa normalmente.', error);
    if (accountPage) accountPage.textContent = 'No pudimos inicializar tu cuenta. Revisá la conexión y recargá la página.';
    if (publicProfilePage) publicProfilePage.textContent = 'No pudimos cargar este perfil. Probá de nuevo más tarde.';
    return { configured: false, error };
  }
}

document.addEventListener('laqp-content-rendered', laqpRefreshSocialComponents);

if (!laqpNavigationOnly || laqpRestoreSession) window.LAQPAccountReady = document.readyState === 'loading'
  ? new Promise(resolve => document.addEventListener('DOMContentLoaded', () => resolve(laqpBootstrapAccounts()), { once: true })).then(value => value)
  : laqpBootstrapAccounts();

// Spider Patch DB "Volver": a real link to the parent page; within the site it returns to the previous page.
document.addEventListener('click', event => {
  const link = event.target instanceof Element ? event.target.closest('a[data-spdb-back]') : null;
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  let sameSite = false;
  try { sameSite = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin && document.referrer !== window.location.href; } catch (error) { sameSite = false; }
  if (sameSite && window.history.length > 1) {
    event.preventDefault();
    window.history.back();
  }
});
