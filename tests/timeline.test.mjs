import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
});

const timeline = await vite.ssrLoadModule('/src/lib/timeline/index.ts');

after(async () => {
  await vite.close();
});

const task = (overrides = {}) => ({
  id: overrides.id ?? 't1',
  project_id: 'p1',
  name: 'Task',
  description: '',
  pic: '',
  start_date: '2026-01-10',
  end_date: '2026-01-20',
  progress: 0,
  status: 'not_started',
  wbs_number: '1',
  monev: '',
  phase: 'planning',
  ...overrides,
});

test('parseLocalDate keeps the wall-clock day', () => {
  const date = timeline.parseLocalDate('2026-03-01');
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 2);
  assert.equal(date.getDate(), 1);
  assert.equal(timeline.toISODate(date), '2026-03-01');
  assert.equal(timeline.parseLocalDate(''), null);
  assert.equal(timeline.parseLocalDate(null), null);
});

test('buildTimelineScale covers the whole range without gaps', () => {
  const scale = timeline.buildTimelineScale('month', '2026-01-15', '2026-03-10');
  assert.equal(scale.totalDays, 90); // snapped to Jan 1 - Mar 31
  assert.equal(scale.width, 90 * scale.dayWidth);
  assert.deepEqual(
    scale.columns.map((c) => c.key),
    ['2026-01', '2026-02', '2026-03'],
  );
  assert.deepEqual(
    scale.ticks.map((c) => c.label),
    ['M1', 'M2', 'M3', 'M4', 'M5', 'M1', 'M2', 'M3', 'M4', 'M1', 'M2', 'M3', 'M4', 'M5'],
  );
  assert.equal(scale.ticks[0].subLabel, '1 – 7 Jan');
  assert.equal(scale.ticks[4].subLabel, '29 – 31 Jan');
  assert.equal(
    scale.columns.reduce((sum, c) => sum + c.span, 0),
    scale.totalDays,
  );
  assert.equal(
    scale.ticks.reduce((sum, c) => sum + c.span, 0),
    scale.totalDays,
  );
});

test('week and day modes pick the right granularity', () => {
  const week = timeline.buildTimelineScale('week', '2026-01-15', '2026-02-15');
  assert.equal(week.totalDays, 35); // snapped to Mon 12 Jan - Sun 15 Feb
  assert.equal(week.columns.length, 5);
  assert.equal(week.ticks.length, 0);
  assert.equal(week.columns[0].start.getDay(), 1, 'weeks start on Monday');
  assert.match(week.columns[0].label, /^W\d+$/);
  assert.equal(week.columns[0].subLabel, '12 Jan – 18 Jan');

  const day = timeline.buildTimelineScale('day', '2026-01-15', '2026-01-20');
  assert.equal(day.totalDays, 6);
  assert.equal(day.columns.length, 6);
  assert.equal(day.ticks.length, 0);
  assert.equal(day.dayWidth, 88);
  assert.equal(day.columns[0].key, '2026-01-15');
  assert.equal(day.columns[0].label, 'Kam');
  assert.equal(day.columns[0].subLabel, '15 Jan');
});

test('buildTimelineScale survives a reversed or empty range', () => {
  const scale = timeline.buildTimelineScale('week', '2026-05-10', '2026-05-01');
  assert.equal(scale.totalDays, 7);
  assert.equal(scale.width, 7 * scale.dayWidth);
});

test('includeDate widens the day range to keep today visible', () => {
  const scale = timeline.buildTimelineScale('day', '2026-01-10', '2026-01-20', {
    includeDate: new Date(2026, 0, 25),
  });
  assert.equal(scale.totalDays, 16);
  assert.equal(timeline.getTodayOffset(scale, new Date(2026, 0, 25)), 15 * scale.dayWidth);
});

test('getBarGeometry clamps, clips and skips tasks without dates', () => {
  const scale = timeline.buildTimelineScale('day', '2026-01-10', '2026-01-20');

  const inside = timeline.getBarGeometry(
    { start_date: '2026-01-12', end_date: '2026-01-14' },
    scale,
  );
  assert.equal(inside.left, 2 * scale.dayWidth);
  assert.equal(inside.width, 3 * scale.dayWidth);
  assert.equal(inside.clippedStart, false);
  assert.equal(inside.clippedEnd, false);

  const before = timeline.getBarGeometry(
    { start_date: '2026-01-01', end_date: '2026-01-11' },
    scale,
  );
  assert.equal(before.left, 0);
  assert.equal(before.width, 2 * scale.dayWidth);
  assert.equal(before.clippedStart, true);

  const after = timeline.getBarGeometry(
    { start_date: '2026-01-18', end_date: '2026-02-02' },
    scale,
  );
  assert.equal(after.left, 8 * scale.dayWidth);
  assert.equal(after.width, 3 * scale.dayWidth);
  assert.equal(after.clippedEnd, true);

  assert.equal(
    timeline.getBarGeometry({ start_date: '2026-03-01', end_date: '2026-03-02' }, scale),
    null,
  );
  assert.equal(timeline.getBarGeometry({ start_date: '', end_date: '' }, scale), null);
  assert.equal(timeline.getBarGeometry({ start_date: '2026-01-10', end_date: '' }, scale), null);
});

test('getBarGeometry puts a one-day task at exactly one column', () => {
  const scale = timeline.buildTimelineScale('week', '2026-01-10', '2026-01-20');
  const bar = timeline.getBarGeometry(
    { start_date: '2026-01-12', end_date: '2026-01-12' },
    scale,
  );
  assert.equal(bar.width, scale.dayWidth);
});

