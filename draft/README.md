> **Formato vigente:** 16 equipos, cuatro rondas (Octavos → Cuartos → Semifinal → Final), 15 partidos en el cuadro. Las notas de fases anteriores y sus muestras de 32 equipos/cinco rondas son históricas; no describen el formato nuevo.

# LAqP Draft — experiencia de simulación y motor V2

Prototipo estático aislado en /draft/. Servir la raíz por HTTP y abrir /draft/ (por ejemplo: python -m http.server 8000 --bind 127.0.0.1). Sin build ni dependencias externas.

## Ventanas de sustituciones y entretiempo

Prueba específica: `node draft/tests/substitution-windows.mjs`. Cubre límites, varios cambios en una detención, entretiempo sin gasto de ventanas, una ocasión pendiente al 45′, pausa/reanudación sin duplicados y continuidad de los límites en prórroga. `playback.mjs`, `match-experience.mjs` y `tournament.mjs` verifican además las velocidades, el XI de planificación, la química congelada y las campañas completas.

Cada partido permite 5 cambios y 3 ventanas durante el juego. La primera sustitución válida de una detención abre y consume una ventana; los cambios siguientes de esa misma detención usan la misma. Abrir/cerrar el menú sin cambiar no consume nada. La ventana se cierra cuando avanza efectivamente el siguiente minuto simulado, no al cerrar el menú ni al pulsar reproducir. En el entretiempo (tras todos los eventos del 45′) el partido se pausa y espera «Continuar segundo tiempo». Los cambios allí descuentan del máximo de 5, pero no usan ventanas, incluso si ya se gastaron las tres. Se pueden modificar las tácticas durante la pausa. La prórroga conserva ambos límites, sin cupos adicionales. Los simuladores automáticos sin interfaz continúan tras el 45′ para poder ejecutar análisis y pruebas masivas; la reproducción interactiva exige confirmación.

## Análisis previo de clasificación

La pantalla «Preparar equipo» muestra una probabilidad **aproximada** de clasificación para ambos equipos, redondeada a pasos de cinco puntos, una barra comparativa y hasta tres observaciones. Se ejecutan 64 partidos completos con el `MatchEngine` existente, semillas locales fijas y táctica inicial equilibrada; cuentan prórroga y penales. No se usan ni consumen la semilla o el RNG de la campaña, y las simulaciones no modifican planteles reales. La estimación se recalcula cuando cambia el XI, la química, la energía o el rival; se reutiliza al renderizar sin cambios. No supone cambios de táctica ni sustituciones futuras del usuario. Las posiciones fuera de las naturales conservan actualmente OVR completo en el motor, por lo que la vista previa tampoco les inventa una penalización. El pequeño tamaño de la muestra impide interpretar los porcentajes como certezas.

## Iteración de Draft, formaciones y ligas de química

Las 16 formaciones usan ahora grafos de enlaces explícitos en `js/data/formationLinks.js`, adaptados a los IDs reales de las casillas a partir de `tests/fixtures/formation-links-source.json`. La química y el dibujo SVG leen los mismos pares; el SVG une los centros de las casillas con segmentos rectos. El `4-2-2-2` disponible tiene dos MC y volantes abiertos, por eso utiliza el grafo explícito `4-4-2` que corresponde a sus puestos reales; el `3-2-2-3` corresponde al grafo `3-4-3`. El reporte de los 16 esquemas y todos sus pares está en `D:/Agustín/LAqP-externo/Draft-documentacion/chemistry-links-validation.md`; se regenera con `node draft/tests/chemistry-lines.mjs` desde la raíz del repositorio.

El inicio ahora exige elegir región, elegir una de cinco formaciones distintas sorteadas y confirmarla antes de revelar jugadores. El catálogo de dieciséis formaciones PES 2018, sus puestos y fuentes están en [D:/Agustín/LAqP-externo/Draft-documentacion/formations-pes2018.md](D:/Agustín/LAqP-externo/Draft-documentacion/formations-pes2018.md). Las ofertas no repiten esquema ni grupo equivalente (4-4-2 / 4-2-2-2); la formación elegida dura toda la campaña. El `4-4-2` heredado conserva sus puestos y enlaces y participa en el sorteo. El partido, sus probabilidades y el bracket no fueron reescritos.

Cada pick muestra primero cinco dorsos sin nombre, foto ni media en el DOM activo. Se revelan de izquierda a derecha cada 480 ms; tras el quinto hay 300 ms para terminar la animación y habilitar todas las cartas. Tocar una carta oculta o «Revelar todas» omite la espera; después de un toque se bloquean selecciones 250 ms para evitar dobles pulsaciones. `prefers-reduced-motion` muestra las cinco de inmediato y no desplaza la galería con animación. En móvil las cinco cartas se recorren horizontalmente.

La química de liga usa la membresía **del club** del export `database/All leagues exported.csv`: Chile (ID 147, cuatro clubes), Otros latinoamericanos (ID 9005, 22 clubes) y Concacaf Leagues Cup (ID 9004, 14 clubes). `scripts/sync-chemistry-leagues.mjs` regenera sólo las identidades del Draft. Se compara la intersección de grupos de ambos clubes; aun si un club aparece en varias competiciones, se concede **un** enlace de liga como máximo. Los puntos siguen siendo 0 sin vínculo, 1 por liga o nacionalidad, 2 por club o liga+nacionalidad y 3 por club+nacionalidad. No se cambian los IDs originales, la nacionalidad, el club ni las reglas de química del partido. Los clubes chilenos y de Otros ya compartían en el subset los IDs 147/9005; ahora la pertenencia se verifica contra clubes del export.

Concacaf aporta un snapshot separado de 14 clubes de México/Estados Unidos y 389 jugadores reales, generado por `scripts/sync-concacaf-subset.mjs` desde el índice y CSV existentes. La selección inicial ofrece sólo **EUROPA** y **AMÉRICA**. América reúne los clubes antes clasificados como Sudamérica y Norteamérica (Concacaf), sin repetir IDs de clubes ni jugadores; Europa conserva su pool. Los 45 clubes americanos elegibles pueden entrar al sorteo de 31 rivales de cada campaña. Los picks filtran por ubicación del club, no por nacionalidad del jugador. Esta unión geográfica no mezcla las identidades de liga para química: Argentina, Brasil, Chile, Otros latinoamericanos y Concacaf mantienen sus enlaces propios. El CSV original, el índice original y los generadores de `Herramientas` permanecen sin ediciones de esta iteración; ambos generadores nuevos viven en `/draft/` para repetir la sincronización después de regenerar la web. Ejecución: `node draft/scripts/sync-chemistry-leagues.mjs` y `node draft/scripts/sync-concacaf-subset.mjs`; sus modos `--check` comprueban que el snapshot corresponda a las fuentes sin escribirlo.

Pruebas: `node draft/tests/draft-setup.mjs` (2.000 ofertas, 16 formaciones, 32 Drafts y partidos, temporizadores/revelado/salto/cancelación); `node draft/tests/chemistry-regions.mjs` (membresía, grupos, enlaces, visualización, región y regresiones de ligas); `node draft/tests/tournament.mjs` cubre campañas completas y eliminaciones en Europa y América, además de la formación 5-3-2. La selección de cinco tarjetas y la presentación móvil también se habían comprobado en navegador local.

