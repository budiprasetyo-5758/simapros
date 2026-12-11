import { useState } from 'react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CalendarDays, Clock, Download, FolderKanban, Eye, Pencil } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { parseAttachmentUrls, attachmentFileName } from '@/lib/attachmentFiles';

interface MeetingDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meeting: {
    id: string;
    title: string;
    meeting_date: string;
    meeting_time: string;
    description: string;
    attachment_url: string | null;
    project_id: string | null;
    projectTitle?: string;
  } | null;
  onEdit?: (meeting: any) => void;
}

export function MeetingDetailDialog({ open, onOpenChange, meeting, onEdit }: MeetingDetailDialogProps) {
  const navigate = useNavigate();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  if (!meeting) return null;
  const attachmentUrls = parseAttachmentUrls(meeting.attachment_url);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              📅 {meeting.title}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4" />
                {format(new Date(meeting.meeting_date), 'd MMMM yyyy', { locale: localeId })}
              </span>
              <span className="flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                {meeting.meeting_time?.slice(0, 5)}
              </span>
            </div>

            {meeting.projectTitle && (
              <div className="flex items-center gap-1.5 text-sm">
                <FolderKanban className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">Project:</span>
                <Badge variant="outline">{meeting.projectTitle}</Badge>
              </div>
            )}

            {meeting.description && (
              <div>
                <p className="text-sm font-medium mb-1">Deskripsi</p>
                <p className="text-sm text-muted-foreground">{meeting.description}</p>
              </div>
            )}

            {attachmentUrls.length > 0 && (
              <div>
                <p className="text-sm font-medium mb-1">Notulensi</p>
                <ul className="space-y-2">
                  {attachmentUrls.map(url => (
                    <li key={url} className="flex items-center justify-between gap-2 rounded-md border p-2">
                      <span className="min-w-0 truncate text-sm">{attachmentFileName(url)}</span>
                      <div className="flex shrink-0 gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Preview Notulensi" onClick={() => setPreviewUrl(url)}>
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                          <a href={url} target="_blank" rel="noopener noreferrer" title="Download Notulensi">
                            <Download className="w-4 h-4" />
                          </a>
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t">
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => {
                  onOpenChange(false);
                  navigate('/timeline');
                }}
              >
                <Eye className="w-4 h-4" />
                Lihat di Timeline
              </Button>
              {meeting.project_id && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => {
                    onOpenChange(false);
                    navigate(`/project/${meeting.project_id}`);
                  }}
                >
                  <FolderKanban className="w-4 h-4" />
                  Lihat di Project
                </Button>
              )}
              {onEdit && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => onEdit(meeting)}
                >
                  <Pencil className="w-4 h-4" />
                  Edit Meeting
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={previewUrl !== null} onOpenChange={open => { if (!open) setPreviewUrl(null); }}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Preview Notulensi</DialogTitle>
          </DialogHeader>
          {previewUrl && <FilePreview url={previewUrl} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function FilePreview({ url }: { url: string }) {
  const ext = url.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext);

  if (isImage) {
    return <img src={url} alt="Pratinjau notulensi" className="max-h-[70vh] w-full rounded-lg border object-contain" />;
  }
  if (ext === 'pdf') {
    return <iframe src={url} title="Pratinjau notulensi" className="h-[70vh] w-full rounded-lg border" />;
  }
  return (
    <div className="py-10 text-center text-sm text-muted-foreground">
      {ext ? `Format .${ext} tidak bisa dipratinjau di browser.` : 'File ini tidak bisa dipratinjau di browser.'}
      <a href={url} target="_blank" rel="noopener noreferrer" className="ml-1 text-primary underline">
        Buka file
      </a>
    </div>
  );
}