test('getTodayOffset only returns a position inside the range', () => {
  const scale = timeline.buildTimelineScale('day', '2026-01-10', '2026-01-20');
  assert.equal(timeline.getTodayOffset(scale, new Date(2026, 0, 12)), 2 * scale.dayWidth);
  assert.equal(timeline.getTodayOffset(scale, new Date(2026, 0, 1)), null);
  assert.equal(timeline.getTodayOffset(scale, new Date(2026, 1, 1)), null);
});

test('computeProjectSummary counts statuses, progress and lateness', () => {
  const summary = timeline.computeProjectSummary(
    [
      task({ id: 'a', status: 'completed', progress: 100 }),
      task({ id: 'b', status: 'in_progress', progress: 50 }),
      task({ id: 'c', status: 'not_started', progress: 0, end_date: '2026-01-01' }),
      task({ id: 'd', status: 'pending', progress: 0, start_date: '2026-02-01', end_date: '2026-02-10' }),
    ],
    new Date(2026, 0, 15),
  );

  assert.equal(summary.total, 4);
  assert.equal(summary.completed, 1);
  assert.equal(summary.inProgress, 1);
  assert.equal(summary.notStarted, 1);
  assert.equal(summary.pending, 1);
  assert.equal(summary.averageProgress, 38);
  assert.equal(summary.overdueCount, 1);
  assert.equal(summary.startDate, '2026-01-10');
  assert.equal(summary.endDate, '2026-02-10');
  assert.equal(summary.durationDays, 32);
});

test('computeProjectSummary handles an empty project', () => {
  const summary = timeline.computeProjectSummary([]);
  assert.equal(summary.total, 0);
  assert.equal(summary.averageProgress, 0);
  assert.equal(summary.durationDays, 0);
  assert.equal(summary.startDate, null);
});

test('getTaskBarToken follows status, not phase, and overdue only for unfinished tasks', () => {
  const today = new Date(2026, 0, 15);
  const tone = (overrides) => timeline.getTaskBarToken(task(overrides), today);

  assert.equal(tone({ status: 'completed', end_date: '2026-01-01' }), timeline.TASK_BAR_TOKENS.completed);
  assert.equal(tone({ status: 'in_progress', end_date: '2026-01-20' }), timeline.TASK_BAR_TOKENS.in_progress);
  assert.equal(tone({ status: 'pending', end_date: '2026-01-20' }), timeline.TASK_BAR_TOKENS.pending);
  assert.equal(tone({ status: 'not_started', end_date: '2026-01-20' }), timeline.TASK_BAR_TOKENS.not_started);
  assert.equal(tone({ status: 'not_started', end_date: '2026-01-01' }), timeline.TASK_BAR_TOKENS.overdue);
  assert.equal(tone({ status: 'pending', end_date: '2026-01-01' }), timeline.TASK_BAR_TOKENS.pending);
  assert.equal(tone({ status: 'in_progress', end_date: '2026-01-15' }), timeline.TASK_BAR_TOKENS.in_progress);
  assert.equal(timeline.getTaskBarToken(task({ phase: 'execution' }), today), timeline.TASK_BAR_TOKENS.not_started);
});

test('buildWbsTree sorts naturally, nests subtasks and summarises phases', () => {
  const tree = timeline.buildWbsTree([
    task({ id: 'b', wbs_number: '2', phase: 'execution', created_at: '2026-01-02', start_date: '2026-02-01', end_date: '2026-02-05' }),
    task({ id: 'a', wbs_number: '10', phase: 'execution', created_at: '2026-01-01', start_date: '2026-01-05', end_date: '2026-01-10' }),
    task({ id: 'a1', wbs_number: '10.1', phase: 'execution', parent_task_id: 'a', start_date: '2026-01-20', end_date: '2026-01-25' }),
    task({ id: 'p', wbs_number: '1', phase: 'planning', created_at: '2025-12-01', start_date: '2025-12-10', end_date: '2025-12-20' }),
    task({ id: 'u', wbs_number: '3', phase: '', start_date: '', end_date: '' }),
  ]);

  assert.deepEqual(tree.phases.map((p) => p.phase), ['planning', 'execution']);
  assert.deepEqual(tree.phases[1].rows.map((r) => r.task.id), ['b', 'a']);
  assert.deepEqual(tree.phases[1].rows[1].subtasks.map((t) => t.id), ['a1']);
  assert.equal(tree.phases[1].startDate, '2026-01-05');
  assert.equal(tree.phases[1].endDate, '2026-02-05');
  assert.equal(tree.phases[1].taskCount, 3);
  assert.deepEqual(tree.ungrouped.map((r) => r.task.id), ['u']);
  assert.equal(tree.ungrouped[0].task.phase, '');
});

test('buildWbsTree gives every phase its own colour', () => {
  const tree = timeline.buildWbsTree([
    task({ id: 'a', phase: 'planning' }),
    task({ id: 'b', phase: 'execution' }),
    task({ id: 'c', phase: 'Present' }),
    task({ id: 'd', phase: 'testing' }),
  ]);

  const bars = tree.phases.map((group) => group.color.bar);
  assert.equal(tree.phases.length, 4);
  assert.equal(new Set(bars).size, 4, 'no two phases share a swatch');
});

test('getPhaseColorToken is stable and maps known phases', () => {
  assert.equal(timeline.getPhaseColorToken({ phase: 'Pelaksanaan' }), timeline.PHASE_COLOR_TOKENS[1]);
  assert.equal(timeline.getPhaseColorToken({ phase: 'planning' }), timeline.PHASE_COLOR_TOKENS[0]);
  assert.equal(
    timeline.getPhaseColorToken({ phase: 'Pengadaan' }),
    timeline.getPhaseColorToken({ phase: ' pengadaan ' }),
  );
  assert.ok(timeline.getPhaseColorToken({ phase: '' }).bar.startsWith('bg-chart-'));
});