## Auditoría de esta iteración

Se revisaron README, git status/diff, adapter, química, estado, motor V2, UI y tests antes de editar. Había trabajo previo sin commit dentro y fuera de /draft/: se preservó. Todas las escrituras de esta iteración están en /draft/. No se modificaron datos originales ni snapshots de jugadores.

Ya funcionaban Draft23, doce picks libres/cinco candidatos, reveal/salto/reduced-motion, cinco cambios, tácticas, fatiga individual/GK con Stamina PES, faltas, balón parado, tarjetas, lesiones, asistencias, notas, Super Refuerzo S27, alargue/tanda, recuperación35, torneo32/cinco rondas, bracket fijo, fichajes y estadísticas acumuladas. Se extendió su presentación, sin sustituir el motor ni rehacer el torneo.

Pendientes corregidos: pantalla dividida en pestañas, selector de cambios demasiado grande, reproducción sin velocidades/pausa de presentación, química recalculada en vivo y XI final arrastrado a la planificación siguiente. También se revisó la curva de química y su cálculo rival.

## Datos PES reales

Fuente: database/All players exported.csv. scripts/sync-match-attributes.mjs actualiza únicamente atributos de los IDs presentes en los snapshots; no amplía el pool ni conecta una base masiva. Ejecutar: node draft/scripts/sync-match-attributes.mjs.

Columnas verificadas: Stamina → stamina; Injury Resistance → injuryResistance (1–3); Low Pass/Lofted Pass; Place Kicking; Controlled Spin; Kicking Power; Defensive Prowess/Ball Winning. Finishing, Goalkeeping y S27 ya estaban. data.mjs contrasta1965 registros con el CSV, incluida la ampliación de Concacaf. Stamina permanece en su escala PES y nunca se consume. energy es el estado0–100 del encuentro.

Fallbacks: stamina75 para ausente/inválida; injuryResistance2; atributos de acción ausentes usan OVR (70 si tampoco existe). staminaSource distingue PES/fallback. No se inventaron jugadores ni habilidades. Se conservan los 887 jugadores del pool original y los 689 registros de rivales; América suma 389 jugadores de Concacaf. Angers tiene22 disponibles.

## Energía y rendimiento

Todos los valores están en js/config.js. Para campo, consumo por minuto:

0.50 × (75 / stamina)^1.70 × factor de puesto × factor táctico

Tácticas: defensivo0.92; equilibrado1; ofensivo1.15. Puestos: CB0.95, DMF1.03, CMF1.05, laterales/medios de banda1.04; resto1. La energía tiene piso10, banco no consume y alargue continúa sin reinicios.

getFatiguePerformanceModifier(p) usa una curva continua:
1 − 0.22 × [max(0,80−energy)/80]^1.40

No hay pérdida entre80–100. A60:−3.2%; a40:−8.3%; a20:−14.7%; a10:−18.2%. El atributo OVR original se conserva. Se aplica individualmente antes de calcular sectores; además pesa en participación y éxito relativo del ejecutor. No se aplica dos veces una penalización colectiva media. Las probabilidades finales mantienen clamp0.05–0.95.

Comparación controlada CMF, equilibrado, inicio100:

| Stamina | Energía45 | Energía70 | Energía90 | Fatiga90 |
|---|---:|---:|---:|---:|
|65|69.9|53.1|39.7|−8.4%|
|75|76.4|63.2|52.7|−4.9%|
|92|83.3|74.0|66.6|−1.8%|

Ejemplo real en laboratorio, mismo puesto MC: D. Rice (ID108959, resistencia95) llega al70 con75.4 y al90 con68.4; Vitão (111127, resistencia60) llega con46.3 y31.0. Sólo la fixture los coloca en el mismo rol para comparar esfuerzo; el Draft normal no cambia sus datos ni regiones.

Rendimiento actual aproximado = OVR × fatiga × Super Refuerzo (1.06 si activo) × lesión (0.45 si presente); expulsado0. Es información individual del partido, antes de química/táctica/estructura colectiva.

## Fatiga específica GK

GK_BASE_FATIGUE_RATE=0.08/min × (75/stamina)^1.70. No recibe multiplicador táctico directo. El rol efectivo de arquero distingue su esfuerzo del campo; un GK colocado en un puesto de campo usa el consumo de ese puesto.

Trabajo real incrementa goalkeeperWorkload y resta energía: tiro enfrentado0.16; al arco+0.30; atajada+0.45; difícil+0.20; penal+0.80, todo multiplicado por el factor de stamina. Son pesos acumulativos. No se inventan salidas que el motor no representa. Las ejecuciones de tanda también añaden carga, separadas de los penales/tiros/goles reglamentarios.

Su curva de rendimiento sólo penaliza bajo50:
1 − 0.16 × [max(0,50−energy)/50]^1.40

Caso controlado Stamina75:90min/baja carga (2tiros,1atajada) →91.2; media (7/4) →88.0; alta (15/9 +1penal) →81.6;120min/alta (20/12 +1penal) →75.9, antes de tanda. Alta/baja resistencia sigue influyendo: carga alta90, Stamina65→76.5;92→87.0. En la muestra masiva GK90 promedia85.3 frente a63.0 del campo. No requiere cambio por fatiga normal.

## Eventos y selectores aislados

matchActions.js mantiene selectAssistProvider/selectFreeKickTaker/selectPenaltyTaker separables de futuros roles manuales.

- Asistencia: posibilidad0.65 de jugada asistida. Se excluyen scorer/GK y se ponderan rol creativo, Low Pass70%/Lofted Pass30% y rendimiento actual. No es selección uniforme. Jugadas individuales, rebotes, errores, penales y FKdirectos no generan asistencia. Gol registra scorerId/assistId/goalKind y feed con nombres. Error grave se atribuye sólo cuando ese contexto produce gol.
- Falta: FOUL_RATE0.18 por minuto para ambos equipos en conjunto. Infractor ponderado por rol defensivo y atributos; amonestado reduce su propensión a otra falta con BOOKED_FOUL_FACTOR0.15 (cautela, sin impedirla). Víctima rival actual. No existen cuotas.
- Zonas: penal0.012 por falta; de las restantes, peligrosa0.24; directa0.35 de las peligrosas; resto normal. Toda falta no penal registra FK, pero la normal no crea ocasión especial. Peligrosa indirecta puede crear ataque0.20.
- FKdirecto: ejecutor automático con Place Kicking50%/Controlled Spin30%/Kicking Power20%, ajustado por fatiga/SuperSub/lesión. Al arco=clamp(0.46+(calidad−75)×0.004,0.25,0.75). Gol si va al arco=clamp(0.12+(calidad−75)×0.003−(GKefectivo−75)×0.002,0.05,0.30). Puede desviarse/barrera/atajadas/gol, sin asistencia.
- Penal en juego: proviene de falta dentro del área. Ejecutor Finishing60%/Place Kicking25%/OVR15%, ajustado por rendimiento, y GK rival influyen en fórmula compartida. Probabilidad=clamp(0.74+(calidad−75)×0.002−(GKefectivo−75)×0.001,0.55,0.90). Si falla,0.65 de probabilidad de atajada cuando hay GK, resto fuera. Estadísticas de ejecución/gol/fallo/atajada, carga GK y minuto; sin asistencia.
- Amarilla0.18 por falta; roja directa0.0025, comprobada antes de amarilla. Segunda amarilla expulsa. Sale del XI, no se puede reemplazar, no consume cambio y conserva su plaza en plantilla23. Fuerza de ataque/medio/defensa multiplica0.86 por cada jugador menos; la fuerza efectiva se reduce por estructura, pero la química de saque inicial permanece congelada en ambos equipos. Ausencia GK aplica factor0.55. No hay suspensiones ni selección automática de arquero de emergencia.
- Lesión normal:0.0006 por minuto sobre un participante ponderado; por falta0.004 sobre víctima. Injury Resistance1/2/3 multiplica1.5/1/0.65. Son ocasionales. Jugador permanece limitado al45% hasta ser sustituido. Con cinco cambios usados sigue limitado; no sale automáticamente ni resta nota por lesionarse. Estado se limpia para el próximo encuentro; no historial médico ni recuperación médica/suspensiones.

