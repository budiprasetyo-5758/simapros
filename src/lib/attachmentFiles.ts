// Satu nilai attachment bisa berisi satu URL atau JSON array URL (multi-file).
export function parseAttachmentUrls(value?: string | null): string[] {
  if (!value) return [];
  const trimmed = value.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
      }
    } catch {
      // Bukan JSON yang valid, perlakukan sebagai URL tunggal.
    }
  }
  return [trimmed];
}

export function serializeAttachmentUrls(urls: string[]): string {
  const unique = [...new Set(urls.filter(Boolean))];
  if (unique.length <= 1) return unique[0] ?? '';
  return JSON.stringify(unique);
}

export function attachmentFileName(url: string): string {
  const path = url.split('?')[0];
  return decodeURIComponent(path.split('/').pop() || url);
}
