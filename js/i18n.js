'use strict';

const I18N_STORAGE_KEY = 'laqpDatabaseLanguage';
const I18N_LEGACY_STORAGE_KEY = 'laqpLanguage';
const I18N_PROMPT_KEY = 'laqpLanguagePrompted';

const I18N_LANGUAGES = {
  es: { label: 'Español', native: 'Español' },
  en: { label: 'English', native: 'English' },
  pt: { label: 'Português', native: 'Português' },
  it: { label: 'Italiano', native: 'Italiano' },
  ...(laqpIsLocalizedSectionPath() ? { ar: { label:'Arabic', native:'العربية' } } : {}),
};

// Estándar multidioma de LAqP.website: español en la raíz y /en/, /pt/, /it/, /ar/ (siempre en minúsculas).
// Las páginas sin versión por idioma conservan la preferencia guardada.
const LAQP_URL_LANGUAGES = ['es', 'en', 'pt', 'it', 'ar'];
function laqpPathLanguage(pathname = window.location.pathname) {
  const match = /^\/(en|pt|it|ar)(?=\/|$)/.exec(pathname || '');
  return match ? match[1] : 'es';
}
function laqpStripLanguagePrefix(pathname = window.location.pathname) {
  return String(pathname || '/').replace(/^\/(en|pt|it|ar)(?=\/|$)/, '') || '/';
}
function laqpIsLocalizedSectionPath(pathname = window.location.pathname) {
  // Spider Patch DB, y toda página que declare data-page-locales (la agrega paginas_localizadas.py).
  return /^\/spider-patch-db(?:\/|$)/.test(laqpStripLanguagePrefix(pathname)) || Boolean(document.documentElement?.dataset.pageLocales);
}
function laqpLocalizedPath(lang, pathname = window.location.pathname) {
  const base = laqpStripLanguagePrefix(pathname);
  return lang && lang !== 'es' ? `/${lang}${base.startsWith('/') ? base : `/${base}`}` : base;
}

const I18N_DEFAULT_LANG = 'es';
const I18N_SUPPORTED_PROMPT_LANGS = new Set(['en', 'pt', 'it']);

const I18N_MESSAGES = {
  es: {
    'nav.home': 'Inicio',
    'nav.downloads': 'Spider Patch',
    'nav.tutorials': 'Tutoriales',
    'nav.database': 'Base de Datos',
    'nav.lineups': 'Alineaciones',
    'nav.miniface-studio': 'Miniface Studio',
    'nav.kit-color-studio': 'Kit Color Studio',
    'nav.dts': 'DTs',
    'nav.guides': 'Guías',
    'nav.scouting': 'Scouting Master League',
    'nav.tactics': 'Tácticas',
    'nav.calculator': 'Calculadora',
    'nav.about': 'Acerca de',
    'footer.copy': 'LAqP.website: stats, caras, plantillas, guias, tacticas, descargas y base de datos para PES 2018 actualizado.',
    'footer.linksLabel': 'Enlaces utiles',
    'footer.contact': 'Contacto',
    'footer.privacy': 'Politica de privacidad',
    'footer.help': 'Ayuda / FAQ',
    'language.label': 'Idioma',
    'language.promptTitle': 'Idioma detectado',
    'language.promptBody': 'Tu navegador parece estar en {language}. Querés cambiar la base de datos a ese idioma?',
    'language.promptAccept': 'Cambiar',
    'language.promptDecline': 'Seguir en español',
    'search.players': 'Buscar jugadores...',
    'loading.database': 'Cargando base de datos...',
    'loading.player': 'Cargando jugador...',
    'loading.team': 'Cargando equipo...',
    'loading.league': 'Cargando liga...',
    'common.home': 'Inicio',
    'common.database': 'Base de datos',
    'common.leagues': 'Ligas',
    'common.teams': 'Equipos',
    'common.players': 'Jugadores',
    'common.favorites': 'Favoritos',
    'common.name': 'Nombre',
    'common.club': 'Club',
    'common.league': 'Liga',
    'common.country': 'País',
    'common.type': 'Tipo',
    'common.nationality': 'Nacionalidad',
    'common.position': 'Posición',
    'common.positionShort': 'Pos',
    'common.nationalityShort': 'Nac',
    'common.overall': 'Media',
    'common.age': 'Edad',
    'common.height': 'Altura',
    'common.heightShort': 'Alt',
    'common.weight': 'Peso',
    'common.foot': 'Pie',
    'common.any': 'Cualquiera',
    'common.allMasc': 'Todos',
    'common.allFem': 'Todas',
    'common.yes': 'Sí',
    'common.no': 'No',
    'common.back': 'Volver',
    'common.backToDatabase': '← Volver a la base de datos',
    'common.backToLeagues': '◀ Volver a Ligas',
    'common.cleanFilters': 'Limpiar filtros',
    'common.activeFilters': 'Filtros activos',
    'common.noActiveFilters': 'Sin filtros activos',
    'common.pageOf': 'página {page} de {pages}',
    'common.resultsCount': '{count} encontrado(s)',
    'db.homeTitle': 'Base de datos de jugadores',
    'db.homeDesc': 'Explora ligas, equipos y jugadores desde un menu interno simple.',
    'db.exploreLeagues': 'Explorar ligas',
    'db.exploreLeaguesDesc': 'Ver competiciones y sus equipos',
    'db.exploreTeams': 'Explorar equipos',
    'db.exploreTeamsDesc': 'Entrar directo a clubes y selecciones',
    'db.searchPlayers': 'Buscar jugadores',
    'db.searchPlayersDesc': 'Filtrar por nombre, club, media y habilidades',
    'db.myFavorites': 'Mis favoritos',
    'db.leaguesAvailable': '{count} ligas disponibles',
    'db.leaguesFound': '{count} liga(s) encontrada(s)',
    'db.teamsWithLeague': '{count} equipos con liga asignada',
    'db.teamsWithLeaguePage': '{count} equipos con liga asignada · pagina {page} de {pages}',
    'db.teamsFoundPage': '{count} equipo(s) encontrado(s) · pagina {page} de {pages}',
    'db.teamCount': '{count} equipo(s)',
    'db.playerCount': '{count} jugador(es)',
    'db.playersPage': '{count} jugadores · pagina {page} de {pages}',
    'db.allPlayers': 'Todos los jugadores',
    'db.specialPlayers': '★ Jugadores especiales',
    'db.searchLeague': 'Buscar liga...',
    'db.searchTeam': 'Buscar equipo',
    'db.searchPlayer': 'Buscar jugador',
    'db.leaguesAndTeams': 'Ligas y equipos',
    'filters.teamTitle': 'Filtros de equipos',
    'filters.teamSubtitle': 'Busca por datos del juego y metricas calculadas desde el plantel.',
    'filters.playerTitle': 'Filtros de jugadores',
    'filters.playerSubtitle': 'Usa lo basico para buscar rapido y abre lo avanzado cuando necesites precision.',
    'filters.basic': 'Filtros basicos',
    'filters.advancedData': 'Datos avanzados',
    'filters.playerStats': 'Stats del jugador',
    'filters.skills': 'Habilidades',
    'filters.skillsHelp': 'Se muestran jugadores que tengan todas las habilidades elegidas.',
    'filters.show': 'Mostrar filtros',
    'filters.hide': 'Ocultar filtros',
    'filters.showAdvanced': 'Mostrar filtros avanzados',
    'filters.hideAdvanced': 'Ocultar filtros avanzados',
    'filters.avgRange': 'Media promedio',
    'filters.playerQty': 'Cantidad de jugadores',
    'filters.role': 'Rol',
    'filters.playingStyle': 'Estilo de juego',
    'filters.comStyle': 'Estilo COM',
    'filters.dominantFoot': 'Pie dominante',
    'filters.faceScan': 'Cara escaneada',
    'filters.left': 'Izquierdo',
    'filters.right': 'Derecho',
    'filters.goalkeeper': 'Portero',
    'filters.defender': 'Defensa',
    'filters.midfielder': 'Mediocampista',
    'filters.forward': 'Delantero',
    'sort.players': 'Ordenar jugadores',
    'sort.sort': 'Ordenar',
    'sort.original': 'Orden original',
    'sort.directionAsc': 'A-Z / menor-mayor',
    'sort.directionDesc': 'Z-A / mayor-menor',
    'sort.reset': 'Reset',
    'favorites.remove': 'Quitar de favoritos',
    'favorites.add': 'Agregar a favoritos',
    'favorites.in': 'En favoritos',
    'favorites.emptyTitle': '⭐ Mis Favoritos',
    'favorites.empty1': 'No tienes jugadores en favoritos todavia.',
    'favorites.empty2': 'Usa el boton ☆ en cualquier jugador para agregarlo aqui.',
    'favorites.clear': '× Limpiar favoritos',
    'favorites.confirmClear': '¿Eliminar todos los favoritos?',
    'favorites.missing': '⚠️ {count} jugador(es) ya no estan disponibles en la base de datos.',
    'player.unknown': 'Jugador desconocido',
    'player.alsoNational': 'También juega para su selección.',
    'player.stats': 'Estadísticas',
    'player.abilities': 'Habilidades',
    'player.roles': 'Roles',
    'player.playerSkills': 'Habilidades de jugador',
    'player.comStyles': 'Estilos de juego COM',
    'player.appearance': 'Apariencia',
    'player.appearanceInfo': 'Estos valores definen el aspecto del jugador en el editor del juego.',
    'player.suitablePositions': 'Posiciones aptas',
    'player.positionView': 'Vista de posiciones',
    'player.positionMap': 'Mapa de posiciones aptas',
    'player.colors': 'Colores',
    'player.letters': 'Letras',
    'player.similar': 'Jugadores similares',
    'player.noSimilar': 'No hay datos suficientes para calcular jugadores similares.',
    'player.openCard': 'Abrir ficha',
    'player.noAppearance': 'No hay datos de apariencia para este jugador.',
    'player.scanned': 'Este jugador esta escaneado en el juego.',
    'player.usesBaseFace': 'Usa la cara base de: <strong>{name}</strong>',
    'player.usesBaseFaceUnknown': 'Usa la cara base de un jugador.',
    'player.miniface': 'Miniface: <strong>{name}</strong>',
    'team.squad': 'Plantilla',
    'team.noPlayers': 'No hay jugadores en este equipo.',
    'team.noFilterResults': 'Sin resultados para los filtros seleccionados.',
    'team.others': 'Otros',
    'team.initialFormation': 'Formacion inicial',
    'team.tactics': 'Tacticas',
    'team.assignments': 'Asignaciones',
    'team.general': 'General',
    'team.withBall': 'Con Balon',
    'team.withoutBall': 'Sin Balon',
    'errors.databaseLoad': 'Error al cargar los archivos de la base de datos.',
    'errors.noTeams': 'No se encontraron equipos en la base de datos.',
    'errors.noPlayerParams': 'Faltan el ID del jugador o del equipo en la URL.',
    'errors.noTeamParam': 'Falta el ID del equipo en la URL.',
    'errors.noLeagueParam': 'Falta el ID de la liga en la URL.',
    'errors.teamNotPublished': 'Este equipo no forma parte del Option File publicado.',
    'errors.playerNotPublished': 'Este jugador no pertenece a ningun equipo valido de la base de datos.',
    'errors.teamNotFound': 'Equipo con ID "{id}" no encontrado en la base de datos.',
    'errors.playerNotFound': 'Jugador con ID "{id}" no encontrado en la base de datos.',
    'errors.noPlayersForSearch': 'No se encontraron jugadores para "{query}"',
    'errors.leagueNotFound': 'Liga con ID "{id}" no encontrada.',
    'errors.unexpectedStart': 'Error inesperado al iniciar: {message}',
    'errors.unexpected': 'Error inesperado: {message}',
  },
  en: {
    'nav.home': 'Home',
    'nav.downloads': 'Spider Patch',
    'nav.tutorials': 'Tutorials',
    'nav.database': 'Database',
    'nav.lineups': 'Lineups',
    'nav.miniface-studio': 'Miniface Studio',
    'nav.kit-color-studio': 'Kit Color Studio',
    'nav.dts': 'Managers',
    'nav.guides': 'Guides',
    'nav.scouting': 'Scouting Master League',
    'nav.tactics': 'Tactics',
    'nav.calculator': 'Calculator',
    'nav.about': 'About',
    'footer.copy': 'LAqP.website: stats, faces, squads, guides, tactics, downloads and database for updated PES 2018.',
    'footer.linksLabel': 'Useful links',
    'footer.contact': 'Contact',
    'footer.privacy': 'Privacy policy',
    'footer.help': 'Help / FAQ',
    'language.label': 'Language',
    'language.promptTitle': 'Language detected',
    'language.promptBody': 'Your browser seems to be in {language}. Do you want to switch the database to that language?',
    'language.promptAccept': 'Switch',
    'language.promptDecline': 'Keep Spanish',
    'search.players': 'Search players...',
    'loading.database': 'Loading database...',
    'loading.player': 'Loading player...',
    'loading.team': 'Loading team...',
    'loading.league': 'Loading league...',
    'common.home': 'Home',
    'common.database': 'Database',
    'common.leagues': 'Leagues',
    'common.teams': 'Teams',
    'common.players': 'Players',
    'common.favorites': 'Favorites',
    'common.name': 'Name',
    'common.club': 'Club',
    'common.league': 'League',
    'common.country': 'Country',
    'common.type': 'Type',
    'common.nationality': 'Nationality',
    'common.position': 'Position',
    'common.positionShort': 'Pos',
    'common.nationalityShort': 'Nat',
    'common.overall': 'Overall',
    'common.age': 'Age',
    'common.height': 'Height',
    'common.heightShort': 'Hgt',
    'common.weight': 'Weight',
    'common.foot': 'Foot',
    'common.any': 'Any',
    'common.allMasc': 'All',
    'common.allFem': 'All',
    'common.yes': 'Yes',
    'common.no': 'No',
    'common.back': 'Back',
    'common.backToDatabase': '← Back to database',
    'common.backToLeagues': '◀ Back to Leagues',
    'common.cleanFilters': 'Clear filters',
    'common.activeFilters': 'Active filters',
    'common.noActiveFilters': 'No active filters',
    'common.pageOf': 'page {page} of {pages}',
    'common.resultsCount': '{count} found',
    'db.homeTitle': 'Player database',
    'db.homeDesc': 'Browse leagues, teams, and players from a simple internal menu.',
    'db.exploreLeagues': 'Browse leagues',
    'db.exploreLeaguesDesc': 'View competitions and their teams',
    'db.exploreTeams': 'Browse teams',
    'db.exploreTeamsDesc': 'Jump straight into clubs and national teams',
    'db.searchPlayers': 'Search players',
    'db.searchPlayersDesc': 'Filter by name, club, overall, and skills',
    'db.myFavorites': 'My favorites',
    'db.leaguesAvailable': '{count} leagues available',
    'db.leaguesFound': '{count} league(s) found',
    'db.teamsWithLeague': '{count} teams assigned to a league',
    'db.teamsWithLeaguePage': '{count} teams assigned to a league · page {page} of {pages}',
    'db.teamsFoundPage': '{count} team(s) found · page {page} of {pages}',
    'db.teamCount': '{count} team(s)',
    'db.playerCount': '{count} player(s)',
    'db.playersPage': '{count} players · page {page} of {pages}',
    'db.allPlayers': 'All players',
    'db.specialPlayers': '★ Special players',
    'db.searchLeague': 'Search league...',
    'db.searchTeam': 'Search team',
    'db.searchPlayer': 'Search player',
    'db.leaguesAndTeams': 'Leagues and teams',
    'filters.teamTitle': 'Team filters',
    'filters.teamSubtitle': 'Search by game data and squad-based calculated metrics.',
    'filters.playerTitle': 'Player filters',
    'filters.playerSubtitle': 'Use the basics for quick search and open advanced filters when you need precision.',
    'filters.basic': 'Basic filters',
    'filters.advancedData': 'Advanced data',
    'filters.playerStats': 'Player stats',
    'filters.skills': 'Skills',
    'filters.skillsHelp': 'Shows players that have all selected skills.',
    'filters.show': 'Show filters',
    'filters.hide': 'Hide filters',
    'filters.showAdvanced': 'Show advanced filters',
    'filters.hideAdvanced': 'Hide advanced filters',
    'filters.avgRange': 'Average overall',
    'filters.playerQty': 'Number of players',
    'filters.role': 'Role',
    'filters.playingStyle': 'Playing style',
    'filters.comStyle': 'COM style',
    'filters.dominantFoot': 'Dominant foot',
    'filters.faceScan': 'Scanned face',
    'filters.left': 'Left',
    'filters.right': 'Right',
    'filters.goalkeeper': 'Goalkeeper',
    'filters.defender': 'Defender',
    'filters.midfielder': 'Midfielder',
    'filters.forward': 'Forward',
    'sort.players': 'Sort players',
    'sort.sort': 'Sort',
    'sort.original': 'Original order',
    'sort.directionAsc': 'A-Z / low-high',
    'sort.directionDesc': 'Z-A / high-low',
    'sort.reset': 'Reset',
    'favorites.remove': 'Remove from favorites',
    'favorites.add': 'Add to favorites',
    'favorites.in': 'In favorites',
    'favorites.emptyTitle': '⭐ My Favorites',
    'favorites.empty1': 'You do not have favorite players yet.',
    'favorites.empty2': 'Use the ☆ button on any player to add them here.',
    'favorites.clear': '× Clear favorites',
    'favorites.confirmClear': 'Remove all favorites?',
    'favorites.missing': '⚠️ {count} player(s) are no longer available in the database.',
    'player.unknown': 'Unknown player',
    'player.alsoNational': 'Also plays for his national team.',
    'player.stats': 'Stats',
    'player.abilities': 'Abilities',
    'player.roles': 'Roles',
    'player.playerSkills': 'Player skills',
    'player.comStyles': 'COM playing styles',
    'player.appearance': 'Appearance',
    'player.appearanceInfo': 'These values define the player appearance in the game editor.',
    'player.suitablePositions': 'Suitable positions',
    'player.positionView': 'Position view',
    'player.positionMap': 'Suitable positions map',
    'player.colors': 'Colors',
    'player.letters': 'Letters',
    'player.similar': 'Similar players',
    'player.noSimilar': 'There is not enough data to calculate similar players.',
    'player.openCard': 'Open profile',
    'player.noAppearance': 'There is no appearance data for this player.',
    'player.scanned': 'This player is scanned in-game.',
    'player.usesBaseFace': 'Uses base face from: <strong>{name}</strong>',
    'player.usesBaseFaceUnknown': 'Uses the base face from another player.',
    'player.miniface': 'Miniface: <strong>{name}</strong>',
    'team.squad': 'Squad',
    'team.noPlayers': 'There are no players in this team.',
    'team.noFilterResults': 'No results for the selected filters.',
    'team.others': 'Others',
    'team.initialFormation': 'Starting formation',
    'team.tactics': 'Tactics',
    'team.assignments': 'Assignments',
    'team.general': 'General',
    'team.withBall': 'With ball',
    'team.withoutBall': 'Without ball',
    'errors.databaseLoad': 'Error loading database files.',
    'errors.noTeams': 'No teams were found in the database.',
    'errors.noPlayerParams': 'The player ID or team ID is missing from the URL.',
    'errors.noTeamParam': 'The team ID is missing from the URL.',
    'errors.noLeagueParam': 'The league ID is missing from the URL.',
    'errors.teamNotPublished': 'This team is not part of the published Option File.',
    'errors.playerNotPublished': 'This player does not belong to any valid database team.',
    'errors.teamNotFound': 'Team with ID "{id}" was not found in the database.',
    'errors.playerNotFound': 'Player with ID "{id}" was not found in the database.',
    'errors.noPlayersForSearch': 'No players found for "{query}"',
    'errors.leagueNotFound': 'League with ID "{id}" was not found.',
    'errors.unexpectedStart': 'Unexpected startup error: {message}',
    'errors.unexpected': 'Unexpected error: {message}',
  },
  pt: {
    'nav.home': 'Inicio',
    'nav.downloads': 'Spider Patch',
    'nav.tutorials': 'Tutoriais',
    'nav.database': 'Base de dados',
    'nav.lineups': 'Escalações',
    'nav.miniface-studio': 'Miniface Studio',
    'nav.kit-color-studio': 'Kit Color Studio',
    'nav.dts': 'Treinadores',
    'nav.guides': 'Guias',
    'nav.scouting': 'Scouting Master League',
    'nav.tactics': 'Táticas',
    'nav.calculator': 'Calculadora',
    'nav.about': 'Sobre',
    'footer.copy': 'LAqP.website: stats, faces, elencos, guias, taticas, downloads e base de dados para PES 2018 atualizado.',
    'footer.linksLabel': 'Links uteis',
    'footer.contact': 'Contato',
    'footer.privacy': 'Politica de privacidade',
    'footer.help': 'Ajuda / FAQ',
    'language.label': 'Idioma',
    'language.promptTitle': 'Idioma detectado',
    'language.promptBody': 'Seu navegador parece estar em {language}. Quer mudar a base de dados para esse idioma?',
    'language.promptAccept': 'Mudar',
    'language.promptDecline': 'Manter espanhol',
    'search.players': 'Buscar jogadores...',
    'loading.database': 'Carregando base de dados...',
    'loading.player': 'Carregando jogador...',
    'loading.team': 'Carregando equipe...',
    'loading.league': 'Carregando liga...',
    'common.home': 'Inicio',
    'common.database': 'Base de dados',
    'common.leagues': 'Ligas',
    'common.teams': 'Equipes',
    'common.players': 'Jogadores',
    'common.favorites': 'Favoritos',
    'common.name': 'Nome',
    'common.club': 'Clube',
    'common.league': 'Liga',
    'common.country': 'País',
    'common.type': 'Tipo',
    'common.nationality': 'Nacionalidade',
    'common.position': 'Posição',
    'common.positionShort': 'Pos',
    'common.nationalityShort': 'Nac',
    'common.overall': 'Overall',
    'common.age': 'Idade',
    'common.height': 'Altura',
    'common.heightShort': 'Alt',
    'common.weight': 'Peso',
    'common.foot': 'Pé',
    'common.any': 'Qualquer',
    'common.allMasc': 'Todos',
    'common.allFem': 'Todas',
    'common.yes': 'Sim',
    'common.no': 'Não',
    'common.back': 'Voltar',
    'common.backToDatabase': '← Voltar para a base de dados',
    'common.backToLeagues': '◀ Voltar para Ligas',
    'common.cleanFilters': 'Limpar filtros',
    'common.activeFilters': 'Filtros ativos',
    'common.noActiveFilters': 'Sem filtros ativos',
    'common.pageOf': 'página {page} de {pages}',
    'common.resultsCount': '{count} encontrado(s)',
    'db.homeTitle': 'Base de dados de jogadores',
    'db.homeDesc': 'Explore ligas, equipes e jogadores em um menu interno simples.',
    'db.exploreLeagues': 'Explorar ligas',
    'db.exploreLeaguesDesc': 'Ver competicoes e suas equipes',
    'db.exploreTeams': 'Explorar equipes',
    'db.exploreTeamsDesc': 'Entrar direto em clubes e selecoes',
    'db.searchPlayers': 'Buscar jogadores',
    'db.searchPlayersDesc': 'Filtrar por nome, clube, overall e habilidades',
    'db.myFavorites': 'Meus favoritos',
    'db.leaguesAvailable': '{count} ligas disponiveis',
    'db.leaguesFound': '{count} liga(s) encontrada(s)',
    'db.teamsWithLeague': '{count} equipes com liga atribuida',
    'db.teamsWithLeaguePage': '{count} equipes com liga atribuida · pagina {page} de {pages}',
    'db.teamsFoundPage': '{count} equipe(s) encontrada(s) · pagina {page} de {pages}',
    'db.teamCount': '{count} equipe(s)',
    'db.playerCount': '{count} jogador(es)',
    'db.playersPage': '{count} jogadores · pagina {page} de {pages}',
    'db.allPlayers': 'Todos os jogadores',
    'db.specialPlayers': '★ Jogadores especiais',
    'db.searchLeague': 'Buscar liga...',
    'db.searchTeam': 'Buscar equipe',
    'db.searchPlayer': 'Buscar jogador',
    'db.leaguesAndTeams': 'Ligas e equipes',
    'filters.teamTitle': 'Filtros de equipes',
    'filters.teamSubtitle': 'Busque por dados do jogo e metricas calculadas a partir do elenco.',
    'filters.playerTitle': 'Filtros de jogadores',
    'filters.playerSubtitle': 'Use o básico para buscar rápido e abra o avançado quando precisar de precisão.',
    'filters.basic': 'Filtros básicos',
    'filters.advancedData': 'Dados avançados',
    'filters.playerStats': 'Stats do jogador',
    'filters.skills': 'Habilidades',
    'filters.skillsHelp': 'Mostra jogadores que tenham todas as habilidades escolhidas.',
    'filters.show': 'Mostrar filtros',
    'filters.hide': 'Ocultar filtros',
    'filters.showAdvanced': 'Mostrar filtros avançados',
    'filters.hideAdvanced': 'Ocultar filtros avançados',
    'filters.avgRange': 'Média geral',
    'filters.playerQty': 'Quantidade de jogadores',
    'filters.role': 'Função',
    'filters.playingStyle': 'Estilo de jogo',
    'filters.comStyle': 'Estilo COM',
    'filters.dominantFoot': 'Pé dominante',
    'filters.faceScan': 'Rosto escaneado',
    'filters.left': 'Esquerdo',
    'filters.right': 'Direito',
    'filters.goalkeeper': 'Goleiro',
    'filters.defender': 'Defensor',
    'filters.midfielder': 'Meio-campista',
    'filters.forward': 'Atacante',
    'sort.players': 'Ordenar jogadores',
    'sort.sort': 'Ordenar',
    'sort.original': 'Ordem original',
    'sort.directionAsc': 'A-Z / menor-maior',
    'sort.directionDesc': 'Z-A / maior-menor',
    'sort.reset': 'Reset',
    'favorites.remove': 'Remover dos favoritos',
    'favorites.add': 'Adicionar aos favoritos',
    'favorites.in': 'Nos favoritos',
    'favorites.emptyTitle': '⭐ Meus Favoritos',
    'favorites.empty1': 'Você ainda não tem jogadores favoritos.',
    'favorites.empty2': 'Use o botão ☆ em qualquer jogador para adicioná-lo aqui.',
    'favorites.clear': '× Limpar favoritos',
    'favorites.confirmClear': 'Remover todos os favoritos?',
    'favorites.missing': '⚠️ {count} jogador(es) ja nao estao disponiveis na base de dados.',
    'player.unknown': 'Jogador desconhecido',
    'player.alsoNational': 'Também joga pela seleção.',
    'player.stats': 'Estatísticas',
    'player.abilities': 'Habilidades',
    'player.roles': 'Funções',
    'player.playerSkills': 'Habilidades do jogador',
    'player.comStyles': 'Estilos de jogo COM',
    'player.appearance': 'Aparência',
    'player.appearanceInfo': 'Estes valores definem a aparência do jogador no editor do jogo.',
    'player.suitablePositions': 'Posições aptas',
    'player.positionView': 'Vista de posições',
    'player.positionMap': 'Mapa de posições aptas',
    'player.colors': 'Cores',
    'player.letters': 'Letras',
    'player.similar': 'Jogadores similares',
    'player.noSimilar': 'Não há dados suficientes para calcular jogadores similares.',
    'player.openCard': 'Abrir ficha',
    'player.noAppearance': 'Não há dados de aparência para este jogador.',
    'player.scanned': 'Este jogador esta escaneado no jogo.',
    'player.usesBaseFace': 'Usa o rosto base de: <strong>{name}</strong>',
    'player.usesBaseFaceUnknown': 'Usa o rosto base de outro jogador.',
    'player.miniface': 'Miniface: <strong>{name}</strong>',
    'team.squad': 'Elenco',
    'team.noPlayers': 'Não há jogadores nesta equipe.',
    'team.noFilterResults': 'Sem resultados para os filtros selecionados.',
    'team.others': 'Outros',
    'team.initialFormation': 'Formação inicial',
    'team.tactics': 'Táticas',
    'team.assignments': 'Atribuições',
    'team.general': 'Geral',
    'team.withBall': 'Com bola',
    'team.withoutBall': 'Sem bola',
    'errors.databaseLoad': 'Erro ao carregar os arquivos da base de dados.',
    'errors.noTeams': 'Nenhuma equipe foi encontrada na base de dados.',
    'errors.noPlayerParams': 'Falta o ID do jogador ou da equipe na URL.',
    'errors.noTeamParam': 'Falta o ID da equipe na URL.',
    'errors.noLeagueParam': 'Falta o ID da liga na URL.',
    'errors.teamNotPublished': 'Esta equipe nao faz parte do Option File publicado.',
    'errors.playerNotPublished': 'Este jogador nao pertence a nenhuma equipe valida da base de dados.',
    'errors.teamNotFound': 'Equipe com ID "{id}" nao encontrada na base de dados.',
    'errors.playerNotFound': 'Jogador com ID "{id}" nao encontrado na base de dados.',
    'errors.noPlayersForSearch': 'Nenhum jogador encontrado para "{query}"',
    'errors.leagueNotFound': 'Liga com ID "{id}" nao encontrada.',
    'errors.unexpectedStart': 'Erro inesperado ao iniciar: {message}',
    'errors.unexpected': 'Erro inesperado: {message}',
  },
  it: {
    'nav.home': 'Home',
    'nav.downloads': 'Spider Patch',
    'nav.tutorials': 'Tutorial',
    'nav.database': 'Database',
    'nav.lineups': 'Formazioni',
    'nav.miniface-studio': 'Miniface Studio',
    'nav.kit-color-studio': 'Kit Color Studio',
    'nav.dts': 'Allenatori',
    'nav.guides': 'Guide',
    'nav.scouting': 'Scouting Master League',
    'nav.tactics': 'Tattiche',
    'nav.calculator': 'Calcolatrice',
    'nav.about': 'Chi siamo',
    'footer.copy': 'LAqP.website: stats, volti, rose, guide, tattiche, download e database per PES 2018 aggiornato.',
    'footer.linksLabel': 'Link utili',
    'footer.contact': 'Contatto',
    'footer.privacy': 'Privacy policy',
    'footer.help': 'Aiuto / FAQ',
    'language.label': 'Lingua',
    'language.promptTitle': 'Lingua rilevata',
    'language.promptBody': 'Il tuo browser sembra essere in {language}. Vuoi cambiare il database a quella lingua?',
    'language.promptAccept': 'Cambia',
    'language.promptDecline': 'Resta in spagnolo',
    'search.players': 'Cerca giocatori...',
    'loading.database': 'Caricamento database...',
    'loading.player': 'Caricamento giocatore...',
    'loading.team': 'Caricamento squadra...',
    'loading.league': 'Caricamento campionato...',
    'common.home': 'Home',
    'common.database': 'Database',
    'common.leagues': 'Campionati',
    'common.teams': 'Squadre',
    'common.players': 'Giocatori',
    'common.favorites': 'Preferiti',
    'common.name': 'Nome',
    'common.club': 'Club',
    'common.league': 'Campionato',
    'common.country': 'Paese',
    'common.type': 'Tipo',
    'common.nationality': 'Nazionalità',
    'common.position': 'Posizione',
    'common.positionShort': 'Pos',
    'common.nationalityShort': 'Naz',
    'common.overall': 'Overall',
    'common.age': 'Eta',
    'common.height': 'Altezza',
    'common.heightShort': 'Alt',
    'common.weight': 'Peso',
    'common.foot': 'Piede',
    'common.any': 'Qualsiasi',
    'common.allMasc': 'Tutti',
    'common.allFem': 'Tutte',
    'common.yes': 'Si',
    'common.no': 'No',
    'common.back': 'Indietro',
    'common.backToDatabase': '← Torna al database',
    'common.backToLeagues': '◀ Torna ai Campionati',
    'common.cleanFilters': 'Cancella filtri',
    'common.activeFilters': 'Filtri attivi',
    'common.noActiveFilters': 'Nessun filtro attivo',
    'common.pageOf': 'pagina {page} di {pages}',
    'common.resultsCount': '{count} trovato/i',
    'db.homeTitle': 'Database giocatori',
    'db.homeDesc': 'Esplora campionati, squadre e giocatori da un menu interno semplice.',
    'db.exploreLeagues': 'Esplora campionati',
    'db.exploreLeaguesDesc': 'Vedi competizioni e relative squadre',
    'db.exploreTeams': 'Esplora squadre',
    'db.exploreTeamsDesc': 'Entra direttamente in club e nazionali',
    'db.searchPlayers': 'Cerca giocatori',
    'db.searchPlayersDesc': 'Filtra per nome, club, overall e abilita',
    'db.myFavorites': 'I miei preferiti',
    'db.leaguesAvailable': '{count} campionati disponibili',
    'db.leaguesFound': '{count} campionato/i trovato/i',
    'db.teamsWithLeague': '{count} squadre con campionato assegnato',
    'db.teamsWithLeaguePage': '{count} squadre con campionato assegnato · pagina {page} di {pages}',
    'db.teamsFoundPage': '{count} squadra/e trovata/e · pagina {page} di {pages}',
    'db.teamCount': '{count} squadra/e',
    'db.playerCount': '{count} giocatore/i',
    'db.playersPage': '{count} giocatori · pagina {page} di {pages}',
    'db.allPlayers': 'Tutti i giocatori',
    'db.specialPlayers': '★ Giocatori speciali',
    'db.searchLeague': 'Cerca campionato...',
    'db.searchTeam': 'Cerca squadra',
    'db.searchPlayer': 'Cerca giocatore',
    'db.leaguesAndTeams': 'Campionati e squadre',
    'filters.teamTitle': 'Filtri squadre',
    'filters.teamSubtitle': 'Cerca usando dati del gioco e metriche calcolate dalla rosa.',
    'filters.playerTitle': 'Filtri giocatori',
    'filters.playerSubtitle': 'Usa i filtri base per cercare rapidamente e apri gli avanzati quando serve precisione.',
    'filters.basic': 'Filtri base',
    'filters.advancedData': 'Dati avanzati',
    'filters.playerStats': 'Stats giocatore',
    'filters.skills': 'Abilita',
    'filters.skillsHelp': 'Mostra i giocatori che hanno tutte le abilita selezionate.',
    'filters.show': 'Mostra filtri',
    'filters.hide': 'Nascondi filtri',
    'filters.showAdvanced': 'Mostra filtri avanzati',
    'filters.hideAdvanced': 'Nascondi filtri avanzati',
    'filters.avgRange': 'Overall medio',
    'filters.playerQty': 'Numero di giocatori',
    'filters.role': 'Ruolo',
    'filters.playingStyle': 'Stile di gioco',
    'filters.comStyle': 'Stile COM',
    'filters.dominantFoot': 'Piede dominante',
    'filters.faceScan': 'Volto scansionato',
    'filters.left': 'Sinistro',
    'filters.right': 'Destro',
    'filters.goalkeeper': 'Portiere',
    'filters.defender': 'Difensore',
    'filters.midfielder': 'Centrocampista',
    'filters.forward': 'Attaccante',
    'sort.players': 'Ordina giocatori',
    'sort.sort': 'Ordina',
    'sort.original': 'Ordine originale',
    'sort.directionAsc': 'A-Z / min-max',
    'sort.directionDesc': 'Z-A / max-min',
    'sort.reset': 'Reset',
    'favorites.remove': 'Rimuovi dai preferiti',
    'favorites.add': 'Aggiungi ai preferiti',
    'favorites.in': 'Nei preferiti',
    'favorites.emptyTitle': '⭐ I miei Preferiti',
    'favorites.empty1': 'Non hai ancora giocatori preferiti.',
    'favorites.empty2': 'Usa il pulsante ☆ su qualsiasi giocatore per aggiungerlo qui.',
    'favorites.clear': '× Cancella preferiti',
    'favorites.confirmClear': 'Rimuovere tutti i preferiti?',
    'favorites.missing': '⚠️ {count} giocatore/i non sono piu disponibili nel database.',
    'player.unknown': 'Giocatore sconosciuto',
    'player.alsoNational': 'Gioca anche per la nazionale.',
    'player.stats': 'Statistiche',
    'player.abilities': 'Abilita',
    'player.roles': 'Ruoli',
    'player.playerSkills': 'Abilita giocatore',
    'player.comStyles': 'Stili di gioco COM',
    'player.appearance': 'Aspetto',
    'player.appearanceInfo': 'Questi valori definiscono l aspetto del giocatore nell editor del gioco.',
    'player.suitablePositions': 'Posizioni idonee',
    'player.positionView': 'Vista posizioni',
    'player.positionMap': 'Mappa posizioni idonee',
    'player.colors': 'Colori',
    'player.letters': 'Lettere',
    'player.similar': 'Giocatori simili',
    'player.noSimilar': 'Non ci sono dati sufficienti per calcolare giocatori simili.',
    'player.openCard': 'Apri scheda',
    'player.noAppearance': 'Non ci sono dati aspetto per questo giocatore.',
    'player.scanned': 'Questo giocatore e scansionato nel gioco.',
    'player.usesBaseFace': 'Usa il volto base di: <strong>{name}</strong>',
    'player.usesBaseFaceUnknown': 'Usa il volto base di un altro giocatore.',
    'player.miniface': 'Miniface: <strong>{name}</strong>',
    'team.squad': 'Rosa',
    'team.noPlayers': 'Non ci sono giocatori in questa squadra.',
    'team.noFilterResults': 'Nessun risultato per i filtri selezionati.',
    'team.others': 'Altri',
    'team.initialFormation': 'Formazione iniziale',
    'team.tactics': 'Tattiche',
    'team.assignments': 'Assegnazioni',
    'team.general': 'Generale',
    'team.withBall': 'Con palla',
    'team.withoutBall': 'Senza palla',
    'errors.databaseLoad': 'Errore durante il caricamento dei file del database.',
    'errors.noTeams': 'Nessuna squadra trovata nel database.',
    'errors.noPlayerParams': 'Manca l ID del giocatore o della squadra nell URL.',
    'errors.noTeamParam': 'Manca l ID della squadra nell URL.',
    'errors.noLeagueParam': 'Manca l ID del campionato nell URL.',
    'errors.teamNotPublished': 'Questa squadra non fa parte dell Option File pubblicato.',
    'errors.playerNotPublished': 'Questo giocatore non appartiene a nessuna squadra valida del database.',
    'errors.teamNotFound': 'Squadra con ID "{id}" non trovata nel database.',
    'errors.playerNotFound': 'Giocatore con ID "{id}" non trovato nel database.',
    'errors.noPlayersForSearch': 'Nessun giocatore trovato per "{query}"',
    'errors.leagueNotFound': 'Campionato con ID "{id}" non trovato.',
    'errors.unexpectedStart': 'Errore imprevisto all avvio: {message}',
    'errors.unexpected': 'Errore imprevisto: {message}',
  },
};