## Notas y estadísticas

Nota base6, límites4–10. PLAYER_RATING centraliza eventos:
gol jugada+0.90; asistencia+0.55; penal convertido+0.65; penal fallado−0.50; FKgol+1.05; tiro al arco+0.15; desviado−0.12; cierre+0.18; atajada+0.22; GKgolrecibido−0.15; amarilla−0.12; roja−0.90; penal cometido−0.40; atajar penal+0.75; error grave−0.55; falta−0.025. Algunos eventos acumulan (tiro al arco y gol). Lesión no modifica nota por sí sola.

En vivo/final: goles, asistencias, tiros/al arco, ocasiones, faltas, amarillas/rojas, penales, FK, lesiones y energía; detalle individual muestra también workload/intervenciones/atajadas GK. La tanda no se confunde con estadísticas de90/120.

Campaña por ID: PJ, minutos reales (deja de contarlos al salir/ser expulsado), goles, asistencias, amarillas, rojas, ingresos, ratingTotal y matchRatings con nota/eventos/ronda. Nota media = suma de notas finales / PJ, no ponderada por minutos. No crea bonus de forma; conserva registros incluso tras fichajes. El fichado empieza su etapa en Mi Draft sin mezclar acumulados del club rival.

## Interfaz y reproducción

Una pantalla: marcador/minuto y controles arriba; mi XI, relato cronológico y XI rival simultáneos en tres columnas de escritorio. En móvil, ambos XI compactos uno al lado del otro y relato debajo, sin pestañas. Se muestran nombre, nota y estados relevantes; energía visible cuando cae bajo60. Detalles individuales, banco, sustituidos, expulsados y estadísticas avanzadas se consultan con desplegables secundarios. No se perdieron los datos V2. Los detalles abiertos y el foco se conservan entre actualizaciones.

Sustituciones: dos listas compactas Sale/Entra, nombre, nota o—, porcentaje/barra pequeña y tarjetas; aviso de pausa y cambios restantes. Disponibilidad validada por el motor, máximo5 incluyendo alargue. Abrir pausa automáticamente. Cerrar o confirmar NO reanuda; sólo Reproducir. Se conservan lesión y Super Refuerzo.

MatchPlayback controla un único temporizador cancelable de presentación. Velocidades1/2/4/8 cambian sólo esperas (600ms por minuto a1×). No cambian RNG, probabilidades ni número/orden de ticks. Cambiar velocidad preserva el tiempo pendiente. Pausa cancela el temporizador y congela minutos, feed y etapas; permite táctica/cambios. Dispose cancela trabajo pendiente al reiniciar. El motor sigue siendo la única fuente de resultados deportivos.

Ocasiones peligrosas reales: secuencia breve de preparación→remate→desenlace ya calculado. Se usan metadatos sin sorteos nuevos; umbral de peligro0.34 y separación mínima7min para ataques normales. Duraciones base450+350ms; penal550+400; tanda350, divididas por velocidad. Omitir salta la espera; si está pausado, se difiere hasta reanudar. Prefers-reduced-motion omite la animación. Marcador, notas y estadísticas del resultado se retienen hasta revelar su evento, incluida la tanda/final; no hay spoilers de desenlace. Cambios durante una acción pendiente afectan el juego posterior, sin volver a resolver esa acción.

## Química colectiva congelada y balance

Se calcula antes de cada saque inicial con el XI de planificación. MatchEngine guarda initialUserChemistry/initialRivalChemistry y mantiene ambas constantes durante90/120min, sustituciones y expulsiones. recalculateMatchChemistry permanece como API compatible que devuelve el valor inicial; nunca recalcula enlaces en vivo. Fuerza efectiva, energía, roles, lesión, SuperSub y inferioridad numérica sí se recalculan. El siguiente encuentro vuelve a calcular química con el XI que el usuario haya preparado.

Las reglas de enlaces y notas0–10/0–100 no cambiaron. chemistryMultiplier es una interpolación lineal por tramos, neutral50:

- Q≤50: 1 + (Q−50)/50 ×0.08.
- Q>50: 1 + (Q−50)/50 ×0.06.

| Química | Modificador colectivo |
|---|---:|
|0|−8%|
|25|−4%|
|50|0%|
|75|+3%|
|100|+6%|

Afecta los sectores y generación colectiva existentes, sin sumar OVR permanente ni cambiar otras probabilidades para compensar. No equivale a ese porcentaje de victorias.

Auditoría rival: el adapter anterior asignaba50 fijo, no100. Ahora calcula enlaces reales con el mismo cálculo del usuario. Se utiliza el grafo más próximo de las formaciones ya existentes, asignado por roles reales; el grafo aproxima conexiones, no cambia las posiciones PES ni inventa club/liga/nacionalidad. Si faltan jugadores o metadatos fiables, usa50 neutral y source neutral-fallback. No considera la nacionalidad de fallback Internacional como enlace real. Se cachea sólo el cálculo inicial de cada snapshot inmutable.

Los62 clubes disponibles calculan actualmente100 porque su XI comparte club y posiciones válidas. Es resultado de datos, no garantía hardcodeada: prueba con once afiliaciones distintas obtiene0; datos insuficientes50. No se aplica un techo artificial sólo al rival.

Comparación con1500 semillas por escenario, igual calidad/táctica, sin cambios:

| Curva | Q50 vs rival100 · victorias | Q25 vs rival100 |
|---|---:|---:|
|Anterior ±5%|40.9%|35.5%|
|Elegida −8/+6|39.0%|30.5%|
|Evaluada −10/+8|34.5%|26.2%|

