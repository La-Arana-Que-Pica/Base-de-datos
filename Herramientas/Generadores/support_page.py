"""Página de apoyo a LAqP en cinco idiomas.

Genera /support/ (español) y /en|pt|it|ar/support/ (carpetas con index.html, sin .html en la URL)
desde una única fuente.
Los enlaces de pago salen de database/community.json → support; una opción sin
enlace no se muestra. Uso: python Herramientas/Generadores/support_page.py
"""
from __future__ import annotations

import json
from html import escape
from pathlib import Path

from rutas import localizar_enlaces, vestir

ROOT = Path(__file__).resolve().parents[2]
SITE = "https://laqp.website"
LANGS = ("es", "en", "pt", "it", "ar")
NAMES = {"es": "Español", "en": "English", "pt": "Português", "it": "Italiano", "ar": "العربية"}
CSS_VERSION = "20261219"
CHANNEL = "https://www.youtube.com/@L.A.q.P"

T = {
    "es": {
        "title": "Apoyá a LAqP: colaboraciones voluntarias | LAqP.website",
        "description": "Conocé el trabajo detrás de LAqP, Spider Patch y las herramientas de la web, y cómo podés apoyar el proyecto de forma voluntaria con Mercado Pago, PayPal o YouTube.",
        "kicker": "Apoyá el proyecto",
        "h1": "Ayudame a seguir haciendo crecer LAqP",
        "lead": "Un proyecto creado por pasión, que sigue creciendo gracias al apoyo de su comunidad.",
        "jumpWays": "Formas de colaborar",
        "jumpFree": "Apoyar sin gastar",
        "storyTitle": "El trabajo detrás de LAqP",
        "story": [
            "LAqP nació de mi pasión por el fútbol y los videojuegos, con el objetivo de ofrecer contenido gratuito y de calidad para toda la comunidad.",
            "Detrás de cada versión de Spider Patch, cada herramienta y cada actualización de la página web hay muchas horas de investigación, edición, programación y pruebas.",
            "Además del tiempo dedicado, el proyecto también implica una inversión económica personal que me permite seguir mejorando el contenido y desarrollar nuevas ideas.",
        ],
        "behindTitle": "¿Qué hay detrás de cada actualización?",
        "cards": [
            ("Tiempo y dedicación", "Muchas horas destinadas a actualizar plantillas, editar jugadores, recrear equipos, investigar y probar el contenido antes de compartirlo."),
            ("Inteligencia artificial y desarrollo", "Actualmente invierto en herramientas de inteligencia artificial, como ChatGPT y Claude, que me permiten desarrollar programas propios, automatizar procesos de edición, mejorar Spider Patch y crear nuevas funcionalidades para la página web."),
            ("Software y herramientas de edición", "A lo largo del proyecto también he invertido en programas especializados para editar y mejorar diferentes aspectos del videojuego."),
            ("Colaboradores", "En distintas etapas del proyecto he remunerado a personas especializadas para ayudarme con tareas como la creación de caras de jugadores."),
        ],
        "waysTitle": "Formas de colaborar",
        "ways": [
            "Si disfrutás de Spider Patch, utilizás las herramientas de la web o valorás el trabajo que hay detrás de LAqP, podés apoyar el proyecto mediante una contribución voluntaria.",
            "Cada aporte ayuda a afrontar los gastos de desarrollo, incorporar nuevas herramientas y seguir mejorando el contenido.",
        ],
        "promise": "Spider Patch, los juegos y las herramientas de la web son y seguirán siendo gratuitos, colabores o no.",
        "mpHint": "Para usuarios de Argentina", "mpCta": "Donar con Mercado Pago",
        "ppHint": "Para colaboraciones internacionales", "ppCta": "Donar con PayPal",
        "ytHint": "Membresía paga mensual del canal La Araña Que Pica", "ytCta": "Hacerme miembro del canal",
        "ytNote": "Por ahora las membresías no incluyen beneficios exclusivos definidos; podrían sumarse en el futuro.",
        "external": "(se abre en una pestaña nueva)",
        "freeKicker": "También podés apoyar sin gastar dinero",
        "freeTitle": "¡Ya estás ayudando mucho!",
        "free": [
            "No hace falta realizar una donación para apoyar LAqP. Con solo descargar Spider Patch, visitar la página web, utilizar las herramientas o mirar mis videos en YouTube, ya estás contribuyendo muchísimo al crecimiento del proyecto.",
            "Compartir el contenido, dejar un comentario o recomendarlo a otras personas también son grandes formas de ayudar.",
        ],
        "freeItems": ["Descargar Spider Patch", "Visitar la web", "Usar las herramientas", "Mirar los videos", "Compartir el contenido", "Dejar un comentario", "Recomendar LAqP"],
        "freeListLabel": "Formas gratuitas de ayudar",
        "freeNote": "Las colaboraciones económicas son completamente voluntarias. Lo más importante es que sigas disfrutando del contenido.",
        "thanks": "Gracias por formar parte de esta comunidad y acompañarme en este proyecto.",
        "sign": "— Agustín, La Araña Que Pica.",
        "language": "Idioma",
        "home": "Inicio",
        "logoAlt": "Logo de La Araña Que Pica",
    },
    "en": {
        "title": "Support LAqP: voluntary contributions | LAqP.website",
        "description": "Discover the work behind LAqP, Spider Patch and the website tools, and how you can voluntarily support the project through Mercado Pago, PayPal or YouTube.",
        "kicker": "Support the project",
        "h1": "Help me keep growing LAqP",
        "lead": "A project born from passion that keeps growing thanks to the support of its community.",
        "jumpWays": "Ways to contribute",
        "jumpFree": "Support without spending",
        "storyTitle": "The work behind LAqP",
        "story": [
            "LAqP was born from my passion for football and video games, with the goal of offering free, high-quality content to the whole community.",
            "Behind every Spider Patch release, every tool and every website update there are many hours of research, editing, programming and testing.",
            "Besides the time involved, the project also requires a personal financial investment that allows me to keep improving the content and developing new ideas.",
        ],
        "behindTitle": "What goes into every update?",
        "cards": [
            ("Time and dedication", "Many hours spent updating squads, editing players, recreating teams, researching and testing the content before sharing it."),
            ("Artificial intelligence and development", "I currently invest in artificial intelligence tools such as ChatGPT and Claude, which let me build my own programs, automate editing processes, improve Spider Patch and create new features for the website."),
            ("Software and editing tools", "Throughout the project I have also invested in specialised software to edit and improve different aspects of the game."),
            ("Collaborators", "At different stages of the project I have paid specialists to help me with tasks such as creating player faces."),
        ],
        "waysTitle": "Ways to contribute",
        "ways": [
            "If you enjoy Spider Patch, use the website tools or value the work behind LAqP, you can support the project with a voluntary contribution.",
            "Every contribution helps cover development costs, add new tools and keep improving the content.",
        ],
        "promise": "Spider Patch, the games and the website tools are and will remain free, whether you contribute or not.",
        "mpHint": "For users in Argentina", "mpCta": "Donate with Mercado Pago",
        "ppHint": "For international contributions", "ppCta": "Donate with PayPal",
        "ytHint": "Monthly paid membership of the La Araña Que Pica channel", "ytCta": "Become a channel member",
        "ytNote": "Memberships currently don't include any defined exclusive perks, although some may be added in the future.",
        "external": "(opens in a new tab)",
        "freeKicker": "You can also support without spending money",
        "freeTitle": "You're already helping a lot!",
        "free": [
            "You don't need to donate to support LAqP. Just by downloading Spider Patch, visiting the website, using the tools or watching my YouTube videos, you're already contributing enormously to the project's growth.",
            "Sharing the content, leaving a comment or recommending it to others are also great ways to help.",
        ],
        "freeItems": ["Download Spider Patch", "Visit the website", "Use the tools", "Watch the videos", "Share the content", "Leave a comment", "Recommend LAqP"],
        "freeListLabel": "Free ways to help",
        "freeNote": "Financial contributions are completely voluntary. What matters most is that you keep enjoying the content.",
        "thanks": "Thank you for being part of this community and joining me on this project.",
        "sign": "— Agustín, La Araña Que Pica.",
        "language": "Language",
        "home": "Home",
        "logoAlt": "La Araña Que Pica logo",
    },
    "pt": {
        "title": "Apoie o LAqP: contribuições voluntárias | LAqP.website",
        "description": "Conheça o trabalho por trás do LAqP, do Spider Patch e das ferramentas do site, e como você pode apoiar o projeto voluntariamente com Mercado Pago, PayPal ou YouTube.",
        "kicker": "Apoie o projeto",
        "h1": "Me ajude a continuar fazendo o LAqP crescer",
        "lead": "Um projeto criado por paixão, que continua crescendo graças ao apoio da sua comunidade.",
        "jumpWays": "Formas de contribuir",
        "jumpFree": "Apoiar sem gastar",
        "storyTitle": "O trabalho por trás do LAqP",
        "story": [
            "O LAqP nasceu da minha paixão pelo futebol e pelos videogames, com o objetivo de oferecer conteúdo gratuito e de qualidade para toda a comunidade.",
            "Por trás de cada versão do Spider Patch, de cada ferramenta e de cada atualização do site há muitas horas de pesquisa, edição, programação e testes.",
            "Além do tempo dedicado, o projeto também envolve um investimento financeiro pessoal que me permite continuar melhorando o conteúdo e desenvolver novas ideias.",
        ],
        "behindTitle": "O que há por trás de cada atualização?",
        "cards": [
            ("Tempo e dedicação", "Muitas horas dedicadas a atualizar elencos, editar jogadores, recriar times, pesquisar e testar o conteúdo antes de compartilhá-lo."),
            ("Inteligência artificial e desenvolvimento", "Atualmente invisto em ferramentas de inteligência artificial, como ChatGPT e Claude, que me permitem desenvolver programas próprios, automatizar processos de edição, melhorar o Spider Patch e criar novos recursos para o site."),
            ("Software e ferramentas de edição", "Ao longo do projeto também investi em programas especializados para editar e melhorar diferentes aspectos do jogo."),
            ("Colaboradores", "Em diferentes etapas do projeto, remunerei pessoas especializadas para me ajudar com tarefas como a criação de faces de jogadores."),
        ],
        "waysTitle": "Formas de contribuir",
        "ways": [
            "Se você curte o Spider Patch, usa as ferramentas do site ou valoriza o trabalho por trás do LAqP, pode apoiar o projeto com uma contribuição voluntária.",
            "Cada contribuição ajuda a cobrir os custos de desenvolvimento, incorporar novas ferramentas e continuar melhorando o conteúdo.",
        ],
        "promise": "O Spider Patch, os jogos e as ferramentas do site são e continuarão sendo gratuitos, contribuindo ou não.",
        "mpHint": "Para usuários da Argentina", "mpCta": "Doar com Mercado Pago",
        "ppHint": "Para contribuições internacionais", "ppCta": "Doar com PayPal",
        "ytHint": "Assinatura mensal paga do canal La Araña Que Pica", "ytCta": "Quero ser membro do canal",
        "ytNote": "No momento, as assinaturas não oferecem benefícios exclusivos definidos, embora possam ser incorporados no futuro.",
        "external": "(abre em uma nova aba)",
        "freeKicker": "Você também pode apoiar sem gastar dinheiro",
        "freeTitle": "Você já está ajudando muito!",
        "free": [
            "Não é preciso fazer uma doação para apoiar o LAqP. Só de baixar o Spider Patch, visitar o site, usar as ferramentas ou assistir aos meus vídeos no YouTube, você já está contribuindo muito para o crescimento do projeto.",
            "Compartilhar o conteúdo, deixar um comentário ou recomendá-lo a outras pessoas também são ótimas formas de ajudar.",
        ],
        "freeItems": ["Baixar o Spider Patch", "Visitar o site", "Usar as ferramentas", "Assistir aos vídeos", "Compartilhar o conteúdo", "Deixar um comentário", "Recomendar o LAqP"],
        "freeListLabel": "Formas gratuitas de ajudar",
        "freeNote": "As contribuições financeiras são totalmente voluntárias. O mais importante é que você continue aproveitando o conteúdo.",
        "thanks": "Obrigado por fazer parte desta comunidade e me acompanhar neste projeto.",
        "sign": "— Agustín, La Araña Que Pica.",
        "language": "Idioma",
        "home": "Início",
        "logoAlt": "Logo de La Araña Que Pica",
    },
    "it": {
        "title": "Sostieni LAqP: contributi volontari | LAqP.website",
        "description": "Scopri il lavoro dietro LAqP, Spider Patch e gli strumenti del sito, e come puoi sostenere il progetto volontariamente con Mercado Pago, PayPal o YouTube.",
        "kicker": "Sostieni il progetto",
        "h1": "Aiutami a far crescere LAqP",
        "lead": "Un progetto nato dalla passione, che continua a crescere grazie al sostegno della sua community.",
        "jumpWays": "Come contribuire",
        "jumpFree": "Sostenere senza spendere",
        "storyTitle": "Il lavoro dietro LAqP",
        "story": [
            "LAqP è nato dalla mia passione per il calcio e i videogiochi, con l'obiettivo di offrire contenuti gratuiti e di qualità a tutta la community.",
            "Dietro ogni versione di Spider Patch, ogni strumento e ogni aggiornamento del sito ci sono molte ore di ricerca, editing, programmazione e test.",
            "Oltre al tempo dedicato, il progetto comporta anche un investimento economico personale che mi permette di continuare a migliorare i contenuti e sviluppare nuove idee.",
        ],
        "behindTitle": "Cosa c'è dietro ogni aggiornamento?",
        "cards": [
            ("Tempo e dedizione", "Molte ore dedicate ad aggiornare le rose, modificare giocatori, ricreare squadre, fare ricerche e testare i contenuti prima di condividerli."),
            ("Intelligenza artificiale e sviluppo", "Attualmente investo in strumenti di intelligenza artificiale, come ChatGPT e Claude, che mi permettono di sviluppare programmi propri, automatizzare i processi di editing, migliorare Spider Patch e creare nuove funzioni per il sito."),
            ("Software e strumenti di editing", "Nel corso del progetto ho anche investito in programmi specializzati per modificare e migliorare diversi aspetti del gioco."),
            ("Collaboratori", "In diverse fasi del progetto ho retribuito persone specializzate per aiutarmi in attività come la creazione dei volti dei giocatori."),
        ],
        "waysTitle": "Come contribuire",
        "ways": [
            "Se ti piace Spider Patch, usi gli strumenti del sito o apprezzi il lavoro dietro LAqP, puoi sostenere il progetto con un contributo volontario.",
            "Ogni contributo aiuta a coprire le spese di sviluppo, aggiungere nuovi strumenti e continuare a migliorare i contenuti.",
        ],
        "promise": "Spider Patch, i giochi e gli strumenti del sito sono e resteranno gratuiti, che tu contribuisca o no.",
        "mpHint": "Per utenti dall'Argentina", "mpCta": "Dona con Mercado Pago",
        "ppHint": "Per contributi internazionali", "ppCta": "Dona con PayPal",
        "ytHint": "Abbonamento mensile a pagamento al canale La Araña Que Pica", "ytCta": "Diventa membro del canale",
        "ytNote": "Al momento gli abbonamenti non offrono vantaggi esclusivi definiti, anche se potrebbero essere aggiunti in futuro.",
        "external": "(si apre in una nuova scheda)",
        "freeKicker": "Puoi sostenere anche senza spendere",
        "freeTitle": "Stai già aiutando tantissimo!",
        "free": [
            "Non serve fare una donazione per sostenere LAqP. Basta scaricare Spider Patch, visitare il sito, usare gli strumenti o guardare i miei video su YouTube per contribuire moltissimo alla crescita del progetto.",
            "Condividere i contenuti, lasciare un commento o consigliarli ad altre persone sono altri ottimi modi per aiutare.",
        ],
        "freeItems": ["Scaricare Spider Patch", "Visitare il sito", "Usare gli strumenti", "Guardare i video", "Condividere i contenuti", "Lasciare un commento", "Consigliare LAqP"],
        "freeListLabel": "Modi gratuiti per aiutare",
        "freeNote": "I contributi economici sono del tutto volontari. La cosa più importante è che tu continui a goderti i contenuti.",
        "thanks": "Grazie per far parte di questa community e per accompagnarmi in questo progetto.",
        "sign": "— Agustín, La Araña Que Pica.",
        "language": "Lingua",
        "home": "Home",
        "logoAlt": "Logo di La Araña Que Pica",
    },
    "ar": {
        "title": "ادعم LAqP: مساهمات طوعية | LAqP.website",
        "description": "تعرّف على العمل وراء LAqP وSpider Patch وأدوات الموقع، وكيف يمكنك دعم المشروع طوعًا عبر Mercado Pago أو PayPal أو YouTube.",
        "kicker": "ادعم المشروع",
        "h1": "ساعدني على مواصلة تنمية LAqP",
        "lead": "مشروع وُلد من الشغف، ويواصل النمو بفضل دعم مجتمعه.",
        "jumpWays": "طرق المساهمة",
        "jumpFree": "الدعم دون إنفاق",
        "storyTitle": "العمل وراء LAqP",
        "story": [
            "وُلد LAqP من شغفي بكرة القدم وألعاب الفيديو، بهدف تقديم محتوى مجاني وعالي الجودة للمجتمع بأكمله.",
            "وراء كل إصدار من Spider Patch وكل أداة وكل تحديث للموقع ساعات طويلة من البحث والتحرير والبرمجة والاختبار.",
            "إلى جانب الوقت المبذول، يتطلب المشروع أيضًا استثمارًا ماليًا شخصيًا يتيح لي مواصلة تحسين المحتوى وتطوير أفكار جديدة.",
        ],
        "behindTitle": "ماذا يوجد وراء كل تحديث؟",
        "cards": [
            ("الوقت والتفاني", "ساعات طويلة مخصصة لتحديث التشكيلات وتعديل اللاعبين وإعادة إنشاء الفرق والبحث واختبار المحتوى قبل مشاركته."),
            ("الذكاء الاصطناعي والتطوير", "أستثمر حاليًا في أدوات الذكاء الاصطناعي مثل ChatGPT وClaude، التي تتيح لي تطوير برامجي الخاصة وأتمتة عمليات التحرير وتحسين Spider Patch وإنشاء ميزات جديدة للموقع."),
            ("البرامج وأدوات التحرير", "على مدار المشروع استثمرت أيضًا في برامج متخصصة لتحرير جوانب مختلفة من اللعبة وتحسينها."),
            ("المتعاونون", "في مراحل مختلفة من المشروع دفعت أجرًا لأشخاص متخصصين لمساعدتي في مهام مثل إنشاء وجوه اللاعبين."),
        ],
        "waysTitle": "طرق المساهمة",
        "ways": [
            "إذا كنت تستمتع بـ Spider Patch أو تستخدم أدوات الموقع أو تقدّر العمل وراء LAqP، يمكنك دعم المشروع بمساهمة طوعية.",
            "كل مساهمة تساعد على تغطية تكاليف التطوير وإضافة أدوات جديدة ومواصلة تحسين المحتوى.",
        ],
        "promise": "Spider Patch والألعاب وأدوات الموقع مجانية وستبقى كذلك، سواء ساهمت أم لا.",
        "mpHint": "للمستخدمين في الأرجنتين", "mpCta": "تبرّع عبر Mercado Pago",
        "ppHint": "للمساهمات الدولية", "ppCta": "تبرّع عبر PayPal",
        "ytHint": "عضوية شهرية مدفوعة في قناة La Araña Que Pica", "ytCta": "انضم كعضو في القناة",
        "ytNote": "لا تقدّم العضويات حاليًا مزايا حصرية محددة، وقد تُضاف في المستقبل.",
        "external": "(يفتح في علامة تبويب جديدة)",
        "freeKicker": "يمكنك أيضًا الدعم دون إنفاق المال",
        "freeTitle": "أنت تساعد كثيرًا بالفعل!",
        "free": [
            "لا داعي للتبرع لدعم LAqP. بمجرد تنزيل Spider Patch أو زيارة الموقع أو استخدام الأدوات أو مشاهدة فيديوهاتي على YouTube، فأنت تساهم كثيرًا في نمو المشروع.",
            "مشاركة المحتوى أو ترك تعليق أو التوصية به لأشخاص آخرين هي أيضًا طرق رائعة للمساعدة.",
        ],
        "freeItems": ["تنزيل Spider Patch", "زيارة الموقع", "استخدام الأدوات", "مشاهدة الفيديوهات", "مشاركة المحتوى", "ترك تعليق", "التوصية بـ LAqP"],
        "freeListLabel": "طرق مجانية للمساعدة",
        "freeNote": "المساهمات المالية طوعية تمامًا. الأهم أن تواصل الاستمتاع بالمحتوى.",
        "thanks": "شكرًا لكونك جزءًا من هذا المجتمع ولمرافقتي في هذا المشروع.",
        "sign": "— أغوستين، La Araña Que Pica.",
        "language": "اللغة",
        "home": "الرئيسية",
        "logoAlt": "شعار La Araña Que Pica",
    },
}

