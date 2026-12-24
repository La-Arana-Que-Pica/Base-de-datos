"""Spider Patch · centro estático multilingüe (/spider-patch/ y /{en,pt,it,ar}/spider-patch/).

Genera, desde publicado.json (o la copia de trabajo en vista previa) y catalogo.json:
portada, páginas de edición, fichas por plataforma, kits, Face Packs, soundtracks,
redirecciones de las rutas históricas (downloads.html, option-files, download y
soundtracks), el sitemap de la sección y robots.txt. Los borradores (soundtracks privados) solo se generan en la vista previa privada del gestor.
"""
import copy
import json
import re
import xml.etree.ElementTree as ET
from html import escape
from pathlib import Path
from urllib.parse import quote, urlsplit, parse_qs

from multilingual import localized, complete
from model import ContentError
from rutas import vestir
from spider_patch_launch import LaunchPage, LAUNCH_VERSION, launch_for

SITE = 'https://laqp.website'
LANGS = ['es', 'en', 'pt', 'it', 'ar']
NAMES = {'es': 'Español', 'en': 'English', 'pt': 'Português', 'it': 'Italiano', 'ar': 'العربية'}
LOCALES = {'es': 'es_AR', 'en': 'en_US', 'pt': 'pt_BR', 'it': 'it_IT', 'ar': 'ar_AR'}
CSS_VERSION = '20261223'
PACK_VERSION = '20261223'
CATALOG = Path(__file__).parents[1] / 'Recursos/Spider-Patch/catalogo.json'
ILLUSTRATION = '/assets/images/spider-patch/ilustraciones/'
OG = '/assets/images/spider-patch/og/'
SEP = '\u3000/\u3000'


def e(value):
    return escape(str(value or ''), quote=True)