Se descartó−10/+8 por el castigo al Draft de química media frente a clubes con enlaces completos. La curva elegida recompensa enlaces y mantiene posibilidad competitiva. Contra rival Q50, victorias para Q0/25/50/75/100:36.3/43.1/50.5/56.2/61.3%. OVR90/Q50 vence al OVR75/Q100 en75.5%, mostrando que calidad sigue pesando. Reporte completo: tests/chemistry-balance-report.json (13 escenarios ×1500 =19500 partidos; goles excluyen tanda). No son cuotas ni garantía para todas las tácticas/plantillas.

## Alineación base independiente

Al iniciar se copian estructuralmente XI/banco/puestos en planningSquads; el motor clona una instancia de partido independiente. Las sustituciones sólo alteran esa instancia. Se eliminó la sincronización de XI vivo hacia state durante ticks.

completeRound usa getPlanningSquad: restaura IDs y puestos originales, fusionando por ID la energía y lesión finales. Conserva campaña, resultados y acumulados reales, limpia tarjetas/salidas/SuperSub transitorios sin mover la alineación. Un cambio manual en PREPARAR EQUIPO sí se convierte en la base del siguiente partido. Un fichaje reemplaza al jugador en esa base antes de avanzar; no se restaura ninguna copia del encuentro anterior después de fichar.

Recuperación existente+35 (tope100) permanece. Se conserva el estado de lesión en resultado/planificación; el siguiente kickoff mantiene la política MVP anterior de limpiar lesiones del encuentro previo. No se introdujo recuperación médica, suspensión ni historial de lesiones.

## Torneo conservado y límites

Se conservan todos los flujos y32participantes/cinco rondas. completeRound restaura el XI y banco de planificación de saque inicial (también tras sustituciones y expulsiones); sin suspensión. Los nuevos acumulados van al mismo resumen/tabla. Fichajes temporales persisten, ningún jugador va a colección permanente. Recuperación sigue siendo+35, máximo100, entre rondas; no se resetea obligatoriamente toda la plantilla. Química usa la curva congelada descrita arriba. Super Refuerzo real S27 continúa desde46, sólo entrando desde banco.

NPC vs NPC conserva el modelo agregado Poisson, sin minuto a minuto. Sólo se migró su energía al modelo nuevo; sus notas/goles son estimados y no simula todavía el detalle de faltas, tarjetas, lesiones ni asistencias. Rival no sustituye automáticamente. Formación base inferida; sin reasignación táctica por expulsión. Snapshot estático/campaña sólo memoria. No hay tipos médicos, severidad, suspensión ni histórico permanente. La muestra de balance no garantiza idénticos promedios con todos los equipos/tácticas.

## Verificación y balance

Comandos: node draft/tests/smoke.mjs; iteration2.mjs; iteration3.mjs; tournament.mjs; data.mjs; match-depth.mjs; balance.mjs; match-balance.mjs; playback.mjs; match-experience.mjs; chemistry-balance.mjs (cada uno bajo draft/tests/).

Regresiones:180 Drafts23 completos, sin duplicados; picks libres/reveal/salto; cinco cambios y sexto rechazado incluso alargue; S27 real A. Bonny tardío/temprano/titular; química exacta; alargue con gol y con tanda/muerte súbita; campeón Europa y Sudamérica, cinco rondas/fichajes/31resultados, rivales correctos, plantilla/energía/estadísticas persistentes; eliminación en cuartos ambas. New match-depth prueba asistencias/goles sin asistencia, FKgol/fallo, penalgol/atajada/fuera, faltas, amarilla/doble/roja, exclusión del expulsado, lesión sin penalización/cambio/límite5, acumulados y mejora real con un suplente fresco de igualOVR.

match-balance.mjs:2000 seeds1–2000, equipos iguales OVR80, atributos PES reales, química50, equilibrado/sin cambios;90/120min, goles sin tanda. Reporte completo tests/match-balance-report.json.

| Métrica | Resultado |
|---|---:|
|Goles/partido|3.771|
|Faltas|17.3765|
|Amarillas|3.015|
|Rojas (dobles/directas)|0.0945|
|Penales en juego|0.2145|
|Lesiones|0.1315|
|Goles FKdirecto|0.070|
|Asistencias|2.288|
|Alargue|19.55%|
|Tanda|9.00%|
|Sin lesión|87.6%|
|Sin expulsión|90.9%|

Goles0/1/2–5/6+ =18/231/1426/325 (0.90%/11.55%/71.3%/16.25%). Mantiene volumen anterior3.657/1000; CHANCE_RATE0.225 conserva el balance V2 anterior; esta iteración no lo cambió. SHOT/TARGET/GOAL_BASE siguen0.76/0.59/0.34 y coeficientes0.005/0.004/0.006.

Energía campo45: media81.5, percentiles10–90:79.5–83.7;90:media63.0,58.9–67.4. GK45:92.7;90:85.3,82.3–88.3. Comparaciones controladas de stamina65/75/92, GK carga baja/media/alta y120min incluidas en JSON. Los promedios no son cuotas. El primer ajuste tuvo demasiadas dobles amarillas; la cautela del amonestado corrige esa concentración.

Browser: laboratorio local tests/match-lab.html reutiliza el motor/render y controles normales, con RNG/eventos forzados únicamente en fixture. Se verificaron Rice/Vitão70/90, rival/reservas/tarjetas, asistencia y gol individual, FKgol/desviado, penalgol/atajadas/fuera, lesión y cambio por A. Bonny/SuperSub, cinco cambios en alargue y lesión sin cambios,90→120→tanda con resultado. Móvil390 sin overflow global tras corregir tácticas; consola sin errores/warnings. Lab no es accesible desde el flujo del juego normal.

## Pruebas de esta iteración

playback.mjs usa reloj controlado y semillas: cuatro velocidades con mismas decisiones/resultados/eventos/notas/energía; pausas repetidas y cambio de velocidad en cualquier etapa; un único timer, omitir/pausar ocasión pendiente sin spoilers, táctica/cambio en pausa, cancelación, reduced-motion, alargue y tanda. Animar nunca añade sorteos deportivos.

match-experience.mjs verifica química congelada tras cinco cambios y expulsiones de ambos equipos; nuevo XI calcula química nueva; XI/banco originales por ID/puesto, energía/lesión/estadísticas persistentes, recuperación35, fichaje sin resurrección, swap manual entre rondas y selector compacto. Verifica que MATCH_BALANCE no cambió.

Pasaron smoke, iteration2, iteration3, tournament, data, match-depth, playback, match-experience, balance1000 y match-balance2000; chemistry-balance1500 pasó sus13escenarios. Campañas completas Europa/Sudamérica,31resultados/cinco fichajes, eliminación en cuartos, cinco cambios/alargue/S27/tanda y datos originales contra CSV.

Browser: tests/experience-lab.html reutiliza el motor, render y controles reales; escenarios únicamente de prueba. Ocasión forzada46 con desenlace oculto durante pausa; táctica/cambio por A. Bonny activa SuperSub, confirmar/omitir no reanuda. Escenarios normal y alargue/tanda. Revisión escritorio y móvil390/320, sin overflow horizontal y selector compacto. El escenario de ocasión habilita explícitamente animación para poder probarla aun si el navegador solicita reduced-motion; el juego normal respeta esa preferencia. Lab no forma parte de la navegación normal.

