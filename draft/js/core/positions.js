/** A positions have full performance. Non-A retains the prototype's no-penalty policy. */
export function isNaturalPosition(player, position) {
  if (!player || !position) return false;
  return (player.naturalPositions || [player.primaryPosition]).includes(position.toUpperCase());
}
export function getPositionFit(player, position) {
  if (player?.editionSet && position && !isNaturalPosition(player, position)) {
    const compatible = isCompatiblePosition(player, position);
    return {natural:false, performanceMultiplier:compatible ? 0.98 : 0.94, chemistryMultiplier:compatible ? 0.95 : 0.85};
  }
  return { natural: isNaturalPosition(player, position), performanceMultiplier: 1, chemistryMultiplier: 1 };
}

export function isCompatiblePosition(player, position) {
  return isNaturalPosition(player, position) ||
    !!(player?.editionSet && position && player.secondaryPositions?.includes(position.toUpperCase()));
}
