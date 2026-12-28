const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

export function validateNewPassword(password: string, confirm: string): string | null {
  if (password.length < 6) return 'Password baru minimal 6 karakter.';
  if (password !== confirm) return 'Konfirmasi password tidak cocok.';
  return null;
}