## Archivos de esta iteración (respecto del inicio, no de HEAD)

Creados: js/core/lineupChemistry.js; js/ui/matchPlayback.js; tests/playback.mjs, match-experience.mjs, chemistry-balance.mjs, chemistry-balance-report.json, experience-lab.html, experience-lab.mjs.

Modificados: README.md; css/draft.css; js/config.js, main.js, state.js; js/core/chemistry.js, matchEngine.js, matchEvents.js, teamRating.js; js/data/adapter.js; js/ui/render.js, matchPanels.js; tests/smoke.mjs, iteration3.mjs, tournament.mjs, balance.mjs, match-balance.mjs, match-balance-report.json. Las fixtures equilibradas fijan explícitamente química50 para ambos equipos, ya que el adapter ahora calcula química rival real.

No se reescribieron tournament.js, draftEngine.js, fatiga/acciones/penales ni acumulados. dataset.js, rivals-subset.js, datos originales, index.html y el resto del repositorio no se editaron en este hito. Los cambios que git muestre allí son previos.

Sin push, deploy, Supabase ni cambios de producción. Sólo /draft/ y pruebas/documentación del hito; no DT/capitán/roles manuales/colección/XP/progresión ni otros sistemas. Trabajo detenido al finalizar.

## Corrección de sustituciones reales del rival

En el estado inspeccionado faltaban el módulo de decisiones y la llamada desde el motor interactivo: únicamente existía la operación de cambios del usuario. Un reporte anterior no demostraba integración con la partida actual. Ahora cada minuto del flujo real evalúa al rival después de los eventos, incluido el minuto 45; no realiza cambios después del desenlace.

La operación de sustitución existente se comparte entre ambos equipos, con contadores y jugadores retirados independientes: máximo cinco cambios, tres ventanas y entretiempo exento. Dos relevos se agrupan por evaluación; la última ventana puede usar los cupos restantes. Los cambios conservan la química inicial y la alineación de planificación; modifican los futbolistas activos, sus atributos, energía, participación, minutos, Super Refuerzo y el relato/panel real.

Configuración RIVAL_SUBSTITUTIONS: primera evaluación habitual 56–62 según seed, intervalo 12–15 minutos entre grupos, última ventana reservada hasta el 85 salvo lesión o energía extrema. Umbral energético 80, 90 desde el 85 y 65 en entretiempo; mejora mínima de energía 8 puntos, calidad efectiva mínima relativa 0.72, nota baja <5.8, energía extrema <25. Lesiones tienen prioridad; después fatiga, nota, amarilla y necesidad ofensiva/defensiva según marcador. Sólo admite posiciones naturales PES, suplentes sanos y no retirados. Arquero únicamente por lesión. Las decisiones no consumen RNG deportivo. No se cambiaron probabilidades ni fórmulas de fatiga.

Pruebas: node draft/tests/rival-substitutions.mjs recorre 500 partidos con el mismo attachMatchPlayback de main.js y MatchEngine.start/tick, reloj controlado, cuatro velocidades, continuación explícita del entretiempo y cola de presentaciones. Utiliza DOM mínimo para ejecutar los callbacks reales del panel y relato; no constituye una revisión manual del navegador. Verifica cambios reales del XI, participación posterior, relato, panel, límites, química y planificación. Resultado reproducible en tests/rival-substitutions-report.json; cohortes de 90/120 minutos y bancos de 12 con capacidad de al menos cinco relevos naturales. node draft/tests/rival-substitution-decisions.mjs agrega escenarios de lesión, cansancio, amarilla, marcador, prórroga, banco vacío/incompatible y fuerza efectiva.

No existe un generador en Herramientas que produzca estos módulos. Los demás cambios locales existentes se conservaron.

La revisión de la muestra detectó que un intervalo normal podía desplazar la tercera ventana más allá del 90. La evaluación de cierre (85–88 según seed) puede acortar ese intervalo cuando aún corresponde un cambio; mantiene todos los filtros y límites. No añade cupos ni obliga a usar un suplente inválido.

Balance final (500 seeds, ambas regiones): 423 partidos de 90 minutos y 77 de 120. Promedio de cambios 5 en ambos grupos; distribución 0/1/2/3/4/5 = 0/0/0/0/0/100%. Ventanas medias 2.65/2.60; cambios en entretiempo medios 0.41/0.52 (150/31 partidos con cambios allí). Energía final media de campo 74.3%/59.3%. Cero casos con cupos pendientes y relevo natural fresco sin utilizar, cero casos de energía <25 con relevo fresco disponible. En esta muestra todos usaron cinco relevos válidos; no existe cuota obligatoria: los escenarios sin banco compatible, con suplentes demasiado débiles o sin ventanas conservan sus límites y no cambian.

## Selección manual antes de la tanda

La partida interactiva (attachMatchPlayback de main.js) detiene el motor cuando termina empatada la prórroga. Se drenan primero las presentaciones de los eventos del minuto 120; después aparece un diálogo compacto con las fotos, nombres y capacidad estimada de los primeros cinco pateadores. Los selectores permiten reemplazar un pateador; elegir uno ya ordenado intercambia ambas posiciones. Las flechas cambian el orden y «Orden automático» restaura la propuesta. Sólo «Confirmar y comenzar tanda» resuelve los lanzamientos. No hay minutos, sustituciones, cambios de táctica ni sorteos deportivos durante la elección. Confirmaciones inválidas o repetidas no inician otra tanda. Se reutilizan el relato y las presentaciones existentes, sin animaciones nuevas.

Elegibilidad: únicamente jugadores presentes en el XI al terminar, incluidos los lesionados que siguen jugando (con la limitación efectiva existente); se excluyen expulsados y sustituidos. Si hay distinto número, se iguala al menor excluyendo automáticamente a los pateadores de menor calidad del equipo con más jugadores y preservando a su arquero. Los excluidos del usuario se indican en el diálogo. Si falta arquero por expulsión, se designa automáticamente al elegible con mayor capacidad de portería efectiva; también se preserva durante la igualación. No se agrega un rol manual de arquero.

Calidad efectiva Q = (0.60 × Finalización + 0.25 × Balón parado + 0.15 × OVR) × modificador individual existente (fatiga, lesión y Super Refuerzo cuando corresponda). Los campos proceden del adapter PES; si falta un atributo se utiliza OVR. No se crea compostura. Portería efectiva K = Portería × modificador individual del arquero. Conversión = clamp(0.74 + 0.002 × (Q − 75) − 0.001 × (K − 75), 0.55, 0.90). Se mantienen base, coeficientes y límites existentes; la fórmula compartida de penales durante el partido no cambia. La fatiga cambia una probabilidad moderadamente: una caída de 10 puntos en Q implica dos puntos porcentuales menos. La interfaz muestra Alta (Q≥80), Buena (Q≥70) o Moderada; son etiquetas orientativas, no porcentajes calibrados. Pesos centralizados en PENALTIES.SHOOTOUT_WEIGHTS.

