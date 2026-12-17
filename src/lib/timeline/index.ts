import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  format,
  getISOWeek,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import type { GanttTask } from '@/types/project';

/**
 * Parse `yyyy-MM-dd` as local midnight. `new Date('2026-03-01')` is UTC and
 * shifts a day in negative offsets, so we never let the platform parse it.
 */
export function parseLocalDate(value: string | Date | null | undefined): Date | null {
  if (value instanceof Date) {
    return isNaN(value.getTime())
      ? null
      : new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  if (!value) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match) {
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return isNaN(date.getTime()) ? null : date;
  }

  const parsed = new Date(value);
  return isNaN(parsed.getTime())
    ? null
    : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export function toISODate(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export type TimelineViewMode = 'month' | 'week' | 'day';

export interface TimelineColumn {
  key: string;
  label: string;
  subLabel?: string;
  shortLabel: string;
  start: Date;
  end: Date;
  span: number;
  width: number;
}

export interface TimelineScale {
  mode: TimelineViewMode;
  rangeStart: Date;
  rangeEnd: Date;
  dayWidth: number;
  totalDays: number;
  width: number;
  columns: TimelineColumn[];
  ticks: TimelineColumn[];
  tickWidth: number;
}

// Wide enough that the date labels from the reference design stay readable;
// the grid scrolls horizontally instead of squeezing the header.
const DAY_WIDTH: Record<TimelineViewMode, number> = {
  month: 22,
  week: 20,
  day: 88,
};

const shortDate = (date: Date) => format(date, 'd MMM', { locale: localeId });

function makeColumn(
  key: string,
  label: string,
  start: Date,
  end: Date,
  dayWidth: number,
  subLabel?: string,
): TimelineColumn {
  const span = differenceInCalendarDays(end, start) + 1;
  return { key, label, subLabel, shortLabel: label, start, end, span, width: span * dayWidth };
}

function buildMonthGroups(start: Date, end: Date, dayWidth: number): TimelineColumn[] {
  const columns: TimelineColumn[] = [];
  let cursor = startOfMonth(start);

  for (let i = 0; i < 600 && cursor <= end; i++) {
    const next = startOfMonth(addMonths(cursor, 1));
    const monthEnd = addDays(next, -1);
    const clippedStart = cursor < start ? start : cursor;
    const clippedEnd = monthEnd > end ? end : monthEnd;
    columns.push(
      makeColumn(
        format(cursor, 'yyyy-MM'),
        format(cursor, 'MMMM yyyy', { locale: localeId }),
        clippedStart,
        clippedEnd,
        dayWidth,
      ),
    );
    cursor = next;
  }

  return columns;
}

/** `M1 (1 – 7 Mei)` style chunks: every month split into 7-day blocks. */
function buildMonthChunks(start: Date, end: Date, dayWidth: number): TimelineColumn[] {
  const chunks: TimelineColumn[] = [];
  let monthCursor = startOfMonth(start);

  for (let i = 0; i < 600 && monthCursor <= end; i++) {
    const nextMonth = startOfMonth(addMonths(monthCursor, 1));
    const monthEnd = addDays(nextMonth, -1);
    let cursor = monthCursor;

    for (let week = 0; week < 5 && cursor <= monthEnd; week++) {
      const chunkEnd = addDays(cursor, 6);
      const clippedStart = cursor < start ? start : cursor;
      const clippedEnd = chunkEnd > monthEnd ? monthEnd : chunkEnd;
      chunks.push(
        makeColumn(
          `chunk-${format(cursor, 'yyyy-MM-dd')}`,
          `M${week + 1}`,
          clippedStart,
          clippedEnd,
          dayWidth,
          `${format(clippedStart, 'd')} – ${shortDate(clippedEnd)}`,
        ),
      );
      cursor = addDays(clippedEnd, 1);
    }

    monthCursor = nextMonth;
  }

  return chunks;
}

function buildWeekGroups(start: Date, end: Date, dayWidth: number): TimelineColumn[] {
  const columns: TimelineColumn[] = [];
  let cursor = startOfWeek(start, { weekStartsOn: 1 });

  for (let i = 0; i < 600 && cursor <= end; i++) {
    const weekEnd = addDays(cursor, 6);
    const clippedEnd = weekEnd > end ? end : weekEnd;
    columns.push(
      makeColumn(
        `week-${format(cursor, 'yyyy-MM-dd')}`,
        `W${getISOWeek(cursor)}`,
        cursor,
        clippedEnd,
        dayWidth,
        `${shortDate(cursor)} – ${shortDate(clippedEnd)}`,
      ),
    );
    cursor = addDays(weekEnd, 1);
  }

  return columns;
}

function buildDayColumns(start: Date, end: Date, dayWidth: number): TimelineColumn[] {
  const columns: TimelineColumn[] = [];
  let cursor = start;

  for (let i = 0; i < 3000 && cursor <= end; i++) {
    columns.push(
      makeColumn(
        format(cursor, 'yyyy-MM-dd'),
        format(cursor, 'EEE', { locale: localeId }),
        cursor,
        cursor,
        dayWidth,
        format(cursor, 'd MMM', { locale: localeId }),
      ),
    );
    cursor = addDays(cursor, 1);
  }

  return columns;
}

export function buildTimelineScale(
  mode: TimelineViewMode,
  rangeStart: string | Date,
  rangeEnd: string | Date,
  options?: { includeDate?: Date },
): TimelineScale {
  const parsedStart = parseLocalDate(rangeStart);
  const rawEnd = parseLocalDate(rangeEnd);
  const include = parseLocalDate(options?.includeDate ?? null);
  let rangeFrom = parsedStart ?? include ?? new Date();
  let rangeTo = rawEnd && rawEnd >= rangeFrom ? rawEnd : rangeFrom;
  if (include && include < rangeFrom) rangeFrom = include;
  if (include && include > rangeTo) rangeTo = include;

  // Snap to calendar boundaries so no header cell is a broken half-label.
  if (mode === 'month') {
    rangeFrom = startOfMonth(rangeFrom);
    rangeTo = endOfMonth(rangeTo);
  } else if (mode === 'week') {
    rangeFrom = startOfWeek(rangeFrom, { weekStartsOn: 1 });
    rangeTo = endOfWeek(rangeTo, { weekStartsOn: 1 });
  }

  const dayWidth = DAY_WIDTH[mode];
  const totalDays = differenceInCalendarDays(rangeTo, rangeFrom) + 1;
  const columns =
    mode === 'month'
      ? buildMonthGroups(rangeFrom, rangeTo, dayWidth)
      : mode === 'week'
        ? buildWeekGroups(rangeFrom, rangeTo, dayWidth)
        : buildDayColumns(rangeFrom, rangeTo, dayWidth);
  const ticks =
    mode === 'month' ? buildMonthChunks(rangeFrom, rangeTo, dayWidth) : [];

  return {
    mode,
    rangeStart: rangeFrom,
    rangeEnd: rangeTo,
    dayWidth,
    totalDays,
    width: totalDays * dayWidth,
    columns,
    ticks,
    tickWidth: dayWidth,
  };
}

export interface BarGeometry {
  left: number;
  width: number;
  /** True when the task starts before the visible range. */
  clippedStart: boolean;
  /** True when the task ends after the visible range. */
  clippedEnd: boolean;
}

export function getBarGeometry(
  task: Pick<GanttTask, 'start_date' | 'end_date'>,
  scale: TimelineScale,
): BarGeometry | null {
  const start = parseLocalDate(task.start_date);
  const end = parseLocalDate(task.end_date);
  if (!start || !end) return null;

  const from = start <= end ? start : end;
  const to = start <= end ? end : start;
  const rawStart = differenceInCalendarDays(from, scale.rangeStart);
  const rawEnd = differenceInCalendarDays(to, scale.rangeStart);

  if (rawEnd < 0 || rawStart >= scale.totalDays) return null;

  const left = clamp(rawStart, 0, scale.totalDays) * scale.dayWidth;
  const right = (clamp(rawEnd, 0, scale.totalDays - 1) + 1) * scale.dayWidth;

  return {
    left,
    width: Math.max(right - left, 2),
    clippedStart: rawStart < 0,
    clippedEnd: rawEnd >= scale.totalDays,
  };
}

export function getTodayOffset(scale: TimelineScale, today: Date = new Date()): number | null {
  const offset = differenceInCalendarDays(parseLocalDate(today) ?? today, scale.rangeStart);
  if (offset < 0 || offset >= scale.totalDays) return null;
  return offset * scale.dayWidth;
}

export function getDurationDays(
  start: string | Date | null | undefined,
  end: string | Date | null | undefined,
): number {
  const from = parseLocalDate(start);
  const to = parseLocalDate(end);
  if (!from || !to) return 0;
  return Math.abs(differenceInCalendarDays(to, from)) + 1;
}

export interface ProjectSummary {
  total: number;
  completed: number;
  inProgress: number;
  notStarted: number;
  pending: number;
  averageProgress: number;
  durationDays: number;
  startDate: string | null;
  endDate: string | null;
  overdueCount: number;
}

export function isTaskOverdue(
  task: Pick<GanttTask, 'end_date' | 'status'>,
  today: Date = new Date(),
): boolean {
  const end = parseLocalDate(task.end_date);
  return end !== null && task.status !== 'completed' && end < (parseLocalDate(today) ?? today);
}

export function computeProjectSummary(
  tasks: Pick<GanttTask, 'start_date' | 'end_date' | 'progress' | 'status'>[],
  today: Date = new Date(),
): ProjectSummary {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const inProgress = tasks.filter((t) => t.status === 'in_progress').length;
  const notStarted = tasks.filter((t) => t.status === 'not_started').length;
  const pending = tasks.filter((t) => t.status === 'pending').length;
  const averageProgress =
    total > 0
      ? Math.round(tasks.reduce((sum, t) => sum + (Number.isFinite(t.progress) ? t.progress : 0), 0) / total)
      : 0;

  const starts = tasks
    .map((t) => parseLocalDate(t.start_date))
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime());
  const ends = tasks
    .map((t) => parseLocalDate(t.end_date))
    .filter((d): d is Date => d !== null)
    .sort((a, b) => b.getTime() - a.getTime());
  const startDate = starts[0] ?? null;
  const endDate = ends[0] ?? null;
  const todayDate = parseLocalDate(today) ?? today;

  return {
    total,
    completed,
    inProgress,
    notStarted,
    pending,
    averageProgress,
    durationDays: startDate && endDate ? getDurationDays(startDate, endDate) : 0,
    startDate: startDate ? toISODate(startDate) : null,
    endDate: endDate ? toISODate(endDate) : null,
    overdueCount: tasks.filter((t) => isTaskOverdue(t, todayDate)).length,
  };
}

export interface PhaseColorToken {
  bar: string;
  soft: string;
  border: string;
  text: string;
  dot: string;
}

/** Tailwind class tokens per phase, centralised so purge keeps them. */
export const PHASE_COLOR_TOKENS: PhaseColorToken[] = [
  { bar: 'bg-chart-1', soft: 'bg-chart-1/15', border: 'border-chart-1/40', text: 'text-chart-1', dot: 'bg-chart-1' },
  { bar: 'bg-chart-2', soft: 'bg-chart-2/15', border: 'border-chart-2/40', text: 'text-chart-2', dot: 'bg-chart-2' },
  { bar: 'bg-chart-3', soft: 'bg-chart-3/15', border: 'border-chart-3/40', text: 'text-chart-3', dot: 'bg-chart-3' },
  { bar: 'bg-chart-4', soft: 'bg-chart-4/15', border: 'border-chart-4/40', text: 'text-chart-4', dot: 'bg-chart-4' },
  { bar: 'bg-chart-5', soft: 'bg-chart-5/15', border: 'border-chart-5/40', text: 'text-chart-5', dot: 'bg-chart-5' },
];

/** Baris fase memakai netral; fokus warna ada pada status task. */
export const NEUTRAL_PHASE_TOKEN: PhaseColorToken = {
  bar: 'bg-muted-foreground/60',
  soft: 'bg-muted',
  border: 'border-border',
  text: 'text-muted-foreground',
  dot: 'bg-muted-foreground/50',
};

export type TaskBarTone = 'completed' | 'in_progress' | 'overdue' | 'pending' | 'not_started';

/** Warna bar task mengikuti status, bukan fase. Token tema agar ikut dark mode. */
export const TASK_BAR_TOKENS: Record<TaskBarTone, PhaseColorToken> = {
  completed: { bar: 'bg-success', soft: 'bg-success/20', border: 'border-success/40', text: 'text-success', dot: 'bg-success' },
  in_progress: { bar: 'bg-primary', soft: 'bg-primary/15', border: 'border-primary/30', text: 'text-primary', dot: 'bg-primary' },
  overdue: { bar: 'bg-destructive', soft: 'bg-destructive/15', border: 'border-destructive/40', text: 'text-destructive', dot: 'bg-destructive' },
  pending: { bar: 'bg-warning', soft: 'bg-warning/15', border: 'border-warning/40', text: 'text-warning', dot: 'bg-warning' },
  not_started: { bar: 'bg-muted-foreground', soft: 'bg-muted', border: 'border-border', text: 'text-muted-foreground', dot: 'bg-muted-foreground' },
};

export function getTaskBarToken(
  task: Pick<GanttTask, 'end_date' | 'status'>,
  today: Date = new Date(),
): PhaseColorToken {
  if (task.status === 'completed') return TASK_BAR_TOKENS.completed;
  if (task.status === 'pending') return TASK_BAR_TOKENS.pending;
  if (isTaskOverdue(task, today)) return TASK_BAR_TOKENS.overdue;
  if (task.status === 'in_progress') return TASK_BAR_TOKENS.in_progress;
  return TASK_BAR_TOKENS.not_started;
}

const PHASE_ALIASES: Record<string, number> = {
  planning: 0,
  perencanaan: 0,
  execution: 1,
  pelaksanaan: 1,
  evaluation: 2,
  evaluasi: 2,
  followup: 3,
  'follow-up': 3,
  tindak_lanjut: 3,
};

export function getPhaseColorToken(task: Pick<GanttTask, 'phase'>): PhaseColorToken {
  const key = (task.phase || '').trim().toLowerCase();
  const alias = PHASE_ALIASES[key];
  if (alias !== undefined) return PHASE_COLOR_TOKENS[alias];

  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return PHASE_COLOR_TOKENS[hash % PHASE_COLOR_TOKENS.length];
}

function compareWbs(a: string, b: string): number {
  const pa = (a || '').split('.').map((part) => parseInt(part, 10));
  const pb = (b || '').split('.').map((part) => parseInt(part, 10));
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i++) {
    const av = Number.isNaN(pa[i]) ? 0 : pa[i];
    const bv = Number.isNaN(pb[i]) ? 0 : pb[i];
    if (av !== bv) return av - bv;
  }
  return 0;
}

