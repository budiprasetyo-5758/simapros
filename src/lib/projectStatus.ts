import { CheckCircle2, LoaderCircle, PauseCircle, PlayCircle } from 'lucide-react';
import type { Project, ProjectProgressStatus } from '@/types/project';

export interface ProgressStatusMeta {
  label: string;
  dot: string;
  badge: string;
  icon: typeof PlayCircle;
}

/** Satu sumber label/warna status progres proyek. Token tema agar ikut dark mode. */
export const PROGRESS_STATUS_META: Record<ProjectProgressStatus, ProgressStatusMeta> = {
  in_progress: { label: 'Aktif', dot: 'bg-success', badge: 'bg-success/10 text-success border-success/20', icon: PlayCircle },
  on_progress: { label: 'On Progress', dot: 'bg-primary', badge: 'bg-primary/10 text-primary border-primary/20', icon: LoaderCircle },
  on_hold: { label: 'Pending', dot: 'bg-warning', badge: 'bg-warning/10 text-warning border-warning/20', icon: PauseCircle },
  completed: { label: 'Selesai', dot: 'bg-muted-foreground', badge: 'bg-muted text-muted-foreground border-border', icon: CheckCircle2 },
};

/** Urutan kolom Papan Proyek. */
export const PROGRESS_STATUS_ORDER: ProjectProgressStatus[] = ['in_progress', 'on_progress', 'on_hold', 'completed'];

export function isKnownProgressStatus(value: string | null | undefined): value is ProjectProgressStatus {
  return value != null && value in PROGRESS_STATUS_META;
}

/** Status kosong/tak dikenal jatuh ke Aktif, sama seperti perilaku lama. */
export function progressStatusOf(project: Pick<Project, 'progress_status'>): ProjectProgressStatus {
  return isKnownProgressStatus(project.progress_status) ? project.progress_status : 'in_progress';
}

export function canEditSubmission(project: Project, userId?: string) {
  return project.requester_id === userId && !project.review_started_at
    && (project.status === 'revision' || (project.status === 'pending' && !project.current_priority_assessment_id));
}