# ── Textos de interfaz (microcopy aprobado en español y sus traducciones) ──
UI = {
    'es': {
        'toc': 'En esta publicación', 'toc_included': 'Qué incluye', 'toc_download': 'Descargas', 'toc_install': 'Instalación',
        'downloads': 'Descargas', 'main_package': 'Paquete principal', 'optional': 'Opcional', 'required': 'Obligatorio',
        'fp_note': 'Necesitás las {n} partes solo si querés instalar las caras. Instalá el parche primero.',
        'fp_note_one': 'Solo si querés instalar las caras. Instalá el parche primero.', 'fp_page': '{t} · ficha e instalación →',
        'fixes': 'Correcciones y archivos complementarios',
        'group_news': 'Plantillas y novedades', 'group_leagues': 'Ligas y selecciones',
        'library': 'Biblioteca musical', 'filters': 'Filtrar por categoría', 'filter_all': 'Todo',
        'fam_tematicos': 'Rock argentino', 'fam_spider-patch': 'Spider Patch', 'fam_clasicos': 'Videojuegos',
        'view_release': 'Ver publicación', 'jump_download': 'Ir a la descarga', 'col_track': 'Canción', 'col_artist': 'Artista',
        'important': 'Información importante',
        'silent_head': 'El soundtrack contiene las {n} canciones originales de {t} y {s} pistas silenciosas.',
        'silent_body': 'Estas pistas duran aproximadamente un segundo y fueron incorporadas para cumplir con el mínimo de 12 pistas requerido. Si preferís que no aparezcan, podés desactivarlas desde la configuración musical de PES 2018.',
        'spotify_sr': 'Playlist de {t} en Spotify',
        'skip': 'Saltar al contenido', 'details': 'Detalles del paquete', 'kind_addon': 'Complemento opcional', 'kind_update': 'Actualización', 'kind_complete': 'Descarga completa', 'mirror': 'Enlace alternativo', 'translation_pending': 'Traducción pendiente. Mostramos el contenido original en español.', 'home': 'Inicio de LAqP', 'menu': 'Menú principal', 'language': 'Idioma',
        'hub_lead': 'Elegí tu plataforma para descargar la última versión.',
        'pc_button': 'PC · Patch', 'ps_button': 'PS4 y PS5 · Option File', 'platforms': 'Elegí tu plataforma',
        'whats_in': 'Qué incluye {v} →', 'more': 'Más para PES 2018', 'explore': 'Explorar',
        'fp_small': 'Edición de jugadores', 'fp_text': 'Caras para PES 2018 en PC',
        'st_small': 'Música personalizada', 'st_text': 'Para PES 2018, con o sin Spider Patch',
        'previous': 'Versiones anteriores', 'history': 'Historial', 'kits': 'Kits',
        'archive_label': '{title}, temporada {season}', 'archive_controls': 'Desplazar el historial',
        'prev': 'Anterior', 'next': 'Siguiente',
        'watch_tutorial': 'Ver el tutorial', 'all_versions': 'Todas las versiones →',
        'competitions': 'Competiciones de {v}', 'pc_addon': 'Complemento para PC', 'fp_separate': 'Descarga independiente',
        'fp_for': 'Para Spider Patch {v} de PC',
        'h1_pc': 'Patch para PC', 'h1_ps': 'Option File para PS4 y PS5',
        'lead_pc': 'PES 2018 para PC · Hacé una copia de seguridad antes de instalar.',
        'lead_ps': 'PES 2018 de PS4, también en PS5. Prepará una memoria USB y una copia de seguridad.',
        'lead_kits': 'Para PES 2018 en {platforms}. Revisá la compatibilidad con tu base antes de instalar.',
        'see_content': 'Ver contenido de {v} →', 'viewing_old': 'Estás viendo {season} {v}.', 'current': 'Ver edición actual →',
        'download': 'Descarga', 'parts_needed': '{provider} · {n} partes necesarias', 'single_file': '{provider} · Archivo único',
        'part': 'Parte {n}', 'download_one': 'Descargar', 'new_tab': 'se abre en una pestaña nueva',
        'password': 'Contraseña para descomprimir:', 'copy': 'Copiar contraseña', 'copied': 'Copiada',
        'copy_error': 'No se pudo copiar. Seleccioná la contraseña y copiala manualmente.',
        'requires': 'Requiere', 'install': 'Cómo instalar', 'tutorial_from': 'Tutorial desde {time}',
        'youtube': 'Abrir en YouTube ↗', 'video_title': 'Tutorial de instalación de {title}',
        'leagues': 'Ligas y competiciones', 'included': 'Qué incluye', 'also_pc': 'También para PC',
        'fp_link': '{t} · descarga aparte →', 'community': 'Comunidad', 'comments': 'Comentarios',
        'comments_off': 'Los comentarios no están disponibles en este momento.',
        'comments_js': 'Activá JavaScript para leer y publicar comentarios.', 'comments_label': 'Comentarios de esta publicación',
        'fp_kicker': 'PES 2018' + SEP + 'PC', 'fp_lead': 'Encontrá el paquete de caras que corresponde a tu versión de Spider Patch.',
        'fp_patch': 'Ver el parche de PC →', 'fp_available': 'Ediciones disponibles', 'fp_card': 'PC' + SEP + 'Spider Patch {v}',
        'fp_view': 'Ver {t}', 'private': 'Vista privada',
        'fpd_lead': 'Requiere Spider Patch {v} instalado. Las caras se descargan por separado.',
        'fpd_get': 'Conseguir Spider Patch {v} →', 'installation': 'Instalación', 'fp_catalog': 'Catálogo de caras →',
        'st_kicker': 'Selecciones de LAqP', 'st_h1': 'Soundtracks',
        'st_lead': 'Cambiá la música de PES 2018 sin tener que instalar Spider Patch.',
        'songs_n': '{n} canciones', 'st_view': 'Ver canciones y descarga', 'st_preparing': 'En preparación · vista privada',
        'draft': 'Borrador', 'know_sp': 'Conocer Spider Patch →',
        'rock_lead': 'Para PES 2018. No requiere Spider Patch.', 'download_cpk': 'Descargar CPK', 'songs': 'Canciones',
        'search_open': 'Buscar en la lista', 'search_label': 'Buscar canción o artista', 'search_clear': 'Limpiar',
        'search_count': '{n} de {total} canciones', 'search_none': 'No hay canciones que coincidan.',
        'other_st': 'Otros soundtracks', 'see_catalog': 'Ver catálogo →',
        'moved': 'Esta página se mudó', 'moved_link': 'Ir a la nueva página',
        'silent_track': 'Pista silenciosa · no es una canción', 'pes2013_warn': '8 canciones originales + 4 pistas silenciosas',
        'pes2013_note': 'Cada silencio dura aproximadamente un segundo. Son necesarios para alcanzar el mínimo técnico de 12 pistas. Solo hay 8 canciones.',
        'draft_note': 'Arte provisional · Sin descarga',
        'months': ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
    },
    'en': {
        'toc': 'On this page', 'toc_included': "What's included", 'toc_download': 'Downloads', 'toc_install': 'Installation',
        'downloads': 'Downloads', 'main_package': 'Main package', 'optional': 'Optional', 'required': 'Required',
        'fp_note': 'All {n} parts are needed only if you want to install the faces. Install the patch first.',
        'fp_note_one': 'Only if you want to install the faces. Install the patch first.', 'fp_page': '{t} · details and installation →',
        'fixes': 'Fixes and extra files',
        'group_news': 'Squads and updates', 'group_leagues': 'Leagues and national teams',
        'library': 'Music library', 'filters': 'Filter by category', 'filter_all': 'All',
        'fam_tematicos': 'Argentine rock', 'fam_spider-patch': 'Spider Patch', 'fam_clasicos': 'Video games',
        'view_release': 'View release', 'jump_download': 'Go to download', 'col_track': 'Track', 'col_artist': 'Artist',
        'important': 'Important information',
        'silent_head': 'The soundtrack contains the {n} original {t} songs and {s} silent tracks.',
        'silent_body': 'These tracks last about one second and were added to meet the required minimum of 12 tracks. If you prefer not to hear them, you can disable them in the PES 2018 music settings.',
        'spotify_sr': '{t} playlist on Spotify',
        'skip': 'Skip to content', 'details': 'Package details', 'kind_addon': 'Optional add-on', 'kind_update': 'Update', 'kind_complete': 'Full download', 'mirror': 'Alternative link', 'translation_pending': 'Translation pending. Showing the original Spanish content.', 'home': 'LAqP home', 'menu': 'Main menu', 'language': 'Language',
        'hub_lead': 'Choose your platform to download the latest release.',
        'pc_button': 'PC · Patch', 'ps_button': 'PS4 & PS5 · Option File', 'platforms': 'Choose your platform',
        'whats_in': "What's in {v} →", 'more': 'More for PES 2018', 'explore': 'Explore',
        'fp_small': 'Player editing', 'fp_text': 'Faces for PES 2018 on PC',
        'st_small': 'Custom music', 'st_text': 'For PES 2018, with or without Spider Patch',
        'previous': 'Previous releases', 'history': 'History', 'kits': 'Kits',
        'archive_label': '{title}, season {season}', 'archive_controls': 'Scroll the history',
        'prev': 'Previous', 'next': 'Next',
        'watch_tutorial': 'Watch the tutorial', 'all_versions': 'All releases →',
        'competitions': '{v} competitions', 'pc_addon': 'PC add-on', 'fp_separate': 'Separate download',
        'fp_for': 'For Spider Patch {v} on PC',
        'h1_pc': 'PC Patch', 'h1_ps': 'PS4 & PS5 Option File',
        'lead_pc': 'PES 2018 for PC · Make a backup before installing.',
        'lead_ps': 'PES 2018 for PS4, also on PS5. Prepare a USB drive and a backup.',
        'lead_kits': 'For PES 2018 on {platforms}. Check compatibility with your base before installing.',
        'see_content': "See what's in {v} →", 'viewing_old': 'You are viewing {season} {v}.', 'current': 'See the current release →',
        'download': 'Download', 'parts_needed': '{provider} · {n} required parts', 'single_file': '{provider} · Single file',
        'part': 'Part {n}', 'download_one': 'Download', 'new_tab': 'opens in a new tab',
        'password': 'Password to extract:', 'copy': 'Copy password', 'copied': 'Copied',
        'copy_error': 'Could not copy. Select the password and copy it manually.',
        'requires': 'Requires', 'install': 'How to install', 'tutorial_from': 'Tutorial from {time}',
        'youtube': 'Open on YouTube ↗', 'video_title': '{title} installation tutorial',
        'leagues': 'Leagues and competitions', 'included': "What's included", 'also_pc': 'Also for PC',
        'fp_link': '{t} · separate download →', 'community': 'Community', 'comments': 'Comments',
        'comments_off': 'Comments are not available right now.',
        'comments_js': 'Enable JavaScript to read and post comments.', 'comments_label': 'Comments on this release',
        'fp_kicker': 'PES 2018' + SEP + 'PC', 'fp_lead': 'Find the face pack that matches your Spider Patch release.',
        'fp_patch': 'See the PC patch →', 'fp_available': 'Available editions', 'fp_card': 'PC' + SEP + 'Spider Patch {v}',
        'fp_view': 'View {t}', 'private': 'Private preview',
        'fpd_lead': 'Requires Spider Patch {v} installed. The faces are downloaded separately.',
        'fpd_get': 'Get Spider Patch {v} →', 'installation': 'Installation', 'fp_catalog': 'Face pack catalog →',
        'st_kicker': 'LAqP selections', 'st_h1': 'Soundtracks',
        'st_lead': 'Change the music of PES 2018 without installing Spider Patch.',
        'songs_n': '{n} songs', 'st_view': 'See songs and download', 'st_preparing': 'In preparation · private preview',
        'draft': 'Draft', 'know_sp': 'Discover Spider Patch →',
        'rock_lead': 'For PES 2018. No Spider Patch required.', 'download_cpk': 'Download CPK', 'songs': 'Songs',
        'search_open': 'Search the list', 'search_label': 'Search song or artist', 'search_clear': 'Clear',
        'search_count': '{n} of {total} songs', 'search_none': 'No songs match.',
        'other_st': 'Other soundtracks', 'see_catalog': 'See catalog →',
        'moved': 'This page has moved', 'moved_link': 'Go to the new page',
        'silent_track': 'Silent track · not a song', 'pes2013_warn': '8 original songs + 4 silent tracks',
        'pes2013_note': 'Each silence lasts about one second. They are needed to reach the technical minimum of 12 tracks. There are only 8 songs.',
        'draft_note': 'Provisional artwork · No download',
        'months': ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    },
    'pt': {
        'toc': 'Nesta publicação', 'toc_included': 'O que inclui', 'toc_download': 'Downloads', 'toc_install': 'Instalação',
        'downloads': 'Downloads', 'main_package': 'Pacote principal', 'optional': 'Opcional', 'required': 'Obrigatório',
        'fp_note': 'As {n} partes são necessárias apenas se você quiser instalar as faces. Instale o patch primeiro.',
        'fp_note_one': 'Apenas se você quiser instalar as faces. Instale o patch primeiro.', 'fp_page': '{t} · página e instalação →',
        'fixes': 'Correções e arquivos complementares',
        'group_news': 'Elencos e novidades', 'group_leagues': 'Ligas e seleções',
        'library': 'Biblioteca musical', 'filters': 'Filtrar por categoria', 'filter_all': 'Tudo',
        'fam_tematicos': 'Rock argentino', 'fam_spider-patch': 'Spider Patch', 'fam_clasicos': 'Jogos',
        'view_release': 'Ver publicação', 'jump_download': 'Ir ao download', 'col_track': 'Música', 'col_artist': 'Artista',
        'important': 'Informação importante',
        'silent_head': 'A trilha sonora contém as {n} músicas originais do {t} e {s} faixas silenciosas.',
        'silent_body': 'Essas faixas duram cerca de um segundo e foram incluídas para atingir o mínimo exigido de 12 faixas. Se preferir que não apareçam, você pode desativá-las nas configurações de música do PES 2018.',
        'spotify_sr': 'Playlist de {t} no Spotify',
        'skip': 'Pular para o conteúdo', 'details': 'Detalhes do pacote', 'kind_addon': 'Complemento opcional', 'kind_update': 'Atualização', 'kind_complete': 'Download completo', 'mirror': 'Link alternativo', 'translation_pending': 'Tradução pendente. Exibindo o conteúdo original em espanhol.', 'home': 'Início do LAqP', 'menu': 'Menu principal', 'language': 'Idioma',
        'hub_lead': 'Escolha sua plataforma para baixar a versão mais recente.',
        'pc_button': 'PC · Patch', 'ps_button': 'PS4 e PS5 · Option File', 'platforms': 'Escolha sua plataforma',
        'whats_in': 'O que inclui a {v} →', 'more': 'Mais para PES 2018', 'explore': 'Explorar',
        'fp_small': 'Edição de jogadores', 'fp_text': 'Faces para PES 2018 no PC',
        'st_small': 'Música personalizada', 'st_text': 'Para PES 2018, com ou sem Spider Patch',
        'previous': 'Versões anteriores', 'history': 'Histórico', 'kits': 'Kits',
        'archive_label': '{title}, temporada {season}', 'archive_controls': 'Rolar o histórico',
        'prev': 'Anterior', 'next': 'Próximo',
        'watch_tutorial': 'Ver o tutorial', 'all_versions': 'Todas as versões →',
        'competitions': 'Competições da {v}', 'pc_addon': 'Complemento para PC', 'fp_separate': 'Download independente',
        'fp_for': 'Para o Spider Patch {v} de PC',
        'h1_pc': 'Patch para PC', 'h1_ps': 'Option File para PS4 e PS5',
        'lead_pc': 'PES 2018 para PC · Faça um backup antes de instalar.',
        'lead_ps': 'PES 2018 de PS4, também no PS5. Prepare um pendrive e um backup.',
        'lead_kits': 'Para PES 2018 em {platforms}. Confira a compatibilidade com sua base antes de instalar.',
        'see_content': 'Ver conteúdo da {v} →', 'viewing_old': 'Você está vendo {season} {v}.', 'current': 'Ver a edição atual →',
        'download': 'Download', 'parts_needed': '{provider} · {n} partes necessárias', 'single_file': '{provider} · Arquivo único',
        'part': 'Parte {n}', 'download_one': 'Baixar', 'new_tab': 'abre em uma nova aba',
        'password': 'Senha para descompactar:', 'copy': 'Copiar senha', 'copied': 'Copiada',
        'copy_error': 'Não foi possível copiar. Selecione a senha e copie manualmente.',
        'requires': 'Requer', 'install': 'Como instalar', 'tutorial_from': 'Tutorial a partir de {time}',
        'youtube': 'Abrir no YouTube ↗', 'video_title': 'Tutorial de instalação de {title}',
        'leagues': 'Ligas e competições', 'included': 'O que inclui', 'also_pc': 'Também para PC',
        'fp_link': '{t} · download separado →', 'community': 'Comunidade', 'comments': 'Comentários',
        'comments_off': 'Os comentários não estão disponíveis no momento.',
        'comments_js': 'Ative o JavaScript para ler e publicar comentários.', 'comments_label': 'Comentários desta publicação',
        'fp_kicker': 'PES 2018' + SEP + 'PC', 'fp_lead': 'Encontre o pacote de faces que corresponde à sua versão do Spider Patch.',
        'fp_patch': 'Ver o patch de PC →', 'fp_available': 'Edições disponíveis', 'fp_card': 'PC' + SEP + 'Spider Patch {v}',
        'fp_view': 'Ver {t}', 'private': 'Prévia privada',
        'fpd_lead': 'Requer o Spider Patch {v} instalado. As faces são baixadas separadamente.',
        'fpd_get': 'Obter o Spider Patch {v} →', 'installation': 'Instalação', 'fp_catalog': 'Catálogo de faces →',
        'st_kicker': 'Seleções do LAqP', 'st_h1': 'Soundtracks',
        'st_lead': 'Mude a música do PES 2018 sem precisar instalar o Spider Patch.',
        'songs_n': '{n} músicas', 'st_view': 'Ver músicas e download', 'st_preparing': 'Em preparação · prévia privada',
        'draft': 'Rascunho', 'know_sp': 'Conhecer o Spider Patch →',
        'rock_lead': 'Para PES 2018. Não requer Spider Patch.', 'download_cpk': 'Baixar CPK', 'songs': 'Músicas',
        'search_open': 'Buscar na lista', 'search_label': 'Buscar música ou artista', 'search_clear': 'Limpar',
        'search_count': '{n} de {total} músicas', 'search_none': 'Nenhuma música corresponde.',
        'other_st': 'Outras trilhas sonoras', 'see_catalog': 'Ver catálogo →',
        'moved': 'Esta página mudou de endereço', 'moved_link': 'Ir para a nova página',
        'silent_track': 'Faixa silenciosa · não é uma música', 'pes2013_warn': '8 músicas originais + 4 faixas silenciosas',
        'pes2013_note': 'Cada silêncio dura aproximadamente um segundo. Eles são necessários para atingir o mínimo técnico de 12 faixas. Há apenas 8 músicas.',
        'draft_note': 'Arte provisória · Sem download',
        'months': ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
    },
    'it': {
        'toc': 'In questa pagina', 'toc_included': 'Cosa include', 'toc_download': 'Download', 'toc_install': 'Installazione',
        'downloads': 'Download', 'main_package': 'Pacchetto principale', 'optional': 'Facoltativo', 'required': 'Obbligatorio',
        'fp_note': 'Le {n} parti servono solo se vuoi installare i volti. Installa prima la patch.',
        'fp_note_one': 'Solo se vuoi installare i volti. Installa prima la patch.', 'fp_page': '{t} · scheda e installazione →',
        'fixes': 'Correzioni e file aggiuntivi',
        'group_news': 'Rose e novità', 'group_leagues': 'Campionati e nazionali',
        'library': 'Libreria musicale', 'filters': 'Filtra per categoria', 'filter_all': 'Tutto',
        'fam_tematicos': 'Rock argentino', 'fam_spider-patch': 'Spider Patch', 'fam_clasicos': 'Videogiochi',
        'view_release': 'Apri pagina', 'jump_download': 'Vai al download', 'col_track': 'Brano', 'col_artist': 'Artista',
        'important': 'Informazioni importanti',
        'silent_head': 'La colonna sonora contiene gli {n} brani originali di {t} e {s} tracce silenziose.',
        'silent_body': 'Queste tracce durano circa un secondo e sono state aggiunte per raggiungere il minimo richiesto di 12 tracce. Se preferisci non sentirle, puoi disattivarle nelle impostazioni musicali di PES 2018.',
        'spotify_sr': 'Playlist di {t} su Spotify',
        'skip': 'Vai al contenuto', 'details': 'Dettagli del pacchetto', 'kind_addon': 'Componente aggiuntivo opzionale', 'kind_update': 'Aggiornamento', 'kind_complete': 'Download completo', 'mirror': 'Link alternativo', 'translation_pending': 'Traduzione in attesa. Mostriamo il contenuto originale in spagnolo.', 'home': 'Home di LAqP', 'menu': 'Menu principale', 'language': 'Lingua',
        'hub_lead': "Scegli la tua piattaforma per scaricare l'ultima versione.",
        'pc_button': 'PC · Patch', 'ps_button': 'PS4 e PS5 · Option File', 'platforms': 'Scegli la tua piattaforma',
        'whats_in': 'Cosa include la {v} →', 'more': 'Altro per PES 2018', 'explore': 'Esplora',
        'fp_small': 'Editing dei giocatori', 'fp_text': 'Volti per PES 2018 su PC',
        'st_small': 'Musica personalizzata', 'st_text': 'Per PES 2018, con o senza Spider Patch',
        'previous': 'Versioni precedenti', 'history': 'Storico', 'kits': 'Kits',
        'archive_label': '{title}, stagione {season}', 'archive_controls': 'Scorri lo storico',
        'prev': 'Precedente', 'next': 'Successivo',
        'watch_tutorial': 'Guarda il tutorial', 'all_versions': 'Tutte le versioni →',
        'competitions': 'Competizioni della {v}', 'pc_addon': 'Componente aggiuntivo per PC', 'fp_separate': 'Download separato',
        'fp_for': 'Per Spider Patch {v} su PC',
        'h1_pc': 'Patch per PC', 'h1_ps': 'Option File per PS4 e PS5',
        'lead_pc': "PES 2018 per PC · Fai un backup prima dell'installazione.",
        'lead_ps': 'PES 2018 per PS4, anche su PS5. Prepara una chiavetta USB e un backup.',
        'lead_kits': "Per PES 2018 su {platforms}. Verifica la compatibilità con la tua base prima dell'installazione.",
        'see_content': 'Vedi i contenuti della {v} →', 'viewing_old': 'Stai visualizzando {season} {v}.', 'current': "Vedi l'edizione attuale →",
        'download': 'Download', 'parts_needed': '{provider} · {n} parti necessarie', 'single_file': '{provider} · File unico',
        'part': 'Parte {n}', 'download_one': 'Scarica', 'new_tab': 'si apre in una nuova scheda',
        'password': 'Password per estrarre:', 'copy': 'Copia password', 'copied': 'Copiata',
        'copy_error': 'Impossibile copiare. Seleziona la password e copiala manualmente.',
        'requires': 'Richiede', 'install': 'Come installare', 'tutorial_from': 'Tutorial dal minuto {time}',
        'youtube': 'Apri su YouTube ↗', 'video_title': 'Tutorial di installazione di {title}',
        'leagues': 'Campionati e competizioni', 'included': 'Cosa include', 'also_pc': 'Anche per PC',
        'fp_link': '{t} · download separato →', 'community': 'Community', 'comments': 'Commenti',
        'comments_off': 'I commenti non sono disponibili in questo momento.',
        'comments_js': 'Attiva JavaScript per leggere e pubblicare commenti.', 'comments_label': 'Commenti su questa pubblicazione',
        'fp_kicker': 'PES 2018' + SEP + 'PC', 'fp_lead': 'Trova il pacchetto di volti adatto alla tua versione di Spider Patch.',
        'fp_patch': 'Vedi la patch per PC →', 'fp_available': 'Edizioni disponibili', 'fp_card': 'PC' + SEP + 'Spider Patch {v}',
        'fp_view': 'Vedi {t}', 'private': 'Anteprima privata',
        'fpd_lead': 'Richiede Spider Patch {v} installato. I volti si scaricano separatamente.',
        'fpd_get': 'Ottieni Spider Patch {v} →', 'installation': 'Installazione', 'fp_catalog': 'Catalogo dei volti →',
        'st_kicker': 'Selezioni di LAqP', 'st_h1': 'Soundtracks',
        'st_lead': 'Cambia la musica di PES 2018 senza dover installare Spider Patch.',
        'songs_n': '{n} brani', 'st_view': 'Vedi brani e download', 'st_preparing': 'In preparazione · anteprima privata',
        'draft': 'Bozza', 'know_sp': 'Scopri Spider Patch →',
        'rock_lead': 'Per PES 2018. Non richiede Spider Patch.', 'download_cpk': 'Scarica CPK', 'songs': 'Brani',
        'search_open': 'Cerca nella lista', 'search_label': 'Cerca brano o artista', 'search_clear': 'Cancella',
        'search_count': '{n} di {total} brani', 'search_none': 'Nessun brano corrisponde.',
        'other_st': 'Altre colonne sonore', 'see_catalog': 'Vedi catalogo →',
        'moved': 'Questa pagina è stata spostata', 'moved_link': 'Vai alla nuova pagina',
        'silent_track': 'Traccia silenziosa · non è un brano', 'pes2013_warn': '8 brani originali + 4 tracce silenziose',
        'pes2013_note': 'Ogni silenzio dura circa un secondo. Servono a raggiungere il minimo tecnico di 12 tracce. Ci sono solo 8 brani.',
        'draft_note': 'Grafica provvisoria · Nessun download',
        'months': ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'],
    },
    'ar': {
        'toc': 'في هذه الصفحة', 'toc_included': 'المحتوى', 'toc_download': 'التنزيلات', 'toc_install': 'التثبيت',
        'downloads': 'التنزيلات', 'main_package': 'الحزمة الرئيسية', 'optional': 'اختياري', 'required': 'إلزامي',
        'fp_note': 'تحتاج إلى الأجزاء الـ{n} فقط إذا أردت تثبيت الوجوه. ثبّت الباتش أولًا.',
        'fp_note_one': 'فقط إذا أردت تثبيت الوجوه. ثبّت الباتش أولًا.', 'fp_page': '{t} · الصفحة وطريقة التثبيت ←',
        'fixes': 'التصحيحات والملفات الإضافية',
        'group_news': 'التشكيلات والتحديثات', 'group_leagues': 'الدوريات والمنتخبات',
        'library': 'مكتبة الموسيقى', 'filters': 'التصفية حسب الفئة', 'filter_all': 'الكل',
        'fam_tematicos': 'روك أرجنتيني', 'fam_spider-patch': 'Spider Patch', 'fam_clasicos': 'ألعاب الفيديو',
        'view_release': 'عرض الإصدار', 'jump_download': 'الانتقال إلى التنزيل', 'col_track': 'الأغنية', 'col_artist': 'الفنان',
        'important': 'معلومات مهمة',
        'silent_head': 'يحتوي الـ Soundtrack على أغاني {t} الأصلية ({n}) و{s} مقاطع صامتة.',
        'silent_body': 'تستمر هذه المقاطع نحو ثانية واحدة، وأُضيفت لاستيفاء الحد الأدنى المطلوب البالغ 12 مقطعًا. إذا كنت تفضّل ألا تظهر، يمكنك تعطيلها من إعدادات الموسيقى في PES 2018.',
        'spotify_sr': 'قائمة تشغيل {t} على Spotify',
        'skip': 'انتقل إلى المحتوى', 'details': 'تفاصيل الحزمة', 'kind_addon': 'إضافة اختيارية', 'kind_update': 'تحديث', 'kind_complete': 'تنزيل كامل', 'mirror': 'رابط بديل', 'translation_pending': 'الترجمة قيد الإعداد. نعرض المحتوى الإسباني الأصلي.', 'home': 'الصفحة الرئيسية لـ LAqP', 'menu': 'القائمة الرئيسية', 'language': 'اللغة',
        'hub_lead': 'اختر منصتك لتنزيل أحدث إصدار.',
        'pc_button': 'PC · Patch', 'ps_button': 'PS4 وPS5 · Option File', 'platforms': 'اختر منصتك',
        'whats_in': 'ماذا يتضمن {v} ←', 'more': 'المزيد لـ PES 2018', 'explore': 'استكشف',
        'fp_small': 'تعديل اللاعبين', 'fp_text': 'وجوه لـ PES 2018 على PC',
        'st_small': 'موسيقى مخصصة', 'st_text': 'لـ PES 2018، مع Spider Patch أو بدونه',
        'previous': 'الإصدارات السابقة', 'history': 'السجل', 'kits': 'Kits',
        'archive_label': '{title}، موسم {season}', 'archive_controls': 'تمرير السجل',
        'prev': 'السابق', 'next': 'التالي',
        'watch_tutorial': 'شاهد الشرح', 'all_versions': 'كل الإصدارات ←',
        'competitions': 'مسابقات {v}', 'pc_addon': 'إضافة لـ PC', 'fp_separate': 'تنزيل مستقل',
        'fp_for': 'لـ Spider Patch {v} على PC',
        'h1_pc': 'باتش الكمبيوتر', 'h1_ps': 'أوبشن فايل PS4 وPS5',
        'lead_pc': 'PES 2018 لـ PC · خذ نسخة احتياطية قبل التثبيت.',
        'lead_ps': 'PES 2018 لـ PS4، ويعمل أيضًا على PS5. جهّز ذاكرة USB ونسخة احتياطية.',
        'lead_kits': 'لـ PES 2018 على {platforms}. تحقق من التوافق مع قاعدتك قبل التثبيت.',
        'see_content': 'عرض محتوى {v} ←', 'viewing_old': 'أنت تشاهد {season} {v}.', 'current': 'عرض الإصدار الحالي ←',
        'download': 'التنزيل', 'parts_needed': '{provider} · {n} أجزاء مطلوبة', 'single_file': '{provider} · ملف واحد',
        'part': 'الجزء {n}', 'download_one': 'تنزيل', 'new_tab': 'يفتح في علامة تبويب جديدة',
        'password': 'كلمة مرور فك الضغط:', 'copy': 'نسخ كلمة المرور', 'copied': 'تم النسخ',
        'copy_error': 'تعذّر النسخ. حدّد كلمة المرور وانسخها يدويًا.',
        'requires': 'يتطلب', 'install': 'طريقة التثبيت', 'tutorial_from': 'الشرح من {time}',
        'youtube': 'فتح على YouTube ↗', 'video_title': 'شرح تثبيت {title}',
        'leagues': 'الدوريات والمسابقات', 'included': 'ماذا يتضمن', 'also_pc': 'أيضًا لـ PC',
        'fp_link': '{t} · تنزيل منفصل ←', 'community': 'المجتمع', 'comments': 'التعليقات',
        'comments_off': 'التعليقات غير متاحة حاليًا.',
        'comments_js': 'فعّل JavaScript لقراءة التعليقات ونشرها.', 'comments_label': 'تعليقات هذا الإصدار',
        'fp_kicker': 'PES 2018' + SEP + 'PC', 'fp_lead': 'اعثر على حزمة الوجوه المناسبة لإصدار Spider Patch لديك.',
        'fp_patch': 'عرض باتش الكمبيوتر ←', 'fp_available': 'الإصدارات المتاحة', 'fp_card': 'PC' + SEP + 'Spider Patch {v}',
        'fp_view': 'عرض {t}', 'private': 'معاينة خاصة',
        'fpd_lead': 'يتطلب تثبيت Spider Patch {v}. تُنزَّل الوجوه بشكل منفصل.',
        'fpd_get': 'احصل على Spider Patch {v} ←', 'installation': 'التثبيت', 'fp_catalog': 'كتالوج الوجوه ←',
        'st_kicker': 'مختارات LAqP', 'st_h1': 'Soundtracks',
        'st_lead': 'غيّر موسيقى PES 2018 دون الحاجة إلى تثبيت Spider Patch.',
        'songs_n': '{n} أغنية', 'st_view': 'عرض الأغاني والتنزيل', 'st_preparing': 'قيد التحضير · معاينة خاصة',
        'draft': 'مسودة', 'know_sp': 'تعرّف على Spider Patch ←',
        'rock_lead': 'لـ PES 2018. لا يتطلب Spider Patch.', 'download_cpk': 'تنزيل CPK', 'songs': 'الأغاني',
        'search_open': 'البحث في القائمة', 'search_label': 'ابحث عن أغنية أو فنان', 'search_clear': 'مسح',
        'search_count': '{n} من {total} أغنية', 'search_none': 'لا توجد أغانٍ مطابقة.',
        'other_st': 'موسيقى أخرى', 'see_catalog': 'عرض الكتالوج ←',
        'moved': 'انتقلت هذه الصفحة', 'moved_link': 'الانتقال إلى الصفحة الجديدة',
        'silent_track': 'مقطع صامت · ليس أغنية', 'pes2013_warn': '8 أغانٍ أصلية + 4 مقاطع صامتة',
        'pes2013_note': 'يستمر كل مقطع صامت نحو ثانية واحدة. وهي ضرورية للوصول إلى الحد الأدنى التقني البالغ 12 مقطعًا. توجد 8 أغانٍ فقط.',
        'draft_note': 'تصميم مؤقت · بلا تنزيل',
        'months': ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
    },
}