export interface TimelineTaskRow {
  task: GanttTask;
  subtasks: GanttTask[];
}

export interface TimelinePhaseGroup {
  phase: string;
  color: PhaseColorToken;
  rows: TimelineTaskRow[];
  taskCount: number;
  completedCount: number;
  progress: number;
  startDate: string | null;
  endDate: string | null;
}

export interface TimelineTree {
  phases: TimelinePhaseGroup[];
  ungrouped: TimelineTaskRow[];
}

// Deterministic shuffle: colours look random but stay put between renders, and
// every phase in a project gets a different swatch (up to 5 phases).
function phaseTokens(seed: string): PhaseColorToken[] {
  let state = 0;
  for (let i = 0; i < seed.length; i++) state = (state * 31 + seed.charCodeAt(i)) >>> 0;
  const tokens = [...PHASE_COLOR_TOKENS];
  for (let i = tokens.length - 1; i > 0; i--) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    [tokens[i], tokens[j]] = [tokens[j], tokens[i]];
  }
  return tokens;
}

function summariseGroup(
  phase: string,
  rows: TimelineTaskRow[],
  color: PhaseColorToken,
): TimelinePhaseGroup {
  const flat = rows.flatMap((row) => [row.task, ...row.subtasks]);
  const starts = flat
    .map((t) => parseLocalDate(t.start_date))
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime());
  const ends = flat
    .map((t) => parseLocalDate(t.end_date))
    .filter((d): d is Date => d !== null)
    .sort((a, b) => b.getTime() - a.getTime());

  return {
    phase,
    color,
    rows,
    taskCount: flat.length,
    completedCount: flat.filter((t) => t.status === 'completed').length,
    progress:
      flat.length > 0
        ? Math.round(flat.reduce((sum, t) => sum + (Number.isFinite(t.progress) ? t.progress : 0), 0) / flat.length)
        : 0,
    startDate: starts[0] ? toISODate(starts[0]) : null,
    endDate: ends[0] ? toISODate(ends[0]) : null,
  };
}

