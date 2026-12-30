import { useState } from 'react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { ArrowLeft, ArrowRight, Clock, FilePenLine, FolderKanban, Paperclip, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { ProjectDraftRecord } from '@/lib/projectDrafts';
import { cn } from '@/lib/utils';

export interface ProjectDraftCardItem {
  id: string;
  title: string;
  subtitle?: string;
  description?: string;
  attachmentName?: string;
  updatedAt: number;
}

interface ProjectDraftListProps<T> {
  heading?: string;
  subheading?: string;
  drafts: ProjectDraftRecord<T>[];
  deletingDraftId: string | null;
  mapDraft: (draft: ProjectDraftRecord<T>) => ProjectDraftCardItem;
  onBack: () => void;
  onLoadDraft: (draftId: string) => void;
  onDeleteDraft: (draftId: string) => void | Promise<void>;
  onStartNewDraft: () => void;
}

export function ProjectDraftList<T>({
  heading = 'Draft Pengajuan Proyek',
  subheading = 'Pilih draft untuk melanjutkan pengisian, atau klik tombol + untuk membuat pengajuan baru.',
  drafts,
  deletingDraftId,
  mapDraft,
  onBack,
  onLoadDraft,
  onDeleteDraft,
  onStartNewDraft,
}: ProjectDraftListProps<T>) {
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<ProjectDraftCardItem | null>(null);
  const items = drafts.map(mapDraft);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Top navigation bar */}
      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="ghost" onClick={onBack} className="-ml-2">
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          Kembali ke Dashboard
        </Button>
        <Button
          type="button"
          onClick={onStartNewDraft}
          aria-label="Tambah pengajuan proyek baru"
          className="h-11 gap-2 px-4 shadow-sm sm:h-10"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Pengajuan Baru</span>
        </Button>
      </div>

      {/* Section header */}
      <div className="flex items-start gap-3.5 border-b border-border/70 pb-5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <FilePenLine className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{heading}</h1>
            <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-primary">
              {items.length} draft
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{subheading}</p>
        </div>
      </div>

      {/* Draft cards grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const isDeleting = item.id === deletingDraftId;
          const hasTitle = item.title.trim().length > 0;
          const displayTitle = hasTitle ? item.title.trim() : 'Draft tanpa judul';

          return (
            <article
              key={item.id}
              className="group flex h-full flex-col overflow-hidden rounded-xl border border-border border-l-4 border-l-primary/70 bg-card shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:border-l-primary hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <div className="flex flex-1 flex-col p-5 pb-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-md bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                    Draft
                  </span>
                  <button
                    type="button"
                    disabled={isDeleting}
                    aria-label={`Hapus draft ${displayTitle}`}
                    title="Hapus draft"
                    onClick={() => setConfirmDeleteItem(item)}
                    className="-mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <h2
                  className={cn(
                    'text-base font-semibold leading-snug line-clamp-2',
                    hasTitle ? 'text-card-foreground' : 'italic text-muted-foreground',
                  )}
                >
                  {displayTitle}
                </h2>

                {(item.subtitle || item.attachmentName) && (
                  <div className="mt-3 space-y-1.5 text-xs text-foreground/75">
                    {item.subtitle && (
                      <p className="flex items-center gap-1.5 truncate">
                        <FolderKanban className="h-3.5 w-3.5 shrink-0 text-primary/75" aria-hidden="true" />
                        <span className="truncate">{item.subtitle}</span>
                      </p>
                    )}
                    {item.attachmentName && (
                      <p className="flex items-center gap-1.5 truncate">
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-primary/75" aria-hidden="true" />
                        <span className="truncate">{item.attachmentName}</span>
                      </p>
                    )}
                  </div>
                )}

                {item.description?.trim() && (
                  <p className="mt-3 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                    {item.description.trim()}
                  </p>
                )}
              </div>

              <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/60 bg-muted/30 px-5 py-3">
                <span className="flex items-center gap-1.5 text-[11px] font-medium tabular-nums text-foreground/70">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span>{format(new Date(item.updatedAt), 'd MMM yy, HH:mm', { locale: localeId })}</span>
                </span>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => onLoadDraft(item.id)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-md px-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  <span>Lanjutkan</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <AlertDialog
        open={confirmDeleteItem !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteItem(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus Draft?</AlertDialogTitle>
            <AlertDialogDescription>
              Draft &ldquo;{confirmDeleteItem?.title.trim() || 'Draft tanpa judul'}&rdquo; akan dihapus dari browser ini dan tidak dapat dikembalikan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!confirmDeleteItem) return;
                const targetId = confirmDeleteItem.id;
                setConfirmDeleteItem(null);
                void onDeleteDraft(targetId);
              }}
            >
              Hapus Draft
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
