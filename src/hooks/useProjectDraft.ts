import { useEffect, useState } from 'react';
import { useToast } from '@/hooks/use-toast';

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
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const key = userId ? form + ':' + userId : null;
  const isDraftLoading = key !== null && key !== loadedKey;

  useEffect(() => {
    if (!key) {
      setLoadedKey(null);
      return;
    }
    let active = true;
    async function restore() {
      let draft: { formData: T; attachmentFile: File | null } | undefined;
      try {
        draft = await draftRequest('readonly', store => store.get(key));
      } catch {
        if (active) toast({ title: 'Draft tidak dapat dimuat', variant: 'destructive' });
      }
      if (active) {
        setFormData(draft?.formData ?? initialForm);
        setAttachmentFile(draft?.attachmentFile ?? null);
        setLoadedKey(key);
      }
    }
    void restore();
    return () => { active = false; };
  }, [key, initialForm, toast]);

  async function saveDraft() {
    if (!key || isDraftLoading || isSavingDraft) return;
    setIsSavingDraft(true);
    try {
      await draftRequest('readwrite', store => store.put({ formData, attachmentFile }, key));
      toast({
        title: 'Draft tersimpan',
        description: 'Buka kembali form ini di browser yang sama untuk melanjutkan.',
      });
    } catch {
      toast({ title: 'Draft gagal disimpan', variant: 'destructive' });
    } finally {
      setIsSavingDraft(false);
    }
  }

  async function clearDraft() {
    if (!key) return;
    try {
      await draftRequest('readwrite', store => store.delete(key));
    } catch {
      toast({ title: 'Draft lama tidak dapat dihapus', variant: 'destructive' });
    }
  }

  return {
    formData, setFormData, attachmentFile, setAttachmentFile,
    isDraftLoading, isSavingDraft, saveDraft, clearDraft,
  };
}
