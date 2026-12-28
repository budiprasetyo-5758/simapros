import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';

const vite = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
  resolve: {
    alias: {
      'react-router-dom': fileURLToPath(new URL('./stubs/react-router-dom.mjs', import.meta.url)),
    },
  },
});

const { ProjectCard } = await vite.ssrLoadModule('/src/components/dashboard/ProjectCard.tsx');

after(async () => {
  await vite.close();
});

const project = (overrides = {}) => ({
  id: 'p1',
  title: 'Proyek Uji',
  description: '',
  unit: 'IT',
  requester_id: 'u1',
  requester_name: 'Budi',
  status: 'approved',
  priority: 'medium',
  project_stage: 'execution',
  stage_notes: { planning: '', execution: '', evaluation: '', followup: '' },
  update_requested: false,
  created_at: '2026-01-02T00:00:00.000Z',
  updated_at: '2026-01-02T00:00:00.000Z',
  progress_status: 'in_progress',
  project_obstacles: [],
  ...overrides,
});

const renderCard = (data) => renderToString(createElement(ProjectCard, { project: data }));

test('status progres valid tetap menampilkan badge dan ikon', () => {
  const html = renderCard(project());
  assert.match(html, /Proyek Uji/);
  assert.match(html, /Aktif/);
  assert.match(html, /<svg/);
});

test('status progres di luar mapping tidak membuat kartu crash', () => {
  for (const value of ['not_started', 'unknown', '', null, undefined]) {
    const html = renderCard(project({ progress_status: value }));
    assert.match(html, /Proyek Uji/);
    assert.doesNotMatch(html, /Aktif|Pending|Selesai/);
  }
});

test('prioritas dan relasi penilaian tidak valid tidak membuat kartu crash', () => {
  const html = renderCard(project({
    priority: 'weird',
    current_priority_assessment: {
      id: 'a1',
      calculated_recommendation: 'tidak-dikenal',
      final_decision: 'tidak-dikenal',
      priority_quadrant: 'tidak-dikenal',
    },
  }));
  assert.match(html, /Proyek Uji/);
});
