import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
});

const status = await vite.ssrLoadModule('/src/lib/projectStatus.ts');

after(async () => {
  await vite.close();
});

test('PROGRESS_STATUS_META lengkap untuk keempat kolom', () => {
  assert.deepEqual(status.PROGRESS_STATUS_ORDER, ['in_progress', 'on_progress', 'on_hold', 'completed']);
  for (const key of status.PROGRESS_STATUS_ORDER) {
    const meta = status.PROGRESS_STATUS_META[key];
    assert.ok(meta.label, `${key} punya label`);
    assert.ok(meta.dot.startsWith('bg-'), `${key} punya warna dot`);
    assert.ok(meta.badge.includes('border'), `${key} punya kelas badge`);
  }
  assert.equal(Object.keys(status.PROGRESS_STATUS_META).length, status.PROGRESS_STATUS_ORDER.length);
});

test('isKnownProgressStatus hanya menerima status resmi', () => {
  assert.equal(status.isKnownProgressStatus('on_progress'), true);
  assert.equal(status.isKnownProgressStatus('archived'), false);
  assert.equal(status.isKnownProgressStatus(null), false);
});

test('progressStatusOf jatuh ke in_progress saat status kosong atau tak dikenal', () => {
  assert.equal(status.progressStatusOf({ progress_status: 'on_hold' }), 'on_hold');
  assert.equal(status.progressStatusOf({ progress_status: null }), 'in_progress');
  assert.equal(status.progressStatusOf({ progress_status: 'weird' }), 'in_progress');
});
