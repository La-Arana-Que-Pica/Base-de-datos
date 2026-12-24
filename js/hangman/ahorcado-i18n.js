/* Ahorcado Futbolero — textos en ES, EN, PT, IT y AR (filas: clave en español|en|pt|it|ar). */
(function (root) {
  'use strict';
  const LANGS = ['es', 'en', 'pt', 'it', 'ar'];
  const dict = Object.create(null);
  for (const row of `Prototipo local|Local prototype|Protótipo local|Prototipo locale|نموذج محلي
Música|Music|Música|Musica|الموسيقى
Efectos|Effects|Efeitos|Effetti|المؤثرات
Adiviná al futbolista letra por letra. ¡Tenés 7 intentos fallidos!|Guess the player letter by letter. Seven mistakes and you're out!|Adivinhe o jogador letra por letra. O limite é de 7 erros!|Indovina il calciatore lettera per lettera. Hai 7 errori!|خمّن اللاعب حرفًا حرفًا. الحد سبعة أخطاء!
Elegí tu partido|Pick a match|Escolha a partida|Scegli la partita|اختر المباراة
Individual|Solo|Individual|Singolo|فردي
10 rondas · Récord y ranking|10 rounds · Record & ranking|10 rodadas · Recorde e ranking|10 turni · Record e classifica|١٠ جولات · الأرقام والترتيب
Versus aleatorio|Random versus|Duelo aleatório|Sfida casuale|تحدٍّ عشوائي
Versus clásico|Classic versus|Duelo clássico|Sfida classica|تحدٍّ كلاسيكي
2 locales · Sortea el juego|2 local · Random draw|2 locais · Sorteio automático|2 locali · Sorteggio|محلي · لاعبان · قرعة
2 locales · Elegí el rival secreto|2 local · Pick the secret player|2 locais · Escolha em segredo|2 locali · Scelta segreta|محلي · لاعبان · اختيار سري
Ranking y estadísticas|Ranking & stats|Ranking e estatísticas|Classifica e statistiche|الترتيب والإحصاءات
Inicio|Home|Início|Inizio|الرئيسية
Volver|Back|Voltar|Indietro|رجوع
Salir|Exit|Sair|Esci|الخروج
¿Abandonar la partida?|Leave this match?|Sair da partida?|Uscire dalla partita?|مغادرة المباراة؟
Fácil|Easy|Fácil|Facile|سهل
Medio|Medium|Médio|Medio|متوسط
Difícil|Hard|Difícil|Difficile|صعب
Imposible|Impossible|Impossível|Impossibile|مستحيل
Dificultad|Difficulty|Dificuldade|Difficoltà|الصعوبة
futbolistas|players|jogadores|giocatori|لاعب
respuestas|answers|respostas|risposte|إجابات
Mundo|World|Mundo|Mondo|العالم
Filtros avanzados|Advanced filters|Filtros avançados|Filtri avanzati|خيارات متقدمة
Nacionalidad|Nationality|Nacionalidade|Nazionalità|الجنسية
Europa|Europe|Europa|Europa|أوروبا
América|Americas|América|Americhe|الأمريكتان
África|Africa|África|Africa|أفريقيا
Oceanía|Oceania|Oceania|Oceania|أوقيانوسيا
Asia|Asia|Ásia|Asia|آسيا
Sin clasificar|Unclassified|Não classificado|Non classificato|غير مصنف
Ligas|Leagues|Ligas|Campionati|الدوريات
Clubes|Clubs|Clubes|Club|الأندية
Países|Countries|Países|Paesi|الدول
Media|Overall|Geral|Valutazione|التقييم
Todos|All|Todos|Tutti|الكل
Ninguno|None|Nenhum|Nessuno|لا شيء
Buscar|Search|Buscar|Cerca|بحث
Selecciones|National teams|Seleções|Nazionali|المنتخبات
Incluir|Include|Incluir|Includi|إدراج
Excluir|Exclude|Excluir|Escludi|استبعاد
Aplicar|Apply|Aplicar|Applica|تطبيق
Restablecer|Reset|Redefinir|Ripristina|إعادة ضبط
Rondas por persona|Rounds per player|Rodadas por pessoa|Turni a testa|جولات لكل لاعب
Sin pistas|No hints|Sem dicas|Senza aiuti|بلا تلميحات
Pistas con 5 y 6 errores|Hints at 5 and 6 misses|Dicas com 5 e 6 erros|Aiuti a 5 e 6 errori|تلميحات بعد ٥ و٦ أخطاء
Jugar|Play|Jogar|Gioca|العب
Faltan respuestas distintas|Not enough unique answers|Faltam respostas distintas|Risposte diverse insufficienti|إجابات مختلفة غير كافية
Práctica · Sin ranking|Practice · Unranked|Treino · Sem ranking|Allenamento · Senza classifica|تدريب · خارج الترتيب
Competitivo · Simulación|Competitive · Simulation|Competitivo · Simulação|Competitivo · Simulazione|تنافسي · محاكاة
Local · Sin ranking|Local · Unranked|Local · Sem ranking|Locale · Senza classifica|محلي · خارج الترتيب
Jugador|Player|Jogador|Giocatore|اللاعب
Elige en secreto|Pick secretly|Escolha em segredo|Scegli in segreto|اختر سرًا
Apartá la mirada|Look away|Olhe para o lado|Guarda altrove|انظر بعيدًا
Juego limpio. Solo quien elige puede mirar.|Fair play. Only the picker may look.|Jogo limpo. Só quem escolhe pode olhar.|Fair play. Guarda solo chi sceglie.|اللعب النظيف. فقط من يختار ينظر.
Elegir|Choose|Escolher|Scegli|اختر
Pasá el dispositivo|Pass the device|Passe o aparelho|Passa il dispositivo|مرّر الجهاز
Adivina|Guesser|Adivinha|Indovina|يخمّن
Estoy listo|I'm ready|Estou pronto|Sono pronto|أنا جاهز
Confirmar|Confirm|Confirmar|Conferma|تأكيد
Sin coincidencias|No matches|Sem resultados|Nessun risultato|لا نتائج
Ronda|Round|Rodada|Turno|جولة
Errores|Mistakes|Erros|Errori|الأخطاء
Pistas|Hints|Dicas|Aiuti|تلميحات
¡Gol!|Goal!|Gol!|Gol!|هدف!
¡Se escapó!|Missed!|Errou!|Mancato!|ضاعت!
Siguiente|Next|Próxima|Avanti|التالي
Resultados|Results|Resultados|Risultati|النتائج
Final del partido|Full time|Fim de jogo|Fine partita|نهاية المباراة
Aciertos|Solved|Acertos|Indovinati|إجابات صحيحة
Empate|Draw|Empate|Pareggio|تعادل
Ganó|Winner|Venceu|Vince|الفائز
Revancha|Rematch|Revanche|Rivincita|إعادة اللعب
Datos ficticios · Sin conexión|Sample data · Offline|Dados fictícios · Offline|Dati fittizi · Offline|بيانات تجريبية · دون اتصال
Global|Global|Global|Globale|عالمي
Mi carrera|My career|Minha carreira|Carriera|مسيرتي
Histórico|All time|Histórico|Totale|المجموع
Récord|Best|Recorde|Record|أفضل نتيجة
Partidas|Matches|Partidas|Partite|مباريات
Últimos seis meses|Last six months|Últimos seis meses|Ultimi sei mesi|آخر ستة أشهر
Puntos por partida|Points per match|Pontos por partida|Punti per partita|النقاط لكل مباراة
Tu lugar|Your position|Sua posição|Posizione|ترتيبك
Código|Code|Código|Codice|رمز
mín.|min|min.|min|أدنى
máx.|max|máx.|max|أقصى
Cargando futbolistas…|Loading players…|Carregando jogadores…|Caricamento giocatori…|جارٍ تحميل اللاعبين…
No pudimos cargar la base de futbolistas.|We couldn't load the player database.|Não foi possível carregar a base de jogadores.|Impossibile caricare il database dei giocatori.|تعذّر تحميل قاعدة اللاعبين.
Cargando…|Loading…|Carregando…|Caricamento…|جارٍ التحميل…
Reintentar|Retry|Tentar novamente|Riprova|إعادة المحاولة
Este juego necesita JavaScript.|This game needs JavaScript.|Este jogo precisa de JavaScript.|Questo gioco richiede JavaScript.|تحتاج هذه اللعبة إلى JavaScript.
Saltar al juego|Skip to the game|Ir para o jogo|Vai al gioco|انتقل إلى اللعبة
Animación|Motion|Animação|Animazioni|الحركة
Partida en curso|Match in progress|Partida em andamento|Partita in corso|مباراة جارية
Continuar|Continue|Continuar|Continua|متابعة
Competitivo · Ranking mundial|Competitive · World ranking|Competitivo · Ranking mundial|Competitivo · Classifica mondiale|تنافسي · الترتيب العالمي
Práctica · Iniciá sesión para competir|Practice · Sign in to compete|Treino · Entre para competir|Allenamento · Accedi per competere|تدريب · سجّل الدخول للمنافسة
Práctica · Ranking en preparación|Practice · Ranking coming soon|Treino · Ranking em preparação|Allenamento · Classifica in arrivo|تدريب · الترتيب قيد الإعداد
Iniciar sesión|Sign in|Entrar|Accedi|تسجيل الدخول
El ranking mundial todavía no está habilitado. Tus partidas cuentan como práctica y no se envían a ningún servidor.|The world ranking isn't enabled yet. Your matches count as practice and aren't sent to any server.|O ranking mundial ainda não está ativo. Suas partidas contam como treino e não são enviadas a nenhum servidor.|La classifica mondiale non è ancora attiva. Le tue partite valgono come allenamento e non vengono inviate a nessun server.|الترتيب العالمي غير مفعّل بعد. تُحتسب مبارياتك تدريبًا ولا تُرسل إلى أي خادم.
En este dispositivo|On this device|Neste dispositivo|Su questo dispositivo|على هذا الجهاز
Rondas ganadas|Rounds won|Rodadas vencidas|Turni vinti|جولات فائزة
Mejor racha|Best streak|Melhor sequência|Miglior serie|أفضل سلسلة
Sin datos|No data|Sem dados|Nessun dato|لا بيانات
Ver más|Show more|Ver mais|Mostra altro|عرض المزيد
Sin conexión con el ranking. Reintentando…|Ranking connection lost. Retrying…|Sem conexão com o ranking. Tentando novamente…|Connessione alla classifica persa. Nuovo tentativo…|انقطع الاتصال بالترتيب. جارٍ إعادة المحاولة…
No se pudo conectar con el ranking. Tu partida sigue guardada en el servidor.|Couldn't reach the ranking. Your match is still saved on the server.|Não foi possível conectar ao ranking. Sua partida continua salva no servidor.|Impossibile raggiungere la classifica. La partita resta salvata sul server.|تعذّر الوصول إلى الترتيب. ما زالت مباراتك محفوظة على الخادم.
Abandonar cuenta como partida jugada con los puntos obtenidos hasta ahora.|Leaving counts as a finished match with the points earned so far.|Sair conta como partida jogada com os pontos obtidos até agora.|Uscire conta come partita giocata con i punti ottenuti finora.|المغادرة تُحتسب مباراة منتهية بالنقاط المحققة حتى الآن.
años|years old|anos|anni|سنة
Posición|Position|Posição|Ruolo|المركز
Letra {l}: está {n} veces|Letter {l}: appears {n} times|Letra {l}: aparece {n} vezes|Lettera {l}: compare {n} volte|الحرف {l}: يظهر {n} مرات
Letra {l}: no está|Letter {l}: not in the name|Letra {l}: não está|Lettera {l}: non c'è|الحرف {l}: غير موجود
Letra {l}, correcta|Letter {l}, correct|Letra {l}, correta|Lettera {l}, corretta|الحرف {l}، صحيح
Letra {l}, incorrecta|Letter {l}, wrong|Letra {l}, incorreta|Lettera {l}, sbagliata|الحرف {l}، خاطئ
Letra {l}|Letter {l}|Letra {l}|Lettera {l}|الحرف {l}
Respuesta: {n} letras|Answer: {n} letters|Resposta: {n} letras|Risposta: {n} lettere|الإجابة: {n} أحرف
Teclado|Keyboard|Teclado|Tastiera|لوحة المفاتيح
Idioma|Language|Idioma|Lingua|اللغة
Contacto|Contact|Contato|Contatti|اتصل بنا
Acerca de|About|Sobre|Chi siamo|من نحن
Política de privacidad|Privacy policy|Política de privacidade|Privacy|سياسة الخصوصية
Términos|Terms|Termos|Termini|الشروط
Ayuda / FAQ|Help / FAQ|Ajuda / FAQ|Aiuto / FAQ|المساعدة
Enlaces útiles|Useful links|Links úteis|Link utili|روابط مفيدة
Juego limpio: el dispositivo no oculta nada a quien lo inspeccione; confiamos en ustedes.|Fair play: the device can't hide anything from someone who inspects it; we trust you.|Jogo limpo: o aparelho não esconde nada de quem o inspecionar; confiamos em vocês.|Fair play: il dispositivo non nasconde nulla a chi lo ispeziona; ci fidiamo di voi.|اللعب النظيف: لا يخفي الجهاز شيئًا عمّن يفحصه؛ نثق بكم.
Busca por nombre o apellido. Se muestran hasta 40 coincidencias.|Search by name or surname. Up to 40 matches are shown.|Busque por nome ou sobrenome. Até 40 resultados.|Cerca per nome o cognome. Fino a 40 risultati.|ابحث بالاسم أو اللقب. تظهر حتى ٤٠ نتيجة.
Rango de media inválido|Invalid overall range|Faixa de geral inválida|Intervallo non valido|نطاق تقييم غير صالح
Puntos|Points|Pontos|Punti|النقاط
Clasificado|Ranked|Classificado|In classifica|مصنّف
Tu partida competitiva quedó registrada.|Your competitive match was recorded.|Sua partida competitiva foi registrada.|La tua partita competitiva è stata registrata.|تم تسجيل مباراتك التنافسية.
Inicia sesión para ver tu carrera.|Sign in to see your career.|Entre para ver sua carreira.|Accedi per vedere la tua carriera.|سجّل الدخول لرؤية مسيرتك.
Pasá el dispositivo a|Hand the device to|Passe o aparelho para|Passa il dispositivo a|مرّر الجهاز إلى
Fácil mundial|World easy|Fácil mundial|Facile mondiale|سهل عالمي
Filtros activos: la partida es de práctica.|Filters active: this match is practice.|Filtros ativos: partida de treino.|Filtri attivi: partita di allenamento.|الفلاتر مفعّلة: هذه مباراة تدريبية.
Gana|Wins|Vence|Vince|يفوز
puntos|points|pontos|punti|نقاط
de|of|de|di|من`.split('\n')) { const cells = row.split('|'); dict[cells[0]] = cells; }
  root.LAQPHangmanText = { LANGS, dict, text(key, lang, params) {
    const value = (dict[key] && dict[key][LANGS.indexOf(lang)]) || key;
    return params ? value.replace(/\{(\w+)\}/g, (all, name) => name in params ? params[name] : all) : value;
  } };
}(typeof self !== 'undefined' ? self : this));