const I18N_MEDIA_CALCULATOR_MESSAGES = {
  es: {
    'calculator.pageTitle':'Calculadora de medias', 'calculator.pageIntro':'Editá un jugador desde cero o cargá uno de la base de datos y probá cambios con el cálculo reconstruido de PES 2018.',
    'calculator.loading':'Cargando calculadora...', 'calculator.infoTitle':'Acerca de la calculadora', 'calculator.purposeTitle':'Para qué sirve',
    'calculator.purposeText':'La calculadora permite crear jugadores, actualizar estadísticas y comparar posiciones sin modificar ningún dato de la base.',
    'calculator.howTitle':'Cómo usarla', 'calculator.howText':'Elegí un punto de partida, seleccioná una posición y ajustá las estadísticas. Si cargás un jugador, podés comparar cada cambio y restaurar sus valores originales.',
    'calculator.faqTitle':'Preguntas frecuentes', 'calculator.faqFormulaQ':'¿La media reproduce PES 2018?', 'calculator.faqFormulaA':'Usa una reconstrucción contrastada con fichas de PES 2018, con diferencias conocidas de un punto. La media depende de la posición y no equivale al promedio de atributos: todos en 80 no garantiza una media de 80. En un jugador nuevo se compara cada puesto como posición natural; en uno cargado se conserva su posición y dominio de puestos secundarios.',
    'calculator.faqCopyQ':'¿Editar un jugador modifica la base?', 'calculator.faqCopyA':'No. La calculadora trabaja con una copia temporal y nunca escribe en los archivos originales.',
    'calculator.title':'Calculadora de medias PES 2018', 'calculator.startFrom':'Punto de partida', 'calculator.chooseStartingPoint':'¿Cómo querés empezar?', 'calculator.createFromScratch':'Crear jugador desde cero', 'calculator.useDatabase':'Usar jugador de la base',
    'calculator.searchPlayer':'Buscar jugador, equipo o posición...', 'calculator.loadingPlayers':'Cargando jugadores...', 'calculator.searchHint':'Escribí al menos parte del nombre de un jugador o equipo.', 'calculator.noPlayers':'No se encontraron jugadores.',
    'calculator.databaseError':'No se pudo cargar la base de jugadores', 'calculator.unknownTeam':'Equipo desconocido', 'calculator.unknownPlayer':'Jugador desconocido', 'calculator.playerLoaded':'Jugador cargado',
    'calculator.customPlayer':'Editor de jugador', 'calculator.newPlayer':'Nuevo jugador', 'calculator.scratchReference':'Comparación respecto a base 80', 'calculator.referencePlayer':'Jugador de referencia',
    'calculator.originalOverall':'Media original', 'calculator.currentOverall':'Media actual', 'calculator.selectedPosition':'Posición seleccionada', 'calculator.overall':'Media general', 'calculator.positionMap':'Mapa de posiciones calculadas',
    'calculator.allStats':'Todas las stats', 'calculator.restoreOriginal':'Restaurar estadísticas originales', 'calculator.restoreBase':'Restaurar a 80', 'calculator.quickActions':'Acciones rápidas', 'calculator.moreActions':'Más acciones',
    'calculator.copyConfig':'Copiar configuración', 'calculator.disableGoalkeeper':'Desactivar estadísticas de arquero', 'calculator.clearSaved':'Limpiar configuración guardada', 'calculator.searchStat':'Buscar estadística...', 'calculator.filters':'Filtros de estadísticas',
    'calculator.all':'Todas', 'calculator.categoryAttack':'Ataque', 'calculator.categoryTechnique':'Técnica', 'calculator.categoryPhysical':'Físico', 'calculator.categoryDefense':'Defensa', 'calculator.categoryGoalkeeper':'Arquero',
    'calculator.noStats':'No hay estadísticas para ese filtro.', 'calculator.improved':'Mejoró respecto al original', 'calculator.unchanged':'Sin cambios', 'calculator.reduced':'Disminuyó respecto al original',
    'calculator.above80':'Mayor a 80', 'calculator.equal80':'Igual a 80', 'calculator.below80':'Menor a 80', 'calculator.presets':'Presets y perfiles rápidos', 'calculator.presetsHelp':'Los presets reemplazan los valores actuales y sirven como punto de partida.',
    'calculator.presetBase':'Base 80', 'calculator.presetDefensive':'Defensivo', 'calculator.presetOffensive':'Ofensivo', 'calculator.presetPhysical':'Físico', 'calculator.presetMidfielder':'Mediocampista', 'calculator.presetGoalkeeper':'Arquero',
    'calculator.improvedShort':'Subieron', 'calculator.sameShort':'Iguales', 'calculator.reducedShort':'Bajaron', 'calculator.average':'Promedio', 'calculator.stats':'Estadísticas', 'calculator.saved':'Configuración guardada',
    'calculator.saveError':'No se pudo guardar localmente', 'calculator.originalRestored':'Estadísticas originales restauradas', 'calculator.baseRestored':'Valores restaurados a 80', 'calculator.adjustApplied':'{delta} aplicado',
    'calculator.presetApplied':'Preset {preset} aplicado', 'calculator.goalkeeperDisabled':'Estadísticas de arquero desactivadas', 'calculator.goalkeeperEnabled':'Estadísticas de arquero activadas',
    'calculator.bestPosition':'Mejor posición', 'calculator.positionOveralls':'Medias por posición', 'calculator.copied':'Configuración copiada', 'calculator.copyError':'No se pudo copiar', 'calculator.savedCleared':'Configuración guardada eliminada', 'calculator.formulaError':'No se pudo cargar el algoritmo PES 2018',
    'calculator.goalkeeper':'Portero', 'calculator.centerBack':'Defensa central', 'calculator.leftBack':'Lateral izquierdo', 'calculator.rightBack':'Lateral derecho', 'calculator.defensiveMidfielder':'Mediocampista defensivo', 'calculator.centralMidfielder':'Mediocampista central', 'calculator.leftMidfielder':'Mediocampista izquierdo', 'calculator.rightMidfielder':'Mediocampista derecho', 'calculator.attackingMidfielder':'Mediocampista ofensivo', 'calculator.leftWinger':'Extremo izquierdo', 'calculator.rightWinger':'Extremo derecho', 'calculator.secondStriker':'Segundo delantero', 'calculator.centerForward':'Centro delantero',
  },
  en: {
    'calculator.pageTitle':'Overall calculator', 'calculator.pageIntro':'Edit a player from scratch or load one from the database and test changes with the reconstructed PES 2018 calculation.', 'calculator.loading':'Loading calculator...',
    'calculator.infoTitle':'About the calculator', 'calculator.purposeTitle':'What it is for', 'calculator.purposeText':'Create players, update stats and compare positions without changing any database data.', 'calculator.howTitle':'How to use it', 'calculator.howText':'Choose a starting point, select a position and adjust the stats. Loaded players can be compared and restored to their original values.',
    'calculator.faqTitle':'Frequently asked questions', 'calculator.faqFormulaQ':'Does the overall match PES 2018?', 'calculator.faqFormulaA':'It uses a reconstruction checked against PES 2018 player records, with known one-point differences. Overall depends on position, rather than the average of attributes: all 80 does not guarantee 80 overall. New players compare each role as their natural position; loaded players retain their natural position and secondary familiarity.', 'calculator.faqCopyQ':'Does editing change the database?', 'calculator.faqCopyA':'No. The calculator works on a temporary copy and never writes to the original files.',
    'calculator.title':'PES 2018 overall calculator', 'calculator.startFrom':'Starting point', 'calculator.chooseStartingPoint':'How do you want to start?', 'calculator.createFromScratch':'Create player from scratch', 'calculator.useDatabase':'Use database player', 'calculator.searchPlayer':'Search player, team or position...', 'calculator.loadingPlayers':'Loading players...', 'calculator.searchHint':'Type part of a player or team name.', 'calculator.noPlayers':'No players found.', 'calculator.databaseError':'Could not load the player database', 'calculator.unknownTeam':'Unknown team', 'calculator.unknownPlayer':'Unknown player', 'calculator.playerLoaded':'Player loaded',
    'calculator.customPlayer':'Player editor', 'calculator.newPlayer':'New player', 'calculator.scratchReference':'Compared with base 80', 'calculator.referencePlayer':'Reference player', 'calculator.originalOverall':'Original overall', 'calculator.currentOverall':'Current overall', 'calculator.selectedPosition':'Selected position', 'calculator.overall':'Overall', 'calculator.positionMap':'Calculated position map', 'calculator.allStats':'All stats', 'calculator.restoreOriginal':'Restore original stats', 'calculator.restoreBase':'Restore to 80', 'calculator.quickActions':'Quick actions', 'calculator.moreActions':'More actions', 'calculator.copyConfig':'Copy configuration', 'calculator.disableGoalkeeper':'Disable goalkeeper stats', 'calculator.clearSaved':'Clear saved configuration', 'calculator.searchStat':'Search stat...', 'calculator.filters':'Stat filters',
    'calculator.all':'All', 'calculator.categoryAttack':'Attack', 'calculator.categoryTechnique':'Technique', 'calculator.categoryPhysical':'Physical', 'calculator.categoryDefense':'Defense', 'calculator.categoryGoalkeeper':'Goalkeeper', 'calculator.noStats':'No stats match this filter.', 'calculator.improved':'Improved from original', 'calculator.unchanged':'Unchanged', 'calculator.reduced':'Reduced from original', 'calculator.above80':'Above 80', 'calculator.equal80':'Equal to 80', 'calculator.below80':'Below 80', 'calculator.presets':'Presets and quick profiles', 'calculator.presetsHelp':'Presets replace the current values and provide a starting point.',
    'calculator.presetBase':'Base 80', 'calculator.presetDefensive':'Defensive', 'calculator.presetOffensive':'Offensive', 'calculator.presetPhysical':'Physical', 'calculator.presetMidfielder':'Midfielder', 'calculator.presetGoalkeeper':'Goalkeeper', 'calculator.improvedShort':'Raised', 'calculator.sameShort':'Same', 'calculator.reducedShort':'Lowered', 'calculator.average':'Average', 'calculator.stats':'Stats', 'calculator.saved':'Configuration saved', 'calculator.saveError':'Could not save locally', 'calculator.originalRestored':'Original stats restored', 'calculator.baseRestored':'Values restored to 80', 'calculator.adjustApplied':'{delta} applied', 'calculator.presetApplied':'{preset} preset applied', 'calculator.goalkeeperDisabled':'Goalkeeper stats disabled', 'calculator.goalkeeperEnabled':'Goalkeeper stats enabled', 'calculator.bestPosition':'Best position', 'calculator.positionOveralls':'Position overalls', 'calculator.copied':'Configuration copied', 'calculator.copyError':'Could not copy', 'calculator.savedCleared':'Saved configuration cleared', 'calculator.formulaError':'Could not load the PES 2018 algorithm',
    'calculator.goalkeeper':'Goalkeeper', 'calculator.centerBack':'Centre back', 'calculator.leftBack':'Left back', 'calculator.rightBack':'Right back', 'calculator.defensiveMidfielder':'Defensive midfielder', 'calculator.centralMidfielder':'Central midfielder', 'calculator.leftMidfielder':'Left midfielder', 'calculator.rightMidfielder':'Right midfielder', 'calculator.attackingMidfielder':'Attacking midfielder', 'calculator.leftWinger':'Left winger', 'calculator.rightWinger':'Right winger', 'calculator.secondStriker':'Second striker', 'calculator.centerForward':'Centre forward',
  },
  pt: {
    'calculator.pageTitle':'Calculadora de overall', 'calculator.pageIntro':'Edite um jogador do zero ou carregue um do banco de dados e teste alterações com o cálculo reconstruído do PES 2018.', 'calculator.loading':'Carregando calculadora...', 'calculator.infoTitle':'Sobre a calculadora', 'calculator.purposeTitle':'Para que serve', 'calculator.purposeText':'Crie jogadores, atualize atributos e compare posições sem alterar nenhum dado do banco.', 'calculator.howTitle':'Como usar', 'calculator.howText':'Escolha um ponto de partida, selecione uma posição e ajuste os atributos. Jogadores carregados podem ser comparados e restaurados.', 'calculator.faqTitle':'Perguntas frequentes', 'calculator.faqFormulaQ':'O overall reproduz o PES 2018?', 'calculator.faqFormulaA':'Usa uma reconstrução comparada com fichas do PES 2018, com diferenças conhecidas de um ponto. O overall depende da posição; atributos em 80 não garantem overall 80. Jogadores novos comparam cada posição como natural; os carregados mantêm sua posição e familiaridade.', 'calculator.faqCopyQ':'Editar altera o banco de dados?', 'calculator.faqCopyA':'Não. A calculadora usa uma cópia temporária e nunca grava nos arquivos originais.',
    'calculator.title':'Calculadora de overall PES 2018', 'calculator.startFrom':'Ponto de partida', 'calculator.chooseStartingPoint':'Como deseja começar?', 'calculator.createFromScratch':'Criar jogador do zero', 'calculator.useDatabase':'Usar jogador do banco', 'calculator.searchPlayer':'Buscar jogador, equipe ou posição...', 'calculator.loadingPlayers':'Carregando jogadores...', 'calculator.searchHint':'Digite parte do nome de um jogador ou equipe.', 'calculator.noPlayers':'Nenhum jogador encontrado.', 'calculator.databaseError':'Não foi possível carregar o banco de jogadores', 'calculator.unknownTeam':'Equipe desconhecida', 'calculator.unknownPlayer':'Jogador desconhecido', 'calculator.playerLoaded':'Jogador carregado',
    'calculator.customPlayer':'Editor de jogador', 'calculator.newPlayer':'Novo jogador', 'calculator.scratchReference':'Comparação com base 80', 'calculator.referencePlayer':'Jogador de referência', 'calculator.originalOverall':'Overall original', 'calculator.currentOverall':'Overall atual', 'calculator.selectedPosition':'Posição selecionada', 'calculator.overall':'Overall', 'calculator.positionMap':'Mapa de posições calculadas', 'calculator.allStats':'Todos os atributos', 'calculator.restoreOriginal':'Restaurar atributos originais', 'calculator.restoreBase':'Restaurar para 80', 'calculator.quickActions':'Ações rápidas', 'calculator.moreActions':'Mais ações', 'calculator.copyConfig':'Copiar configuração', 'calculator.disableGoalkeeper':'Desativar atributos de goleiro', 'calculator.clearSaved':'Limpar configuração salva', 'calculator.searchStat':'Buscar atributo...', 'calculator.filters':'Filtros de atributos',
    'calculator.all':'Todos', 'calculator.categoryAttack':'Ataque', 'calculator.categoryTechnique':'Técnica', 'calculator.categoryPhysical':'Físico', 'calculator.categoryDefense':'Defesa', 'calculator.categoryGoalkeeper':'Goleiro', 'calculator.noStats':'Nenhum atributo para este filtro.', 'calculator.improved':'Melhorou em relação ao original', 'calculator.unchanged':'Sem alterações', 'calculator.reduced':'Diminuiu em relação ao original', 'calculator.above80':'Acima de 80', 'calculator.equal80':'Igual a 80', 'calculator.below80':'Abaixo de 80', 'calculator.presets':'Presets e perfis rápidos', 'calculator.presetsHelp':'Os presets substituem os valores atuais e servem como ponto de partida.',
    'calculator.presetBase':'Base 80', 'calculator.presetDefensive':'Defensivo', 'calculator.presetOffensive':'Ofensivo', 'calculator.presetPhysical':'Físico', 'calculator.presetMidfielder':'Meio-campista', 'calculator.presetGoalkeeper':'Goleiro', 'calculator.improvedShort':'Subiram', 'calculator.sameShort':'Iguais', 'calculator.reducedShort':'Caíram', 'calculator.average':'Média', 'calculator.stats':'Atributos', 'calculator.saved':'Configuração salva', 'calculator.saveError':'Não foi possível salvar localmente', 'calculator.originalRestored':'Atributos originais restaurados', 'calculator.baseRestored':'Valores restaurados para 80', 'calculator.adjustApplied':'{delta} aplicado', 'calculator.presetApplied':'Preset {preset} aplicado', 'calculator.goalkeeperDisabled':'Atributos de goleiro desativados', 'calculator.goalkeeperEnabled':'Atributos de goleiro ativados', 'calculator.bestPosition':'Melhor posição', 'calculator.positionOveralls':'Overall por posição', 'calculator.copied':'Configuração copiada', 'calculator.copyError':'Não foi possível copiar', 'calculator.savedCleared':'Configuração salva apagada', 'calculator.formulaError':'Não foi possível carregar o algoritmo do PES 2018',
    'calculator.goalkeeper':'Goleiro', 'calculator.centerBack':'Zagueiro', 'calculator.leftBack':'Lateral esquerdo', 'calculator.rightBack':'Lateral direito', 'calculator.defensiveMidfielder':'Volante', 'calculator.centralMidfielder':'Meio-campista central', 'calculator.leftMidfielder':'Meia esquerdo', 'calculator.rightMidfielder':'Meia direito', 'calculator.attackingMidfielder':'Meia ofensivo', 'calculator.leftWinger':'Ponta esquerda', 'calculator.rightWinger':'Ponta direita', 'calculator.secondStriker':'Segundo atacante', 'calculator.centerForward':'Centroavante',
  },
  it: {
    'calculator.pageTitle':'Calcolatore overall', 'calculator.pageIntro':'Modifica un giocatore da zero o caricane uno dal database e prova le modifiche con il calcolo ricostruito di PES 2018.', 'calculator.loading':'Caricamento calcolatore...', 'calculator.infoTitle':'Informazioni sul calcolatore', 'calculator.purposeTitle':'A cosa serve', 'calculator.purposeText':'Crea giocatori, aggiorna statistiche e confronta posizioni senza modificare i dati del database.', 'calculator.howTitle':'Come usarlo', 'calculator.howText':'Scegli un punto di partenza, seleziona una posizione e regola le statistiche. I giocatori caricati possono essere confrontati e ripristinati.', 'calculator.faqTitle':'Domande frequenti', 'calculator.faqFormulaQ':'L overall riproduce PES 2018?', 'calculator.faqFormulaA':'Usa una ricostruzione confrontata con i dati di PES 2018, con differenze note di un punto. L overall dipende dalla posizione: tutti gli attributi a 80 non garantiscono overall 80. I nuovi giocatori confrontano ogni ruolo come naturale; quelli caricati mantengono posizione e familiarità.', 'calculator.faqCopyQ':'Le modifiche cambiano il database?', 'calculator.faqCopyA':'No. Il calcolatore usa una copia temporanea e non scrive mai nei file originali.',
    'calculator.title':'Calcolatore overall PES 2018', 'calculator.startFrom':'Punto di partenza', 'calculator.chooseStartingPoint':'Come vuoi iniziare?', 'calculator.createFromScratch':'Crea giocatore da zero', 'calculator.useDatabase':'Usa giocatore del database', 'calculator.searchPlayer':'Cerca giocatore, squadra o posizione...', 'calculator.loadingPlayers':'Caricamento giocatori...', 'calculator.searchHint':'Digita parte del nome di un giocatore o di una squadra.', 'calculator.noPlayers':'Nessun giocatore trovato.', 'calculator.databaseError':'Impossibile caricare il database giocatori', 'calculator.unknownTeam':'Squadra sconosciuta', 'calculator.unknownPlayer':'Giocatore sconosciuto', 'calculator.playerLoaded':'Giocatore caricato',
    'calculator.customPlayer':'Editor giocatore', 'calculator.newPlayer':'Nuovo giocatore', 'calculator.scratchReference':'Confronto con base 80', 'calculator.referencePlayer':'Giocatore di riferimento', 'calculator.originalOverall':'Overall originale', 'calculator.currentOverall':'Overall attuale', 'calculator.selectedPosition':'Posizione selezionata', 'calculator.overall':'Overall', 'calculator.positionMap':'Mappa delle posizioni calcolate', 'calculator.allStats':'Tutte le statistiche', 'calculator.restoreOriginal':'Ripristina statistiche originali', 'calculator.restoreBase':'Ripristina a 80', 'calculator.quickActions':'Azioni rapide', 'calculator.moreActions':'Altre azioni', 'calculator.copyConfig':'Copia configurazione', 'calculator.disableGoalkeeper':'Disattiva statistiche portiere', 'calculator.clearSaved':'Cancella configurazione salvata', 'calculator.searchStat':'Cerca statistica...', 'calculator.filters':'Filtri statistiche',
    'calculator.all':'Tutte', 'calculator.categoryAttack':'Attacco', 'calculator.categoryTechnique':'Tecnica', 'calculator.categoryPhysical':'Fisico', 'calculator.categoryDefense':'Difesa', 'calculator.categoryGoalkeeper':'Portiere', 'calculator.noStats':'Nessuna statistica per questo filtro.', 'calculator.improved':'Migliorata rispetto all originale', 'calculator.unchanged':'Senza modifiche', 'calculator.reduced':'Diminuita rispetto all originale', 'calculator.above80':'Sopra 80', 'calculator.equal80':'Uguale a 80', 'calculator.below80':'Sotto 80', 'calculator.presets':'Preset e profili rapidi', 'calculator.presetsHelp':'I preset sostituiscono i valori attuali e offrono un punto di partenza.',
    'calculator.presetBase':'Base 80', 'calculator.presetDefensive':'Difensivo', 'calculator.presetOffensive':'Offensivo', 'calculator.presetPhysical':'Fisico', 'calculator.presetMidfielder':'Centrocampista', 'calculator.presetGoalkeeper':'Portiere', 'calculator.improvedShort':'Aumentate', 'calculator.sameShort':'Uguali', 'calculator.reducedShort':'Diminuite', 'calculator.average':'Media', 'calculator.stats':'Statistiche', 'calculator.saved':'Configurazione salvata', 'calculator.saveError':'Impossibile salvare localmente', 'calculator.originalRestored':'Statistiche originali ripristinate', 'calculator.baseRestored':'Valori ripristinati a 80', 'calculator.adjustApplied':'{delta} applicato', 'calculator.presetApplied':'Preset {preset} applicato', 'calculator.goalkeeperDisabled':'Statistiche portiere disattivate', 'calculator.goalkeeperEnabled':'Statistiche portiere attivate', 'calculator.bestPosition':'Migliore posizione', 'calculator.positionOveralls':'Overall per posizione', 'calculator.copied':'Configurazione copiata', 'calculator.copyError':'Impossibile copiare', 'calculator.savedCleared':'Configurazione salvata cancellata', 'calculator.formulaError':'Impossibile caricare l algoritmo PES 2018',
    'calculator.goalkeeper':'Portiere', 'calculator.centerBack':'Difensore centrale', 'calculator.leftBack':'Terzino sinistro', 'calculator.rightBack':'Terzino destro', 'calculator.defensiveMidfielder':'Mediano', 'calculator.centralMidfielder':'Centrocampista centrale', 'calculator.leftMidfielder':'Centrocampista sinistro', 'calculator.rightMidfielder':'Centrocampista destro', 'calculator.attackingMidfielder':'Trequartista', 'calculator.leftWinger':'Ala sinistra', 'calculator.rightWinger':'Ala destra', 'calculator.secondStriker':'Seconda punta', 'calculator.centerForward':'Centravanti',
  },
};
Object.entries(I18N_MEDIA_CALCULATOR_MESSAGES).forEach(([lang,messages]) => Object.assign(I18N_MESSAGES[lang],messages));

