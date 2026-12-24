/**
 * «Penales»: estadística propia de Shootout Cup. Se calcula al vuelo a partir de los atributos reales del jugador;
 * no se guarda ni toca la base de datos.
 *
 *   Penales = Balón parado + 25 % de lo que la Finalización supere al Balón parado (contando desde 70, tope +6)
 *
 * La finalización sólo puede sumar: si es igual, peor o no llega a 70, el Balón parado queda entero. El premio se achica
 * cuanto mejor es el ejecutante, así un especialista nunca queda detrás de un goleador sólo por no serlo, y el resultado
 * nunca supera al mejor de los dos atributos. El puesto del jugador no interviene.
 */
export const PENALTY = Object.freeze({ share: 0.25, floor: 70, maxBonus: 6 });

export function finishingBonus(st) {
  const pk = st?.pk ?? 70, fin = st?.fin ?? 70;
  return Math.min(PENALTY.maxBonus, PENALTY.share * Math.max(0, fin - Math.max(pk, PENALTY.floor)));
}

/** Valor entero, el mismo que se muestra en las fichas y que usan la física, la selección automática y las simulaciones. */
export function penaltyRating(player) {
  const st = player?.st;
  return Math.round((st?.pk ?? 70) + finishingBonus(st));
}
