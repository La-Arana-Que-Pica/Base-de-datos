# Herramientas de LAqP.website

El sitio estático se publica con GitHub Pages desde la raíz del repositorio. Esta
carpeta reúne todo lo que sirve para desarrollar, generar, probar o mantener la
web, pero que el navegador no necesita. `_config.yml` excluye `Herramientas/`
completa de la publicación; quitar esta carpeta no altera el runtime público.
Reglas del proyecto: `CLAUDE.md`. Manual de desarrollo (rutas, idiomas, SEO, pruebas): `.claude/skills/laqp-website/`.

## Estructura

| Ruta | Contenido |
| --- | --- |
| `Generadores/` | Generador Python principal y plantillas de jugadores, equipos y ligas. |
| `Mantenimiento/` | Builds auxiliares, normalizadores, validador y migraciones. |
| `Empaquetado/` | Creación opcional del ejecutable del generador. |
| `Pruebas/` | Pruebas automáticas Python y Node. |
| `Recursos/` | Fuentes de generación (Base-de-datos, Guías, Spider-Patch). |

Registros, respaldos, vistas previas y cachés se escriben fuera del proyecto, en
`D:/Agustín/LAqP-externo/Salidas/<proyecto>/` (ruta central: `Generadores/externo.py`).
Ahí también están los materiales de desarrollo (`LAqP-externo/Desarrollo/`) y las dependencias de
las pruebas. Ver `D:/Agustín/LAqP-externo/LEEME.md`.

Fuera de `Herramientas/` permanecen los HTML públicos, `css/`, `js/`, `img/`,
`assets/`, `database/`, las páginas prerenderizadas y los archivos de GitHub
Pages. No mover un CSV/JSON de `database/` sin revisar sus consumidores: varios
son descargados directamente por JavaScript.

Las fuentes que sólo usa el generador, como la configuración y las caras de DTs
o `All uniforms exported.csv`, están en `Recursos/Base-de-datos/`; no se publican.

## Registrar caras editadas

Abrir `Caras/Abrir caras editadas.bat` para navegar por equipo y marcar caras
individuales o planteles completos. Guarda `database/caras_editadas.csv`, leído
por las fichas y por el generador. Ver `Caras/README.md` para uso y recuperación.

## Generar toda la web

Con Python 3 instalado, abrir:

```text
Herramientas/Generadores/generar_web.py
```

La interfaz tiene un botón **GENERAR TODA LA WEB**. El generador localiza la raíz del repositorio desde su propio archivo: funciona aunque Python se inicie desde otro directorio. Lee los CSV/JSON de `database/` y actualiza:

- jugadores, equipos y ligas en `/spider-patch-db/` y sus cuatro idiomas;
- DTs en `managers/` (fotos y `face.csv` siguen en `database/DTs/`);
- tácticas en `tactics/`;
- directorios de la base de datos;
- portada, rankings, tutoriales, descargas, guías y novedades;
- `database/builder-player-index.json` para el creador de alineaciones.

La configuración de todos los DTs vive en
`Herramientas/Recursos/Base-de-datos/DTs/config.csv`. Cada fila usa un `id`
estable, `transfermarkt_id`, `equipo_id` y la columna `carpeta` para vincular las
imágenes públicas de `database/DTs/` con su `face.csv` interno. El detalle del
modelo, cache y prioridades está en
`LAqP-externo/Desarrollo/Documentacion/entrenadores.md`.

Para automatización:

```powershell
python Herramientas/Generadores/generar_web.py --cli
```

El detalle de cada ejecución queda en `LAqP-externo/Salidas/<proyecto>/logs/generacion.log`.
Un código de salida 1 puede indicar errores de integridad en los datos aunque se
hayan escrito los HTML; revisar siempre el resumen.

## Comandos frecuentes

