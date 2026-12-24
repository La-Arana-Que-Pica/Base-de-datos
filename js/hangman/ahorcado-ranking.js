/**
 * Ahorcado Futbolero — cliente del ranking mundial (Individual competitivo).
 *
 * Todo el juego competitivo ocurre en el servidor (supabase/ahorcado-ranking.sql):
 * el servidor sortea las diez respuestas, recibe sólo letras, calcula errores y
 * puntos y liquida totales y serie mensual. El navegador nunca envía puntajes.
 *
 * Desactivado hasta que el esquema esté aprobado y desplegado: con enabled=false
 * el juego no hace ninguna solicitud y todas las partidas son de práctica.
 * Las pruebas aisladas lo activan con window.LAQP_HANGMAN_RANKING_CONFIG.
 */
(function () {
  'use strict';
  const DEFAULTS = { enabled: false };
  const config = Object.assign({}, DEFAULTS, window.LAQP_HANGMAN_RANKING_CONFIG || {});

  function client() {
    return window.LAQP_SUPABASE || (window.LAQPCreateSupabaseClient && window.LAQPCreateSupabaseClient()) || null;
  }

  async function call(name, args) {
    const supabase = client();
    if (!supabase) throw Object.assign(new Error('Sin cliente'), { fatal: false });
    const { data, error } = await supabase.rpc(name, args || {});
    if (error) {
      // Errores de regla (partida ajena, caducada, revisión vieja) no se reintentan.
      const fatal = /^P0001$|^42501$|^22023$/.test(String(error.code || ''));
      throw Object.assign(new Error(error.message || 'RPC'), { fatal, code: error.code });
    }
    return data;
  }

  function profileRow(row) {
    return { user_id: row.user_id, position: row.position, name: row.display_name || row.username || '—', avatar: /^https:\/\/|^\/assets\/avatars\//.test(row.avatar_url || '') ? row.avatar_url : '', points: row.points, best: row.best };
  }

  window.LAQPHangmanRanking = Object.freeze({
    enabled: config.enabled === true,
    start: (level, hardcore) => call('laqp_hangman_start', { p_level: level, p_hardcore: Boolean(hardcore) }),
    active: () => call('laqp_hangman_active'),
    guess: (match, revision, letter) => call('laqp_hangman_guess', { p_match: match, p_revision: revision, p_letter: letter }),
    next: (match, revision) => call('laqp_hangman_next', { p_match: match, p_revision: revision }),
    abandon: match => call('laqp_hangman_abandon', { p_match: match }),
    async leaderboard(after) {
      const data = await call('laqp_hangman_leaderboard', after ? { p_after_points: after.points, p_after_best: after.best, p_after_user: after.user_id } : {});
      return { rows: (data.rows || []).map(profileRow), next: data.next || null };
    },
    async me() {
      const data = await call('laqp_hangman_me');
      if (!data) return null;
      return Object.assign(profileRow(data), { matches: data.matches, rounds: data.rounds, solved: data.solved, months: data.months || [] });
    },
  });
}());
