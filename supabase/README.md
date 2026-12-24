# Supabase de LAqP.website

Todo lo que usa el sitio en Supabase. Ninguna clave secreta está en esta carpeta ni debe agregarse.

**Para implementar cuentas y comunidad: [comunidad/README.md](comunidad/README.md).** Tiene el orden exacto, las comprobaciones, la reversión y los riesgos.

## Por implementar

| Archivo | Para qué |
| --- | --- |
| `manager-social-production.sql` | Paso 3 de la guía. Comentarios y favoritos de DT. **Aplicado en producción el 2026-12-24** |
| `avatar-lifecycle.sql` | Paso 3 de la guía. Impide borrar una foto en uso. **Aplicado en producción el 2026-12-24** |
| `comunidad/00` a `09`, `90` | Migraciones, inspección y verificación |
| `comunidad/98`, `99`, `99b` | Volver atrás. `99b` borra datos y no se puede deshacer |
| `functions/avatar`, `functions/account-delete`, `functions/_shared` | Funciones de servidor. Las dos usan `_shared` |
| `config.toml` | Las dos funciones exigen sesión (`verify_jwt`) |
| `ahorcado-ranking.sql` | Ranking del Ahorcado. Independiente de la comunidad; se autoriza aparte |

## Ya instalado: no volver a ejecutar

Son el historial de cómo se construyó la base. Sirven para crear un proyecto de prueba desde cero, no para el de producción: algunos repondrían permisos o límites viejos.

| Archivo | Qué instaló |
| --- | --- |
| `schema.sql` | Perfiles, comentarios, reportes, roles y bucket de avatares |
| `account-features-production.sql` | Favoritos, alineaciones y valoraciones |
| `storage-avatars-setup.sql`, `storage-avatars-upsert.sql` | Subida directa de fotos |
| `rankings.sql`, `rankings-catalog.sql`, `functions/football-rankings` | Rankings de videojuegos |

Los archivos `rankings-games*.sql` son de los rankings y no intervienen en la comunidad; su estado está en `SETUP.md`, que explica también la configuración de Auth, correo y Google.

Para un proyecto de prueba: `schema.sql` y después la guía de la comunidad desde el paso 2.
