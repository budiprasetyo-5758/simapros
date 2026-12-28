import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
});

const { isValidEmail, validateNewPassword } = await vite.ssrLoadModule('/src/lib/passwordReset.ts');

after(async () => {
  await vite.close();
});

test('format email valid diterima', () => {
  assert.equal(isValidEmail('nama@gmail.com'), true);
  assert.equal(isValidEmail('  nama@domain.co.id  '), true);
});

test('format email tidak valid ditolak', () => {
  for (const value of ['', 'nama', 'nama@', '@gmail.com', 'nama@gmail', 'nama @gmail.com']) {
    assert.equal(isValidEmail(value), false, value);
  }
});

test('password baru minimal 6 karakter', () => {
  assert.equal(validateNewPassword('12345', '12345'), 'Password baru minimal 6 karakter.');
});

test('konfirmasi password harus cocok', () => {
  assert.equal(validateNewPassword('rahasia1', 'rahasia2'), 'Konfirmasi password tidak cocok.');
});

test('password dan konfirmasi valid lolos', () => {
  assert.equal(validateNewPassword('rahasia1', 'rahasia1'), null);
});