# ── Anexo B: title y description por tipo de página ──
META = {
    'es': {
        'hub': ('Spider Patch: parche de PES 2018 para PC y Option File PS4/PS5 | LAqP', 'Descargá gratis Spider Patch para PES 2018: parche actualizado para PC, Option File para PS4 y PS5, packs de caras y soundtracks, con los pasos de instalación.'),
        'edition': ('Spider Patch {s} {v} · PES 2018 | LAqP', 'Spider Patch {s} {v} · Novedades y ligas. Elegí versión y plataforma.'),
        'pc': ('PES 2018 · Parche para PC · {s} {v} | LAqP', 'Spider Patch {s} {v} · Parche para PC. Consultá requisitos, archivos y pasos de instalación.'),
        'ps': ('PES 2018 · Option File para PS4 y PS5 · {s} {v} | LAqP', 'Spider Patch {s} {v} · Option File para PS4 y PS5. Consultá requisitos, archivos y pasos de instalación.'),
        'kits': ('PES 2018 · Kits {s} | LAqP', 'Spider Patch · Kits {s}. Consultá requisitos, archivos y pasos de instalación.'),
        'facepacks': ('Face Packs · PES 2018 PC | LAqP', 'Compará versiones y caras para Spider Patch.'),
        'facepack': ('{t} · PES 2018 PC | LAqP', 'Spider Patch {s} {v} · PC. Consultá requisitos, archivos y pasos de instalación.'),
        'soundtracks': ('PES 2018 · Soundtracks personalizados | LAqP', 'Música para PES 2018 sin necesidad de instalar Spider Patch.'),
        'soundtrack': ('{t} · Soundtrack PES 2018 PC | LAqP', '{n} canciones · CPK · Spotify. Música para PES 2018 sin necesidad de instalar Spider Patch.'),
    },
    'en': {
        'hub': ('Spider Patch: PES 2018 PC Patch and PS4/PS5 Option File | LAqP', 'Download Spider Patch for PES 2018 for free: updated PC patch, Option File for PS4 and PS5, face packs and soundtracks, with installation steps.'),
        'edition': ('Spider Patch {s} {v} · PES 2018 | LAqP', 'Spider Patch {s} {v} · Changes and leagues. Choose a release and platform.'),
        'pc': ('PES 2018 · PC Patch · {s} {v} | LAqP', 'Spider Patch {s} {v} · PC Patch. Check requirements, files and installation steps.'),
        'ps': ('PES 2018 · PS4 & PS5 Option File · {s} {v} | LAqP', 'Spider Patch {s} {v} · PS4 & PS5 Option File. Check requirements, files and installation steps.'),
        'kits': ('PES 2018 · Kits {s} | LAqP', 'Spider Patch · Kits {s}. Check requirements, files and installation steps.'),
        'facepacks': ('Face Packs · PES 2018 PC | LAqP', 'Find faces by Spider Patch version.'),
        'facepack': ('{t} · PES 2018 PC | LAqP', 'Spider Patch {s} {v} · PC. Check requirements, files and installation steps.'),
        'soundtracks': ('PES 2018 · Custom soundtracks | LAqP', 'Music for PES 2018. No Spider Patch required.'),
        'soundtrack': ('{t} · Soundtrack PES 2018 PC | LAqP', '{n} songs · CPK · Spotify. Music for PES 2018. No Spider Patch required.'),
    },
    'pt': {
        'hub': ('Spider Patch: patch do PES 2018 para PC e Option File PS4/PS5 | LAqP', 'Baixe grátis o Spider Patch para PES 2018: patch atualizado para PC, Option File para PS4 e PS5, packs de faces e trilhas sonoras, com o passo a passo da instalação.'),
        'edition': ('Spider Patch {s} {v} · PES 2018 | LAqP', 'Spider Patch {s} {v} · Novidades e ligas. Escolha versão e plataforma.'),
        'pc': ('PES 2018 · Patch para PC · {s} {v} | LAqP', 'Spider Patch {s} {v} · Patch para PC. Veja requisitos, arquivos e instruções de instalação.'),
        'ps': ('PES 2018 · Option File para PS4 e PS5 · {s} {v} | LAqP', 'Spider Patch {s} {v} · Option File para PS4 e PS5. Veja requisitos, arquivos e instruções de instalação.'),
        'kits': ('PES 2018 · Kits {s} | LAqP', 'Spider Patch · Kits {s}. Veja requisitos, arquivos e instruções de instalação.'),
        'facepacks': ('Face Packs · PES 2018 PC | LAqP', 'Encontre faces por versão do Spider Patch.'),
        'facepack': ('{t} · PES 2018 PC | LAqP', 'Spider Patch {s} {v} · PC. Veja requisitos, arquivos e instruções de instalação.'),
        'soundtracks': ('PES 2018 · Trilhas sonoras | LAqP', 'Música para PES 2018 sem precisar do Spider Patch.'),
        'soundtrack': ('{t} · Soundtrack PES 2018 PC | LAqP', '{n} músicas · CPK · Spotify. Música para PES 2018 sem precisar do Spider Patch.'),
    },
    'it': {
        'hub': ('Spider Patch: patch PES 2018 per PC e Option File PS4/PS5 | LAqP', 'Scarica gratis Spider Patch per PES 2018: patch aggiornata per PC, Option File per PS4 e PS5, pack di volti e colonne sonore, con i passaggi di installazione.'),
        'edition': ('Spider Patch {s} {v} · PES 2018 | LAqP', 'Spider Patch {s} {v} · Novità e campionati. Scegli versione e piattaforma.'),
        'pc': ('PES 2018 · Patch per PC · {s} {v} | LAqP', 'Spider Patch {s} {v} · Patch per PC. Consulta requisiti, file e istruzioni di installazione.'),
        'ps': ('PES 2018 · Option File per PS4 e PS5 · {s} {v} | LAqP', 'Spider Patch {s} {v} · Option File per PS4 e PS5. Consulta requisiti, file e istruzioni di installazione.'),
        'kits': ('PES 2018 · Kits {s} | LAqP', 'Spider Patch · Kits {s}. Consulta requisiti, file e istruzioni di installazione.'),
        'facepacks': ('Face Packs · PES 2018 PC | LAqP', 'Trova i volti per versione di Spider Patch.'),
        'facepack': ('{t} · PES 2018 PC | LAqP', 'Spider Patch {s} {v} · PC. Consulta requisiti, file e istruzioni di installazione.'),
        'soundtracks': ('PES 2018 · Colonne sonore | LAqP', 'Musica per PES 2018 senza bisogno di Spider Patch.'),
        'soundtrack': ('{t} · Soundtrack PES 2018 PC | LAqP', '{n} brani · CPK · Spotify. Musica per PES 2018 senza bisogno di Spider Patch.'),
    },
    'ar': {
        'hub': ('Spider Patch: باتش PES 2018 للكمبيوتر وأوبشن فايل PS4/PS5 | LAqP', 'حمّل Spider Patch لـ PES 2018 مجاناً: باتش محدّث للكمبيوتر وأوبشن فايل لأجهزة PS4 وPS5 وحزم وجوه وموسيقى، مع خطوات التثبيت.'),
        'edition': ('Spider Patch {s} {v} · PES 2018 | LAqP', 'Spider Patch {s} {v} · المستجدات والدوريات. اختر الإصدار والمنصة.'),
        'pc': ('PES 2018 · باتش الكمبيوتر · {s} {v} | LAqP', 'Spider Patch {s} {v} · باتش الكمبيوتر. راجع المتطلبات والملفات وخطوات التثبيت.'),
        'ps': ('PES 2018 · أوبشن فايل PS4 وPS5 · {s} {v} | LAqP', 'Spider Patch {s} {v} · أوبشن فايل PS4 وPS5. راجع المتطلبات والملفات وخطوات التثبيت.'),
        'kits': ('PES 2018 · Kits {s} | LAqP', 'Spider Patch · Kits {s}. راجع المتطلبات والملفات وخطوات التثبيت.'),
        'facepacks': ('Face Packs · PES 2018 PC | LAqP', 'اعثر على الوجوه حسب إصدار Spider Patch.'),
        'facepack': ('{t} · PES 2018 PC | LAqP', 'Spider Patch {s} {v} · PC. راجع المتطلبات والملفات وخطوات التثبيت.'),
        'soundtracks': ('PES 2018 · موسيقى مخصصة | LAqP', 'موسيقى PES 2018 لا تتطلب تثبيت Spider Patch.'),
        'soundtrack': ('{t} · Soundtrack PES 2018 PC | LAqP', '{n} أغنية · CPK · Spotify. موسيقى PES 2018 لا تتطلب تثبيت Spider Patch.'),
    },
}

# ── Face Pack con lista de jugadores (V2) ──
PACK = {
    'es': {
        'title': 'Face Pack V2: 1.382 caras para PES 2018 PC | LAqP',
        'desc': 'Facepack V2 para PES 2018 en PC con 1.382 caras de jugadores. Buscá en la lista completa y descargala en TXT o CSV.',
        'lead': '1.382 caras de jugadores para PES 2018 en PC, reunidas en un solo paquete.',
        'jump': 'Ver la lista de jugadores ↓',
        'about': 'Qué es',
        'text': 'El segundo paquete de caras de LAqP para PES 2018. Cada cara se asigna por el ID del jugador: en la lista podés comprobar si está quien buscás.',
        'faces': 'caras incluidas',
        'platform': 'Plataforma',
        'files': 'Descarga',
        'soon': 'Descarga en preparación',
        'soon_text': 'Todavía no está disponible. El botón se va a habilitar en esta misma página.',
        'images': 'Imágenes',
        'images_soon': 'Imágenes de presentación en preparación.',
        'compat': 'Instalación y compatibilidad',
        'c1': 'Para PES 2018 en PC. No es para PS4 ni PS5.',
        'c2': 'Los requisitos, la versión de Spider Patch necesaria y los pasos se publicarán junto con la descarga.',
        'players': 'Jugadores incluidos',
        'search': 'Buscar por nombre o ID',
        'load': 'Cargando la lista…',
        'fail': 'No pudimos cargar la lista. Descargala en TXT o CSV.',
        'nojs': 'Activá JavaScript para buscar en la lista, o descargala completa en TXT o CSV.',
        'count': '{n} de {total} jugadores',
        'none': 'No hay jugadores que coincidan.',
        'unnamed': 'Sin identificar',
        'txt': 'Descargar lista TXT',
        'csv': 'Descargar lista CSV',
    },
    'en': {
        'title': 'Face Pack V2: 1,382 faces for PES 2018 PC | LAqP',
        'desc': 'Facepack V2 for PES 2018 on PC with 1,382 player faces. Search the full list and download it as TXT or CSV.',
        'lead': '1,382 player faces for PES 2018 on PC, gathered in a single pack.',
        'jump': 'See the player list ↓',
        'about': 'What it is',
        'text': 'LAqP’s second face pack for PES 2018. Each face is assigned by player ID: use the list to check whether the player you want is included.',
        'faces': 'faces included',
        'platform': 'Platform',
        'files': 'Download',
        'soon': 'Download in preparation',
        'soon_text': 'It is not available yet. The button will be enabled on this same page.',
        'images': 'Images',
        'images_soon': 'Preview images in preparation.',
        'compat': 'Installation and compatibility',
        'c1': 'For PES 2018 on PC. Not for PS4 or PS5.',
        'c2': 'The requirements, the Spider Patch version needed and the steps will be published with the download.',
        'players': 'Players included',
        'search': 'Search by name or ID',
        'load': 'Loading the list…',
        'fail': 'We could not load the list. Download it as TXT or CSV.',
        'nojs': 'Enable JavaScript to search the list, or download it in full as TXT or CSV.',
        'count': '{n} of {total} players',
        'none': 'No matching players.',
        'unnamed': 'Unidentified',
        'txt': 'Download TXT list',
        'csv': 'Download CSV list',
    },
    'pt': {
        'title': 'Face Pack V2: 1.382 faces para PES 2018 PC | LAqP',
        'desc': 'Facepack V2 para PES 2018 no PC com 1.382 faces de jogadores. Pesquise na lista completa e baixe em TXT ou CSV.',
        'lead': '1.382 faces de jogadores para PES 2018 no PC, reunidas em um único pacote.',
        'jump': 'Ver a lista de jogadores ↓',
        'about': 'O que é',
        'text': 'O segundo pacote de faces do LAqP para PES 2018. Cada face é atribuída pelo ID do jogador: na lista você confere se quem procura está incluído.',
        'faces': 'faces incluídas',
        'platform': 'Plataforma',
        'files': 'Download',
        'soon': 'Download em preparação',
        'soon_text': 'Ainda não está disponível. O botão será ativado nesta mesma página.',
        'images': 'Imagens',
        'images_soon': 'Imagens de apresentação em preparação.',
        'compat': 'Instalação e compatibilidade',
        'c1': 'Para PES 2018 no PC. Não serve para PS4 nem PS5.',
        'c2': 'Os requisitos, a versão necessária do Spider Patch e os passos serão publicados junto com o download.',
        'players': 'Jogadores incluídos',
        'search': 'Buscar por nome ou ID',
        'load': 'Carregando a lista…',
        'fail': 'Não conseguimos carregar a lista. Baixe em TXT ou CSV.',
        'nojs': 'Ative o JavaScript para pesquisar na lista ou baixe-a completa em TXT ou CSV.',
        'count': '{n} de {total} jogadores',
        'none': 'Nenhum jogador corresponde.',
        'unnamed': 'Não identificado',
        'txt': 'Baixar lista TXT',
        'csv': 'Baixar lista CSV',
    },
    'it': {
        'title': 'Face Pack V2: 1.382 volti per PES 2018 PC | LAqP',
        'desc': 'Facepack V2 per PES 2018 su PC con 1.382 volti di giocatori. Cerca nell’elenco completo e scaricalo in TXT o CSV.',
        'lead': '1.382 volti di giocatori per PES 2018 su PC, riuniti in un unico pacchetto.',
        'jump': 'Vedi l’elenco dei giocatori ↓',
        'about': 'Che cos’è',
        'text': 'Il secondo pacchetto di volti di LAqP per PES 2018. Ogni volto è assegnato tramite l’ID del giocatore: nell’elenco puoi verificare se c’è chi cerchi.',
        'faces': 'volti inclusi',
        'platform': 'Piattaforma',
        'files': 'Download',
        'soon': 'Download in preparazione',
        'soon_text': 'Non è ancora disponibile. Il pulsante verrà attivato in questa stessa pagina.',
        'images': 'Immagini',
        'images_soon': 'Immagini di presentazione in preparazione.',
        'compat': 'Installazione e compatibilità',
        'c1': 'Per PES 2018 su PC. Non per PS4 né PS5.',
        'c2': 'I requisiti, la versione di Spider Patch necessaria e i passaggi saranno pubblicati insieme al download.',
        'players': 'Giocatori inclusi',
        'search': 'Cerca per nome o ID',
        'load': 'Caricamento dell’elenco…',
        'fail': 'Non siamo riusciti a caricare l’elenco. Scaricalo in TXT o CSV.',
        'nojs': 'Attiva JavaScript per cercare nell’elenco oppure scaricalo completo in TXT o CSV.',
        'count': '{n} di {total} giocatori',
        'none': 'Nessun giocatore corrispondente.',
        'unnamed': 'Non identificato',
        'txt': 'Scarica elenco TXT',
        'csv': 'Scarica elenco CSV',
    },
    'ar': {
        'title': 'Face Pack V2: 1382 وجهًا للعبة PES 2018 PC | LAqP',
        'desc': 'حزمة الوجوه Facepack V2 للعبة PES 2018 على PC وتضم 1382 وجهًا للاعبين. ابحث في القائمة الكاملة ونزّلها بصيغة TXT أو CSV.',
        'lead': '1382 وجهًا للاعبين في PES 2018 على PC ضمن حزمة واحدة.',
        'jump': 'عرض قائمة اللاعبين ↓',
        'about': 'ما هي',
        'text': 'حزمة الوجوه الثانية من LAqP للعبة PES 2018. يُربط كل وجه بمعرّف اللاعب ID، ويمكنك التحقق في القائمة من وجود اللاعب الذي تبحث عنه.',
        'faces': 'وجهًا في الحزمة',
        'platform': 'المنصة',
        'files': 'التنزيل',
        'soon': 'التنزيل قيد التحضير',
        'soon_text': 'غير متاح بعد. سيُفعَّل الزر في هذه الصفحة نفسها.',
        'images': 'الصور',
        'images_soon': 'صور العرض قيد التحضير.',
        'compat': 'التثبيت والتوافق',
        'c1': 'للعبة PES 2018 على PC. ليست لأجهزة PS4 أو PS5.',
        'c2': 'ستُنشر المتطلبات وإصدار Spider Patch اللازم وخطوات التثبيت مع التنزيل.',
        'players': 'اللاعبون المشمولون',
        'search': 'ابحث بالاسم أو ID',
        'load': 'جارٍ تحميل القائمة…',
        'fail': 'تعذّر تحميل القائمة. نزّلها بصيغة TXT أو CSV.',
        'nojs': 'فعّل JavaScript للبحث في القائمة، أو نزّلها كاملة بصيغة TXT أو CSV.',
        'count': '{n} من {total} لاعبًا',
        'none': 'لا يوجد لاعبون مطابقون.',
        'unnamed': 'غير محدد',
        'txt': 'تنزيل القائمة TXT',
        'csv': 'تنزيل القائمة CSV',
    },
}