const I18N_MAPS = {
  stats: {
    es: {
      'Attacking Prowess': 'Ataque', 'Ball Control': 'Control de balón', 'Dribbling': 'Drible',
      'Low Pass': 'Pase al ras', 'Lofted Pass': 'Pase bombeado', 'Finishing': 'Finalización',
      'Place Kicking': 'Balón parado', 'Controlled Spin': 'Efecto', 'Header': 'Cabeza',
      'Defensive Prowess': 'Defensa', 'Ball Winning': 'Recup. de balón', 'Kicking Power': 'Potencia de tiro',
      'Speed': 'Velocidad', 'Explosive Power': 'Fuerza explosiva', 'Body Control': 'Control corporal',
      'Physical Contact': 'Contacto físico', 'Jump': 'Salto', 'Goalkeeping': 'Capac. de portero',
      'Catching': 'Atajar', 'Clearing': 'Despejar', 'Reflexes': 'Reflejos', 'Coverage': 'Alcance',
      'Stamina': 'Resistencia', 'Weak Foot Usage': 'Uso de pie malo', 'Weak Foot Acc.': 'Precisión de pie malo',
      'Form': 'Estabilidad', 'Injury Resistance': 'Resist. a lesiones',
    },
    en: {
      'Attacking Prowess': 'Attacking Prowess', 'Ball Control': 'Ball Control', 'Dribbling': 'Dribbling',
      'Low Pass': 'Low Pass', 'Lofted Pass': 'Lofted Pass', 'Finishing': 'Finishing',
      'Place Kicking': 'Place Kicking', 'Controlled Spin': 'Swerve', 'Header': 'Header',
      'Defensive Prowess': 'Defensive Prowess', 'Ball Winning': 'Ball Winning', 'Kicking Power': 'Kicking Power',
      'Speed': 'Speed', 'Explosive Power': 'Explosive Power', 'Body Control': 'Body Control',
      'Physical Contact': 'Physical Contact', 'Jump': 'Jump', 'Goalkeeping': 'Goalkeeping',
      'Catching': 'Catching', 'Clearing': 'Clearing', 'Reflexes': 'Reflexes', 'Coverage': 'Coverage',
      'Stamina': 'Stamina', 'Weak Foot Usage': 'Weak Foot Usage', 'Weak Foot Acc.': 'Weak Foot Acc.',
      'Form': 'Form', 'Injury Resistance': 'Injury Resistance',
    },
    pt: {
      'Attacking Prowess': 'Ataque', 'Ball Control': 'Controle de bola', 'Dribbling': 'Drible',
      'Low Pass': 'Passe rasteiro', 'Lofted Pass': 'Passe alto', 'Finishing': 'Finalização',
      'Place Kicking': 'Bola parada', 'Controlled Spin': 'Efeito', 'Header': 'Cabeceio',
      'Defensive Prowess': 'Defesa', 'Ball Winning': 'Recuperação de bola', 'Kicking Power': 'Força do chute',
      'Speed': 'Velocidade', 'Explosive Power': 'Explosão', 'Body Control': 'Controle corporal',
      'Physical Contact': 'Contato físico', 'Jump': 'Impulsão', 'Goalkeeping': 'Goleiro',
      'Catching': 'Pegada', 'Clearing': 'Defesa com soco', 'Reflexes': 'Reflexos', 'Coverage': 'Cobertura',
      'Stamina': 'Resistência', 'Weak Foot Usage': 'Uso do pé ruim', 'Weak Foot Acc.': 'Precisão do pé ruim',
      'Form': 'Forma', 'Injury Resistance': 'Resistência a lesões',
    },
    it: {
      'Attacking Prowess': 'Attacco', 'Ball Control': 'Controllo palla', 'Dribbling': 'Dribbling',
      'Low Pass': 'Passaggio rasoterra', 'Lofted Pass': 'Passaggio alto', 'Finishing': 'Finalizzazione',
      'Place Kicking': 'Calci piazzati', 'Controlled Spin': 'Effetto', 'Header': 'Colpo di testa',
      'Defensive Prowess': 'Difesa', 'Ball Winning': 'Recupero palla', 'Kicking Power': 'Potenza tiro',
      'Speed': 'Velocità', 'Explosive Power': 'Esplosività', 'Body Control': 'Controllo corpo',
      'Physical Contact': 'Contatto fisico', 'Jump': 'Salto', 'Goalkeeping': 'Portiere',
      'Catching': 'Presa', 'Clearing': 'Respinta', 'Reflexes': 'Riflessi', 'Coverage': 'Copertura',
      'Stamina': 'Resistenza', 'Weak Foot Usage': 'Uso piede debole', 'Weak Foot Acc.': 'Precisione piede debole',
      'Form': 'Forma', 'Injury Resistance': 'Resistenza infortuni',
    },
  },
  positions: {
    es: { GK: 'PT', CB: 'DEC', LB: 'LI', RB: 'LD', DMF: 'MCD', CMF: 'MC', LMF: 'MDI', RMF: 'MDD', AMF: 'MO', LWF: 'EXI', RWF: 'EXD', SS: 'SD', CF: 'CD' },
    en: { GK: 'GK', CB: 'CB', LB: 'LB', RB: 'RB', DMF: 'DMF', CMF: 'CMF', LMF: 'LMF', RMF: 'RMF', AMF: 'AMF', LWF: 'LWF', RWF: 'RWF', SS: 'SS', CF: 'CF' },
    pt: { GK: 'GOL', CB: 'ZAG', LB: 'LE', RB: 'LD', DMF: 'VOL', CMF: 'MC', LMF: 'ME', RMF: 'MD', AMF: 'MAT', LWF: 'PE', RWF: 'PD', SS: 'SA', CF: 'CA' },
    it: { GK: 'POR', CB: 'DC', LB: 'TS', RB: 'TD', DMF: 'MED', CMF: 'CC', LMF: 'ES', RMF: 'ED', AMF: 'TRQ', LWF: 'ESA', RWF: 'EDA', SS: 'SP', CF: 'P' },
  },
  types: {
    es: { '0': 'Clubes', '1': 'Equipos especiales', '2': 'Selecciones' },
    en: { '0': 'Clubs', '1': 'Special teams', '2': 'National teams' },
    pt: { '0': 'Clubes', '1': 'Equipes especiais', '2': 'Seleções' },
    it: { '0': 'Club', '1': 'Squadre speciali', '2': 'Nazionali' },
  },
  playingStyles: {
    es: { '1':'Cazagoles','2':'Señuelo','3':'Hombre de área','4':'Extremo prolífico','5':'Diez clásico','6':'Jugador de huecos','7':'Omnipresente','8':'Medio escudo','9':'El destructor','10':'Atacante extra','11':'Lateral ofensivo','12':'Lateral defensivo','13':'Referente','14':'Creador de jugadas','15':'Creación','16':'Portero ofensivo','17':'Portero defensivo' },
    en: { '1':'Goal Poacher','2':'Dummy Runner','3':'Fox in the Box','4':'Prolific Winger','5':'Classic No. 10','6':'Hole Player','7':'Box-to-Box','8':'Anchor Man','9':'The Destroyer','10':'Extra Frontman','11':'Offensive Full-back','12':'Defensive Full-back','13':'Target Man','14':'Creative Playmaker','15':'Build Up','16':'Offensive Goalkeeper','17':'Defensive Goalkeeper' },
    pt: { '1':'Caçador de gols','2':'Isca','3':'Homem de área','4':'Ponta prolífico','5':'Camisa 10 clássico','6':'Jogador de infiltração','7':'Área a área','8':'Volante fixo','9':'Destruidor','10':'Zagueiro atacante','11':'Lateral ofensivo','12':'Lateral defensivo','13':'Homem de referência','14':'Armador criativo','15':'Construção','16':'Goleiro ofensivo','17':'Goleiro defensivo' },
    it: { '1':'Rapace d area','2':'Falso movimento','3':'Uomo d area','4':'Ala prolifica','5':'Classico N.10','6':'Inseritore','7':'Tuttocampista','8':'Mediano','9':'Il distruttore','10':'Difensore offensivo','11':'Terzino offensivo','12':'Terzino difensivo','13':'Boa','14':'Regista creativo','15':'Costruzione','16':'Portiere offensivo','17':'Portiere difensivo' },
  },
  playerSkills: {
    es: [['S01','Tijera'],['S02','Gambeta'],['S03','Marsellesa'],['S04','Sombrerito'],['S05','Amago por detrás'],['S06','Rebote interior'],['S07','Cabeceador'],['S08','Cañonero'],['S09','Tiro con empeine'],['S10','Finaliz. acrobática'],['S11','Taconazo'],['S12','Remate primer toque'],['S13','Pase al primer toque'],['S14','Pase a profundidad'],['S15','Pase cruzado'],['S16','Centro con rosca'],['S17','Rabona'],['S18','Pase bombeado bajo'],['S19','Trayect. en picada'],['S20','Saque largo de banda'],['S21','Saq. meta largo'],['S22','Malicia'],['S23','Marcar hombre'],['S24','Delantero atrasado'],['S25','Despeje acrobático'],['S26','Capitanía'],['S27','Super refuerzo'],['S28','Espíritu de lucha']],
    en: [['S01','Scissors Feint'],['S02','Double Touch'],['S03','Marseille Turn'],['S04','Sombrero'],['S05','Cross Over Turn'],['S06','Cut Behind & Turn'],['S07','Heading'],['S08','Long Range Drive'],['S09','Knuckle Shot'],['S10','Acrobatic Finishing'],['S11','Heel Trick'],['S12','First-time Shot'],['S13','One-touch Pass'],['S14','Through Passing'],['S15','Weighted Pass'],['S16','Pinpoint Crossing'],['S17','Rabona'],['S18','Low Lofted Pass'],['S19','Dipping Shot'],['S20','Long Throw'],['S21','GK Long Throw'],['S22','Malicia'],['S23','Man Marking'],['S24','Track Back'],['S25','Acrobatic Clear'],['S26','Captaincy'],['S27','Super-sub'],['S28','Fighting Spirit']],
    pt: [['S01','Finta tesoura'],['S02','Toque duplo'],['S03','Giro de Marselha'],['S04','Chapéu'],['S05','Giro cruzado'],['S06','Corte por trás'],['S07','Cabeceio'],['S08','Chute de longe'],['S09','Chute seco'],['S10','Finalização acrobática'],['S11','Passe de calcanhar'],['S12','Finalização de primeira'],['S13','Passe de primeira'],['S14','Passe em profundidade'],['S15','Passe calibrado'],['S16','Cruzamento preciso'],['S17','Rabona'],['S18','Passe alto baixo'],['S19','Chute descendente'],['S20','Arremesso lateral longo'],['S21','Reposição longa do goleiro'],['S22','Malícia'],['S23','Marcação individual'],['S24','Recuar para marcar'],['S25','Corte acrobático'],['S26','Capitão'],['S27','Super reserva'],['S28','Espírito de luta']],
    it: [['S01','Finta a forbice'],['S02','Doppio tocco'],['S03','Veronica'],['S04','Sombrero'],['S05','Finta incrociata'],['S06','Taglio e giro'],['S07','Colpo di testa'],['S08','Tiro da lontano'],['S09','Tiro knuckle'],['S10','Finalizzazione acrobatica'],['S11','Colpo di tacco'],['S12','Tiro di prima'],['S13','Passaggio di prima'],['S14','Passaggio filtrante'],['S15','Passaggio calibrato'],['S16','Cross preciso'],['S17','Rabona'],['S18','Passaggio alto basso'],['S19','Tiro a scendere'],['S20','Rimessa lunga'],['S21','Rilancio lungo POR'],['S22','Malizia'],['S23','Marcatura a uomo'],['S24','Ripiegamento'],['S25','Rinvio acrobatico'],['S26','Capitaneria'],['S27','Super-sub'],['S28','Spirito combattivo']],
  },
  comStyles: {
    es: [['P01','Mago del balón'],['P02','Esquivo'],['P03','Misil con el balón'],['P04','Llegador'],['P05','Experto pases largos'],['P06','Centrador'],['P07','Cañonero']],
    en: [['P01','Trickster'],['P02','Mazing Run'],['P03','Speeding Bullet'],['P04','Incisive Run'],['P05','Long Ball Expert'],['P06','Early Cross'],['P07','Long Ranger']],
    pt: [['P01','Mágico da bola'],['P02','Driblador'],['P03','Bala veloz'],['P04','Infiltrador'],['P05','Especialista em bola longa'],['P06','Cruzamento cedo'],['P07','Chute de longe']],
    it: [['P01','Giocoliere'],['P02','Serpentina'],['P03','Freccia veloce'],['P04','Inserimento'],['P05','Esperto lanci lunghi'],['P06','Cross anticipato'],['P07','Tiratore da lontano']],
  },
  appearanceSections: {
    es: {
      'Cara':'Cara','Color de piel / Proporción de cabeza':'Color de piel / Proporción de cabeza','Ojos':'Ojos','Frente / Cejas':'Frente / Cejas','Nariz':'Nariz','Boca':'Boca','Vello Facial':'Vello facial','Mejillas / Maxilar / Mentón':'Mejillas / Maxilar / Mentón','Orejas':'Orejas','Peinado':'Peinado','General':'General','Delante':'Delante','Lateral / Atrás':'Lateral / Atrás','Color de pelo / Accesorios':'Color de pelo / Accesorios','Físico':'Físico','Forma de vestir':'Forma de vestir','Movimiento':'Movimiento','Drible':'Drible','Animación de carrera':'Animación de carrera','Animación de disparo':'Animación de disparo','Celebración de goles':'Celebración de goles'
    },
    en: {
      'Cara':'Face','Color de piel / Proporción de cabeza':'Skin color / Head proportions','Ojos':'Eyes','Frente / Cejas':'Forehead / Eyebrows','Nariz':'Nose','Boca':'Mouth','Vello Facial':'Facial hair','Mejillas / Maxilar / Mentón':'Cheeks / Jaw / Chin','Orejas':'Ears','Peinado':'Hairstyle','General':'General','Delante':'Front','Lateral / Atrás':'Sides / Back','Color de pelo / Accesorios':'Hair color / Accessories','Físico':'Body','Forma de vestir':'Outfit','Movimiento':'Motion','Drible':'Dribbling','Animación de carrera':'Running animation','Animación de disparo':'Shooting animation','Celebración de goles':'Goal celebration'
    },
    pt: {
      'Cara':'Rosto','Color de piel / Proporción de cabeza':'Cor da pele / Proporções da cabeça','Ojos':'Olhos','Frente / Cejas':'Testa / Sobrancelhas','Nariz':'Nariz','Boca':'Boca','Vello Facial':'Pelos faciais','Mejillas / Maxilar / Mentón':'Bochechas / Mandíbula / Queixo','Orejas':'Orelhas','Peinado':'Penteado','General':'Geral','Delante':'Frente','Lateral / Atrás':'Lados / Atrás','Color de pelo / Accesorios':'Cor do cabelo / Acessórios','Físico':'Físico','Forma de vestir':'Uniforme','Movimiento':'Movimento','Drible':'Drible','Animación de carrera':'Animação de corrida','Animación de disparo':'Animação de chute','Celebración de goles':'Comemoração de gol'
    },
    it: {
      'Cara':'Volto','Color de piel / Proporción de cabeza':'Colore pelle / Proporzioni testa','Ojos':'Occhi','Frente / Cejas':'Fronte / Sopracciglia','Nariz':'Naso','Boca':'Bocca','Vello Facial':'Barba e baffi','Mejillas / Maxilar / Mentón':'Guance / Mascella / Mento','Orejas':'Orecchie','Peinado':'Capelli','General':'Generale','Delante':'Davanti','Lateral / Atrás':'Lati / Dietro','Color de pelo / Accesorios':'Colore capelli / Accessori','Físico':'Fisico','Forma de vestir':'Abbigliamento','Movimiento':'Movimento','Drible':'Dribbling','Animación de carrera':'Animazione corsa','Animación de disparo':'Animazione tiro','Celebración de goles':'Esultanza gol'
    },
  },
  appearanceFields: {
    es: {},
    en: {},
    pt: {},
    it: {},
  },
  appearanceEnums: {
    es: { 'No':'No','Sí':'Sí','Fina':'Fina','Normal':'Normal','Gruesa':'Gruesa','Seco':'Seco','Mohicano':'Mohicano','Afro':'Afro','Rastas':'Rastas','Trenzado':'Trenzado','Especial':'Especial','Afeitado':'Afeitado','Muy corto':'Muy corto','Corto':'Corto','Mediano':'Mediano','Largo':'Largo','Arriba':'Arriba','Abajo':'Abajo','Hacia atrás':'Hacia atrás','Izquierda 2':'Izquierda 2','Izquierda 1':'Izquierda 1','Centro':'Centro','Derecha 1':'Derecha 1','Derecha 2':'Derecha 2','Tipo 1':'Tipo 1','Tipo 2':'Tipo 2','Tipo 3':'Tipo 3','Estrecha':'Estrecha','Amplia':'Amplia','Menos volumen':'Menos volumen','Menos lateral':'Menos lateral','Recortado':'Recortado','Botines por defecto':'Botines por defecto','Derecha':'Derecha','Izquierda':'Izquierda','Ambos':'Ambos','Color del Kit':'Color del kit','Blanco':'Blanco','Negro':'Negro','Beige':'Beige','Para invierno':'Para invierno','Guantes por defecto':'Guantes por defecto','V: No / I: No':'V: No / I: No','V: No / I: Largo':'V: No / I: Largo','V: Corto / I: Corto':'V: Corto / I: Corto','V: Corto / I: Largo':'V: Corto / I: Largo','Dentro':'Dentro','Fuera':'Fuera','Cuello tortuga':'Cuello tortuga' },
    en: { 'No':'No','Sí':'Yes','Fina':'Thin','Normal':'Normal','Gruesa':'Thick','Seco':'Dry','Mohicano':'Mohawk','Afro':'Afro','Rastas':'Dreadlocks','Trenzado':'Braided','Especial':'Special','Afeitado':'Shaved','Muy corto':'Very short','Corto':'Short','Mediano':'Medium','Largo':'Long','Arriba':'Up','Abajo':'Down','Hacia atrás':'Slicked back','Izquierda 2':'Left 2','Izquierda 1':'Left 1','Centro':'Center','Derecha 1':'Right 1','Derecha 2':'Right 2','Tipo 1':'Type 1','Tipo 2':'Type 2','Tipo 3':'Type 3','Estrecha':'Narrow','Amplia':'Wide','Menos volumen':'Less volume','Menos lateral':'Less side','Recortado':'Cropped','Botines por defecto':'Default boots','Derecha':'Right','Izquierda':'Left','Ambos':'Both','Color del Kit':'Kit color','Blanco':'White','Negro':'Black','Beige':'Beige','Para invierno':'Winter gloves','Guantes por defecto':'Default gloves','V: No / I: No':'O: No / I: No','V: No / I: Largo':'O: No / I: Long','V: Corto / I: Corto':'O: Short / I: Short','V: Corto / I: Largo':'O: Short / I: Long','Dentro':'Tucked in','Fuera':'Untucked','Cuello tortuga':'Turtleneck' },
    pt: { 'No':'Não','Sí':'Sim','Fina':'Fina','Normal':'Normal','Gruesa':'Grossa','Seco':'Seco','Mohicano':'Moicano','Afro':'Afro','Rastas':'Dreadlocks','Trenzado':'Trançado','Especial':'Especial','Afeitado':'Raspado','Muy corto':'Muito curto','Corto':'Curto','Mediano':'Médio','Largo':'Longo','Arriba':'Para cima','Abajo':'Para baixo','Hacia atrás':'Para trás','Izquierda 2':'Esquerda 2','Izquierda 1':'Esquerda 1','Centro':'Centro','Derecha 1':'Direita 1','Derecha 2':'Direita 2','Tipo 1':'Tipo 1','Tipo 2':'Tipo 2','Tipo 3':'Tipo 3','Estrecha':'Estreita','Amplia':'Larga','Menos volumen':'Menos volume','Menos lateral':'Menos lateral','Recortado':'Raspado','Botines por defecto':'Chuteiras padrão','Derecha':'Direita','Izquierda':'Esquerda','Ambos':'Ambos','Color del Kit':'Cor do uniforme','Blanco':'Branco','Negro':'Preto','Beige':'Bege','Para invierno':'Para inverno','Guantes por defecto':'Luvas padrão','V: No / I: No':'V: Não / I: Não','V: No / I: Largo':'V: Não / I: Longo','V: Corto / I: Corto':'V: Curto / I: Curto','V: Corto / I: Largo':'V: Curto / I: Longo','Dentro':'Por dentro','Fuera':'Por fora','Cuello tortuga':'Gola alta' },
    it: { 'No':'No','Sí':'Sì','Fina':'Sottile','Normal':'Normale','Gruesa':'Spessa','Seco':'Secco','Mohicano':'Mohicano','Afro':'Afro','Rastas':'Dreadlock','Trenzado':'Trecciato','Especial':'Speciale','Afeitado':'Rasato','Muy corto':'Molto corto','Corto':'Corto','Mediano':'Medio','Largo':'Lungo','Arriba':'Su','Abajo':'Giù','Hacia atrás':'All indietro','Izquierda 2':'Sinistra 2','Izquierda 1':'Sinistra 1','Centro':'Centro','Derecha 1':'Destra 1','Derecha 2':'Destra 2','Tipo 1':'Tipo 1','Tipo 2':'Tipo 2','Tipo 3':'Tipo 3','Estrecha':'Stretta','Amplia':'Ampia','Menos volumen':'Meno volume','Menos lateral':'Meno laterale','Recortado':'Rasato','Botines por defecto':'Scarpini predefiniti','Derecha':'Destra','Izquierda':'Sinistra','Ambos':'Entrambi','Color del Kit':'Colore kit','Blanco':'Bianco','Negro':'Nero','Beige':'Beige','Para invierno':'Per inverno','Guantes por defecto':'Guanti predefiniti','V: No / I: No':'E: No / I: No','V: No / I: Largo':'E: No / I: Lungo','V: Corto / I: Corto':'E: Corto / I: Corto','V: Corto / I: Largo':'E: Corto / I: Lungo','Dentro':'Dentro','Fuera':'Fuori','Cuello tortuga':'Collo alto' },
  },
  positionGroups: {
    es: { GK: 'Porteros', DEF: 'Defensas', MID: 'Mediocampistas', FWD: 'Delanteros' },
    en: { GK: 'Goalkeepers', DEF: 'Defenders', MID: 'Midfielders', FWD: 'Forwards' },
    pt: { GK: 'Goleiros', DEF: 'Defensores', MID: 'Meio-campistas', FWD: 'Atacantes' },
    it: { GK: 'Portieri', DEF: 'Difensori', MID: 'Centrocampisti', FWD: 'Attaccanti' },
  },
  positionNames: {
    es: { GK:'Portero', CB:'Defensa central', LB:'Lateral izquierdo', RB:'Lateral derecho', DMF:'Mediocampista defensivo', CMF:'Mediocampista central', LMF:'Mediocampista izquierdo', RMF:'Mediocampista derecho', AMF:'Mediocampista ofensivo', LWF:'Extremo izquierdo', RWF:'Extremo derecho', SS:'Segundo delantero', CF:'Centro delantero' },
    en: { GK:'Goalkeeper', CB:'Centre back', LB:'Left back', RB:'Right back', DMF:'Defensive midfielder', CMF:'Central midfielder', LMF:'Left midfielder', RMF:'Right midfielder', AMF:'Attacking midfielder', LWF:'Left winger', RWF:'Right winger', SS:'Second striker', CF:'Centre forward' },
    pt: { GK:'Goleiro', CB:'Zagueiro', LB:'Lateral esquerdo', RB:'Lateral direito', DMF:'Volante', CMF:'Meio-campista central', LMF:'Meio-campista esquerdo', RMF:'Meio-campista direito', AMF:'Meia-atacante', LWF:'Ponta esquerda', RWF:'Ponta direita', SS:'Segundo atacante', CF:'Centroavante' },
    it: { GK:'Portiere', CB:'Difensore centrale', LB:'Terzino sinistro', RB:'Terzino destro', DMF:'Mediano', CMF:'Centrocampista centrale', LMF:'Centrocampista sinistro', RMF:'Centrocampista destro', AMF:'Trequartista', LWF:'Ala sinistra', RWF:'Ala destra', SS:'Seconda punta', CF:'Punta centrale' },
  },
  countries: {
    es: {},
    en: { '11':'Iran','13':'Japan','15':'North Korea','16':'South Korea','19':'Lebanon','26':'Oman','31':'Saudi Arabia','37':'United Arab Emirates','44':'Algeria','50':'Cameroon','51':'Cape Verde','52':'Central African Republic','56':'Ivory Coast','58':'Egypt','62':'Gabon','66':'Guinea-Bissau','70':'Libya','73':'Mali','76':'Morocco','79':'Niger','87':'South Africa','92':'Tunisia','95':'Zimbabwe','115':'Dominican Republic','124':'Mexico','128':'Panama','135':'United States','145':'Bolivia','146':'Brazil','151':'Peru','190':'Turkey','197':'Belgium','198':'Bosnia and Herzegovina','202':'Czech Republic','203':'Denmark','204':'England','208':'France','210':'Germany','215':'Italy','224':'Netherlands','225':'Northern Ireland','226':'Norway','228':'Portugal','230':'Russia','232':'Scotland','234':'Slovakia','236':'Spain','238':'Switzerland','241':'Wales','7':'China','8':'Hong Kong','9':'India','10':'Indonesia','12':'Iraq','14':'Jordan','17':'Kuwait','21':'Malaysia','28':'Palestine','29':'Philippines','30':'Qatar','32':'Singapore','34':'Syria','36':'Thailand','38':'Vietnam','45':'Angola','46':'Benin','48':'Burkina Faso','49':'Burundi','54':'Comoros','55':'DR Congo','59':'Equatorial Guinea','63':'Gambia','64':'Ghana','65':'Guinea','67':'Kenya','71':'Madagascar','74':'Mauritania','77':'Mozambique','80':'Nigeria','83':'Senegal','85':'Sierra Leone','90':'Tanzania','91':'Togo','94':'Zambia','98':'Congo','110':'Canada','112':'Costa Rica','120':'Haiti','121':'Honduras','122':'Jamaica','129':'Puerto Rico','133':'Trinidad and Tobago','139':'Suriname','140':'Curaçao','144':'Argentina','147':'Chile','148':'Colombia','149':'Ecuador','150':'Paraguay','152':'Uruguay','153':'Venezuela','162':'Australia','166':'New Zealand','189':'Israel','191':'Albania','193':'Armenia','194':'Austria','196':'Belarus','199':'Bulgaria','200':'Croatia','201':'Cyprus','205':'Estonia','206':'Faroe Islands','207':'Finland','209':'Georgia','211':'Greece','212':'Hungary','213':'Iceland','214':'Ireland','216':'Kazakhstan','217':'Latvia','219':'Lithuania','220':'Luxembourg','221':'North Macedonia','223':'Moldova','227':'Poland','229':'Romania','235':'Slovenia','237':'Sweden','239':'Ukraine','240':'Uzbekistan','303':'Serbia','304':'Montenegro','311':'Kosovo' },
    pt: { '11':'Irã','13':'Japão','15':'Coreia do Norte','16':'Coreia do Sul','19':'Líbano','26':'Omã','31':'Arábia Saudita','37':'Emirados Árabes Unidos','44':'Argélia','50':'Camarões','51':'Cabo Verde','52':'República Centro-Africana','56':'Costa do Marfim','58':'Egito','62':'Gabão','66':'Guiné-Bissau','70':'Líbia','73':'Mali','76':'Marrocos','79':'Níger','87':'África do Sul','92':'Tunísia','95':'Zimbábue','115':'Rep. Dominicana','124':'México','128':'Panamá','135':'Estados Unidos','145':'Bolívia','146':'Brasil','151':'Peru','190':'Turquia','197':'Bélgica','198':'Bósnia e Herzegovina','202':'Rep. Tcheca','203':'Dinamarca','204':'Inglaterra','208':'França','210':'Alemanha','215':'Itália','224':'Países Baixos','225':'Irlanda do Norte','226':'Noruega','228':'Portugal','230':'Rússia','232':'Escócia','234':'Eslováquia','236':'Espanha','238':'Suíça','241':'País de Gales','7':'China','8':'Hong Kong','9':'Índia','10':'Indonésia','12':'Iraque','14':'Jordânia','17':'Kuwait','21':'Malásia','28':'Palestina','29':'Filipinas','30':'Catar','32':'Singapura','34':'Síria','36':'Tailândia','38':'Vietnã','45':'Angola','46':'Benin','48':'Burkina Faso','49':'Burundi','54':'Comores','55':'RD Congo','59':'Guiné Equatorial','63':'Gâmbia','64':'Gana','65':'Guiné','67':'Quênia','71':'Madagascar','74':'Mauritânia','77':'Moçambique','80':'Nigéria','83':'Senegal','85':'Serra Leoa','90':'Tanzânia','91':'Togo','94':'Zâmbia','98':'Congo','110':'Canadá','112':'Costa Rica','120':'Haiti','121':'Honduras','122':'Jamaica','129':'Porto Rico','133':'Trinidad e Tobago','139':'Suriname','140':'Curaçao','144':'Argentina','147':'Chile','148':'Colômbia','149':'Equador','150':'Paraguai','152':'Uruguai','153':'Venezuela','162':'Austrália','166':'Nova Zelândia','189':'Israel','191':'Albânia','193':'Armênia','194':'Áustria','196':'Belarus','199':'Bulgária','200':'Croácia','201':'Chipre','205':'Estônia','206':'Ilhas Faroé','207':'Finlândia','209':'Geórgia','211':'Grécia','212':'Hungria','213':'Islândia','214':'Irlanda','216':'Cazaquistão','217':'Letônia','219':'Lituânia','220':'Luxemburgo','221':'Macedônia do Norte','223':'Moldávia','227':'Polônia','229':'Romênia','235':'Eslovênia','237':'Suécia','239':'Ucrânia','240':'Uzbequistão','303':'Sérvia','304':'Montenegro','311':'Kosovo' },
    it: { '11':'Iran','13':'Giappone','15':'Corea del Nord','16':'Corea del Sud','19':'Libano','26':'Oman','31':'Arabia Saudita','37':'Emirati Arabi Uniti','44':'Algeria','50':'Camerun','51':'Capo Verde','52':'Repubblica Centrafricana','56':'Costa d Avorio','58':'Egitto','62':'Gabon','66':'Guinea-Bissau','70':'Libia','73':'Mali','76':'Marocco','79':'Niger','87':'Sudafrica','92':'Tunisia','95':'Zimbabwe','115':'Rep. Dominicana','124':'Messico','128':'Panama','135':'Stati Uniti','145':'Bolivia','146':'Brasile','151':'Peru','190':'Turchia','197':'Belgio','198':'Bosnia ed Erzegovina','202':'Rep. Ceca','203':'Danimarca','204':'Inghilterra','208':'Francia','210':'Germania','215':'Italia','224':'Paesi Bassi','225':'Irlanda del Nord','226':'Norvegia','228':'Portogallo','230':'Russia','232':'Scozia','234':'Slovacchia','236':'Spagna','238':'Svizzera','241':'Galles','7':'Cina','8':'Hong Kong','9':'India','10':'Indonesia','12':'Iraq','14':'Giordania','17':'Kuwait','21':'Malaysia','28':'Palestina','29':'Filippine','30':'Qatar','32':'Singapore','34':'Siria','36':'Thailandia','38':'Vietnam','45':'Angola','46':'Benin','48':'Burkina Faso','49':'Burundi','54':'Comore','55':'RD del Congo','59':'Guinea Equatoriale','63':'Gambia','64':'Ghana','65':'Guinea','67':'Kenya','71':'Madagascar','74':'Mauritania','77':'Mozambico','80':'Nigeria','83':'Senegal','85':'Sierra Leone','90':'Tanzania','91':'Togo','94':'Zambia','98':'Congo','110':'Canada','112':'Costa Rica','120':'Haiti','121':'Honduras','122':'Giamaica','129':'Porto Rico','133':'Trinidad e Tobago','139':'Suriname','140':'Curaçao','144':'Argentina','147':'Cile','148':'Colombia','149':'Ecuador','150':'Paraguay','152':'Uruguay','153':'Venezuela','162':'Australia','166':'Nuova Zelanda','189':'Israele','191':'Albania','193':'Armenia','194':'Austria','196':'Bielorussia','199':'Bulgaria','200':'Croazia','201':'Cipro','205':'Estonia','206':'Isole Fær Øer','207':'Finlandia','209':'Georgia','211':'Grecia','212':'Ungheria','213':'Islanda','214':'Irlanda','216':'Kazakistan','217':'Lettonia','219':'Lituania','220':'Lussemburgo','221':'Macedonia del Nord','223':'Moldavia','227':'Polonia','229':'Romania','235':'Slovenia','237':'Svezia','239':'Ucraina','240':'Uzbekistan','303':'Serbia','304':'Montenegro','311':'Kosovo' },
  },
};

