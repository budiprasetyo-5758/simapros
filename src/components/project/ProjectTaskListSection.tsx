import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { ChevronDown, ChevronRight, CornerDownRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AddPhaseDialog } from '@/components/project/AddPhaseDialog';
import { AddTaskDialog } from '@/components/project/AddTaskDialog';
import { AdminTaskEditDialog } from '@/components/project/AdminTaskEditDialog';
import { ConfirmChangeDialog } from '@/components/project/ConfirmChangeDialog';
import { useToast } from '@/hooks/use-toast';
import { GanttTask, Project, TaskStatus } from '@/types/project';

interface ProjectTaskListSectionProps {
  tasks: GanttTask[];
  loading: boolean;
  project: Project;
  isSuperAdmin: boolean;
  onAddTask: (task: Omit<GanttTask, 'id'>) => Promise<{ success: boolean }>;
  onUpdateTask: (taskId: string, updates: Partial<GanttTask>) => Promise<{ success: boolean }>;
  onDeleteTask: (taskId: string) => Promise<{ success: boolean }>;
}

const statusLabels: Record<TaskStatus, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
  pending: 'Pending',
};

const statusProgress: Record<TaskStatus, number> = {
  not_started: 0,
  in_progress: 50,
  completed: 100,
  pending: 0,
};

