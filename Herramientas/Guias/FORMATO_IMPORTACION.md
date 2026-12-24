# Formato de intercambio de Guías LAqP — versión 1

Este documento es autónomo: puede entregarse a ChatGPT para generar archivos compatibles sin consultar el código del editor.

## Instrucción sugerida para ChatGPT

«Prepará un archivo JSON UTF-8 del formato laqp.guide, schema_version 1, siguiendo este documento. Escribí contenido editorial original y verificado. Dejá src vacío en las imágenes que yo produciré después y conservá el alt y la leyenda planificados. No inventes capturas, rutas, enlaces, videos ni instrucciones técnicas. Usá únicamente componentes autorizados. Entregá el archivo JSON para descargar, sin comentarios ni bloques Markdown dentro del archivo».

## 1. Archivo y envoltorio

Extensión recomendada: .json. Codificación UTF-8, con o sin BOM. Máximo 5 MiB. Un archivo contiene exactamente una guía.

El objeto raíz admite exactamente tres propiedades:

| Campo | Obligatorio | Valor |
|---|---|---|
| format | Sí | Texto exacto laqp.guide |
| schema_version | Sí | Entero 1 |
| guide | Sí | Objeto editorial definido abajo |

No incluir revision, identities, legacy, rutas de respaldos, carpetas temporales, sections calculadas ni código de la aplicación. No usar comentarios, comas finales, NaN, Infinity ni claves duplicadas. No se aceptan campos desconocidos: el editor informa el problema para evitar pérdidas silenciosas.

El archivo FORMATO_IMPORTACION.schema.json de esta carpeta define el esquema JSON Schema 2020-12. No es necesario instalar una biblioteca para importar: el editor utiliza su validador propio y comprueba además rutas, componentes, recursos y conflictos. El identificador HTTPS del esquema es un identificador del documento; no implica que se haya publicado en esa URL.

## 2. Campos de guide

Sólo title y blocks son obligatorios. El editor agrega los valores predeterminados indicados a los campos omitidos. En las exportaciones conserva los valores existentes.

| Campo | Tipo / valor predeterminado | Significado |
|---|---|---|
| id | Texto opcional | Identificador y segmento estable de URL. Minúsculas ASCII, números y guiones entre palabras; máximo 140 caracteres. Si falta, se deriva del título. |
| title | Texto obligatorio, no vacío; máximo 300 | Título visible. |
| description | Texto; vacío | Descripción editorial. |
| category | Texto; PES 2018 | Categoría interna. |
| author | Texto; vacío | Autor real. No inventarlo. |
| date | Texto; vacío | Fecha de publicación YYYY-MM-DD o vacía si está pendiente. |
| updatedAt | Texto; vacío | Fecha de actualización real, en el mismo formato. |
| readTime | Texto; vacío | Ejemplo: 6 min. Vacío permite la estimación del generador. |
| locale | Texto; es | Esta versión sólo admite español. |
| status | draft, published o hidden | Se conserva al exportar, pero toda importación queda en draft. |
| visibility | catalog, archive o unlisted; catalog | Ubicación editorial. No es una contraseña ni control de acceso. |
| indexable | Booleano; true | Configuración de indexación; no publica la guía por sí misma. |
| image | Texto; vacío | Referencia de la portada. Vacío significa pendiente. |
| thumbnail | Texto; vacío | Referencia de miniatura. Marco 4:3; recomendado 960 × 720 px. |
| thumbnailPosition | Texto; center | center, top, bottom, left, right o dos porcentajes X/Y entre 0 y 100, por ejemplo 50% 30%. |
| thumbnailFit | cover o contain; cover | Recortar para llenar o mostrar completa sin deformación. |
| seo | Objeto; vacío | Sólo title, description e image; todos textos opcionales. |
| blocks | Lista obligatoria | Bloques ordenados. Puede estar vacía para un borrador inicial. |
| related | Lista de IDs; vacía | Referencias a otras guías; se preserva el orden. |
| tutorialIds | Lista de textos; vacía | IDs del catálogo histórico de videos. Para videos nuevos, usar un bloque video. |
| platforms | Lista opcional | Valores PC, PS4 y PS5. Metadatos existentes. |
| faq | Lista; vacía | Pares [pregunta, respuesta], como se explica abajo. |
| showFaq | Booleano; false | Mostrar preguntas adicionales revisadas. |
| toc | auto, on u off; opcional | Compatibilidad con fuentes anteriores. El diseño aprobado actual no muestra índice. |

No se aceptan URLs arbitrarias de imágenes remotas. Las imágenes se incorporan mediante la biblioteca del editor. Las propiedades de imagen y SEO no contienen datos binarios ni Base64.

## 3. Bloques: orden, identidad y jerarquía

