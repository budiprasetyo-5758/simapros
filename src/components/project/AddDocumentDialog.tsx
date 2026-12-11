import { useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useProjectDocuments, DOCUMENT_CATEGORIES } from '@/hooks/useProjectDocuments';
import { Upload } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['pdf', 'xls', 'xlsx'];
interface AddDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
}

export function AddDocumentDialog({ open, onOpenChange, projectId }: AddDocumentDialogProps) {
  const { user } = useAuth();
  const { addDocument } = useProjectDocuments(projectId);
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('other');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const selectFile = (selected: File | undefined) => {
    if (!selected) return;
    const extension = selected.name.split('.').pop()?.toLowerCase();
    if (!extension || !ALLOWED_EXTENSIONS.includes(extension)) {
      toast({ title: 'Format file tidak didukung', description: 'Pilih file PDF atau Excel (.xls, .xlsx).', variant: 'destructive' });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (selected.size > MAX_FILE_SIZE) {
      toast({ title: 'Ukuran file terlalu besar', description: 'Ukuran maksimum file adalah 10 MB.', variant: 'destructive' });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setFile(selected);
  };

  const handleSubmit = async () => {
    if (!file || !name.trim() || !user) return;
    setUploading(true);
    try {
      const safeFileName = file.name.replace(/[^\w.-]+/g, '_');
      const path = `${projectId}/${Date.now()}-${safeFileName}`;
      const { error: uploadError } = await supabase.storage.from('project-attachments').upload(path, file);
      if (uploadError) throw uploadError;
      const { data: urlData } = supabase.storage.from('project-attachments').getPublicUrl(path);

      await addDocument.mutateAsync({
        project_id: projectId,
        uploaded_by: user.id,
        document_name: name.trim(),
        document_url: urlData.publicUrl,
        category,
        description: description.trim() || undefined,
      });
      resetForm();
      onOpenChange(false);
    } catch (error) {
      toast({ title: 'Gagal mengupload dokumen', description: error instanceof Error ? error.message : 'Silakan coba kembali.', variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  };

  const resetForm = () => {
    setName('');
    setCategory('other');
    setDescription('');
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg overflow-x-hidden">
        <DialogHeader>
          <DialogTitle>Upload Dokumen</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="min-w-0">
            <Label htmlFor="document-name">Nama Dokumen *</Label>
            <Input id="document-name" className="w-full min-w-0" value={name} onChange={e => setName(e.target.value)} placeholder="Nama dokumen" />
          </div>
          <div className="min-w-0">
            <Label htmlFor="document-category">Kategori</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="document-category" className="w-full min-w-0"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(DOCUMENT_CATEGORIES).map(([key, label]) => (
                  <SelectItem key={key} value={key}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0">
            <Label htmlFor="document-description">Deskripsi (Opsional)</Label>
            <Textarea id="document-description" className="w-full min-w-0" value={description} onChange={e => setDescription(e.target.value)} placeholder="Deskripsi dokumen" rows={2} />
          </div>
          <div className="min-w-0">
            <Label htmlFor="document-file">File *</Label>
            <div className="mt-1">
              <label htmlFor="document-file" className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 cursor-pointer rounded-md border border-dashed p-3 hover:bg-muted/50 transition-colors">
                <Upload className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 break-all text-center text-sm text-muted-foreground" title={file?.name}>{file ? file.name : 'Pilih file PDF atau Excel (maks. 10 MB)'}</span>
              </label>
              <input id="document-file" ref={fileInputRef} type="file" className="sr-only" onChange={e => selectFile(e.target.files?.[0])} accept=".pdf,.xls,.xlsx,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
              {file && <p className="mt-1 text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</p>}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button onClick={handleSubmit} disabled={!name.trim() || !file || uploading}>
            {uploading ? 'Mengupload...' : 'Upload'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
