import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { Project } from '@/types/project';

export function ProjectSubmissionStatus({ project }: { project: Project }) {
  const status = project.status;
  const labels = {
    pending: project.review_started_at ? 'Sedang Direview'
      : project.current_priority_assessment?.final_decision === 'gated' ? 'Perlu Klarifikasi' : 'Diajukan',
    pending_creation: 'Diajukan',
    revision: 'Perlu Revisi',
    approved: 'Disetujui',
    active: 'Disetujui',
    rejected: 'Ditolak',
    deprioritized: 'Ditunda',
    withdrawn: 'Ditarik',
  } satisfies Record<Project['status'], string>;

  return (
    <Badge variant="outline" className={cn(
      'text-xs',
      status === 'rejected' && 'border-destructive/30 text-destructive',
      (status === 'approved' || status === 'active') && 'border-success/30 text-success',
      (status === 'revision' || project.review_started_at) && 'border-warning/30 text-warning',
    )}>
      {labels[status]}
    </Badge>
  );
}
