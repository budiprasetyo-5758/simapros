export const IN_PROGRESS_PERCENT = 50;

export function getStartingTaskProgress(previousStatus: string, nextStatus: string | undefined) {
  return previousStatus === 'not_started' && nextStatus === 'in_progress'
    ? IN_PROGRESS_PERCENT
    : undefined;
}
