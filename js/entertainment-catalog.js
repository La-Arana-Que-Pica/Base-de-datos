/* Juegos de LAqP Arcade. Las tarjetas están escritas en games/index.html; acá vive lo que necesita «Continuar jugando».
   Los id no cambian: identifican visitas y partidas ya guardadas en el navegador.
   resumeKey: clave de localStorage donde el juego deja { active, label, href, updatedAt }. */
window.LAQP_ENTERTAINMENT = {
  items: [
    { id: 'tanda-final', name: 'Shootout Cup', href: '/games/shootout-cup/', image: '/img/entretenimiento/shootout-cup-640.webp', status: 'available' },
    { id: 'ahorcado-futbolero', name: 'Ahorcado Futbolero', href: '/games/hangman/', image: '/img/entretenimiento/ahorcado-futbolero-640.webp', status: 'available', resumeKey: 'laqp-ahorcado-resume-v1' },
    { id: 'laqp-draft', name: 'LAqP Draft', href: '/games/draft/', image: '/img/entretenimiento/laqp-draft-640.webp', status: 'available' },
    { id: 'rankings-tier-lists', name: 'Tier List', href: '/games/tier-list/', image: '/img/entretenimiento/tier-list-640.webp', status: 'available' },
    { id: 'ranking-juegos-futbol', name: 'Ranking de juegos de fútbol', href: '/games/football-games-ranking/', image: '/img/entretenimiento/ranking-juegos-futbol-640.webp', status: 'available' },
  ],
};
