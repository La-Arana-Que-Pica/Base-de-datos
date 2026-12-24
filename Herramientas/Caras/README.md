# Caras editadas por LAqP

Abrir **Abrir caras editadas.bat** (requiere Python 3 con Tkinter, incluido en
la instalación habitual de Windows), o ejecutar `python gestionar_caras.py`.
No necesita instalar paquetes.

1. Elegir un equipo; se pueden buscar nombres o IDs y usar Anterior/Siguiente.
2. Hacer clic en la columna Editada, doble clic sobre un jugador o seleccionar
   varios y pulsar Espacio.
3. Usar Marcar TODO el equipo / Desmarcar TODO el equipo para actuar sobre el
   plantel completo, incluso si hay una búsqueda de jugadores activa.
4. Guardar CSV (Ctrl+S). Si se cierra con cambios, se ofrece guardarlos.

Lee los CSV actuales de jugadores, equipos y planteles desde `database/`.
Guarda exclusivamente `database/caras_editadas.csv`: columnas `Id;Edited`, con
`1` para editada y `0` para desmarcada. Un ID ausente se considera sin marcar.
La marca es global por ID PES: vale para club y selección y se conserva al
cambiar de equipo. Los IDs que dejan de aparecer en un export se conservan al
guardar. Nunca se modifican los CSV originales.

`database/scanned_players.csv` es la fuente para las caras escaneadas. Se
muestran como **Escaneada**, bloqueadas para clic, doble clic, Espacio y marcado
masivo. No se exportan como editadas, incluso si tenían una marca antigua. En
la web **Cara escaneada** tiene prioridad sobre cualquier marca de edición.

Se guarda una copia del CSV anterior en
`LAqP-externo/Salidas/<proyecto>/caras_editadas/anterior.csv` antes de reemplazarlo.
Para recuperar esa copia, cerrar el programa y copiarla sobre el CSV público.

La ficha del jugador consulta este CSV al cargar. Para actualizar también el
contenido estático sin JavaScript, ejecutar el generador habitual de la web.
Publicar el CSV junto con los cambios del sitio. El registro comienza vacío:
no se deduce autoría a partir de minifaces ni de las caras escaneadas de PES.
