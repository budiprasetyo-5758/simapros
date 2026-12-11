import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface MilestoneMarkerProps {
  offset: number;
  label: string;
  dateLabel: string;
}

/**
 * Milestone markers need a milestone flag that `gantt_tasks` does not have yet,
 * so this stays unrendered until the schema gains one. See the timeline report.
 */
export function MilestoneMarker({ offset, label, dateLabel }: MilestoneMarkerProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`Milestone ${label}, ${dateLabel}`}
          className="absolute top-1/2 z-20 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[2px] border border-chart-4 bg-chart-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ left: offset }}
        />
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{dateLabel}</p>
      </TooltipContent>
    </Tooltip>
  );
}
