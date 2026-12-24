# Tanda Final · procedencia de los sonidos

Recibidos el 2026-11-15 (la música de los menús, el 2026-11-16). Los originales están intactos en `originales/` (no se publican).
El juego usa versiones optimizadas generadas con `Herramientas/Generadores/procesar_audio_penales.py`
(recorte del fragmento útil, fundidos, nivelación y MP3 VBR -q:a 2). Para regenerarlas: ejecutar ese script.

| Sonido | Archivo del juego (`assets/audio/penales/`) | Fragmento del original | Origen | Licencia | Estado |
|---|---|---|---|---|---|
| crowd-ambience | `crowd-ambience.mp3` (24,9 s, bucle) | 1,0–25,9 s (sin silencio inicial) | Pixabay (según el usuario) | Licencia de Pixabay | Apto; anotar URL |
| whistle | `whistle-1.mp3` (0,92 s), `whistle-2.mp3` (0,57 s) | 12,77–13,69 s y 0,82–1,39 s de un paquete de 8 pitazos | Pixabay (según el usuario) | Licencia de Pixabay | Apto; anotar URL |
| kick | `kick.mp3` (0,23 s) | 0,07–0,30 s (se descarta un ruido secundario a los 0,6 s) | Pixabay (según el usuario) | Licencia de Pixabay | Apto; anotar URL |
| net | `net.mp3` (0,70 s) | 0,12–0,82 s (el original trae un segundo golpe de red a los 0,9 s) | Pixabay (según el usuario) | Licencia de Pixabay | Apto; anotar URL |
| post | `post.mp3` (0,37 s) | 0,05–0,42 s | Pixabay (según el usuario) | Licencia de Pixabay | Apto; anotar URL |
| glove-catch | `glove-catch-1..3.mp3` (~0,24 s c/u) | 22,9 / 19,6 / 17,3 s de un paquete de 28 impactos | Pixabay (según el usuario) | Licencia de Pixabay | Apto; anotar URL |
| crowd-miss | `crowd-miss.mp3` (2,5 s) | 0,25–2,75 s con salida suave | Pixabay (según el usuario) | Licencia de Pixabay | Apto; anotar URL |
| music (menús) | `menu-music.mp3` (56,4 s, bucle; recibida el 2026-11-16) | 0,10–56,45 s: sin el silencio inicial ni la cola/silencio posterior al golpe final; −6,4 dB (el original saturaba) | Pixabay (según el usuario) | Licencia de Pixabay | Apto; anotar título, autor y URL |
| crowd-goal | `local/crowd-goal.mp3` (3,5 s) | 11,2–14,7 s (el estallido; el original sigue 17 s más) | YouTube: «Goal sound effect (big stadium)…», canal *SOUND EFFECTS FOR FREE* — https://youtu.be/aNxw6hYgBuo | **No verificada** | **SÓLO PRUEBAS LOCALES** |

## crowd-goal: por qué no se publica

- La página del video no muestra una licencia Creative Commons comprobable; la palabra «free» del título no es una licencia.
- Las condiciones de YouTube no permiten descargar el audio salvo autorización expresa del titular.
- Medidas tomadas: el recorte está en `assets/audio/penales/local/`, excluido de la publicación (`_config.yml`) y de Git
  (`.gitignore`, igual que el original). Además, en el manifiesto tiene `"localOnly": true`, así que el motor
  sólo lo reproduce en `localhost`/`127.0.0.1`: si llegara a publicarse, no sonaría.
- Antes de publicar: reemplazarlo por un festejo con licencia clara (p. ej. Pixabay o Freesound CC0) o conseguir
  autorización escrita del canal. Sin este archivo el juego funciona igual (el gol se festeja sin grito de público).

## Sugerencia

Guardar en esta carpeta la URL de cada página de Pixabay (o una captura) para tener la constancia de licencia.
