import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { TimelineTree } from '@/lib/timeline';
import type { GanttTask, TaskStatus } from '@/types/project';
import { STATUS_META } from './status';

interface TimelineEditTableProps {
  tree: TimelineTree;
  editedTasks: Record<string, Partial<GanttTask>>;
  onFieldChange: (taskId: string, field: keyof GanttTask, value: string | number) => void;
}

const STATUSES: TaskStatus[] = ['not_started', 'in_progress', 'completed', 'pending'];

export function TimelineEditTable({ tree, editedTasks, onFieldChange }: TimelineEditTableProps) {
  const rows = [
    ...tree.phases.flatMap((group) => group.rows.flatMap((row) => [row.task, ...row.subtasks])),
    ...tree.ungrouped.flatMap((row) => [row.task, ...row.subtasks]),
  ];
  const valueOf = <K extends keyof GanttTask>(task: GanttTask, field: K): GanttTask[K] =>
    (editedTasks[task.id]?.[field] ?? task[field]) as GanttTask[K];

  return (
    <div className="max-h-[70vh] overflow-auto rounded-2xl border border-border/70 bg-card">
      <table className="w-full min-w-[720px] text-xs">
        <thead className="sticky top-0 z-10 bg-muted/80 text-left text-[11px] text-muted-foreground">
          <tr>
            <th className="w-16 px-2 py-2 font-medium">WBS</th>
            <th className="px-2 py-2 font-medium">Nama tugas</th>
            <th className="w-36 px-2 py-2 font-medium">Mulai</th>
            <th className="w-36 px-2 py-2 font-medium">Selesai</th>
            <th className="w-20 px-2 py-2 font-medium">Progress</th>
            <th className="w-36 px-2 py-2 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((task) => (
            <tr key={task.id} className="border-t border-border/50">
              <td className="px-2 py-1 text-[10px] text-muted-foreground">{task.wbs_number || '—'}</td>
              <td className="px-2 py-1">
                <Input
                  aria-label={`Nama tugas ${task.name}`}
                  className="h-7 text-xs"
                  value={String(valueOf(task, 'name') ?? '')}
                  onChange={(event) => onFieldChange(task.id, 'name', event.target.value)}
                />
              </td>
              <td className="px-2 py-1">
                <Input
                  aria-label={`Tanggal mulai ${task.name}`}
                  type="date"
                  className="h-7 text-xs"
                  value={String(valueOf(task, 'start_date') ?? '')}
                  onChange={(event) => onFieldChange(task.id, 'start_date', event.target.value)}
                />
              </td>
              <td className="px-2 py-1">
                <Input
                  aria-label={`Tanggal selesai ${task.name}`}
                  type="date"
                  className="h-7 text-xs"
                  value={String(valueOf(task, 'end_date') ?? '')}
                  onChange={(event) => onFieldChange(task.id, 'end_date', event.target.value)}
                />
              </td>
              <td className="px-2 py-1">
                <Input
                  aria-label={`Progress ${task.name}`}
                  type="number"
                  min={0}
                  max={100}
                  className="h-7 text-xs"
                  value={Number(valueOf(task, 'progress') ?? 0)}
                  onChange={(event) => onFieldChange(task.id, 'progress', Number(event.target.value))}
                />
              </td>
              <td className="px-2 py-1">
                <Select
                  value={String(valueOf(task, 'status') ?? 'not_started')}
                  onValueChange={(value) => onFieldChange(task.id, 'status', value)}
                >
                  <SelectTrigger className="h-7 text-xs" aria-label={`Status ${task.name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>
                        {STATUS_META[status].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
