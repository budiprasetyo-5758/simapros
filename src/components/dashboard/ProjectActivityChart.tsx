import { useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { parseLocalDate } from '@/lib/timeline';
import { cn } from '@/lib/utils';
import type { Project } from '@/types/project';

type Metric = 'created' | 'started' | 'completed';
type Granularity = 'day' | 'week' | 'month' | 'year';

const METRICS: { key: Metric; label: string }[] = [
  { key: 'created', label: 'Proyek Masuk' },
  { key: 'started', label: 'Proyek Dikerjakan' },
  { key: 'completed', label: 'Proyek Selesai' },
];

const GRANULARITIES: { key: Granularity; label: string }[] = [
  { key: 'day', label: 'Harian' },
  { key: 'week', label: 'Mingguan' },
  { key: 'month', label: 'Bulanan' },
  { key: 'year', label: 'Tahunan' },
];

// Batas jumlah titik agar grafik tetap terbaca pada rentang data yang panjang.
const MAX_BUCKETS: Record<Granularity, number> = { day: 30, week: 26, month: 12, year: 5 };

function bucketStart(date: Date, granularity: Granularity): Date {
  if (granularity === 'day') return startOfDay(date);
  if (granularity === 'week') return startOfWeek(date, { weekStartsOn: 1 });
  if (granularity === 'month') return startOfMonth(date);
  return startOfYear(date);
}

function previousBucket(date: Date, granularity: Granularity): Date {
  if (granularity === 'day') return addDays(date, -1);
  if (granularity === 'week') return addWeeks(date, -1);
  if (granularity === 'month') return addMonths(date, -1);
  return addYears(date, -1);
}

function bucketLabel(date: Date, granularity: Granularity): string {
  if (granularity === 'year') return format(date, 'yyyy');
  if (granularity === 'month') return format(date, 'MMM yyyy', { locale: localeId });
  return format(date, 'd MMM', { locale: localeId });
}

function metricDate(project: Project, metric: Metric): string | undefined {
  if (metric === 'created') return project.created_at;
  if (metric === 'started') return project.start_date;
  return project.end_date || project.updated_at;
}

export function ProjectActivityChart({ projects }: { projects: Project[] }) {
  const [metric, setMetric] = useState<Metric>('created');
  const [granularity, setGranularity] = useState<Granularity>('month');
  const [expanded, setExpanded] = useState(true);

  const series = useMemo(() => {
    const points = projects
      .filter((project) => (metric === 'completed' ? project.progress_status === 'completed' : true))
      .map((project) => parseLocalDate(metricDate(project, metric) ?? null))
      .filter((date): date is Date => date !== null)
      .sort((a, b) => a.getTime() - b.getTime());
    if (points.length === 0) return [];

    const counts = new Map<string, number>();
    for (const point of points) {
      const key = format(bucketStart(point, granularity), 'yyyy-MM-dd');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const buckets: Date[] = [];
    let cursor = bucketStart(points[points.length - 1], granularity);
    for (let index = 0; index < MAX_BUCKETS[granularity]; index++) {
      buckets.unshift(cursor);
      cursor = previousBucket(cursor, granularity);
    }

    return buckets.map((bucket) => ({
      label: bucketLabel(bucket, granularity),
      value: counts.get(format(bucket, 'yyyy-MM-dd')) ?? 0,
    }));
  }, [projects, metric, granularity]);

  return (
    <Card className={cn("flex flex-col", expanded && "h-[300px]")}>
      <CardHeader className="shrink-0 gap-2 p-4 pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Grafik Pengerjaan Proyek</CardTitle>
          <div className="flex flex-wrap items-center gap-1">
            {expanded && METRICS.map((option) => (
              <Button
                key={option.key}
                size="sm"
                variant={metric === option.key ? 'default' : 'outline'}
                aria-pressed={metric === option.key}
                onClick={() => setMetric(option.key)}
              >
                {option.label}
              </Button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              className="gap-1.5"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              {expanded ? 'Sembunyikan' : 'Tampilkan'}
            </Button>
          </div>
        </div>
        {expanded && (
          <div className="flex flex-wrap gap-1">
            {GRANULARITIES.map((option) => (
              <Button
                key={option.key}
                size="sm"
                variant={granularity === option.key ? 'secondary' : 'ghost'}
                aria-pressed={granularity === option.key}
                onClick={() => setGranularity(option.key)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        )}
      </CardHeader>
      {expanded && (
      <CardContent className="flex min-h-0 flex-1 flex-col p-4 pt-0">
        {series.length === 0 ? (
          <p className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
            Belum ada data untuk grafik ini.
          </p>
        ) : (
          <div className="h-full min-h-0 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} tickMargin={8} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={40} />
                <Tooltip
                  formatter={(value: number) => [value, 'Proyek']}
                  contentStyle={{
                    background: 'hsl(var(--popover))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Line type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
      )}
    </Card>
  );
}
