import { Fragment, useMemo, type CSSProperties, type RefObject } from 'react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { parseLocalDate, type TimelinePhaseGroup, type TimelineScale, type TimelineTree } from '@/lib/timeline';
import type { GanttTask } from '@/types/project';
import { cn } from '@/lib/utils';
import { TimelineRow, TIMELINE_LEFT_COLUMN } from './TimelineRow';
import { TimelineRowActions } from './TimelineRowActions';
import { TodayMarker } from './TodayMarker';
import { STATUS_META } from './status';
import { parseAttachmentUrls, attachmentFileName } from '@/lib/attachmentFiles';

export interface TimelineRowActionHandlers {
  canEdit: boolean;
  canRequestEdit: boolean;
  onEditTask: (task: GanttTask) => void;
  onRequestEdit: (task: GanttTask) => void;
  onRequestDeleteTask: (task: GanttTask) => void;
  onAddSubtask: (task: GanttTask) => void;
  onDeleteTask: (task: GanttTask) => void;
  onAddTaskToPhase: (phase: string) => void;
  onDeletePhase: (phase: string) => void;
  isRequestPending: (taskId: string) => boolean;
}

interface TimelineGridProps {
  tree: TimelineTree;
  scale: TimelineScale;
  todayOffset: number | null;
  collapsedPhases: Set<string>;
  collapsedTasks: Set<string>;
  showDetail: boolean;
  isFullscreen?: boolean;
  scrollRef: RefObject<HTMLDivElement>;
  onTogglePhase: (phase: string) => void;
  onToggleTask: (taskId: string) => void;
  onOpenTask: (task: GanttTask) => void;
  actions: TimelineRowActionHandlers;
}

function dateLabel(value: string): string {
  const date = parseLocalDate(value);
  return date ? format(date, 'd MMM yyyy', { locale: localeId }) : '—';
}

function deliverableLabel(task: GanttTask): string {
  return parseAttachmentUrls(task.deliverable_result).map(attachmentFileName).join(', ');
}

function detailLine(task: GanttTask) {
  const rest = [
    task.monev ? `Monev: ${task.monev}` : '',
    task.problem ? `Kendala: ${task.problem}` : '',
    deliverableLabel(task) ? `Deliverable: ${deliverableLabel(task)}` : '',
  ].filter(Boolean);
  if (!task.pic && !rest.length) return undefined;
  return (
    <>
      {task.pic && (
        <>
          <span><strong className="font-semibold text-foreground">PIC:</strong> <strong className="font-semibold text-foreground">{task.pic}</strong></span>
          {rest.length > 0 && ' · '}
        </>
      )}
      {rest.join(' · ')}
    </>
  );
}

function taskTooltip(task: GanttTask) {
  const status = STATUS_META[task.status];
  return (
    <div className="space-y-1">
      <p className="text-sm font-semibold">{task.name}</p>
      <p className="text-xs text-muted-foreground">
        {dateLabel(task.start_date)} – {dateLabel(task.end_date)}
      </p>
      <p className="text-xs">
        {task.progress}% · {status.label}
        {task.pic ? ` · PIC: ${task.pic}` : ''}
      </p>
      {task.monev && <p className="text-xs text-muted-foreground">Monev: {task.monev}</p>}
      {task.deliverable_result && (
        <p className="text-xs text-muted-foreground">Deliverable: {deliverableLabel(task)}</p>
      )}
      {task.problem && <p className="text-xs text-destructive">Kendala: {task.problem}</p>}
    </div>
  );
}

function phaseActions(group: TimelinePhaseGroup, actions: TimelineRowActionHandlers) {
  if (!actions.canEdit) return null;
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      <Button
        variant="ghost"
        size="icon"
        className="h-6 w-6 text-muted-foreground"
        aria-label={`Tambah task ke fase ${group.phase}`}
        onClick={() => actions.onAddTaskToPhase(group.phase)}
      >
        <Plus className="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-6 w-6 text-muted-foreground hover:text-destructive"
        aria-label={`Hapus fase ${group.phase}`}
        onClick={() => actions.onDeletePhase(group.phase)}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </span>
  );
}

