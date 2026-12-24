# Shootout Cup (LAqP Arcade · penales)

Antes «Tanda Final». Página: `/games/shootout-cup/` (pantallas: menú, dos jugadores, entrenamiento, competiciones, continuar, torneo, ajustes y partido). Sin dependencias: ES modules + Canvas 2D.

## Módulos

| Carpeta | Archivo | Responsabilidad |
|---|---|---|
| `core/` | `config.js` | Geometría (arco 7,32 × 2,44, punto penal a 11 m) y constantes físicas. |
| | `bars.js` | Osciladores de la flecha (dirección y altura) y de la barra de potencia. |
| | `shot.js` | Física del remate: mira → dispersión, elevación por potencia, velocidad, trayectoria, palo/travesaño. |
| | `keeper.js` | Cuerpo del arquero (misma geometría para física y dibujo), guantes con velocidad/aceleración limitadas, atajada. |
| | `resolve.js` | Integra arquero + pelota a paso fijo (1/120 s) y decide gol / atajada / error. |
| | `ai.js` | CPU sin trampa: pateador con error de ejecución; arquero que sólo lee tendencias antes del remate. |
| | `difficulty.js` | Tres niveles (Fácil, Normal, Difícil; admite fraccionarios), migración de configuraciones viejas y `progressiveLevel`. |
| | `shootout.js` | Reglas de la tanda (5 + muerte súbita, definición anticipada). `decides()`: si el próximo remate puede terminarla. |
| | `lineup.js` | Once y orden: lugares de la formación, quién domina cada puesto, `autoLineup`, `placePlayer`, `normalizeLineup`. |
| | `kits.js` | Camisetas del partido: contraste percibido (CIELAB), combinación automática y buzos de arquero. |
| | `flight.js` | Pelota después del contacto (red, palo, rebote, retención, afuera). Nunca contradice a `resolve.js`. |
| `data/` | `roster.js` | Carga/normaliza `database/penales/equipos.json`; respaldo de dos equipos demo. |
| `render/` | `camera.js`, `stadium.js`, `goal.js`, `ball.js`, `kit.js`, `appearance.js`, `animations.js`, `pose.js`, `keeper-anim.js`, `cinematics.js`, `characters.js`, `hud.js`, `effects.js`, `renderer.js` | Dibujo (sin lógica de juego). |
| `systems/` | `input.js`, `audio.js`, `sound-director.js`, `fullscreen.js` | Mouse/táctil/teclado; motor de audio (Web Audio) y director que traduce eventos del juego en sonidos; pantalla completa del contenedor del juego (misma arquitectura que `draft/js/ui/fullscreen.js`) con modo inmersivo de respaldo. |
| `ui/` | `team-categories.js`, `team-picker.js`, `lineup-editor.js`, `prematch.js`, `player-art.js`, `trophies.js`, `modal.js` | Ligas y equipos en el orden de la base, búsqueda; selector ligas → equipos; once y orden; camisetas de los dos en una pantalla; retratos; trofeos propios (SVG); modal accesible. |
| `modes/` | `competitions.js`, `formats.js`, `groups.js`, `draw.js`, `match-sim.js`, `tournament.js`, `save.js` | Competiciones (ver abajo). |
| `ui/bracket-view.js` | | Cuadro eliminatorio y tablas de la fase previa. |
| | `game.js` | Máquina de estados (turnos, fases, marcador; modo `demo` para la vista previa del menú). |
| | `app.js` | Interfaz: menú, marcador, tarjetas, pausa y final. |

## Competiciones

El usuario sólo juega tandas; las fases previas se simulan. Un motor común con reglas por torneo:

| Archivo | Responsabilidad |
|---|---|
| `competitions.js` | Definiciones, equipos elegibles (país `country` y división `div` reales) y calidad (`teamRating`). |
| `formats.js` | Selección de participantes (cupos por país + nivel + azar), fase previa y armado del cuadro de cada torneo. |
| `groups.js` | Sorteo de grupos con restricciones, fase de liga de 36 (8 rivales, 4 bombos), tablas. |
| `draw.js` | Cuadro eliminatorio genérico: pases directos, cabezas de serie (~95 % fuerte vs. débil), resultados inmutables. |
| `match-sim.js` | Partidos simulados (Poisson según calidad) y tandas de la CPU remate por remate con los pateadores y arqueros reales. |
| `tournament.js` | Próximo paso, registro de la tanda del usuario, simulación del resto, estado, dificultad progresiva (`PROGRESSION`). |
| `save.js` | Guardado local (schemaVersion 2) y política de recuperación (`pending`: una tanda interrumpida se vuelve a jugar desde 0-0). |

