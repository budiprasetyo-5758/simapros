import { supabase } from '@/integrations/supabase/client';

export const MAX_ATTACHMENT_FILE_BYTES = 10 * 1024 * 1024;

export async function uploadAttachmentFiles(
  bucket: string,
  files: File[],
  pathPrefix: string,
): Promise<string[]> {
  const urls: string[] = [];
  for (const file of files) {
    if (file.size > MAX_ATTACHMENT_FILE_BYTES) {
      throw new Error(`${file.name} melebihi 10MB`);
    }
    const ext = file.name.split('.').pop() || 'bin';
    // Nama unik per file: beberapa file bisa dipilih dalam satu detik yang sama.
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(`${pathPrefix}/${suffix}.${ext}`, file);
    if (error) throw error;
    urls.push(supabase.storage.from(bucket).getPublicUrl(data.path).data.publicUrl);
  }
  return urls;
}
