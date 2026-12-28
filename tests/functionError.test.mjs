import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
});

const { toInvokeError } = await vite.ssrLoadModule('/src/lib/functionError.ts');

after(async () => {
  await vite.close();
});

test('pesan error dari body JSON fungsi dipakai', async () => {
  const error = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    name: 'FunctionsHttpError',
    context: new Response(JSON.stringify({ error: 'Email tidak terdaftar di sistem.' }), { status: 404 }),
  });
  const result = await toInvokeError(error);
  assert.equal(result.message, 'Email tidak terdaftar di sistem.');
});

test('context yang bukan Response tidak lagi melempar context.json is not a function', async () => {
  const error = Object.assign(new Error('Failed to send a request to the Edge Function'), {
    name: 'FunctionsFetchError',
    context: new TypeError('Failed to fetch'),
  });
  const result = await toInvokeError(error);
  assert.equal(result.message, 'Tidak dapat terhubung ke layanan. Coba lagi beberapa saat lagi.');
});

test('body non-JSON dari gateway jatuh ke pesan aman', async () => {
  const error = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    name: 'FunctionsHttpError',
    context: new Response('<html>Bad Gateway</html>', { status: 502 }),
  });
  const result = await toInvokeError(error);
  assert.equal(result.message, 'Edge Function returned a non-2xx status code');
});

test('kode NOT_FOUND dari gateway diterjemahkan', async () => {
  const error = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    name: 'FunctionsHttpError',
    context: new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' }), { status: 404 }),
  });
  const result = await toInvokeError(error);
  assert.equal(result.message, 'Layanan yang dibutuhkan belum tersedia di server.');
});