# Iconos de trazo (24×24), coherentes entre sí.
ICON = {
    "time": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    "ai": '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    "tools": '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3.6 17.2a1.6 1.6 0 0 0 2.3 2.3l5.7-5.7a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.1-.4-.4-2.1z"/>',
    "people": '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2A4.5 4.5 0 0 1 21 18.5"/>',
    "download": '<path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19h14"/>',
    "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z"/>',
    "wrench": '<path d="M4 7h10"/><path d="M18 7h2"/><circle cx="16" cy="7" r="2"/><path d="M4 17h2"/><path d="M10 17h10"/><circle cx="8" cy="17" r="2"/>',
    "play": '<rect x="3" y="5" width="18" height="14" rx="4"/><path d="M10.5 9.5v5l4-2.5z"/>',
    "share": '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.3 10.8l7.4-3.6"/><path d="M8.3 13.2l7.4 3.6"/>',
    "comment": '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>',
    "heart": '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
}
CARD_ICONS = ("time", "ai", "tools", "people")
FREE_ICONS = ("download", "globe", "wrench", "play", "share", "comment", "heart")
PROVIDERS = (("mp", "mercadoPagoUrl", "Mercado Pago", "mercadopago"), ("pp", "paypalUrl", "PayPal", "paypal"), ("yt", "youtubeMembershipUrl", "YouTube", "youtube"))


