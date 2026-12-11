import type { ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { getBarGeometry, type PhaseColorToken, type TimelineScale } from '@/lib/timeline';
import { cn } from '@/lib/utils';

interface TimelineBarProps {
  startDate: string;
  endDate: string;
  label: string;
  progress?: number;
  color: PhaseColorToken;
  scale: TimelineScale;
  variant?: 'task' | 'phase';
  tooltip?: ReactNode;
  onSelect?: () => void;
}

export function TimelineBar({
  startDate,
  endDate,
  label,
  progress = 0,
  color,
  scale,
  variant = 'task',
  tooltip,
  onSelect,
}: TimelineBarProps) {
  const geometry = getBarGeometry({ start_date: startDate, end_date: endDate }, scale);
  if (!geometry) return null;

  const isPhase = variant === 'phase';
  const safeProgress = Math.min(100, Math.max(0, progress));
  // Month view shrinks a single day to a few pixels; keep every task clickable.
  const minWidth = isPhase ? 8 : 10;
  const width = Math.max(geometry.width, minWidth);

  const bar = (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`${label}, progress ${safeProgress}%`}
      className={cn(
        'group/bar absolute flex items-center overflow-hidden rounded-full border text-left transition-shadow',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
        color.soft,
        color.border,
        isPhase ? 'top-1/2 h-2 -translate-y-1/2' : 'top-1/2 h-7 -translate-y-1/2 shadow-sm hover:shadow',
        geometry.clippedStart && 'rounded-l-none border-l-0',
        geometry.clippedEnd && 'rounded-r-none border-r-0',
      )}
      style={{ left: geometry.left, width }}
    >
      <span
        className={cn('pointer-events-none absolute inset-y-0 left-0 rounded-full', color.bar, 'opacity-30')}
        style={{ width: `${safeProgress}%` }}
        aria-hidden="true"
      />
      {!isPhase && geometry.width >= 96 && (
        <span className="relative truncate px-2 text-[11px] font-medium text-foreground">{label}</span>
      )}
    </button>
  );

  if (!tooltip) return bar;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{bar}</TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs">{tooltip}</TooltipContent>
    </Tooltip>
  );
}
