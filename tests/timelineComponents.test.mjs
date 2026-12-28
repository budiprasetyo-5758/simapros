import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';

const vite = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
});

const { TaskTimeline } = await vite.ssrLoadModule('/src/components/timeline/TaskTimeline.tsx');

after(async () => {
  await vite.close();
});

const task = (overrides = {}) => ({
  id: 't1',
  project_id: 'p1',
  name: 'Rapat koordinasi',
  description: '',
  pic: 'Rani',
  start_date: '2026-01-10',
  end_date: '2026-01-20',
  progress: 40,
  status: 'in_progress',
  wbs_number: '1.1',
  monev: 'Mingguan',
  phase: 'Pelaksanaan',
  ...overrides,
});

const props = (tasks) => ({
  tasks,
  projectStartDate: '2026-01-01',
  projectEndDate: '2026-03-31',
  canEdit: true,
  canRequestEdit: false,
  editMode: false,
  showDetail: false,
  editedTasks: {},
  onFieldChange: () => undefined,
  onOpenTask: () => undefined,
  onRequestEdit: () => undefined,
  onRequestDeleteTask: () => undefined,
  isRequestPending: () => false,
  onDeleteTask: () => undefined,
  onAddTaskToPhase: () => undefined,
  onAddSubtask: () => undefined,
  onDeletePhase: () => undefined,
});

test('TaskTimeline renders phases, bars and stats', () => {
  const html = renderToString(
    createElement(TaskTimeline, props([task(), task({ id: 't2', wbs_number: '1.2', parent_task_id: 't1', start_date: '2026-01-21', end_date: '2026-01-25' })])),
  );
  assert.match(html, /Total Tugas/);
  assert.match(html, /Pelaksanaan/);
  assert.match(html, /Rapat koordinasi/);
  assert.match(html, /PIC:/);
  assert.match(html, /Rani/);
  assert.match(html, /Bulanan/);
  // Month view header: month group + M1 (1 – 7 Jan) chunk labels.
  assert.match(html, /Januari 2026/);
  assert.match(html, /M1/);
  assert.match(html, /\(1 – 7 Jan\)/);
});

test('TaskTimeline tolerates tasks without dates and empty projects', () => {
  const undated = renderToString(
    createElement(TaskTimeline, props([task({ start_date: '', end_date: '', phase: '' })])),
  );
  assert.match(undated, /Tanpa fase|Rapat koordinasi/);

  const empty = renderToString(createElement(TaskTimeline, props([])));
  assert.doesNotMatch(empty, /Rapat koordinasi/);
});
