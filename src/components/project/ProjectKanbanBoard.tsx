import { getStartingTaskProgress } from '@/lib/taskProgress';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  closestCorners,
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  DropAnimation,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  CollisionDetection,
  defaultDropAnimationSideEffects,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, horizontalListSortingStrategy, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { format, parseISO } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { GanttTask, Project, TaskStatus } from '@/types/project';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfirmChangeDialog } from '@/components/project/ConfirmChangeDialog';
import { AdminTaskEditDialog } from '@/components/project/AdminTaskEditDialog';
import { AddTaskDialog } from '@/components/project/AddTaskDialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Plus, Search, Pencil, Trash2, GripVertical, Pin, PinOff } from 'lucide-react';

type Column = { id: string; storage_id?: string; name: string; sort_order: number; is_default: boolean; default_status: TaskStatus | null };
const DEFAULT_COLUMNS: Column[] = [
  { id: 'not_started', name: 'Not Started', sort_order: 0, is_default: true, default_status: 'not_started' },
  { id: 'in_progress', name: 'In Progress', sort_order: 1, is_default: true, default_status: 'in_progress' },
  { id: 'completed', name: 'Completed', sort_order: 2, is_default: true, default_status: 'completed' },
  { id: 'pending', name: 'Pending', sort_order: 3, is_default: true, default_status: 'pending' },
];

const kanbanDropAnimation: DropAnimation = {
  duration: 240,
  easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)',
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: '0.35',
      },
    },
  }),
};

const taskCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) return pointerCollisions;
  return closestCorners(args);
};

const CARD_STATUS_STYLE: Record<TaskStatus, string> = {
  not_started: 'border-l-4 border-l-muted-foreground/40 bg-muted/25',
  in_progress: 'border-l-4 border-l-primary bg-primary/5',
  completed: 'border-l-4 border-l-emerald-600 bg-emerald-500/5',
  pending: 'border-l-4 border-l-amber-500 bg-amber-500/5',
};

function KanbanCardBody({ task, parent, subtasks, overdue, onOpen, onOpenSubtasks }: {
  task: GanttTask; parent?: GanttTask; subtasks: GanttTask[]; overdue: boolean; onOpen?: () => void; onOpenSubtasks?: () => void;
}) {
  return (
    <div className="flex items-start gap-2">
      <GripVertical className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {onOpen ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onOpen();
            }}
            className="block min-h-11 w-full break-words text-left font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {task.name}
          </button>
        ) : (
          <p className="block min-h-11 w-full break-words text-left font-medium">{task.name}</p>
        )}
        {parent && <span className="mt-1 block text-xs text-muted-foreground">Subtask dari: {parent.name}</span>}
        <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{task.pic || 'PIC belum ditentukan'}</span><span>{task.phase || 'Tanpa fase'}</span>
          <span>Due {task.end_date ? format(parseISO(task.end_date), 'd MMM yyyy', { locale: localeId }) : 'belum ditentukan'}</span>
          <span>{task.progress}%</span>
          {subtasks.length > 0 && <span>{subtasks.filter(subtask => subtask.status === 'completed').length}/{subtasks.length} subtask selesai</span>}
          {overdue && <Badge variant="destructive">Terlambat</Badge>}
        </div>
        {subtasks.length > 0 && onOpenSubtasks && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 min-h-11"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onOpenSubtasks();
            }}
            aria-label={`Buka checklist ${subtasks.length} subtask dari ${task.name}`}
          >
            Checklist subtask ({subtasks.length})
          </Button>
        )}
      </div>
    </div>
  );
}

function KanbanCard({ task, parent, subtasks, overdue, canManage, onOpen, onOpenSubtasks }: {
  task: GanttTask; parent?: GanttTask; subtasks: GanttTask[]; overdue: boolean; canManage: boolean; onOpen: () => void; onOpenSubtasks: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, disabled: !canManage });
  const pointerStart = useRef<{ x: number; y: number } | null>(null);

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: transition ?? 'transform 220ms cubic-bezier(0.2, 0, 0, 1)',
      }}
      {...(canManage ? attributes : {})}
      {...(canManage ? listeners : {})}
      onPointerDown={(event) => {
        pointerStart.current = { x: event.clientX, y: event.clientY };
        if (canManage) listeners?.onPointerDown?.(event);
      }}
      onClick={(event) => {
        const start = pointerStart.current;
        if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
        onOpen();
      }}
      aria-label={canManage ? `Pindahkan atau buka task ${task.name}` : task.name}
      className={`w-full rounded-md border border-border p-3 text-left shadow-sm transition-[box-shadow,border-color,background-color,opacity] duration-200 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${CARD_STATUS_STYLE[task.status]} ${canManage ? 'cursor-grab touch-none select-none active:cursor-grabbing' : ''} ${isDragging ? 'border-dashed border-primary/40 bg-muted/40 opacity-35 shadow-none' : ''}`}
    >
      <KanbanCardBody task={task} parent={parent} subtasks={subtasks} overdue={overdue} onOpen={onOpen} onOpenSubtasks={onOpenSubtasks} />
    </div>
  );
}