def fmt(template, **values):
    out = template
    for key, value in values.items():
        out = out.replace('{' + key + '}', str(value))
    return out


# ── Rutas ──
def prefix(lang):
    return '' if lang == 'es' else '/' + lang


def sp(lang, rel=''):
    return prefix(lang) + '/spider-patch/' + rel


def version_rel(v):
    if v.get('kind') == 'addon':
        return v['season_id'] + '/kits/'
    return v['season_id'] + '/' + v['version'].lower() + '/'


def platform_rel(v, ed):
    if v.get('kind') == 'addon' or ed.get('platform') == 'all':
        return version_rel(v)
    return version_rel(v) + ('pc/' if ed['platform'] == 'pc' else 'option-file/')


def strip_title(title):
    return re.sub(r'\s+[—-]\s+PES 2018$', '', title or '').strip()


def season_label(model, season_id):
    return next((s.get('title') for s in model.get('seasons', []) if s['id'] == season_id), season_id)


def long_date(value, lang):
    m = re.match(r'^(\d{4})-(\d{2})-(\d{2})$', value or '')
    if not m:
        return ''
    y, mo, d = m.groups()
    month = UI[lang]['months'][int(mo) - 1]
    day = str(int(d)) if lang in ('en', 'ar') else d
    return f'{day} {month} {y}'


def clock(seconds):
    seconds = int(seconds or 0)
    return f'{seconds // 60:02d}:{seconds % 60:02d}'


def youtube_id(url):
    if not url:
        return ''
    parts = urlsplit(url)
    if parts.netloc.endswith('youtu.be'):
        return parts.path.strip('/').split('/')[0]
    return (parse_qs(parts.query).get('v') or [''])[0]


def provider(url):
    host = urlsplit(url or '').netloc.lower().removeprefix('www.')
    known = {'sharemods.com': 'ShareMods', 'mediafire.com': 'MediaFire', 'mega.nz': 'MEGA', 'drive.google.com': 'Google Drive'}
    return known.get(host, host)


def sentences(html):
    """Divide un párrafo de instrucciones en pasos sin alterar su contenido."""
    inner = re.sub(r'^\s*<p>(.*)</p>\s*$', r'\1', html or '', flags=re.S)
    if '<p' in inner or '<ol' in inner or '<ul' in inner:
        return None
    parts = [p.strip() for p in re.split(r'(?<=[.!?。])\s+(?=[^\s<])', inner) if p.strip()]
    return parts if len(parts) > 1 else None