const SITE_PAGE_MESSAGES = {
  es: {
    'home.heroTitle': 'Tu web de PES 2018',
    'home.heroDesc': 'Option Files, guias, scouting y base de datos para dominar tu Liga Master.',
    'home.downloadCta': 'Descargar actualizacion',
    'home.tutorialsCta': 'Ver tutoriales',
    'home.databaseCta': 'Explorar base de datos',
    'home.featured': 'Actualizaciones destacadas',
    'home.viewAll': 'Ver todos',
    'home.quickAccess': 'Accesos rápidos',
    'home.downloadDesc': 'Descarga la última versión y revisa detalles',
    'home.tutorialsDesc': 'Aprende a instalar, editar caras y configurar PES 2018',
    'home.databaseDesc': 'Explora stats, caras, plantillas y equipos',
    'home.noDescription': 'Sin descripción.',
    'home.downloadAction': 'Descargar',
    'home.soon': 'Próximamente',
    'home.details': 'Ver detalles',
    'downloads.header': 'Spider Patch',
    'downloads.loading': 'Cargando descargas...',
    'downloads.title': 'Descargar PES 2018 actualizado 2026',
    'downloads.subtitle': 'Descargas para mantener PES 2018 actualizado con plantillas, ligas, kits y contenido editable.',
    'downloads.firstTime': '¿Primera vez?',
    'downloads.howTo': 'Revisá los tutoriales para instalar cada actualizacion paso a paso.',
    'downloads.howToLink': 'tutoriales',
    'tutorials.header': 'Tutoriales',
    'tutorials.loading': 'Cargando tutoriales...',
    'tutorials.title': 'Tutoriales PES 2018 actualizado: instalacion, caras, stats y parches',
    'tutorials.subtitle': 'Guias en video para instalar, configurar y editar PES 2018 actualizado: caras, kits, Option Files y herramientas.',
    'faq.title': 'Ayuda, contacto y politicas del sitio',
    'faq.subtitle': 'Información útil sobre descargas, instalación, uso de la web, privacidad y créditos del contenido.',
    'faq.downloadQ': '¿Cómo descargo la última versión?',
    'faq.downloadA': 'Entrá en Option Files y usá el botón de descarga de la versión correspondiente a tu juego y plataforma.',
    'faq.installQ': '¿Dónde veo tutoriales de instalación?',
    'faq.installA': 'La seccion Tutoriales reune guias paso a paso para instalar, configurar y editar PES 2018 actualizado.',
    'faq.databaseQ': '¿Cómo busco jugadores, equipos o ligas?',
    'faq.databaseA': 'En Base de datos podés entrar a Ligas, Equipos o Jugadores. Los favoritos quedan guardados dentro de esa sección.',
    'faq.updatesQ': '¿La base de datos se actualiza?',
    'faq.updatesA': 'Sí. El contenido se va revisando y actualizando para mantener jugadores, equipos, ligas y descargas bien ordenados.',
    'faq.facesQ': '¿Puedo usar o republicar las caras?',
    'faq.facesA': 'Las caras publicadas en esta web son de autoría de LAqP. Se pueden usar en Option Files o parches dando los créditos correspondientes, pero no se permite republicarlas en YouTube u otras plataformas como contenido propio.',
    'faq.contactTitle': 'Contacto',
    'faq.contactText': 'Para consultas, reportes o sugerencias, usá las redes públicas del proyecto o el canal de YouTube.',
    'faq.privacyTitle': 'Política de privacidad',
    'faq.privacyText': 'Esta web no requiere crear una cuenta. Puede guardar favoritos y preferencias de idioma en el navegador. También usa Google Analytics para medir visitas, páginas consultadas y rendimiento general del sitio de forma agregada.',
    'about.kicker': 'Hub independiente de PES 2018 actualizado',
    'about.title': 'Acerca del proyecto',
    'about.intro1': 'LAqP.website reune recursos utiles para PES 2018 actualizado: stats, caras, plantillas, equipos, ligas, tutoriales, herramientas y descargas.',
    'about.intro2': 'El objetivo es ordenar datos modernos y guias de edicion para que la comunidad pueda actualizar el juego con mas criterio.',
    'about.cardProject': 'Proyecto y comunidad de PES 2018',
    'about.cardFocus': 'Stats, caras, tutoriales y base de datos',
    'about.behindTitle': 'Quién está detrás del proyecto',
    'about.behindText': 'LAqP es el autor que mantiene este hub independiente de PES 2018 con stats, caras, plantillas, tutoriales de instalacion, kits, tacticas y una base de datos consultable.',
    'about.rightsTitle': 'Autoría de caras y uso permitido',
    'about.rightsText': 'Todas las caras publicadas en esta web son de autoría de LAqP. Podés usarlas en Option Files o parches dando créditos claros al proyecto, pero no se permite republicarlas en YouTube ni presentarlas como contenido propio.',
    'about.independentTitle': 'Proyecto independiente',
    'about.independentText': 'LAqP.website es un proyecto independiente creado por fans. No está afiliado, patrocinado ni respaldado oficialmente por Konami, eFootball o Pro Evolution Soccer.',
    'about.contactTitle': 'Contacto y comunidad',
    'about.contactText': 'Los comentarios, reportes de errores y sugerencias ayudan a mejorar cada nueva versión del contenido.',
    'news.header': 'Novedades',
    'news.loading': 'Cargando novedades...',
    'news.subtitle': 'Novedades de PES 2018: descargas, tutoriales, plantillas, stats y cambios importantes de la base de datos.',
    'news.viewMore': 'Ver más',
    'news.related': 'Ver relacionado',
    'news.featuredAvailable': 'Nueva versión destacada disponible.',
    'news.viewDownload': 'Ver descarga',
    'news.newTutorial': 'Nuevo tutorial',
    'news.newContent': 'Nuevo contenido para PES 2018.',
    'news.viewTutorial': 'Ver tutorial',
    'news.fileAvailable': 'Archivo disponible en la sección de descargas.',
    'news.empty': 'No hay novedades disponibles en este momento.',
    'team.shirtNumbers': 'Dorsales',
    'team.showShirtNumbers': 'Ver dorsales 1-99',
    'team.hideShirtNumbers': 'Ocultar dorsales',
    'team.freeNumber': '-',
  },
  en: {
    'home.heroTitle': 'Your PES 2018 website',
    'home.heroDesc': 'Option Files, guides, scouting and database to master your Master League.',
    'home.downloadCta': 'Download updates',
    'home.tutorialsCta': 'Watch tutorials',
    'home.databaseCta': 'Explore database',
    'home.featured': 'Featured updates',
    'home.viewAll': 'View all',
    'home.quickAccess': 'Quick access',
    'home.downloadDesc': 'Download the latest version and check details',
    'home.tutorialsDesc': 'Learn how to install, configure and edit PES 2018',
    'home.databaseDesc': 'Explore stats, faces, squads, players, teams and leagues',
    'home.noDescription': 'No description.',
    'home.downloadAction': 'Download',
    'home.soon': 'Coming soon',
    'home.details': 'View details',
    'downloads.header': 'Spider Patch',
    'downloads.loading': 'Loading downloads...',
    'downloads.title': 'Download updated PES 2018 content for 2026',
    'downloads.subtitle': 'Downloads to keep PES 2018 updated with squads, leagues, kits and editable content.',
    'downloads.firstTime': 'First time?',
    'downloads.howTo': 'Check the tutorials to install each update step by step.',
    'downloads.howToLink': 'tutorials',
    'tutorials.header': 'Tutorials',
    'tutorials.loading': 'Loading tutorials...',
    'tutorials.title': 'PES 2018 tutorials: installation, Option Files, faces and patches',
    'tutorials.subtitle': 'Video guides to install, configure and edit updated PES 2018 on PS4, PS5 and PC.',
    'faq.title': 'Help, contact and site policies',
    'faq.subtitle': 'Useful information about downloads, installation, website use, privacy and content credits.',
    'faq.downloadQ': 'How do I download the latest version?',
    'faq.downloadA': 'Go to Option Files and use the download button for your game and platform version.',
    'faq.installQ': 'Where can I find installation tutorials?',
    'faq.installA': 'The Tutorials section gathers step-by-step guides to install, configure and edit updated PES 2018.',
    'faq.databaseQ': 'How do I search players, teams or leagues?',
    'faq.databaseA': 'Inside Database you can open Leagues, Teams or Players. Favorites are saved within that section.',
    'faq.updatesQ': 'Is the database updated?',
    'faq.updatesA': 'Yes. Content is reviewed and updated to keep players, teams, leagues and downloads well organized.',
    'faq.facesQ': 'Can I use or repost the faces?',
    'faq.facesA': 'Faces published on this website are authored by LAqP. They may be used in Option Files or patches with proper credit, but they cannot be reposted on YouTube or other platforms as your own content.',
    'faq.contactTitle': 'Contact',
    'faq.contactText': 'For questions, reports or suggestions, use the project public social channels or YouTube channel.',
    'faq.privacyTitle': 'Privacy policy',
    'faq.privacyText': 'This website does not require an account. It may store favorites and language preferences in the browser. It also uses Google Analytics to measure visits, viewed pages and general site performance in aggregated form.',
    'about.kicker': 'Independent updated PES 2018 hub',
    'about.title': 'About the project',
    'about.intro1': 'LAqP.website gathers useful resources for updated PES 2018: stats, faces, squads, teams, leagues, tutorials, tools and downloads.',
    'about.intro2': 'The goal is to organize modern data and editing guides so the community can update the game with better references.',
    'about.cardProject': 'PES 2018 project and community',
    'about.cardFocus': 'Stats, faces, tutorials and database',
    'about.behindTitle': 'Who is behind the project',
    'about.behindText': 'LAqP is an independent project and community dedicated to keeping PES 2018 alive with Option Files, installation tutorials, face creation, kits, updates and a searchable database.',
    'about.rightsTitle': 'Face authorship and allowed use',
    'about.rightsText': 'All faces published on this website are authored by LAqP. You may use them in Option Files or patches with clear credit to the project, but you may not repost them on YouTube or present them as your own content.',
    'about.independentTitle': 'Independent project',
    'about.independentText': 'LAqP.website is an independent fan project. It is not affiliated with, sponsored by or officially endorsed by Konami, eFootball or Pro Evolution Soccer.',
    'about.contactTitle': 'Contact and community',
    'about.contactText': 'Comments, bug reports and suggestions help improve each new content version.',
    'news.header': 'News',
    'news.loading': 'Loading news...',
    'news.subtitle': 'Updated PES 2018 news: downloads, tutorials, squads, stats and important database changes.',
    'news.viewMore': 'View more',
    'news.related': 'View related',
    'news.featuredAvailable': 'New featured version available.',
    'news.viewDownload': 'View download',
    'news.newTutorial': 'New tutorial',
    'news.newContent': 'New PES 2018 content.',
    'news.viewTutorial': 'View tutorial',
    'news.fileAvailable': 'File available in the downloads section.',
    'news.empty': 'There are no news items available right now.',
    'team.shirtNumbers': 'Shirt numbers',
    'team.showShirtNumbers': 'View numbers 1-99',
    'team.hideShirtNumbers': 'Hide numbers',
    'team.freeNumber': '-',
  },
  pt: {
    'home.heroTitle': 'Seu site de PES 2018',
    'home.heroDesc': 'Option Files, guias, scouting e base de dados para dominar sua Liga Master.',
    'home.downloadCta': 'Baixar atualizacoes',
    'home.tutorialsCta': 'Ver tutoriais',
    'home.databaseCta': 'Explorar base de dados',
    'home.featured': 'Atualizacoes em destaque',
    'home.viewAll': 'Ver todos',
    'home.quickAccess': 'Acesso rápido',
    'home.downloadDesc': 'Baixe a versão mais recente e veja os detalhes',
    'home.tutorialsDesc': 'Aprenda a instalar, configurar e editar PES 2018',
    'home.databaseDesc': 'Explore stats, faces, elencos, jogadores, equipes e ligas',
    'home.noDescription': 'Sem descrição.',
    'home.downloadAction': 'Baixar',
    'home.soon': 'Em breve',
    'home.details': 'Ver detalhes',
    'downloads.header': 'Spider Patch',
    'downloads.loading': 'Carregando downloads...',
    'downloads.title': 'Baixar PES 2018 atualizado para 2026',
    'downloads.subtitle': 'Downloads para manter PES 2018 atualizado com elencos, ligas, kits e conteudo editavel.',
    'downloads.firstTime': 'Primeira vez?',
    'downloads.howTo': 'Veja os tutoriais para instalar cada atualizacao passo a passo.',
    'downloads.howToLink': 'tutoriais',
    'tutorials.header': 'Tutoriais',
    'tutorials.loading': 'Carregando tutoriais...',
    'tutorials.title': 'Tutoriais PES 2018: instalação, Option Files, faces e patches',
    'tutorials.subtitle': 'Guias em video para instalar, configurar e editar PES 2018 atualizado no PS4, PS5 e PC.',
    'faq.title': 'Ajuda, contato e politicas do site',
    'faq.subtitle': 'Informações úteis sobre downloads, instalação, uso do site, privacidade e créditos do conteúdo.',
    'faq.downloadQ': 'Como baixar a última versão?',
    'faq.downloadA': 'Entre em Option Files e use o botão de download da versão correspondente ao seu jogo e plataforma.',
    'faq.installQ': 'Onde encontro tutoriais de instalação?',
    'faq.installA': 'A secao Tutoriais reune guias passo a passo para instalar, configurar e editar PES 2018 atualizado.',
    'faq.databaseQ': 'Como busco jogadores, equipes ou ligas?',
    'faq.databaseA': 'Na Base de dados você pode entrar em Ligas, Equipes ou Jogadores. Os favoritos ficam salvos nessa seção.',
    'faq.updatesQ': 'A base de dados é atualizada?',
    'faq.updatesA': 'Sim. O conteúdo é revisado e atualizado para manter jogadores, equipes, ligas e downloads bem organizados.',
    'faq.facesQ': 'Posso usar ou republicar as faces?',
    'faq.facesA': 'As faces publicadas neste site são de autoria da LAqP. Elas podem ser usadas em Option Files ou patches com os créditos correspondentes, mas não podem ser republicadas no YouTube ou em outras plataformas como conteúdo próprio.',
    'faq.contactTitle': 'Contato',
    'faq.contactText': 'Para dúvidas, relatórios ou sugestões, use as redes públicas do projeto ou o canal do YouTube.',
    'faq.privacyTitle': 'Política de privacidade',
    'faq.privacyText': 'Este site não exige conta. Ele pode guardar favoritos e preferências de idioma no navegador. Também usa Google Analytics para medir visitas, páginas acessadas e desempenho geral do site de forma agregada.',
    'about.kicker': 'Hub independente de PES 2018 atualizado',
    'about.title': 'Sobre o projeto',
    'about.intro1': 'LAqP.website reune recursos uteis para PES 2018 atualizado: stats, faces, elencos, equipes, ligas, tutoriais, ferramentas e downloads.',
    'about.intro2': 'O objetivo e organizar dados modernos e guias de edicao para que a comunidade possa atualizar o jogo com melhores referencias.',
    'about.cardProject': 'Projeto e comunidade de PES 2018',
    'about.cardFocus': 'Stats, faces, tutoriais e base de dados',
    'about.behindTitle': 'Quem está por trás do projeto',
    'about.behindText': 'LAqP é um projeto independente e uma comunidade dedicada a manter PES 2018 vivo com Option Files, tutoriais de instalação, criação de faces, kits, atualizações e uma base de dados pesquisável.',
    'about.rightsTitle': 'Autoria das faces e uso permitido',
    'about.rightsText': 'Todas as faces publicadas neste site são de autoria da LAqP. Você pode usá-las em Option Files ou patches dando créditos claros ao projeto, mas não pode republicá-las no YouTube nem apresentá-las como conteúdo próprio.',
    'about.independentTitle': 'Projeto independente',
    'about.independentText': 'LAqP.website é um projeto independente criado por fãs. Não é afiliado, patrocinado nem apoiado oficialmente pela Konami, eFootball ou Pro Evolution Soccer.',
    'about.contactTitle': 'Contato e comunidade',
    'about.contactText': 'Comentários, relatórios de erros e sugestões ajudam a melhorar cada nova versão do conteúdo.',
    'news.header': 'Novidades',
    'news.loading': 'Carregando novidades...',
    'news.subtitle': 'Novidades de PES 2018: downloads, tutoriais, elencos, stats e mudancas importantes da base de dados.',
    'news.viewMore': 'Ver mais',
    'news.related': 'Ver relacionado',
    'news.featuredAvailable': 'Nova versão em destaque disponível.',
    'news.viewDownload': 'Ver download',
    'news.newTutorial': 'Novo tutorial',
    'news.newContent': 'Novo conteudo para PES 2018.',
    'news.viewTutorial': 'Ver tutorial',
    'news.fileAvailable': 'Arquivo disponível na seção de downloads.',
    'news.empty': 'Não há novidades disponíveis no momento.',
    'team.shirtNumbers': 'Números',
    'team.showShirtNumbers': 'Ver números 1-99',
    'team.hideShirtNumbers': 'Ocultar números',
    'team.freeNumber': '-',
  },
  it: {
    'home.heroTitle': 'Il tuo sito di PES 2018',
    'home.heroDesc': 'Option File, guide, scouting e database per dominare la tua Master League.',
    'home.downloadCta': 'Scarica aggiornamenti',
    'home.tutorialsCta': 'Guarda i tutorial',
    'home.databaseCta': 'Esplora database',
    'home.featured': 'Aggiornamenti in evidenza',
    'home.viewAll': 'Vedi tutti',
    'home.quickAccess': 'Accesso rapido',
    'home.downloadDesc': 'Scarica l ultima versione e consulta i dettagli',
    'home.tutorialsDesc': 'Impara a installare, configurare e modificare PES 2018',
    'home.databaseDesc': 'Esplora stats, volti, rose, giocatori, squadre e leghe',
    'home.noDescription': 'Nessuna descrizione.',
    'home.downloadAction': 'Scarica',
    'home.soon': 'Prossimamente',
    'home.details': 'Vedi dettagli',
    'downloads.header': 'Spider Patch',
    'downloads.loading': 'Caricamento download...',
    'downloads.title': 'Scarica PES 2018 aggiornato al 2026',
    'downloads.subtitle': 'Download per tenere PES 2018 aggiornato con rose, leghe, kit e contenuti modificabili.',
    'downloads.firstTime': 'Prima volta?',
    'downloads.howTo': 'Consulta i tutorial per installare ogni aggiornamento passo dopo passo.',
    'downloads.howToLink': 'tutorial',
    'tutorials.header': 'Tutorial',
    'tutorials.loading': 'Caricamento tutorial...',
    'tutorials.title': 'Tutorial PES 2018: installazione, Option File, volti e patch',
    'tutorials.subtitle': 'Guide video per installare, configurare e modificare PES 2018 aggiornato su PS4, PS5 e PC.',
    'faq.title': 'Aiuto, contatti e policy del sito',
    'faq.subtitle': 'Informazioni utili su download, installazione, uso del sito, privacy e crediti dei contenuti.',
    'faq.downloadQ': 'Come scarico l ultima versione?',
    'faq.downloadA': 'Vai su Option Files e usa il pulsante di download della versione adatta al tuo gioco e alla tua piattaforma.',
    'faq.installQ': 'Dove trovo i tutorial di installazione?',
    'faq.installA': 'La sezione Tutorial raccoglie guide passo dopo passo per installare, configurare e modificare PES 2018 aggiornato.',
    'faq.databaseQ': 'Come cerco giocatori, squadre o leghe?',
    'faq.databaseA': 'Nel Database puoi aprire Leghe, Squadre o Giocatori. I preferiti vengono salvati in quella sezione.',
    'faq.updatesQ': 'Il database viene aggiornato?',
    'faq.updatesA': 'Sì. I contenuti vengono rivisti e aggiornati per mantenere giocatori, squadre, leghe e download ben ordinati.',
    'faq.facesQ': 'Posso usare o ripubblicare i volti?',
    'faq.facesA': 'I volti pubblicati su questo sito sono realizzati da LAqP. Possono essere usati in Option File o patch con i crediti corretti, ma non possono essere ripubblicati su YouTube o altre piattaforme come contenuti propri.',
    'faq.contactTitle': 'Contatto',
    'faq.contactText': 'Per domande, segnalazioni o suggerimenti, usa i canali social pubblici del progetto o il canale YouTube.',
    'faq.privacyTitle': 'Informativa privacy',
    'faq.privacyText': 'Questo sito non richiede un account. Può salvare preferiti e preferenze di lingua nel browser. Usa anche Google Analytics per misurare visite, pagine consultate e prestazioni generali del sito in forma aggregata.',
    'about.kicker': 'Hub indipendente di PES 2018 aggiornato',
    'about.title': 'Informazioni sul progetto',
    'about.intro1': 'LAqP.website raccoglie risorse utili per PES 2018 aggiornato: stats, volti, rose, squadre, leghe, tutorial, strumenti e download.',
    'about.intro2': 'L obiettivo e organizzare dati moderni e guide di modifica per aiutare la community ad aggiornare il gioco con riferimenti migliori.',
    'about.cardProject': 'Progetto e community PES 2018',
    'about.cardFocus': 'Stats, volti, tutorial e database',
    'about.behindTitle': 'Chi c è dietro il progetto',
    'about.behindText': 'LAqP è un progetto indipendente e una community dedicata a mantenere vivo PES 2018 con Option File, tutorial di installazione, creazione di volti, kit, aggiornamenti e un database consultabile.',
    'about.rightsTitle': 'Autoria dei volti e uso consentito',
    'about.rightsText': 'Tutti i volti pubblicati su questo sito sono realizzati da LAqP. Puoi usarli in Option File o patch citando chiaramente il progetto, ma non puoi ripubblicarli su YouTube né presentarli come contenuti tuoi.',
    'about.independentTitle': 'Progetto indipendente',
    'about.independentText': 'LAqP.website è un progetto indipendente creato da fan. Non è affiliato, sponsorizzato o supportato ufficialmente da Konami, eFootball o Pro Evolution Soccer.',
    'about.contactTitle': 'Contatto e community',
    'about.contactText': 'Commenti, segnalazioni di errori e suggerimenti aiutano a migliorare ogni nuova versione dei contenuti.',
    'news.header': 'Novità',
    'news.loading': 'Caricamento novità...',
    'team.shirtNumbers': 'Numeri maglia',
    'team.showShirtNumbers': 'Vedi numeri 1-99',
    'team.hideShirtNumbers': 'Nascondi numeri',
    'team.freeNumber': '-',
  },
};

