# Comunidad: migraciones de Supabase

**Estado: definitivas, probadas en local. En producción están aplicados `01` a `08` y verificados con `90` (2026-12-24); las funciones `avatar` y `account-delete` están desplegadas desde el mismo día. Probadas desde la web local, con baja real y sin restos. Faltan la web y `09`.** Este archivo es la guía de implementación; el resto de la carpeta `supabase/` está explicado en [../README.md](../README.md).

Agregan amistades, likes, menciones, notificaciones, privacidad, bloqueos y moderación al proyecto actual de Supabase. No crean otra base ni otro sistema de acceso. No borran ni reescriben cuentas, perfiles, comentarios, favoritos, alineaciones ni valoraciones.

## Orden

| Paso | Qué | Qué hace | Depende de |
| --- | --- | --- | --- |
| 1 | Respaldo con `pg_dump` | Es la única forma de recuperar una cuenta eliminada o los datos que borra `99b` | – |
| 2 | `00-inspeccion.sql` | Sólo lee: compara producción con lo esperado | – |
| 3 | `../manager-social-production.sql` y `../avatar-lifecycle.sql` | El primero admite comentarios y favoritos de DT; el segundo impide borrar una foto en uso. Los dos aplicados en producción el 2026-12-24 | `schema.sql`, `account-features-production.sql` |
| 4 | `01-base.sql` | Guarda el estado anterior; clubes, privacidad, bloqueos, restricciones, límites de frecuencia, nombres reservados | `schema.sql`, `account-features-production.sql` |
| 5 | `02-notificaciones.sql` | Avisos | 01 |
| 6 | `03-amistades.sql` | Amistad, perfiles, búsqueda y secciones compartidas | 01, 02 |
| 7 | `04-comentarios.sql` | Likes, orden, menciones, respuestas y bloqueo por RLS | 01 a 03 |
| 8 | `05-moderacion.sql` | Reportes, restricciones y registro | 01 a 04 |
| 9 | `06-avatares.sql` | Referencias de avatares y límite de cambios por hora | 01, `avatar-lifecycle.sql` |
| 10 | `08-cuentas.sql` | Eliminación de cuentas y topes de almacenamiento | 01 a 05 |
| 11 | `07-administrador.sql` | Una única cuenta oficial, por su ID | 01 a 05 |
| 12 | `90-verificacion.sql` | Sólo lee: consultas 1 a 14 y 16 | todo lo anterior |
| 13 | Desplegar las funciones `../functions/avatar` y `../functions/account-delete` | Una valida y guarda las fotos; la otra elimina la cuenta de quien lo pide | 06 y 08 |
| 14 | Publicar la web nueva y probarla | – | 01 a 08 y las dos funciones |
| 15 | `09-cierre.sql` | Cierra la lectura directa y la subida directa de fotos. Después, los límites del bucket en el panel | la web nueva publicada |
| 16 | `90-verificacion.sql`, consultas 15 y 16 | Sólo lee | 09 |

- **El SQL va antes que la web; `09`, después.** La web nueva pide columnas y funciones que crean 01 a 08. La web actual sigue funcionando completa con 01 a 08 aplicados, incluida la subida de fotos. Con `09` dejaría de mostrar comentarios y de aceptar fotos.
- Cada archivo es una transacción: si falla, no queda aplicado a medias. Todos se pueden repetir.
- **No vuelvas a ejecutar `schema.sql` después de 01:** repondría funciones, permisos y límites anteriores.
- Si otra operación tiene tomada una tabla, el archivo falla a los 5 segundos. Se vuelve a ejecutar.
- Entre el paso 14 y el 15 conviene esperar unos 15 minutos, por la caché de los navegadores.

### Límites del bucket

Supabase pide no modificar por SQL los registros de Storage. Se cambian en el panel: *Storage > Files > Buckets > avatars > Edit bucket*. Son una segunda barrera: la función `avatar` ya rechaza lo que no cumple.

| Momento | Tamaño máximo | Formatos |
| --- | --- | --- |
| Hoy, y antes de revertir (`98`) | 2 MB (2097152) | `image/jpeg`, `image/png`, `image/webp` |
| Después de `09` | 300 KB (307200) | `image/webp` |

El bucket sigue siendo público en los dos casos.

### Preproducción

Hacé primero el recorrido completo en un proyecto aparte. La dirección del proyecto (`npyvbqzgcdoujfxefsdr.supabase.co`) está escrita en `schema.sql`, `avatar-lifecycle.sql`, `js/supabaseClient.js` y `Herramientas/Mantenimiento/avatars.py`: en las copias de prueba hay que reemplazarla por la del proyecto nuevo, o las fotos se rechazan. Las dos funciones admiten el dominio de prueba con la variable `LAQP_ALLOWED_ORIGINS` (direcciones separadas por comas). En producción no hace falta: aceptan `https://laqp.website`.