```powershell
# Solo la Base de Datos: portada, jugadores, equipos, ligas, directorios, DTs,
# tacticas, indices y sitemaps; retira las fichas de jugadores que ya no se publican.
# De Inicio solo actualiza los totales. No toca Spider Patch, guias ni editores.
# Sin --cli abre la interfaz grafica.
python Herramientas/Generadores/generar_base_de_datos.py --cli

# Solo fichas de jugadores
python Herramientas/Generadores/generar_web.py --cli --players-only

# Solo fichas de clubes
python Herramientas/Generadores/generar_web.py --cli --teams-only

# Solo fichas e índice de DTs, sin consultar internet
python Herramientas/Generadores/generar_web.py --cli --managers-only

# Actualizar únicamente DTs nuevos/vencidos y regenerar sus fichas
python Herramientas/Generadores/generar_web.py --cli --managers-only --refresh-coaches

# Forzar un DT por ID LAQP o ID Transfermarkt
python Herramientas/Generadores/generar_web.py --cli --managers-only --refresh-coach 63052

# Solo tácticas (útil al cambiar relaciones Táctica ↔ DT)
python Herramientas/Generadores/generar_web.py --cli --tactics-only

# Solo el índice del creador de alineaciones
python Herramientas/Generadores/generar_web.py --cli --builder-index-only

# Páginas en inglés, portugués, italiano y árabe; después, redirecciones y sitemap
python Herramientas/Generadores/paginas_localizadas.py
python Herramientas/Generadores/rutas.py

# `npm run build` (build-site.js) es histórico y pisa páginas actuales: no ejecutarlo.

# Todas las pruebas
npm --prefix Herramientas test

# Auditoría estática; actualiza Documentacion/reports/VALIDATION_REPORT.md
npm --prefix Herramientas run validate-site
```

La base de datos se publica como **Spider Patch DB** en `/spider-patch-db/` (español) y `/en/`, `/pt/`, `/it/`, `/ar/spider-patch-db/`, con fichas `players/<slug>-<id>/`, `teams/<slug>-<id>/` y `competitions/<slug>-<id>/`. Las URLs anteriores (`database.html`, `/database/<vista>/`, `/player/`, `/team/`, `/league/`) quedan como redirecciones. Funcionamiento, SEO y reglas para rediseñar: `Herramientas/Generadores/SPIDER_PATCH_DB.md`. Administración de los CSV: LAqP Database Manager (`D:/Agustín/Proyectos codex/Trabajar sobre el PES/Proyectos/LAqP_Database_Manager/`). `--version` se conserva como metadato compatible y no cambia las URLs. Los comandos `build-player-pages.js`, `build-database-pages.js` y `build-database-version.js` usan las plantillas del generador Python. Los enlaces antiguos con `/v2/` se recuperan mediante la página 404 de GitHub Pages.

Los builds históricos de Node están en `Herramientas/Mantenimiento/`. Todos
calculan la raíz desde la ubicación del script, no desde el directorio de trabajo
actual. También se puede entrar en `Herramientas/` y usar `npm run ...` sin
`--prefix`.

## Publicación en GitHub Pages

1. Actualizar las fuentes vigentes de `database/`.
2. Ejecutar el generador principal.
3. Revisar el resumen, `LAqP-externo/Salidas/<proyecto>/logs/generacion.log` y las pruebas.
4. Ejecutar `npm --prefix Herramientas run validate-site`.
5. Con autorización expresa, hacer commit y push.

No mover fuera de `database/` un CSV/JSON sin verificar sus consumidores: la web carga directamente jugadores, equipos, planteles, apariencias, ligas, medias, scouting, descargas, guías, tutoriales, tácticas y el índice del creador.

## Archivos generados

No editar manualmente `player/`, `team/`, `league/`, `database/players/`, `database/teams/`, `database/leagues/`, las fichas de `tactics/`, `managers/`, `guides/`, `spider-patch-db/`, `option-files/`, `download/`, `guia/` ni las carpetas `en/`, `pt/`, `it/` y `ar/`, ni `database/builder-player-index.json`. Los cambios se perderían en la siguiente generación. Los Option Files se configuran en `database/option-files.json`.

Las plantillas fuente están en `Herramientas/Generadores/templates/`. Los estilos
y comportamientos compartidos continúan en los `css/` y `js/` públicos.

## EXE opcional

Instalar PyInstaller (`py -m pip install pyinstaller`) y ejecutar:

```text
Herramientas/Empaquetado/build_exe.bat
```

El ejecutable y los temporales quedan en `LAqP-externo/Programas-compilados/`.

## Previews de kits

Las instrucciones están en `LAqP-externo/Desarrollo/Documentacion/previews.md`. Las texturas
fuente viven localmente en `LAqP-externo/Desarrollo/Recursos/Previews/WEPES/`, las
herramientas en `LAqP-externo/Desarrollo/Previews/` y las salidas en
`LAqP-externo/Salidas/<proyecto>/output/`.

Más detalles: `LAqP-externo/Desarrollo/Documentacion/clubes.md`,
`LAqP-externo/Desarrollo/Documentacion/alineaciones.md` y
`LAqP-externo/Desarrollo/Documentacion/Herramientas.md`.


## Administrar Spider Patch

Abrir **SpiderPatch/Abrir Spider Patch.cmd** con Python 3 instalado. No necesita
instalar paquetes. Abre la aplicación local en http://127.0.0.1:8776/admin/.