Cada bloque es un objeto con type obligatorio y un id opcional. El id, si se proporciona, usa las mismas reglas de caracteres que los IDs de guías. Debe ser único dentro del artículo. Si falta, se genera al importar.

Los IDs de bloque son locales a una guía: una copia puede conservarlos sin colisionar con otra página. Se rechazan IDs repetidos dentro del mismo artículo y nombres reservados por las plantillas. No usar contenido, indice, articulo, relacionadas, videos, comunidad, resources-title, related-title, header ni prefijos card-.

El orden de cada lista se conserva exactamente. No ordenar alfabéticamente ni aplanar los bloques.

- blocks contiene secciones principales o bloques de contenido.
- section genera un H2 y contiene children.
- Dentro de una section pueden aparecer bloques y subsection.
- subsection genera un H3 y sólo puede estar dentro de una section.
- Una subsection contiene bloques de contenido; no otras secciones o subsecciones.
- Los demás tipos no admiten children.
- El H1 lo genera el título de la guía. No agregar otro H1 como contenido.

Se admiten hasta 1000 bloques en total y un máximo de 20 niveles de estructura JSON contando objetos y listas. La jerarquía editorial real es más limitada, como se indica arriba.

## 4. Todos los tipos admitidos

Todos admiten id y type. No agregar otras propiedades fuera de las enumeradas.

| type | Campos específicos | Campos requeridos además de type |
|---|---|---|
| section | title (texto), children (lista) | title y children |
| subsection | title (texto), children (lista) | title y children |
| paragraph | text, href y link_text (textos) | text |
| list | items (lista de textos) | items |
| steps | items (lista de textos) | items |
| image | src, alt, caption (textos), width (full o compact) | Ninguno: admite archivo pendiente |
| gallery | images (lista de objetos de imagen), columns (entero 1, 2 o 3) | images |
| note | title y text (textos) | Ninguno; completar antes de publicar |
| tip | title y text (textos) | Ninguno; completar antes de publicar |
| warning | title y text (textos) | Ninguno; completar antes de publicar |
| code | title, language y code (textos) | code |
| video | title, video_id (textos), start_seconds (entero) | Ninguno; completar antes de publicar |
| download | name, url, text y size (textos) | Ninguno; completar antes de publicar |
| component | component (ID registrado) | component |

Las listas y pasos contienen un texto por elemento. No añadir numeración manual a steps. Máximo 2000 elementos por lista.

Los textos se presentan como texto, no como HTML. No incluir etiquetas para formatear párrafos. Un ejemplo de HTML o JavaScript dentro de code se muestra escapado para copiar: nunca se ejecuta como parte del artículo. No incluir style, script, onclick, rutas de módulos ni otras propiedades ejecutables.

### Imágenes y galerías pendientes

Un bloque de imagen pendiente usa src vacío, por ejemplo:

    {"type":"image","src":"","alt":"Descripción de la captura que se añadirá","caption":"Qué deberá observar el lector","width":"full"}

Una galería contiene objetos con únicamente src, alt y caption. Cada imagen puede quedar pendiente por separado. Máximo 200 imágenes por galería. No se utilizan rutas ficticias ni imágenes generadas para completar estos campos.

Si se proporciona una referencia válida pero el archivo no existe en la computadora receptora, el importador conserva esa referencia internamente y la convierte en pendiente para editar y previsualizar sin imágenes rotas. La exportación posterior recupera la referencia original si todavía no se eligió otro archivo. El mismo criterio se aplica a portada, miniatura, imagen SEO y archivos descargables locales.

### Referencias locales

Las imágenes sólo pueden referenciar archivos bajo assets/ o img/, con o sin barra inicial. Extensiones admitidas: png, jpg, jpeg, webp, gif, avif.

Las descargas locales pueden usar zip, rar, 7z, pdf o txt dentro de esas ubicaciones. Los archivos faltantes quedan pendientes. El JSON no los empaqueta y el importador no los descarga de Internet.

Se rechazan rutas absolutas de Windows, rutas UNC, barras invertidas como separadores, segmentos . o .., escapes de directorio y referencias fuera del proyecto. No usar rutas de Herramientas ni carpetas temporales.

### Enlaces y descargas externas

href y url admiten enlaces HTTP o HTTPS válidos, sin usuario y contraseña. No se permiten javascript:, data:, file: ni protocolos ejecutables.

Los enlaces internos de párrafo pueden apuntar a /guia/, /option-files/, /spider-patch/ o /tools/pes-2018-rating-calculator/. Los enlaces internos pueden contener parámetros o fragmentos. En el diseño actual los enlaces opcionales de párrafo se presentan como recursos complementarios.

