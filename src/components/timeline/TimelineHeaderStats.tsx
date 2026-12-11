import { CalendarClock, CheckCircle2, ListChecks, TrendingUp } from 'lucide-react';
import type { ProjectSummary } from '@/lib/timeline';

interface TimelineHeaderStatsProps {
  summary: ProjectSummary;
  periodLabel: string;
}

export function TimelineHeaderStats({ summary, periodLabel }: TimelineHeaderStatsProps) {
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
      hint: summary.overdueCount > 0 ? 'perlu tindak lanjut' : 'semua sesuai jadwal',
      icon: CheckCircle2,
      tone: summary.overdueCount > 0 ? 'text-destructive' : 'text-success',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {stats.map(({ label, value, hint, icon: Icon, tone }) => (
        <div key={label} className="rounded-2xl border border-border/70 bg-card p-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <Icon className={`h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />
          </div>
          <p className="mt-1 text-xl font-semibold tracking-tight text-foreground">{value}</p>
          <p className="truncate text-[11px] text-muted-foreground" title={hint}>
            {hint}
          </p>
        </div>
      ))}
    </div>
  );
}
