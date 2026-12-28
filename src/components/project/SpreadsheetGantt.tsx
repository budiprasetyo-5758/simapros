import { getStartingTaskProgress } from '@/lib/taskProgress';
import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import ExcelJS from 'exceljs';
import {
  ExternalLink,
  FileSpreadsheet,
  Pencil,
  Plus,
  Save,
  SendHorizontal,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GanttTask, TaskStatus, Project } from '@/types/project';
import { useToast } from '@/hooks/use-toast';
import { useTaskEditRequests } from '@/hooks/useTaskEditRequests';
import { parseLocalDate } from '@/lib/timeline';
import { parseAttachmentUrls } from '@/lib/attachmentFiles';
import { cn } from '@/lib/utils';
import { TaskTimeline } from '@/components/timeline/TaskTimeline';
import { STATUS_META } from '@/components/timeline/status';
import { TaskEditRequestDialog } from './TaskEditRequestDialog';
import { AdminTaskEditDialog } from './AdminTaskEditDialog';
import { AddPhaseDialog } from './AddPhaseDialog';
import { AddTaskDialog } from './AddTaskDialog';
import { ConfirmChangeDialog } from './ConfirmChangeDialog';

interface SpreadsheetGanttProps {
  tasks: GanttTask[];
  projectStartDate: string;
  projectEndDate: string;
  onAddTask: (task: Omit<GanttTask, 'id'>) => Promise<{ success: boolean }>;
  onUpdateTask: (taskId: string, updates: Partial<GanttTask>) => Promise<{ success: boolean }>;
  onDeleteTask: (taskId: string) => Promise<{ success: boolean }>;
  readOnly?: boolean;
  projectId: string;
  project?: Project;
  isAdmin?: boolean;
  isProjectExecutor?: boolean;
  isProjectOwner?: boolean;
  isFullscreen?: boolean;
}

const formatDate = (value: string | null | undefined): string => {
  const date = parseLocalDate(value);
  return date ? format(date, 'd MMM yyyy', { locale: localeId }) : '';
};