## Qué toca cada archivo

| Archivo | Tablas anteriores | Objetos nuevos |
| --- | --- | --- |
| 01 | `profiles` (+2 columnas), `account_settings` (+4) | `user_blocks`, `user_restrictions`, `private.rate_counters`, `private.community_state` |
| 02 | – | `notifications` |
| 03 | – | `friendships` |
| 04 | `comments` (+2 columnas, 1 política restrictiva; reemplaza sus dos funciones de validación) | `comment_likes`, `comment_mentions` |
| 05 | `staff_roles` (quita permisos de escritura), `comment_reports` (1 trigger) | `moderation_log` |
| 06 | reemplaza `avatar_is_referenced()` | `avatar_change_gate()` |
| 07 | `staff_roles` (1 fila, 1 índice único, 1 trigger) | `private.assign_official_admin()` |
| 08 | `comments.user_id` admite nulo; triggers en `profiles`, `saved_items`, `saved_lineups` y `ratings` | `private.deleted_accounts`; `account_prepare_deletion()`, `account_delete_request()` y `account_pending_files()`, sólo para la clave de servicio |
| 09 | políticas restrictivas en `comments`, `comment_reports`, `staff_roles` y `storage.objects` | – |

## Seguridad

- **Tablas nuevas:** RLS activo y sin acceso directo. Todo pasa por funciones que validan con `auth.uid()`.
- **Lista de amigos: privada, sin excepciones.** `list_people()` no tiene dónde indicar a otra persona y exige sesión: devuelve sólo la propia. No hay opción para compartirla. De los demás se ve la cantidad (`get_profile().friend_count`), igual para todos; si se ocultara ante un bloqueo, lo delataría. Tampoco el equipo de moderación puede consultarla desde la web.
- **Bloqueos, en los dos sentidos:** ninguna de las dos personas ve los comentarios, respuestas, avisos, menciones ni secciones compartidas de la otra, ni puede responderle, darle like o pedirle amistad. Rige en las funciones y también al consultar la tabla en forma directa. Queda visible la ficha pública (nombre, foto y biografía).
  - Excepción: quien fue bloqueado por la cuenta oficial sigue viendo los comentarios de esa cuenta.
  - Límite: los comentarios son públicos. Una persona bloqueada puede leerlos si cierra la sesión.
- **Políticas restrictivas:** se suman con AND a las que ya existen en producción, aunque tengan otro nombre. No las reemplazan.
- **Cuenta oficial:** el rol se liga al ID de Supabase Auth. Un índice único impide un segundo administrador y un trigger protege la fila. No se puede asignar desde la API, ni siquiera con la clave de servicio. Si ya hay otra cuenta administradora, 07 se detiene sin cambiar nada y pide indicarla.
- **Avatares:** la función de servidor comprueba sesión, frecuencia, estructura del archivo y dimensiones reales; quita los metadatos y reemplaza la foto anterior. Después de `09` es la única forma de guardar un archivo.
- **Esquema `private`:** no debe figurar en *Project Settings > Data API > Exposed schemas*.
- Ninguna función devuelve correos. El ID de una cuenta sí es público: identifica al autor de cada comentario y no otorga permisos.

### Límites por cuenta

| Acción | Tope |
| --- | --- |
| Comentar | 1 cada 10 s y 60 por hora |
| Editar comentarios | 60 por hora |
| Avisos por mención | 5 por comentario y 60 por día |
| Likes | 60 por minuto |
| Solicitudes de amistad / reportes | 20 por día cada uno |
| Bloqueos | 60 por día |
| Cambio de foto / intento de eliminar la cuenta | 10 por hora cada uno |
| Alineaciones | 100, de hasta 2 MB cada una y 20 MB en total |
| Favoritos por cuenta / valoraciones | 5.000 / 2.000 |

## Eliminar una cuenta

Hay dos caminos con el mismo resultado:

- **La propia persona, desde Configuración.** La función `account-delete` exige una sesión válida, un ingreso con contraseña o Google hecho en los últimos 10 minutos y el nombre de usuario escrito. Toma la cuenta de la sesión, nunca de lo que manda el navegador.
- **La administración**, con `Herramientas/Mantenimiento/eliminar_cuenta.py`.

### Qué pasa si algo falla

| Momento de la falla | Cómo queda | Cómo se resuelve |
| --- | --- | --- |
| Antes de que Supabase Auth elimine la cuenta | Entera: con su foto, su perfil y todos sus datos | La persona vuelve a intentarlo |
| Mientras la elimina | Entera: la base borra todo en una transacción o no borra nada | Ídem |
| Después, al borrar sus archivos | Sin ningún dato personal en la base. Los archivos quedan anotados en `private.deleted_accounts` | Solo: cada baja y cada cambio de foto de cualquier persona vuelve a intentarlo. En el momento: `eliminar_cuenta.py --pendientes --eliminar` |
| Se pierde la respuesta | Eliminada | La web comprueba que la cuenta ya no existe y avisa que terminó |