Object.entries(SITE_PAGE_MESSAGES).forEach(([lang, messages]) => {
  I18N_MESSAGES[lang] = Object.assign(I18N_MESSAGES[lang] || {}, messages);
});

Object.assign(I18N_MESSAGES.es, {
  'tactics.attackStyle': 'Estilo de ataque',
  'tactics.buildUp': 'Creación',
  'tactics.attackArea': 'Zona de ataque',
  'tactics.positioning': 'Posicionamiento',
  'tactics.supportRange': 'Zona de apoyo',
  'tactics.defenseStyle': 'Estilo de defensa',
  'tactics.containmentArea': 'Zona de contención',
  'tactics.pressuring': 'Presión',
  'tactics.defensiveLine': 'Línea defensiva',
  'tactics.compactness': 'Distancia al jugador con balón',
  'assignments.captain': 'Capitán',
  'assignments.shortFreeKick': 'Tiro libre corto',
  'assignments.longFreeKick': 'Tiro libre largo',
  'assignments.secondTaker': 'Segundo cobrador',
  'assignments.rightCorner': 'Córner derecho',
  'assignments.leftCorner': 'Córner izquierdo',
  'assignments.penalty': 'Penal',
  'assignments.header1': 'Remate de cabeza 1',
  'assignments.header2': 'Remate de cabeza 2',
  'assignments.header3': 'Remate de cabeza 3',
  'team.stadium': 'Estadio',
  'team.coach': 'DT',
});

Object.assign(I18N_MESSAGES.en, {
  'tactics.attackStyle': 'Attacking style',
  'tactics.buildUp': 'Build up',
  'tactics.attackArea': 'Attacking area',
  'tactics.positioning': 'Positioning',
  'tactics.supportRange': 'Support range',
  'tactics.defenseStyle': 'Defensive style',
  'tactics.containmentArea': 'Containment area',
  'tactics.pressuring': 'Pressuring',
  'tactics.defensiveLine': 'Defensive line',
  'tactics.compactness': 'Compactness',
  'assignments.captain': 'Captain',
  'assignments.shortFreeKick': 'Short free kick',
  'assignments.longFreeKick': 'Long free kick',
  'assignments.secondTaker': 'Second taker',
  'assignments.rightCorner': 'Right corner',
  'assignments.leftCorner': 'Left corner',
  'assignments.penalty': 'Penalty',
  'assignments.header1': 'Header target 1',
  'assignments.header2': 'Header target 2',
  'assignments.header3': 'Header target 3',
  'team.stadium': 'Stadium',
  'team.coach': 'Coach',
});

Object.assign(I18N_MESSAGES.pt, {
  'tactics.attackStyle': 'Estilo de ataque',
  'tactics.buildUp': 'Criação',
  'tactics.attackArea': 'Zona de ataque',
  'tactics.positioning': 'Posicionamento',
  'tactics.supportRange': 'Zona de apoio',
  'tactics.defenseStyle': 'Estilo de defesa',
  'tactics.containmentArea': 'Zona de contenção',
  'tactics.pressuring': 'Pressão',
  'tactics.defensiveLine': 'Linha defensiva',
  'tactics.compactness': 'Compactação',
  'assignments.captain': 'Capitão',
  'assignments.shortFreeKick': 'Falta curta',
  'assignments.longFreeKick': 'Falta longa',
  'assignments.secondTaker': 'Segundo cobrador',
  'assignments.rightCorner': 'Escanteio direito',
  'assignments.leftCorner': 'Escanteio esquerdo',
  'assignments.penalty': 'Pênalti',
  'assignments.header1': 'Cabeceador 1',
  'assignments.header2': 'Cabeceador 2',
  'assignments.header3': 'Cabeceador 3',
  'team.stadium': 'Estádio',
  'team.coach': 'Técnico',
});

Object.assign(I18N_MESSAGES.it, {
  'tactics.attackStyle': 'Stile offensivo',
  'tactics.buildUp': 'Costruzione',
  'tactics.attackArea': 'Zona di attacco',
  'tactics.positioning': 'Posizionamento',
  'tactics.supportRange': 'Zona di supporto',
  'tactics.defenseStyle': 'Stile difensivo',
  'tactics.containmentArea': 'Zona di contenimento',
  'tactics.pressuring': 'Pressing',
  'tactics.defensiveLine': 'Linea difensiva',
  'tactics.compactness': 'Compattezza',
  'assignments.captain': 'Capitano',
  'assignments.shortFreeKick': 'Punizione corta',
  'assignments.longFreeKick': 'Punizione lunga',
  'assignments.secondTaker': 'Secondo tiratore',
  'assignments.rightCorner': 'Corner destro',
  'assignments.leftCorner': 'Corner sinistro',
  'assignments.penalty': 'Rigore',
  'assignments.header1': 'Colpitore di testa 1',
  'assignments.header2': 'Colpitore di testa 2',
  'assignments.header3': 'Colpitore di testa 3',
  'team.stadium': 'Stadio',
  'team.coach': 'Allenatore',
});