class Site:
    def __init__(self, model, root, latest, preview=False, focus=None):
        self.root = Path(root)
        self.base = model
        self.preview = preview
        self.focus = focus
        self.latest_id = latest['id'] if latest else None
        self.catalog = json.loads(CATALOG.read_text(encoding='utf-8')) if CATALOG.exists() else {}

    # ── Datos por idioma ──
    def data(self, lang):
        model = localized(self.base, lang)
        releases = [v for v in model['versions'] if v.get('kind') != 'addon' and v.get('editions')]
        addons = [v for v in model['versions'] if v.get('kind') == 'addon' and v.get('editions')]
        latest = next((v for v in releases if v['id'] == self.latest_id), releases[0] if releases else None)
        return model, releases, addons, latest

    def pending(self, lang, vid):
        """Versión sin traducción completa: el texto editorial se muestra en español (con aviso y lang/dir correctos)."""
        if lang == 'es':
            return False
        v = next((x for x in self.base.get('versions', []) if x['id'] == vid), None)
        return bool(v) and not complete(v, lang)

    def pending_notice(self, lang):
        return f'<p class="sp-old-notice sp-translation-notice" role="status">{e(UI[lang]["translation_pending"])}</p>'

    def visible(self, item):
        return item.get('status') == 'published' or self.preview

    def face_packs(self, model):
        downloads = {d['id']: (v, ed, d) for v in model['versions'] for ed in v['editions'] for d in ed.get('downloads', [])}
        packs = []
        for fp in self.catalog.get('face_packs', []):
            if not self.visible(fp):
                continue
            if fp.get('status') == 'published' and fp.get('download_id') not in downloads and not fp.get('players'):
                continue  # sin paquete publicado ni lista propia no hay ficha pública
            packs.append((fp, downloads.get(fp.get('download_id'))))
        # Como las ediciones: de la versión más nueva a la más vieja.
        return sorted(packs, key=lambda item: int(re.sub(r'\D', '', item[0]['slug']) or 0), reverse=True)

    def soundtracks(self):
        return [s for s in self.catalog.get('soundtracks', []) if self.visible(s)]

    def hub_soundtracks(self):
        """Carátulas aptas para la portada: solo publicadas, con descarga, ficha y portada válida.
        Nunca se serializa nada privado, ni siquiera en vista previa."""
        out = []
        for s in self.catalog.get('soundtracks', []):
            if s.get('status') != 'published' or not (s.get('download') or {}).get('url') or not s.get('slug'):
                continue
            cover = s.get('cover') or ''
            if not cover.startswith('/') or not (self.root / cover.lstrip('/')).is_file():
                continue
            out.append(s)
        return out

    def srcset(self, src):
        """Derivados WebP `<nombre>-320|480|640.webp` junto al maestro, si existen."""
        stem = src.rsplit('.', 1)[0]
        found = [f'{stem}-{w}.webp {w}w' for w in (320, 480, 640) if (self.root / f'{stem}-{w}.webp'.lstrip('/')).is_file()]
        return ', '.join(found)

    def hub_image(self, src, alt, width, height, cls='', extra=''):
        srcset = self.srcset(src)
        sizes = '(max-width:540px) 48vw, (max-width:960px) 302px, 268px'
        img = (f'<img{f" class={chr(34)}{cls}{chr(34)}" if cls else ""} src="{e(src)}" alt="{e(alt)}" width="{width}" height="{height}" '
               f'loading="lazy" decoding="async"{extra}>')
        if not srcset:
            return img
        return f'<picture><source type="image/webp" srcset="{e(srcset)}" sizes="{sizes}">{img}</picture>'

    def tr(self, value, lang):
        if isinstance(value, dict):
            return value.get(lang) or value.get('es') or ''
        return value or ''

    # ── Piezas comunes ──
    def page(self, lang, rel, kind, title, description, body, image, graph, view, alternates=True, head=''):
        ui = UI[lang]
        canonical = SITE + sp(lang, rel)
        alt = ''
        if alternates:
            alt = ''.join(f'\n  <link rel="alternate" hreflang="{c}" href="{SITE}{sp(c, rel)}">' for c in LANGS)
            alt += f'\n  <link rel="alternate" hreflang="x-default" href="{SITE}{sp("es", rel)}">'
        robots = '\n  <meta name="robots" content="noindex,nofollow">' if self.preview else ''
        og_image = SITE + quote(image, safe='/')
        social_title = title.rsplit(' | ', 1)[0]
        graph = dict(graph)
        graph.setdefault('@context', 'https://schema.org')
        graph.update({'url': canonical, 'inLanguage': lang, 'isPartOf': {'@type': 'WebSite', 'name': 'LAqP.website', 'url': SITE + '/'}})
        return vestir(f'''<!DOCTYPE html>
<html lang="{lang}" dir="{'rtl' if lang == 'ar' else 'ltr'}" data-spider-language="{lang}">
<head>
  <script defer src="/js/consent-mode.js?v=20261113-ga4"></script>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{e(title)}</title>
  <meta name="description" content="{e(description)}">{robots}
  <meta name="theme-color" content="#121313">
  <link rel="canonical" href="{canonical}">{alt}
  <meta property="og:title" content="{e(social_title)}">
  <meta property="og:description" content="{e(description)}">
  <meta property="og:url" content="{canonical}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="LAqP.website">
  <meta property="og:locale" content="{LOCALES[lang]}">
  <meta property="og:image" content="{og_image}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="{e(social_title)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{e(social_title)}">
  <meta name="twitter:description" content="{e(description)}">
  <meta name="twitter:image" content="{og_image}">
  <link rel="stylesheet" href="/css/style.css?v={CSS_VERSION}">
  <link rel="stylesheet" href="/css/spider-patch.css?v={CSS_VERSION}">{head}
  <link rel="icon" href="/img/logo.webp" type="image/webp">
  <script type="application/ld+json">{json.dumps(graph, ensure_ascii=False).replace('<', chr(92) + 'u003c')}</script>
</head>
<body class="sp-site-body" data-sp-view="{view}">
  <!-- Generado por Herramientas/Generadores/spider_patch_site.py: editar los datos o el generador, no este archivo. -->
  <a class="sp-skip" href="#downloads-page">{e(ui['skip'])}</a>
  <header id="header"></header>
  <main id="downloads-page" class="sp-site sp-view-{view}" tabindex="-1">
{body}
  </main>
  <script src="/js/i18n.js"></script>
  <script src="/js/site.js"></script>
  <script src="/js/spider-patch.js?v={CSS_VERSION}" defer></script>
</body>
</html>
''', lang, '/spider-patch/' + rel)

    def line(self, title, hid=None, extra=''):
        idattr = f' id="{e(hid)}"' if hid else ''
        return f'<div class="sp-line"><h2{idattr}>{e(title)}</h2>{extra}</div>'

    def platform_buttons(self, lang, v, ids=False):
        ui = UI[lang]
        links = []
        for ed in v['editions']:
            if ed['platform'] not in ('pc', 'playstation'):
                continue
            pc = ed['platform'] == 'pc'
            label = ui['pc_button'] if pc else ui['ps_button']
            hid = ''
            if ids:
                hid = ' id="latest-pc"' if pc else ' id="latest-playstation"'
            cls = 'sp-btn' + ('' if pc else ' sp-console')
            links.append((0 if pc else 1, f'<a class="{cls}"{hid} href="{sp(lang, platform_rel(v, ed))}"><span>{e(label)}</span> <b aria-hidden="true">↗</b></a>'))
        links.sort()
        return f'<div class="sp-buttons sp-platforms" role="group" aria-label="{e(ui["platforms"])}">' + ''.join(l for _, l in links) + '</div>'

    def archive(self, lang, model, versions, exclude, title, hid=None, sid=None):
        ui = UI[lang]
        entries = []
        # Por temporada (más reciente primero); dentro de cada una, ediciones antes que complementos.
        seasons = list(dict.fromkeys(v['season_id'] for v in versions))
        versions = sorted(versions, key=lambda v: (seasons.index(v['season_id']), v.get('kind') == 'addon'))
        seen_seasons = set()
        for v in versions:
            if v['id'] == exclude:
                continue
            label = ui['kits'] if v.get('kind') == 'addon' else v['version']
            name = 'Spider Patch ' + ('Kits' if v.get('kind') == 'addon' else v['version'])
            aria = fmt(ui['archive_label'], title=name, season=v['season_id'])
            anchors = ''
            if v['season_id'] not in seen_seasons:
                seen_seasons.add(v['season_id'])
                anchors = f'<span class="sp-anchor" id="temporada-{e(v["season_id"])}"></span>' if exclude == self.latest_id and hid == 'archive-title' else ''
            vid = f' id="version-{e(v["season_id"])}-{e(v["version"].lower())}"' if hid == 'archive-title' else ''
            entries.append(
                f'<article{vid}>{anchors}<a href="{sp(lang, version_rel(v))}" aria-label="{e(aria)}">'
                f'<img src="{e(v.get("cover", ""))}" alt="" width="1280" height="720" loading="lazy" decoding="async">'
                f'<div><b>{e(label)}</b><span>{e(v["season_id"])}　<span aria-hidden="true">↗</span></span></div></a></article>')
        if not entries:
            return ''
        sid_attr = f' id="{sid}"' if sid else ''
        return (f'<section class="sp-section"{sid_attr}>{self.line(title, hid)}'
                f'<div class="sp-archive" data-sp-carousel data-prev="{e(ui["prev"])}" data-next="{e(ui["next"])}" data-label="{e(ui["archive_controls"])}">'
                + ''.join(entries) + '</div></section>')

    def promo(self, cls, href, small, h2, text, art, lang, hid=''):
        ui = UI[lang]
        idattr = f' id="{hid}"' if hid else ''
        return (f'<a class="sp-promo {cls}"{idattr} href="{href}"><div><small>{e(small)}</small><h2>{e(h2)}</h2>'
                f'<p>{e(text)}</p><b>{e(ui["explore"])}　<span aria-hidden="true">{"←" if lang == "ar" else "→"}</span></b></div>'
                f'<img src="{ILLUSTRATION}{art}.svg" alt="" width="320" height="280" loading="lazy"></a>')

    def regions(self, lang, v, tag='h3'):
        data = self.catalog.get('versions', {}).get(v['id'], {}).get('regions', [])
        if not data:
            return ''
        cards = []
        for i, region in enumerate(data, 1):
            cls = 'sp-euro' if i == 1 else 'sp-america'
            lines = '<br>'.join(e(x) for x in self.tr(region['lines'], lang))
            cards.append(f'<div class="{cls}"><small>{i:02d}{SEP}{e(self.tr(region["label"], lang))}</small><{tag}>{lines}</{tag}></div>')
        return '<div class="sp-regions">' + ''.join(cards) + '</div>'

    def latest_platform(self, latest, platform):
        return next((ed for ed in latest['editions'] if ed['platform'] == platform), None) if latest else None

    # ── 01 · Portada ──
    def hub(self, lang):
        ui = UI[lang]
        model, releases, addons, latest = self.data(lang)
        title, desc = META[lang]['hub']
        if not latest:
            body = f'<section class="sp-launch"><div><h1 id="sp-title">Spider Patch</h1></div></section>'
            return self.page(lang, '', 'hub', title, desc, body, latest_og(latest), {'@type': 'CollectionPage', 'name': 'Spider Patch'}, 'hub')
        season = season_label(model, latest['season_id'])
        hero = self.hub_match(lang, latest, season)
        promos = (f'<section class="sp-section">{self.line(ui["more"])}<div class="sp-grid sp-hub-grid">'
                  + self.hub_faces(lang) + self.hub_music(lang) + '</div></section>')
        ordered = [v for v in model['versions'] if v.get('editions')]
        seasons = list(dict.fromkeys(v['season_id'] for v in ordered))
        ordered.sort(key=lambda v: (seasons.index(v['season_id']), v.get('kind') == 'addon'))
        history = self.archive(lang, model, ordered, latest['id'], ui['previous'], 'archive-title', 'versiones-anteriores')
        body = hero + promos + history
        items = [{'@type': 'ListItem', 'position': i + 1, 'url': SITE + sp(lang, version_rel(v)), 'name': strip_title(v['title'])} for i, v in enumerate(ordered)]
        graph = {'@type': 'CollectionPage', 'name': 'Spider Patch', 'description': desc, 'mainEntity': {'@type': 'ItemList', 'itemListElement': items}}
        return self.page(lang, '', 'hub', title, desc, body, latest_og(latest), graph, 'hub')

    PC_ICON = ('<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
               '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-6 0h12"/></svg>')
    PS_ICON = ('<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
               '<path d="M12 6C9 6 6 3 4 7S0 21 4 19l4-4h8l4 4c4 1 2-8 0-12s-5-1-8-1ZM5 10h4m-2-2v4m8-1h.1M18 9h.1"/></svg>')

    def hub_match(self, lang, latest, season):
        """Cabecera de la portada: edición vigente + franja de plataformas de igual jerarquía."""
        ui = UI[lang]
        arrow = '←' if lang == 'ar' else '→'
        version = e(latest['version'])
        options = []
        for ed in latest['editions']:
            if ed['platform'] not in ('pc', 'playstation'):
                continue
            pc = ed['platform'] == 'pc'
            name, _, kind = (ui['pc_button'] if pc else ui['ps_button']).partition(' · ')
            options.append((0 if pc else 1,
                f'<a class="{"sp-opt-pc" if pc else "sp-opt-ps"}" id="{"latest-pc" if pc else "latest-playstation"}" href="{sp(lang, platform_rel(latest, ed))}">'
                f'{self.PC_ICON if pc else self.PS_ICON}<span><strong>{e(name)}</strong>{e(kind)}</span>'
                f'<span class="sp-opt-arrow" aria-hidden="true">{"↖" if lang == "ar" else "↗"}</span></a>'))
        options.sort()
        details = fmt(ui['whats_in'], v=latest['version']).replace(' →', '').replace(' ←', '')
        return (
            f'<section class="sp-match" id="version-{e(latest["season_id"])}-{e(latest["version"].lower())}" aria-labelledby="sp-title">'
            f'<div class="sp-match-lead"><div class="sp-match-identity">'
            f'<small>PES 2018{SEP}{e(season)}</small>'
            f'<h1 id="sp-title">Spider <br>Patch <em>{version}</em></h1>'
            f'<a class="sp-match-details" href="{sp(lang, version_rel(latest))}">{e(details)}　<span aria-hidden="true">{arrow}</span></a></div>'
            f'<div class="sp-match-sleeve"><img src="{e(latest.get("cover"))}" alt="{e(strip_title(latest["title"]))}" width="1280" height="720" fetchpriority="high" decoding="async"></div></div>'
            f'<div class="sp-match-cut" aria-hidden="true"><span>{e(ui["platforms"])}</span></div>'
            f'<div class="sp-match-options" id="como-instalar" role="group" aria-label="{e(ui["platforms"])}">'
            + ''.join(o for _, o in options) + '</div></section>')

    def hub_faces(self, lang):
        ui = UI[lang]
        arrow = '←' if lang == 'ar' else '→'
        return (f'<a class="sp-hubcard sp-faces" href="{sp(lang, "face-packs/")}"><div><small>{e(ui["fp_small"])}</small><h2>Face Packs</h2>'
                f'<p>{e(ui["fp_text"])}</p><b>{e(ui["explore"])}　<span aria-hidden="true">{arrow}</span></b></div>'
                + self.hub_image('/assets/images/spider-patch/face-packs.webp', '', 630, 383) + '</a>')

    def hub_music(self, lang):
        """Soundtracks: una carátula fija por visita. Con varias publicadas, js/spider-patch.js elige una al
        azar una sola vez al cargar; sin controles, temporizadores ni gestos."""
        ui = UI[lang]
        arrow = '←' if lang == 'ar' else '→'
        link = (f'<a href="{sp(lang, "soundtracks/")}"><small>{e(ui["st_small"])}</small><h2>Soundtracks</h2>'
                f'<p>{e(ui["st_text"])}</p><b>{e(ui["explore"])}　<span aria-hidden="true">{arrow}</span></b></a>')
        tracks = self.hub_soundtracks()
        art = ''
        if tracks:
            def option(s):
                return {'src': s['cover'], 'srcset': self.srcset(s['cover']), 'alt': self.tr(s.get('cover_alt'), lang) or s.get('title', '')}
            first = option(tracks[0])
            extra = ''
            if len(tracks) > 1:
                extra = f' data-sp-covers="{e(json.dumps([option(s) for s in tracks], ensure_ascii=False, separators=(",", ":")))}"'
            art = self.hub_image(first['src'], first['alt'], tracks[0].get('cover_width', 1672), tracks[0].get('cover_height', 941), 'sp-disc', extra)
        return f'<section class="sp-hubcard sp-music{"" if art else " sp-no-art"}" id="soundtracks" aria-label="Soundtracks">{link}{art}</section>'

    # ── 02 · Edición ──
    def edition(self, lang, vid):
        ui = UI[lang]
        model, releases, addons, latest = self.data(lang)
        v = next(x for x in releases if x['id'] == vid)
        season = season_label(model, v['season_id'])
        date = long_date(v.get('published_at'), lang)
        title, desc = (fmt(x, s=v['season_id'], v=v['version']) for x in META[lang]['edition'])
        cover = v.get('cover', '')
        video = next((ed.get('tutorial') for ed in v['editions'] if (ed.get('tutorial') or {}).get('url')), None)
        vid_id = youtube_id((video or {}).get('url'))
        official = f'<img src="{e(cover)}" alt="{e(strip_title(v["title"]))}" width="1280" height="720" fetchpriority="high" decoding="async">'
        if vid_id:
            official += (f'<a class="sp-play" href="https://www.youtube.com/watch?v={e(vid_id)}" target="_blank" rel="noopener noreferrer" '
                         f'data-sp-video="{e(vid_id)}" data-start="0" data-title="{e(fmt(ui["video_title"], title=strip_title(v["title"])))}">'
                         f'<span aria-hidden="true">▶</span>　{e(ui["watch_tutorial"])}<span class="sp-sr"> ({e(ui["new_tab"])})</span></a>')
        kicker = e(season) + (SEP + f'<time datetime="{e(v["published_at"])}">{e(date)}</time>' if date else '')
        hero = (f'<section class="sp-launch sp-edition-hero" aria-labelledby="sp-title"><div class="sp-official">{official}</div>'
                f'<div class="sp-launch-copy"><small>{kicker}</small><h1 id="sp-title">Spider Patch <em>{e(v["version"])}</em></h1>'
                f'<p>{e(self.tr(self.catalog.get("versions", {}).get(v["id"], {}).get("tagline"), lang) or v.get("summary"))}</p>{self.platform_buttons(lang, v)}'
                f'<a class="sp-more" href="{sp(lang)}#versiones-anteriores">{e(ui["all_versions"])}</a></div></section>')
        parts = [hero]
        if self.pending(lang, v['id']):
            parts.append(self.pending_notice(lang))
        reg = self.regions(lang, v)
        if reg:
            parts.append(f'<section class="sp-section">{self.line(fmt(ui["competitions"], v=v["version"]))}{reg}</section>')
        for fp, ref in self.face_packs(model):
            if ((ref and ref[0]['id'] == v['id']) or fp.get('version_id') == v['id']) and fp.get('status') == 'published':
                parts.append(f'<section class="sp-section">{self.line(ui["pc_addon"])}'
                             + self.promo('sp-rostro sp-promo-single', sp(lang, 'face-packs/' + fp['slug'] + '/'), ui['fp_separate'], fp['title'], fmt(ui['fp_for'], v=v['version']), 'rostro', lang)
                             + '</section>')
        parts.append(self.archive(lang, model, [x for x in model['versions'] if x.get('editions')], v['id'], ui['history']))
        items = [{'@type': 'ListItem', 'position': i + 1, 'url': SITE + sp(lang, platform_rel(v, ed)), 'name': (ui['h1_pc'] if ed['platform'] == 'pc' else ui['h1_ps'])} for i, ed in enumerate(v['editions'])]
        graph = {'@type': 'CollectionPage', 'name': strip_title(v['title']), 'description': v.get('summary', ''), 'mainEntity': {'@type': 'ItemList', 'itemListElement': items}}
        if v.get('published_at'):
            graph['datePublished'] = v['published_at']
        return self.page(lang, version_rel(v), 'edition', title, desc, ''.join(parts), latest_og(v), graph, 'edition')

    # ── 03 / 04 · Fichas de plataforma (y kits) ──
    def files_block(self, lang, ed, download, block_id='descarga', heading=None, intro='', instructions='', equal=False):
        ui = UI[lang]
        files = download.get('files', [])
        if not files:
            return ''
        prov = provider(files[0].get('url'))
        small = fmt(ui['parts_needed'], provider=prov, n=len(files)) if len(files) > 1 else fmt(ui['single_file'], provider=prov)
        buttons = []
        for i, f in enumerate(files, 1):
            name = f.get('name', '')
            label = fmt(ui['part'], n=i)
            if len(files) == 1:
                ext = re.search(r'\.(rar|zip|7z|cpk)(?:\.html)?$', f.get('url', ''), re.I)
                label = ui['download_one'] + (' ' + ext.group(1).upper() if ext else '')
            detail = name.split(' — ', 1)[1] if ' — ' in name else ''
            sr = (' — ' + detail if detail else '') + f' ({prov}, {ui["new_tab"]})'
            cls = 'sp-btn' if i == 1 else 'sp-btn sp-alt'
            buttons.append(f'<a class="{cls}" href="{e(f.get("url"))}" target="_blank" rel="noopener noreferrer"><span>{e(label)}</span><span class="sp-sr">{e(sr)}</span> <b aria-hidden="true">↗</b></a>')
        mirrors = [(i, mm) for i, f in enumerate(files, 1) for mm in (f.get('mirrors') or []) if mm.get('url')]
        mirror_html = ''
        if mirrors:
            mirror_html = '<p class="sp-mirrors">' + ' '.join(
                f'<a class="sp-text-link" href="{e(mm["url"])}" target="_blank" rel="noopener noreferrer">{e(mm.get("name") or ui["mirror"])}'
                f'{"" if len(files) == 1 else " · " + e(fmt(ui["part"], n=i))}<span class="sp-sr"> ({e(ui["new_tab"])})</span> ↗</a>' for i, mm in mirrors) + '</p>'
        head = e(heading or ui['download'])
        extra = []
        password = download.get('password') or ''
        if password:
            extra.append(f'<aside class="sp-password" aria-label="{e(ui["password"])}"><strong>{e(ui["password"])}</strong> '
                         f'<bdi dir="ltr" class="sp-password-value">{e(password)}</bdi> '
                         f'<button type="button" data-copy-password="{e(password)}" data-copied="{e(ui["copied"])}" data-copy-error="{e(ui["copy_error"])}">{e(ui["copy"])}</button>'
                         f'<span class="sp-copy-status" aria-live="polite"></span></aside>')
        notes = []
        if intro:
            notes.append(f'<p class="sp-intro-note">{e(intro)}</p>')
        if download.get('description'):
            notes.append(f'<p>{e(download["description"])}</p>')
        if download.get('compatibility'):
            notes.append(f'<p class="sp-compat">{e(download["compatibility"])}</p>')
        if instructions:
            notes.append(f'<div class="sp-rich sp-download-instructions">{instructions}</div>')
        row = ''
        if download.get('warnings'):
            row += f'<p class="sp-note-warn">{e(download["warnings"])}</p>'
        if extra or row:
            extra = [f'<div class="sp-download-row">{"".join(extra)}{row}</div>']
        if mirror_html:
            extra.insert(0, mirror_html)
        if notes:
            extra.append(f'<details class="sp-download-details"><summary>{e(ui["details"])}</summary><div class="sp-download-notes">' + ''.join(notes) + '</div></details>')
        if equal:
            return (f'<section class="sp-section sp-files-equal" id="{block_id}"><div class="sp-line"><h2 id="{block_id}-title">{head}</h2></div>'
                    f'<p class="sp-files-meta"><small>{e(small)}</small></p><div class="sp-buttons">' + ''.join(buttons) + '</div>' + ''.join(extra) + '</section>')
        return (f'<section class="sp-files-wrap" id="{block_id}" aria-labelledby="{block_id}-title"><div class="sp-files">'
                f'<div><h2 id="{block_id}-title">{head}</h2><small>{e(small)}</small></div>'
                f'<div class="sp-buttons">' + ''.join(buttons) + '</div></div>' + ''.join(extra) + '</section>')

    def block(self, b, heading='h3'):
        bid = e(b.get('id'))
        title = e(b.get('title'))
        if b.get('items'):
            content = '<ul>' + ''.join(f'<li>{e(i)}</li>' for i in b['items']) + '</ul>'
        else:
            content = b.get('html') or ''
        if b.get('variant') == 'disclosure':
            return f'<details class="sp-disclosure" id="{bid}"><summary>{title}</summary><div class="sp-rich">{content}</div></details>'
        if b.get('type') == 'warning':
            return f'<aside class="sp-warn" id="{bid}"><strong>{title}</strong><div class="sp-rich">{content}</div></aside>'
        return f'<article class="sp-card" id="{bid}"><{heading}>{title}</{heading}><div class="sp-rich">{content}</div></article>'

    def steps(self, b):
        if b.get('items'):
            return '<ol class="sp-steps">' + ''.join(f'<li>{e(i)}</li>' for i in b['items']) + '</ol>'
        html = b.get('html') or ''
        html = re.sub(r'<ol class="of-number-list">', '<ol class="sp-steps">', html)
        return f'<div class="sp-rich">{html}</div>'

    def tutorial(self, lang, v, ed, cover, has_tutorial_id):
        ui = UI[lang]
        tut = ed.get('tutorial') or {}
        vid = youtube_id(tut.get('url'))
        if not vid or tut.get('show_in_article') is False:
            return ''
        start = int(tut.get('start_seconds') or 0)
        label = fmt(ui['tutorial_from'], time=clock(start)) if start else ui['watch_tutorial']
        ext = f'https://www.youtube.com/watch?v={vid}' + (f'&t={start}s' if start else '')
        tid = '' if has_tutorial_id else ' id="tutorial"'
        return (f'<figure class="sp-tutorial"{tid}><div class="sp-official sp-video" data-sp-video-box>'
                + self.picture(cover, '', 1280, 720, '(max-width:665px) 92vw, 650px', (480, 640, 960)) +
                f'<button type="button" class="sp-play" data-sp-video="{e(vid)}" data-start="{start}" data-title="{e(fmt(ui["video_title"], title=strip_title(v["title"])))}">'
                f'<span aria-hidden="true">▶</span>　<span dir="auto">{e(label)}</span></button></div>'
                f'<figcaption><a href="{e(ext)}" target="_blank" rel="noopener noreferrer">{e(ui["youtube"])}<span class="sp-sr"> ({e(ui["new_tab"])})</span></a></figcaption></figure>')

    # ── Imágenes con variantes WebP (`<nombre>-<ancho>.webp` junto al original) ──
    def picture(self, src, alt, width, height, sizes, widths=(320, 480, 640, 960), eager=False, cls=''):
        stem = (src or '').rsplit('.', 1)[0]
        found = [(f'{stem}-{w}.webp', w) for w in widths if src and (self.root / f'{stem}-{w}.webp'.lstrip('/')).is_file()]
        load = ' fetchpriority="high" decoding="async"' if eager else ' loading="lazy" decoding="async"'
        cls_attr = f' class="{cls}"' if cls else ''
        fallback = found[-1][0] if found else src
        img = f'<img{cls_attr} src="{e(fallback)}" alt="{e(alt)}" width="{width}" height="{height}"{load}>'
        if not found:
            return img
        srcset = ', '.join(f'{quote(u, safe="/")} {w}w' for u, w in found)
        return f'<picture><source type="image/webp" srcset="{e(srcset)}" sizes="{e(sizes)}">{img}</picture>'

    # ── 03 / 04 · Publicaciones de plataforma (Patch de PC, Option File de PlayStation y kits) ──
    NEWS_KEYS = ('plantillas', 'apariencia', 'datos', 'enfoque-v4', 'destacados', 'compatibilidad')
    LEAGUE_KEYS = ('ligas-europa', 'otros-europa', 'sudamerica', 'libertadores', 'competiciones', 'mundo')

    @staticmethod
    def block_key(b):
        """Clave estable del bloque, sin el prefijo de plataforma (pc-/ps-)."""
        return re.sub(r'^(?:pc|ps)-', '', b.get('id') or '')

    @staticmethod
    def demote(html):
        """Dentro de un desplegable la jerarquía empieza en H3: H2→H3, H3→H4."""
        html = re.sub(r'<(/?)h3\b', r'<\1h4', html or '')
        return re.sub(r'<(/?)h2\b', r'<\1h3', html)

    def entry(self, b, heading='h4'):
        """Bloque de contenido como texto abierto: título, párrafos y listas, sin recuadro."""
        bid = e(b.get('id'))
        content = ('<ul>' + ''.join(f'<li>{e(i)}</li>' for i in b['items']) + '</ul>') if b.get('items') else (b.get('html') or '')
        title = f'<{heading}>{e(b.get("title"))}</{heading}>' if heading and b.get('title') else ''
        return f'<div class="sp-entry" id="{bid}">{title}<div class="sp-rich">{content}</div></div>'

    def part_buttons(self, lang, files, outline=False):
        ui = UI[lang]
        prov = provider(files[0].get('url')) if files else ''
        out = []
        for i, f in enumerate(files, 1):
            name = f.get('name', '')
            label = fmt(ui['part'], n=i)
            if len(files) == 1:
                ext = re.search(r'\.(rar|zip|7z|cpk)(?:\.html)?$', f.get('url', ''), re.I)
                label = ui['download_one'] + (' ' + ext.group(1).upper() if ext else '')
            detail = name.split(' — ', 1)[1] if ' — ' in name else ''
            sr = (' — ' + detail if detail else '') + f' ({prov}, {ui["new_tab"]})'
            cls = 'sp-btn sp-alt' if outline else 'sp-btn'
            out.append(f'<a class="{cls}" href="{e(f.get("url"))}" target="_blank" rel="noopener noreferrer"><span>{e(label)}</span>'
                       f'<span class="sp-sr">{e(sr)}</span> <b aria-hidden="true">↗</b></a>')
        return '<div class="sp-buttons sp-parts">' + ''.join(out) + '</div>'

    def mirrors(self, lang, files):
        ui = UI[lang]
        found = [(i, mm) for i, f in enumerate(files, 1) for mm in (f.get('mirrors') or []) if mm.get('url')]
        if not found:
            return ''
        return '<p class="sp-mirrors">' + ' '.join(
            f'<a class="sp-text-link" href="{e(mm["url"])}" target="_blank" rel="noopener noreferrer">{e(mm.get("name") or ui["mirror"])}'
            f'{"" if len(files) == 1 else " · " + e(fmt(ui["part"], n=i))}<span class="sp-sr"> ({e(ui["new_tab"])})</span> ↗</a>' for i, mm in found) + '</p>'

    def password(self, lang, download):
        ui = UI[lang]
        pw = download.get('password') or ''
        if not pw:
            return ''
        return (f'<div class="sp-password" role="group" aria-label="{e(ui["password"])}"><strong>{e(ui["password"])}</strong> '
                f'<bdi dir="ltr" class="sp-password-value">{e(pw)}</bdi> '
                f'<button type="button" data-copy-password="{e(pw)}" data-copied="{e(ui["copied"])}" data-copy-error="{e(ui["copy_error"])}">{e(ui["copy"])}</button>'
                f'<span class="sp-copy-status" aria-live="polite"></span></div>')

    def files_meta(self, lang, files):
        ui = UI[lang]
        prov = provider(files[0].get('url'))
        return fmt(ui['parts_needed'], provider=prov, n=len(files)) if len(files) > 1 else fmt(ui['single_file'], provider=prov)

    def downloads_section(self, lang, ed, primary, others, face, notices, dist_blocks, install_html):
        """Un único apartado: paquete principal, contraseña, Face Pack compatible, correcciones y detalles."""
        ui = UI[lang]
        out = [f'<h2 id="descarga-title">{e(ui["downloads"])}</h2>']
        if primary and primary.get('files'):
            files = primary['files']
            out.append(f'<div class="sp-package"><h3>{e(ui["main_package"])}</h3><p class="sp-files-meta">{e(self.files_meta(lang, files))}</p>'
                       + self.part_buttons(lang, files) + self.mirrors(lang, files) + self.password(lang, primary)
                       + (f'<p class="sp-note-warn">{e(primary["warnings"])}</p>' if primary.get('warnings') else '') + '</div>')
        if face:
            fp, d = face
            files = d.get('files', [])
            note = fmt(ui['fp_note'], n=len(files)) if len(files) > 1 else ui['fp_note_one']
            out.append(f'<div class="sp-face" id="download-{e(d["id"])}"><h3>{e(fp["title"])} <em class="sp-tag">{e(ui["optional"])}</em></h3>'
                       f'<p>{e(note)}</p>' + self.part_buttons(lang, files, outline=True) + self.mirrors(lang, files)
                       + f'<a class="sp-text-link" href="{sp(lang, "face-packs/" + fp["slug"] + "/")}">{e(fmt(ui["fp_page"], t=fp["title"]))}</a></div>')
        extra = []
        for d in others:
            files = d.get('files', [])
            if not files:
                continue
            label = ui.get('kind_' + d.get('kind', 'addon'), ui['kind_addon'])
            notes = ''.join(f'<p>{e(d[k])}</p>' for k in ('description', 'compatibility') if d.get(k))
            if d.get('instructions'):
                notes += f'<div class="sp-rich">{d["instructions"]}</div>'
            extra.append(f'<div class="sp-extra" id="download-{e(d["id"])}"><h4>{e(label)} · {e(d.get("name", ""))}</h4>'
                         f'<p class="sp-files-meta">{e(self.files_meta(lang, files))}</p>' + self.part_buttons(lang, files, outline=True)
                         + self.mirrors(lang, files) + self.password(lang, d)
                         + (f'<p class="sp-note-warn">{e(d["warnings"])}</p>' if d.get('warnings') else '') + notes + '</div>')
        if notices or extra:
            out.append(f'<div class="sp-fixes"><h3>{e(ui["fixes"])}</h3>{notices}{"".join(extra)}</div>')
        notes = []
        if primary:
            if ed.get('download_intro'):
                notes.append(f'<p>{e(ed["download_intro"])}</p>')
            if primary.get('description'):
                notes.append(f'<p>{e(primary["description"])}</p>')
            compat = primary.get('compatibility') or ''
            if compat and compat not in install_html:
                notes.append(f'<p class="sp-compat">{e(compat)}</p>')
            instr = primary.get('instructions') or ''
            if instr and re.sub(r'<[^>]+>', '', instr).strip() not in re.sub(r'<[^>]+>', '', install_html):
                notes.append(f'<div class="sp-rich">{instr}</div>')
        notes += [self.entry(b, 'h4') for b in dist_blocks]
        if notes:
            out.append(f'<details class="sp-download-details"><summary>{e(ui["details"])}</summary><div class="sp-download-notes">{"".join(notes)}</div></details>')
        return f'<section class="sp-post-section sp-downloads" id="descarga" aria-labelledby="descarga-title">{"".join(out)}</section>'

    def notices(self, lang, ed):
        out = []
        for n in self.catalog.get('notices', {}).get(ed['id'], []):
            text = e(self.tr(n['text'], lang)).replace('{time}', f'<time datetime="{e(n["datetime"])}" dir="ltr">{e(n["time_label"])}</time>')
            tid = 'libertadores-fix-title' if n['id'] == 'correccion-libertadores' else n['id'] + '-title'  # ancla histórica
            out.append(f'<aside class="sp-warn sp-fix" id="{e(n["id"])}" aria-labelledby="{e(tid)}"><strong id="{e(tid)}">{e(self.tr(n["title"], lang))}</strong>'
                       f'<p>{text}</p><p><a class="sp-text-link" href="{e(n["url"])}" target="_blank" rel="noopener noreferrer"><span>{e(self.tr(n["action"], lang))}</span>'
                       f'<span class="sp-sr"> ({e(provider(n["url"]))}, {e(UI[lang]["new_tab"])})</span>&nbsp;<b aria-hidden="true">↗</b></a></p></aside>')
        return ''.join(out)

    def platform_page(self, lang, vid, eid):
        ui = UI[lang]
        model, releases, addons, latest = self.data(lang)
        v = next(x for x in model['versions'] if x['id'] == vid)
        ed = next(x for x in v['editions'] if x['id'] == eid)
        kits = v.get('kind') == 'addon' or ed['platform'] == 'all'
        pc = ed['platform'] == 'pc'
        rel = platform_rel(v, ed)
        launch = launch_for(v, ed)
        if launch:  # versión con página de lanzamiento propia (Recursos/Spider-Patch/lanzamiento-*.json)
            show = LaunchPage(self, lang, v, ed, launch, ui, sp, version_rel, platform_rel, provider, youtube_id)
            title, desc = show.seo()
            return self.page(lang, rel, 'launch', title, desc, show.body(), latest_og(v), show.graph(SITE), 'launch sp-view-post',
                             head=f'\n  <link rel="stylesheet" href="/css/spider-patch-launch.css?v={LAUNCH_VERSION}">')
        cover = ed.get('cover') or v.get('cover') or ''
        if kits:
            title, desc = (fmt(x, s=v['season_id']) for x in META[lang]['kits'])
            h1 = strip_title(v['title'])
            kicker = f'Spider Patch{SEP}{e(v["season_id"])}{SEP}PES 2018'
            lead = fmt(ui['lead_kits'], platforms=' / '.join(ed.get('platforms') or ['PC', 'PS4', 'PS5']))
            view, back = 'kits', ''
        else:
            title, desc = (fmt(x, s=v['season_id'], v=v['version']) for x in META[lang]['pc' if pc else 'ps'])
            h1 = ui['h1_pc'] if pc else ui['h1_ps']
            kicker = f'Spider Patch {e(v["version"])}{SEP}{e(v["season_id"])}{SEP}PES 2018'
            lead = ui['lead_pc'] if pc else ui['lead_ps']
            view = 'pc' if pc else 'console'
            back = f'<a class="sp-text-link sp-back-link" href="{sp(lang, version_rel(v))}">{e(fmt(ui["see_content"], v=v["version"]))}</a>'
        art = self.picture(cover, strip_title(v['title']), 1280, 720, '(max-width:665px) 92vw, (max-width:1146px) 39vw, 445px', (480, 640, 960), eager=True) if cover else ''
        parts = [f'<div class="sp-article" id="{e(ed["slug"])}"><div class="sp-post">',
                 f'<header class="sp-opening" aria-labelledby="sp-title"><div><small>{kicker}</small><h1 id="sp-title">{e(h1)}</h1><p>{e(lead)}</p>{back}</div>'
                 + (f'<div class="sp-opening-art">{art}</div>' if art else '') + '</header>']
        pending = self.pending(lang, v['id'])
        src = ' lang="es" dir="ltr"' if pending else ''
        if pending:
            parts.append(self.pending_notice(lang))
        if latest and not kits and v['id'] != latest['id']:
            current = self.latest_platform(latest, ed['platform'])
            if current:
                parts.append(f'<p class="sp-old-notice" role="note">{e(fmt(ui["viewing_old"], season=v["season_id"], v=v["version"]))} '
                             f'<a href="{sp(lang, platform_rel(latest, current))}">{e(ui["current"])}</a></p>')
        # Datos
        downloads = [d for d in ed.get('downloads', []) if d.get('status', 'published') == 'published' or self.preview]
        packs = {fp.get('download_id'): fp for fp in self.catalog.get('face_packs', [])}
        primary = next((d for d in downloads if d.get('kind') == 'complete'), None) or next((d for d in downloads if d['id'] not in packs), None)
        face = None
        if pc:  # Face Pack sólo con relación expresa, publicado y para esta edición de PC
            for d in downloads:
                fp = packs.get(d['id'])
                if fp and fp.get('status') == 'published' and fp.get('download_id') and fp.get('base_edition') == ed['id'] and d.get('files'):
                    face = (fp, d)
                    break
        others = [d for d in downloads if d is not primary and d['id'] not in packs]
        blocks = ed.get('blocks', [])
        install = [b for b in blocks if b.get('type') == 'instructions']
        warnings = [b for b in blocks if b.get('type') == 'warning']
        disclosures = [b for b in blocks if b.get('variant') == 'disclosure' and b.get('type') != 'instructions']
        content = [b for b in blocks if b.get('type') not in ('warning', 'instructions') and b.get('variant') != 'disclosure']
        intro_more = [b for b in content if self.block_key(b) == 'introduccion']
        dist = [b for b in content if self.block_key(b) == 'descargas']
        news = sorted((b for b in content if self.block_key(b) in self.NEWS_KEYS), key=lambda b: self.NEWS_KEYS.index(self.block_key(b)))
        leagues = sorted((b for b in content if self.block_key(b) in self.LEAGUE_KEYS), key=lambda b: self.LEAGUE_KEYS.index(self.block_key(b)))
        grouped = {id(b) for b in intro_more + dist + news + leagues}
        loose = [b for b in content if id(b) not in grouped]
        # Instalación (se arma antes para no repetir textos en los detalles de descarga)
        steps_from_download = None
        if primary and primary.get('instructions') and not install:
            steps_from_download = sentences(primary['instructions'])
        steps = ''.join(f'<div class="sp-install-block" id="{e(b["id"])}">{self.steps(b)}</div>' for b in install)
        if steps_from_download:
            steps += '<ol class="sp-steps">' + ''.join(f'<li>{x}</li>' for x in steps_from_download) + '</ol>'
        has_tutorial_id = any('id="tutorial"' in (b.get('html') or '') for b in blocks)
        video = self.tutorial(lang, v, ed, cover, has_tutorial_id)
        caution = ''.join(self.block(b) for b in warnings)
        install_html = steps + caution
        # Qué incluye
        intro = []
        if ed.get('description'):
            intro.append(f'<p class="sp-lead">{e(ed["description"])}</p>')
        for b in intro_more:
            intro.append(f'<details class="sp-more-text" id="{e(b["id"])}"><summary>{e(b.get("title"))}</summary><div class="sp-rich">{b.get("html") or ""}</div></details>')
        for b in loose:
            intro.append(self.entry(b, None if b.get('id') == 'contenido' else 'h3'))
        if news:
            intro.append(f'<h3>{e(ui["group_news"])}</h3>' + ''.join(self.entry(b) for b in news))
        regions = self.regions(lang, v, tag='p')
        if leagues or (regions and news):
            intro.append(f'<h3>{e(ui["group_leagues"])}</h3>{regions}' + ''.join(self.entry(b) for b in leagues))
        sections = []
        toc = []
        if intro:
            sections.append(f'<section class="sp-post-section" id="introduccion"{src} aria-labelledby="introduccion-title"><h2 id="introduccion-title">{e(ui["included"])}</h2>{"".join(intro)}</section>')
            toc.append(('introduccion', ui['toc_included'], ''))
        if primary or face or others:
            sections.append(self.downloads_section(lang, ed, primary, others, face, self.notices(lang, ed), dist, install_html))
            toc.append(('descarga', ui['toc_download'], ' class="sp-toc-key"'))
        if steps or video or caution:
            figure = f'<div class="sp-post-video">{video}</div>' if video else ''
            sections.append(f'<section class="sp-post-section" id="como-instalar"{src} aria-labelledby="como-instalar-title"><h2 id="como-instalar-title">{e(ui["install"])}</h2>{caution}{steps}{figure}</section>')
            toc.append(('como-instalar', ui['toc_install'], ''))
        if disclosures:
            sections.append(f'<section class="sp-post-section sp-disclosures"{src}>' + ''.join(
                f'<details class="sp-disclosure" id="{e(b["id"])}"><summary>{e(b.get("title"))}</summary><div class="sp-rich">{self.demote(b.get("html") or "")}</div></details>'
                for b in disclosures) + '</section>')
        if ed.get('comments_id'):
            sections.append(f'<section class="sp-post-section sp-community" aria-labelledby="comunidad-title"><h2 id="comunidad-title">{e(ui["community"])}</h2>'
                            f'<section aria-label="{e(ui["comments_label"])}" class="sp-comments" data-laqp-comments="" data-page-id="{e(ed["comments_id"])}" data-page-type="download" id="comentarios" tabindex="-1">'
                            f'<h3>{e(ui["comments"])}</h3><p class="sp-comments-placeholder">{e(ui["comments_off"])}</p><noscript><p>{e(ui["comments_js"])}</p></noscript></section></section>')
        if len(toc) > 1:
            parts.append(f'<nav class="sp-toc" aria-label="{e(ui["toc"])}">' + ''.join(
                f'<a href="#{hid}"{cls}>{e(label)} <span aria-hidden="true">↓</span></a>' for hid, label, cls in toc) + '</nav>')
        parts.append('<div class="sp-reading">' + ''.join(sections) + '</div></div></div>')
        name = h1 + ('' if kits else ' · ' + strip_title(v['title']))
        graph = {'@type': 'WebPage', 'name': name, 'description': ed.get('description', '') or desc,
                 'breadcrumb': {'@type': 'BreadcrumbList', 'itemListElement': [
                     {'@type': 'ListItem', 'position': 1, 'name': 'Spider Patch', 'item': SITE + sp(lang)},
                     {'@type': 'ListItem', 'position': 2, 'name': strip_title(v['title']), 'item': SITE + sp(lang, version_rel(v))}]
                     + ([] if kits else [{'@type': 'ListItem', 'position': 3, 'name': h1, 'item': SITE + sp(lang, rel)}])}}
        if cover:
            graph['primaryImageOfPage'] = {'@type': 'ImageObject', 'url': SITE + quote(cover, safe='/'), 'width': 1280, 'height': 720}
        if v.get('published_at'):
            graph['datePublished'] = v['published_at']
        if v.get('updated_at'):
            graph['dateModified'] = v['updated_at']
        return self.page(lang, rel, view, title, desc, ''.join(p for p in parts if p), latest_og(v), graph, view + ' sp-view-post')

    # ── 05 / 06 · Face Packs ──
    def face_catalog(self, lang):
        ui = UI[lang]
        model, releases, addons, latest = self.data(lang)
        title, desc = META[lang]['facepacks']
        pc = self.latest_platform(latest, 'pc')
        link = f'<a class="sp-pill" href="{sp(lang, platform_rel(latest, pc))}">{e(ui["fp_patch"])}</a>' if pc else ''
        parts = [f'<section class="sp-machine sp-facial" aria-labelledby="sp-title"><div><small>{e(ui["fp_kicker"])}</small><h1 id="sp-title">Face Packs</h1>'
                 f'<p>{e(ui["fp_lead"])}</p>{link}</div><img src="{ILLUSTRATION}rostro.svg" alt="" width="320" height="280" decoding="async"></section>']
        cards, privates, items = [], [], []
        for fp, ref in self.face_packs(model):
            if fp.get('status') != 'published':
                privates.append(f'<aside class="sp-warn"><strong>{e(fp["slug"].upper())}{SEP}{e(ui["private"])}</strong><p>{e(self.tr(fp.get("announcement"), lang))}</p></aside>')
                continue
            v = ref[0] if ref else next((x for x in releases if x['id'] == fp.get('version_id')), None)
            url = sp(lang, 'face-packs/' + fp['slug'] + '/')
            cards.append(f'<div class="sp-edition"><div><small>{e(fmt(ui["fp_card"], v=v["version"]) if v else "PC" + SEP + PACK[lang]["soon"] if not fp.get("files") else "PC")}</small><h2>{e(fp["title"])}</h2>'
                         f'<p>{e(self.tr(fp.get("parts_note"), lang))}</p></div><a class="sp-btn" href="{url}"><span>{e(fmt(ui["fp_view"], t=fp["title"]))}</span> <b aria-hidden="true">↗</b></a></div>')
            items.append({'@type': 'ListItem', 'position': len(items) + 1, 'url': SITE + url, 'name': fp['title']})
        if cards:
            parts.append(f'<section class="sp-section">{self.line(ui["fp_available"])}' + ''.join(cards) + '</section>')
        parts.extend(privates)
        graph = {'@type': 'CollectionPage', 'name': 'Face Packs', 'description': desc, 'mainEntity': {'@type': 'ItemList', 'itemListElement': items}}
        return self.page(lang, 'face-packs/', 'facepacks', title, desc, ''.join(parts), latest_og(latest), graph, 'facepacks')

    def face_pack(self, lang, fp_id):
        ui = UI[lang]
        model, releases, addons, latest = self.data(lang)
        fp, ref = next((f, r) for f, r in self.face_packs(model) if f['id'] == fp_id)
        v, base, download = ref
        title, desc = (fmt(x, t=fp['title'], s=v['season_id'], v=v['version']) for x in META[lang]['facepack'])
        base_url = sp(lang, platform_rel(v, base))
        parts = [f'<section class="sp-machine sp-facial" aria-labelledby="sp-title"><div><small>{e(ui["fp_kicker"])}</small><h1 id="sp-title">{e(fp["title"])}</h1>'
                 f'<p>{e(fmt(ui["fpd_lead"], v=v["version"]))}</p><a class="sp-pill" href="{base_url}">{e(fmt(ui["fpd_get"], v=v["version"]))}</a></div>'
                 f'<img src="{ILLUSTRATION}rostro.svg" alt="" width="320" height="280" decoding="async"></section>']
        parts.append(self.files_block(lang, base, download, equal=True))
        steps = sentences(download.get('instructions'))
        if steps:
            body = '<ol class="sp-steps">' + ''.join(f'<li>{s}</li>' for s in steps) + '</ol>'
        elif download.get('instructions'):
            body = f'<div class="sp-rich">{download["instructions"]}</div>'
        else:
            body = ''
        if body:
            parts.append(f'<section class="sp-section" id="instalacion">{self.line(ui["installation"])}{body}</section>')
        parts.append(f'<section class="sp-section">{self.line(ui["all_versions"].rstrip(" →←"))}<a class="sp-text-link" href="{sp(lang, "face-packs/")}">{e(ui["fp_catalog"])}</a></section>')
        graph = {'@type': 'WebPage', 'name': fp['title'], 'description': desc}
        return self.page(lang, 'face-packs/' + fp['slug'] + '/', 'facepack', title, desc, ''.join(parts), latest_og(v), graph, 'facepack')

    def player_pack(self, lang, fp):
        """Face Pack con lista de jugadores. La lista vive una sola vez en database/facepacks y la leen los cinco idiomas."""
        ui, t = UI[lang], PACK[lang]
        latest = self.data(lang)[3]
        steps = lambda key: (fp.get(key) or {}).get(lang) or []
        number = t['lead'].split(' ')[0]
        parts = [f'<section class="sp-machine sp-facial" aria-labelledby="sp-title"><div><small>{e(ui["fp_kicker"])}</small><h1 id="sp-title">{e(fp["title"])}</h1>'
                 f'<p>{e(t["lead"])}</p><a class="sp-pill" href="#jugadores">{e(t["jump"])}</a></div>'
                 f'<img src="{ILLUSTRATION}rostro.svg" alt="" width="320" height="280" decoding="async"></section>']
        if fp.get('files'):
            parts.append(self.files_block(lang, {}, {'files': fp['files'], 'password': fp.get('password')}, equal=True))
        else:
            parts.append(f'<section class="sp-files-wrap" id="descarga" aria-labelledby="descarga-title"><div class="sp-files"><div><h2 id="descarga-title">{e(t["files"])}</h2>'
                         f'<p>{e(t["soon_text"])}</p></div><div class="sp-buttons"><button type="button" class="sp-btn" disabled>{e(t["soon"])}</button></div></div></section>')
        parts.append(f'<section class="sp-section">{self.line(t["about"])}<p class="sp-pack-text">{e(t["text"])}</p>'
                     f'<dl class="sp-pack-facts"><div><dt>{e(t["faces"])}</dt><dd>{e(number)}</dd></div><div><dt>{e(t["platform"])}</dt><dd><bdi>PES 2018 · PC</bdi></dd></div></dl></section>')
        shots = ''.join(f'<img src="{e(x["src"])}" alt="{e(self.tr(x.get("alt"), lang))}" width="1280" height="720" loading="lazy" decoding="async">' for x in fp.get('gallery') or [])
        if shots or not fp.get('files'):  # con el paquete publicado, la sección aparece recién cuando hay imágenes
            parts.append(f'<section class="sp-section">{self.line(t["images"])}' + (f'<div class="sp-pack-shots">{shots}</div>' if shots else
                         f'<div class="sp-pack-empty"><img src="{ILLUSTRATION}rostro.svg" alt="" width="160" height="140" loading="lazy" decoding="async"><p>{e(t["images_soon"])}</p></div>') + '</section>')
        facts = [t['c1'], *(steps('requirements') or ([] if steps('install') else [t['c2']]))]
        parts.append(f'<section class="sp-section" id="instalacion">{self.line(t["compat"])}<ul class="sp-pack-list">' + ''.join(f'<li>{e(x)}</li>' for x in facts) + '</ul>'
                     + ('<ol class="sp-steps">' + ''.join(f'<li>{e(x)}</li>' for x in steps('install')) + '</ol>' if steps('install') else '') + '</section>')
        parts.append(f'<section class="sp-section" id="jugadores">{self.line(t["players"])}'
                     f'<div class="sp-buttons sp-pack-lists"><a class="sp-btn sp-alt" href="{e(fp["players_txt"])}" download>{e(t["txt"])}</a><a class="sp-btn sp-alt" href="{e(fp["players"])}" download>{e(t["csv"])}</a></div>'
                     f'<noscript><p>{e(t["nojs"])}</p></noscript>'
                     f'<div class="sp-song-search" data-sp-players="{e(fp["players"])}" data-count="{e(t["count"])}" data-none="{e(t["none"])}" data-unnamed="{e(t["unnamed"])}" data-fail="{e(t["fail"])}" hidden>'
                     f'<label for="sp-player-query">{e(t["search"])}</label><div><input id="sp-player-query" type="search" autocomplete="off" spellcheck="false"></div>'
                     f'<p class="sp-search-status" aria-live="polite">{e(t["load"])}</p></div><ul class="sp-players" tabindex="0" aria-label="{e(t["players"])}" hidden></ul></section>')
        parts.append(f'<section class="sp-section">{self.line(ui["all_versions"].rstrip(" →←"))}<a class="sp-text-link" href="{sp(lang, "face-packs/")}">{e(ui["fp_catalog"])}</a></section>')
        parts.append(f'<script src="/js/face-pack-list.js?v={PACK_VERSION}" defer></script>')
        graph = {'@type': 'WebPage', 'name': fp['title'], 'description': t['desc'], 'about': {'@type': 'VideoGame', 'name': 'PES 2018', 'gamePlatform': 'PC'}}
        return self.page(lang, 'face-packs/' + fp['slug'] + '/', 'facepack', t['title'], t['desc'], ''.join(parts), latest_og(latest), graph, 'facepack')

    # ── 07–11 · Soundtracks: biblioteca musical ──
    FAMILIES = ('tematicos', 'spider-patch', 'clasicos')
    CARD_SIZES = '(max-width:345px) 92vw, (max-width:960px) 46vw, 280px'

    def art(self, s, lang):
        """Carátula de borrador (vista previa privada): arte provisional dibujado con CSS."""
        if s.get('cover'):
            return (f'<div class="sp-art sp-a0">' + self.picture(s['cover'], self.tr(s.get('cover_alt'), lang), s.get('cover_width', 1600), s.get('cover_height', 900),
                                                                  self.CARD_SIZES, (320, 480, 640)) + '</div>')
        style = {'pes-2013': 'sp-a1', 'fifa-21': 'sp-a2', 'spider-patch-v3': 'sp-a3'}.get(s['id'], 'sp-a1')
        label = {'pes-2013': 'PES<br>2013', 'fifa-21': 'FIFA 21', 'spider-patch-v3': 'SOUND<br>TRACK V3'}.get(s['id'], e(s['title']))
        tag = 'SOUNDTRACK' if s.get('status') == 'published' else 'DEMO'
        return f'<div class="sp-art {style}" aria-hidden="true"><b>{label}</b><i>LAQP{SEP}{tag}</i></div>'

    def record_card(self, lang, s, tone, heading='h2', teaser=True):
        ui = UI[lang]
        count = len(s.get('tracks', []))
        family = s.get('family', '')
        cover = self.picture(s['cover'], '', s.get('cover_width', 1672), s.get('cover_height', 941), self.CARD_SIZES, (320, 480, 640)) if s.get('cover') else self.art(s, lang)
        arrow = '↖' if lang == 'ar' else '↗'
        return (f'<a class="sp-record tone{tone}" href="{sp(lang, "soundtracks/" + s["slug"] + "/")}" data-family="{e(family)}">'
                f'<span class="sp-record-art">{cover}</span><span class="sp-record-text"><small>{e(ui.get("fam_" + family) or self.tr(s.get("theme"), lang))}</small>'
                f'<{heading}>{e(s["title"])}</{heading}><span class="sp-record-count">{e(fmt(ui["songs_n"], n=count))}</span></span>'
                + (f'<span class="sp-record-teaser">{e(self.tr(s.get("teaser"), lang))}</span>' if teaser else '')
                + f'<b>{e(ui["view_release"])} <span aria-hidden="true">{arrow}</span></b></a>')

    def music_catalog(self, lang):
        ui = UI[lang]
        title, desc = META[lang]['soundtracks']
        published = [s for s in self.soundtracks() if s.get('status') == 'published']
        drafts = [s for s in self.soundtracks() if s.get('status') != 'published']
        parts = [f'<header class="sp-mast" aria-labelledby="sp-title"><div><small>LAqP{SEP}{e(ui["library"])}</small><h1 id="sp-title">{e(ui["st_h1"])}</h1>'
                 f'<p>{e(ui["st_lead"])}</p></div><span class="sp-vinyl" aria-hidden="true"></span></header>']
        families = [f for f in self.FAMILIES if any(s.get('family') == f for s in published)]
        if len(families) > 1:
            buttons = [f'<button type="button" data-sp-filter="" aria-pressed="true">{e(ui["filter_all"])}</button>']
            buttons += [f'<button type="button" data-sp-filter="{e(f)}" aria-pressed="false">{e(ui["fam_" + f])}</button>' for f in families]
            parts.append(f'<div class="sp-filters" role="group" aria-label="{e(ui["filters"])}" data-sp-filters hidden>{"".join(buttons)}</div>')
        items = []
        cards = []
        for i, s in enumerate(published):
            cards.append(self.record_card(lang, s, i % 4))
            items.append({'@type': 'ListItem', 'position': i + 1, 'url': SITE + sp(lang, 'soundtracks/' + s['slug'] + '/'), 'name': s['title']})
        parts.append(f'<section class="sp-shelf" id="soundtracks-list" aria-label="{e(ui["st_h1"])}">{"".join(cards)}</section>')
        if drafts:
            cards = ''.join(f'<a href="{sp(lang, "soundtracks/" + s["slug"] + "/")}">{self.art(s, lang)}<h3>{e(s["title"])}</h3><small>{e(ui["draft"])}</small></a>' for s in drafts)
            parts.append(f'<section class="sp-section">{self.line(ui["st_preparing"])}<div class="sp-collection">{cards}</div></section>')
        parts.append(f'<p class="sp-shelf-more"><a class="sp-text-link" href="{sp(lang)}">{e(ui["know_sp"])}</a></p>')
        graph = {'@type': 'CollectionPage', 'name': 'Soundtracks', 'description': desc, 'mainEntity': {'@type': 'ItemList', 'itemListElement': items}}
        return self.page(lang, 'soundtracks/', 'soundtracks', title, desc, ''.join(parts), OG + 'rock-nacional.jpg', graph, 'soundtracks sp-view-library')

    def silent_note(self, s, lang):
        """Pistas de relleno de un CPK (PES 2013): no se listan; el aviso va siempre bajo la lista y antes de la descarga."""
        ui = UI[lang]
        silent = int(s.get('silent_tracks') or 0)
        if not silent:
            return ''
        head = fmt(ui['silent_head'], n=len(s.get('tracks', [])), t=s['title'], s=silent)
        return (f'<aside class="sp-silent-note" aria-labelledby="sp-silent-title"><h3 id="sp-silent-title">{e(ui["important"])}</h3>'
                f'<p class="sp-silent-head"><strong>{e(head)}</strong></p><p>{e(ui["silent_body"])}</p></aside>')

    def music_page(self, lang, sid):
        ui = UI[lang]
        s = next(x for x in self.soundtracks() if x['id'] == sid)
        tracks = s.get('tracks', [])
        count = len(tracks)
        title, desc = (fmt(x, t=s['title'], n=count) for x in META[lang]['soundtrack'])
        draft = s.get('status') != 'published'
        published = [x for x in self.soundtracks() if x.get('status') == 'published']
        tone = next((i % 4 for i, x in enumerate(published) if x['id'] == sid), 0)
        meta = e(self.tr(s.get('theme'), lang))
        meta = (e(ui['draft']) + ' · ' + meta) if draft else (meta + ' · ' + e(s.get('platform', 'PC')) + (' · ' + e(fmt(ui['songs_n'], n=count)) if count else ''))
        dl = s.get('download') or {}
        actions = ''
        if draft:
            actions = f'<small class="sp-draft-note">{e(ui["draft_note"])}</small>'
        else:
            if dl.get('url'):
                actions += f'<a class="sp-jump" href="#descarga">{e(ui["jump_download"])} <span aria-hidden="true">↓</span></a>'
            if s.get('spotify'):
                actions += (f'<a class="sp-text-link sp-spotify" id="spotify" href="{e(s["spotify"])}" target="_blank" rel="noopener noreferrer">Spotify <span aria-hidden="true">↗</span>'
                            f'<span class="sp-sr"> — {e(fmt(ui["spotify_sr"], t=s["title"]))} ({e(ui["new_tab"])})</span></a>')
        art = (self.picture(s['cover'], self.tr(s.get('cover_alt'), lang), s.get('cover_width', 1672), s.get('cover_height', 941),
                            '(max-width:620px) 92vw, (max-width:960px) 34vw, 360px', (320, 480, 640), eager=True) if s.get('cover') else self.art(s, lang))
        back = '›' if lang == 'ar' else '‹'
        parts = [f'<a class="sp-back" href="{sp(lang, "soundtracks/")}"><span aria-hidden="true">{back}</span>　Soundtracks</a>',
                 f'<section class="sp-record-hero tone{tone}" aria-labelledby="sp-title"><div class="sp-record-cover">{art}</div>'
                 f'<div><small>{meta}</small><h1 id="sp-title">{e(s["title"])}</h1><p>{e(ui["rock_lead"])}</p><div class="sp-album-actions">{actions}</div></div></section>']
        body = []
        if tracks:
            search = (f'<div class="sp-song-search" id="sp-song-search" data-sp-search hidden><label class="sp-sr" for="sp-song-query">{e(ui["search_label"])}</label>'
                      f'<input type="search" id="sp-song-query" autocomplete="off" placeholder="{e(ui["search_label"])}" data-count="{e(ui["search_count"])}" data-none="{e(ui["search_none"])}">'
                      f'<button type="button" data-sp-search-clear hidden>{e(ui["search_clear"])}</button></div>')
            rows = ''.join(f'<li><span class="sp-num" aria-hidden="true">{i:02d}</span><b><bdi>{e(t)}</bdi></b><span><bdi>{e(a)}</bdi></span></li>' for i, (t, a) in enumerate(tracks, 1))
            body.append(f'<section class="sp-tracks" id="canciones" aria-labelledby="canciones-title"><div class="sp-tracks-bar"><h2 id="canciones-title">{e(ui["songs"])}</h2>{search}</div>'
                        f'<div class="sp-tracks-head" aria-hidden="true"><span>#</span><span>{e(ui["col_track"])}</span><span>{e(ui["col_artist"])}</span></div>'
                        f'<ol class="sp-songs">{rows}</ol><p class="sp-search-status" role="status"></p>{self.silent_note(s, lang)}</section>')
        if dl.get('url') and not draft:
            body.append(f'<section class="sp-record-files" id="archivo" aria-labelledby="archivo-title"><h2 id="archivo-title">{e(ui["downloads"])}</h2><div class="sp-record-download">'
                        f'<a class="sp-btn" id="descarga" href="{e(dl["url"])}" target="_blank" rel="noopener noreferrer"><span>{e(ui["download_cpk"])}</span>'
                        f'<span class="sp-sr"> — {e(dl.get("file", ""))} ({e(provider(dl["url"]))}, {e(ui["new_tab"])})</span> <b aria-hidden="true">↗</b></a>'
                        f'<small>{e(provider(dl["url"]))}{SEP}<bdi dir="ltr">{e(dl.get("file", ""))}</bdi></small></div></section>')
        steps = self.tr(s.get('install'), lang)
        if steps:
            body.append(f'<section class="sp-record-install" id="instalacion" aria-labelledby="instalacion-title"><h2 id="instalacion-title">{e(ui["install"])}</h2>'
                        '<ol class="sp-steps">' + ''.join(f'<li>{e(x)}</li>' for x in steps) + '</ol></section>')
        parts.append(f'<div class="sp-record-body tone{tone}">' + ''.join(body) + '</div>')
        others = [x for x in self.soundtracks() if x['id'] != sid and (x.get('status') == 'published' or self.preview)]
        if others:
            cards = ''.join(self.record_card(lang, x, next((i % 4 for i, y in enumerate(published) if y['id'] == x['id']), 0), 'h3', False) for x in others)
            parts.append(f'<section class="sp-related" aria-labelledby="otros-title"><h2 id="otros-title">{e(ui["other_st"])}</h2><div class="sp-shelf sp-shelf-related">{cards}</div></section>')
        else:
            parts.append(f'<section class="sp-related"><h2>{e(ui["other_st"])}</h2><p class="sp-links"><a class="sp-text-link" href="{sp(lang, "soundtracks/")}">{e(ui["see_catalog"])}</a>'
                         f'<a class="sp-text-link" href="{sp(lang)}">{e(ui["know_sp"])}</a></p></section>')
        graph = {'@type': 'MusicPlaylist', 'name': s['title'], 'description': desc}
        if s.get('cover'):
            graph['image'] = SITE + quote(s['cover'], safe='/')
        if s.get('spotify') and not draft:
            graph['sameAs'] = s['spotify']
        if tracks:
            graph['numTracks'] = count
            graph['track'] = [{'@type': 'MusicRecording', 'position': i, 'name': t, 'byArtist': {'@type': 'MusicGroup', 'name': a}} for i, (t, a) in enumerate(tracks, 1)]
        image = OG + (s['slug'] + '.jpg' if s.get('cover') else 'rock-nacional.jpg')
        return self.page(lang, 'soundtracks/' + s['slug'] + '/', 'soundtrack', title, desc, ''.join(parts), image, graph, 'soundtrack sp-view-record' + (' sp-view-draft' if draft else ''))

    # ── Redirecciones (anexo A) ──
    def redirect(self, lang, target, keep, exceptions=None, default=''):
        ui = UI[lang]
        path, _, frag = target.partition('#')
        exceptions = exceptions or {}
        script = ('(function(){var x=' + json.dumps(exceptions, ensure_ascii=False, sort_keys=True) + ',k=' + json.dumps(sorted(keep))
                  + ',b=' + json.dumps(path) + ',d=' + json.dumps(default or frag) + ',h=location.hash.slice(1),t;'
                  'try{h=decodeURIComponent(h)}catch(r){}'
                  't=Object.prototype.hasOwnProperty.call(x,h)?x[h]:(h&&k.indexOf(h)>-1?b+"#"+h:b+(d?"#"+d:""));'
                  'var i=t.indexOf("#");location.replace((i<0?t:t.slice(0,i))+location.search+(i<0?"":t.slice(i)));})();')
        visible = path + ('#' + (default or frag) if (default or frag) else '')
        return f'''<!DOCTYPE html>
<html lang="{lang}" dir="{'rtl' if lang == 'ar' else 'ltr'}">
<head>
  <meta charset="UTF-8">
  <title>{e(ui['moved'])} | LAqP</title>
  <link rel="canonical" href="{SITE}{path}">
  <script>{script}</script>
  <meta http-equiv="refresh" content="0; url={e(visible)}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#121313;color:#fafafa;font:16px/1.5 Arial,sans-serif}}a{{color:#30dfc4;font-weight:700}}</style>
</head>
<body>
  <main><p>{e(ui['moved'])}. <a href="{e(visible)}">{e(ui['moved_link'])}</a></p></main>
</body>
</html>
'''


