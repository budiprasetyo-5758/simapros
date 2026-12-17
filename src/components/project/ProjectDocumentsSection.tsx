import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useProjectDocuments, DOCUMENT_CATEGORIES, type ProjectDocument } from '@/hooks/useProjectDocuments';
import { useAuth } from '@/hooks/useAuth';
import { AddDocumentDialog } from './AddDocumentDialog';
import { TaskAttachmentList } from './TaskAttachmentList';
import { parseAttachmentUrls, serializeAttachmentUrls } from '@/lib/attachmentFiles';
import { useToast } from '@/hooks/use-toast';
import type { GanttTask } from '@/types/project';
import { FileText, Download, Trash2, Plus, Pencil, Eye, ChevronDown, ChevronRight } from 'lucide-react';

interface ProjectDocumentsSectionProps {
  projectId: string;
  canManage: boolean;
  tasks?: GanttTask[];
  onUpdateTask?: (taskId: string, updates: Partial<GanttTask>) => Promise<{ success: boolean }>;
  onEditTask?: (task: GanttTask) => void;
}

const isPdfUrl = (url: string) => /\.pdf(\?|#|$)/i.test(url);

export function ProjectDocumentsSection({ projectId, canManage, tasks, onUpdateTask, onEditTask }: ProjectDocumentsSectionProps) {
  const { documents, isLoading, deleteDocument } = useProjectDocuments(projectId);
  const { toast } = useToast();
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingDocument, setEditingDocument] = useState<ProjectDocument | null>(null);
  const [previewDocument, setPreviewDocument] = useState<ProjectDocument | null>(null);
  const [expanded, setExpanded] = useState(false);

  // Lampiran deliverable per task ikut ditampilkan di sini supaya bisa diunduh
  // tanpa membuka dialog edit task.
  const tasksWithAttachments = useMemo(
    () => (tasks ?? []).filter(task => parseAttachmentUrls(task.deliverable_result).length > 0),
    [tasks],
  );

  const removeTaskAttachment = (task: GanttTask, url: string) => {
    if (!onUpdateTask) return;
    void onUpdateTask(task.id, {
      deliverable_result: serializeAttachmentUrls(
        parseAttachmentUrls(task.deliverable_result).filter(item => item !== url),
      ),
    }).then(result => {
      if (!result.success) {
        toast({ title: 'Gagal menghapus lampiran', description: `Lampiran task "${task.name}" belum berhasil dihapus.`, variant: 'destructive' });
      }
    });
  };

  // Group by category
  const grouped = documents.reduce<Record<string, typeof documents>>((acc, doc) => {
    const cat = doc.category || 'other';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(doc);
    return acc;
  }, {});

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <FileText className="w-4 h-4" />
            Dokumen Project
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {expanded && canManage && (
              <Button size="sm" variant="outline" onClick={() => setShowAddDialog(true)} className="gap-1">
                <Plus className="w-4 h-4" /> Upload
              </Button>
            )}
            <Button variant="ghost" size="sm" className="gap-1.5" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
              {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              {expanded ? 'Sembunyikan dokumen' : 'Tampilkan dokumen'}
            </Button>
          </div>
        </CardHeader>
        {/* shortcut: semua dokumen tetap dirender, hanya area scrollnya dibatasi; ganti ke react-window bila dokumen per proyek tembus ratusan */}
        {expanded && (
        <CardContent className="max-h-[70vh] space-y-4 overflow-y-auto overscroll-contain">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Memuat...</p>
          ) : documents.length === 0 && tasksWithAttachments.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada dokumen</p>
          ) : (
            <div className="space-y-4">
              {Object.entries(DOCUMENT_CATEGORIES).map(([catKey, catLabel]) => {
                const docs = grouped[catKey];
                if (!docs || docs.length === 0) return null;
                return (
                  <div key={catKey}>
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{catLabel}</h4>
                    <div className="space-y-2">
                      {docs.map(doc => (
                        <div key={doc.id} className="flex items-center justify-between gap-3 p-2 rounded-md border bg-muted/30">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{doc.document_name}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <Badge variant="secondary" className="text-[10px]">{catLabel}</Badge>
                              <span className="text-[10px] text-muted-foreground">
                                {format(new Date(doc.created_at), 'd MMM yyyy', { locale: localeId })}
                              </span>
                            </div>
                            {doc.description && (
                              <p className="text-xs text-muted-foreground mt-0.5">{doc.description}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <Button variant="ghost" size="icon" aria-label={`Pratinjau dokumen ${doc.document_name}`} onClick={() => setPreviewDocument(doc)}>
                              <Eye className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="icon" asChild>
                              <a href={doc.document_url} target="_blank" rel="noopener noreferrer" aria-label={`Unduh dokumen ${doc.document_name}`}>
                                <Download className="w-4 h-4" />
                              </a>
                            </Button>
                            {canManage && (
                              <>
                              <Button variant="ghost" size="icon" aria-label={`Edit dokumen ${doc.document_name}`} onClick={() => setEditingDocument(doc)}>
                                <Pencil className="w-4 h-4" />
                              </Button>
                              <Button variant="ghost" size="icon" aria-label={`Hapus dokumen ${doc.document_name}`} onClick={() => deleteDocument.mutate(doc.id)} className="text-destructive hover:text-destructive">
                              <Trash2 className="w-4 h-4" />
                            </Button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
              {tasksWithAttachments.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Lampiran Task</h4>
                  <div className="space-y-3">
                    {tasksWithAttachments.map(task => (
                      <div key={task.id} className="space-y-1">
                        <p className="text-[10px] font-medium text-muted-foreground">Task: {task.name}</p>
                        <TaskAttachmentList
                          value={task.deliverable_result}
                          onRemove={canManage && onUpdateTask ? url => removeTaskAttachment(task, url) : undefined}
                          onEdit={canManage && onEditTask ? () => onEditTask(task) : undefined}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
        )}
      </Card>

      <AddDocumentDialog open={showAddDialog} onOpenChange={setShowAddDialog} projectId={projectId} />
      <AddDocumentDialog
        open={!!editingDocument}
        onOpenChange={open => !open && setEditingDocument(null)}
        projectId={projectId}
        document={editingDocument}
      />

      <Dialog open={!!previewDocument} onOpenChange={open => !open && setPreviewDocument(null)}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate">{previewDocument?.document_name}</DialogTitle>
          </DialogHeader>
          {previewDocument && isPdfUrl(previewDocument.document_url) ? (
            <iframe
              src={previewDocument.document_url}
              title={`Pratinjau ${previewDocument.document_name}`}
              className="h-[70vh] w-full rounded-md border"
            />
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Pratinjau di halaman hanya tersedia untuk file PDF. File Excel perlu dibuka di aplikasi Anda.
              </p>
              <Button asChild variant="outline" className="gap-2">
                <a href={previewDocument?.document_url} target="_blank" rel="noopener noreferrer">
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