Elegir temporada y versión en la columna izquierda. Las pestañas permiten editar
publicaciones y bloques, imágenes, paquetes multipartes, enlaces alternativos,
tutoriales con segundo de inicio y metadatos SEO. PC y PS4 / PS5 son ediciones
separadas del mismo lanzamiento. Duplicar crea un borrador con identidad nueva;
las URLs e identidades de comentarios publicadas permanecen protegidas.

- **Guardar** conserva el trabajo editable; no cambia la web pública.
- **Vista previa** usa las mismas plantillas públicas e incluye borradores.
- **Generar web** valida y confirma los archivos locales que cambiarán. Sólo
  incluye temporadas, versiones, ediciones y paquetes con estado Publicado.
  Nunca hace commit, push ni despliegue.

Las imágenes nuevas se guardan primero en privado. Se copian al sitio al generar
contenido publicado que las utiliza. Los respaldos están en
LAqP-externo/Salidas/<proyecto>/Spider-Patch/respaldos. Restaurar recupera el contenido editable: revisar y generar explícitamente
para cambiar la web.

La fuente unificada es Recursos/Spider-Patch/contenido.json; publicado.json conserva
el último contenido generado. Se administran desde la interfaz. Los CSV/JSON públicos
son salidas derivadas: no usarlos para editar Spider Patch. Las plantillas aprobadas
están en Generadores/templates/spider-patch y el renderizador compartido es
Generadores/spider_patch.py. Python y Node lo invocan para producir el mismo diseño.
Se necesita Python 3 incluso cuando se inicia desde el build Node.

Regenerar sólo la instantánea publicada:
python Herramientas/Generadores/generar_web.py --spider-patch-only

Pruebas aisladas: python Herramientas/Pruebas/test_spider_patch.py

La importación conserva nueve publicaciones, catorce enlaces de archivo, identidades
sociales, datos originales y los tutoriales V3 (PC 299 s; PS4 / PS5 567 s).
La distribución modular está disponible para futuros contenidos; no se creó ni
publicó una V4.


## Biblioteca de Guías

El renderizador compartido y las plantillas de Guías generan portada, artículos, búsqueda y compatibilidad. Ver [fuente editorial, comandos y pruebas](Documentacion/data/guias.README.md). Para administrar sin editar archivos, abrir **Guias/Abrir Guias LAqP.cmd**. Ver [uso del editor visual](Guias/README.md).

## Intercambio de versiones de Spider Patch

El editor local de `SpiderPatch/` permite exportar una versión con todas sus
ediciones, bloques y descargas, e importar un JSON con revisión previa y guardado
como borrador. No publica ni genera la web al importar. El reemplazo necesita
confirmación adicional y conserva las identidades históricas.

Ver el [manual completo e informe de implementación](SpiderPatch/README.md), la
[especificación del formato](SpiderPatch/FORMATO_INTERCAMBIO.md), el
[esquema JSON](SpiderPatch/FORMATO_INTERCAMBIO.schema.json) y el
[ejemplo importable](SpiderPatch/EJEMPLO_VERSION_INTERCAMBIO.json).

## Estadísticas públicas de la base

`Generadores/database_statistics.py` calcula los totales desde los CSV de jugadores,
equipos, planteles y ligas de `database/`, usando los datos validados del generador.
Cuenta equipos con nombre válido incluidos en las ligas publicadas y jugadores
únicos por ID de sus planteles (club y selección cuentan como una sola persona).
Excluye jugadores sin plantel público, equipos internos y placeholders. Las ligas
se distinguen por ID y nombre, igual que sus páginas; las categorías especiales y
selecciones se incluyen. No cuenta aliases ni páginas históricas sobrantes.

Cada ejecución del generador principal, incluso parcial o `--missing-only`,
actualiza las tarjetas de `index.html` y `database.html`. Los valores quedan en
HTML estático; JavaScript conserva esos totales sin recalcularlos ni pedir recursos
adicionales. No hay pasos nuevos al regenerar la base. Una generación parcial
actualiza los totales del catálogo actual, pero no sustituye regenerar las fichas
cuando se agregan o cambian registros.

Comprobar los HTML contra los CSV (falla si quedaron desactualizados):
`python Herramientas/Generadores/database_statistics.py`.
Prueba de regresión:
`python -m unittest discover -s Herramientas/Pruebas -p test_database_statistics.py`.

## Actualización rápida de la web (sin eliminaciones)

Desde la raíz del proyecto:

```powershell
# Vista previa local: sólo altas y modificaciones; sin commit ni push.
.\scripts\Actualizar-LAqP.ps1

# Además consultar la configuración real de GitHub Pages (sólo GET).
.\scripts\Actualizar-LAqP.ps1 -VerificarPages

# Opcional: compilar todo en una copia antes de preparar el plan.
.\scripts\Actualizar-LAqP.ps1 -Recompilar -VerificarPages

# Sólo después de autorizar y revisar la vista previa completa:
.\scripts\Actualizar-LAqP.ps1 -Aplicar -Mensaje "Actualizar LAqP sin retirar rutas"

# Publicación futura supervisada: exige CONFIRMAR y PUBLICAR.
# Se bloquea si la rama o la base no corresponden al Pages verificado.
.\scripts\Actualizar-LAqP.ps1 -Aplicar -Push
```

El modo rápido usa los HTML y datos **ya generados localmente**. No regenera la
base, no convierte borradores en publicaciones y no inicia una migración. Si
cambiaste fuentes que requieren generación, generá primero con el administrador
correspondiente o elegí `-Recompilar`. Sólo este último modo requiere Python;
`-Python "C:\ruta\python.exe"` permite indicar el ejecutable. Git y Node se
utilizan sin instalar dependencias adicionales.

La vista previa se guarda en `LAqP-externo/temporales/release-*`:

- `release-changes.csv`: todas las altas (A) y modificaciones (M), tamaño y blob anterior.
- `release-diff.patch`: diff textual completo; los binarios se señalan como tales.
- `release-plan.json`: candidatos, archivos idénticos omitidos y rutas preservadas.
- `runtime-validation.json`: referencias obligatorias faltantes y avisos visuales.
- `pages-verification.json`: verificación GET cuando se pide `-VerificarPages`.

La consola muestra el resumen y las primeras 100 entradas; revisá el CSV y el diff
completos antes de confirmar. El índice y los objetos de revisión son aislados;
la vista previa no cambia HEAD, referencias, índice ni objetos del Git original.
Los temporales se conservan, sin limpieza automática.

**No se preparan eliminaciones.** El índice temporal parte de HEAD y sólo recibe
archivos existentes mediante rutas explícitas y `--ignore-removal`. Una segunda
comprobación rechaza cualquier baja y exige que cada ruta fuera del conjunto de
candidatos conserve su blob y modo anteriores. Esto preserva páginas /v2,
minifaces antiguas, generadores y desarrollo versionado, aunque falten localmente.
No los restaura al disco: pueden seguir apareciendo como D en el estado local.

Los archivos idénticos, incluida la normalización LF/CRLF de Git, no entran en el
diff. Los materiales privados nuevos no se incorporan al runtime público. Las
fuentes editoriales y sus cambios locales permanecen intactos; este comando no
sustituye su respaldo o versionado privado. Se eliminó `-RetirarDesarrollo`:
la limpieza de las 21.763 rutas de la auditoría está fuera de alcance.

Se conservan recursos públicos de Draft, modelos, WASM, imágenes, fuentes y
licencias. Se advierte por archivos de más de 20 MiB y se bloquean los de 100 MiB
o más, sin excluirlos silenciosamente. Los avisos históricos conocidos siguen
siendo visibles: pasar esta comprobación no equivale a resolver todos los
problemas visuales de la auditoría.

`-Aplicar` requiere escribir `CONFIRMAR` y vuelve a comprobar rama, HEAD, índice
normal e integridad del índice revisado. Sólo después copia objetos verificados
al Git original y crea el commit. Conserva las copias de trabajo y sincroniza
únicamente las rutas A/M del índice normal. `-Push` requiere otra confirmación,
verificación online de Pages y que la base local incluya el HEAD remoto actual;
no usa force push, no hace fetch, merge, cambio de rama ni despliegue por API.
Si no puede verificar el destino, falla antes del commit solicitado con -Push.

### GitHub Pages comprobado el 8 de noviembre de 2026

La API autenticada confirmó: repositorio `La-Arana-Que-Pica/Base-de-datos`,
publicación desde `main`, carpeta `/`, tipo `legacy` (Pages desde rama),
dominio `laqp.website` y estado `built`. El último build publicado y el HEAD
remoto de main eran `b2a3d5131f8acb3d8a53089dc098113b5dc6a740`.