20 competiciones (`PLAYABLE`) + Finalissima (`hidden`). Los participantes salen siempre de la base por país,
división y confederación (`eligibleTeams`): no hay listas a mano, así un club nuevo entra solo a su copa.

| Competición | Equipos (base actual) | Fase previa simulada | Rondas por penales |
|---|---|---|---|
| Copa del Mundo | 48 | 12 grupos, mejores terceros | Ronda de 32 → Final (5) |
| Copa América | 16 (10 CONMEBOL + 3 CONCACAF + 3 invitados de Asia) | 4 grupos | Cuartos → Final (3) |
| Eurocopa | 16 de 17 UEFA (formato 1996-2012) | eliminatoria + 4 grupos | Cuartos → Final (3) |
| Nations League (Liga A) | 16 mejores UEFA | 4 grupos ida y vuelta | Cuartos → Final Four (3) |
| Champions / Europa | 36 / 36 | fase de liga, 8 partidos | Play-offs → Final (5) |
| Conference | 36 (sin clubes de Champions ni Europa de esa temporada) | fase de liga, 6 partidos, 6 bombos | Play-offs → Final (5) |
| Libertadores | 32 | 8 grupos ida y vuelta | Octavos → Final (4) |
| Sudamericana | 32 + 8 terceros de Libertadores | 8 grupos ida y vuelta | Play-offs (2.º vs 3.º Lib.) → Final (5) |
| Mundial de Clubes | 32 (UEFA 16, CONMEBOL 9, CONCACAF 5, AFC 2) | 8 grupos | Octavos → Final (4) |
| Leagues Cup | 14 (7 MLS + 7 Liga MX) | 3 cruces MLS-Liga MX, tablas separadas | Cuartos → Final (3) |
| Copa Argentina / Brasil | 37 / 24 | — (cabezas de serie, pases directos) | 6 / 5 |
| Copa Chile | 17 | grupos ida y vuelta (formato 2025) | Cuartos → Final (3) |
| FA Cup · Coupe de France | 44 · 27 | — (sorteo abierto) | 6 · 5 |
| Copa del Rey | 42 | — (menor categoría vs mayor) | 6 |
| Coppa Italia | 37 | — (cuadro fijo por ranking) | 6 |
| DFB-Pokal | 18 | — (bombos por división + sorteo abierto) | 5 |
| King's Cup (Arabia Saudita) | todos los saudíes de la base | — (los mejores, directo a octavos) | según equipos |

Finalissima: al ganar la Eurocopa o la Copa América se ofrece (opcional) una tanda contra el campeón
del otro torneo: el guardado si ya se jugó (`loadChampions`), y si no uno simulado y siempre de la confederación
correcta (`finalissimaRival`, misma semilla = misma temporada). La oferta se guarda en la
competición terminada; aceptarla crea una competición de una sola tanda (`buildFinalissima`).
Pruebas: `shootout-cup-competiciones.test.mjs` (las 20: ganar, perder, 760 torneos completos, guardado) y
`shootout-cup-ampliacion.test.mjs` (reglas de cada formato nuevo y Finalissima).

## Once, orden y camisetas

Al empezar una competición se arma el once una sola vez (`state.lineup`) y vale para todas sus rondas; se cambia desde el
torneo. Las simulaciones usan el once habitual de cada equipo. La nota de un pateador es `kickScore` (`core/lineup.js`).

**Penales** (`core/penalty-rating.js`): estadística propia del juego, calculada al vuelo; no está en la base ni la modifica.
Balón parado + 25 % de lo que la Finalización lo supere (contando desde 70, tope +6). La Finalización sólo suma. La usan la física,
las fichas, el once automático, el orden y las simulaciones.

## Potencia

Cuatro niveles (`POWER_LEVELS`): suave, media, fuerte y excesiva. La excesiva abre y levanta el remate, pero no es un error
automático. Regla: con la mejor estrategia de cada una, ninguna conviene siempre (la prueba lo vigila).