La anotación contiene sólo el ID de la cuenta eliminada y se retira al día siguiente de no quedar archivos. Si se restaura un respaldo y la cuenta vuelve a existir, sus archivos dejan de considerarse pendientes.

### Qué pasa con los datos

- Los comentarios con respuestas ajenas quedan como «Comentario eliminado», sin texto ni autor. Los demás se borran. Lo que escribieron otras personas no cambia, incluido un `@nombre` escrito a mano, que queda como texto.
- Se borran amistades, bloqueos, likes, menciones, avisos, favoritos, alineaciones, valoraciones, ajustes y reportes. El registro de moderación conserva la acción, sin el texto ni la cuenta.
- La documentación de Supabase advierte que no se puede eliminar una cuenta dueña de archivos. Este proyecto ya no tiene esa restricción (comprobado el 2026-12-24; bloque R de 00). Si volviera, Auth rechazaría la baja y la cuenta quedaría entera. La cuenta se elimina con la API de Auth y los archivos con la de Storage; por SQL no se toca ningún registro de Storage.
- La foto se guarda con una hora de caché: después de borrarla, una copia intermedia puede seguir visible en su dirección hasta que vence.
- El programa de administración simula por defecto y necesita la clave de servicio como variable de entorno.
- Al eliminarse la cuenta se cierran sus sesiones. Un permiso ya emitido puede seguir siendo legible hasta que vence (1 hora por defecto en Supabase), pero no puede escribir: las funciones y las claves foráneas exigen que la cuenta exista.
- Una cuenta restringida también puede eliminarse y registrarse de nuevo con otro nombre.
- La cuenta oficial está protegida.

## Reversión

`01` guarda en `private.community_state` una copia de las funciones y permisos que haya **en producción** en ese momento; `07`, los roles que cambia.

1. Reponer en el panel los límites anteriores del bucket, si se habían cambiado, y ejecutar `98-reabrir.sql`: vuelve a abrir la lectura y la subida directas. No borra nada.
2. Publicar la web anterior.
3. `99-reversion.sql`: repone funciones, triggers, políticas, permisos, índices y roles. No borra datos: las tablas de la comunidad quedan sin uso y se recuperan al reaplicar.

**Irreversible, separado y opcional:** `99b-borrar-datos.sql` elimina los datos de la comunidad. Exige haber ejecutado 99 y escribir una confirmación.

| Situación | ¿Alcanza con 99? |
| --- | --- |
| Volver a la web anterior | Sí |
| Recuperar una cuenta eliminada o sus comentarios | No: respaldo |
| Recuperar amistades, likes o avisos después de `99b` | No: respaldo |
| Recuperar un avatar borrado de Storage | No: el respaldo de la base no incluye archivos. `avatars.py` guarda una copia antes de tocarlos |
| Volver `comments.user_id` a obligatorio | Sólo si no se eliminó ninguna cuenta con respuestas. La web anterior funciona igual |

Mientras la etapa está revertida, los bloqueos y las restricciones no tienen efecto.

## Riesgos

- **04 y 08** cambian los triggers de comentarios. Después de aplicarlos, publicá, editá y borrá un comentario de prueba.
- **Límites del bucket:** cambiarlos antes de publicar la web nueva cortaría la subida de fotos de la actual. Los archivos existentes no cambian.
- Si producción ya tuviera una versión anterior de `avatar-lifecycle.sql` (bloque N de 00), las políticas `avatars_immutable` y `avatars_webp_only` ya estarían impidiendo cambiar la foto con la web actual. Se resuelve al publicar la nueva.
- **07** da permisos de administración: verificá el ID dos veces.
- Los pasos 13 y 14 van juntos: sin las funciones desplegadas, la web nueva no puede cambiar fotos ni eliminar cuentas.
- El bloque Q de 00 muestra si hay tablas que impedirían eliminar una cuenta o que guardan su ID sin relación. Si aparece alguna que no está en estos archivos, resolvelo antes de desplegar `account-delete`.

## Pruebas

Desde la raíz del proyecto, sin conexión a Supabase:

```
node --test Herramientas/Pruebas/comunidad-sql.test.cjs Herramientas/Pruebas/comunidad-seguridad.test.cjs Herramientas/Pruebas/avatar-funcion.test.cjs Herramientas/Pruebas/cuenta-funcion.test.cjs
node Herramientas/Pruebas/comunidad-concurrency.mjs
node Herramientas/Pruebas/comunidad.browser.cjs
python -m unittest Herramientas.Pruebas.test_avatars
```