El HEAD local `09939f834a7bd4fc04eb8c6b6337859a92a17b3b` está cuatro commits
por detrás de main remoto, aunque origin/main local todavía apunta al anterior.
La rama de trabajo sigue siendo `codex/website-guias-tierlist`. **No publicar
directamente desde esta base.** La conciliación con esos commits y el cambio a
la rama apropiada requieren una decisión posterior; no se realizaron aquí.
El estado remoto puede cambiar: el comando lo vuelve a consultar antes de subir.

Para probar sin commits ni cambios en el repositorio original:

```powershell
node --test Herramientas/Pruebas/website-update.test.cjs
node Herramientas/Pruebas/repository-script.integration.cjs
```

La integración crea una copia Git local compartida, sin checkout ni commits,
y comprueba altas/modificaciones, omisión de idénticos LF/CRLF, preservación de
rutas ausentes y desarrollo, rechazo de un índice alterado y conservación del
índice/HEAD/referencias originales. Nunca ejecuta commit, push ni limpieza.

## Tier List y navegación

`/games/tier-list/` se encuentra en **Entretenimiento**, junto a `/draft/`. El menú
usa el mismo componente compartido para escritorio y móvil; Draft conserva URLs
y código. No se reutiliza el empaquetador antiguo que cerraba Draft.

La Tier List es una aplicación estática sin dependencias nuevas. Arrastrá desde
el asa ⠿ con mouse o dedo, o abrí la ficha con teclado/toque y elegí destino. Las
flechas del diálogo ordenan juegos dentro de una fila; las flechas de las filas
ordenan categorías. Permite editar nombres y colores, agregar/quitar categorías,
filtrar el banco, exportar PNG y conservar copias JSON.

El estado versionado usa `laqp-football-tier-list-v1` en localStorage. No toca
perfiles, economías ni datos de Draft. Si un guardado es incompatible se conserva
sin sobrescribir; abrir una copia o reiniciar habilita un nuevo guardado. Si el
almacenamiento se llena se avisa y se puede descargar JSON. Los IDs ausentes en
una futura versión del catálogo se conservan para no perder clasificaciones.

### Ampliar el catálogo

Editá sólo `database/football-games.json`, con `schemaVersion: 1` y `games`:

- `id`: estable y único; no reutilizar al cambiar títulos.
- `title`, `edition`, `series`: título, edición/temporada y saga.
- `releases`: fecha ISO con precisión `year` o `day`, región y plataformas de
  ese lanzamiento. No confundir año de edición con fecha de lanzamiento.
- `platforms`, `genres`: facetas del editor; se calculan sin modificar código.
- `regionalVariants`: títulos y regiones; se incluyen en la búsqueda.
- `sources`: enlaces que sustentan los datos; verificar cada alta.
- `cover`: `src` local, `license` y `credit`; se muestra imagen sólo cuando
  estén documentados los permisos. Sin imagen se genera una portada tipográfica
  propia. Las carátulas cargadas por un visitante se redimensionan y guardan sólo
  en su dispositivo; no se publican ni se agregan al catálogo.

La selección inicial contiene 15 títulos de 1992 a 2023, con ejemplos de PES,
Winning Eleven, FIFA, FC, eFootball, Street, mundiales, gestión, móviles, retro,
arcade y navegador. **No es completa**: faltan muchas ediciones, plataformas y
franquicias. Sus fuentes están en cada entrada; no se copiaron bases ni carátulas.

Pruebas específicas:

```powershell
node --test Herramientas/Pruebas/website-update.test.cjs
python Herramientas/Pruebas/test_guias_editor.py
node Herramientas/Pruebas/guias_editor.browser.cjs
node Herramientas/Pruebas/guides-publication.browser.cjs
node Herramientas/Pruebas/tier-list.browser.cjs
```

Las pruebas de navegador utilizan Playwright y Edge del entorno de desarrollo.
Guías se prueba sobre fixtures temporales: no se modifica la biblioteca real.

Ensayo anterior a este modo rápido: ocho pruebas del backend editorial, pruebas de
navegador del editor existente y de las acciones nuevas, tres pruebas de estado y
catálogo, prueba integral del comando en un repositorio ficticio y pruebas de Tier
List en Edge (incluido arrastre táctil, carátula local, guardado y PNG). El build
completo aislado generó 7.818 jugadores, 284 equipos y 23 ligas. La revisión del
paquete pasó con 33.482 archivos públicos; informó 114 referencias históricas de
imágenes/enlaces y el validador SEO terminó con 1.574 avisos no bloqueantes. Ningún
aviso autoriza a borrar recursos. No se ejecutaron commits, push ni despliegues
sobre el repositorio real. El plan detectó 21.763 rutas públicas ya ausentes en el
árbol local previo: revisar especialmente esas eliminaciones antes de confirmar.