def icon(name: str) -> str:
    return f'<svg class="sp-support-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{ICON[name]}</svg>'


def page_path(lang: str) -> str:
    return "/support/" if lang == "es" else f"/{lang}/support/"


def render(lang: str, support: dict) -> str:
    tr, e = T[lang], escape
    rtl = lang == "ar"
    attrs = f'lang="{lang}"' + (' dir="rtl"' if rtl else "") + ("" if lang == "es" else f' data-spider-language="{lang}"')
    canonical = SITE + page_path(lang)
    alternates = "\n".join(f'  <link rel="alternate" hreflang="{code}" href="{SITE}{page_path(code)}">' for code in LANGS)
    downloads = "/spider-patch/" if lang == "es" else f"/{lang}/spider-patch/"
    story = "".join(f"<p>{e(p)}</p>" for p in tr["story"])
    cards = "".join(
        f'<article class="sp-support-card"><span class="sp-support-card-icon">{icon(ic)}</span><h3>{e(title)}</h3><p>{e(body)}</p></article>'
        for ic, (title, body) in zip(CARD_ICONS, tr["cards"])
    )
    options = []
    for key, field, name, logo in PROVIDERS:
        url = support.get(field)
        if not isinstance(url, str) or not url.startswith("https://"):
            continue
        note = f'<p class="sp-support-option-note">{e(tr["ytNote"])}</p>' if key == "yt" else ""
        options.append(
            f'<article class="sp-support-option sp-support-option--{key}">'
            f'<span class="sp-support-logo"><img src="/img/support/{logo}.svg" alt="{e(name)}" width="40" height="40" loading="lazy"></span>'
            f'<h3>{e(name)}</h3><p class="sp-support-option-hint">{e(tr[key + "Hint"])}</p>{note}'
            f'<a class="sp-support-button" href="{e(url)}" target="_blank" rel="noopener noreferrer">{e(tr[key + "Cta"])}'
            f'<span class="sp-support-sr"> {e(tr["external"])}</span></a></article>'
        )
    free_links = {0: downloads, 3: CHANNEL}
    chips = []
    for i, (ic, label) in enumerate(zip(FREE_ICONS, tr["freeItems"])):
        inner = f"{icon(ic)}<span>{e(label)}</span>"
        if i in free_links:
            external = free_links[i].startswith("http")
            extra = ' target="_blank" rel="noopener noreferrer"' if external else ""
            sr = f'<span class="sp-support-sr"> {e(tr["external"])}</span>' if external else ""
            inner = f'<a href="{e(free_links[i])}"{extra}>{inner}{sr}</a>'
        else:
            inner = f"<span>{inner}</span>"
        chips.append(f"<li>{inner}</li>")
    languages = "".join(
        f'<a href="{page_path(code)}" hreflang="{code}" lang="{code}"' + (' dir="rtl"' if code == "ar" else "")
        + (' aria-current="page"' if code == lang else "") + f">{NAMES[code]}</a>"
        for code in LANGS
    )
    graph = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        "name": tr["h1"],
        "description": tr["description"],
        "url": canonical,
        "inLanguage": lang,
        "isPartOf": {"@type": "WebSite", "name": "LAqP.website", "url": SITE + "/"},
    }
    return f"""<!DOCTYPE html>
<html {attrs}>
<head>
  <script defer src="/js/consent-mode.js?v=20261113-ga4"></script>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{e(tr["title"])}</title>
  <meta name="description" content="{e(tr["description"])}">
  <meta name="theme-color" content="#111111">
  <link rel="canonical" href="{canonical}">
{alternates}
  <link rel="alternate" hreflang="x-default" href="{SITE}{page_path("es")}">
  <meta property="og:title" content="{e(tr["h1"])}">
  <meta property="og:description" content="{e(tr["description"])}">
  <meta property="og:image" content="{SITE}/img/logo.png">
  <meta property="og:url" content="{canonical}">
  <meta property="og:type" content="website">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="{e(tr["h1"])}">
  <meta name="twitter:description" content="{e(tr["description"])}">
  <meta name="twitter:image" content="{SITE}/img/logo.png">
  <link rel="stylesheet" href="/css/style.css?v={CSS_VERSION}">
  <link rel="stylesheet" href="/css/support-page.css?v={CSS_VERSION}">
  <link rel="icon" href="/img/logo.webp" type="image/webp">
  <script type="application/ld+json">{json.dumps(graph, ensure_ascii=False)}</script>
</head>
<body class="landing-body support-body">
  <!-- Generado por Herramientas/Generadores/support_page.py: editar ahí, no en este archivo. -->
  <header id="header"></header>

  <main id="landing-main" class="sp-support-page" data-laqp-support-page>
    <section class="sp-support-hero" aria-labelledby="sp-support-title">
      <div class="sp-support-hero-copy">
        <p class="sp-support-kicker">{e(tr["kicker"])}</p>
        <h1 id="sp-support-title">{e(tr["h1"])}</h1>
        <p class="sp-support-lead">{e(tr["lead"])}</p>
        <div class="sp-support-jump">
          <a class="sp-support-jump-primary" href="#colaborar">{e(tr["jumpWays"])}</a>
          <a class="sp-support-jump-secondary" href="#apoyar-gratis">{icon("heart")}<span>{e(tr["jumpFree"])}</span></a>
        </div>
      </div>
      <div class="sp-support-hero-art" aria-hidden="true">
        <span class="sp-support-ring sp-support-ring--outer"></span>
        <span class="sp-support-ring sp-support-ring--inner"></span>
        <img src="/img/logo.webp" alt="" width="168" height="168">
        <span class="sp-support-heart-badge">❤️</span>
      </div>
      <nav class="sp-support-languages" aria-label="{e(tr["language"])}">{languages}</nav>
    </section>

    <section class="sp-support-story" aria-labelledby="sp-support-story-title">
      <h2 id="sp-support-story-title">{e(tr["storyTitle"])}</h2>
      <div class="sp-support-story-text">{story}</div>
    </section>

    <section class="sp-support-section" aria-labelledby="sp-support-behind-title">
      <h2 id="sp-support-behind-title">{e(tr["behindTitle"])}</h2>
      <div class="sp-support-cards">{cards}</div>
    </section>

    <section class="sp-support-section sp-support-ways" id="colaborar" aria-labelledby="sp-support-ways-title">
      <div class="sp-support-ways-head">
        <h2 id="sp-support-ways-title">{e(tr["waysTitle"])}</h2>
        {"".join(f"<p>{e(p)}</p>" for p in tr["ways"])}
      </div>
      <div class="sp-support-options">{"".join(options)}</div>
      <p class="sp-support-promise">{icon("heart")}<span>{e(tr["promise"])}</span></p>
    </section>

    <section class="sp-support-free" id="apoyar-gratis" aria-labelledby="sp-support-free-title">
      <p class="sp-support-kicker">{e(tr["freeKicker"])}</p>
      <h2 id="sp-support-free-title">{e(tr["freeTitle"])} <span aria-hidden="true">❤️</span></h2>
      <div class="sp-support-free-grid">
        <div class="sp-support-free-text">{"".join(f"<p>{e(p)}</p>" for p in tr["free"])}</div>
        <ul class="sp-support-free-list" aria-label="{e(tr["freeListLabel"])}">{"".join(chips)}</ul>
      </div>
      <p class="sp-support-free-note">{e(tr["freeNote"])}</p>
      <div class="sp-support-thanks">
        <p>{e(tr["thanks"])}</p>
        <p class="sp-support-sign">{e(tr["sign"])}</p>
      </div>
    </section>
  </main>

  <script src="/js/i18n.js"></script>
  <script src="/js/site.js"></script>
</body>
</html>
"""


def main() -> None:
    support = json.loads((ROOT / "database" / "community.json").read_text(encoding="utf-8")).get("support") or {}
    for lang in LANGS:
        target = ROOT / page_path(lang).lstrip("/") / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(vestir(localizar_enlaces(render(lang, support), lang), lang, '/support/'), encoding="utf-8", newline="\n")
        print("escrito", target.relative_to(ROOT).as_posix())


if __name__ == "__main__":
    main()
