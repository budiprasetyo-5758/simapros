import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
});

const { getVirtualRange } = await vite.ssrLoadModule('/src/lib/virtualList.ts');

after(async () => {
  await vite.close();
});

test('rentang kosong saat tidak ada item', () => {
  assert.deepEqual(getVirtualRange({ count: 0, itemHeight: 100, scrollTop: 0, viewportHeight: 400 }), { start: 0, end: 0 });
});

test('rentang mengikuti posisi scroll dengan overscan', () => {
  assert.deepEqual(getVirtualRange({ count: 100, itemHeight: 100, scrollTop: 1000, viewportHeight: 300 }), {
    start: 8,
    end: 15,
  });
});

test('rentang dibatasi jumlah item', () => {
  assert.deepEqual(getVirtualRange({ count: 12, itemHeight: 100, scrollTop: 0, viewportHeight: 300, overscan: 1 }), {
    start: 0,
    end: 5,
  });
  assert.deepEqual(getVirtualRange({ count: 12, itemHeight: 100, scrollTop: 1000, viewportHeight: 300 }), {
    start: 8,
    end: 12,
  });
});
