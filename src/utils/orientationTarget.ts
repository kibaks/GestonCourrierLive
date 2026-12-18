export type OrientationTargets = { targets: { id: string }[]; expectedTargetId?: string | null };
/** Destinataire présélectionné : celui attendu par le circuit, sinon l'unique choix possible. */
export function defaultOrientationTarget(options: OrientationTargets): string {
  const { targets, expectedTargetId } = options;
  if (expectedTargetId && targets.some(person => person.id === expectedTargetId)) return expectedTargetId;
  return targets.length === 1 ? targets[0].id : '';
}