La potencia también pesa en la atajada (`saveMargin` en `core/keeper.js`): a más velocidad, menos perdona el lugar de las manos, de forma
continua (×1,45 a 15 m/s … ×0,55 como mínimo). Con las manos en el punto exacto se ataja cualquier remate: no hay imparables.

## Flecha, puntero y guantes

El color de la flecha (`aimColour` en `render/hud.js`) sale de los metros que faltan para el borde real del arco: verde → amarillo → naranja → rojo.
Al patear, puntero común; al atajar, sólo los guantes (`canvas.dataset.cursor`), sin punto central, dibujados del ancho que cubren.

## Dos jugadores en un dispositivo (`settings.local`)

- `reflex`: uno prepara el remate con las barras; el otro ve la marca y ataja en vivo.
- `intuition`: los dos eligen a escondidas (`aim` → `guess`) y se mira la jugada; el arquero corrige poco (`guessReach`).
- Entre fases, `pass` tapa la cancha: el lienzo no puede mostrar mira, potencia ni guantes de lo que ya se eligió.

## Animaciones y escenas

Poses `{ articulación: [x, y] }` en metros, pies en y = 0. Toda animación termina: el pateador completa el remate aunque la
jugada ya esté resuelta y el arquero cae y se levanta. Un cambio de pose pasa siempre por `blendPose` (la prueba falla si una
articulación salta de un cuadro a otro). `cinematics.js`: abrazo (al que decidió), derrota y copa.
Cada momento tiene varias versiones de la misma duración (9 festejos, 8 lamentos, 8 del arquero, 6 abrazos, 4 derrotas, 4 copas). Las elige
`variety.js` según el contexto y nunca repite la anterior. Usa un azar aparte (`look`): no cambia el resultado del juego. Una versión nueva reemplaza
o se suma a ese momento; no agrega interrupciones. En equipos lentos,
`renderer.lighten()` baja la resolución del lienzo.

## Interfaz

Sistema visual compartido de menús y pantallas auxiliares: `css/shootout-cup.css` (variables, botones, paneles, modales, selectores, controles). `css/penales.css` queda para el partido, el HUD y la pantalla completa.

## Personajes poligonales (estilo del juego)

Es el estilo por defecto; en Ajustes se puede volver al clásico o a la historieta (`charStyle` en la configuración guardada).
`render/poligonal/`: ilustración 2D de facetas, sin modelos 3D. Mismo contrato, articulaciones y física que `characters.js`; sólo cambia el dibujo.

- `datos.js`: baja los dos equipos del partido (`assets/penales/poligonal/<equipo>.json`). Sin miniface arma la cabeza con la malla media y `lookOf()`, así que el `look` del generador de personajes sigue valiendo.
- `cabeza.js`: frente (con expresiones) y espalda. Lienzo guardado por jugador y tamaño.
- `cuerpo.js`: extremidades, prendas, dorsal, manos y guantes; contextura según `ap.body` y peso.
- `malla.js` y los JSON salen de `python Herramientas/Generadores/penales_poligonal.py [--equipos ids]`; con `--solo-uniformes` conserva las cabezas. Volver a correrlo cuando cambien planteles, minifaces, caras escaneadas o kits. No usa IA durante el partido.
  - Frente: miniface; el tono de piel se corrige con los tonos reales medidos (`Recursos/Penales/pieles.json`). Foto muy de costado: cara de la malla media con el pelo del jugador.
  - Nuca: la cara escaneada de PES si existe (`penales_escaneos.py`, sólo lectura); si no, la del escaneado de peinado más parecido (`nucas.json`).
  - Uniformes: `penales_uniformes.py` vectoriza la textura real (espalda, frente, mangas, pantalón, medias y cuello) y saca escudos, marcas y publicidad.
- Sumar un club: `generar_penales_kits.py` toma todo equipo de la base con textura propia → `generar_penales_datos.py` → `penales_poligonal.py --equipos ids`.

## Estilos clásico e historieta

La figura de los menús la arma `render/sprites/` (`preview.js`), que se descarga sólo con esos estilos: pesa 1,7 MB. El material de origen está en
`Herramientas/Laboratorio-Personajes/sprites/`.

## Datos

