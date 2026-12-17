import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { parseAttachmentUrls, attachmentFileName } from '@/lib/attachmentFiles';
import { Download, Eye, Pencil, Trash2 } from 'lucide-react';

const isPdfUrl = (url: string) => /\.pdf(\?|#|$)/i.test(url);

interface TaskAttachmentListProps {
  value?: string | null;
  onRemove?: (url: string) => void;
  onEdit?: (url: string) => void;
}

// Daftar lampiran deliverable milik satu task, dipakai di Dokumen Project dan
// di dialog detail/edit task agar aksinya sama.
export function TaskAttachmentList({ value, onRemove, onEdit }: TaskAttachmentListProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const urls = parseAttachmentUrls(value);

  if (urls.length === 0) return null;

  return (
    <>
      <div className="space-y-2">
        {urls.map((url) => {
          const name = attachmentFileName(url);
          return (
            <div key={url} className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 p-2">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
              <div className="flex shrink-0 items-center gap-1">
                <Button variant="ghost" size="icon" aria-label={`Pratinjau lampiran ${name}`} onClick={() => setPreviewUrl(url)}>
                  <Eye className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" asChild>
                  <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Unduh lampiran ${name}`}>
                    <Download className="w-4 h-4" />
                  </a>
                </Button>
                {onEdit && (
                  <Button variant="ghost" size="icon" aria-label={`Edit lampiran ${name}`} onClick={() => onEdit(url)}>
                    <Pencil className="w-4 h-4" />
                  </Button>
                )}
                {onRemove && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus lampiran ${name}`}
                    className="text-destructive hover:text-destructive"
                    onClick={() => onRemove(url)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Dialog open={!!previewUrl} onOpenChange={open => !open && setPreviewUrl(null)}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate">{previewUrl ? attachmentFileName(previewUrl) : ''}</DialogTitle>
          </DialogHeader>
          {previewUrl && isPdfUrl(previewUrl) ? (
            <iframe
              src={previewUrl}
              title={`Pratinjau ${attachmentFileName(previewUrl)}`}
              className="h-[70vh] w-full rounded-md border"
            />
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Pratinjau di halaman hanya tersedia untuk file PDF. File lain perlu dibuka di aplikasi Anda.
              </p>
              <Button asChild variant="outline" className="gap-2">
                <a href={previewUrl ?? undefined} target="_blank" rel="noopener noreferrer">
                  <Download className="w-4 h-4" /> Buka file
                </a>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