El rival se ordena automáticamente por Q. Después de los cinco primeros, el usuario continúa con los restantes en orden automático. Nadie repite hasta completar el ciclo de todos los elegibles; después se reutiliza el mismo orden completo. Ambos equipos tienen igual cantidad de elegibles, por lo que sus ciclos son equivalentes. Se conserva la resolución general de la tanda: cinco pares iniciales y muerte súbita por pares mientras siga empatada. Goles de tanda no aumentan goles del partido ni goleadores de campaña. Se conservan los registros de lanzamientos, clasificación y carga del arquero. Las simulaciones rápidas/headless siguen resolviendo automáticamente; MatchPlayback admite manualShootout para el flujo interactivo.

Prueba nueva: node draft/tests/shootout-selection.mjs. Usa el factory y los handlers reales del diálogo con DOM mínimo/reloj controlado; recorre 120 minutos con cambios y expulsión, confirma un orden modificado y registra victoria/estadísticas en el torneo. Verifica elección automática, duplicados/inválidos, atributos, fatiga/GK, lesión, ausencia de consumo RNG durante elección, bloqueo y confirmación única, igualación y muerte súbita de 31 rondas sin repeticiones dentro de cada ciclo. No es una revisión manual de navegador. La prueba rival-substitutions.mjs confirma ahora la propuesta al alcanzar esta pausa.

Generadores de Herramientas revisados: no generan los módulos modificados; no requieren sincronización para este cambio. No se modificaron datos originales, probabilidades durante los 120 minutos, química ni reglas de sustituciones. Sin push, deploy, Supabase o producción.

Verificación final de este cambio: shootout-selection (clasificación en Europa y eliminación en América), playback, match-depth, iteration3, match-experience, tournament, substitution-windows, rival-substitution-decisions y pre-match-analysis pasaron. rival-substitutions recorrió nuevamente 500 partidas completas del factory interactivo (423 de 90 minutos, 77 de 120), confirmando la propuesta de pateadores cuando corresponde; mantuvo cinco relevos válidos por rival y todos los límites. La validación automatizada de interfaz usa DOM controlado, no una sesión manual de navegador.

## Presentación visual y narrativa de la tanda

La selección manual y la resolución deportiva se conservan. Esta iteración sólo modifica presentación, cola de reproducción, controles visuales y resumen. matchEngine.js y core/penalties.js permanecieron idénticos a los archivos inspeccionados al comenzar; no se modificaron probabilidades, calidad, capacidad del arquero, reglas, estadísticas, XI ni química.

Después de confirmar pateadores, el motor resuelve la tanda como antes, pero MatchPlayback mantiene ocultos sus resultados hasta cada revelación. Una escena dedicada muestra las fotos/nombres reales del pateador y arquero, equipo, ronda, contexto y marcador de los lanzamientos YA revelados. Las fases son preparación, carrera, remate y desenlace. Hay una cancha/portería CSS liviana y un balón, brillo discreto para goles e impacto breve para fallos. Se conservan los controles existentes 1×/2×/4×/8× y reproducir/pausar. «Omitir este lanzamiento» sólo abrevia el actual; no omite registros ni el siguiente. Los dobles clics en ese botón se ignoran. Durante pausa se congelan tanto la cola como las animaciones CSS: omitir o modificar velocidad no revela el resultado hasta reanudar.

Tiempos centralizados en PLAYBACK.SHOOTOUT: PREPARE_MS=450, RUNUP_MS=350, STRIKE_MS=250, REVEAL_MS=650, FINAL_MS=1600, REDUCED_MS=180. Un lanzamiento normal dura 1.7 segundos a 1×; los tiempos se dividen por velocidad. Con movimiento reducido sólo aparecen preparación y resultado, 180 ms cada uno y sin animaciones. El resumen final tiene un tiempo de lectura breve y un botón Continuar que también respeta la pausa. El resumen definitivo aparece después de revelar todos los lanzamientos; el callback de avance espera además a que termine la presentación final. El relato puede anunciar antes una clasificación ya asegurada matemáticamente.

Relato: variaciones deterministas por seed/ID/ronda; nunca Math.random ni el RNG del partido. El contexto utiliza exclusivamente el historial ya revelado: empate, ventaja, posibilidad de clasificar, riesgo de eliminación y muerte súbita. Si la ventaja es matemáticamente irreversible, se señala la serie decidida. El motor existente completa los cinco pares iniciales aunque el resultado se haya asegurado antes; se preservan y muestran esos lanzamientos, sin saltarlos ni cambiar la regla. El marcador definitivo continúa oculto hasta revelar todos.

Límite de los datos actuales: el motor distingue convertido/fallado, sin causa de fallo. Atajada, afuera y palo son variantes visuales/narrativas deterministas de un fallo REAL, no nuevos resultados deportivos ni atributos. El resumen etiqueta expresamente «atajadas en el relato» para no confundirlas con estadísticas del motor. No se modifican goles, fallos, notas o atajadas de campaña. Si más adelante el motor atribuye causas reales, podrán sustituir esta capa narrativa en otro hito.

El final incluye marcador definitivo, clasificado, resumen por equipo y registro completo desplegable, también en la pantalla de resultado original. El historial durante reproducción es compacto: últimos doce lanzamientos por equipo y contador de anteriores para muerte súbita prolongada. El diseño tiene columnas flexibles, nombres que pueden partir línea, filas adaptadas y reglas para móvil; no añade recursos externos ni dependencias.

Archivos modificados: js/config.js; js/ui/matchPlayback.js, render.js; js/main.js; css/draft.css; README.md. Creados: js/ui/shootoutPresentation.js; tests/shootout-presentation.mjs, shootout-ui.mjs, shootout-lab.html y shootout-lab.mjs. Los generadores de Herramientas y sus templates se revisaron y no producen estos archivos, por lo que no requieren sincronización. Se conservaron los demás cambios locales previos.

Verificación:
- node draft/tests/shootout-presentation.mjs: 168 tandas reproducibles (24 seeds, siete modos), más escenarios de último penal, definición matemática anticipada conservando diez lanzamientos, muerte súbita de 31 rondas, cancelación y relatos de gol/atajada/afuera/palo. Igualdad exacta de resultado, historial, eventos deportivos, notas, estadísticas y cantidad de llamadas al RNG a todas las velocidades, pausando, omitiendo y con movimiento reducido. Un solo temporizador, ninguna duplicación, ningún resultado final publicado antes de revelar todos, y final pausado sin avanzar campaña.
- node draft/tests/shootout-ui.mjs: factory y handlers reales de main.js con DOM controlado; fotos/escena, marcador incremental, CSS pausado, velocidad, omitir mientras está pausado, doble click, feed único, registro y controles finales.
- Pasaron además shootout-selection, playback, match-experience, substitution-windows, match-depth, iteration3, tournament (campañas y eliminación en Europa/América), pre-match-analysis y smoke (180 drafts).