function ProgressControl({ task, progress, onSave }: {
  task: GanttTask;
  progress: number;
  onSave: (task: GanttTask, progress: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(progress));

  useEffect(() => setValue(String(progress)), [progress]);

  const save = (next: number) => {
    if (!Number.isInteger(next) || next < 0 || next > 100) return;
    setValue(String(next));
    onSave(task, next);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="secondary" size="sm" className="h-8 min-w-14" aria-label={`Progress ${task.name}: ${progress}%`}>
          {progress}%
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 space-y-3 p-3">
          <label className="block text-sm font-medium" htmlFor={`progress-${task.id}`}>Progress (%)</label>
          <Input
            id={`progress-${task.id}`}
            type="number"
            min={0}
            max={100}
            step={1}
            inputMode="numeric"
            value={value}
            onChange={event => {
              setValue(event.target.value);
            }}
            onBlur={() => {
              const parsed = Number(value);
              if (value === '' || !Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
                setValue(String(progress));
              } else if (parsed !== progress) {
                save(parsed);
              }
            }}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
          />
          <Slider
            aria-label={`Atur progress ${task.name}`}
            min={0}
            max={100}
            step={1}
            value={[Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 100 ? Number(value) : progress]}
            onValueChange={([next]) => setValue(String(next))}
            onValueCommit={([next]) => save(next)}
          />
      </PopoverContent>
    </Popover>
  );
}

export function ProjectTaskListSection({ tasks, loading, project, isSuperAdmin, onAddTask, onUpdateTask, onDeleteTask }: ProjectTaskListSectionProps) {
  const [phaseFilter, setPhaseFilter] = useState('__all__');
  const [parentTask, setParentTask] = useState<GanttTask | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [addPhaseOpen, setAddPhaseOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editingTask, setEditingTask] = useState<GanttTask | null>(null);
  const [deletingTask, setDeletingTask] = useState<GanttTask | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [optimisticTasks, setOptimisticTasks] = useState<Record<string, { status: TaskStatus; progress: number }>>({});
  const { toast } = useToast();

  useEffect(() => {
    setOptimisticTasks(current => {
      const next = { ...current };
      tasks.forEach(task => {
        const optimistic = next[task.id];
        if (optimistic && task.status === optimistic.status && task.progress === optimistic.progress) delete next[task.id];
      });
      return next;
    });
  }, [tasks]);

  const phases = useMemo(() => [...new Set(tasks.filter(task => !task.parent_task_id).map(task => task.phase?.trim()).filter(Boolean))] as string[], [tasks]);
  const grouped = useMemo(() => {
    const roots = tasks.filter(task => !task.parent_task_id);
    const groups = new Map<string, GanttTask[]>();
    roots.forEach(task => {
      const phase = task.phase?.trim() || 'Tanpa Fase';
      groups.set(phase, [...(groups.get(phase) || []), task]);
    });
    return [...groups.entries()].filter(([phase]) => phaseFilter === '__all__' || phase === phaseFilter);
  }, [tasks, phaseFilter]);

  const addPhaseWithTask = async (data: {
    phase: string; name: string; description: string; pic: string;
    start_date: string; end_date: string; status: TaskStatus; monev: string;
  }) => {
    const phaseKey = data.phase.trim().toLowerCase();
    const existingRoots = tasks.filter(task => !task.parent_task_id && (task.phase || '').trim().toLowerCase() === phaseKey);
    const maxWbs = existingRoots.reduce((max, task) => {
      const number = parseInt((task.wbs_number || '').split('.')[0], 10);
      return Number.isNaN(number) ? max : Math.max(max, number);
    }, 0);
    return onAddTask({
      project_id: project.id,
      wbs_number: String(maxWbs + 1),
      ...data,
      progress: 0,
      parent_task_id: null,
    });
  };

  const openAddSubtask = (task: GanttTask) => {
    setParentTask(task);
    setDialogOpen(true);
  };

  const handleAddTask = (data: {
    wbs_number: string; name: string; description: string; pic: string;
    start_date: string; end_date: string; status: TaskStatus; monev: string;
    phase: string; parent_task_id?: string | null;
  }) => onAddTask({ project_id: project.id, ...data, progress: 0 });

  const deleteTask = async () => {
    if (!deletingTask) return;
    const subtasks = tasks.filter(task => task.parent_task_id === deletingTask.id);
    for (const subtask of subtasks) {
      const result = await onDeleteTask(subtask.id);
      if (!result.success) {
        toast({ title: 'Gagal menghapus task', description: `Subtask "${subtask.name}" belum berhasil dihapus.`, variant: 'destructive' });
        return;
      }
    }
    const result = await onDeleteTask(deletingTask.id);
    if (!result.success) {
      toast({ title: 'Gagal menghapus task', description: `Task "${deletingTask.name}" belum berhasil dihapus.`, variant: 'destructive' });
      return;
    }
    toast({ title: 'Task dihapus', description: `"${deletingTask.name}" berhasil dihapus.` });
    setDeletingTask(null);
  };

  const taskActions = (task: GanttTask) => isSuperAdmin && (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edit ${task.name}`} onClick={() => setEditingTask(task)}>
        <Pencil className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" aria-label={`Hapus ${task.name}`} onClick={() => setDeletingTask(task)}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );

  const updateStatus = (task: GanttTask, status: TaskStatus) => {
    const progress = status === 'pending' ? displayedProgress(task) : statusProgress[status];
    const previous = { status: displayedStatus(task), progress: displayedProgress(task) };
    setOptimisticTasks(current => ({ ...current, [task.id]: { status, progress } }));
    void onUpdateTask(task.id, { status, progress }).then(result => {
      if (!result.success) {
        setOptimisticTasks(current => ({ ...current, [task.id]: previous }));
        toast({ title: 'Gagal mengubah status', description: `Status task "${task.name}" belum berhasil diperbarui.`, variant: 'destructive' });
        return;
      }
      toast({ title: 'Progress diperbarui', description: `Task "${task.name}": ${progress}% (${statusLabels[status]}).` });
    }).catch(() => {
      setOptimisticTasks(current => ({ ...current, [task.id]: previous }));
      toast({ title: 'Gagal mengubah status', description: `Status task "${task.name}" belum berhasil diperbarui.`, variant: 'destructive' });
    });
  };

  const updateProgress = (task: GanttTask, progress: number) => {
    const previous = { status: displayedStatus(task), progress: displayedProgress(task) };
    setOptimisticTasks(current => ({ ...current, [task.id]: { ...previous, progress } }));
    void onUpdateTask(task.id, { progress }).then(result => {
      if (!result.success) {
        setOptimisticTasks(current => ({ ...current, [task.id]: previous }));
        toast({ title: 'Gagal mengubah progress', description: `Progress task "${task.name}" belum berhasil diperbarui.`, variant: 'destructive' });
        return;
      }
      toast({ title: 'Progress diperbarui', description: `Progress task "${task.name}" menjadi ${progress}%.` });
    }).catch(() => {
      setOptimisticTasks(current => ({ ...current, [task.id]: previous }));
      toast({ title: 'Gagal mengubah progress', description: `Progress task "${task.name}" belum berhasil diperbarui.`, variant: 'destructive' });
    });
  };

  const displayedStatus = (task: GanttTask) => optimisticTasks[task.id]?.status ?? task.status;
  const displayedProgress = (task: GanttTask) => optimisticTasks[task.id]?.progress ?? task.progress;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>Daftar Task</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {expanded && isSuperAdmin && (
            <Button onClick={() => setAddPhaseOpen(true)} className="gap-2">
              <Plus className="h-4 w-4" /> Tambah Fase
            </Button>
          )}
          {expanded && (
            <Select value={phaseFilter} onValueChange={setPhaseFilter}>
              <SelectTrigger className="w-40" aria-label="Filter daftar task berdasarkan fase">
                <SelectValue placeholder="Semua fase" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Semua fase</SelectItem>
                {phases.map(phase => <SelectItem key={phase} value={phase}>{phase}</SelectItem>)}
                {tasks.some(task => !task.phase?.trim()) && <SelectItem value="Tanpa Fase">Tanpa Fase</SelectItem>}
              </SelectContent>
            </Select>
          )}
          <Button variant="ghost" size="sm" className="gap-1.5" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            {expanded ? 'Sembunyikan task' : 'Tampilkan task'}
          </Button>
        </div>
      </CardHeader>
      {/* shortcut: semua task tetap dirender, hanya area scrollnya dibatasi; ganti ke react-window bila task per proyek tembus ratusan */}
      {expanded && (
      <CardContent className="max-h-[70vh] space-y-4 overflow-y-auto overscroll-contain">
        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground" role="status">Memuat daftar task...</p>
        ) : grouped.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Belum ada task pada proyek ini.</p>
        ) : grouped.map(([phase, phaseTasks]) => (
          <section key={phase} aria-label={`Fase ${phase}`}>
            <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{phase}</h3>
            <div className="space-y-2">
              {phaseTasks.map(task => {
                const subtasks = tasks.filter(item => item.parent_task_id === task.id);
                const isCollapsed = collapsed.has(task.id);
                return (
                  <article key={task.id} className="rounded-md border bg-card p-3">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
                      <div className="flex min-w-0 items-start gap-2">
                        {subtasks.length > 0 && (
                          <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`${isCollapsed ? 'Tampilkan' : 'Sembunyikan'} subtask ${task.name}`} onClick={() => setCollapsed(prev => {
                            const next = new Set(prev);
                            if (isCollapsed) next.delete(task.id);
                            else next.add(task.id);
                            return next;
                          })}>
                            {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                          </Button>
                        )}
                        <div className="min-w-0">
                          <p className="font-medium">{task.wbs_number && <span className="mr-2 text-muted-foreground">{task.wbs_number}</span>}{task.name}</p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            <span><strong className="font-semibold text-foreground">PIC:</strong> <strong className="font-semibold text-foreground">{task.pic || 'belum ditentukan'}</strong></span> · {task.start_date ? format(parseISO(task.start_date), 'd MMM yyyy', { locale: localeId }) : 'Tanggal belum ditentukan'} – {task.end_date ? format(parseISO(task.end_date), 'd MMM yyyy', { locale: localeId }) : 'Tanggal belum ditentukan'}
                          </p>
                          {task.description && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{task.description}</p>}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 md:justify-end">
                        {isSuperAdmin ? (
                          <Select value={displayedStatus(task)} onValueChange={value => updateStatus(task, value as TaskStatus)}>
                            <SelectTrigger className="h-8 w-36" aria-label={`Status ${task.name}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {Object.entries(statusLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        ) : <Badge variant="outline">{statusLabels[displayedStatus(task)]}</Badge>}
                        {isSuperAdmin ? <ProgressControl task={task} progress={displayedProgress(task)} onSave={updateProgress} /> : <Badge variant="secondary">{displayedProgress(task)}%</Badge>}
                        {isSuperAdmin && <Button variant="outline" size="sm" className="gap-1.5" onClick={() => openAddSubtask(task)}><Plus className="h-3.5 w-3.5" /> Subtask</Button>}
                        {taskActions(task)}
                      </div>
                    </div>
                    {subtasks.length > 0 && !isCollapsed && (
                      <div className="ml-5 mt-3 space-y-2 border-l pl-3">
                        {subtasks.map(subtask => (
                          <div key={subtask.id} className="grid grid-cols-1 gap-2 rounded border bg-muted/30 p-2.5 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
                            <div className="flex min-w-0 items-start gap-2"><CornerDownRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><div className="min-w-0"><p className="font-medium">{subtask.wbs_number && <span className="mr-2 text-muted-foreground">{subtask.wbs_number}</span>}{subtask.name}</p><p className="text-sm text-muted-foreground"><span><strong className="font-semibold text-foreground">PIC:</strong> <strong className="font-semibold text-foreground">{subtask.pic || 'belum ditentukan'}</strong></span> · {subtask.start_date ? format(parseISO(subtask.start_date), 'd MMM yyyy', { locale: localeId }) : 'Tanggal belum ditentukan'} – {subtask.end_date ? format(parseISO(subtask.end_date), 'd MMM yyyy', { locale: localeId }) : 'Tanggal belum ditentukan'}</p></div></div>
                            <div className="flex flex-wrap items-center gap-2 md:justify-end">{isSuperAdmin ? <Select value={displayedStatus(subtask)} onValueChange={value => updateStatus(subtask, value as TaskStatus)}><SelectTrigger className="h-8 w-36" aria-label={`Status ${subtask.name}`}><SelectValue /></SelectTrigger><SelectContent>{Object.entries(statusLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select> : <Badge variant="outline">{statusLabels[displayedStatus(subtask)]}</Badge>}{isSuperAdmin ? <ProgressControl task={subtask} progress={displayedProgress(subtask)} onSave={updateProgress} /> : <Badge variant="secondary">{displayedProgress(subtask)}%</Badge>}{taskActions(subtask)}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </CardContent>
      )}
      <AddPhaseDialog
        open={addPhaseOpen}
        onClose={() => setAddPhaseOpen(false)}
        onSubmit={addPhaseWithTask}
        projectStartDate={project.start_date || ''}
        projectEndDate={project.end_date || ''}
        existingPhases={phases}
      />
      <AddTaskDialog
        open={dialogOpen}
        onClose={() => { setDialogOpen(false); setParentTask(null); }}
        onSubmit={handleAddTask}
        projectStartDate={project.start_date || ''}
        projectEndDate={project.end_date || ''}
        parentTask={parentTask}
        siblingTasks={tasks}
        phase={parentTask?.phase || ''}
      />
      <AdminTaskEditDialog
        open={!!editingTask}
        onClose={() => setEditingTask(null)}
        task={editingTask}
        projectStartDate={project.start_date || ''}
        projectEndDate={project.end_date || ''}
        onSubmit={onUpdateTask}
      />
      <ConfirmChangeDialog
        open={!!deletingTask}
        onClose={() => setDeletingTask(null)}
        onConfirm={deleteTask}
        title={`Hapus task "${deletingTask?.name || ''}"?`}
        description={deletingTask && tasks.some(task => task.parent_task_id === deletingTask.id)
          ? 'Subtask di dalam task ini juga akan dihapus. Tindakan ini tidak dapat dibatalkan.'
          : 'Task ini akan dihapus. Tindakan ini tidak dapat dibatalkan.'}
      />
    </Card>
  );
}