function KanbanDropZone({ columnId, isHighlighted, children }: { columnId: string; isHighlighted?: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `drop:${columnId}` });
  return <div ref={setNodeRef} className={`flex-1 max-h-[70vh] min-h-24 space-y-2 overflow-y-auto overscroll-contain rounded-sm p-0.5 transition-colors duration-200 ${isOver || isHighlighted ? 'bg-primary/5 ring-2 ring-primary/20' : ''}`}>{children}</div>;
}

function SortableColumn({ column, count, canManage, pinned, onTogglePin, onEdit, onDelete, children }: { column: Column; count: number; canManage: boolean; pinned: boolean; onTogglePin: () => void; onEdit: () => void; onDelete: () => void; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: `column:${column.id}`, disabled: !canManage || pinned });
  return <section ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className="flex w-[min(86vw,320px)] shrink-0 snap-start flex-col rounded-lg border bg-muted/30 p-3 sm:w-72" aria-label={`Kolom ${column.name}`}>
     <div className="mb-3 flex items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-2"><button type="button" {...attributes} {...listeners} disabled={!canManage || pinned} aria-label={pinned ? `Kolom ${column.name} di-pin, tidak bisa digeser` : `Urutkan kolom ${column.name}`} className="touch-none cursor-grab rounded-sm p-1 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"><GripVertical className="h-4 w-4" /></button><h3 className="truncate font-semibold">{column.name}</h3><Badge variant="secondary">{count}</Badge></div>{canManage && <div className="flex items-center"><Button variant="ghost" size="icon" aria-label={pinned ? `Lepas pin kolom ${column.name}` : `Pin kolom ${column.name}`} aria-pressed={pinned} onClick={onTogglePin}>{pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}</Button>{!column.is_default && <><Button variant="ghost" size="icon" aria-label={`Ubah nama kolom ${column.name}`} onClick={onEdit}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" aria-label={`Hapus kolom ${column.name}`} onClick={onDelete}><Trash2 className="h-4 w-4 text-destructive" /></Button></>}</div>}</div>
    {children}
  </section>;
}

export function ProjectKanbanBoard({ project, tasks, loading, canManage, canEditDetails, isSuperAdmin, onUpdateTask, onRefreshTasks, onAddTask, onDeleteTask }: {
  project: Project; tasks: GanttTask[]; loading: boolean; canManage: boolean; canEditDetails: boolean;
  isSuperAdmin: boolean;
  onUpdateTask: (id: string, updates: Partial<GanttTask>, shouldRefetch?: boolean) => Promise<{ success: boolean }>;
  onRefreshTasks: () => Promise<void>;
  onAddTask: (task: Omit<GanttTask, 'id'>) => Promise<{ success: boolean }>;
  onDeleteTask: (id: string) => Promise<{ success: boolean }>;
}) {
  const { isProjectExecutor } = useAuth();
  const executorCanEditDetails = isProjectExecutor && !isSuperAdmin;
  const { toast } = useToast();
  const [columns, setColumns] = useState<Column[]>(DEFAULT_COLUMNS);
  const [columnOrder, setColumnOrder] = useState(DEFAULT_COLUMNS);
  const [columnDragOrder, setColumnDragOrder] = useState<string[]>(DEFAULT_COLUMNS.map(column => column.id));
  const [columnsLoading, setColumnsLoading] = useState(true);
  const [columnsProjectId, setColumnsProjectId] = useState(project.id);
  const [columnsError, setColumnsError] = useState<string | null>(null);
  const [tasksError, setTasksError] = useState(false);
  const [search, setSearch] = useState('');
  const [picFilter, setPicFilter] = useState('all');
  const [phaseFilter, setPhaseFilter] = useState('all');
  const [dueFilter, setDueFilter] = useState('all');
  const [selected, setSelected] = useState<GanttTask | null>(null);
  const [editing, setEditing] = useState<GanttTask | null>(null);
  const [parentTask, setParentTask] = useState<GanttTask | null>(null);
  const [subtaskOpen, setSubtaskOpen] = useState(false);
  const [addingTo, setAddingTo] = useState<Column | null>(null);
  const [newColumn, setNewColumn] = useState(false);
  const [columnName, setColumnName] = useState('');
  const [deleteColumn, setDeleteColumn] = useState<Column | null>(null);
  const [deleteTask, setDeleteTask] = useState<GanttTask | null>(null);
  const [completedView, setCompletedView] = useState(false);
  const [savingColumns, setSavingColumns] = useState(false);
  const [pageSizeByColumn, setPageSizeByColumn] = useState<Record<string, number>>({});
  const [pinnedColumnIds, setPinnedColumnIds] = useState<string[]>([]);
  const [optimisticTasks, setOptimisticTasks] = useState<GanttTask[] | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [taskDragPreview, setTaskDragPreview] = useState<{ taskId: string; targetColumnId: string; overTaskId?: string } | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }), useSensor(KeyboardSensor));

  useEffect(() => {
    let active = true;
    setColumnsLoading(true);
    setColumnsError(null);
    setColumnsProjectId(project.id);
    (async () => {
      const { data, error } = await supabase.from('project_kanban_columns').select('*').eq('project_id', project.id).order('sort_order');
      if (!active) return;
      setColumnsLoading(false);
      if (error) { setColumnsError(error.message); setColumnsLoading(false); toast({ title: 'Gagal memuat kolom Kanban', description: error.message, variant: 'destructive' }); return; }
      setColumnsError(null);
       const stored = (data || []) as Column[];
       const combined = [
         ...DEFAULT_COLUMNS.map(column => {
           const saved = stored.find(item => item.is_default && item.default_status === column.default_status);
           return { ...column, sort_order: saved?.sort_order ?? column.sort_order, storage_id: saved?.id };
         }),
         ...stored.filter(column => !column.is_default),
       ];
      setColumns(combined);
      const ordered = [...combined].sort((a, b) => a.sort_order - b.sort_order);
      setColumnOrder(ordered);
      setColumnDragOrder(ordered.map(column => column.id));
    })();
    return () => { active = false; };
  }, [project.id, toast]);

  // Pin kolom hanya tersimpan di browser ini (per proyek), tidak di database.
  const pinStorageKey = `kanban-pinned-columns:${project.id}`;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(pinStorageKey);
      setPinnedColumnIds(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setPinnedColumnIds([]);
    }
  }, [pinStorageKey]);

  const togglePin = (columnId: string) => {
    setPinnedColumnIds(current => {
      const next = current.includes(columnId) ? current.filter(id => id !== columnId) : [...current, columnId];
      try {
        localStorage.setItem(pinStorageKey, JSON.stringify(next));
      } catch {
        // storage diblokir/penuh: pin tetap berlaku selama sesi ini
      }
      return next;
    });
  };

  const boardTasks = optimisticTasks || tasks;
  useEffect(() => { setOptimisticTasks(null); }, [tasks]);
  const parents = useMemo(() => new Map(boardTasks.map(task => [task.id, task])), [boardTasks]);
  const today = new Date().toISOString().slice(0, 10);
   const filteredTasks = boardTasks.filter(task => {
    const matchesQuery = `${task.name} ${task.description} ${task.pic} ${task.phase}`.toLowerCase().includes(search.toLowerCase());
    const matchesPic = picFilter === 'all' || task.pic === picFilter;
    const matchesPhase = phaseFilter === 'all' || task.phase === phaseFilter;
    const matchesDue = dueFilter === 'all' || (dueFilter === 'overdue' ? !!task.end_date && task.end_date < today && task.status !== 'completed' : task.end_date === dueFilter);
    return matchesQuery && matchesPic && matchesPhase && matchesDue;
  });
  const getColumnId = (task: GanttTask) => task.kanban_column_id || task.status;
  const activeTask = activeTaskId ? boardTasks.find(task => task.id === activeTaskId) || null : null;
  const cardsFor = (columnId: string) => boardTasks.filter(task => getColumnId(task) === columnId).sort((a, b) => (a.kanban_order || 0) - (b.kanban_order || 0));
  const previewedFilteredCardsFor = (columnId: string) => {
    const base = filteredTasks.filter(task => getColumnId(task) === columnId).sort((a, b) => (a.kanban_order || 0) - (b.kanban_order || 0));
    if (!taskDragPreview || !activeTask) return base;
    const sourceColumnId = getColumnId(activeTask);
    if (taskDragPreview.targetColumnId === sourceColumnId) return base;
    if (columnId === sourceColumnId) return base.filter(task => task.id !== taskDragPreview.taskId);
    if (columnId === taskDragPreview.targetColumnId) {
      const insertAt = taskDragPreview.overTaskId ? base.findIndex(task => task.id === taskDragPreview.overTaskId) : -1;
      if (insertAt < 0) return [...base, activeTask];
      return [...base.slice(0, insertAt), activeTask, ...base.slice(insertAt)];
    }
    return base;
  };
  const visibleCardsFor = (columnId: string) => {
    return previewedFilteredCardsFor(columnId).slice(0, pageSizeByColumn[columnId] || 16);
  };

  const persistOrder = async (nextTasks: GanttTask[], columnId: string, movedId: string | null) => {
    const target = columns.find(column => column.id === columnId);
    const targetColumnValue = target?.is_default ? null : columnId;
    for (let index = 0; index < nextTasks.length; index++) {
      const task = nextTasks[index];
      const updates: Partial<GanttTask> = {};
      if ((task.kanban_order ?? -1) !== index) updates.kanban_order = index;
      if ((task.kanban_column_id ?? null) !== targetColumnValue) updates.kanban_column_id = targetColumnValue;
      if (task.id === movedId && target?.is_default && target.default_status) {
        if (task.status !== target.default_status) updates.status = target.default_status;
        if (target.default_status === 'completed' && task.status !== 'completed') {
          updates.progress_before_completion = task.progress;
          updates.completed_at = new Date().toISOString();
          updates.progress = 100;
        } else if (task.status === 'completed' && target.default_status === 'completed') {
          updates.progress = 100;
          updates.completed_at = task.completed_at || new Date().toISOString();
        } else if (task.status === 'completed' && target.default_status !== 'completed') {
          updates.progress = task.progress_before_completion ?? 0;
          updates.progress_before_completion = null;
          updates.completed_at = null;
        }
      } else if (task.id === movedId && target && !target.is_default && task.status === 'completed') {
        updates.status = 'in_progress';
        updates.progress = task.progress_before_completion ?? 0;
        updates.progress_before_completion = null;
        updates.completed_at = null;
      }
      if (Object.keys(updates).length === 0) continue;
      const result = await onUpdateTask(task.id, updates, false);
      if (!result.success) return false;
    }
    return true;
  };

  const resolveTaskTargetColumn = (overId: string, fallback: GanttTask) => {
    if (overId.startsWith('drop:')) return overId.slice(5);
    if (overId.startsWith('column:')) return overId.slice(7);
    if (columns.some(column => column.id === overId)) return overId;
    return getColumnId(boardTasks.find(task => task.id === overId) || fallback);
  };

  const handleDragStart = ({ active }: DragStartEvent) => {
    const id = String(active.id);
    if (!id.startsWith('column:')) setActiveTaskId(id);
  };

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    const sourceId = String(active.id);
    if (sourceId.startsWith('column:')) return;
    if (!over) {
      setTaskDragPreview(null);
      return;
    }
    const source = boardTasks.find(task => task.id === sourceId);
    if (!source) return;
    const overId = String(over.id);
    const targetColumnId = resolveTaskTargetColumn(overId, source);
    const overTaskId = overId.startsWith('drop:') || overId.startsWith('column:') || overId === sourceId ? undefined : overId;
    setTaskDragPreview(prev => {
      if (prev?.taskId === sourceId && prev.targetColumnId === targetColumnId && prev.overTaskId === overTaskId) return prev;
      return { taskId: sourceId, targetColumnId, overTaskId };
    });
  };

  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    setActiveTaskId(null);
    setTaskDragPreview(null);
    if (!over) return;
    const sourceId = String(active.id);
    if (sourceId.startsWith('column:')) return handleColumnDrag({ active, over } as DragEndEvent);
    const source = tasks.find(task => task.id === sourceId);
    if (!source) return;
    const overId = String(over.id);
    const targetColumnId = resolveTaskTargetColumn(overId, source);
    const sourceColumnId = getColumnId(source);
    const sourceList = cardsFor(sourceColumnId);
    const targetList = sourceColumnId === targetColumnId ? sourceList : cardsFor(targetColumnId);
    const fromIndex = sourceList.findIndex(task => task.id === sourceId);
    const overIndex = targetList.findIndex(task => task.id === overId);
    if (sourceColumnId === targetColumnId && (overIndex < 0 || fromIndex === overIndex)) return;
    const nextTarget = sourceColumnId === targetColumnId
      ? arrayMove(sourceList, fromIndex, overIndex < 0 ? sourceList.length - 1 : overIndex)
      : [...targetList.slice(0, overIndex < 0 ? targetList.length : overIndex), source, ...targetList.slice(overIndex < 0 ? targetList.length : overIndex)];
    const previous = new Map(tasks.map(task => [task.id, task]));
    const targetColumn = columns.find(column => column.id === targetColumnId);
    const movedTask = source.id === sourceId ? {
      ...source,
      kanban_column_id: targetColumn?.is_default ? null : targetColumnId,
      status: targetColumn?.default_status || (source.status === 'completed' ? 'in_progress' : source.status),
      progress: targetColumn?.default_status === 'completed' ? 100 : source.status === 'completed' ? source.progress_before_completion ?? 0 : getStartingTaskProgress(source.status, targetColumn?.default_status ?? undefined) ?? source.progress,
      completed_at: targetColumn?.default_status === 'completed' ? source.completed_at || new Date().toISOString() : null,
      progress_before_completion: targetColumn?.default_status === 'completed' ? source.progress_before_completion ?? source.progress : null,
    } : source;
    const orderedSource = sourceColumnId === targetColumnId ? [] : sourceList.filter(task => task.id !== sourceId);
    const orderedTarget = (sourceColumnId === targetColumnId ? nextTarget : nextTarget.map(task => task.id === sourceId ? movedTask : task))
      .map((task, index) => ({ ...(task.id === sourceId ? movedTask : task), kanban_order: index }));
    const changedIds = new Set([...orderedSource, ...orderedTarget].map(task => task.id));
    setOptimisticTasks(boardTasks.map(task => changedIds.has(task.id)
      ? [...orderedSource, ...orderedTarget].find(updated => updated.id === task.id) || task
      : task));
    const success = sourceColumnId === targetColumnId
      ? await persistOrder(nextTarget, targetColumnId, sourceId)
      : (await persistOrder(sourceList.filter(task => task.id !== sourceId), sourceColumnId, null)
        && await persistOrder(nextTarget, targetColumnId, sourceId));
    if (!success) {
      let restored = true;
      for (const task of previous.values()) {
        const result = await onUpdateTask(task.id, { kanban_column_id: task.kanban_column_id, kanban_order: task.kanban_order, status: task.status, progress: task.progress, completed_at: task.completed_at, progress_before_completion: task.progress_before_completion }, false);
        restored = restored && result.success;
      }
      setTasksError(!restored);
      toast({ title: 'Gagal memindahkan task', description: restored ? 'Perubahan tidak tersimpan.' : 'Sebagian perubahan mungkin belum pulih. Muat ulang halaman.', variant: 'destructive' });
      setOptimisticTasks(null);
    } else {
      await onRefreshTasks();
    }
  };

  const saveColumns = async (next: Column[]) => {
    setSavingColumns(true);
    const rows = next.map((column, sort_order) => ({
      id: column.is_default ? column.storage_id || crypto.randomUUID() : column.id,
      project_id: project.id,
      name: column.name,
      sort_order,
      is_default: column.is_default,
      default_status: column.default_status,
    }));
    const { error } = await supabase.from('project_kanban_columns').upsert(rows);
    setSavingColumns(false);
    if (error) { toast({ title: 'Gagal menyimpan kolom', description: error.message, variant: 'destructive' }); return false; }
    const ordered = next.map((column, index) => ({ ...column, storage_id: column.is_default ? rows[index].id : column.storage_id, sort_order: index }));
    setColumns(ordered);
    setColumnOrder(ordered);
    setColumnDragOrder(ordered.map(column => column.id));
    return true;
  };

  const handleColumnDrag = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const activeId = String(active.id).replace(/^column:/, '');
    const targetId = String(over.id).replace(/^(column|drop):/, '');
    const targetIndex = columnDragOrder.indexOf(targetId);
    if (targetIndex < 0 || pinnedColumnIds.includes(activeId)) return;

    // Kolom pinned tidak ikut diurutkan: hanya kolom lain yang bergeser di antara slot yang tersisa.
    const pinned = new Set(pinnedColumnIds);
    const unpinned = columnDragOrder.filter(id => !pinned.has(id));
    const from = unpinned.indexOf(activeId);
    if (from < 0) return;
    const to = columnDragOrder.slice(0, targetIndex).filter(id => !pinned.has(id)).length;
    const movedUnpinned = arrayMove(unpinned, from, to);
    let cursor = 0;
    const merged = columnDragOrder.map(id => (pinned.has(id) ? id : movedUnpinned[cursor++]));
    const next = merged.map(id => columns.find(column => column.id === id)).filter((column): column is Column => !!column);
    await saveColumns(next);
  };

  const handleColumnDelete = async () => {
    if (!deleteColumn) return;
    const affected = tasks.filter(task => getColumnId(task) === deleteColumn.id);
    const nextColumns = columns.filter(column => column.id !== deleteColumn.id);
    const movedToDefault = [...cardsFor('not_started'), ...affected];
    const previousTasks = new Map(tasks.map(task => [task.id, task]));
    const restoreTasks = async () => {
      let restoredAll = true;
      for (const previous of previousTasks.values()) {
        const result = await onUpdateTask(previous.id, { kanban_column_id: previous.kanban_column_id, kanban_order: previous.kanban_order, status: previous.status, progress: previous.progress, completed_at: previous.completed_at, progress_before_completion: previous.progress_before_completion });
        restoredAll = restoredAll && result.success;
      }
      if (!restoredAll) setTasksError(true);
    };
    for (const [index, task] of movedToDefault.entries()) {
      const updates: Partial<GanttTask> = { kanban_column_id: null, kanban_order: index };
      if (affected.some(item => item.id === task.id)) {
        updates.status = task.status === 'completed' ? 'not_started' : task.status;
        if (task.status === 'completed') {
          updates.progress = task.progress_before_completion ?? 0;
          updates.progress_before_completion = null;
          updates.completed_at = null;
        }
      }
      const result = await onUpdateTask(task.id, updates);
      if (!result.success) {
        await restoreTasks();
        toast({ title: 'Gagal menghapus kolom', description: 'Kartu tidak seluruhnya berhasil dipindahkan.', variant: 'destructive' });
        return;
      }
    }
    const { error } = await supabase.from('project_kanban_columns').delete().eq('id', deleteColumn.id);
    if (error) {
      await restoreTasks();
      toast({ title: 'Gagal menghapus kolom', description: error.message, variant: 'destructive' });
      return;
    }
    setColumns(nextColumns);
    setColumnOrder(nextColumns);
    setColumnDragOrder(nextColumns.map(column => column.id));
    setDeleteColumn(null);
  };

  const createTask = async (data: { name: string; description: string; pic: string; start_date: string; end_date: string; phase: string; status: TaskStatus; monev: string; wbs_number: string; parent_task_id?: string | null }) => {
    const column = addingTo;
    if (!column) return { success: false };
    const task = { ...data, status: column.default_status || data.status, project_id: project.id, progress: 0, completed_at: null, parent_task_id: null, kanban_column_id: column.is_default ? null : column.id, kanban_order: cardsFor(column.id).length };
    const result = await onAddTask(task);
    if (result.success) setAddingTo(null); else toast({ title: 'Gagal menambahkan task', variant: 'destructive' });
    return result;
  };

  const removeTask = async () => {
    if (!deleteTask) return;
    const taskToRemove = deleteTask;
    const result = await onDeleteTask(taskToRemove.id);
    if (!result.success) toast({ title: 'Gagal menghapus task', variant: 'destructive' });
    else { setDeleteTask(null); if (selected?.id === taskToRemove.id) setSelected(null); }
  };

  const displayTasks = completedView ? boardTasks.filter(task => task.status === 'completed') : undefined;

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input aria-label="Cari task Kanban" className="pl-9" placeholder="Cari task..." value={search} onChange={event => setSearch(event.target.value)} /></div>
      <Select value={picFilter} onValueChange={setPicFilter}><SelectTrigger className="w-40" aria-label="Filter PIC"><SelectValue placeholder="Semua PIC" /></SelectTrigger><SelectContent><SelectItem value="all">Semua PIC</SelectItem>{[...new Set(tasks.map(task => task.pic).filter(Boolean))].map(pic => <SelectItem key={pic} value={pic}>{pic}</SelectItem>)}</SelectContent></Select>
      <Select value={phaseFilter} onValueChange={setPhaseFilter}><SelectTrigger className="w-40" aria-label="Filter fase"><SelectValue placeholder="Semua fase" /></SelectTrigger><SelectContent><SelectItem value="all">Semua fase</SelectItem>{[...new Set(tasks.map(task => task.phase).filter(Boolean))].map(phase => <SelectItem key={phase} value={phase}>{phase}</SelectItem>)}</SelectContent></Select>
      <Select value={dueFilter} onValueChange={setDueFilter}><SelectTrigger className="w-40" aria-label="Filter due date"><SelectValue placeholder="Semua due date" /></SelectTrigger><SelectContent><SelectItem value="all">Semua due date</SelectItem><SelectItem value="overdue">Terlambat</SelectItem>{[...new Set(tasks.map(task => task.end_date).filter(Boolean))].sort().map(date => <SelectItem key={date} value={date}>{date}</SelectItem>)}</SelectContent></Select>
      <Button variant={completedView ? 'default' : 'outline'} onClick={() => setCompletedView(value => !value)}>Task Completed</Button>
      {(canManage || executorCanEditDetails) && <Button variant="outline" onClick={() => setNewColumn(true)}>Tambah Kolom</Button>}
    </div>
    {loading || columnsLoading || columnsProjectId !== project.id ? <p className="py-10 text-center text-sm text-muted-foreground" role="status">Memuat Kanban...</p> : columnsError || tasksError ? <div role="alert" className="py-10 text-center"><p>Data Kanban gagal dimuat atau dipulihkan.</p><p className="text-sm text-muted-foreground">Periksa koneksi dan muat ulang halaman sebelum melanjutkan.</p></div> : completedView ? <div className="space-y-2">{displayTasks?.length ? displayTasks.map(task => <Card key={task.id}><CardContent className="flex flex-wrap justify-between gap-2 p-3"><span>{task.name}{task.parent_task_id && <span className="text-muted-foreground"> · Subtask dari {parents.get(task.parent_task_id)?.name}</span>}</span><span className="text-sm text-muted-foreground">{task.pic || 'PIC belum ditentukan'} · Selesai {(task.completed_at && format(parseISO(task.completed_at), 'd MMM yyyy', { locale: localeId })) || 'tanggal belum tercatat'}</span></CardContent></Card>) : <p className="text-center text-muted-foreground">Belum ada task selesai.</p>}</div> : !boardTasks.length ? <div className="py-10 text-center text-muted-foreground">Belum ada task pada proyek ini.</div> : <DndContext sensors={sensors} collisionDetection={args => String(args.active.id).startsWith('column:') ? closestCorners(args) : taskCollisionDetection(args)} onDragStart={handleDragStart} onDragOver={handleDragOver} onDragCancel={() => { setActiveTaskId(null); setTaskDragPreview(null); }} onDragEnd={handleDragEnd}>
          <SortableContext items={columnDragOrder.filter(id => !pinnedColumnIds.includes(id)).map(id => `column:${id}`)} strategy={horizontalListSortingStrategy}><div className="flex snap-x gap-3 overflow-x-auto pb-3">
          {columnOrder.map(column => {
            const previewedCount = previewedFilteredCardsFor(column.id).length;
            const visibleCards = visibleCardsFor(column.id);
            return (
              <SortableColumn key={column.id} column={column} count={previewedCount} canManage={canManage || executorCanEditDetails} pinned={pinnedColumnIds.includes(column.id)} onTogglePin={() => togglePin(column.id)} onEdit={() => { setColumnName(column.name); setNewColumn(true); setDeleteColumn(column); }} onDelete={() => setDeleteColumn(column)}>
                <SortableContext items={visibleCards.map(task => task.id)} strategy={verticalListSortingStrategy}><KanbanDropZone columnId={column.id} isHighlighted={taskDragPreview?.targetColumnId === column.id}>{visibleCards.map(task => <KanbanCard key={task.id} task={task} parent={task.parent_task_id ? parents.get(task.parent_task_id) : undefined} subtasks={boardTasks.filter(child => child.parent_task_id === task.id)} overdue={!!task.end_date && task.end_date < today && task.status !== 'completed'} canManage={canManage} onOpen={() => canEditDetails ? setEditing(task) : setSelected(task)} onOpenSubtasks={() => setSelected(task)} />)}</KanbanDropZone></SortableContext>
                {visibleCards.length < previewedCount && <Button variant="ghost" className="mt-2 w-full" onClick={() => setPageSizeByColumn(current => ({ ...current, [column.id]: (current[column.id] || 16) + 16 }))}>Muat 16 task lagi</Button>}
                {(canManage || executorCanEditDetails) && <Button variant="ghost" className="mt-2 w-full justify-start" onClick={() => setAddingTo(column)}><Plus className="mr-2 h-4 w-4" />Tambah task</Button>}
              </SortableColumn>
            );
          })}
      </div></SortableContext>
      <DragOverlay dropAnimation={kanbanDropAnimation}>
        {activeTask && (
          <div className={`w-[min(82vw,280px)] rotate-[2deg] scale-[1.03] cursor-grabbing rounded-md border border-primary/40 p-3 text-left shadow-2xl ring-1 ring-primary/20 transition-transform duration-150 ${CARD_STATUS_STYLE[activeTask.status]}`}>
            <KanbanCardBody
              task={activeTask}
              parent={activeTask.parent_task_id ? parents.get(activeTask.parent_task_id) : undefined}
              subtasks={boardTasks.filter(child => child.parent_task_id === activeTask.id)}
              overdue={!!activeTask.end_date && activeTask.end_date < today && activeTask.status !== 'completed'}
            />
          </div>
        )}
      </DragOverlay>
    </DndContext>}

    <Dialog open={newColumn} onOpenChange={setNewColumn}><DialogContent><DialogHeader><DialogTitle>{deleteColumn ? 'Ubah nama kolom' : 'Tambah kolom Kanban'}</DialogTitle></DialogHeader><Label htmlFor="kanban-column-name">Nama kolom</Label><Input id="kanban-column-name" value={columnName} onChange={event => setColumnName(event.target.value)} /><DialogFooter><Button variant="outline" onClick={() => { setNewColumn(false); setDeleteColumn(null); }}>Batal</Button><Button disabled={!columnName.trim() || savingColumns} onClick={async () => { const next = deleteColumn ? columns.map(column => column.id === deleteColumn.id ? { ...column, name: columnName.trim() } : column) : [...columns, { id: crypto.randomUUID(), name: columnName.trim(), sort_order: columns.length, is_default: false, default_status: null }]; if (await saveColumns(next)) { setNewColumn(false); setDeleteColumn(null); setColumnName(''); } }}>Simpan</Button></DialogFooter></DialogContent></Dialog>
    <ConfirmChangeDialog open={!!deleteColumn && !newColumn} onClose={() => setDeleteColumn(null)} onConfirm={handleColumnDelete} title={`Hapus kolom ${deleteColumn?.name || ''}?`} description="Kartu pada kolom ini dipindahkan ke Not Started." />
    <AddTaskDialog open={!!addingTo} onClose={() => setAddingTo(null)} projectStartDate={project.start_date || ''} projectEndDate={project.end_date || ''} parentTask={null} siblingTasks={tasks} phase="" onSubmit={createTask} />
     <Dialog open={!!selected} onOpenChange={open => !open && setSelected(null)}><DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle className="text-xl">{selected?.name}</DialogTitle></DialogHeader>{selected && <div className="space-y-5 text-sm"><div className="space-y-1 text-muted-foreground"><p>{selected.description || 'Tidak ada deskripsi.'}</p><p>PIC: {selected.pic || 'Belum ditentukan'} · Fase: {selected.phase || 'Tanpa fase'}</p><p>Tanggal: {selected.start_date} - {selected.end_date}</p><p>Progress: {selected.progress}%</p></div>{canEditDetails && <div className="flex flex-wrap gap-2">{!selected.parent_task_id && <Button variant="outline" onClick={() => { setParentTask(selected); setSubtaskOpen(true); }}>Tambah subtask</Button>}<Button variant="destructive" onClick={() => setDeleteTask(selected)}>Hapus task</Button></div>}<section className="space-y-3 border-t pt-4"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Subtask</h3><span className="text-muted-foreground">{tasks.filter(task => task.parent_task_id === selected.id && task.status === 'completed').length}/{tasks.filter(task => task.parent_task_id === selected.id).length} selesai</span></div>{tasks.filter(task => task.parent_task_id === selected.id).map(task => <div key={task.id} className="space-y-2 border-b pb-3"><div className="flex min-h-11 items-center justify-between gap-3"><label className="flex min-w-0 items-center gap-3"><Checkbox disabled={!canEditDetails} checked={task.status === 'completed'} aria-label={`Tandai ${task.name} selesai`} onCheckedChange={checked => { void onUpdateTask(task.id, { status: checked ? 'completed' : 'not_started' }).then(result => { if (!result.success) toast({ title: 'Gagal mengubah status subtask', variant: 'destructive' }); }); }} /><span className={task.status === 'completed' ? 'text-muted-foreground line-through' : 'font-medium'}>{task.name}</span></label>{canEditDetails && <Button size="sm" variant="destructive" onClick={() => setDeleteTask(task)}>Hapus</Button>}</div><div className="flex items-center gap-3 pl-8"><span className="w-9 text-xs text-muted-foreground">{task.progress}%</span><div role="progressbar" aria-label={`Progress ${task.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={task.progress} className="h-2 flex-1 overflow-hidden rounded bg-muted"><div className="h-full bg-primary transition-[width] duration-200" style={{ width: `${task.progress}%` }} /></div></div></div>)}{tasks.every(task => task.parent_task_id !== selected.id) && <p className="py-4 text-center text-muted-foreground">Belum ada subtask.</p>}</section></div>}</DialogContent></Dialog>
    {isSuperAdmin && <AdminTaskEditDialog open={!!editing} onClose={() => setEditing(null)} task={editing} projectStartDate={project.start_date || ''} projectEndDate={project.end_date || ''} onSubmit={onUpdateTask} onDelete={() => { setDeleteTask(editing); setEditing(null); }} />}
    <AddTaskDialog open={subtaskOpen} onClose={() => setSubtaskOpen(false)} projectStartDate={parentTask?.start_date || project.start_date || ''} projectEndDate={project.end_date || ''} parentTask={parentTask} siblingTasks={tasks} phase={parentTask?.phase || ''} onSubmit={async data => { if (!parentTask) return { success: false }; const target = columns.find(column => column.id === getColumnId(parentTask)); const status = target?.default_status || parentTask.status; const result = await onAddTask({ project_id: project.id, name: data.name, description: data.description, pic: data.pic, start_date: data.start_date, end_date: data.end_date, status, wbs_number: data.wbs_number, monev: data.monev, phase: data.phase, parent_task_id: parentTask.id, progress: 0, completed_at: null, kanban_column_id: target?.is_default ? null : target?.id || null, kanban_order: cardsFor(target?.id || 'not_started').length }); if (result.success) setSubtaskOpen(false); return result; }} />
    <ConfirmChangeDialog open={!!deleteTask} onClose={() => setDeleteTask(null)} onConfirm={removeTask} title={`Hapus task ${deleteTask?.name || ''}?`} description="Task dan semua subtask terkait akan dihapus. Tindakan ini tidak dapat dibatalkan." />
  </div>;
}