Laboratorio local tests/shootout-lab.html: escenario normal, último penal, serie decidida temprano y muerte súbita prolongada, utilizando la selección y los controles reales. Incluye preferencia de movimiento reducido y vistas iframe de 390/320 px para revisar las media queries reales. Las secuencias forzadas sólo existen en este laboratorio, que no está enlazado desde el juego.

Limitación de verificación: el entorno no expuso ningún navegador; Chrome y el navegador integrado rechazaron la apertura. No se realizó inspección visual manual de escritorio/móvil ni se afirma ausencia de desbordes medida en navegador. Los tests de interfaz son automatizados con DOM controlado; el laboratorio queda disponible para esa revisión.

Sin push, deploy, Supabase ni cambios en producción. No se añadieron sistemas fuera de esta presentación.

### Revelado de formaciones

Controlador visual con estados idle/revealing/completed y contador 0–5. Espera inicial 350 ms, giro de salida 200 ms (solo reverso), inserción del nombre/esquema al cambiar de cara, giro de entrada/destello 200 ms y pausa de 200 ms antes de la siguiente tarjeta: total 3150 ms. Se habilitan las cinco al completar. El progreso y la fecha del próximo paso pertenecen a la oferta, sobreviven al rerender y los temporizadores se cancelan al salir. Omitir completa inmediatamente sin RNG. Reduced-motion conserva el orden temporal sin giro ni destello; ya no llama automáticamente a omitir. Los imports del render usan una misma versión.

Prueba: node draft/tests/formation-reveal.mjs: 0 a 349 ms, 1 a 600 ms, 2 a 1300 ms, 5/selección a 3150 ms; giro reverso/frente, reconstrucción del DOM, cancelación, regreso, nueva oferta, Europa/América, confirmación y omisión. Sin navegador disponible en la sesión: aspecto visual y responsive no verificados visualmente.

### Distribución compacta de Armá tu Draft

La pantalla de construcción aprovecha hasta 1600 px y reparte el área 40% cancha / 60% selección. Desde 1200 px los cinco candidatos van en una fila, con altura uniforme de 250 px, fotos de 64 px y nombres que pueden ocupar dos líneas. Se conservan OVR, posición, club, nacionalidad y posiciones naturales. La cancha usa clamp(460px, 100dvh - 245px, 520px); las coordenadas y enlaces no cambian. El espacio reservado para banco ocupa una franja pequeña. Los suplentes existentes se muestran después de los candidatos, sin nuevas reglas.

Entre 901 y 1199 px las cartas usan 3 + 2 filas compactas de 220 px. En tablet se apila cancha/panel; móvil usa dos columnas de cartas sin carrusel. Solo esta pantalla amplía el contenedor; preparación y partido conservan su distribución.

Pruebas: node draft/tests/draft-layout.mjs y draft-setup.mjs. Referencias de CSS a 1600×900 y 1366×768: cancha de 520 px de altura; cartas de aproximadamente 175 y 147 px de ancho respectivamente, 250 px de alto. No son rectángulos medidos en navegador. No hay navegador disponible en esta sesión: pendiente la inspección visual en esas resoluciones y móvil.

### Draft libre y reorganización durante el armado

Las 23 casillas existen desde el inicio: once titulares y doce reservas. El banco se muestra junto a la cancha en escritorio en doce filas compactas; en móvil usa dos columnas de seis. S1 conserva el ID interno b1 y solo ofrece arqueros reales (primaryPosition GK); S2–S12 son libres y pueden elegirse en cualquier orden, antes o entre los titulares. Cada casilla ocupada añade exactamente un pick, sin duplicados.

Un clic sobre un jugador ocupado selecciona el origen; el segundo clic sobre otro ocupado compatible intercambia ambos, sin candidatos ni coste de pick. El mismo jugador o el fondo cancelan. Las casillas vacías no son destinos de intercambio. Arco titular y S1 rechazan jugadores de campo. Los destinos compatibles se resaltan. No se agregó drag-and-drop: clic/tap y botones accesibles son el control disponible.

El intercambio actualiza slotId/slotPosition, recalcula química y ratings con los módulos existentes y conserva atributos/naturales A. La política actual de positions.js sigue dando multiplicador 1 fuera de A; no se inventó una penalización nueva. Se mantiene la animación de candidatos, las cinco opciones, 23 únicos y transición al torneo.

Pruebas: free-draft.mjs en Europa/América (S1 primero, banco anticipado/no secuencial, alternancia, swaps con XI incompleto, ocupado/vacío, GK/S1, diez intercambios con contador constante, 23 únicos y partido con cinco cambios en una ventana). Regresiones: draft-layout, draft-setup, iteration2, iteration3, substitution-windows, smoke, match-experience, shootout-selection y tournament. Sin navegador disponible, la distribución no fue comprobada visualmente en esta sesión.

### Cartas de candidatos LAqP

Solo los cinco candidatos usan candidateCard.js: OVR grande, posición principal, miniface protagonista, nombre sin elipsis, escudo/club, bandera por countryId y nacionalidad, posiciones A y Super Refuerzo. Acabados visuales <75, 75–84, 85–89 y 90+, con tres variaciones derivadas del ID sin RNG. No cambian medias ni probabilidades.

Altura uniforme 300 px en escritorio, cinco columnas desde 1200 px, dentro del panel existente; 280 px en pantallas intermedias, dos columnas en móvil. Revelado: 480 ms entre inicios, giro de 300 ms y 180 ms de separación; primera espera 480 ms y duración total 2700 ms. Omitir y reduced-motion muestran todas sin giros ni destellos. Los templates mantienen identidades fuera del DOM activo hasta revelar. El avance se guarda por lista de candidatos y se restaura sin animar de nuevo; se precargan cinco fotografías y se mantiene fallback.

Hover/foco realzan borde/profundidad; confirmar añade destello de 140 ms y luego muestra la incorporación con brillo de 400 ms, sin consumir una elección adicional. Reduced-motion confirma de inmediato. El estado deportivo se asigna una sola vez; durante los 140 ms se bloquean nuevos clics.

Pruebas: candidate-cards.mjs, draft-setup.mjs, draft-layout.mjs, free-draft.mjs. No hay navegador disponible en esta sesión; no se verificaron visualmente zoom 100%, móvil ni rectángulos de las cinco cartas.

### Continuidad al completar 23/23

El estado interno sigue pasando a REVIEW e inicia el torneo igual que antes. El render de REVIEW, mientras no se haya jugado la primera ronda, reutiliza renderDraftingScreen: mismo campo, banco lateral y columna contextual. Las elecciones nuevas desaparecen y esa columna muestra resumen, OVR/química/formación/23 jugadores, continuar al torneo y cuadro. El análisis previo y rival se conservan en un detalle cerrado. Los intercambios siguen usando el mismo estado y resaltado. Las preparaciones posteriores conservan su pantalla existente.

Solo esta pantalla usa contenedor máximo 1480 px; el panel derecho tiene máximo 710 px (660 px entre 1200 y 1399). La cancha ocupa el ancho restante menos banco de 124 px y mantiene el alto adaptable anterior. Las cartas siguen en cinco columnas, con 330 px de alto en escritorio para conservar contenido al estrecharlas. No se añadió carrusel ni otra página al cerrar el Draft.