export function TimelineGrid({
  tree,
  scale,
  todayOffset,
  collapsedPhases,
  collapsedTasks,
  showDetail,
  isFullscreen = false,
  scrollRef,
  onTogglePhase,
  onToggleTask,
  onOpenTask,
  actions,
}: TimelineGridProps) {
  const gridStyle = useMemo<CSSProperties>(() => {
    // Same line style as the daily/weekly views, but with hard stops so the
    // varying month-chunk widths never interpolate into soft gradient bands.
    const line = 'hsl(var(--border) / 0.55)';

    if (scale.mode === 'month') {
      // Month chunks vary in length (7-10 days), so draw lines at chunk edges.
      let x = 0;
      const stops: string[] = ['transparent 0px'];
      for (const tick of scale.ticks) {
        x += tick.width;
        if (x < scale.width) {
          stops.push(
            `transparent ${x}px`,
            `${line} ${x}px`,
            `${line} ${x + 1}px`,
            `transparent ${x + 1}px`,
          );
        }
      }
      return { backgroundImage: `linear-gradient(to right, ${stops.join(', ')})` };
    }

    // Week columns are whole weeks (range is snapped), so an even repeat is exact.
    const lineWidth = scale.mode === 'week' ? 7 * scale.dayWidth : scale.dayWidth;
    return {
      backgroundImage: `repeating-linear-gradient(to right, ${line} 0px, ${line} 1px, transparent 1px, transparent ${lineWidth}px)`,
    };
  }, [scale]);

  const hasTicks = scale.ticks.length > 0;
  const headerHeight = hasTicks ? 60 : 50;
  const topRowHeight = hasTicks ? 30 : 50;
  const hasRows = tree.phases.length > 0 || tree.ungrouped.length > 0;

  return (
    <div
      ref={scrollRef}
      role="region"
      aria-label="Timeline tugas proyek"
      className={cn(
        'overflow-auto overscroll-x-contain rounded-2xl border border-border/70 bg-card [scrollbar-width:thin]',
        isFullscreen ? 'max-h-[calc(100vh-13rem)]' : 'max-h-[70vh]',
      )}
    >
      <div className="min-w-max">
        <div className="sticky top-0 z-30 border-b border-border bg-card" style={{ height: headerHeight }}>
          <div className="flex">
            <div
              className={cn(
                'sticky left-0 z-40 flex flex-col justify-center gap-0.5 border-r border-border bg-card px-3 py-1.5',
                TIMELINE_LEFT_COLUMN,
              )}
            >
              <span className="text-[11px] font-semibold text-foreground">Tugas / Fase</span>
              {showDetail && (
                <span className="text-[10px] text-muted-foreground">PIC · Monev · Kendala</span>
              )}
            </div>
            <div className="relative" style={{ width: scale.width }}>
              <div
                className={cn('flex', hasTicks && 'border-b border-border/60')}
                style={{ height: topRowHeight }}
              >
                {scale.columns.map((column) => (
                  <div
                    key={column.key}
                    className="flex flex-col items-center justify-center overflow-hidden border-r border-border/60 bg-primary/10 px-1 text-center"
                    style={{ width: column.width }}
                    title={column.subLabel ? `${column.label} (${column.subLabel})` : column.label}
                  >
                    <span
                      className={cn(
                        'truncate font-semibold text-foreground',
                        hasTicks ? 'text-[10px]' : 'text-[11px]',
                      )}
                    >
                      {column.label}
                    </span>
                    {column.subLabel && (
                      <span className="truncate text-[9px] font-normal text-muted-foreground">
                        {column.subLabel}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {hasTicks && (
                <div className="flex" style={{ height: 30 }}>
                  {scale.ticks.map((tick) => (
                    <div
                      key={tick.key}
                      className="flex flex-col items-center justify-center overflow-hidden border-r border-border/40 px-0.5 text-center"
                      style={{ width: tick.width }}
                      title={tick.subLabel ? `${tick.label} (${tick.subLabel})` : tick.label}
                    >
                      {tick.subLabel ? (
                        <>
                          <span className="text-[10px] font-medium leading-tight text-foreground">
                            {tick.label}
                          </span>
                          <span className="truncate text-[8px] leading-tight text-muted-foreground">
                            ({tick.subLabel})
                          </span>
                        </>
                      ) : (
                        <span className="text-[9px] text-muted-foreground">{tick.shortLabel}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {todayOffset !== null && <TodayMarker offset={todayOffset} variant="header" />}
            </div>
          </div>
        </div>

        {!hasRows ? (
          <div className="flex items-center justify-center px-4 py-10 text-sm text-muted-foreground">
            Belum ada tugas yang ditambahkan
          </div>
        ) : (
          <>
            {tree.phases.map((group) => {
              const collapsed = collapsedPhases.has(group.phase);
              return (
                <Fragment key={`phase-${group.phase}`}>
                  <TimelineRow
                    kind="phase"
                    label={group.phase}
                    progress={group.progress}
                    startDate={group.startDate ?? undefined}
                    endDate={group.endDate ?? undefined}
                    scale={scale}
                    color={group.color}
                    todayOffset={todayOffset}
                    gridStyle={gridStyle}
                    collapsed={collapsed}
                    taskCount={group.taskCount}
                    actions={phaseActions(group, actions)}
                    onToggle={() => onTogglePhase(group.phase)}
                  />
                  {!collapsed &&
                    group.rows.map(({ task, subtasks }) => {
                      const taskCollapsed = collapsedTasks.has(task.id);
                      return (
                        <Fragment key={task.id}>
                          <TimelineRow
                            kind="task"
                            label={task.name}
                            wbs={task.wbs_number}
                            progress={task.progress}
                            status={task.status}
                            startDate={task.start_date}
                            endDate={task.end_date}
                            scale={scale}
                            color={group.color}
                            todayOffset={todayOffset}                            gridStyle={gridStyle}
                            collapsed={taskCollapsed}
                            hasSubtasks={subtasks.length > 0}
                            tooltip={taskTooltip(task)}
                            detail={showDetail ? detailLine(task) : undefined}
                            onToggle={() => onToggleTask(task.id)}
                            onSelect={() => onOpenTask(task)}
                            actions={
                              <TimelineRowActions
                                label={task.name}
                                canEdit={actions.canEdit}
                                canRequestEdit={actions.canRequestEdit}
                                canAddSubtask
                                onEdit={() => actions.onEditTask(task)}
                                onRequestEdit={() => actions.onRequestEdit(task)}
                                onRequestDelete={() => actions.onRequestDeleteTask(task)}
                                pendingRequest={actions.isRequestPending(task.id)}
                                onAddSubtask={() => actions.onAddSubtask(task)}
                                onDelete={() => actions.onDeleteTask(task)}
                              />
                            }
                          />
                          {!taskCollapsed &&
                            subtasks.map((subtask) => (
                              <TimelineRow
                                key={subtask.id}
                                kind="subtask"
                                label={subtask.name}
                                wbs={subtask.wbs_number}
                                progress={subtask.progress}
                                status={subtask.status}
                                startDate={subtask.start_date}
                                endDate={subtask.end_date}
                                scale={scale}
                                color={group.color}
                                todayOffset={todayOffset}
                                gridStyle={gridStyle}
                                tooltip={taskTooltip(subtask)}
                                detail={showDetail ? detailLine(subtask) : undefined}
                                onSelect={() => onOpenTask(subtask)}
                                actions={
                                  <TimelineRowActions
                                    label={subtask.name}
                                    canEdit={actions.canEdit}
                                    canRequestEdit={actions.canRequestEdit}
                                    canAddSubtask={false}
                                    onEdit={() => actions.onEditTask(subtask)}
                                    onRequestEdit={() => actions.onRequestEdit(subtask)}
                                    onRequestDelete={() => actions.onRequestDeleteTask(subtask)}
                                    pendingRequest={actions.isRequestPending(subtask.id)}
                                    onAddSubtask={() => undefined}
                                    onDelete={() => actions.onDeleteTask(subtask)}
                                  />
                                }
                              />
                            ))}
                        </Fragment>
                      );
                    })}
                </Fragment>
              );
            })}

            {tree.ungrouped.map(({ task, subtasks }) => {
              const taskCollapsed = collapsedTasks.has(task.id);
              return (
                <Fragment key={`ungrouped-${task.id}`}>
                  <TimelineRow
                    kind="task"
                    label={task.name}
                    wbs={task.wbs_number}
                    progress={task.progress}
                    status={task.status}
                    startDate={task.start_date}
                    endDate={task.end_date}
                    scale={scale}
                    color={tree.phases[0]?.color}
                    todayOffset={todayOffset}
                    gridStyle={gridStyle}
                    collapsed={taskCollapsed}
                    hasSubtasks={subtasks.length > 0}
                    tooltip={taskTooltip(task)}
                    detail={showDetail ? detailLine(task) : undefined}
                    onToggle={() => onToggleTask(task.id)}
                    onSelect={() => onOpenTask(task)}
                    actions={
                      <TimelineRowActions
                        label={task.name}
                        canEdit={actions.canEdit}
                        canRequestEdit={actions.canRequestEdit}
                        canAddSubtask
                        onEdit={() => actions.onEditTask(task)}
                        onRequestEdit={() => actions.onRequestEdit(task)}
                        onRequestDelete={() => actions.onRequestDeleteTask(task)}
                        pendingRequest={actions.isRequestPending(task.id)}
                        onAddSubtask={() => actions.onAddSubtask(task)}
                        onDelete={() => actions.onDeleteTask(task)}
                      />
                    }
                  />
                  {!taskCollapsed &&
                    subtasks.map((subtask) => (
                      <TimelineRow
                        key={subtask.id}
                        kind="subtask"
                        label={subtask.name}
                        wbs={subtask.wbs_number}
                        progress={subtask.progress}
                        status={subtask.status}
                        startDate={subtask.start_date}
                        endDate={subtask.end_date}
                        scale={scale}
                        todayOffset={todayOffset}
                        gridStyle={gridStyle}
                        tooltip={taskTooltip(subtask)}
                        detail={showDetail ? detailLine(subtask) : undefined}
                        onSelect={() => onOpenTask(subtask)}
                        actions={
                          <TimelineRowActions
                            label={subtask.name}
                            canEdit={actions.canEdit}
                            canRequestEdit={actions.canRequestEdit}
                            canAddSubtask={false}
                            onEdit={() => actions.onEditTask(subtask)}
                            onRequestEdit={() => actions.onRequestEdit(subtask)}
                            onRequestDelete={() => actions.onRequestDeleteTask(subtask)}
                            pendingRequest={actions.isRequestPending(subtask.id)}
                            onAddSubtask={() => undefined}
                            onDelete={() => actions.onDeleteTask(subtask)}
                          />
                        }
                      />
                    ))}
                </Fragment>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
