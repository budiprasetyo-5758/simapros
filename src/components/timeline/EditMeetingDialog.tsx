import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useMeetings, Meeting } from '@/hooks/useMeetings';
import { useQuery } from '@tanstack/react-query';
import { Upload, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { parseAttachmentUrls, serializeAttachmentUrls, attachmentFileName } from '@/lib/attachmentFiles';
import { uploadAttachmentFiles } from '@/lib/attachmentUpload';

interface EditMeetingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meeting: Meeting | null;
}

export function EditMeetingDialog({ open, onOpenChange, meeting }: EditMeetingDialogProps) {
  const { user } = useAuth();
  const { updateMeeting } = useMeetings();
  const { toast } = useToast();
  const [title, setTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState('');
  const [meetingTime, setMeetingTime] = useState('09:00');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState<string>('none');
  const [existingUrls, setExistingUrls] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (meeting) {
      setTitle(meeting.title);
      setMeetingDate(meeting.meeting_date);
      setMeetingTime(meeting.meeting_time?.slice(0, 5) || '09:00');
      setDescription(meeting.description || '');
      setProjectId(meeting.project_id || 'none');
      setExistingUrls(parseAttachmentUrls(meeting.attachment_url));
      setFiles([]);
    }
  }, [meeting]);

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
    if (!title.trim() || !user || !meeting) return;
    setUploading(true);
    try {
      const uploaded = files.length
        ? await uploadAttachmentFiles('meeting-attachments', files, user.id)
        : [];
      await updateMeeting.mutateAsync({
        id: meeting.id,
        title: title.trim(),
        meeting_date: meetingDate,
        meeting_time: meetingTime,
        description: description.trim(),
        project_id: projectId === 'none' ? null : projectId,
        attachment_url: serializeAttachmentUrls([...existingUrls, ...uploaded]) || null,
      });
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Meeting</DialogTitle>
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
                  {files.length ? `${files.length} file baru dipilih` : 'Pilih file notulensi...'}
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
              {existingUrls.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {existingUrls.map((url, index) => (
                    <li key={url} className="flex items-center justify-between gap-2 text-sm">
                      <a href={url} target="_blank" rel="noopener noreferrer" className="truncate text-primary hover:underline">
                        {attachmentFileName(url)}
                      </a>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-1 text-destructive"
                        title={`Hapus ${attachmentFileName(url)}`}
                        onClick={() => setExistingUrls(prev => prev.filter((_, i) => i !== index))}
                      >
                        <X className="w-3 h-3" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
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