export function SpreadsheetGantt({
  tasks,
  projectStartDate,
  projectEndDate,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  readOnly = false,
  projectId,
  project,
  isAdmin = false,
  isProjectExecutor = false,
  isProjectOwner = false,
  isFullscreen = false,
}: SpreadsheetGanttProps) {
  const [isEditMode, setIsEditMode] = useState(false);
  const [editedTasks, setEditedTasks] = useState<Record<string, Partial<GanttTask>>>({});

  const [addPhaseDialogOpen, setAddPhaseDialogOpen] = useState(false);
  const [addTaskDialogOpen, setAddTaskDialogOpen] = useState(false);
  const [selectedParentTask, setSelectedParentTask] = useState<GanttTask | null>(null);
  const [selectedPhaseForTask, setSelectedPhaseForTask] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'task' | 'phase'; id: string; label: string } | null>(null);

  const [editRequestDialogOpen, setEditRequestDialogOpen] = useState(false);
  const [selectedTaskForRequest, setSelectedTaskForRequest] = useState<GanttTask | null>(null);
  const [isNewTaskRequest, setIsNewTaskRequest] = useState(false);

  const [adminEditDialogOpen, setAdminEditDialogOpen] = useState(false);
  const [adminEditTask, setAdminEditTask] = useState<GanttTask | null>(null);

  const {
    createTaskEditRequest,
    createNewTaskRequest,
    createDeleteTaskRequest,
    hasPendingTaskRequest,
    pendingCount,
  } = useTaskEditRequests(projectId);

  const { toast } = useToast();
  const canEdit = isAdmin && !readOnly;
  const canRequestEdit = (isProjectExecutor || isProjectOwner) && !isAdmin && !readOnly;

  const phases = useMemo(() => {
    const set = new Set<string>();
    tasks.forEach((task) => {
      const phase = (task.phase || '').trim();
      if (phase) set.add(phase);
    });
    return Array.from(set);
  }, [tasks]);

  const handleFieldChange = (taskId: string, field: keyof GanttTask, value: string | number) => {
    setEditedTasks(prev => {
      const edits = prev[taskId];
      const nextEdits = { ...edits, [field]: value };
      if (field === 'status' && typeof value === 'string') {
        const previousStatus = edits?.status ?? tasks.find(task => task.id === taskId)?.status;
        const progress = previousStatus ? getStartingTaskProgress(previousStatus, value) : undefined;
        if (progress !== undefined) nextEdits.progress = progress;
      }
      return { ...prev, [taskId]: nextEdits };
    });
  };

  const handleSaveAll = async () => {
    await Promise.all(
      Object.entries(editedTasks).map(([taskId, updates]) => onUpdateTask(taskId, updates)),
    );
    setEditedTasks({});
    setIsEditMode(false);
  };

  const handleCancelEditMode = () => {
    setEditedTasks({});
    setIsEditMode(false);
  };

  const handleOpenTask = (task: GanttTask) => {
    if (canEdit) {
      setAdminEditTask(task);
      setAdminEditDialogOpen(true);
    } else if (canRequestEdit) {
      setSelectedTaskForRequest(task);
      setIsNewTaskRequest(false);
      setEditRequestDialogOpen(true);
    }
  };

  const handleAddSubtask = (parentTask: GanttTask) => {
    setSelectedParentTask(parentTask);
    setSelectedPhaseForTask(parentTask.phase || '');
    setAddTaskDialogOpen(true);
  };

  const handleAddTaskToPhase = (phase: string) => {
    setSelectedParentTask(null);
    setSelectedPhaseForTask(phase);
    setAddTaskDialogOpen(true);
  };

  const handleAddPhaseWithTask = async (data: {
    phase: string;
    name: string;
    description: string;
    pic: string;
    start_date: string;
    end_date: string;
    status: TaskStatus;
    monev: string;
  }) => {
    const phaseKey = data.phase.trim().toLowerCase();
    const siblings = tasks.filter(
      (task) => !task.parent_task_id && (task.phase || '').trim().toLowerCase() === phaseKey,
    );
    const maxWbs = siblings.reduce((max, task) => {
      const first = parseInt((task.wbs_number || '').split('.')[0], 10);
      return Number.isNaN(first) ? max : Math.max(max, first);
    }, 0);

    return onAddTask({
      project_id: projectId,
      wbs_number: String(maxWbs + 1),
      name: data.name,
      description: data.description,
      pic: data.pic,
      start_date: data.start_date,
      end_date: data.end_date,
      progress: 0,
      status: data.status,
      monev: data.monev,
      phase: data.phase,
      parent_task_id: null,
    });
  };

  const handleAddTaskFromDialog = async (data: {
    wbs_number: string;
    name: string;
    description: string;
    pic: string;
    start_date: string;
    end_date: string;
    status: TaskStatus;
    monev: string;
    phase: string;
    parent_task_id?: string | null;
  }) => onAddTask({ project_id: projectId, ...data, progress: 0 });

  const handleDeleteTask = async (task: GanttTask) => {
    const result = await onDeleteTask(task.id);
    if (!result.success) {
      toast({ title: 'Gagal menghapus task', variant: 'destructive' });
      return;
    }
    setDeleteConfirm(null);
    toast({ title: 'Task dihapus', description: `"${task.name}" berhasil dihapus` });
  };

  const handleDeletePhase = async (phase: string) => {
    const phaseTasks = tasks.filter((task) => task.phase === phase);
    const phaseTaskIds = new Set(phaseTasks.map(task => task.id));
    const tasksToDelete = phaseTasks.filter(task => !task.parent_task_id || !phaseTaskIds.has(task.parent_task_id));
    for (const task of tasksToDelete) {
      const result = await onDeleteTask(task.id);
      if (!result.success) {
        toast({ title: 'Fase belum berhasil dihapus', description: `Task "${task.name}" belum terhapus.`, variant: 'destructive' });
        return;
      }
    }
    setDeleteConfirm(null);
    toast({ title: 'Fase dihapus', description: `Fase "${phase}" dan semua task-nya berhasil dihapus` });
  };

  const requestDeleteTask = async (task: GanttTask) => {
    await createDeleteTaskRequest(task.id, projectId);
  };

  const handleExportExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Task Tracker');

    sheet.addRow(['PROJECT TITLE', project?.title || '']);
    sheet.addRow(['PROJECT MANAGER', project?.requester_name || '']);
    sheet.addRow(['UNIT', project?.unit || '']);
    sheet.addRow([
      'PERIOD',
      projectStartDate && projectEndDate
        ? `${formatDate(projectStartDate)} - ${formatDate(projectEndDate)}`
        : '',
    ]);
    sheet.addRow([]);
    sheet.addRow([
      'WBS NUMBER',
      'TASK TITLE',
      'DESCRIPTION',
      'PIC',
      'PHASE',
      'START DATE',
      'DUE DATE',
      'DURATION',
      'PCT OF TASK COMPLETE',
      'STATUS',
      'MONEV',
      'DELIVERABLE RESULT',
      'PROBLEM',
      'PARENT TASK',
    ]);

    tasks.forEach((task, index) => {
      const start = parseLocalDate(task.start_date);
      const end = parseLocalDate(task.end_date);
      sheet.addRow([
        task.wbs_number || `${index + 1}`,
        task.name,
        task.description,
        task.pic,
        task.phase || '',
        formatDate(task.start_date),
        formatDate(task.end_date),
        start && end ? Math.abs(Math.round((end.getTime() - start.getTime()) / 86_400_000)) + 1 : 0,
        `${task.progress}%`,
        STATUS_META[task.status]?.label || task.status,
        task.monev,
        parseAttachmentUrls(task.deliverable_result).join('\n'),
        task.problem || '',
        task.parent_task_id ? tasks.find((parent) => parent.id === task.parent_task_id)?.name || '' : '',
      ]);
    });

    sheet.columns = [
      { width: 12 }, { width: 25 }, { width: 40 }, { width: 15 }, { width: 15 }, { width: 12 },
      { width: 12 }, { width: 10 }, { width: 18 }, { width: 12 }, { width: 20 }, { width: 25 }, { width: 25 }, { width: 20 },
    ];

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project?.title || 'Project'}_Task_Tracker_${format(new Date(), 'yyyyMMdd')}.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={cn('overflow-hidden rounded-2xl border border-border bg-card', isFullscreen && 'flex h-full flex-col')}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2.5">
        <p className="text-xs text-muted-foreground">
          <strong className="text-foreground">Periode:</strong>{' '}
          {projectStartDate && projectEndDate
            ? `${formatDate(projectStartDate)} - ${formatDate(projectEndDate)}`
            : 'Belum ditentukan'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit &&
            (isEditMode ? (
              <>
                <Button variant="default" size="sm" onClick={handleSaveAll} className="h-7 gap-1.5">
                  <Save className="h-3.5 w-3.5" />
                  Simpan
                </Button>
                <Button variant="outline" size="sm" onClick={handleCancelEditMode} className="h-7 gap-1.5">
                  <X className="h-3.5 w-3.5" />
                  Batal
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditMode(true)}
                className="h-7 gap-1.5"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Tabel
              </Button>
            ))}
          {canRequestEdit && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIsNewTaskRequest(true);
                setSelectedTaskForRequest(null);
                setEditRequestDialogOpen(true);
              }}
              className="h-7 gap-1.5"
            >
              <SendHorizontal className="h-3.5 w-3.5" />
              Ajukan Task Baru
              {pendingCount > 0 && (
                <span className="ml-1 rounded-full bg-warning/20 px-1.5 py-0.5 text-[10px] text-warning">
                  {pendingCount}
                </span>
              )}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handleExportExcel} className="h-7 gap-1.5">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export
          </Button>
          {!isFullscreen && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.open(`/project/${projectId}/gantt`, '_blank')}
              className="h-7 gap-1.5"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Fullscreen
            </Button>
          )}
        </div>
      </div>

      <TaskTimeline
        tasks={tasks}
        projectStartDate={projectStartDate}
        projectEndDate={projectEndDate}
        canEdit={canEdit}
        canRequestEdit={canRequestEdit}
        editMode={isEditMode}
        showDetail
        editedTasks={editedTasks}
        isFullscreen={isFullscreen}
        onFieldChange={handleFieldChange}
        onOpenTask={handleOpenTask}
        onRequestEdit={(task) => {
          setSelectedTaskForRequest(task);
          setIsNewTaskRequest(false);
          setEditRequestDialogOpen(true);
        }}
        onRequestDeleteTask={requestDeleteTask}
        isRequestPending={hasPendingTaskRequest}
        onDeleteTask={(task) => setDeleteConfirm({ type: 'task', id: task.id, label: task.name })}
        onAddTaskToPhase={handleAddTaskToPhase}
        onAddSubtask={handleAddSubtask}
        onDeletePhase={(phase) => setDeleteConfirm({ type: 'phase', id: phase, label: phase })}
      />

      {canEdit && (
        <div className="border-t border-border px-3 py-2.5">
          <Button variant="outline" size="sm" onClick={() => setAddPhaseDialogOpen(true)} className="gap-2">
            <Plus className="h-4 w-4" />
            Tambah Fase
          </Button>
        </div>
      )}

      {tasks.length === 0 && (
        <div className="px-4 py-8 text-center text-muted-foreground">
          <p>Belum ada tugas yang ditambahkan</p>
          {canEdit && (
            <Button variant="link" onClick={() => setAddPhaseDialogOpen(true)} className="mt-2">
              Tambah fase pertama
            </Button>
          )}
          {canRequestEdit && (
            <Button
              variant="link"
              onClick={() => {
                setIsNewTaskRequest(true);
                setSelectedTaskForRequest(null);
                setEditRequestDialogOpen(true);
              }}
              className="mt-2"
            >
              Ajukan task pertama
            </Button>
          )}
        </div>
      )}

      <TaskEditRequestDialog
        open={editRequestDialogOpen}
        onClose={() => {
          setEditRequestDialogOpen(false);
          setSelectedTaskForRequest(null);
          setIsNewTaskRequest(false);
        }}
        task={selectedTaskForRequest}
        projectId={projectId}
        projectStartDate={projectStartDate}
        projectEndDate={projectEndDate}
        isNewTask={isNewTaskRequest}
        onSubmit={async (changes) => {
          if (isNewTaskRequest) {
            return createNewTaskRequest(projectId, {
              name: changes.proposed_name || '',
              description: changes.proposed_description || '',
              pic: changes.proposed_pic || '',
              phase: changes.proposed_phase || '',
              start_date: changes.proposed_start_date || projectStartDate,
              end_date: changes.proposed_end_date || projectStartDate,
              progress: changes.proposed_progress || 0,
              status: (changes.proposed_status as TaskStatus) || 'not_started',
              monev: changes.proposed_monev || '',
              wbs_number: changes.proposed_wbs_number || '',
            });
          }
          if (selectedTaskForRequest) {
            return createTaskEditRequest(selectedTaskForRequest.id, projectId, changes);
          }
          return { success: false };
        }}
      />

      <AddPhaseDialog
        open={addPhaseDialogOpen}
        onClose={() => setAddPhaseDialogOpen(false)}
        onSubmit={handleAddPhaseWithTask}
        projectStartDate={projectStartDate}
        projectEndDate={projectEndDate}
        existingPhases={phases}
      />

      <AddTaskDialog
        open={addTaskDialogOpen}
        onClose={() => {
          setAddTaskDialogOpen(false);
          setSelectedParentTask(null);
        }}
        onSubmit={handleAddTaskFromDialog}
        projectStartDate={projectStartDate}
        projectEndDate={projectEndDate}
        parentTask={selectedParentTask}
        siblingTasks={tasks}
        phase={selectedPhaseForTask}
      />

      <AdminTaskEditDialog
        open={adminEditDialogOpen}
        onClose={() => {
          setAdminEditDialogOpen(false);
          setAdminEditTask(null);
        }}
        task={adminEditTask}
        projectStartDate={projectStartDate}
        projectEndDate={projectEndDate}
        onSubmit={async (taskId, updates) => onUpdateTask(taskId, updates)}
      />

      <ConfirmChangeDialog
        open={!!deleteConfirm}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={async () => {
          if (!deleteConfirm) return;
          if (deleteConfirm.type === 'task') {
            const task = tasks.find((item) => item.id === deleteConfirm.id);
            if (task) await handleDeleteTask(task);
          } else {
            await handleDeletePhase(deleteConfirm.id);
          }
        }}
        title={deleteConfirm?.type === 'phase' ? `Hapus Fase "${deleteConfirm?.label}"?` : `Hapus Task "${deleteConfirm?.label}"?`}
        description={
          deleteConfirm?.type === 'phase'
            ? 'Semua task dalam fase ini akan ikut terhapus. Tindakan ini tidak dapat dibatalkan.'
            : 'Task beserta subtask-nya akan dihapus. Tindakan ini tidak dapat dibatalkan.'
        }
      />
    </div>
  );
}
