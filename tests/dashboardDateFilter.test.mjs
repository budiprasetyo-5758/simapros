import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
});

const { createDefaultDashboardDateFilter, describeDashboardDateFilter, matchesDashboardDateFilter } =
  await vite.ssrLoadModule('/src/lib/dashboardDateFilter.ts');

after(async () => {
  await vite.close();
});

const base = createDefaultDashboardDateFilter(new Date(2026, 11, 17));

test('mode semua tanggal menerima tanggal apa pun', () => {
  assert.equal(matchesDashboardDateFilter('2024-01-01T00:00:00Z', base), true);
  assert.equal(matchesDashboardDateFilter(null, base), true);
});

test('filter bulanan hanya meloloskan bulan terpilih', () => {
  const filter = { ...base, mode: 'month', month: '2026-12' };
  assert.equal(matchesDashboardDateFilter('2026-12-05T10:00:00Z', filter), true);
  assert.equal(matchesDashboardDateFilter('2026-11-30T10:00:00Z', filter), false);
});

test('filter harian hanya meloloskan tanggal terpilih', () => {
  const filter = { ...base, mode: 'day', month: '2026-12', day: '2026-12-05' };
  assert.equal(matchesDashboardDateFilter('2026-12-05T10:00:00Z', filter), true);
  assert.equal(matchesDashboardDateFilter('2026-12-06T10:00:00Z', filter), false);
});

test('filter rentang inklusif dari tanggal awal sampai akhir', () => {
  const filter = { ...base, mode: 'range', month: '2026-12', start: '2026-12-10', end: '2026-12-29' };
  assert.equal(matchesDashboardDateFilter('2026-12-10T00:00:00Z', filter), true);
  assert.equal(matchesDashboardDateFilter('2026-12-20T10:00:00Z', filter), true);
  assert.equal(matchesDashboardDateFilter('2026-12-29T23:59:00Z', filter), true);
  assert.equal(matchesDashboardDateFilter('2026-12-09T10:00:00Z', filter), false);
  assert.equal(matchesDashboardDateFilter('2026-12-30T10:00:00Z', filter), false);
});

test('rentang terbalik dan batas kosong tetap ditangani', () => {
  const reversed = { ...base, mode: 'range', start: '2026-12-29', end: '2026-12-10' };
  assert.equal(matchesDashboardDateFilter('2026-12-15T08:00:00Z', reversed), true);
  assert.equal(matchesDashboardDateFilter('2026-12-30T08:00:00Z', reversed), false);

  const startOnly = { ...base, mode: 'range', start: '2026-12-10', end: '' };
  assert.equal(matchesDashboardDateFilter('2027-01-01T08:00:00Z', startOnly), true);
  assert.equal(matchesDashboardDateFilter('2026-12-09T08:00:00Z', startOnly), false);
});

test('tanggal tidak valid tidak lolos filter aktif', () => {
  const filter = { ...base, mode: 'month', month: '2026-12' };
  assert.equal(matchesDashboardDateFilter(null, filter), false);
  assert.equal(matchesDashboardDateFilter('', filter), false);
});

test('ringkasan filter untuk chip di header', () => {
  assert.equal(describeDashboardDateFilter(base), '');
  assert.equal(describeDashboardDateFilter({ ...base, mode: 'month', month: '2026-12' }), 'Desember 2026');
  assert.equal(
    describeDashboardDateFilter({ ...base, mode: 'day', month: '2026-12', day: '2026-12-05' }),
    '5 Des 2026',
  );
  assert.equal(
    describeDashboardDateFilter({ ...base, mode: 'range', start: '2026-12-10', end: '2026-12-29' }),
    '10 Des 2026 s/d 29 Des 2026',
  );
});
