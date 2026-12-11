import type { TaskStatus } from '@/types/project';

export const STATUS_META: Record<TaskStatus, { label: string; dot: string; text: string; soft: string }> = {
  not_started: { label: 'Belum mulai', dot: 'bg-muted-foreground', text: 'text-muted-foreground', soft: 'bg-muted' },
  in_progress: { label: 'Berjalan', dot: 'bg-primary', text: 'text-primary', soft: 'bg-primary/10' },
  completed: { label: 'Selesai', dot: 'bg-success', text: 'text-success', soft: 'bg-success/10' },
  pending: { label: 'Tertunda', dot: 'bg-warning', text: 'text-warning', soft: 'bg-warning/10' },
};