I18N_MAPS.appearanceFields.es = {
  'Skin Colour':'Color de piel','Head Length':'Altura de la cabeza','Head Width':'Anchura de la cabeza','Head Depth':'Profundidad de la cabeza','Face Height':'Largo de la cara','Face Size':'Tamaño de la cara','Upper Eyelid Type':'Tipo de párpado superior','Bottom Eyelid Type':'Tipo de párpado inferior','Eye Height':'Altura de los ojos','Horizontal Eye Position':'Posición horizontal ojos','Iris Colour':'Color del iris','Pupil Size':'Tamaño del iris','Upper Eyelid Ht. (Inner)':'Alt. párpado sup. (I.)','Upper Eyelid Wd. (Inner)':'Ancho párpado sup. (I.)','Upper Eyelid Ht. (Outer)':'Alt. párpado sup. (E.)','Upper Eyelid Wd. (Outer)':'Ancho párpado sup. (E.)','Inner Eye Height':'Altura interior ojos','Inner Eye Position':'Posición interior de ojos','Eye Corner Height':'Altura exterior ojos','Outer Eye Position':'Posición exterior de ojos','Bottom Eyelid Height':'Altura párpado inferior','Eye Depth':'Prof. de los ojos','Forehead':'Frente','Eyebrow Type':'Estilo de cejas','Eyebrow Thickness':'Espesor de cejas','Eyebrow Style':'Tipo de cejas','Eyebrow Density':'Densidad de cejas','Eyebrow Colour R':'Color de cejas R','Eyebrow Colour G':'Color de cejas V','Eyebrow Colour B':'Color de cejas A','Inner Eyebrow Height':'Altura interior cejas','Brow Width':'Ancho del entrecejo','Outer Edyebrow Height':'Altura exterior cejas','Temple Width':'Ancho de la sien','Eyebrow Depth':'Profundidad de las cejas','Nose Type':'Tipo de nariz','Laughter Lines':'Arrugas','Nose Height':'Altura de la nariz','Nostril Width':'Tamaño fosas nasales','Nose Width':'Grosor de la nariz','Nose Tip Depth':'Profundidad punta nariz','Nose Depth':'Profundidad nariz','Upper Lip Type':'Tipo labio sup.','Lower Lip Type':'Tipo labio inf.','Mouth Position':'Posición de la boca','Lip Size':'Tamaño labios','Lip Width':'Ancho de labio','Mouth Corner Height':'Alt. comisuras lab.','Mouth Depth':'Profundidad de boca','Facial Hair Type':'Tipo vello fac.','Facial Hair Colour R':'Color del vello facial R','Facial Hair Colour G':'Color del vello facial V','Facial Hair Colour B':'Color del vello facial A','Thickness':'Espesura','Cheek Type':'Tipo mejillas','Neck Line Type':'Tipo de línea del cuello','Cheekbones':'Pómulos','Chin Height':'Altura del mentón','Chin Width':'Ancho del mentón','Jaw Height':'Altura del maxilar','Jawline':'Línea del maxilar','Chin Depth':'Profundidad del mentón','Ear Length':'Largo de orejas','Ear Width':'Ancho de orejas','Ear Angle':'Ángulo de la oreja','Overall - Style':'Estilo','Overall - Length':'Longitud','Overall - Wave Level':'Ondulado','Overall - Hair Variation':'Variación del pelo','Font - Style':'Estilo','Font - Parted':'Con raya','Font - Hairline':'A raíz','Font - Forehead Width':'Ancho de frente','Side/Back - Style':'Estilo','Side/Back - Cropped':'Recortado','Hair Colour':'Color de pelo','Hair Colour R':'Color de pelo R','Hair Colour G':'Color de pelo V','Hair Colour B':'Color de pelo A','Accessories':'Accesorios','Accessory Colour':'Color de accesorio','Height':'Altura (cm)','Weight':'Peso (kg)','Neck Length':'Longitud del cuello','Neck Size':'Anchura del cuello','Shoulder Height':'Altura de hombros','Shoulder Width':'Anchura de hombros','Chest Measurement':'Medida del pecho','Waist Size':'Grosor cintura','Arm Size':'Medida de brazos','Thigh Size':'Grosor muslos','Calf Size':'Grosor pantorrillas','Leg Length':'Longitud de piernas','Arm Length':'Longitud del brazo','Boots':'Calzado','Wrist taping':'Vendaje','Wrist Tape Colou':'Color vendaje muñeca','Ankle Taping':'Vendaje tobillo','Player Gloves':'Guantes','Colour':'Color de guantes','Gloves':'Guantes portero','Undershorts':'Calentadores','Shirttail':'Estilo de la camiseta','Sock Length':'Largo de las calcetas','Long-Sleeved Inners':'Playera interior manga larga','Drib. Hunching':'Encorvadura','Drib. Arm Move.':'Mov. de brazo','Run. Hunching':'Encorvadura','Run. Arm Move.':'Mov. de brazo','Corner Kicks':'Tiro de esquina','Free Kicks':'Tiro libre','Penalty Kick':'Penal','Celebration 1':'Celebración de goles 1','Celebration 2':'Celebración de goles 2'
};
I18N_MAPS.appearanceFields.en = {
  'Skin Colour':'Skin color','Head Length':'Head height','Head Width':'Head width','Head Depth':'Head depth','Face Height':'Face length','Face Size':'Face size','Upper Eyelid Type':'Upper eyelid type','Bottom Eyelid Type':'Lower eyelid type','Eye Height':'Eye height','Horizontal Eye Position':'Horizontal eye position','Iris Colour':'Iris color','Pupil Size':'Iris size','Upper Eyelid Ht. (Inner)':'Upper eyelid height (inner)','Upper Eyelid Wd. (Inner)':'Upper eyelid width (inner)','Upper Eyelid Ht. (Outer)':'Upper eyelid height (outer)','Upper Eyelid Wd. (Outer)':'Upper eyelid width (outer)','Inner Eye Height':'Inner eye height','Inner Eye Position':'Inner eye position','Eye Corner Height':'Outer eye height','Outer Eye Position':'Outer eye position','Bottom Eyelid Height':'Lower eyelid height','Eye Depth':'Eye depth','Forehead':'Forehead','Eyebrow Type':'Eyebrow style','Eyebrow Thickness':'Eyebrow thickness','Eyebrow Style':'Eyebrow type','Eyebrow Density':'Eyebrow density','Eyebrow Colour R':'Eyebrow color R','Eyebrow Colour G':'Eyebrow color G','Eyebrow Colour B':'Eyebrow color B','Inner Eyebrow Height':'Inner eyebrow height','Brow Width':'Brow width','Outer Edyebrow Height':'Outer eyebrow height','Temple Width':'Temple width','Eyebrow Depth':'Eyebrow depth','Nose Type':'Nose type','Laughter Lines':'Laughter lines','Nose Height':'Nose height','Nostril Width':'Nostril size','Nose Width':'Nose width','Nose Tip Depth':'Nose tip depth','Nose Depth':'Nose depth','Upper Lip Type':'Upper lip type','Lower Lip Type':'Lower lip type','Mouth Position':'Mouth position','Lip Size':'Lip size','Lip Width':'Lip width','Mouth Corner Height':'Mouth corner height','Mouth Depth':'Mouth depth','Facial Hair Type':'Facial hair type','Facial Hair Colour R':'Facial hair color R','Facial Hair Colour G':'Facial hair color G','Facial Hair Colour B':'Facial hair color B','Thickness':'Thickness','Cheek Type':'Cheek type','Neck Line Type':'Neck line type','Cheekbones':'Cheekbones','Chin Height':'Chin height','Chin Width':'Chin width','Jaw Height':'Jaw height','Jawline':'Jawline','Chin Depth':'Chin depth','Ear Length':'Ear length','Ear Width':'Ear width','Ear Angle':'Ear angle','Overall - Style':'Style','Overall - Length':'Length','Overall - Wave Level':'Wave level','Overall - Hair Variation':'Hair variation','Font - Style':'Style','Font - Parted':'Parting','Font - Hairline':'Hairline','Font - Forehead Width':'Forehead width','Side/Back - Style':'Style','Side/Back - Cropped':'Cropped','Hair Colour':'Hair color','Hair Colour R':'Hair color R','Hair Colour G':'Hair color G','Hair Colour B':'Hair color B','Accessories':'Accessories','Accessory Colour':'Accessory color','Height':'Height (cm)','Weight':'Weight (kg)','Neck Length':'Neck length','Neck Size':'Neck width','Shoulder Height':'Shoulder height','Shoulder Width':'Shoulder width','Chest Measurement':'Chest measurement','Waist Size':'Waist size','Arm Size':'Arm size','Thigh Size':'Thigh size','Calf Size':'Calf size','Leg Length':'Leg length','Arm Length':'Arm length','Boots':'Boots','Wrist taping':'Wrist tape','Wrist Tape Colou':'Wrist tape color','Ankle Taping':'Ankle tape','Player Gloves':'Gloves','Colour':'Glove color','Gloves':'Goalkeeper gloves','Undershorts':'Undershorts','Shirttail':'Shirt style','Sock Length':'Sock length','Long-Sleeved Inners':'Long-sleeved inner','Drib. Hunching':'Hunching','Drib. Arm Move.':'Arm movement','Run. Hunching':'Hunching','Run. Arm Move.':'Arm movement','Corner Kicks':'Corner kicks','Free Kicks':'Free kicks','Penalty Kick':'Penalty kick','Celebration 1':'Goal celebration 1','Celebration 2':'Goal celebration 2'
};
I18N_MAPS.appearanceFields.pt = {
  'Skin Colour':'Cor da pele','Head Length':'Altura da cabeça','Head Width':'Largura da cabeça','Head Depth':'Profundidade da cabeça','Face Height':'Comprimento do rosto','Face Size':'Tamanho do rosto','Upper Eyelid Type':'Tipo de pálpebra superior','Bottom Eyelid Type':'Tipo de pálpebra inferior','Eye Height':'Altura dos olhos','Horizontal Eye Position':'Posição horizontal dos olhos','Iris Colour':'Cor da íris','Pupil Size':'Tamanho da íris','Forehead':'Testa','Eyebrow Type':'Estilo de sobrancelha','Eyebrow Thickness':'Espessura da sobrancelha','Eyebrow Style':'Tipo de sobrancelha','Eyebrow Density':'Densidade da sobrancelha','Nose Type':'Tipo de nariz','Laughter Lines':'Linhas de expressão','Nose Height':'Altura do nariz','Nostril Width':'Tamanho das narinas','Nose Width':'Largura do nariz','Nose Tip Depth':'Profundidade da ponta do nariz','Nose Depth':'Profundidade do nariz','Upper Lip Type':'Tipo lábio sup.','Lower Lip Type':'Tipo lábio inf.','Mouth Position':'Posição da boca','Lip Size':'Tamanho dos lábios','Lip Width':'Largura dos lábios','Mouth Corner Height':'Altura dos cantos da boca','Mouth Depth':'Profundidade da boca','Facial Hair Type':'Tipo de pelo facial','Thickness':'Espessura','Cheek Type':'Tipo de bochecha','Neck Line Type':'Tipo de linha do pescoço','Cheekbones':'Maçãs do rosto','Chin Height':'Altura do queixo','Chin Width':'Largura do queixo','Jaw Height':'Altura da mandíbula','Jawline':'Linha da mandíbula','Chin Depth':'Profundidade do queixo','Ear Length':'Comprimento das orelhas','Ear Width':'Largura das orelhas','Ear Angle':'Ângulo da orelha','Overall - Style':'Estilo','Overall - Length':'Comprimento','Overall - Wave Level':'Ondulação','Overall - Hair Variation':'Variação do cabelo','Font - Style':'Estilo','Font - Parted':'Repartido','Font - Hairline':'Linha do cabelo','Font - Forehead Width':'Largura da testa','Side/Back - Style':'Estilo','Side/Back - Cropped':'Raspado','Hair Colour':'Cor do cabelo','Accessories':'Acessórios','Accessory Colour':'Cor do acessório','Height':'Altura (cm)','Weight':'Peso (kg)','Neck Length':'Comprimento do pescoço','Neck Size':'Largura do pescoço','Shoulder Height':'Altura dos ombros','Shoulder Width':'Largura dos ombros','Chest Measurement':'Medida do peito','Waist Size':'Tamanho da cintura','Arm Size':'Tamanho dos braços','Thigh Size':'Tamanho das coxas','Calf Size':'Tamanho das panturrilhas','Leg Length':'Comprimento das pernas','Arm Length':'Comprimento do braço','Boots':'Chuteiras','Wrist taping':'Fita no pulso','Wrist Tape Colou':'Cor da fita do pulso','Ankle Taping':'Fita no tornozelo','Player Gloves':'Luvas','Colour':'Cor das luvas','Gloves':'Luvas de goleiro','Undershorts':'Calção térmico','Shirttail':'Estilo da camisa','Sock Length':'Comprimento das meias','Long-Sleeved Inners':'Camisa interna manga longa','Drib. Hunching':'Postura curvada','Drib. Arm Move.':'Movimento dos braços','Run. Hunching':'Postura curvada','Run. Arm Move.':'Movimento dos braços','Corner Kicks':'Escanteios','Free Kicks':'Faltas','Penalty Kick':'Pênalti','Celebration 1':'Comemoração de gol 1','Celebration 2':'Comemoração de gol 2'
};
I18N_MAPS.appearanceFields.it = {
  'Skin Colour':'Colore pelle','Head Length':'Altezza testa','Head Width':'Larghezza testa','Head Depth':'Profondità testa','Face Height':'Lunghezza volto','Face Size':'Dimensione volto','Upper Eyelid Type':'Tipo palpebra superiore','Bottom Eyelid Type':'Tipo palpebra inferiore','Eye Height':'Altezza occhi','Horizontal Eye Position':'Posizione orizzontale occhi','Iris Colour':'Colore iride','Pupil Size':'Dimensione iride','Forehead':'Fronte','Eyebrow Type':'Stile sopracciglia','Eyebrow Thickness':'Spessore sopracciglia','Eyebrow Style':'Tipo sopracciglia','Eyebrow Density':'Densità sopracciglia','Nose Type':'Tipo naso','Laughter Lines':'Rughe di espressione','Nose Height':'Altezza naso','Nostril Width':'Dimensione narici','Nose Width':'Larghezza naso','Nose Tip Depth':'Profondità punta naso','Nose Depth':'Profondità naso','Upper Lip Type':'Tipo labbro sup.','Lower Lip Type':'Tipo labbro inf.','Mouth Position':'Posizione bocca','Lip Size':'Dimensione labbra','Lip Width':'Larghezza labbra','Mouth Corner Height':'Altezza angoli bocca','Mouth Depth':'Profondità bocca','Facial Hair Type':'Tipo barba/baffi','Thickness':'Spessore','Cheek Type':'Tipo guance','Neck Line Type':'Tipo linea collo','Cheekbones':'Zigomi','Chin Height':'Altezza mento','Chin Width':'Larghezza mento','Jaw Height':'Altezza mascella','Jawline':'Linea mascella','Chin Depth':'Profondità mento','Ear Length':'Lunghezza orecchie','Ear Width':'Larghezza orecchie','Ear Angle':'Angolo orecchio','Overall - Style':'Stile','Overall - Length':'Lunghezza','Overall - Wave Level':'Ondulazione','Overall - Hair Variation':'Variazione capelli','Font - Style':'Stile','Font - Parted':'Riga','Font - Hairline':'Attaccatura','Font - Forehead Width':'Larghezza fronte','Side/Back - Style':'Stile','Side/Back - Cropped':'Rasato','Hair Colour':'Colore capelli','Accessories':'Accessori','Accessory Colour':'Colore accessorio','Height':'Altezza (cm)','Weight':'Peso (kg)','Neck Length':'Lunghezza collo','Neck Size':'Larghezza collo','Shoulder Height':'Altezza spalle','Shoulder Width':'Larghezza spalle','Chest Measurement':'Misura torace','Waist Size':'Girovita','Arm Size':'Dimensione braccia','Thigh Size':'Dimensione cosce','Calf Size':'Dimensione polpacci','Leg Length':'Lunghezza gambe','Arm Length':'Lunghezza braccio','Boots':'Scarpini','Wrist taping':'Fasciatura polso','Wrist Tape Colou':'Colore fasciatura polso','Ankle Taping':'Fasciatura caviglia','Player Gloves':'Guanti','Colour':'Colore guanti','Gloves':'Guanti portiere','Undershorts':'Sottopantaloncini','Shirttail':'Stile maglia','Sock Length':'Lunghezza calzettoni','Long-Sleeved Inners':'Maglia interna manica lunga','Drib. Hunching':'Postura curva','Drib. Arm Move.':'Movimento braccia','Run. Hunching':'Postura curva','Run. Arm Move.':'Movimento braccia','Corner Kicks':'Calci d angolo','Free Kicks':'Punizioni','Penalty Kick':'Rigore','Celebration 1':'Esultanza gol 1','Celebration 2':'Esultanza gol 2'
};


Object.assign(I18N_MAPS.appearanceFields.pt, {
  'Upper Eyelid Ht. (Inner)':'Altura pálpebra sup. (int.)','Upper Eyelid Wd. (Inner)':'Largura pálpebra sup. (int.)','Upper Eyelid Ht. (Outer)':'Altura pálpebra sup. (ext.)','Upper Eyelid Wd. (Outer)':'Largura pálpebra sup. (ext.)','Inner Eye Height':'Altura interna dos olhos','Inner Eye Position':'Posição interna dos olhos','Eye Corner Height':'Altura externa dos olhos','Outer Eye Position':'Posição externa dos olhos','Bottom Eyelid Height':'Altura pálpebra inferior','Eye Depth':'Profundidade dos olhos','Eyebrow Colour R':'Cor sobrancelha R','Eyebrow Colour G':'Cor sobrancelha G','Eyebrow Colour B':'Cor sobrancelha B','Inner Eyebrow Height':'Altura interna sobrancelha','Brow Width':'Largura entre sobrancelhas','Outer Edyebrow Height':'Altura externa sobrancelha','Temple Width':'Largura da têmpora','Eyebrow Depth':'Profundidade da sobrancelha','Facial Hair Colour R':'Cor pelo facial R','Facial Hair Colour G':'Cor pelo facial G','Facial Hair Colour B':'Cor pelo facial B','Hair Colour R':'Cor cabelo R','Hair Colour G':'Cor cabelo G','Hair Colour B':'Cor cabelo B'
});
Object.assign(I18N_MAPS.appearanceFields.it, {
  'Upper Eyelid Ht. (Inner)':'Altezza palpebra sup. (int.)','Upper Eyelid Wd. (Inner)':'Larghezza palpebra sup. (int.)','Upper Eyelid Ht. (Outer)':'Altezza palpebra sup. (est.)','Upper Eyelid Wd. (Outer)':'Larghezza palpebra sup. (est.)','Inner Eye Height':'Altezza interna occhi','Inner Eye Position':'Posizione interna occhi','Eye Corner Height':'Altezza esterna occhi','Outer Eye Position':'Posizione esterna occhi','Bottom Eyelid Height':'Altezza palpebra inferiore','Eye Depth':'Profondità occhi','Eyebrow Colour R':'Colore sopracciglia R','Eyebrow Colour G':'Colore sopracciglia G','Eyebrow Colour B':'Colore sopracciglia B','Inner Eyebrow Height':'Altezza interna sopracciglia','Brow Width':'Larghezza tra sopracciglia','Outer Edyebrow Height':'Altezza esterna sopracciglia','Temple Width':'Larghezza tempia','Eyebrow Depth':'Profondità sopracciglia','Facial Hair Colour R':'Colore barba R','Facial Hair Colour G':'Colore barba G','Facial Hair Colour B':'Colore barba B','Hair Colour R':'Colore capelli R','Hair Colour G':'Colore capelli G','Hair Colour B':'Colore capelli B'
});

I18N_MAPS.tacticValues = {
  es: {
    'attackStyle.0': 'Contraataque',
    'attackStyle.1': 'Juego de posesión',
    'buildUp.0': 'Pase largo',
    'buildUp.1': 'Pase corto',
    'sideCenter.0': 'Por las bandas',
    'sideCenter.1': 'Centro',
    'centerSide.0': 'Centro',
    'centerSide.1': 'Por las bandas',
    'positioning.0': 'Mantener formación',
    'positioning.1': 'Flexible',
    'defenseStyle.0': 'Presión en la frontal',
    'defenseStyle.1': 'Defensa total',
    'pressuring.0': 'Agresivo',
    'pressuring.1': 'Conservador',
  },
  en: {
    'attackStyle.0': 'Counter attack',
    'attackStyle.1': 'Possession game',
    'buildUp.0': 'Long pass',
    'buildUp.1': 'Short pass',
    'sideCenter.0': 'Wide',
    'sideCenter.1': 'Center',
    'centerSide.0': 'Center',
    'centerSide.1': 'Wide',
    'positioning.0': 'Maintain formation',
    'positioning.1': 'Flexible',
    'defenseStyle.0': 'Frontline pressure',
    'defenseStyle.1': 'All-out defense',
    'pressuring.0': 'Aggressive',
    'pressuring.1': 'Conservative',
  },
  pt: {
    'attackStyle.0': 'Contra-ataque',
    'attackStyle.1': 'Jogo de posse',
    'buildUp.0': 'Passe longo',
    'buildUp.1': 'Passe curto',
    'sideCenter.0': 'Pelas laterais',
    'sideCenter.1': 'Centro',
    'centerSide.0': 'Centro',
    'centerSide.1': 'Pelas laterais',
    'positioning.0': 'Manter formação',
    'positioning.1': 'Flexível',
    'defenseStyle.0': 'Pressão na frente',
    'defenseStyle.1': 'Defesa total',
    'pressuring.0': 'Agressivo',
    'pressuring.1': 'Conservador',
  },
  it: {
    'attackStyle.0': 'Contropiede',
    'attackStyle.1': 'Possesso palla',
    'buildUp.0': 'Passaggio lungo',
    'buildUp.1': 'Passaggio corto',
    'sideCenter.0': 'Sulle fasce',
    'sideCenter.1': 'Centro',
    'centerSide.0': 'Centro',
    'centerSide.1': 'Sulle fasce',
    'positioning.0': 'Mantenere formazione',
    'positioning.1': 'Flessibile',
    'defenseStyle.0': 'Pressione alta',
    'defenseStyle.1': 'Difesa totale',
    'pressuring.0': 'Aggressivo',
    'pressuring.1': 'Conservativo',
  },
};

Object.assign(I18N_MESSAGES.es, {
  'dts.coach': 'Director Técnico', 'dts.viewTactics': 'Ver tácticas', 'dts.viewTactic': 'Ver táctica',
  'dts.viewCoach': 'Ver DT', 'dts.summary': 'Resumen', 'dts.tactics': 'Tácticas', 'dts.face': 'Cara PES',
  'dts.hair': 'Peinado', 'dts.career': 'Carrera', 'dts.context': 'Contexto LAQP', 'dts.birth': 'Nacimiento',
  'dts.realStatus': 'Situación actual', 'dts.preferredFormation': 'Formación habitual',
  'dts.faceAvailable': 'Cara PES', 'dts.hairAvailable': 'Peinado', 'dts.recentCareer': 'Trayectoria reciente',
  'dts.fullCareer': 'Ver carrera completa', 'dts.honors': 'Palmarés', 'dts.related': 'DTs relacionados',
  'dts.tacticsIntro': 'Contextos históricos y actuales creados por LAQP.', 'dts.facePes': 'Cara PES 2018',
  'dts.faceIntro': 'Preview y valores agrupados para copiar al editor.', 'dts.hairPes': 'Peinado PES 2018',
  'dts.hairIntro': 'Solo los valores correspondientes al pelo y accesorios.',
  'dts.careerIntro': 'Etapas como entrenador y otros cargos registrados.', 'dts.years': 'años',
  'dts.tacticsCount': 'tácticas', 'dts.available': 'Disponible', 'dts.noData': 'Sin datos'
});
Object.assign(I18N_MESSAGES.en, {
  'dts.coach': 'Head coach', 'dts.viewTactics': 'View tactics', 'dts.viewTactic': 'View tactic',
  'dts.viewCoach': 'View coach', 'dts.summary': 'Summary', 'dts.tactics': 'Tactics', 'dts.face': 'PES face',
  'dts.hair': 'Hairstyle', 'dts.career': 'Career', 'dts.context': 'LAQP context', 'dts.birth': 'Born',
  'dts.realStatus': 'Current status', 'dts.preferredFormation': 'Preferred formation',
  'dts.faceAvailable': 'PES face', 'dts.hairAvailable': 'Hairstyle', 'dts.recentCareer': 'Recent career',
  'dts.fullCareer': 'View full career', 'dts.honors': 'Honours', 'dts.related': 'Related coaches',
  'dts.tacticsIntro': 'Historic and current contexts created by LAQP.', 'dts.facePes': 'PES 2018 face',
  'dts.faceIntro': 'Preview and grouped values ready for the editor.', 'dts.hairPes': 'PES 2018 hairstyle',
  'dts.hairIntro': 'Only hair and accessory settings.', 'dts.careerIntro': 'Recorded coaching stages and other roles.',
  'dts.years': 'years', 'dts.tacticsCount': 'tactics', 'dts.available': 'Available', 'dts.noData': 'No data'
});
Object.assign(I18N_MESSAGES.pt, {
  'dts.coach': 'Treinador', 'dts.viewTactics': 'Ver táticas', 'dts.viewTactic': 'Ver tática',
  'dts.viewCoach': 'Ver treinador', 'dts.summary': 'Resumo', 'dts.tactics': 'Táticas', 'dts.face': 'Rosto PES',
  'dts.hair': 'Penteado', 'dts.career': 'Carreira', 'dts.context': 'Contexto LAQP', 'dts.birth': 'Nascimento',
  'dts.realStatus': 'Situação atual', 'dts.preferredFormation': 'Formação habitual',
  'dts.faceAvailable': 'Rosto PES', 'dts.hairAvailable': 'Penteado', 'dts.recentCareer': 'Carreira recente',
  'dts.fullCareer': 'Ver carreira completa', 'dts.honors': 'Títulos', 'dts.related': 'Treinadores relacionados',
  'dts.tacticsIntro': 'Contextos históricos e atuais criados pela LAQP.', 'dts.facePes': 'Rosto PES 2018',
  'dts.faceIntro': 'Preview e valores agrupados para copiar no editor.', 'dts.hairPes': 'Penteado PES 2018',
  'dts.hairIntro': 'Somente valores de cabelo e acessórios.', 'dts.careerIntro': 'Etapas como treinador e outros cargos registrados.',
  'dts.years': 'anos', 'dts.tacticsCount': 'táticas', 'dts.available': 'Disponível', 'dts.noData': 'Sem dados'
});
Object.assign(I18N_MESSAGES.it, {
  'dts.coach': 'Allenatore', 'dts.viewTactics': 'Vedi tattiche', 'dts.viewTactic': 'Vedi tattica',
  'dts.viewCoach': 'Vedi allenatore', 'dts.summary': 'Riepilogo', 'dts.tactics': 'Tattiche', 'dts.face': 'Volto PES',
  'dts.hair': 'Capelli', 'dts.career': 'Carriera', 'dts.context': 'Contesto LAQP', 'dts.birth': 'Nascita',
  'dts.realStatus': 'Situazione attuale', 'dts.preferredFormation': 'Modulo preferito',
  'dts.faceAvailable': 'Volto PES', 'dts.hairAvailable': 'Capelli', 'dts.recentCareer': 'Carriera recente',
  'dts.fullCareer': 'Vedi carriera completa', 'dts.honors': 'Palmarès', 'dts.related': 'Allenatori correlati',
  'dts.tacticsIntro': 'Contesti storici e attuali creati da LAQP.', 'dts.facePes': 'Volto PES 2018',
  'dts.faceIntro': 'Anteprima e valori raggruppati per l’editor.', 'dts.hairPes': 'Capelli PES 2018',
  'dts.hairIntro': 'Solo valori di capelli e accessori.', 'dts.careerIntro': 'Esperienze da allenatore e altri incarichi registrati.',
  'dts.years': 'anni', 'dts.tacticsCount': 'tattiche', 'dts.available': 'Disponibile', 'dts.noData': 'Nessun dato'
});

