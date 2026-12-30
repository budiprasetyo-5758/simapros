import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
});

const {
  normalizeStoredDrafts,
  upsertDraftRecord,
  removeDraftRecord,
} = await vite.ssrLoadModule('/src/lib/projectDrafts.ts');

after(async () => {
  await vite.close();
});

test('normalizeStoredDrafts mengonversi draft tunggal lama menjadi array', () => {
  const result = normalizeStoredDrafts(
    { formData: { title: 'Draft Lama' }, attachmentFile: null },
    1000,
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'legacy-draft');
  assert.equal(result[0].formData.title, 'Draft Lama');
  assert.equal(result[0].updatedAt, 1000);
});

test('normalizeStoredDrafts mengurutkan beberapa draft terbaru lebih dulu', () => {
  const result = normalizeStoredDrafts([
    { id: 'd1', formData: { title: 'Pertama' }, attachmentFile: null, updatedAt: 100 },
    { id: 'd2', formData: { title: 'Kedua' }, attachmentFile: null, updatedAt: 300 },
    { id: 'invalid' },
  ]);
  assert.deepEqual(result.map((d) => d.id), ['d2', 'd1']);
});

test('upsertDraftRecord menyimpan beberapa draft terpisah dan memperbarui draft yang sama', () => {
  let drafts = [];
  drafts = upsertDraftRecord(drafts, { id: 'd1', formData: { title: 'A' }, attachmentFile: null, updatedAt: 10 });
  drafts = upsertDraftRecord(drafts, { id: 'd2', formData: { title: 'B' }, attachmentFile: null, updatedAt: 20 });
  assert.deepEqual(drafts.map((d) => d.id), ['d2', 'd1']);

  drafts = upsertDraftRecord(drafts, { id: 'd1', formData: { title: 'A revisi' }, attachmentFile: null, updatedAt: 30 });
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].id, 'd1');
  assert.equal(drafts[0].formData.title, 'A revisi');
});

test('removeDraftRecord hanya menghapus draft yang dipilih', () => {
  const drafts = [
    { id: 'd1', formData: { title: 'A' }, attachmentFile: null, updatedAt: 10 },
    { id: 'd2', formData: { title: 'B' }, attachmentFile: null, updatedAt: 20 },
  ];
  const next = removeDraftRecord(drafts, 'd1');
  assert.deepEqual(next.map((d) => d.id), ['d2']);
});
