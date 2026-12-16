import { useMemo } from 'react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  buildWbsTree,
  computeProjectSummary,
  isTaskOverdue,
  parseLocalDate,
  type TimelineTree,
} from '@/lib/timeline';
import type { GanttTask } from '@/types/project';
import { useTimelineState } from '@/hooks/useTimelineState';
import { cn } from '@/lib/utils';
import { TimelineHeaderStats } from './TimelineHeaderStats';
import { TimelineViewToggle } from './TimelineViewToggle';
import { TimelineGrid, type TimelineRowActionHandlers } from './TimelineGrid';
import { TimelineEditTable } from './TimelineEditTable';
import { TimelineLegend } from './TimelineLegend';

interface TaskTimelineProps {
  tasks: GanttTask[];
  projectStartDate: string;
  projectEndDate: string;
  canEdit: boolean;
  canRequestEdit: boolean;
  editMode: boolean;
  showDetail: boolean;
  editedTasks: Record<string, Partial<GanttTask>>;
  isFullscreen?: boolean;
  onFieldChange: (taskId: string, field: keyof GanttTask, value: string | number) => void;
  onOpenTask: (task: GanttTask) => void;
  onRequestEdit: (task: GanttTask) => void;
  onRequestDeleteTask: (task: GanttTask) => void;
  isRequestPending: (taskId: string) => boolean;
  onDeleteTask: (task: GanttTask) => void;
  onAddTaskToPhase: (phase: string) => void;
  onAddSubtask: (task: GanttTask) => void;
  onDeletePhase: (phase: string) => void;
}

function formatPeriod(start: string, end: string): string {
  const from = parseLocalDate(start);
  const to = parseLocalDate(end);
  if (!from || !to) return 'Belum ditentukan';
  return `${format(from, 'd MMM yyyy', { locale: localeId })} – ${format(to, 'd MMM yyyy', { locale: localeId })}`;
}

export function TaskTimeline({
  tasks,
  projectStartDate,
  projectEndDate,
  canEdit,
  canRequestEdit,
  editMode,
  showDetail,
  editedTasks,
  isFullscreen = false,
  onFieldChange,
  onOpenTask,
  onRequestEdit,
  onRequestDeleteTask,
  isRequestPending,
  onDeleteTask,
  onAddTaskToPhase,
  onAddSubtask,
  onDeletePhase,
}: TaskTimelineProps) {
  const tree: TimelineTree = useMemo(() => buildWbsTree(tasks), [tasks]);
  const summary = useMemo(() => computeProjectSummary(tasks), [tasks]);
  const overdueTasks = useMemo(
    () =>
      tasks
        .filter((task) => isTaskOverdue(task))
        .sort((a, b) => (a.end_date || '').localeCompare(b.end_date || '')),
    [tasks],
  );
  const state = useTimelineState({ projectStartDate, projectEndDate, tasks });
  const allPhases = tree.phases.map((group) => group.phase);
  const allCollapsed = allPhases.length > 0 && allPhases.every((phase) => state.collapsedPhases.has(phase));

  const actions: TimelineRowActionHandlers = {
    canEdit,
    canRequestEdit,
    onEditTask: onOpenTask,
    onRequestEdit,
    onRequestDeleteTask,
    isRequestPending,
    onAddSubtask,
    onDeleteTask,
    onAddTaskToPhase,
    onDeletePhase,
  };

  return (
    <TooltipProvider delayDuration={150}>
      <div className={cn('flex flex-col gap-3 p-3 sm:p-4', isFullscreen && 'min-h-0 flex-1')}>
        <TimelineHeaderStats
          summary={summary}
          periodLabel={formatPeriod(projectStartDate, projectEndDate)}
          overdueTasks={overdueTasks}
          onOpenTask={onOpenTask}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <TimelineViewToggle
            value={state.viewMode}
            onChange={state.setViewMode}
            onScrollPrev={() => state.scrollByPage(-1)}
            onScrollNext={() => state.scrollByPage(1)}
            onToday={state.scrollToToday}
            todayInRange={state.todayInRange}
          />
          {allPhases.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 text-xs"
              onClick={() => state.toggleAll(allPhases)}
            >
              {allCollapsed ? (
                <>
                  <ChevronsUpDown className="h-3.5 w-3.5" />
                  Buka semua
                </>
              ) : (
                <>
                  <ChevronsDownUp className="h-3.5 w-3.5" />
                  Tutup semua
                </>
              )}
            </Button>
          )}
        </div>

        {tasks.length === 0 ? null : editMode ? (
          <TimelineEditTable tree={tree} editedTasks={editedTasks} onFieldChange={onFieldChange} />
        ) : (
          <TimelineGrid
            tree={tree}
            scale={state.scale}
            todayOffset={state.todayOffset}
            collapsedPhases={state.collapsedPhases}
            collapsedTasks={state.collapsedTasks}
            showDetail={showDetail}
            isFullscreen={isFullscreen}
            scrollRef={state.scrollRef}
            onTogglePhase={state.togglePhase}
            onToggleTask={state.toggleTask}
            onOpenTask={onOpenTask}
            actions={actions}
          />
        )}

        <TimelineLegend />
      </div>
    </TooltipProvider>
  );
}