def latest_og(v):
    if not v:
        return OG + 'v4.jpg'
    if v.get('kind') == 'addon':
        return OG + 'kits-' + v['season_id'] + '.jpg'
    if v['season_id'] == '2026':
        return OG + v['version'].lower() + '.jpg'
    return OG + v['version'].lower() + '-' + v['season_id'] + '.jpg'


def page_ids(html):
    return set(re.findall(r'\sid="([^"]+)"', html))


def render_site(model, root, latest, preview=False, focus=None, legacy_disk=None):
    """Devuelve {ruta relativa: contenido} para las páginas nuevas y redirecciones."""
    seen = {}
    for v in model.get('versions', []):
        if not v.get('editions'):
            continue
        route = version_rel(v)
        if route in seen:
            raise ContentError(f'Dos versiones usan la misma dirección /spider-patch/{route}: «{seen[route]}» y «{v.get("title", v["id"])}». '
                               'Cambiá el número de versión o la temporada de una de ellas.')
        seen[route] = v.get('title', v['id'])
    site = Site(model, root, latest, preview, focus)
    out = {}
    targets = {}  # ruta nueva por idioma → html (para las anclas conservadas)
    for lang in LANGS:
        model_l, releases, addons, latest_l = site.data(lang)
        pages = {'': site.hub(lang)}
        for v in releases:
            pages[version_rel(v)] = site.edition(lang, v['id'])
            for ed in v['editions']:
                pages[platform_rel(v, ed)] = site.platform_page(lang, v['id'], ed['id'])
        for v in addons:
            for ed in v['editions'][:1]:
                pages[platform_rel(v, ed)] = site.platform_page(lang, v['id'], ed['id'])
        pages['face-packs/'] = site.face_catalog(lang)
        for fp, ref in site.face_packs(model_l):
            if fp.get('players'):
                pages['face-packs/' + fp['slug'] + '/'] = site.player_pack(lang, fp)
            elif ref:
                pages['face-packs/' + fp['slug'] + '/'] = site.face_pack(lang, fp['id'])
        pages['soundtracks/'] = site.music_catalog(lang)
        for s in site.soundtracks():
            pages['soundtracks/' + s['slug'] + '/'] = site.music_page(lang, s['id'])
        for rel, html in pages.items():
            key = sp(lang, rel).lstrip('/') + 'index.html'
            out[key] = html
            targets[sp(lang, rel)] = html
    if preview:
        return out, targets
    # Redirecciones de las rutas históricas
    model_es, releases, addons, latest_es = site.data('es')
    editions = [(v, ed) for v in model_es['versions'] for ed in v['editions']]
    for lang in LANGS:
        ui_prefix = prefix(lang)
        hub_target = sp(lang)
        ex = {}
        for v, ed in editions:
            ex[ed['id']] = sp(lang, platform_rel(v, ed))
            for alias in ed.get('hub_aliases') or []:
                ex[alias] = sp(lang, platform_rel(v, ed))
            if ed['platform'] == 'playstation' and ed['id'].endswith('ps4'):
                ex[ed['id'] + '-ps5'] = sp(lang, platform_rel(v, ed))
            ex['version-' + v['season_id'] + '-' + v['version'].lower()] = sp(lang, version_rel(v))
        if latest_es:
            for ed in latest_es['editions']:
                key = {'pc': 'latest-pc', 'playstation': 'latest-playstation'}.get(ed['platform'])
                if key:
                    ex[key] = sp(lang, platform_rel(latest_es, ed))
            ex.pop('version-' + latest_es['season_id'] + '-' + latest_es['version'].lower(), None)
            ex['version-' + latest_es['season_id'] + '-' + latest_es['version'].lower()] = sp(lang, version_rel(latest_es))
        for season in {v['season_id'] for v, _ in editions}:
            ex['season-title-' + season] = hub_target + '#temporada-' + season
        ex['soundtracks'] = sp(lang, 'soundtracks/')
        ex['soundtracks-title'] = sp(lang, 'soundtracks/')
        out[(ui_prefix + '/downloads.html').lstrip('/')] = site.redirect(lang, hub_target, page_ids(targets[hub_target]), ex)
        for v, ed in editions:
            target = sp(lang, platform_rel(v, ed))
            keep = page_ids(targets[target])
            fx = {}
            for fp in site.catalog.get('face_packs', []):
                if fp.get('status') == 'published' and fp.get('download_id') and fp.get('base_edition') == ed['id']:
                    fx['download-' + fp['download_id']] = sp(lang, 'face-packs/' + fp['slug'] + '/') + '#descarga'
            base = (ui_prefix + '/option-files/' + ed['slug'] + '/').lstrip('/')
            out[base + 'index.html'] = site.redirect(lang, target, keep, fx)
            multi = len(next((d for d in ed.get('downloads', []) if d.get('kind') == 'complete'), {}).get('files', [])) > 1
            if multi or (legacy_disk and legacy_disk(base + 'descargar/index.html')):
                out[base + 'descargar/index.html'] = site.redirect(lang, target + '#descarga', keep, fx, 'descarga')
    # Solo español: accesos por ID y soundtracks antiguos
    for v, ed in editions:
        target = sp('es', platform_rel(v, ed))
        out['download/' + ed['id'] + '/index.html'] = site.redirect('es', target, page_ids(targets[target]))
    rock = sp('es', 'soundtracks/rock-nacional/')
    if rock in targets:
        out['soundtracks/rock-nacional-argentino/index.html'] = site.redirect('es', rock, page_ids(targets[rock]))
    out['soundtracks/index.html'] = site.redirect('es', sp('es', 'soundtracks/'), page_ids(targets[sp('es', 'soundtracks/')]))
    # Identidades retiradas: vuelven a la portada de la sección
    live = {ed['id'] for _, ed in editions}
    for key, identity in model.get('identities', {}).items():
        if key in live:
            continue
        for lang in LANGS:
            base = (prefix(lang) + '/option-files/' + identity['slug'] + '/').lstrip('/')
            out[base + 'index.html'] = site.redirect(lang, sp(lang), set())
            out[base + 'descargar/index.html'] = site.redirect(lang, sp(lang), set())
        out['download/' + key + '/index.html'] = site.redirect('es', sp('es'), set())
    return out, targets


