import { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  defaultDropAnimationSideEffects,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { Project, ProjectProgressStatus } from '@/types/project';
import { PROGRESS_STATUS_META, PROGRESS_STATUS_ORDER, progressStatusOf } from '@/lib/projectStatus';
import { ProjectBoardCard, ProjectBoardCardBody } from './ProjectBoardCard';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const boardDropAnimation: DropAnimation = {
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

const boardCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) return pointerCollisions;
  return closestCorners(args);
};

interface ProjectStatusBoardProps {
  projects: Project[];
  assignedProjectIds: Set<string>;
  pendingStatusByProject: Partial<Record<string, ProjectProgressStatus>>;
  requestingProjectId: string | null;
  onOpenProject: (project: Project) => void;
  onRequestStatusChange: (project: Project, next: ProjectProgressStatus) => Promise<boolean>;
  onReorder: (ordered: Project[]) => void;
}

interface BoardColumnProps extends Omit<ProjectStatusBoardProps, 'projects' | 'onReorder' | 'onRequestStatusChange' | 'requestingProjectId'> {
  status: ProjectProgressStatus;
  projects: Project[];
  totalCount: number;
  requestingProjectId: string | null;
  isHighlighted: boolean;
  onLoadMore: () => void;
}

function BoardColumn({ status, projects, totalCount, assignedProjectIds, pendingStatusByProject, requestingProjectId, isHighlighted, onLoadMore, onOpenProject }: BoardColumnProps) {
  const meta = PROGRESS_STATUS_META[status];
  const { setNodeRef, isOver } = useDroppable({ id: `column:${status}` });
  const activeHighlight = isOver || isHighlighted;

  return (
    <section
      aria-label={`Proyek ${meta.label}`}
      className={cn(
        'flex flex-col gap-3 rounded-2xl border p-3 transition-[border-color,background-color,box-shadow] duration-200',
        activeHighlight
          ? 'border-primary/60 bg-primary/5 ring-2 ring-primary/20 shadow-sm'
          : 'border-border/60 bg-muted/40',
      )}
    >
      <header className="flex items-center justify-between px-1">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <span className={cn('h-2.5 w-2.5 rounded-full', meta.dot)} aria-hidden="true" />
          {meta.label}
        </h3>
        <span className="text-xs font-medium text-muted-foreground">{totalCount}</span>
      </header>

      <SortableContext items={projects.map((project) => project.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="flex max-h-[70vh] min-h-[120px] flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pr-0.5">
          {projects.map((project) => (
            <ProjectBoardCard
              key={project.id}
              project={project}
              canDrag={assignedProjectIds.has(project.id) && requestingProjectId !== project.id}
              pendingTarget={pendingStatusByProject[project.id]}
              onOpen={() => onOpenProject(project)}
            />
          ))}
          {totalCount === 0 && (
            <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
              Belum ada proyek
            </p>
          )}
        </div>
      </SortableContext>
      {projects.length < totalCount && (
        <Button type="button" variant="ghost" size="sm" className="w-full" onClick={onLoadMore}>
          Muat 16 proyek lagi
        </Button>
      )}
    </section>
  );
}

export function ProjectStatusBoard({
  projects,
  assignedProjectIds,
  pendingStatusByProject,
  requestingProjectId,
  onOpenProject,
  onRequestStatusChange,
  onReorder,
}: ProjectStatusBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pageSizeByColumn, setPageSizeByColumn] = useState<Record<string, number>>({});
  const [optimisticStatusByProject, setOptimisticStatusByProject] = useState<Partial<Record<string, ProjectProgressStatus>>>({});
  const [dragPreview, setDragPreview] = useState<{
    projectId: string;
    targetStatus: ProjectProgressStatus;
    overProjectId?: string;
  } | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const effectivePendingByProject: Partial<Record<string, ProjectProgressStatus>> = {
    ...pendingStatusByProject,
    ...optimisticStatusByProject,
  };
  const effectiveStatusOf = (project: Project) =>
    effectivePendingByProject[project.id] ?? progressStatusOf(project);

  const activeProject = activeId ? projects.find((project) => project.id === activeId) ?? null : null;

  const resolveTargetStatus = (overId: string): ProjectProgressStatus | null => {
    if (overId.startsWith('column:')) {
      return overId.slice('column:'.length) as ProjectProgressStatus;
    }
    const overProject = projects.find((item) => item.id === overId);
    return overProject ? effectiveStatusOf(overProject) : null;
  };

  const columnProjects = (status: ProjectProgressStatus) => {
    const base = projects.filter((project) => effectiveStatusOf(project) === status);
    if (!dragPreview || !activeProject) return base;

    const sourceStatus = effectiveStatusOf(activeProject);
    if (dragPreview.targetStatus === sourceStatus) return base;

    if (status === sourceStatus) {
      return base.filter((project) => project.id !== dragPreview.projectId);
    }

    if (status === dragPreview.targetStatus) {
      const insertAt = dragPreview.overProjectId
        ? base.findIndex((project) => project.id === dragPreview.overProjectId)
        : -1;
      if (insertAt < 0) return [...base, activeProject];
      return [...base.slice(0, insertAt), activeProject, ...base.slice(insertAt)];
    }

    return base;
  };

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) {
      setDragPreview(null);
      return;
    }
    const projectId = String(active.id);
    const overId = String(over.id);
    const targetStatus = resolveTargetStatus(overId);
    if (!targetStatus) return;

    setDragPreview((prev) => {
      const nextOverProjectId = overId.startsWith('column:') || overId === projectId ? undefined : overId;
      if (
        prev?.projectId === projectId &&
        prev.targetStatus === targetStatus &&
        prev.overProjectId === nextOverProjectId
      ) {
        return prev;
      }
      return { projectId, targetStatus, overProjectId: nextOverProjectId };
    });
  };

  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    setDragPreview(null);
    if (!over) return;

    const project = projects.find((item) => item.id === String(active.id));
    if (!project) return;

    const overId = String(over.id);
    const targetStatus = resolveTargetStatus(overId);
    if (!targetStatus) return;

    const sourceStatus = effectiveStatusOf(project);
    if (targetStatus === sourceStatus) {
      const list = projects.filter((item) => effectiveStatusOf(item) === sourceStatus);
      const fromIndex = list.findIndex((item) => item.id === project.id);
      const overIndex = list.findIndex((item) => item.id === overId);
      // Lepas di area kosong kolom = pindah ke urutan paling bawah.
      const toIndex = overIndex < 0 ? list.length - 1 : overIndex;
      if (fromIndex < 0 || fromIndex === toIndex) return;
      onReorder(arrayMove(list, fromIndex, toIndex));
      return;
    }

    // Hanya proyek yang di-assign ke eksekutor yang boleh diajukan perubahan statusnya.
    if (!assignedProjectIds.has(project.id)) return;
    if (pendingStatusByProject[project.id]) {
      void onRequestStatusChange(project, targetStatus);
      return;
    }

    setOptimisticStatusByProject((prev) => ({ ...prev, [project.id]: targetStatus }));
    const ok = await onRequestStatusChange(project, targetStatus);
    setOptimisticStatusByProject((prev) => {
      const next = { ...prev };
      delete next[project.id];
      return next;
    });
    if (!ok) return;
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={boardCollisionDetection}
      onDragStart={({ active }: DragStartEvent) => setActiveId(String(active.id))}
      onDragOver={handleDragOver}
      onDragCancel={() => {
        setActiveId(null);
        setDragPreview(null);
      }}
      onDragEnd={handleDragEnd}
    >
      <div className="grid grid-flow-col auto-cols-[minmax(264px,1fr)] gap-4 overflow-x-auto pb-2 lg:grid-flow-row lg:auto-cols-auto lg:grid-cols-4 lg:overflow-visible">
        {PROGRESS_STATUS_ORDER.map((status) => {
          const allInColumn = columnProjects(status);
          const visibleInColumn = allInColumn.slice(0, pageSizeByColumn[status] || 16);
          return (
            <BoardColumn
              key={status}
              status={status}
              projects={visibleInColumn}
              totalCount={allInColumn.length}
              assignedProjectIds={assignedProjectIds}
              pendingStatusByProject={effectivePendingByProject}
              requestingProjectId={requestingProjectId}
              isHighlighted={dragPreview?.targetStatus === status}
              onLoadMore={() =>
                setPageSizeByColumn((current) => ({
                  ...current,
                  [status]: (current[status] || 16) + 16,
                }))
              }
              onOpenProject={onOpenProject}
            />
          );
        })}
      </div>

      <DragOverlay dropAnimation={boardDropAnimation}>
        {activeProject && (
          <div className="rotate-[2deg] scale-[1.03] cursor-grabbing rounded-xl border border-primary/40 bg-card p-3 shadow-2xl ring-1 ring-primary/20 transition-transform duration-150">
            <ProjectBoardCardBody project={activeProject} pendingTarget={effectivePendingByProject[activeProject.id]} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
