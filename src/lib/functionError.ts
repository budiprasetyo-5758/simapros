function isResponseLike(value: unknown): value is Response {
  return typeof value === 'object'
    && value !== null
    && typeof (value as Response).json === 'function';
}

export async function toInvokeError(error: unknown): Promise<Error> {
  const context = (error as { context?: unknown })?.context;
  const body = isResponseLike(context) ? await context.json().catch(() => null) : null;

  if (typeof body?.error === 'string') return new Error(body.error);
  if (body?.code === 'NOT_FOUND') {
    return new Error('Layanan yang dibutuhkan belum tersedia di server.');
  }

  const name = error instanceof Error ? error.name : '';
  if (name === 'FunctionsFetchError' || name === 'FunctionsRelayError') {
    if (import.meta.env.DEV) console.error('Edge function invocation failed:', context);
    return new Error('Tidak dapat terhubung ke layanan. Coba lagi beberapa saat lagi.');
  }

  return new Error(
    error instanceof Error && error.message
      ? error.message
      : 'Gagal menghubungi server',
  );
}