Prueba draft-continuity.mjs: ambos modos, 0/23, elección titular/banco, 22→23, doce filas laterales, once puestos/coordenadas invariantes, resumen, intercambios con contador/IDs intactos y continuar al rival. No hay navegador disponible: no se verificaron capturas/rectángulos en 1600×900, 1366×768 ni móvil.

### Escenario de acontecimientos de los 90/120 minutos

La columna central ahora tiene escena estable e historial. La presentación agrupa oportunidades/desenlaces y muestra goles, tarjetas, lesiones, atajadas, tiros libres y penales reales, conservando los tres paneles y la tanda específica. Snapshots públicos sincronizan marcador/notas/estadísticas solo al revelar. Pausa conserva fase y tiempo; omitir revela la acción sin reanudar si estaba pausado. Velocidades, animaciones breves y reduced-motion no usan RNG.

Detalles, parámetros, criterios y limitaciones: [Presentación de acontecimientos](D:/Agustín/LAqP-externo/Draft-documentacion/match-event-presentation.md). Pruebas: event-presentation.mjs (126 flujos), event-ui.mjs (handlers reales con DOM controlado), event-campaign.mjs (cinco rondas en ambos modos). Sin navegador disponible: no se comprobó visualmente la perceptibilidad ni la geometría en escritorio/móvil.

### Corrección de interrupciones en acontecimientos

El desenlace ya no se acorta a 100 ms por movimiento reducido. La entrada CSS (220 ms) y el tiempo de lectura son independientes: gol completo 3,2–3,6 s a 1×, con ficha final 1,8–2,2 s. IDs/activePresentation protegen la cola y los renders repetidos conservan el nodo. La escena usa filas y reserva espacio separado para omitir. Diagnóstico optativo desactivado por defecto; reporte event-synchronization-report.json y fixture manual event-visual-lab.html. Detalles en D:/Agustín/LAqP-externo/Draft-documentacion/match-event-presentation.md. Las pruebas pasaron; los intentos de navegador no produjeron capturas, por lo que QA visual y rendimiento Chrome/Brave siguen pendientes.

### Fase 1: selección de formaciones

Pantalla de estadio propia con cinco tarjetas de dos caras: giro 450 ms, anticipación 350 ms y pausas de 200 ms, total 3,4 s más dos frames iniciales. La selección está disponible por tarjeta al terminar su giro; cambiarla conserva los nodos. Omitir completa las cinco y cancela callbacks. Reduced-motion revela inmediatamente. Catálogo, diversidad y coordenadas DC/SD existentes se conservan.

Documentación y límites de QA: [Fase 1](D:/Agustín/LAqP-externo/Draft-documentacion/formation-stage.md). Pruebas formation-reveal, formation-ui y formation-stage; reporte formation-stage-report.json. Sin navegador conectado, no se comprobó visualmente en las tres resoluciones solicitadas.

### Preferencia propia de animaciones

Selector Animaciones en el encabezado: Sistema, Completas o Reducidas, con persistencia local. La integración JavaScript/CSS verificada es el revelado de formaciones, sin modificar sus efectos ni la preferencia de Windows. Completas prevalece sobre reduced-motion en JavaScript y CSS de esa pantalla. [Detalles y pruebas](D:/Agustín/LAqP-externo/Draft-documentacion/motion-preferences.md).

### Corrección del badge de formación

El indicador inferior estaba recortado por overflow:hidden de la tarjeta. La raíz ahora permite el badge circular centrado de 28 px (14 px dentro y 14 px fuera); las caras mantienen su propio recorte. Revelado en capa 0 y badge en capa 2, ambos hermanos dentro de una raíz aislada. El badge no recibe eventos ni foco. Prueba formation-badge y regresiones formation-ui, formation-reveal, motion-ui y motion-preferences aprobadas. Sin navegador disponible: zoom 90/100/110/125% y geometría visual pendientes.

## Fase 3 · fuentes vigentes y armado

La sincronización completa del Draft se realiza ahora con `node draft/scripts/sync-draft-data.mjs`; `--check` verifica snapshots y versiones sin escribir. El índice principal debe corresponder al hash actual de CSV/fórmula. La presentación usa cancha en perspectiva por capas, cartas rectas y doce suplentes inferiores, conservando el overlay de Fase 2. Ver [D:/Agustín/LAqP-externo/Draft-documentacion/phase-3.md](D:/Agustín/LAqP-externo/Draft-documentacion/phase-3.md) para alcance del pool, fuentes, archivos, pruebas y pendientes de QA visual.

## Fase final del ecosistema (12/10/2026)

Historial, Rankings personales, Perfil/edición, Logros y Dream Team se abren desde la navegación compartida. El informe de continuidad, fuentes locales/cloud, límites y pasos de Live Server están en [D:/Agustín/LAqP-externo/Draft-documentacion/phase-final-ecosystem.md](D:/Agustín/LAqP-externo/Draft-documentacion/phase-final-ecosystem.md). El Álbum ahora distingue nueve categorías, con CONCACAF Leagues Cup separada de Otros LATAM; conserva los IDs y descubrimientos existentes.

Pruebas: `node draft/tests/ecosystem.mjs`, `node draft/tests/ecosystem-regressions.cjs`. Laboratorio aislado: `/draft/tests/ecosystem-lab.html`. Navegador local: `node draft/tests/ecosystem-browser.cjs` con el servidor de revisión en 8768, Edge y Playwright. La prueba bloquea conexiones externas. No se ejecutaron SQL ni operaciones sobre cuentas reales.

### Navegación Website ↔ Draft

El inicio fuente `index.html` contiene el acceso destacado; el generador de secciones lo conserva al reemplazar únicamente `HOME_FEATURED`. La barra compartida sigue usando el enlace existente de `js/site.js`. El encabezado y el panel de candidatos ofrecen «Volver a LAqP Website», habilitado cuando el router ya dispone de los hooks de guardado.

`navigation/websiteExit.js` confirma y espera el guardado del modo sin cambiar sesión ni perfil. LF3 pausa y guarda el partido; los modos antiguos sin recuperación intermedia bloquean la salida durante el encuentro. Decisiones abiertas, fallos de guardado y cambios de identidad impiden salir. No se suspende el runtime al dejar el documento: Atrás puede recuperarlo desde BFCache y debe seguir guardando. La salida desde fullscreen navega la ventana propietaria completa.

Prueba: `node draft/tests/website-navigation-browser.cjs <directorio-aislado>`. Vista local sin servicios remotos: `node draft/tests/harness/website-preview.cjs 8904`, abrir `http://127.0.0.1:8904/`. Ese servidor sólo escucha loopback, bloquea servicios externos por CSP y no instala flags de laboratorio ni Auth ficticio. La prueba móvil usa viewport de Edge, no hardware físico. Las comprobaciones de almacenamiento de sesión son locales; no vuelven a certificar Auth real.
