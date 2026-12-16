import { memo, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { parseLocalDate, PHASE_COLOR_TOKENS, type PhaseColorToken, type TimelineScale } from '@/lib/timeline';
import type { TaskStatus } from '@/types/project';
import { cn } from '@/lib/utils';
import { TimelineBar } from './TimelineBar';
import { TodayMarker } from './TodayMarker';
import { STATUS_META } from './status';

export const TIMELINE_LEFT_COLUMN = 'w-56 shrink-0 md:w-72 lg:w-80';

interface TimelineRowProps {
  kind: 'phase' | 'task' | 'subtask';
  label: string;
  wbs?: string;
  progress?: number;
  status?: TaskStatus;
  startDate?: string;
  endDate?: string;
  scale: TimelineScale;
  color?: PhaseColorToken;
  todayOffset: number | null;
  gridStyle: CSSProperties;
  collapsed?: boolean;
  tooltip?: ReactNode;
  detail?: ReactNode;
  actions?: ReactNode;
  taskCount?: number;
  hasSubtasks?: boolean;
  onToggle?: () => void;
  onSelect?: () => void;
}

function formatShortDate(value?: string): string {
  const date = parseLocalDate(value);
  return date ? format(date, 'd MMM', { locale: localeId }) : '—';
}

export const TimelineRow = memo(function TimelineRow({
  kind,
  label,
  wbs,
  progress = 0,
  status,
  startDate,
  endDate,
  scale,
  color = PHASE_COLOR_TOKENS[0],
  todayOffset,
  gridStyle,
  collapsed = false,
  tooltip,
  detail,
  actions,
  taskCount,
  hasSubtasks = false,
  onToggle,
  onSelect,
}: TimelineRowProps) {
  const isPhase = kind === 'phase';
  const isSubtask = kind === 'subtask';
  const rowHeight = isPhase ? 'h-10' : 'h-11';
  const statusMeta = status ? STATUS_META[status] : null;
  // Tooltip mengikuti kursor dan selalu muncul di sebelah kanan kursor.
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  const row = (
    <div
      className={cn(
        'group/row flex border-b border-border/60',
        isPhase ? 'bg-muted' : 'bg-card',
        !isPhase && 'hover:bg-muted/40',
      )}
      onMouseMove={!isPhase && tooltip ? (event) => setCursor({ x: event.clientX, y: event.clientY }) : undefined}
      onMouseLeave={!isPhase && tooltip ? () => setCursor(null) : undefined}
    >
      <div
        className={cn(
          'sticky left-0 z-20 flex items-center gap-1.5 border-r border-border/70 px-2',
          isPhase ? 'bg-muted' : 'bg-card',
          TIMELINE_LEFT_COLUMN,
          rowHeight,
          isSubtask && 'pl-6',
        )}
      >
        {isPhase ? (
          <>
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={!collapsed}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {collapsed ? (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className={cn('h-2 w-2 shrink-0 rounded-full', color.dot)} aria-hidden="true" />
              <span className="truncate text-xs font-semibold text-foreground">{label}</span>
              <span className="ml-auto shrink-0 text-[10px] font-medium text-muted-foreground">
                {taskCount ?? 0} tugas · {progress}%
              </span>
            </button>
            {actions}
          </>
        ) : (
          <>
            {hasSubtasks ? (
              <button
                type="button"
                onClick={onToggle}
                aria-expanded={!collapsed}
                aria-label={`${collapsed ? 'Tampilkan' : 'Sembunyikan'} subtask ${label}`}
                className="shrink-0 rounded-md p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {collapsed ? (
                  <ChevronRight className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            ) : (
              <span className="w-4 shrink-0" aria-hidden="true" />
            )}
            <button
              type="button"
              onClick={onSelect}
              className="min-w-0 flex-1 rounded-md py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                {wbs && (
                  <span className="shrink-0 rounded bg-muted px-1 py-px text-[10px] font-medium text-muted-foreground">
                    {wbs}
                  </span>
                )}
                <span className="truncate text-xs font-medium text-foreground">{label}</span>
              </span>
              <span className="flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground">
                <span className="truncate">
                  {formatShortDate(startDate)} – {formatShortDate(endDate)}
                </span>
                {statusMeta && (
                  <span className="shrink-0">{statusMeta.label}</span>
                )}
              </span>
              {detail && (
                <span className="block truncate text-[10px] text-muted-foreground">{detail}</span>
              )}
            </button>
            <span className="shrink-0 text-[10px] font-semibold tabular-nums text-foreground">{progress}%</span>
            {actions}
          </>
        )}
      </div>

      <div
        className={cn('relative shrink-0', rowHeight)}
        style={{ width: scale.width, ...gridStyle }}
      >
        {isPhase && startDate && endDate && (
          <TimelineBar
            startDate={startDate ?? ''}
            endDate={endDate ?? ''}
            label={`Fase ${label}`}
            progress={progress}
            color={color}
            scale={scale}
            variant="phase"
            onSelect={onToggle}
          />
        )}
        {!isPhase && startDate && endDate && (
          <TimelineBar
            startDate={startDate}
            endDate={endDate}
            label={label}
            progress={progress}
            color={color}
            scale={scale}
            onSelect={onSelect}
          />
        )}
        {todayOffset !== null && <TodayMarker offset={todayOffset} />}
      </div>

      {!isPhase && tooltip && cursor && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 w-max max-w-xs rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
          style={{ left: cursor.x + 16, top: cursor.y + 12 }}
        >
          {tooltip}
        </div>
      )}
    </div>
  );

  return row;
});