`python Herramientas/Generadores/generar_penales_datos.py` → `database/penales/equipos.json` (schemaVersion 1).
Volver a ejecutarlo después de exportar el Option File (o de regenerar los kits). `--check` avisa si quedó viejo.

- Fuente: las exportaciones actuales de la base (`All squads/players/formations/teams/leagues/appeaarances
  exported.csv`); `index.json` sólo aporta los nombres publicados. Planteles = `All squads`; arquero titular =
  formación guardada; pateadores = los 11 mejores de campo por Place Kicking, Finishing, Kicking Power, media
  (misma fórmula que la web) y Espíritu de lucha (S28). Medias: `pes2018_overall.py`.
- Calidad: el generador lista planteles incompletos (se excluyen, nunca se inventan jugadores) y jugadores
  en más de un club; quedan en `issues`. Versión: `source.version` (hash del contenido) se escribe en
  `DATA_URL` (`data/roster.js`) y en la precarga de la página, así el navegador no usa datos viejos.
- Todos los modos (entrenamiento, amistosos, competiciones, IA, selector, vista previa) leen sólo `roster.js`.
- `teams[]`: `id, name, abbr, national, league, country, div|conf, colors[2], kits{home,away,gk,gk2}, squad, kickers[11], keepers[2], numbers{id:dorsal}`.
  `gk2` = buzo alternativo del arquero (`withKeepers` en `core/kits.js` lo usa si el titular se confunde).
- Kit: `pattern` (solid | stripes | hoops | band | sash | halves), `base, accent, sleeves, shorts, socks, stripes, sashDir`.
  Se detecta analizando `img/kits_preview/<id>/<id>_DEF_{1st,2nd,GK1st}.webp`; pantalón/medias salen de
  Team Color 1/2 o de `KIT_OVERRIDES` en el generador.
- `players{id}`: `n, sh, pos, ovr, left, h, pkStyle, st{pk,fin,kp,bc,gk,ref,cat,cov,jmp}, ap{skin,hair,hs,hl,beard,must,bc,bt,gloves,ls}`.

## Ajuste de jugabilidad

- Por nivel (`core/difficulty.js` → `DIFFICULTY_TABLE`): `aimSpeed`, `powerSpeed`, `markerLeadMs`, `markerMs`,
  `markerAlpha`, `markerJitter`, `cpu*` (reacción, lectura, velocidad del arquero, ambición, potencia y error del pateador).
- Física (`core/config.js`): `PHYSICS` (velocidad, zona extrema `powerSafe`, elevación), `PRECISION`
  (dispersión y apertura), `AIM` (rango y curva de la flecha), `KEEPER` (velocidad/aceleración/alcance).
- Las pruebas «balance atajar» y «balance patear» fallan si un ajuste deja algo regalado o imposible.

## Sonido

Los archivos van en `assets/audio/penales/` (tramos, ganancias y bucles se definen en el manifiesto, sin
recodificar). Procedencia: `Herramientas/Recursos/Audio-Penales/PROCEDENCIA.md`; `local/` = sólo pruebas locales.
Se habilitan listándolos en `assets/audio/penales/sonidos.json`
(`"files": { "kick": ["kick-1.mp3", "kick-2.mp3"] }`). Nombres válidos y volúmenes: `SOUND_BANK` en
`systems/audio.js`. Sin archivos, el juego funciona en silencio y no pide nada a la red.

**Música de los menús**: una canción en bucle, `assets/audio/penales/menu-music.mp3`, registrada en el
manifiesto como `"music": { "file": "menu-music.mp3", "gain": 1 }` (`gain` nivela el volumen; `"music": null`
la desactiva). Se reproduce en streaming con un único `<audio>` conectado al volumen general: suena en todos
los menús sin reiniciarse, baja con fundido al empezar un partido (queda en pausa en el mismo punto) y vuelve
con fundido. Ajustes: «Música de fondo» (interruptor + volumen, guardados con el resto del sonido). Si el
archivo falta, los menús quedan en silencio (un único 404 por carga) y el juego sigue igual.

Pruebas: `node --test Herramientas/Pruebas/penales.test.mjs Herramientas/Pruebas/shootout-cup-*.test.mjs` y
`node Herramientas/Pruebas/shootout-cup.browser.cjs [caso]`. Depuración en navegador: `/games/shootout-cup/?debug`
expone `window.__tandaFinal` (sólo para pruebas automatizadas).