Para un archivo externo usar download. Por ejemplo, el enlace de herramientas proporcionado para minifaces es:

    https://sharemods.com/cany3yze8rel/Herramientas_para_crear_Minifaces_LAqP.rar.html

Debe conservarse como enlace externo, sin extraerlo ni convertirlo en una ruta local inventada. text contiene su descripción e instrucciones; size es opcional y no debe inventarse.

### Videos

video_id contiene únicamente el ID de YouTube, no la URL completa: 11 caracteres entre letras, números, guion y guion bajo. Puede estar vacío si aún está pendiente.

start_seconds es un entero entre 0 y 604800; el valor predeterminado es 0. No inventar IDs ni asociar videos de otras versiones. Un video conocido debe acompañarse de un título coherente y de su tiempo real cuando corresponda.

Ejemplo de video válido para una guía de instalación de Spider Patch 2026 V3 en PC (no asociarlo a la guía de preparación o minifaces sólo por ser un ejemplo):

    {"type":"video","title":"Instalación de Spider Patch 2026 V3 para PC","video_id":"hdw99GZaYSc","start_seconds":299}

### Componentes interactivos

Registro autorizado de esta versión:

| ID exacto | Nombre |
|---|---|
| generador-powershell-minifaces | Renombrar minifaces |

Representación:

    {"type":"component","component":"generador-powershell-minifaces"}

El archivo identifica el componente; su implementación procede del registro del proyecto. No incluir JavaScript, HTML o rutas de scripts. Un componente desconocido impide la importación y no se ejecuta.

### Preguntas frecuentes

faq es una lista de listas de exactamente dos textos:

    [["Pregunta uno","Respuesta uno"],["Pregunta dos","Respuesta dos"]]

showFaq controla su presentación. Se admiten hasta 200 pares; si se muestran en una publicación deben estar completos. No agregar automáticamente datos estructurados FAQ ni preguntas de relleno.

## 5. Qué ocurre al importar

1. Se valida el archivo y se calcula el resumen. Todavía no se guarda nada.
2. El usuario revisa título, categoría, cantidad de bloques, secciones, imágenes pendientes y componentes, además de las advertencias.
3. Si el ID ya existe, se permite crear una guía nueva o reemplazar la coincidente. El reemplazo requiere confirmación adicional y respaldo.
4. Un ID reservado por una guía histórica eliminada no se puede reutilizar: sólo se admite crear otra dirección.
5. Al confirmar, se guarda un borrador y se abre en el editor. Nunca se generan HTML automáticamente.

Al crear una copia se elige un ID de guía libre. Los IDs de bloque válidos se conservan porque su ámbito es el artículo; los omitidos se generan. El reemplazo conserva la URL de la guía existente y su registro histórico de anclas.

IMPORTANTE: un reemplazo también queda como borrador. La web actual no cambia durante la importación. Antes de generar otras publicaciones, revisar el estado de la guía reemplazada: el sistema ordinario excluye los borradores de la generación.

Las relaciones hacia guías que no existen se conservan como referencias pendientes, con advertencia. No se inventan guías relacionadas. Los IDs de tutoriales son referencias al catálogo existente, no una forma de definir videos nuevos.

La revisión expira a los 15 minutos. Si otra ventana guarda cambios, se debe revisar el archivo nuevamente para evitar sobrescribir una biblioteca más reciente.

## 6. Reglas adicionales

- Cadenas individuales: hasta 100000 caracteres salvo límites menores indicados. Títulos de sección: hasta 1000; direcciones: hasta 4000.
- description, category, author, readTime y campos SEO: hasta 5000 caracteres.
- related, tutorialIds y platforms: hasta 200 elementos.
- No se aceptan controles de texto salvo salto de línea, retorno y tabulación.
- Las fechas no vacías deben ser fechas reales ISO. La publicación aplica además sus validaciones de coherencia temporal.
- Las imágenes sin archivo, sin alt o las galerías incompletas se pueden importar como borradores; deben completarse antes de publicar. Para publicar también deben estar completos el autor, la fecha, la descripción y los demás campos obligatorios del editor.
- Exportar incluye los datos editoriales actuales de la guía seleccionada, aunque existan cambios sin guardar. No guarda ni publica.
- No se exportan archivos binarios. En otro equipo habrá que seleccionar o subir los recursos faltantes.

## 7. Compatibilidad entre versiones

La versión 1 es un contrato cerrado. No inventar campos ni tipos adicionales. Si el proyecto incorpora un nuevo tipo o ajuste incompatible, deberá actualizar el formato y su documentación o implementar una migración explícita. Una versión desconocida se rechaza; no se intenta interpretarla parcialmente.

El exportador proyecta campos editoriales documentados, excluyendo la biblioteca completa, revisiones, respaldos, identidades protegidas y estructuras calculadas. Si encuentra un ajuste desconocido, lo informa en vez de descartarlo silenciosamente.

