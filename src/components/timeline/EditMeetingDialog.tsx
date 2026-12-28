import { useRef, useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useMeetings, Meeting } from '@/hooks/useMeetings';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronsUpDown, Upload, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { parseAttachmentUrls, serializeAttachmentUrls, attachmentFileName } from '@/lib/attachmentFiles';
import { uploadAttachmentFiles } from '@/lib/attachmentUpload';
import { cn } from '@/lib/utils';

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
  const [projectOpen, setProjectOpen] = useState(false);
  const [projectSearch, setProjectSearch] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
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
      setProjectOpen(false);
      setProjectSearch('');
      setExistingUrls(parseAttachmentUrls(meeting.attachment_url));
      setFiles([]);
    }
  }, [meeting]);

  const {
    data: projects = [],
    isLoading: projectsLoading,
    isError: projectsError,
    refetch: refetchProjects,
  } = useQuery({
    queryKey: ['meeting-projects'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('projects')
        .select('id, title')
        .in('status', ['approved', 'active'])
        .order('title');
      if (error) throw error;
      return data || [];
    },
    enabled: open,
  });

  const selectedProjectLabel =
    projectId === 'none'
      ? 'Tanpa Project'
      : projects.find(p => p.id === projectId)?.title || (projectsLoading ? 'Memuat project...' : 'Pilih project...');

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
          <div className="space-y-1.5">
            <Label htmlFor="edit-meeting-project">Project (Opsional)</Label>
            <Popover
              modal={true}
              open={projectOpen}
              onOpenChange={(nextOpen) => {
                setProjectOpen(nextOpen);
                if (!nextOpen) setProjectSearch('');
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  id="edit-meeting-project"
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={projectOpen}
                  aria-controls="edit-meeting-project-list"
                  className="h-11 w-full min-w-0 justify-between font-normal sm:h-10"
                >
                  <span className="truncate">{selectedProjectLabel}</span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-3rem)] p-0"
              >
                <Command>
                  <div className="relative">
                    <CommandInput
                      ref={searchInputRef}
                      value={projectSearch}
                      onValueChange={setProjectSearch}
                      placeholder="Cari project..."
                      aria-label="Cari project"
                      className="pr-8"
                    />
                    {projectSearch && (
                      <button
                        type="button"
                        aria-label="Hapus pencarian"
                        onClick={() => {
                          setProjectSearch('');
                          searchInputRef.current?.focus();
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <CommandList id="edit-meeting-project-list" className="max-h-60">
                    {projectsLoading ? (
                      <p className="py-6 text-center text-sm text-muted-foreground">Memuat project...</p>
                    ) : projectsError ? (
                      <div className="space-y-2 px-3 py-5 text-center">
                        <p className="text-sm text-destructive">Gagal memuat daftar project.</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => refetchProjects()}>
                          Coba lagi
                        </Button>
                      </div>
                    ) : (
                      <>
                        <CommandEmpty>Project tidak ditemukan.</CommandEmpty>
                        <CommandGroup>
                          <CommandItem
                            value="none"
                            keywords={['Tanpa Project']}
                            onSelect={() => {
                              setProjectId('none');
                              setProjectOpen(false);
                              setProjectSearch('');
                            }}
                            className="cursor-pointer"
                          >
                            <Check
                              className={cn(
                                'mr-2 h-4 w-4 shrink-0',
                                projectId === 'none' ? 'opacity-100' : 'opacity-0',
                              )}
                              aria-hidden="true"
                            />
                            <span className="truncate">Tanpa Project</span>
                          </CommandItem>
                          {projects.map((p) => (
                            <CommandItem
                              key={p.id}
                              value={p.id}
                              keywords={[p.title]}
                              onSelect={() => {
                                setProjectId(p.id);
                                setProjectOpen(false);
                                setProjectSearch('');
                              }}
                              className="cursor-pointer"
                            >
                              <Check
                                className={cn(
                                  'mr-2 h-4 w-4 shrink-0',
                                  projectId === p.id ? 'opacity-100' : 'opacity-0',
                                )}
                                aria-hidden="true"
                              />
                              <span className="truncate">{p.title}</span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </>
                    )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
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
