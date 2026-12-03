/** Missing material has no viewing prerequisite; existing material still does. */
export function isEvaluationContentReady(
  contentUrl: string | null | undefined,
  contentViewedCompletely: boolean | null | undefined,
): boolean {
  return !contentUrl?.trim() || contentViewedCompletely === true;
}