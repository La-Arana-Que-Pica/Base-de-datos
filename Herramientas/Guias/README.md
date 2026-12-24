# Editor visual de Guías LAqP

## Abrir

Hacé doble clic en **Abrir Guias LAqP.cmd**. Usa el Python 3 existente y abre http://127.0.0.1:8781/admin/. No necesita instalar paquetes. Cerrar la consola detiene el servidor; también podés usar × en la cabecera.

## Editar y crear

Elegí una guía en la biblioteca o usá **Nueva guía**. Se crea un borrador con dirección estable. **Duplicar** conserva contenido e imágenes y crea un borrador nuevo, sin reutilizar URLs históricas. Las flechas reordenan el catálogo; el filtro permite distinguir borradores, publicados, archivo y ocultos.

En **Artículo**, abrí una sección o bloque para editarlo. Usá **Agregar bloque**, arrastrá desde ⠿ o utilizá las flechas. **Mover a** cambia de sección; la jerarquía impide insertar una sección dentro de sí misma. Hay deshacer y rehacer.

Los bloques incluyen párrafos con enlaces, secciones y subsecciones, listas, pasos, imágenes con alt y leyendas, galerías, notas, consejos, advertencias, código, videos, descargas y componentes registrados. El código de un bloque se presenta para copiar; no se ejecuta.

En **Datos y portada** se administran título, descripción, fechas, autor, categoría y miniatura. La miniatura utiliza 4:3 (960 × 720 px); sus deslizadores ajustan el encuadre sin deformar la imagen. **SEO** permite modificar los metadatos e indexabilidad. **Relaciones y extras** conserva las referencias a otras guías, videos anteriores y preguntas existentes.

## Guardar, previsualizar y generar

- **Guardar cambios**: conserva la copia editable y crea respaldo. No cambia ningún HTML público. También funciona Ctrl+S.
- **Vista previa**: utiliza el renderizador y los estilos públicos en una carpeta privada, sin modificar la web. Podés alternar artículo/portada y escritorio/móvil, o abrirla en otra pestaña.
- **Generar web local**: requiere guardar primero. Valida las guías publicadas, muestra los archivos afectados y pide confirmación. Incluye sólo contenido publicado; los borradores quedan fuera. Nunca hace commit, push ni despliegue.

Las guías del **Archivo histórico** conservan su URL sin ocupar el catálogo. Se puede desactivar su indexación. **Oculto** conserva el contenido en el editor y retira la publicación en la próxima generación. Eliminar una guía requiere confirmación y reserva su URL histórica.

## Imágenes y paquetes

**Elegir archivo** abre la biblioteca con búsqueda, miniaturas y carga. Se admiten PNG, JPEG, WebP, GIF y AVIF (hasta 20 MB), ZIP, PDF y TXT (hasta 256 MB). Los archivos recién incorporados quedan en privado; sólo se copian al sitio si una guía publicada los referencia al generar. No se ejecutan ni extraen los ZIP. Quitar una imagen de un bloque no elimina el archivo original.

Para tu futura guía de minifaces: creá la guía, agregá secciones, párrafos e imágenes, elegí un bloque **Archivo descargable** para subir tu ZIP y añadí **Componente interactivo → Renombrar minifaces**. La vista previa usa el componente real. Esta herramienta no incluye ni publica una guía de minifaces prediseñada.

## Recuperación y seguridad

Cada guardado y generación tienen respaldos en LAqP-externo/Salidas/<proyecto>/Guias/respaldos. **Respaldos** recupera la copia editable; no restaura automáticamente la web. Las escrituras son atómicas y una generación fallida revierte los archivos alcanzados. Un bloqueo del sistema operativo evita operaciones simultáneas. Los cambios sin guardar tienen recuperación en el mismo navegador.

Las URLs e identidades históricas y la importación original están protegidas. La aplicación sólo escucha en 127.0.0.1, requiere un token local y rechaza orígenes externos. La vista previa bloquea conexiones a servicios de producción; YouTube puede reproducirse al solicitarlo.

Las fuentes privadas siguen en Herramientas/Recursos/Guias. Las regeneraciones generales Python y Node utilizan la instantánea publicada, con las mismas plantillas de la vista previa. No editar manualmente esas fuentes ni las exportaciones públicas.

## Pruebas aisladas

- python Herramientas/Pruebas/test_guias_editor.py
- node Herramientas/Pruebas/guias_editor.browser.cjs

La prueba de navegador usa Playwright y Edge disponibles en el entorno de desarrollo, inicia un proyecto temporal y no modifica las guías reales.

## Importar y exportar una guía

**Exportar guía** descarga los datos editoriales de la guía seleccionada en JSON UTF-8, incluidos los cambios sin guardar. No guarda ni genera la web.

**Importar guía**, junto a Nueva guía, permite seleccionar un JSON, revisar el resumen y confirmar. Guardá antes los cambios pendientes. La importación confirmada se guarda como borrador y se abre automáticamente; no genera HTML. Las imágenes ausentes conservan alt y leyendas y aparecen pendientes. Podés elegirlas después desde la biblioteca. Las referencias locales faltantes se conservan al volver a exportar mientras no las reemplaces o descartes.

Si coincide una dirección, elegí **Importar como nueva guía** o **Reemplazar la guía existente**. Reemplazar exige una confirmación adicional y respaldo; conserva la URL y también deja la guía como borrador. La publicación actual no cambia, pero revisá ese estado antes de una generación posterior. Cancelar no modifica la biblioteca.

El formato incluye referencias a recursos, no los archivos multimedia. Documentación autónoma para compartir con ChatGPT: [FORMATO_IMPORTACION.md](FORMATO_IMPORTACION.md). Esquema formal: [FORMATO_IMPORTACION.schema.json](FORMATO_IMPORTACION.schema.json). Ejemplo: [EJEMPLO_GUIA_IMPORTACION.json](EJEMPLO_GUIA_IMPORTACION.json). El ejemplo no se importa automáticamente ni se considera una guía terminada.

Pruebas específicas: python Herramientas/Pruebas/test_guias_interchange.py y node Herramientas/Pruebas/guias_interchange.browser.cjs.

## Publicación visible y retirada

En la cabecera de la guía están **Guardar como borrador**, **Publicar guía** (o
**Actualizar publicación**) y **Retirar publicación**. Publicar y retirar guardan
primero la fuente editable, muestran el plan y requieren **Generar web local**.
La cabecera distingue el estado editorial de la última publicación local.

Guardar como borrador nunca retira por sí solo una página ya generada. Para
retirarla usá la acción explícita. La retirada conserva contenido, identidad y
respaldos, quita la tarjeta y la búsqueda, y deja una página de no disponibilidad
en la URL histórica. Editar una publicación y guardar tampoco cambia la web hasta
confirmar la generación. Si la validación falla, corregí lo indicado y volvé a
publicar: el guardado se conserva y la versión pública anterior no se sobrescribe.

Para subir los archivos generados a GitHub usá `scripts/Actualizar-LAqP.ps1`,
según las instrucciones de `Herramientas/README.md`. La vista previa sigue siendo
privada. No se publicó ni cambió automáticamente el borrador real de minifaces.
