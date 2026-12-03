/** Missing material has no viewing prerequisite; existing material still does. */
export function isEvaluationContentReady(
  contentUrl: string | null | undefined,
  contentViewedCompletely: boolean | null | undefined,
): boolean {
  return !contentUrl?.trim() || contentViewedCompletely === true;
}

/** Display-only content progress; this never marks the training as passed. */
export function getContentProgress(contentUrl: string | null | undefined, savedProgress: number): number {
  return contentUrl?.trim() ? savedProgress : 100;
}