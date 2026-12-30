import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import {
  createDraftId,
  normalizeStoredDrafts,
  removeDraftRecord,
  upsertDraftRecord,
  type ProjectDraftRecord,
} from '@/lib/projectDrafts';

async function draftRequest<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('simapros-project-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('drafts', mode);
      const request = action(transaction.objectStore('drafts'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export function useProjectDraft<T>(userId: string | undefined, form: 'submission' | 'admin', initialize: () => T) {
  const { toast } = useToast();
  const [initialForm] = useState(initialize);
  const [formData, setFormData] = useState(initialForm);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [drafts, setDrafts] = useState<ProjectDraftRecord<T>[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const key = userId ? form + ':' + userId : null;
  const isDraftLoading = key !== null && key !== loadedKey;

  useEffect(() => {
    if (!key) {
      setDrafts([]);
      setActiveDraftId(null);
      setLoadedKey(null);
      return;
    }
    let active = true;
    async function restore() {
      let storedDrafts: ProjectDraftRecord<T>[] = [];
      try {
        const raw = await draftRequest<unknown>('readonly', store => store.get(key));
        storedDrafts = normalizeStoredDrafts<T>(raw);
      } catch {
        if (active) toast({ title: 'Draft tidak dapat dimuat', variant: 'destructive' });
      }
      if (active) {
        setDrafts(storedDrafts);
        setActiveDraftId(null);
        setFormData(initialForm);
        setAttachmentFile(null);
        setLoadedKey(key);
      }
    }
    void restore();
    return () => { active = false; };
  }, [key, initialForm, toast]);

  const persistDrafts = useCallback(async (storageKey: string, nextDrafts: ProjectDraftRecord<T>[]) => {
    if (nextDrafts.length === 0) {
      await draftRequest('readwrite', store => store.delete(storageKey));
      return;
    }
    await draftRequest('readwrite', store => store.put(nextDrafts, storageKey));
  }, []);

  async function saveDraft(): Promise<boolean> {
    if (!key || isDraftLoading || isSavingDraft) return false;
    setIsSavingDraft(true);
    const isUpdating = activeDraftId !== null && drafts.some((draft) => draft.id === activeDraftId);
    const draftId = isUpdating ? activeDraftId : createDraftId();
    const record: ProjectDraftRecord<T> = {
      id: draftId,
      formData,
      attachmentFile,
      updatedAt: Date.now(),
    };
    const nextDrafts = upsertDraftRecord(drafts, record);
    try {
      await persistDrafts(key, nextDrafts);
      setDrafts(nextDrafts);
      setActiveDraftId(draftId);
      toast({
        title: isUpdating ? 'Draft diperbarui' : 'Draft tersimpan',
        description: isUpdating
          ? 'Perubahan pada draft sudah disimpan.'
          : 'Draft berhasil ditambahkan ke daftar Draft Tersimpan.',
      });
      return true;
    } catch {
      toast({ title: 'Draft gagal disimpan', variant: 'destructive' });
      return false;
    } finally {
      setIsSavingDraft(false);
    }
  }

  function loadDraft(draftId: string) {
    const target = drafts.find((draft) => draft.id === draftId);
    if (!target) return;
    setFormData(target.formData);
    setAttachmentFile(target.attachmentFile);
    setActiveDraftId(target.id);
    toast({
      title: 'Draft dimuat',
      description: 'Silakan lanjutkan pengisian pada formulir di bawah.',
    });
  }

  function startNewDraft() {
    setFormData(initialForm);
    setAttachmentFile(null);
    setActiveDraftId(null);
  }

  async function deleteDraft(draftId: string) {
    if (!key || deletingDraftId) return;
    setDeletingDraftId(draftId);
    const nextDrafts = removeDraftRecord(drafts, draftId);
    try {
      await persistDrafts(key, nextDrafts);
      setDrafts(nextDrafts);
      if (activeDraftId === draftId) {
        setActiveDraftId(null);
      }
      toast({ title: 'Draft dihapus' });
    } catch {
      toast({ title: 'Draft gagal dihapus', variant: 'destructive' });
    } finally {
      setDeletingDraftId(null);
    }
  }

  async function clearDraft() {
    if (!key || !activeDraftId) return;
    const nextDrafts = removeDraftRecord(drafts, activeDraftId);
    try {
      await persistDrafts(key, nextDrafts);
      setDrafts(nextDrafts);
      setActiveDraftId(null);
    } catch {
      toast({ title: 'Draft lama tidak dapat dihapus', variant: 'destructive' });
    }
  }

  return {
    formData,
    setFormData,
    attachmentFile,
    setAttachmentFile,
    drafts,
    activeDraftId,
    isDraftLoading,
    isSavingDraft,
    deletingDraftId,
    saveDraft,
    loadDraft,
    startNewDraft,
    deleteDraft,
    clearDraft,
  };
}