def sitemap(targets, lastmods):
    ns = 'http://www.sitemaps.org/schemas/sitemap/0.9'
    xhtml = 'http://www.w3.org/1999/xhtml'
    rows = []
    es_paths = sorted({p for p in targets if not re.match(r'^/(en|pt|it|ar)/', p)}, key=lambda p: (p.count('/'), p))
    for path in es_paths:
        rel = path.removeprefix('/spider-patch/')
        for lang in LANGS:
            loc = SITE + sp(lang, rel)
            links = ''.join(f'<xhtml:link rel="alternate" hreflang="{c}" href="{SITE}{sp(c, rel)}"/>' for c in LANGS)
            links += f'<xhtml:link rel="alternate" hreflang="x-default" href="{SITE}{sp("es", rel)}"/>'
            lastmod = lastmods.get(rel, '')
            rows.append(f'  <url><loc>{loc}</loc>' + (f'<lastmod>{lastmod}</lastmod>' if lastmod else '') + links + '</url>')
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="{ns}" xmlns:xhtml="{xhtml}">\n' + '\n'.join(rows) + '\n</urlset>\n'


LEGACY_SITEMAP = re.compile(r'^https://laqp\.website/(?:(?:en|pt|it|ar)/)?(?:downloads\.html|option-files/|download/|soundtracks/|spider-patch/)')


def clean_main_sitemap(xml_text):
    ns = 'http://www.sitemaps.org/schemas/sitemap/0.9'
    ET.register_namespace('', ns)
    ET.register_namespace('xhtml', 'http://www.w3.org/1999/xhtml')
    tree = ET.fromstring(xml_text)
    for item in list(tree):
        loc = item.find('{' + ns + '}loc')
        if loc is not None and LEGACY_SITEMAP.match(loc.text or ''):
            tree.remove(item)
    return '<?xml version="1.0" encoding="utf-8"?>\n' + ET.tostring(tree, encoding='unicode') + '\n'


def robots(text):
    line = f'Sitemap: {SITE}/sitemap-spider-patch.xml'
    lines = [l for l in (text or '').splitlines() if l.strip() != line]
    index = next((i for i, l in enumerate(lines) if l.strip() == f'Sitemap: {SITE}/sitemap.xml'), None)
    if index is None:
        lines.append(line)
    else:
        lines.insert(index + 1, line)
    return '\n'.join(lines).rstrip() + '\n'
