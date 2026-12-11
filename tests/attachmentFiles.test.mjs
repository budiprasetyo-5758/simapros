import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
});

const files = await vite.ssrLoadModule('/src/lib/attachmentFiles.ts');

after(async () => {
  await vite.close();
});

test('URL lama tanpa JSON dibaca sebagai satu file', () => {
  assert.deepEqual(files.parseAttachmentUrls('https://x.test/a/notulensi.pdf'), ['https://x.test/a/notulensi.pdf']);
});

test('nilai kosong menghasilkan daftar kosong', () => {
  assert.deepEqual(files.parseAttachmentUrls(''), []);
  assert.deepEqual(files.parseAttachmentUrls(null), []);
  assert.deepEqual(files.parseAttachmentUrls(undefined), []);
});

test('JSON array dibaca sebagai banyak file', () => {
  const value = JSON.stringify(['https://x.test/a.pdf', 'https://x.test/b.jpg']);
  assert.deepEqual(files.parseAttachmentUrls(value), ['https://x.test/a.pdf', 'https://x.test/b.jpg']);
});

test('JSON rusak jatuh kembali ke URL tunggal', () => {
  assert.deepEqual(files.parseAttachmentUrls('[bukan json'), ['[bukan json']);
});

test('satu file disimpan sebagai URL polos, banyak file sebagai JSON', () => {
  assert.equal(files.serializeAttachmentUrls([]), '');
  assert.equal(files.serializeAttachmentUrls(['https://x.test/a.pdf']), 'https://x.test/a.pdf');
  const two = files.serializeAttachmentUrls(['https://x.test/a.pdf', 'https://x.test/b.jpg']);
  assert.deepEqual(JSON.parse(two), ['https://x.test/a.pdf', 'https://x.test/b.jpg']);
  assert.equal(files.serializeAttachmentUrls(['https://x.test/a.pdf', 'https://x.test/a.pdf']), 'https://x.test/a.pdf');
});

test('nama file diambil dari URL terakhir tanpa query', () => {
  assert.equal(files.attachmentFileName('https://x.test/a/Berita%20Acara.pdf?token=1'), 'Berita Acara.pdf');
});
