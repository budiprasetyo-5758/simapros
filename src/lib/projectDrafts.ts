export interface ProjectDraftRecord<T> {
  id: string;
  formData: T;
  attachmentFile: File | null;
  updatedAt: number;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeAttachment(value: unknown): File | null {
  return typeof File !== 'undefined' && value instanceof File ? value : null;
}

export function createDraftId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Normalizes IndexedDB draft values into a newest-first list while keeping
 * compatibility with the previous single-draft record shape.
 */
export function normalizeStoredDrafts<T>(raw: unknown, fallbackTimestamp = Date.now()): ProjectDraftRecord<T>[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is Record<string, unknown> => (
        isObjectRecord(item)
        && typeof item.id === 'string'
        && item.id.trim().length > 0
        && 'formData' in item
      ))
      .map((item) => ({
        id: item.id as string,
        formData: item.formData as T,
        attachmentFile: normalizeAttachment(item.attachmentFile),
        updatedAt: typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
          ? item.updatedAt
          : fallbackTimestamp,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  if (isObjectRecord(raw) && 'formData' in raw) {
    return [
      {
        id: 'legacy-draft',
        formData: raw.formData as T,
        attachmentFile: normalizeAttachment(raw.attachmentFile),
        updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
          ? raw.updatedAt
          : fallbackTimestamp,
      },
    ];
  }

  return [];
}

export function upsertDraftRecord<T>(
  drafts: ProjectDraftRecord<T>[],
  record: ProjectDraftRecord<T>,
): ProjectDraftRecord<T>[] {
  const next = drafts.filter((draft) => draft.id !== record.id);
  return [record, ...next].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function removeDraftRecord<T>(
  drafts: ProjectDraftRecord<T>[],
  draftId: string,
): ProjectDraftRecord<T>[] {
  return drafts.filter((draft) => draft.id !== draftId);
}
