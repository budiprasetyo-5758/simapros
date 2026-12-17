import { TASK_BAR_TOKENS } from '@/lib/timeline';
import { STATUS_META } from './status';
import type { TaskStatus } from '@/types/project';
import { cn } from '@/lib/utils';

const STATUSES: TaskStatus[] = ['not_started', 'in_progress', 'completed', 'pending'];

export function TimelineLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1 text-[11px] text-muted-foreground">
      <span className="font-medium text-foreground">Legenda:</span>
      {STATUSES.map((status) => (
        <span key={status} className="flex items-center gap-1.5">
          <span className={cn('h-2 w-2 rounded-full', STATUS_META[status].dot)} aria-hidden="true" />
          {STATUS_META[status].label}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className={cn('h-2 w-2 rounded-full', TASK_BAR_TOKENS.overdue.dot)} aria-hidden="true" />
        Terlambat
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-0.5 rounded bg-destructive" aria-hidden="true" />
        Hari ini
      </span>
    </div>
  );
}