const DATABASE_UI_MESSAGES = {
  es: {
    'language.databaseLabel': 'Idioma de la Base de Datos',
    'common.years': 'años', 'common.of': 'de', 'common.noLeague': 'Sin liga',
    'common.player': 'Jugador', 'common.team': 'Equipo', 'common.stats': 'Estadísticas',
    'common.viewAll': 'Ver todos', 'common.compare': 'Comparar',
    'common.category': 'Categoría', 'common.results': 'Resultados', 'common.search': 'Búsqueda',
    'db.leagueKicker': 'Liga', 'db.teamKicker': 'Equipo', 'db.viewTeams': 'Ver equipos',
    'db.viewSquad': 'Ver plantel', 'db.updatedPlayers': '{count} jugadores actualizados con stats, medias, equipos y referencias de edición',
    'db.modernSquads': '{count} equipos con plantillas modernas', 'db.leaguesCompetitions': '{count} ligas y competiciones',
    'db.heroTitle': 'Base de datos de stats y caras para PES 2018', 'db.heroDesc': 'Jugadores, equipos, ligas, stats, medias, plantillas, caras/minifaces y referencias de edición para mantener PES 2018 actualizado con datos modernos.',
    'db.searchEverything': 'Buscar jugador, equipo o liga...', 'db.advancedSearch': 'Búsqueda avanzada',
    'db.featuredPlayers': 'Jugadores destacados', 'db.featuredTeams': 'Equipos destacados',
    'db.featuredLeagues': 'Ligas destacadas', 'db.masterLeagueFaces': 'Caras Liga Master',
    'db.viewSaved': 'Ver guardados', 'db.noFavoritesTitle': 'Sin favoritos guardados',
    'db.noFavoritesText': 'Marcá jugadores con la estrella para verlos acá.',
    'db.staticCount': 'Incluye {memberships} relaciones jugador-equipo, {teams} equipos y {leagues} ligas.',
    'minifaces.aria': 'Seleccionar estilo de minifaces', 'minifaces.label': 'Minifaces:',
    'minifaces.current': 'Actuales', 'minifaces.pes2018': 'PES 2018',
    'league.databaseLeague': 'Base de datos · Liga', 'league.clubs': 'clubes',
    'player.databaseProfile': 'PES 2018 · Ficha de jugador', 'player.summary': 'Resumen',
    'player.profilePes': 'Perfil PES', 'player.strengths': 'Fortalezas', 'player.pesData': 'Datos PES',
    'player.technicalData': 'Datos técnicos PES 2018', 'player.playingStyle': 'Estilo de juego',
    'player.form': 'Regularidad', 'player.weakFootUsage': 'Uso de pie malo',
    'player.weakFootAccuracy': 'Precisión de pie malo', 'player.injuryResistance': 'Resistencia a lesiones',
    'player.dominantFoot': 'Pie dominante', 'player.starter': 'Titular', 'player.notStarter': 'Fuera del XI inicial',
    'player.squadRank': '{rank}.º por media en el equipo', 'player.positionRank': '{rank}.º {position} por media',
    'player.squadContext': 'Contexto en el plantel', 'player.starterInitial': 'Titular en la formación inicial',
    'player.viewSquad': 'Ver plantel', 'player.viewFormation': 'Ver formación',
    'player.positionCompetition': 'Competencia por posición', 'player.comparePlayer': 'Comparar jugador',
    'player.playerB': 'Jugador B', 'player.faceAlt': 'Miniface de {name}',
    'player.appearanceAdvanced': 'Parámetros avanzados',
    'player.attributeRadar': 'Radar de atributos', 'player.backToTeam': 'Volver a {team}',
    'player.analysis': 'Análisis del jugador', 'player.analysisText': '{name} juega como {position} en {team}. Sus atributos más destacados son {strengths}.',
    'player.analysisRating': 'Con media {overall}, es una opción {impact} para su rol.',
    'player.highImpact': 'de alto impacto', 'player.interesting': 'interesante',
    'player.analysisYoung': 'Por edad, también puede leerse como una pieza de proyección.',
    'player.analysisExperienced': 'Por edad, encaja mejor como pieza de rendimiento inmediato.',
    'player.analysisStyle': 'Su estilo de juego registrado es {style}.',
    'player.openScouting': 'Abrir Scouting Master League', 'player.interpretRatings': 'Cómo interpretar medias',
    'player.explorePlayers': 'Explorar más jugadores',
    'player.similarNote': 'Perfiles cercanos en la base: {players}. Abrir esas fichas ayuda a comparar alternativas por media, posición y fortalezas.',
    'team.optionFile': 'PES 2018 · Option File', 'team.pesId': 'PES ID', 'team.players': '{count} jugadores',
    'team.average': 'Media', 'team.averageAge': 'Edad media', 'team.buildLineup': 'Crear alineación con este equipo',
    'team.coachTitle': 'Director Técnico', 'team.viewCoach': 'Ver ficha del DT →',
    'team.formation': 'Formación', 'team.startingEleven': 'Once inicial · Ataque hacia arriba',
    'team.formationState': 'Estado de la formación', 'team.pitchAria': 'Once inicial; ataque hacia arriba',
    'team.crestAlt': 'Escudo de {team}', 'team.rightRailAria': 'Roles, uniformes y rivales',
    'team.squadCaption': 'Plantilla de {team}',
    'team.roles': 'Roles', 'team.uniforms': 'Uniformes', 'team.rivals': 'Rivales',
    'team.homeKit': 'Local', 'team.awayKit': 'Visitante', 'team.thirdKit': 'Tercer kit',
    'team.fourthKit': 'Cuarto kit', 'team.goalkeeperKit': 'Arquero', 'team.kit': 'Kit',
    'team.shirt': 'Camiseta', 'team.shorts': 'Pantalón', 'team.socks': 'Medias',
    'team.searchSquad': 'Buscar en la plantilla', 'team.playerName': 'Nombre del jugador',
    'team.filterPosition': 'Filtrar por posición', 'team.noCsvPlayers': 'No hay jugadores disponibles en los CSV para esta plantilla.',
    'team.noMatches': 'No hay jugadores que coincidan con los filtros.', 'team.playersShown': '{count} de {total} jugadores',
    'team.attack': 'Ataque', 'team.defense': 'Defensa', 'team.zone': 'Zona',
    'team.supportDistance': 'Distancia de apoyo', 'team.advancedInstructions': 'Instrucciones avanzadas',
    'team.historicTactic': 'Ver táctica histórica · {season} →', 'team.fullTactic': 'Ver táctica completa →',
  },
  en: {
    'language.databaseLabel': 'Database language',
    'common.years': 'years', 'common.of': 'of', 'common.noLeague': 'No league',
    'common.player': 'Player', 'common.team': 'Team', 'common.stats': 'Statistics',
    'common.viewAll': 'View all', 'common.compare': 'Compare',
    'common.category': 'Category', 'common.results': 'Results', 'common.search': 'Search',
    'db.leagueKicker': 'League', 'db.teamKicker': 'Team', 'db.viewTeams': 'View teams',
    'db.viewSquad': 'View squad', 'db.updatedPlayers': '{count} updated players with stats, ratings, teams and editing references',
    'db.modernSquads': '{count} teams with updated squads', 'db.leaguesCompetitions': '{count} leagues and competitions',
    'db.heroTitle': 'PES 2018 stats and faces database', 'db.heroDesc': 'Players, teams, leagues, stats, ratings, squads, faces/minifaces and editing references to keep PES 2018 up to date with modern data.',
    'db.searchEverything': 'Search player, team or league...', 'db.advancedSearch': 'Advanced search',
    'db.featuredPlayers': 'Featured players', 'db.featuredTeams': 'Featured teams',
    'db.featuredLeagues': 'Featured leagues', 'db.masterLeagueFaces': 'Master League faces',
    'db.viewSaved': 'View saved', 'db.noFavoritesTitle': 'No saved favorites',
    'db.noFavoritesText': 'Star players to see them here.',
    'db.staticCount': 'Includes {memberships} player-team relationships, {teams} teams and {leagues} leagues.',
    'minifaces.aria': 'Select miniface style', 'minifaces.label': 'Minifaces:',
    'minifaces.current': 'Current', 'minifaces.pes2018': 'PES 2018',
    'league.databaseLeague': 'Database · League', 'league.clubs': 'clubs',
    'player.databaseProfile': 'PES 2018 · Player profile', 'player.summary': 'Overview',
    'player.profilePes': 'PES profile', 'player.strengths': 'Strengths', 'player.pesData': 'PES data',
    'player.technicalData': 'PES 2018 technical data', 'player.playingStyle': 'Playing style',
    'player.form': 'Form', 'player.weakFootUsage': 'Weak foot usage',
    'player.weakFootAccuracy': 'Weak foot accuracy', 'player.injuryResistance': 'Injury resistance',
    'player.dominantFoot': 'Dominant foot', 'player.starter': 'Starter', 'player.notStarter': 'Outside the starting XI',
    'player.squadRank': '{rank} by overall in the team', 'player.positionRank': '{rank} {position} by overall',
    'player.squadContext': 'Squad context', 'player.starterInitial': 'Starter in the initial formation',
    'player.viewSquad': 'View squad', 'player.viewFormation': 'View formation',
    'player.positionCompetition': 'Competition by position', 'player.comparePlayer': 'Compare player',
    'player.playerB': 'Player B', 'player.faceAlt': 'Miniface of {name}',
    'player.appearanceAdvanced': 'Advanced parameters',
    'player.attributeRadar': 'Attribute radar', 'player.backToTeam': 'Back to {team}',
    'player.analysis': 'Player analysis', 'player.analysisText': '{name} plays as {position} for {team}. The standout attributes are {strengths}.',
    'player.analysisRating': 'With an overall of {overall}, this is a {impact} option for the role.',
    'player.highImpact': 'high-impact', 'player.interesting': 'useful',
    'player.analysisYoung': 'At this age, the player can also be viewed as a development prospect.',
    'player.analysisExperienced': 'At this age, the player fits better as an immediate-impact option.',
    'player.analysisStyle': 'The registered playing style is {style}.',
    'player.openScouting': 'Open Scouting Master League', 'player.interpretRatings': 'How to read ratings',
    'player.explorePlayers': 'Explore more players',
    'player.similarNote': 'Similar profiles in the database: {players}. Open those profiles to compare overall, position and strengths.',
    'team.optionFile': 'PES 2018 · Option File', 'team.pesId': 'PES ID', 'team.players': '{count} players',
    'team.average': 'Overall', 'team.averageAge': 'Average age', 'team.buildLineup': 'Create a lineup with this team',
    'team.coachTitle': 'Head coach', 'team.viewCoach': 'View coach profile →',
    'team.formation': 'Formation', 'team.startingEleven': 'Starting XI · Attacking upward',
    'team.formationState': 'Formation state', 'team.pitchAria': 'Starting XI; attacking upward',
    'team.crestAlt': '{team} crest', 'team.rightRailAria': 'Roles, kits and rivals',
    'team.squadCaption': '{team} squad',
    'team.roles': 'Roles', 'team.uniforms': 'Kits', 'team.rivals': 'Rivals',
    'team.homeKit': 'Home', 'team.awayKit': 'Away', 'team.thirdKit': 'Third kit',
    'team.fourthKit': 'Fourth kit', 'team.goalkeeperKit': 'Goalkeeper', 'team.kit': 'Kit',
    'team.shirt': 'Shirt', 'team.shorts': 'Shorts', 'team.socks': 'Socks',
    'team.searchSquad': 'Search squad', 'team.playerName': 'Player name',
    'team.filterPosition': 'Filter by position', 'team.noCsvPlayers': 'No players are available in the CSV files for this squad.',
    'team.noMatches': 'No players match the selected filters.', 'team.playersShown': '{count} of {total} players',
    'team.attack': 'Attack', 'team.defense': 'Defense', 'team.zone': 'Area',
    'team.supportDistance': 'Support range', 'team.advancedInstructions': 'Advanced instructions',
    'team.historicTactic': 'View historical tactic · {season} →', 'team.fullTactic': 'View full tactic →',
  },
  pt: {
    'language.databaseLabel': 'Idioma do banco de dados',
    'common.years': 'anos', 'common.of': 'de', 'common.noLeague': 'Sem liga',
    'common.player': 'Jogador', 'common.team': 'Time', 'common.stats': 'Estatísticas',
    'common.viewAll': 'Ver todos', 'common.compare': 'Comparar',
    'common.category': 'Categoria', 'common.results': 'Resultados', 'common.search': 'Busca',
    'db.leagueKicker': 'Liga', 'db.teamKicker': 'Time', 'db.viewTeams': 'Ver times',
    'db.viewSquad': 'Ver elenco', 'db.updatedPlayers': '{count} jogadores atualizados com stats, médias, times e referências de edição',
    'db.modernSquads': '{count} times com elencos atualizados', 'db.leaguesCompetitions': '{count} ligas e competições',
    'db.heroTitle': 'Banco de dados de stats e faces para PES 2018', 'db.heroDesc': 'Jogadores, times, ligas, stats, médias, elencos, faces/minifaces e referências de edição para manter o PES 2018 atualizado com dados modernos.',
    'db.searchEverything': 'Buscar jogador, time ou liga...', 'db.advancedSearch': 'Busca avançada',
    'db.featuredPlayers': 'Jogadores em destaque', 'db.featuredTeams': 'Times em destaque',
    'db.featuredLeagues': 'Ligas em destaque', 'db.masterLeagueFaces': 'Rostos da Master League',
    'db.viewSaved': 'Ver salvos', 'db.noFavoritesTitle': 'Nenhum favorito salvo',
    'db.noFavoritesText': 'Marque jogadores com a estrela para vê-los aqui.',
    'db.staticCount': 'Inclui {memberships} relações jogador-time, {teams} times e {leagues} ligas.',
    'minifaces.aria': 'Selecionar estilo de minifaces', 'minifaces.label': 'Minifaces:',
    'minifaces.current': 'Atuais', 'minifaces.pes2018': 'PES 2018',
    'league.databaseLeague': 'Banco de dados · Liga', 'league.clubs': 'clubes',
    'player.databaseProfile': 'PES 2018 · Ficha do jogador', 'player.summary': 'Resumo',
    'player.profilePes': 'Perfil PES', 'player.strengths': 'Pontos fortes', 'player.pesData': 'Dados PES',
    'player.technicalData': 'Dados técnicos PES 2018', 'player.playingStyle': 'Estilo de jogo',
    'player.form': 'Condição física', 'player.weakFootUsage': 'Pior pé (frequência)',
    'player.weakFootAccuracy': 'Pior pé (precisão)', 'player.injuryResistance': 'Resistência à lesão',
    'player.dominantFoot': 'Pé dominante', 'player.starter': 'Titular', 'player.notStarter': 'Fora do time inicial',
    'player.squadRank': '{rank}.º por média no time', 'player.positionRank': '{rank}.º {position} por média',
    'player.squadContext': 'Contexto no elenco', 'player.starterInitial': 'Titular na formação inicial',
    'player.viewSquad': 'Ver elenco', 'player.viewFormation': 'Ver formação',
    'player.positionCompetition': 'Concorrência por posição', 'player.comparePlayer': 'Comparar jogador',
    'player.playerB': 'Jogador B', 'player.faceAlt': 'Miniface de {name}',
    'player.appearanceAdvanced': 'Parâmetros avançados',
    'player.attributeRadar': 'Radar de atributos', 'player.backToTeam': 'Voltar para {team}',
    'player.analysis': 'Análise do jogador', 'player.analysisText': '{name} joga como {position} no {team}. Seus atributos de destaque são {strengths}.',
    'player.analysisRating': 'Com média {overall}, é uma opção {impact} para a função.',
    'player.highImpact': 'de alto impacto', 'player.interesting': 'interessante',
    'player.analysisYoung': 'Pela idade, também pode ser visto como uma peça de projeção.',
    'player.analysisExperienced': 'Pela idade, encaixa melhor como opção de rendimento imediato.',
    'player.analysisStyle': 'Seu estilo de jogo registrado é {style}.',
    'player.openScouting': 'Abrir Scouting Master League', 'player.interpretRatings': 'Como interpretar médias',
    'player.explorePlayers': 'Explorar mais jogadores',
    'player.similarNote': 'Perfis próximos no banco: {players}. Abra essas fichas para comparar média, posição e pontos fortes.',
    'team.optionFile': 'PES 2018 · Option File', 'team.pesId': 'PES ID', 'team.players': '{count} jogadores',
    'team.average': 'Média', 'team.averageAge': 'Idade média', 'team.buildLineup': 'Criar escalação com este time',
    'team.coachTitle': 'Técnico', 'team.viewCoach': 'Ver ficha do técnico →',
    'team.formation': 'Formação', 'team.startingEleven': 'Time inicial · Ataque para cima',
    'team.formationState': 'Estado da formação', 'team.pitchAria': 'Time inicial; ataque para cima',
    'team.crestAlt': 'Escudo do {team}', 'team.rightRailAria': 'Funções, uniformes e rivais',
    'team.squadCaption': 'Elenco do {team}',
    'team.roles': 'Funções', 'team.uniforms': 'Uniformes', 'team.rivals': 'Rivais',
    'team.homeKit': 'Casa', 'team.awayKit': 'Fora', 'team.thirdKit': 'Terceiro uniforme',
    'team.fourthKit': 'Quarto uniforme', 'team.goalkeeperKit': 'Goleiro', 'team.kit': 'Uniforme',
    'team.shirt': 'Camisa', 'team.shorts': 'Calção', 'team.socks': 'Meias',
    'team.searchSquad': 'Buscar no elenco', 'team.playerName': 'Nome do jogador',
    'team.filterPosition': 'Filtrar por posição', 'team.noCsvPlayers': 'Não há jogadores disponíveis nos CSV para este elenco.',
    'team.noMatches': 'Nenhum jogador corresponde aos filtros.', 'team.playersShown': '{count} de {total} jogadores',
    'team.attack': 'Ataque', 'team.defense': 'Defesa', 'team.zone': 'Zona',
    'team.supportDistance': 'Distância de apoio', 'team.advancedInstructions': 'Instruções avançadas',
    'team.historicTactic': 'Ver tática histórica · {season} →', 'team.fullTactic': 'Ver tática completa →',
  },
  it: {
    'language.databaseLabel': 'Lingua del database',
    'common.years': 'anni', 'common.of': 'di', 'common.noLeague': 'Senza campionato',
    'common.player': 'Giocatore', 'common.team': 'Squadra', 'common.stats': 'Statistiche',
    'common.viewAll': 'Vedi tutti', 'common.compare': 'Confronta',
    'common.category': 'Categoria', 'common.results': 'Risultati', 'common.search': 'Ricerca',
    'db.leagueKicker': 'Campionato', 'db.teamKicker': 'Squadra', 'db.viewTeams': 'Vedi squadre',
    'db.viewSquad': 'Vedi rosa', 'db.updatedPlayers': '{count} giocatori aggiornati con statistiche, valutazioni, squadre e riferimenti di modifica',
    'db.modernSquads': '{count} squadre con rose aggiornate', 'db.leaguesCompetitions': '{count} campionati e competizioni',
    'db.heroTitle': 'Database di statistiche e volti per PES 2018', 'db.heroDesc': 'Giocatori, squadre, campionati, statistiche, valutazioni, rose, volti/miniface e riferimenti di modifica per mantenere PES 2018 aggiornato con dati moderni.',
    'db.searchEverything': 'Cerca giocatore, squadra o campionato...', 'db.advancedSearch': 'Ricerca avanzata',
    'db.featuredPlayers': 'Giocatori in evidenza', 'db.featuredTeams': 'Squadre in evidenza',
    'db.featuredLeagues': 'Campionati in evidenza', 'db.masterLeagueFaces': 'Volti Campionato Master',
    'db.viewSaved': 'Vedi salvati', 'db.noFavoritesTitle': 'Nessun preferito salvato',
    'db.noFavoritesText': 'Contrassegna i giocatori con la stella per vederli qui.',
    'db.staticCount': 'Include {memberships} relazioni giocatore-squadra, {teams} squadre e {leagues} campionati.',
    'minifaces.aria': 'Seleziona stile miniface', 'minifaces.label': 'Miniface:',
    'minifaces.current': 'Attuali', 'minifaces.pes2018': 'PES 2018',
    'league.databaseLeague': 'Database · Campionato', 'league.clubs': 'club',
    'player.databaseProfile': 'PES 2018 · Scheda giocatore', 'player.summary': 'Riepilogo',
    'player.profilePes': 'Profilo PES', 'player.strengths': 'Punti di forza', 'player.pesData': 'Dati PES',
    'player.technicalData': 'Dati tecnici PES 2018', 'player.playingStyle': 'Stile di gioco',
    'player.form': 'Forma', 'player.weakFootUsage': 'Freq. piede debole',
    'player.weakFootAccuracy': 'Prec. piede debole', 'player.injuryResistance': 'Resistenza infortuni',
    'player.dominantFoot': 'Piede dominante', 'player.starter': 'Titolare', 'player.notStarter': 'Fuori dagli undici iniziali',
    'player.squadRank': '{rank}.º per valutazione nella squadra', 'player.positionRank': '{rank}.º {position} per valutazione',
    'player.squadContext': 'Contesto nella rosa', 'player.starterInitial': 'Titolare nella formazione iniziale',
    'player.viewSquad': 'Vedi rosa', 'player.viewFormation': 'Vedi formazione',
    'player.positionCompetition': 'Concorrenza per posizione', 'player.comparePlayer': 'Confronta giocatore',
    'player.playerB': 'Giocatore B', 'player.faceAlt': 'Miniface di {name}',
    'player.appearanceAdvanced': 'Parametri avanzati',
    'player.attributeRadar': 'Radar attributi', 'player.backToTeam': 'Torna a {team}',
    'player.analysis': 'Analisi del giocatore', 'player.analysisText': '{name} gioca come {position} nel {team}. I suoi attributi migliori sono {strengths}.',
    'player.analysisRating': 'Con una valutazione di {overall}, è un’opzione {impact} per il ruolo.',
    'player.highImpact': 'ad alto impatto', 'player.interesting': 'interessante',
    'player.analysisYoung': 'Per età, può essere considerato anche un prospetto in crescita.',
    'player.analysisExperienced': 'Per età, si adatta meglio come opzione di rendimento immediato.',
    'player.analysisStyle': 'Lo stile di gioco registrato è {style}.',
    'player.openScouting': 'Apri Scouting Master League', 'player.interpretRatings': 'Come leggere le valutazioni',
    'player.explorePlayers': 'Esplora altri giocatori',
    'player.similarNote': 'Profili simili nel database: {players}. Apri le schede per confrontare valutazione, posizione e punti di forza.',
    'team.optionFile': 'PES 2018 · Option File', 'team.pesId': 'PES ID', 'team.players': '{count} giocatori',
    'team.average': 'Valutazione', 'team.averageAge': 'Età media', 'team.buildLineup': 'Crea una formazione con questa squadra',
    'team.coachTitle': 'Allenatore', 'team.viewCoach': 'Vedi scheda allenatore →',
    'team.formation': 'Formazione', 'team.startingEleven': 'Undici iniziale · Attacco verso l’alto',
    'team.formationState': 'Stato della formazione', 'team.pitchAria': 'Undici iniziale; attacco verso l’alto',
    'team.crestAlt': 'Stemma del {team}', 'team.rightRailAria': 'Ruoli, divise e rivali',
    'team.squadCaption': 'Rosa del {team}',
    'team.roles': 'Ruoli', 'team.uniforms': 'Divise', 'team.rivals': 'Rivali',
    'team.homeKit': 'Casa', 'team.awayKit': 'Trasferta', 'team.thirdKit': 'Terza divisa',
    'team.fourthKit': 'Quarta divisa', 'team.goalkeeperKit': 'Portiere', 'team.kit': 'Divisa',
    'team.shirt': 'Maglia', 'team.shorts': 'Pantaloncini', 'team.socks': 'Calzettoni',
    'team.searchSquad': 'Cerca nella rosa', 'team.playerName': 'Nome del giocatore',
    'team.filterPosition': 'Filtra per posizione', 'team.noCsvPlayers': 'Nessun giocatore disponibile nei CSV per questa rosa.',
    'team.noMatches': 'Nessun giocatore corrisponde ai filtri.', 'team.playersShown': '{count} di {total} giocatori',
    'team.attack': 'Attacco', 'team.defense': 'Difesa', 'team.zone': 'Zona',
    'team.supportDistance': 'Distanza di supporto', 'team.advancedInstructions': 'Istruzioni avanzate',
    'team.historicTactic': 'Vedi tattica storica · {season} →', 'team.fullTactic': 'Vedi tattica completa →',
  },
};

Object.entries(DATABASE_UI_MESSAGES).forEach(([lang, messages]) => {
  I18N_MESSAGES[lang] = Object.assign(I18N_MESSAGES[lang] || {}, messages);
});