const earliest = (tasks: GanttTask[]): number => {
  const times = tasks
    .map((t) => (t.created_at ? new Date(t.created_at).getTime() : NaN))
    .filter((n) => !Number.isNaN(n));
  return times.length ? Math.min(...times) : Number.MAX_SAFE_INTEGER;
};

export function buildWbsTree(tasks: GanttTask[]): TimelineTree {
  const parents = tasks
    .filter((t) => !t.parent_task_id)
    .sort((a, b) => compareWbs(a.wbs_number, b.wbs_number) || earliest([a]) - earliest([b]));
  const children = tasks.filter((t) => t.parent_task_id);

  const rows: TimelineTaskRow[] = parents.map((parent) => ({
    task: parent,
    subtasks: children
      .filter((child) => child.parent_task_id === parent.id)
      .sort((a, b) => compareWbs(a.wbs_number, b.wbs_number)),
  }));

  const grouped = new Map<string, TimelineTaskRow[]>();
  const ungrouped: TimelineTaskRow[] = [];

  rows.forEach((row) => {
    const phase = (row.task.phase || '').trim();
    if (!phase) {
      ungrouped.push(row);
      return;
    }
    const existing = grouped.get(phase);
    if (existing) existing.push(row);
    else grouped.set(phase, [row]);
  });

  const palette = phaseTokens(tasks[0]?.project_id ?? '');
  const phases = Array.from(grouped.entries())
    .sort((a, b) => earliest(a[1].flatMap((r) => [r.task, ...r.subtasks])) - earliest(b[1].flatMap((r) => [r.task, ...r.subtasks])) || a[0].localeCompare(b[0]))
    .map(([phase, phaseRows], index) =>
      summariseGroup(phase, phaseRows, palette[index % palette.length]),
    );

  return { phases, ungrouped };
}