## 8. Ejemplo completo y válido

El siguiente ejemplo también se entrega como EJEMPLO_GUIA_IMPORTACION.json en esta carpeta. Es una guía de preparación para editar PES 2018, no una guía técnica completa de instalación de minifaces. Contiene imágenes pendientes y no debe publicarse sin revisión, fecha y recursos definitivos. Es sólo un archivo de ejemplo: no se incorpora automáticamente a la biblioteca.

    {
      "format": "laqp.guide",
      "schema_version": 1,
      "guide": {
        "id": "preparar-recursos-edicion-pes-2018",
        "title": "Preparar recursos para editar PES 2018",
        "description": "Una lista de preparación para organizar imágenes, respaldos y herramientas antes de una sesión de edición.",
        "category": "Edición",
        "author": "LAqP",
        "date": "",
        "updatedAt": "",
        "readTime": "",
        "locale": "es",
        "status": "draft",
        "visibility": "catalog",
        "indexable": true,
        "image": "",
        "thumbnail": "",
        "thumbnailPosition": "50% 40%",
        "thumbnailFit": "cover",
        "seo": {
          "title": "Preparar recursos de edición para PES 2018 | LAqP",
          "description": "Organizá tus referencias, copias de seguridad y herramientas antes de comenzar a editar.",
          "image": ""
        },
        "related": [
          "importar-kits-pes-2018"
        ],
        "tutorialIds": [],
        "platforms": [
          "PC"
        ],
        "showFaq": true,
        "faq": [
          [
            "¿Es necesario completar las imágenes antes de importar?",
            "No. Pueden incorporarse después desde la biblioteca del editor."
          ]
        ],
        "blocks": [
          {
            "id": "preparacion",
            "type": "section",
            "title": "Antes de empezar",
            "children": [
              {
                "id": "presentacion",
                "type": "paragraph",
                "text": "Reuní las referencias y conservá una copia de los archivos originales antes de trabajar."
              },
              {
                "id": "materiales",
                "type": "list",
                "items": [
                  "Referencias visuales claras.",
                  "Carpeta de trabajo identificable.",
                  "Copia de los recursos originales."
                ]
              },
              {
                "id": "organizacion",
                "type": "steps",
                "items": [
                  "Separá los originales de los archivos de trabajo.",
                  "Identificá las imágenes que vas a utilizar.",
                  "Revisá qué herramientas necesita tu tarea."
                ]
              },
              {
                "id": "respaldo",
                "type": "warning",
                "title": "Conservá los originales",
                "text": "Trabajá sobre copias para poder volver atrás si un resultado no es el esperado."
              },
              {
                "id": "captura-carpetas",
                "type": "image",
                "src": "",
                "alt": "Organización prevista de las carpetas de originales y trabajo.",
                "caption": "Captura pendiente: mostrar las dos carpetas claramente identificadas.",
                "width": "full"
              },
              {
                "id": "observacion",
                "type": "note",
                "title": "Una guía en preparación",
                "text": "Este ejemplo debe revisarse y completarse antes de publicarlo."
              },
              {
                "id": "consejo",
                "type": "tip",
                "title": "Usá nombres claros",
                "text": "Elegí nombres que permitan identificar para qué sirve cada recurso."
              },
              {
                "id": "comprobaciones",
                "type": "subsection",
                "title": "Comprobar la carpeta",
                "children": [
                  {
                    "id": "listar-archivos",
                    "type": "code",
                    "title": "Listar los archivos de una carpeta",
                    "language": "PowerShell",
                    "code": "Get-ChildItem -LiteralPath 'D:\\Mis Minifaces' -File"
                  }
                ]
              }
            ]
          },
          {
            "id": "recursos",
            "type": "section",
            "title": "Recursos complementarios",
            "children": [
              {
                "id": "herramientas",
                "type": "download",
                "name": "Herramientas para crear minifaces LAqP",
                "url": "https://sharemods.com/cany3yze8rel/Herramientas_para_crear_Minifaces_LAqP.rar.html",
                "text": "Consultá las instrucciones y los requisitos del paquete antes de utilizar sus herramientas.",
                "size": ""
              },
              {
                "id": "renombrar",
                "type": "component",
                "component": "generador-powershell-minifaces"
              },
              {
                "id": "vistas",
                "type": "gallery",
                "columns": 2,
                "images": [
                  {
                    "src": "",
                    "alt": "Vista prevista de los archivos originales.",
                    "caption": "Añadir una captura de los originales."
                  },
                  {
                    "src": "",
                    "alt": "Vista prevista de la carpeta de trabajo.",
                    "caption": "Añadir una captura de la carpeta de trabajo."
                  }
                ]
              }
            ]
          }
        ]
      }
    }