Object.entries({
  es: { 'player.faceStatus.edited': 'Cara editada por LAqP', 'player.faceStatus.unmarked': 'Cara no marcada como editada', 'player.faceStatus.unavailable': 'Registro de edición de cara no disponible', 'player.faceStatusHelp': 'Autoría de la cara dentro de PES 2018. Es independiente de la miniface y de las caras originales del juego.' },
  en: { 'player.faceStatus.edited': 'Face edited by LAqP', 'player.faceStatus.unmarked': 'Face not marked as edited', 'player.faceStatus.unavailable': 'Face editing record unavailable', 'player.faceStatusHelp': 'Authorship of the in-game PES 2018 face. Independent of the miniface and original game faces.' },
  pt: { 'player.faceStatus.edited': 'Rosto editado por LAqP', 'player.faceStatus.unmarked': 'Rosto não marcado como editado', 'player.faceStatus.unavailable': 'Registro de edição do rosto indisponível', 'player.faceStatusHelp': 'Autoria do rosto dentro do PES 2018. Independente da miniface e dos rostos originais do jogo.' },
  it: { 'player.faceStatus.edited': 'Volto modificato da LAqP', 'player.faceStatus.unmarked': 'Volto non contrassegnato come modificato', 'player.faceStatus.unavailable': 'Registro delle modifiche al volto non disponibile', 'player.faceStatusHelp': 'Autore del volto in PES 2018. Indipendente dalla miniface e dai volti originali del gioco.' },
}).forEach(([lang, messages]) => Object.assign(I18N_MESSAGES[lang], messages));

Object.entries({ es: 'Escaneado en PES 2018', en: 'Scanned in PES 2018', pt: 'Escaneado no PES 2018', it: 'Scansionato in PES 2018' })
  .forEach(([lang, label]) => { I18N_MESSAGES[lang]['player.faceStatus.scanned'] = label; });

Object.entries({
  es: ['Cara LAqP', 'Full caras LAqP', 'Todas las caras editadas por LAqP o escaneadas en PES 2018', 'Caras editadas por LAqP'],
  en: ['LAqP face', 'Full LAqP faces', 'All faces edited by LAqP or scanned in PES 2018', 'Faces edited by LAqP'],
  pt: ['Rosto LAqP', 'Todos os rostos LAqP', 'Todos os rostos editados por LAqP ou escaneados no PES 2018', 'Rostos editados por LAqP'],
  it: ['Volto LAqP', 'Tutti i volti LAqP', 'Tutti i volti modificati da LAqP o scansionati in PES 2018', 'Volti modificati da LAqP'],
}).forEach(([lang, labels]) => ['faces.edited', 'faces.full', 'faces.fullHelp', 'filters.faceEdited'].forEach((key, i) => { I18N_MESSAGES[lang][key] = labels[i]; }));

Object.entries({ es: 'Mostrar carteles de caras', en: 'Show face badges', pt: 'Mostrar indicadores de rostos', it: 'Mostra indicatori dei volti' })
  .forEach(([lang, label]) => { I18N_MESSAGES[lang]['faces.showBadges'] = label; });

// Face origin (player page status and listing icons). Same five cases as the generator.
Object.entries({
  es: ['Cara editada manualmente por LAqP', 'Cara generada automáticamente con el programa de LAqP', 'Cara original escaneada en PES 2018', 'Cara copiada de otro jugador', 'Apariencia sin modificaciones', 'Sin ícono: apariencia sin modificaciones', 'Referencias de los íconos de caras', 'Mostrar origen de las caras'],
  en: ['Face edited manually by LAqP', 'Face generated automatically with the LAqP program', 'Original face scanned in PES 2018', 'Face copied from another player', 'Unmodified appearance', 'No icon: unmodified appearance', 'Face icon legend', 'Show face origin'],
  pt: ['Rosto editado manualmente por LAqP', 'Rosto gerado automaticamente com o programa da LAqP', 'Rosto original escaneado no PES 2018', 'Rosto copiado de outro jogador', 'Aparência sem modificações', 'Sem ícone: aparência sem modificações', 'Legenda dos ícones de rostos', 'Mostrar origem dos rostos'],
  it: ['Volto modificato manualmente da LAqP', 'Volto generato automaticamente con il programma di LAqP', 'Volto originale scansionato in PES 2018', 'Volto copiato da un altro giocatore', 'Aspetto senza modifiche', 'Nessuna icona: aspetto senza modifiche', 'Legenda delle icone dei volti', "Mostra l'origine dei volti"],
}).forEach(([lang, labels]) => ['player.faceStatus.edited', 'player.faceStatus.generated', 'player.faceStatus.scanned', 'player.faceStatus.copied', 'player.faceStatus.none', 'faces.legendNone', 'faces.legendTitle', 'faces.showBadges'].forEach((key, i) => { I18N_MESSAGES[lang][key] = labels[i]; }));

const PES2018_OFFICIAL = window.PES2018_OFFICIAL_I18N || {};
I18N_MAPS.advancedTactics = {
  es: { '1':'Pegados a la banda','2':'Falso nueve','3':'Laterales interiores','4':'Laterales ofensivos','5':'Rotación de banda','6':'Tiki-taka','7':'Centros al área','8':'Defensivo','9':'Falso extremo','10':'Acumular jugadores en el área','11':'Línea defensiva retrasada','12':'Presión tras pérdida','13':'Marcaje estrecho','14':'Delantero liberado','15':'Extremos defensivos' },
  en: { '1':'Hug the Touchline','2':'False No. 9','3':'False Full Backs','4':'Attacking Full Backs','5':'Wing Rotation','6':'Tiki-Taka','7':'Centring Targets','8':'Defensive','9':'False Winger','10':'Swarm the Box','11':'Deep Defensive Line','12':'Gegenpress','13':'Tight Marking','14':'Counter Target','15':'Defensive Wingers' },
  pt: { '1':'Abraçar a lateral','2':'Falso 9','3':'Laterais invertidos','4':'Laterais ofensivos','5':'Rotação pelas pontas','6':'Tiki-taka','7':'Alvos de cruzamento','8':'Defensivo','9':'Ponta falso','10':'Povoar a área','11':'Linha defensiva recuada','12':'Pressão pós-perda','13':'Marcação cerrada','14':'Alvo de contra-ataque','15':'Pontas defensivos' },
  it: { '1':'Ampiezza sulle fasce','2':'Falso nove','3':'Terzini interni','4':'Terzini offensivi','5':'Rotazione sulle fasce','6':'Tiki-taka','7':'Obiettivi sui cross','8':'Difensivo','9':'Falsa ala','10':'Affollare l’area','11':'Linea difensiva bassa','12':'Gegenpressing','13':'Marcatura stretta','14':'Obiettivo contropiede','15':'Ali difensive' },
};
Object.entries(PES2018_OFFICIAL.messages || {}).forEach(([lang, messages]) => {
  I18N_MESSAGES[lang] = Object.assign(I18N_MESSAGES[lang] || {}, messages);
});
Object.entries(PES2018_OFFICIAL.maps || {}).forEach(([group, languages]) => {
  I18N_MAPS[group] = I18N_MAPS[group] || {};
  Object.entries(languages || {}).forEach(([lang, values]) => {
    if (Array.isArray(values)) I18N_MAPS[group][lang] = values;
    else I18N_MAPS[group][lang] = Object.assign(I18N_MAPS[group][lang] || {}, values);
  });
});
// El TXT de nombres españoles de la Database es la fuente de verdad para ES.
// Se aplica después del diccionario oficial para no alterar EN/PT/IT.
const SPANISH_OVERRIDES = PES2018_OFFICIAL.spanishOverrides || {};
Object.entries(SPANISH_OVERRIDES).forEach(([group, values]) => {
  if (!values || (typeof values !== 'object')) return;
  I18N_MAPS[group] = I18N_MAPS[group] || {};
  if (Array.isArray(values)) I18N_MAPS[group].es = values;
  else I18N_MAPS[group].es = Object.assign(I18N_MAPS[group].es || {}, values);
});
// Correcciones sobre el diccionario del editor: un estilo mal traducido y etiquetas que la fuente árabe no trae.
I18N_MAPS.tacticValues.pt['attackStyle.1'] = 'Jogo de posse';
I18N_MAPS.appearanceFields.ar = Object.assign({
  'Eyebrow Colour R': 'لون الحاجب R', 'Eyebrow Colour G': 'لون الحاجب G', 'Eyebrow Colour B': 'لون الحاجب B',
  'Facial Hair Colour R': 'لون اللحية R', 'Facial Hair Colour G': 'لون اللحية G', 'Facial Hair Colour B': 'لون اللحية B',
  'Hair Colour R': 'لون الشعر R', 'Hair Colour G': 'لون الشعر G', 'Hair Colour B': 'لون الشعر B',
  'Height': 'الطول (سم)', 'Weight': 'الوزن (كغ)', 'Gloves': 'قفازات الحارس',
  'Drib. Hunching': 'انحناء الظهر', 'Drib. Arm Move.': 'حركة الذراعين', 'Run. Hunching': 'انحناء الظهر', 'Run. Arm Move.': 'حركة الذراعين',
}, I18N_MAPS.appearanceFields.ar);
// Algunas definiciones de apariencia usan ahora el texto exacto del TXT
// español como clave estable. Conservamos sus equivalentes en los otros
// idiomas para que el cambio de idioma no deje etiquetas sin traducir.
const APPEARANCE_ENUM_ALIASES = {
  'Color uniforme': { en: 'Kit color', pt: 'Cor do uniforme', it: 'Colore kit' },
  'Verano: No/Invierno: No': { en: 'O: No / I: No', pt: 'V: Não / I: Não', it: 'E: No / I: No' },
  'Verano: No/Invierno: Largo': { en: 'O: No / I: Long', pt: 'V: Não / I: Longo', it: 'E: No / I: Lungo' },
  'Verano: Corto/Invierno: Corto': { en: 'O: Short / I: Short', pt: 'V: Curto / I: Curto', it: 'E: Corto / I: Corto' },
  'Verano: Corto/Invierno: Largo': { en: 'O: Short / I: Long', pt: 'V: Curto / I: Longo', it: 'E: Corto / I: Lungo' },
  'Playera int. manga larga': { en: 'Long-sleeved inner shirt', pt: 'Camisa interna manga longa', it: 'Maglia interna manica lunga' },
  'cuello tortuga': { en: 'Turtleneck', pt: 'Gola alta', it: 'Collo alto' },
};
Object.entries(APPEARANCE_ENUM_ALIASES).forEach(([spanish, translations]) => {
  Object.entries(translations).forEach(([lang, value]) => {
    I18N_MAPS.appearanceEnums = I18N_MAPS.appearanceEnums || {};
    I18N_MAPS.appearanceEnums[lang] = I18N_MAPS.appearanceEnums[lang] || {};
    I18N_MAPS.appearanceEnums[lang][spanish] = value;
  });
});


Object.entries({es:'Fichaje',en:'Transfer',pt:'Contratação',it:'Acquisto',ar:'تعاقد'}).forEach(([lang,value])=>{I18N_MESSAGES[lang] ||= {};I18N_MESSAGES[lang]['builder.transfer']=value;});
// Shared localization for the lineup presentations.
Object.entries({
  "es": {
    "classic": "Clásica",
    "tactical": "Táctica",
    "draft": "Draft",
    "viewLabel": "Vista de la cancha",
    "classicHelp": "PES 2018 clásico: minifaces sobre el césped",
    "tacticalHelp": "Pizarra cenital sin fotografías",
    "draftHelp": "Cancha en perspectiva y cartas originales",
    "heading": "Creador de alineaciones de fútbol",
    "intro": "Creá tu alineación de PES 2018 con los jugadores de la Base de Datos LAqP. Elegí una formación, mové jugadores y sumá fichajes; guardá, compartí o exportá el mismo equipo en tres estilos de cancha.",
    "pitch": "Cancha. Ataque hacia arriba",
    "empty": "Libre",
    "searchPlayer": "Buscar jugador",
    "custom": "Personalizada",
    "attack": "Ataque",
    "middle": "Medio",
    "defense": "Defensa",
    "left": "Banda izquierda",
    "leftInside": "Interior izquierdo",
    "center": "Centro",
    "rightInside": "Interior derecho",
    "right": "Banda derecha"
  },
  "en": {
    "classic": "Classic",
    "tactical": "Tactical",
    "draft": "Draft",
    "viewLabel": "Pitch view",
    "classicHelp": "Classic PES 2018: player faces on the grass",
    "tacticalHelp": "Overhead tactical board without photos",
    "draftHelp": "Original cards on a perspective pitch",
    "heading": "Football lineup builder",
    "intro": "Build your PES 2018 lineup with players from the LAqP Database. Choose a formation, move players and add transfers; save, share or export the same team in three pitch styles.",
    "pitch": "Pitch. Attacking upwards",
    "empty": "Empty",
    "searchPlayer": "Search players",
    "custom": "Custom",
    "attack": "Attack",
    "middle": "Midfield",
    "defense": "Defense",
    "left": "Left wing",
    "leftInside": "Left half-space",
    "center": "Centre",
    "rightInside": "Right half-space",
    "right": "Right wing"
  },
  "pt": {
    "classic": "Clássica",
    "tactical": "Tática",
    "draft": "Draft",
    "viewLabel": "Visualização do campo",
    "classicHelp": "PES 2018 clássico: rostos sobre o gramado",
    "tacticalHelp": "Prancheta vista de cima, sem fotos",
    "draftHelp": "Cartas originais e campo em perspectiva",
    "heading": "Criador de escalação de futebol",
    "intro": "Monte sua escalação de PES 2018 com jogadores da Base de Dados LAqP. Escolha uma formação, mova jogadores e contrate reforços; salve, compartilhe ou exporte o mesmo time em três estilos de campo.",
    "pitch": "Campo. Ataque para cima",
    "empty": "Livre",
    "searchPlayer": "Buscar jogador",
    "custom": "Personalizada",
    "attack": "Ataque",
    "middle": "Meio",
    "defense": "Defesa",
    "left": "Ala esquerda",
    "leftInside": "Interior esquerdo",
    "center": "Centro",
    "rightInside": "Interior direito",
    "right": "Ala direita"
  },
  "it": {
    "classic": "Classica",
    "tactical": "Tattica",
    "draft": "Draft",
    "viewLabel": "Vista del campo",
    "classicHelp": "PES 2018 classico: volti sul prato",
    "tacticalHelp": "Lavagna dall’alto senza fotografie",
    "draftHelp": "Carte originali e campo in prospettiva",
    "heading": "Creatore di formazioni di calcio",
    "intro": "Crea la tua formazione di PES 2018 con i giocatori del Database LAqP. Scegli uno schema, sposta i giocatori e aggiungi acquisti; salva, condividi o esporta la stessa squadra con tre stili di campo.",
    "pitch": "Campo. Attacco verso l’alto",
    "empty": "Libero",
    "searchPlayer": "Cerca giocatore",
    "custom": "Personalizzata",
    "attack": "Attacco",
    "middle": "Centrocampo",
    "defense": "Difesa",
    "left": "Fascia sinistra",
    "leftInside": "Interno sinistro",
    "center": "Centro",
    "rightInside": "Interno destro",
    "right": "Fascia destra"
  },
  "ar": {
    "classic": "كلاسيكية",
    "tactical": "تكتيكية",
    "draft": "درافت",
    "viewLabel": "طريقة عرض الملعب",
    "classicHelp": "PES 2018 الكلاسيكي: وجوه اللاعبين فوق العشب",
    "tacticalHelp": "لوحة تكتيكية من الأعلى بدون صور",
    "draftHelp": "البطاقات الأصلية وملعب بمنظور مائل",
    "heading": "صانع تشكيلة كرة القدم",
    "intro": "أنشئ تشكيلتك في PES 2018 باستخدام لاعبي قاعدة بيانات LAqP. اختر خطة وحرك اللاعبين وأضف تعاقدات، ثم احفظ الفريق نفسه أو شاركه أو صدّره بثلاثة أنماط للملعب.",
    "pitch": "الملعب. الهجوم إلى الأعلى",
    "empty": "متاح",
    "searchPlayer": "البحث عن لاعب",
    "custom": "مخصصة",
    "attack": "الهجوم",
    "middle": "الوسط",
    "defense": "الدفاع",
    "left": "الجناح الأيسر",
    "leftInside": "العمق الأيسر",
    "center": "المنتصف",
    "rightInside": "العمق الأيمن",
    "right": "الجناح الأيمن"
  }
}).forEach(([lang,messages]) => {
  I18N_MESSAGES[lang] ||= {};
  Object.entries(messages).forEach(([key,value]) => { I18N_MESSAGES[lang]['builder.'+key] = value; });
});
I18N_MAPS.positions.ar = {GK:"ح م",CB:"ق د",LB:"ظ أ",RB:"ظ ي",DMF:"و د",CMF:"و م",LMF:"و أ",RMF:"و ي",AMF:"و ه",LWF:"ج أ",RWF:"ج ي",SS:"م ث",CF:"ر ح"};
I18N_MAPS.positionNames.ar = {GK:"حارس مرمى",CB:"قلب دفاع",LB:"ظهير أيسر",RB:"ظهير أيمن",DMF:"وسط دفاعي",CMF:"وسط مركزي",LMF:"وسط أيسر",RMF:"وسط أيمن",AMF:"وسط هجومي",LWF:"جناح أيسر",RWF:"جناح أيمن",SS:"مهاجم ثانٍ",CF:"رأس حربة"};

function i18nNormalizeLang(lang) {
  const base = String(lang || '').toLowerCase().split('-')[0];
  return I18N_LANGUAGES[base] ? base : I18N_DEFAULT_LANG;
}

function getStoredLanguage() {
  try {
    const stored = localStorage.getItem(I18N_STORAGE_KEY);
    const legacy = localStorage.getItem(I18N_LEGACY_STORAGE_KEY);
    return i18nNormalizeLang(stored || legacy || I18N_DEFAULT_LANG);
  } catch {
    return I18N_DEFAULT_LANG;
  }
}

function i18nPageSupportsTranslations() {
  const parts = window.location.pathname
    .split('/')
    .filter(Boolean)
    .map(part => part.toLowerCase());
  const first = parts[0] || '';
  const file = (parts[parts.length - 1] || 'index.html').toLowerCase();
  if (laqpIsLocalizedSectionPath()) return true;
  if (['player', 'team', 'league'].includes(first)) return true;
  if (['database.html', 'player.html', 'team.html', 'league.html'].includes(file)) return true;
  return first === 'database' && ['players', 'teams', 'leagues'].includes(parts[1] || '');
}

function getActiveLanguage() {
  if (laqpIsLocalizedSectionPath()) return laqpPathLanguage();
  return i18nPageSupportsTranslations() ? getStoredLanguage() : I18N_DEFAULT_LANG;
}

function setLanguage(lang) {
  const next = i18nNormalizeLang(lang);
  try {
    localStorage.setItem(I18N_STORAGE_KEY, next);
  } catch {}
  if (laqpIsLocalizedSectionPath()) {
    // Cada idioma tiene su propia URL: se va a la página equivalente, nunca al inicio.
    if (next !== laqpPathLanguage()) window.location.assign(laqpLocalizedPath(next) + window.location.search + window.location.hash);
    return;
  }
  // Pages with a live editor can localize in place after the shared preference
  // is saved. Other pages keep their existing reload behavior.
  const change = new CustomEvent('laqp:language-change', { detail: { language: next }, cancelable: true });
  if (!window.dispatchEvent(change)) return;
  window.location.reload();
}

function getCurrentLanguage() {
  return getActiveLanguage();
}

function t(key, params = {}) {
  const lang = getCurrentLanguage();
  const raw = (I18N_MESSAGES[lang] && I18N_MESSAGES[lang][key])
    || (I18N_MESSAGES.es && I18N_MESSAGES.es[key])
    || '';
  return Object.entries(params).reduce((text, [name, value]) => {
    return text.replaceAll(`{${name}}`, String(value));
  }, raw);
}

function i18nMap(group) {
  const lang = getCurrentLanguage();
  const maps = I18N_MAPS[group] || {};
  return maps[lang] || maps.es || {};
}

function i18nLookup(group, key, fallback = '') {
  const lang = getCurrentLanguage();
  const maps = I18N_MAPS[group] || {};
  return (maps[lang] && maps[lang][key]) || (maps.es && maps.es[key]) || fallback || key;
}

function i18nPairs(group) {
  const lang = getCurrentLanguage();
  const maps = I18N_MAPS[group] || {};
  return maps[lang] || maps.es || [];
}

function applyI18nToDocument(root = document) {
  if (document.documentElement.dataset.spiderLanguage || document.documentElement.dataset.pageLanguage) return;
  document.documentElement.lang = getActiveLanguage();
  document.documentElement.dir = getActiveLanguage() === 'ar' ? 'rtl' : 'ltr';
  root.querySelectorAll('[data-i18n]').forEach(el => {
    let params = {};
    try { params = JSON.parse(el.dataset.i18nParams || '{}'); } catch {}
    el.textContent = t(el.dataset.i18n, params);
  });
  root.querySelectorAll('[data-i18n-map][data-i18n-key]').forEach(el => {
    el.textContent = i18nLookup(el.dataset.i18nMap, el.dataset.i18nKey, el.textContent);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
  });
  root.querySelectorAll('[data-i18n-title]').forEach(el => {
    el.setAttribute('title', t(el.dataset.i18nTitle));
  });
  root.querySelectorAll('[data-i18n-alt]').forEach(el => {
    let params = {};
    try { params = JSON.parse(el.dataset.i18nParams || '{}'); } catch {}
    el.setAttribute('alt', t(el.dataset.i18nAlt, params));
  });
  root.querySelectorAll('[data-i18n-aria-label]').forEach(el => {
    el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
  });
}

function detectedBrowserLanguage() {
  const localized = laqpIsLocalizedSectionPath();
  const candidates = [navigator.language, ...(navigator.languages || [])]
    .map(lang => String(lang || '').toLowerCase().split('-')[0])
    .filter(lang => localized ? LAQP_URL_LANGUAGES.includes(lang) : I18N_SUPPORTED_PROMPT_LANGS.has(lang));
  return candidates[0] || '';
}

const LAQP_LANGUAGE_PROMPT = {
  es: ['Esta página está disponible en español', '¿Querés verla en español?', 'Ver en español', 'Seguir en {language}'],
  en: ['This page is available in English', 'Do you want to read it in English?', 'Switch to English', 'Stay in {language}'],
  pt: ['Esta página está disponível em português', 'Quer vê-la em português?', 'Ver em português', 'Continuar em {language}'],
  it: ['Questa pagina è disponibile in italiano', 'Vuoi vederla in italiano?', 'Passa all’italiano', 'Resta in {language}'],
  ar: ['هذه الصفحة متاحة بالعربية', 'هل تريد عرضها بالعربية؟', 'عرض بالعربية', 'البقاء على {language}'],
};

function renderLanguagePrompt() {
  if (!i18nPageSupportsTranslations()) return;
  const detected = detectedBrowserLanguage();
  if (!detected || getCurrentLanguage() === detected) return;
  try {
    // Quien ya eligió el idioma de esta URL no vuelve a recibir la sugerencia.
    if (laqpIsLocalizedSectionPath() && localStorage.getItem(I18N_STORAGE_KEY) === getCurrentLanguage()) return;
    if (localStorage.getItem(`${I18N_PROMPT_KEY}:${detected}`)) return;
  } catch {}
  const existing = document.querySelector('.language-prompt');
  if (existing) existing.remove();

  const prompt = document.createElement('div');
  prompt.className = 'language-prompt';
  const localized = laqpIsLocalizedSectionPath();
  const current = I18N_LANGUAGES[getCurrentLanguage()]?.native || '';
  // En páginas con URL propia el aviso habla en el idioma del navegador, que es el que entiende quien lo lee.
  const own = localized && LAQP_LANGUAGE_PROMPT[detected];
  const title = own ? own[0] : t('language.promptTitle');
  const body = own ? own[1] : t('language.promptBody', { language: I18N_LANGUAGES[detected].native });
  const accept = own ? own[2] : t('language.promptAccept');
  const decline = own ? own[3].replace('{language}', current) : t('language.promptDecline');
  prompt.setAttribute('role', 'dialog');
  prompt.setAttribute('lang', own ? detected : getCurrentLanguage());
  prompt.setAttribute('dir', (own ? detected : getCurrentLanguage()) === 'ar' ? 'rtl' : 'ltr');
  prompt.setAttribute('data-no-i18n', '');
  prompt.setAttribute('aria-label', title);
  prompt.innerHTML = `
    <div class="language-prompt-title">${title}</div>
    <div class="language-prompt-body">${body}</div>
    <div class="language-prompt-actions">
      <button type="button" class="language-prompt-accept">${accept}</button>
      <button type="button" class="language-prompt-decline">${decline}</button>
    </div>`;
  document.body.appendChild(prompt);

  prompt.querySelector('.language-prompt-accept').addEventListener('click', () => {
    try {
      localStorage.setItem(`${I18N_PROMPT_KEY}:${detected}`, 'accepted');
    } catch {}
    setLanguage(detected);
  });
  prompt.querySelector('.language-prompt-decline').addEventListener('click', () => {
    try {
      localStorage.setItem(`${I18N_PROMPT_KEY}:${detected}`, 'declined');
    } catch {}
    prompt.remove();
  });
}

window.I18N_LANGUAGES = I18N_LANGUAGES;
window.getCurrentLanguage = getCurrentLanguage;
window.setLanguage = setLanguage;
window.i18nPageSupportsTranslations = i18nPageSupportsTranslations;
window.t = t;
window.i18nMap = i18nMap;
window.i18nLookup = i18nLookup;
window.i18nPairs = i18nPairs;
window.applyI18nToDocument = applyI18nToDocument;
window.renderLanguagePrompt = renderLanguagePrompt;
window.laqpPathLanguage = laqpPathLanguage;
window.laqpLocalizedPath = laqpLocalizedPath;
window.laqpIsLocalizedSectionPath = laqpIsLocalizedSectionPath;







