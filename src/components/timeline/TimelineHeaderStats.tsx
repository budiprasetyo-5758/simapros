import { useState } from 'react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { CalendarClock, CheckCircle2, ListChecks, TrendingUp } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { parseLocalDate, type ProjectSummary } from '@/lib/timeline';
import type { GanttTask } from '@/types/project';

interface TimelineHeaderStatsProps {
  summary: ProjectSummary;
  periodLabel: string;
  overdueTasks?: GanttTask[];
  onOpenTask?: (task: GanttTask) => void;
}

export function TimelineHeaderStats({ summary, periodLabel, overdueTasks = [], onOpenTask }: TimelineHeaderStatsProps) {
  const [overdueOpen, setOverdueOpen] = useState(false);
  const stats = [
    {
      label: 'Total Tugas',
      value: String(summary.total),
      hint: `${summary.completed} selesai`,
      icon: ListChecks,
      tone: 'text-primary',
    },
    {
      label: 'Progress Proyek',
      value: `${summary.averageProgress}%`,
      hint: 'rata-rata seluruh tugas',
      icon: TrendingUp,
      tone: 'text-chart-2',
    },
    {
      label: 'Durasi',
      value: `${summary.durationDays} hari`,
      hint: periodLabel,
      icon: CalendarClock,
      tone: 'text-chart-4',
    },
    {
      label: 'Terlambat',
      value: String(summary.overdueCount),
      hint: summary.overdueCount > 0 ? 'klik untuk lihat daftar' : 'semua sesuai jadwal',
      icon: CheckCircle2,
      tone: summary.overdueCount > 0 ? 'text-destructive' : 'text-success',
    },
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ label, value, hint, icon: Icon, tone }) => {
          const body = (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">{label}</p>
                <Icon className={`h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />
              </div>
              <p className="mt-1 text-xl font-semibold tracking-tight text-foreground">{value}</p>
              <p className="truncate text-[11px] text-muted-foreground" title={hint}>
                {hint}
              </p>
            </>
          );
          return (
            <div key={label} className="rounded-2xl border border-border/70 bg-card p-3 shadow-sm">
              {label === 'Terlambat' && onOpenTask ? (
                <button
                  type="button"
                  onClick={() => setOverdueOpen(true)}
                  aria-haspopup="dialog"
                  className="block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {body}
                </button>
              ) : (
                body
              )}
            </div>
          );
        })}
      </div>

      <Dialog open={overdueOpen} onOpenChange={setOverdueOpen}>
        <DialogContent className="max-h-[80vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Task Terlambat ({overdueTasks.length})</DialogTitle>
          </DialogHeader>
          {overdueTasks.length === 0 ? (
            <p className="text-sm text-muted-foreground">Tidak ada task yang terlambat.</p>
          ) : (
            <div className="space-y-2">
              {overdueTasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => {
                    setOverdueOpen(false);
                    onOpenTask?.(task);
                  }}
                  className="w-full rounded-lg border border-border p-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <p className="text-sm font-medium">
                    {task.wbs_number && <span className="mr-2 text-muted-foreground">{task.wbs_number}</span>}
                    {task.name}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    PIC: <strong className="font-semibold text-foreground">{task.pic || 'belum ditentukan'}</strong>
                    {' · '}
                    Jatuh tempo {task.end_date ? format(parseLocalDate(task.end_date) ?? new Date(), 'd MMM yyyy', { locale: localeId }) : 'belum ditentukan'}
                    {' · '}
                    {task.progress}%
                  </p>
                </button>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
