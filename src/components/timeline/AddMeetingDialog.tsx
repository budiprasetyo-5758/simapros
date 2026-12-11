import { useState } from 'react';
import { format } from 'date-fns';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useMeetings } from '@/hooks/useMeetings';
import { useQuery } from '@tanstack/react-query';
import { Upload, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { serializeAttachmentUrls } from '@/lib/attachmentFiles';
import { uploadAttachmentFiles } from '@/lib/attachmentUpload';

interface AddMeetingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate?: string;
  defaultProjectId?: string;
  defaultTitle?: string;
  defaultDescription?: string;
  onCreated?: (meetingId: string) => void;
}

export function AddMeetingDialog({ open, onOpenChange, defaultDate, defaultProjectId, defaultTitle, defaultDescription, onCreated }: AddMeetingDialogProps) {
  const { user } = useAuth();
  const { createMeeting } = useMeetings();
  const { toast } = useToast();
  const [title, setTitle] = useState(defaultTitle || '');
  const [meetingDate, setMeetingDate] = useState(defaultDate || format(new Date(), 'yyyy-MM-dd'));
  const [meetingTime, setMeetingTime] = useState('09:00');
  const [description, setDescription] = useState(defaultDescription || '');
  const [projectId, setProjectId] = useState<string>(defaultProjectId || 'none');
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);

  const { data: projects = [] } = useQuery({
    queryKey: ['meeting-projects'],
    queryFn: async () => {
      const { data } = await supabase
        .from('projects')
        .select('id, title')
        .in('status', ['approved', 'active'])
        .order('title');
      return data || [];
    },
    enabled: open,
  });

  const handleSubmit = async () => {
    if (!title.trim() || !user) return;
    setUploading(true);
    try {
      const uploaded = files.length
        ? await uploadAttachmentFiles('meeting-attachments', files, user.id)
        : [];
      const result = await createMeeting.mutateAsync({
        title: title.trim(),
        meeting_date: meetingDate,
        meeting_time: meetingTime,
        description: description.trim(),
        project_id: projectId === 'none' ? null : projectId,
        attachment_url: serializeAttachmentUrls(uploaded) || null,
        created_by: user.id,
      });
      onCreated?.((result as any)?.id);
      resetForm();
      onOpenChange(false);
    } catch (error) {
      toast({
        title: 'Gagal menyimpan meeting',
        description: error instanceof Error ? error.message : 'Silakan coba lagi.',
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
    }
  };

  const resetForm = () => {
    setTitle(defaultTitle || '');
    setDescription(defaultDescription || '');
    setProjectId(defaultProjectId || 'none');
    setFiles([]);
    setMeetingTime('09:00');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Tambah Meeting</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Judul Meeting *</Label>
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Judul meeting" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Tanggal</Label>
              <Input type="date" value={meetingDate} onChange={e => setMeetingDate(e.target.value)} />
            </div>
            <div>
              <Label>Waktu</Label>
              <Input type="time" value={meetingTime} onChange={e => setMeetingTime(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Project (Opsional)</Label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger><SelectValue placeholder="Pilih project..." /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Tanpa Project</SelectItem>
                {projects.map(p => (
                  <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Deskripsi</Label>
            <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Deskripsi singkat meeting" rows={3} />
          </div>
          <div>
            <Label>File Notulensi</Label>
            <div className="mt-1">
              <label className="flex items-center gap-2 cursor-pointer border border-dashed rounded-md p-3 hover:bg-muted/50 transition-colors">
                <Upload className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">
                  {files.length ? `${files.length} file dipilih` : 'Pilih file notulensi...'}
                </span>
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={e => {
                    const selected = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    if (selected.length) setFiles(prev => [...prev, ...selected]);
                  }}
                  accept=".pdf,.xls,.xlsx,.jpg,.jpeg,.png"
                />
              </label>
              {files.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {files.map((item, index) => (
                    <li key={`${item.name}-${item.lastModified}-${index}`} className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate">{item.name}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-1 text-destructive"
                        title={`Hapus ${item.name}`}
                        onClick={() => setFiles(prev => prev.filter((_, i) => i !== index))}
                      >
                        <X className="w-3 h-3" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Format file yang didukung: PDF, XLS/XLSX, JPG/JPEG, atau PNG. Anda dapat memilih lebih dari satu file.
              </p>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button onClick={handleSubmit} disabled={!title.trim() || uploading}>
            {uploading ? 'Menyimpan...' : 'Simpan'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
