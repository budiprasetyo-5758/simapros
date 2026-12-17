import { useRef } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { format, parseISO } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { Calendar, Clock, User } from 'lucide-react';
import type { Project, ProjectProgressStatus } from '@/types/project';
import { PROGRESS_STATUS_META } from '@/lib/projectStatus';
import { cn } from '@/lib/utils';

interface ProjectBoardCardProps {
  project: Project;
  canDrag: boolean;
  pendingTarget?: ProjectProgressStatus;
  onOpen: () => void;
}

function dateRange(project: Project) {
  if (!project.start_date || !project.end_date) return 'Tanggal belum ditentukan';
  return `${format(parseISO(project.start_date), 'd MMM', { locale: localeId })} – ${format(parseISO(project.end_date), 'd MMM yyyy', { locale: localeId })}`;
}

/** Isi kartu saja, dipakai juga oleh DragOverlay. */
export function ProjectBoardCardBody({ project, pendingTarget }: Pick<ProjectBoardCardProps, 'project' | 'pendingTarget'>) {
  return (
    <>
      <p className="line-clamp-2 text-sm font-semibold leading-snug text-card-foreground">{project.title}</p>
      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
        <p className="flex items-center gap-1.5">
          <User className="h-3.5 w-3.5 shrink-0 text-primary/70" />
          <span className="truncate">PIC: {project.pic || 'Belum ditentukan'}</span>
        </p>
        <p className="flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{dateRange(project)}</span>
        </p>
      </div>
      {pendingTarget && (
        <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-warning">
          <Clock className="h-3 w-3 shrink-0" />
          Menunggu approval {PROGRESS_STATUS_META[pendingTarget].label}
        </p>
      )}
    </>
  );
}

export function ProjectBoardCard({ project, canDrag, pendingTarget, onOpen }: ProjectBoardCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: project.id, disabled: !canDrag });
  const pointerStart = useRef<{ x: number; y: number } | null>(null);

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: transition ?? 'transform 220ms cubic-bezier(0.2, 0, 0, 1)',
      }}
      {...attributes}
      {...listeners}
      onPointerDown={(event) => {
        pointerStart.current = { x: event.clientX, y: event.clientY };
        listeners?.onPointerDown?.(event);
      }}
      onClick={(event) => {
        // Drag juga memicu click; abaikan bila pointer bergeser melewati ambang sensor.
        const start = pointerStart.current;
        if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
        onOpen();
      }}
      className={cn(
        'rounded-xl border border-border bg-card p-3 shadow-sm transition-[box-shadow,border-color,background-color,opacity] duration-200',
        'hover:border-primary/30 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        canDrag ? 'cursor-grab touch-none select-none active:cursor-grabbing' : 'cursor-pointer',
        isDragging && 'border-dashed border-primary/40 bg-muted/40 opacity-35 shadow-none',
      )}
      aria-label={canDrag ? project.title : `${project.title} — tidak di-assign ke Anda, status tidak bisa diubah`}
    >
      <ProjectBoardCardBody project={project} pendingTarget={pendingTarget} />
    </div>
  );
}
