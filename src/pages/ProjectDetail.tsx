import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { ArrowLeft, Building2, User, UserCheck, Calendar, Edit2, Save, X, Send, Trash2, FileText, Users, Paperclip, ExternalLink, PlayCircle, PauseCircle, CheckCircle2, LoaderCircle, Bell, Download, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar as CalendarComponent } from '@/components/ui/calendar';
import { useAuth } from '@/hooks/useAuth';
import { useIsAssignedToProject } from '@/hooks/useIsAssignedToProject';
import { useProjects, useGanttTasks } from '@/hooks/useProjects';
import { SimpleLayout } from '@/components/layout/SimpleLayout';
import { PhaseProgress } from '@/components/project/PhaseProgress';
import { ConfirmChangeDialog } from '@/components/project/ConfirmChangeDialog';
import { SpreadsheetGantt } from '@/components/project/SpreadsheetGantt';
import { ProjectKanbanBoard } from '@/components/project/ProjectKanbanBoard';

import { DailyReportDialog } from '@/components/project/DailyReportDialog';
import { DailyReportsView } from '@/components/project/DailyReportsView';
import { ProjectAssignmentDialog } from '@/components/project/ProjectAssignmentDialog';
import { UnitKerjaAssignmentDialog } from '@/components/project/UnitKerjaAssignmentDialog';
import { ProjectDocumentsSection } from '@/components/project/ProjectDocumentsSection';
import { ProjectMeetingsSection } from '@/components/project/ProjectMeetingsSection';

import { UserEditRequestDialog } from '@/components/project/UserEditRequestDialog';
import { useProjectUnitKerjaAssignments } from '@/hooks/useProjectUnitKerjaAssignments';
import { MonevSummarySection } from '@/components/project/MonevSummarySection';
import { ProjectTaskListSection } from '@/components/project/ProjectTaskListSection';
import { AdminTaskEditDialog } from '@/components/project/AdminTaskEditDialog';
import { KendalaSection } from '@/components/project/KendalaSection';
import { ProjectAssessmentEditSection } from '@/components/project/ProjectAssessmentEditSection';
import { Project, ProjectStage, StageNotes, ProjectProgressStatus, GanttTask } from '@/types/project';
import type { PriorityFinalDecision } from '@/types/priorityAssessment';
import type { SopAssessmentDraft } from '@/types/sopPriority2026';
import { useTaskEditRequests } from '@/hooks/useTaskEditRequests';
import {
  Urgency,
  Impact,
  calculatePriority,
  calculateQuadrant,
  buildPriorityRationale,
  toDbPriority,
  urgencyOptions,
  impactOptions,
  quadrantConfig,
} from '@/lib/priorityMatrix';
import { finalDecisionConfig, recommendationConfig } from '@/lib/priorityScoring';
import { buildPriorityAssessmentView } from '@/lib/priorityAssessmentView';
import {
  calculateSopAssessment,
  createEmptySopAssessmentDraft,
  createSopAssessmentDraftFromSnapshot,
  getSopValidationErrors,
  mapSopRecommendationToFinalDecision,
  toSopAssessmentSubmission,
} from '@/lib/sopPriority2026';
import { exportPriorityAssessmentFormPdf } from '@/lib/exportPriorityAssessmentForm';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { usePicOptions } from '@/hooks/usePicOptions';

const statusConfig: Record<string, { label: string; className: string }> = {
  pending: { label: 'Menunggu', className: 'bg-muted text-muted-foreground' },
  approved: { label: 'Disetujui', className: 'bg-success/10 text-success border-success/20' },
  active: { label: 'Aktif', className: 'bg-primary/10 text-primary border-primary/20' },
  rejected: { label: 'Ditolak', className: 'bg-destructive/10 text-destructive border-destructive/20' },
  revision: { label: 'Revisi', className: 'bg-revision/10 text-revision border-revision/20' },
  pending_creation: { label: 'Menunggu Pembuatan', className: 'bg-warning/10 text-warning border-warning/20' },
  deprioritized: { label: 'Menunggu Keputusan Pengaju', className: 'bg-warning/10 text-warning border-warning/20' },
  withdrawn: { label: 'Ditarik Pengaju', className: 'bg-muted text-muted-foreground border-muted-foreground/20' }
};

const priorityConfig = {
  low: { label: 'Rendah', className: 'bg-muted text-muted-foreground' },
  medium: { label: 'Sedang', className: 'bg-primary/10 text-primary' },
  high: { label: 'Tinggi', className: 'bg-warning/10 text-warning' },
  urgent: { label: 'Urgent', className: 'bg-destructive/10 text-destructive' },
};

const urgencyConfig: Record<string, { label: string; className: string }> = {
  very_low: { label: 'Sangat Rendah', className: 'bg-muted text-muted-foreground' },
  low: { label: 'Rendah', className: 'bg-success/10 text-success' },
  medium: { label: 'Sedang', className: 'bg-warning/10 text-warning' },
  high: { label: 'Tinggi', className: 'bg-destructive/10 text-destructive' },
};

const impactConfig: Record<string, { label: string; className: string }> = {
  minimal: { label: 'Minimal', className: 'bg-muted text-muted-foreground' },
  minor: { label: 'Minor', className: 'bg-success/10 text-success' },
  significant: { label: 'Signifikan', className: 'bg-warning/10 text-warning' },
  severe: { label: 'Kritis', className: 'bg-destructive/10 text-destructive' },
};

const progressStatusConfig: Record<ProjectProgressStatus, { label: string; className: string; icon: typeof PlayCircle }> = {
  'in_progress': { label: 'Aktif', className: 'bg-success/10 text-success border-success/20', icon: PlayCircle },
  'on_progress': { label: 'On Progress', className: 'bg-primary/10 text-primary border-primary/20', icon: LoaderCircle },
  'on_hold': { label: 'Pending', className: 'bg-warning/10 text-warning border-warning/20', icon: PauseCircle },
  'completed': { label: 'Selesai', className: 'bg-muted text-muted-foreground border-border', icon: CheckCircle2 },
};

type ProjectWithReminder = Project & { pending_reminder_days?: number };

// monitoring_links belum ada di tipe Supabase yang ter-generate.
interface MonitoringLinkQuery {
  select: (columns: string) => MonitoringLinkQuery;
  eq: (column: string, value: boolean) => MonitoringLinkQuery;
  order: (column: string, options: { ascending: boolean }) => MonitoringLinkQuery;
  limit: (count: number) => MonitoringLinkQuery;
  maybeSingle: () => Promise<{ data: { token: string } | null }>;
  insert: (values: { created_by: string }) => {
    select: (columns: string) => {
      single: () => Promise<{ data: { token: string } | null; error: unknown }>;
    };
  };
}

const monitoringLinksTable = () =>
  (supabase.from as unknown as (table: string) => MonitoringLinkQuery)('monitoring_links');

// navigator.clipboard butuh HTTPS/localhost; akses via IP LAN jatuh ke fallback ini.
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  }
}


export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, loading: authLoading, isAdmin, isSuperAdmin, isProjectExecutor } = useAuth();
  const { projects, updateProject, deleteProject, recordPriorityAssessment, loading: projectsLoading } = useProjects();
  const { tasks, addTask, updateTask, deleteTask, refetch: refetchTasks, loading: tasksLoading } = useGanttTasks(id || '');
  const { isAssigned, loading: assignmentLoading } = useIsAssignedToProject(id);
  const { createNewTaskRequest } = useTaskEditRequests(id);

  const { activePicOptions } = usePicOptions('project');
  const { toast } = useToast();
  const [isEditing, setIsEditing] = useState(false);
  const [isExportingAssessment, setIsExportingAssessment] = useState(false);
  const [showEditRequestDialog, setShowEditRequestDialog] = useState(false);
  const [attachmentEditTask, setAttachmentEditTask] = useState<GanttTask | null>(null);

  const [showDailyReportDialog, setShowDailyReportDialog] = useState(false);
  const [showAssignmentDialog, setShowAssignmentDialog] = useState(false);
  const [showUnitKerjaAssignmentDialog, setShowUnitKerjaAssignmentDialog] = useState(false);
  const [sharingProject, setSharingProject] = useState(false);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const { assignments: unitKerjaAssignments } = useProjectUnitKerjaAssignments(id || '');
  const [dailyReportsKey, setDailyReportsKey] = useState(0);
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    unit: '',
    pic: '' as string,
    start_date: null as Date | null,
    end_date: null as Date | null,
  });
  const [includeAssessmentUpdate, setIncludeAssessmentUpdate] = useState(false);
  const [assessmentDraft, setAssessmentDraft] = useState<SopAssessmentDraft>(createEmptySopAssessmentDraft);
  const [editFinalDecision, setEditFinalDecision] = useState<PriorityFinalDecision | ''>('');
  const [editFinalDecisionNote, setEditFinalDecisionNote] = useState('');
  const [editOverrideReason, setEditOverrideReason] = useState('');
  const [editPriorityNote, setEditPriorityNote] = useState('');
  const [editProposedStartDate, setEditProposedStartDate] = useState('');
  const [editProposedEndDate, setEditProposedEndDate] = useState('');
  const [editTechnicalNotes, setEditTechnicalNotes] = useState('');

  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({ open: false, title: '', description: '', onConfirm: () => { } });

  const project = projects.find(p => p.id === id);

  // Check if current user is the project owner (not admin/executor)
  const isProjectOwner = user && project?.requester_id === user.id && !isAdmin && !isProjectExecutor;
  // Executor can view but cannot edit directly - must request changes
  const isExecutorViewing = isProjectExecutor && !isSuperAdmin;

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (project) {
      setEditForm({
        title: project.title,
        description: project.description,
        unit: project.unit,
        pic: project.pic || '',
        start_date: project.start_date ? parseISO(project.start_date) : null,
        end_date: project.end_date ? parseISO(project.end_date) : null,
      });
    }
  }, [project]);

  if (authLoading || projectsLoading || assignmentLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!user) return null;

  if (!project) {
    return (
      <SimpleLayout>
        <div className="text-center py-12">
          <p className="text-muted-foreground">Proyek tidak ditemukan</p>
          <Button variant="link" onClick={() => navigate(-1)}>Kembali</Button>
        </div>
      </SimpleLayout>
    );
  }

  // Check if user has access - admins, executors (for approved projects), project owner, or assigned users
  const hasAccess = isSuperAdmin ||
    (isProjectExecutor && (project.status === 'approved' || project.status === 'active')) ||
    project.requester_id === user.id ||
    isAssigned;

  if (!hasAccess) {
    return (
      <SimpleLayout>
        <div className="text-center py-12">
          <p className="text-muted-foreground">Anda tidak memiliki akses ke proyek ini</p>
          <Button variant="link" onClick={() => navigate('/')}>Kembali ke Dashboard</Button>
        </div>
      </SimpleLayout>
    );
  }

  const showConfirmation = (title: string, description: string, onConfirm: () => void) => {
    setConfirmDialog({ open: true, title, description, onConfirm });
  };

  const startEditing = () => {
    setEditForm({
      title: project.title,
      description: project.description,
      unit: project.unit,
      pic: project.pic || '',
      start_date: project.start_date ? parseISO(project.start_date) : null,
      end_date: project.end_date ? parseISO(project.end_date) : null,
    });
    setIncludeAssessmentUpdate(false);
    setAssessmentDraft(createSopAssessmentDraftFromSnapshot(priorityAssessment));
    setEditFinalDecision(priorityAssessment?.final_decision ?? '');
    setEditFinalDecisionNote(priorityAssessment?.final_decision_note ?? '');
    setEditOverrideReason(priorityAssessment?.override_reason ?? '');
    setEditPriorityNote(priorityAssessment?.priority_note ?? project.priority_note ?? '');
    setEditProposedStartDate(priorityAssessment?.proposed_start_date ?? project.proposed_start_date ?? project.start_date ?? '');
    setEditProposedEndDate(priorityAssessment?.proposed_end_date ?? project.proposed_end_date ?? project.end_date ?? '');
    setEditTechnicalNotes(priorityAssessment?.technical_notes ?? '');
    setIsEditing(true);
  };

  const handleSaveDetails = () => {
    if (!editForm.title.trim() || !editForm.description.trim() || !editForm.unit.trim()) return;

    if (includeAssessmentUpdate && isSuperAdmin) {
      const startStr = editForm.start_date ? format(editForm.start_date, 'yyyy-MM-dd') : '';
      const endStr = editForm.end_date ? format(editForm.end_date, 'yyyy-MM-dd') : '';
      if (!startStr || !endStr || endStr < startStr) {
        toast({
          title: 'Tanggal proyek tidak valid',
          description: 'Pastikan tanggal mulai dan selesai proyek terisi dengan benar.',
          variant: 'destructive',
        });
        return;
      }

      const assessmentErrors = getSopValidationErrors(assessmentDraft);
      if (assessmentErrors.length > 0) {
        toast({
          title: 'Penilaian belum lengkap',
          description: assessmentErrors[0],
          variant: 'destructive',
        });
        return;
      }

      const calcResult = calculateSopAssessment(assessmentDraft);
      const recommended = calcResult.recommendation
        ? mapSopRecommendationToFinalDecision(calcResult.recommendation)
        : null;
      const effectiveDecision = editFinalDecision || recommended || '';

      if (!effectiveDecision) {
        toast({
          title: 'Keputusan final belum dipilih',
          description: 'Pilih keputusan final Steering Committee terlebih dahulu.',
          variant: 'destructive',
        });
        return;
      }
      if ((effectiveDecision === 'approved' || effectiveDecision === 'conditional') && !editForm.pic) {
        toast({
          title: 'PIC belum dipilih',
          description: 'Pilih PIC proyek untuk keputusan Disetujui / Disetujui Bersyarat.',
          variant: 'destructive',
        });
        return;
      }
      if (!editFinalDecisionNote.trim()) {
        toast({
          title: 'Catatan keputusan wajib diisi',
          description: 'Isi catatan keputusan final Steering Committee sebelum menyimpan.',
          variant: 'destructive',
        });
        return;
      }
      const overridesRec = Boolean(recommended && effectiveDecision !== recommended);
      if (overridesRec && !editOverrideReason.trim()) {
        toast({
          title: 'Alasan override wajib diisi',
          description: 'Keputusan berbeda dari rekomendasi kalkulator, harap isi alasan override.',
          variant: 'destructive',
        });
        return;
      }
      if (
        effectiveDecision === 'deferred' &&
        (!editPriorityNote.trim() || !editProposedStartDate || !editProposedEndDate || editProposedEndDate < editProposedStartDate)
      ) {
        toast({
          title: 'Jadwal/konteks penundaan belum lengkap',
          description: 'Untuk keputusan Ditunda, lengkapi tanggal usulan dan konteks untuk pengaju.',
          variant: 'destructive',
        });
        return;
      }

      const submission = toSopAssessmentSubmission(assessmentDraft, {
        priority_note: editPriorityNote.trim(),
        proposed_start_date: effectiveDecision === 'deferred' ? editProposedStartDate : null,
        proposed_end_date: effectiveDecision === 'deferred' ? editProposedEndDate : null,
        final_decision: effectiveDecision,
        final_decision_note: editFinalDecisionNote.trim(),
        override_reason: overridesRec ? editOverrideReason.trim() : null,
      });

      if (!submission) return;

      showConfirmation(
        'Simpan Perubahan & Revisi Penilaian',
        'Perubahan detail proyek dan revisi penilaian prioritas akan disimpan sebagai snapshot baru. Lanjutkan?',
        async () => {
          const res = await recordPriorityAssessment(project.id, {
            assessment: submission,
            editedData: {
              title: editForm.title.trim(),
              description: editForm.description.trim(),
              unit: editForm.unit.trim(),
              start_date: startStr,
              end_date: endStr,
              pic: editForm.pic,
            },
            technicalNotes: editTechnicalNotes,
          });
          setConfirmDialog(prev => ({ ...prev, open: false }));
          if (res.success) {
            toast({
              title: 'Berhasil Disimpan',
              description: 'Detail proyek dan revisi penilaian prioritas telah diperbarui.',
            });
            setIsEditing(false);
          }
        }
      );
      return;
    }

    showConfirmation(
      'Simpan Perubahan',
      'Apakah Anda yakin ingin menyimpan perubahan detail proyek ini?',
      async () => {
        const updates: Partial<Project> = {
          title: editForm.title.trim(),
          description: editForm.description.trim(),
          unit: editForm.unit.trim(),
          pic: editForm.pic || null,
        };
        if (editForm.start_date) updates.start_date = format(editForm.start_date, 'yyyy-MM-dd');
        if (editForm.end_date) updates.end_date = format(editForm.end_date, 'yyyy-MM-dd');

        await updateProject(project.id, updates);
        setConfirmDialog(prev => ({ ...prev, open: false }));
        setIsEditing(false);
      }
    );
  };

  const handleUpdateStage = (stage: ProjectStage) => {
    const stageLabel = { planning: 'Perencanaan', execution: 'Pelaksanaan', evaluation: 'Evaluasi', followup: 'Tindak Lanjut' };
    showConfirmation(
      'Ubah Fase Proyek',
      `Apakah Anda yakin ingin mengubah fase proyek menjadi "${stageLabel[stage]}"?`,
      async () => {
        await updateProject(project.id, { project_stage: stage });
        setConfirmDialog(prev => ({ ...prev, open: false }));
      }
    );
  };

  const handleUpdateNote = (stage: ProjectStage, note: string) => {
    const stageLabel = { planning: 'Perencanaan', execution: 'Pelaksanaan', evaluation: 'Evaluasi', followup: 'Tindak Lanjut' };
    showConfirmation(
      'Simpan Catatan',
      `Apakah Anda yakin ingin menyimpan catatan untuk fase "${stageLabel[stage]}"?`,
      async () => {
        const newStageNotes: StageNotes = { ...project.stage_notes, [stage]: note };
        await updateProject(project.id, { stage_notes: newStageNotes });
        setConfirmDialog(prev => ({ ...prev, open: false }));
      }
    );
  };

  // Penilaian ulang urgensi/impact setelah proyek berjalan. Keputusan prioritas
  // DIBEKUKAN saat dibuat (lihat _batch6_priority_gate.sql), jadi mengubah salah
  // satu sumbu di sini harus membekukan ulang keputusannya secara utuh —
  // termasuk siapa yang menilai dan kapan. Tanpa itu, badge prioritas dan kolom
  // priority_set_* akan saling bertentangan.
  //
  // Sumbu yang belum dinilai TIDAK diberi nilai karangan: kalau pasangannya masih
  // kosong, hanya sumbu yang diubah yang disimpan dan prioritas dibiarkan apa
  // adanya sampai penilaian lengkap dilakukan lewat dialog evaluasi.
  const repriceProject = async (
    axis: { urgency: Urgency } | { impact: Impact }
  ) => {
    // Snapshot Tier 2 bersifat immutable. Penilaian ulang harus membuat revisi
    // assessment baru melalui kalkulator lengkap, bukan menulis kolom legacy.
    if (project.current_priority_assessment_id || project.current_priority_assessment) return;

    const nextUrgency = 'urgency' in axis ? axis.urgency : project.urgency;
    const nextImpact = 'impact' in axis ? axis.impact : project.impact;

    const updates: Partial<Project> = { ...axis };

    if (nextUrgency && nextImpact) {
      const calculated = calculatePriority(nextUrgency, nextImpact);
      updates.priority = toDbPriority(calculated);
      updates.priority_set_by = user?.id ?? null;
      updates.priority_set_at = new Date().toISOString();

      // Kuadran dan dasar penilaian hanya bisa dihitung ulang kalau effort sudah
      // pernah dinilai. Kalau belum, keduanya dikosongkan supaya tidak ada label
      // basi yang bertahan dari kombinasi sumbu yang sudah tidak berlaku.
      if (project.effort) {
        updates.priority_quadrant = calculateQuadrant(calculated, project.effort);
        updates.priority_rationale = buildPriorityRationale({
          urgency: nextUrgency,
          impact: nextImpact,
          effort: project.effort,
        });
      } else {
        updates.priority_quadrant = null;
        updates.priority_rationale = null;
      }
    }

    await updateProject(project.id, updates);
  };

  const handleUpdateUrgency = (urgencyValue: string) => {
    const label = urgencyConfig[urgencyValue]?.label || urgencyValue;
    showConfirmation(
      'Ubah Urgensi',
      `Apakah Anda yakin ingin mengubah Urgensi menjadi "${label}"? Penilaian prioritas akan dibekukan ulang atas nama Anda.`,
      async () => {
        await repriceProject({ urgency: urgencyValue as Urgency });
        setConfirmDialog(prev => ({ ...prev, open: false }));
      }
    );
  };

  const handleUpdateImpact = (impactValue: string) => {
    const label = impactConfig[impactValue]?.label || impactValue;
    showConfirmation(
      'Ubah Impact',
      `Apakah Anda yakin ingin mengubah Impact menjadi "${label}"? Penilaian prioritas akan dibekukan ulang atas nama Anda.`,
      async () => {
        await repriceProject({ impact: impactValue as Impact });
        setConfirmDialog(prev => ({ ...prev, open: false }));
      }
    );
  };

  const handleUpdateProgressStatus = (progressStatus: ProjectProgressStatus) => {
    showConfirmation(
      'Ubah Status Progres',
      `Apakah Anda yakin ingin mengubah status progres proyek menjadi "${progressStatusConfig[progressStatus].label}"?`,
      async () => {
        await updateProject(project.id, { progress_status: progressStatus });
        setConfirmDialog(prev => ({ ...prev, open: false }));
      }
    );
  };

  const handleDeleteProject = () => {
    showConfirmation(
      'Hapus Proyek',
      `Apakah Anda yakin ingin menghapus proyek "${project.title}"? Semua task dan data terkait akan ikut terhapus. Tindakan ini tidak dapat dibatalkan.`,
      async () => {
        const result = await deleteProject(project.id);
        setConfirmDialog(prev => ({ ...prev, open: false }));
        if (result.success) {
          navigate('/manage');
        }
      }
    );
  };

  const handleShareProject = async () => {
    setSharingProject(true);
    try {
      // shortcut: satu token dipakai bersama, jadi /monitor/<token> masih membuka
      // semua proyek. Buat token per proyek + RPC kalau isolasi antarproyek dibutuhkan.
      const { data: existing } = await monitoringLinksTable()
        .select('token')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      let token = existing?.token;
      if (!token) {
        const { data: created, error } = await monitoringLinksTable()
          .insert({ created_by: user.id })
          .select('token')
          .single();
        if (error || !created) throw error ?? new Error('Link tidak tersedia');
        token = created.token;
      }
      const link = `${window.location.origin}/monitor/${token}/project/${project.id}`;
      if (await copyText(link)) {
        toast({ title: 'Link proyek disalin', description: 'Kirimkan tautan ini agar proyek bisa dipantau tanpa login.' });
      } else {
        setShareLink(link);
      }
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error sharing project:', error);
      toast({ title: 'Gagal membagikan', description: 'Link proyek tidak bisa dibuat atau disalin.', variant: 'destructive' });
    } finally {
      setSharingProject(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!shareLink) return;
    if (await copyText(shareLink)) {
      toast({ title: 'Link proyek disalin' });
    } else {
      toast({ title: 'Gagal menyalin', description: 'Pilih lalu salin link dari kolom.', variant: 'destructive' });
    }
  };

  // Only super admin can directly edit projects
  const canEdit = isSuperAdmin;
  const priorityAssessment = project.current_priority_assessment ?? null;
  const hasTier2Assessment = Boolean(project.current_priority_assessment_id || priorityAssessment);
  // Skala, daftar kriteria, dan penanganan proyek mandatory dibaca dari
  // method_snapshot milik baris ini, bukan dari konstanta metode yang aktif.
  const assessmentView = priorityAssessment ? buildPriorityAssessmentView(priorityAssessment) : null;

  // Ringkasan progres untuk hero card; sumbernya sama dengan Gantt (rata-rata progress task).
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter(t => t.status === 'completed').length;
  const avgProgress = totalTasks > 0
    ? Math.round(tasks.reduce((sum, t) => sum + (t.progress || 0), 0) / totalTasks)
    : 0;

  const handleDownloadAssessmentForm = async () => {
    if (!priorityAssessment) return;
    setIsExportingAssessment(true);
    try {
      await exportPriorityAssessmentFormPdf(project);
      toast({ title: 'Formulir Diunduh', description: 'Formulir evaluasi prioritas berhasil diekspor ke PDF.' });
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error exporting assessment form:', error);
      toast({ title: 'Gagal', description: 'Gagal membuat formulir evaluasi. Silakan coba lagi.', variant: 'destructive' });
    } finally {
      setIsExportingAssessment(false);
    }
  };

  return (
    <SimpleLayout>
      <div className="space-y-6">
        {/* Back Button & Header */}
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="outline" className={cn('text-xs', statusConfig[project.status]?.className || 'bg-muted text-muted-foreground')}>
                {statusConfig[project.status]?.label || project.status}
              </Badge>
              {hasTier2Assessment && (
                <>
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-xs',
                      priorityAssessment
                        ? recommendationConfig[priorityAssessment.calculated_recommendation].className
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {priorityAssessment
                      ? recommendationConfig[priorityAssessment.calculated_recommendation].label
                      : 'Penilaian Tier 2 terkunci'}
                  </Badge>
                  {priorityAssessment && (
                    <Badge variant="outline" className="text-xs">
                      {project.requester_decision === 'accepted' && priorityAssessment.final_decision === 'deferred'
                        ? 'Keputusan awal'
                        : 'Keputusan'}: {finalDecisionConfig[priorityAssessment.final_decision].label}
                    </Badge>
                  )}
                  {project.requester_decision === 'accepted' && priorityAssessment?.final_decision === 'deferred' && (
                    <Badge variant="outline" className="text-xs bg-success/10 text-success border-success/20">
                      Jadwal diterima pengaju · Masuk portofolio
                    </Badge>
                  )}
                </>
              )}
              {/* Urgensi - Editable by Project Executor. Nilai kosong ditampilkan
                  sebagai placeholder, BUKAN diberi default 'medium' — default
                  tersembunyi membuat sumbu prioritas terisi tanpa ada yang menilai. */}
              {!hasTier2Assessment && (project.status === 'approved' || project.status === 'active') && (
                isExecutorViewing ? (
                  <Select value={project.urgency} onValueChange={(v) => handleUpdateUrgency(v)}>
                    <SelectTrigger className="h-6 w-auto gap-1 px-2 text-xs border-dashed">
                      <span className={cn('font-medium')}>
                        {project.urgency ? urgencyConfig[project.urgency]?.label : 'Urgensi: belum dinilai'}
                      </span>
                    </SelectTrigger>
                    <SelectContent>
                      {urgencyOptions.map(opt => (
                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : project.urgency ? (
                  <Badge variant="outline" className={cn('text-xs', urgencyConfig[project.urgency]?.className || '')}>
                    {urgencyConfig[project.urgency]?.label || project.urgency}
                  </Badge>
                ) : null
              )}
              {/* Impact - Editable by Super Admin */}
              {!hasTier2Assessment && (project.status === 'approved' || project.status === 'active') && (
                isSuperAdmin ? (
                  <Select value={project.impact} onValueChange={(v) => handleUpdateImpact(v)}>
                    <SelectTrigger className="h-6 w-auto gap-1 px-2 text-xs border-dashed">
                      <span className={cn('font-medium')}>
                        {project.impact ? impactConfig[project.impact]?.label : 'Impact: belum dinilai'}
                      </span>
                    </SelectTrigger>
                    <SelectContent>
                      {impactOptions.map(opt => (
                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : project.impact ? (
                  <Badge variant="outline" className={cn('text-xs', impactConfig[project.impact]?.className || '')}>
                    {impactConfig[project.impact]?.label || project.impact}
                  </Badge>
                ) : null
              )}
              {/* Badge prioritas - membaca keputusan yang DIBEKUKAN, bukan
                  menghitung ulang dari urgency/impact saat render. Menghitung ulang
                  akan membuat keputusan lama berubah sendiri begitu matriks atau
                  ambang batas disetel ulang — hal yang justru sengaja dihindari
                  _batch6_priority_gate.sql. */}
              {!hasTier2Assessment && (project.status === 'approved' || project.status === 'active') && (
                project.is_priority !== null && project.is_priority !== undefined ? (
                  <>
                    <Badge
                      variant="outline"
                      className={cn('text-xs', priorityConfig[project.priority]?.className || 'bg-muted text-muted-foreground')}
                    >
                      Prioritas: {priorityConfig[project.priority]?.label || project.priority}
                    </Badge>
                    {project.priority_quadrant && (
                      <Badge
                        variant="outline"
                        className={cn('text-xs', quadrantConfig[project.priority_quadrant].className)}
                      >
                        {quadrantConfig[project.priority_quadrant].label}
                      </Badge>
                    )}
                  </>
                ) : (
                  <Badge variant="outline" className="text-xs bg-muted text-muted-foreground">
                    Prioritas: Belum dinilai
                  </Badge>
                )
              )}
              {/* Fallback: show old priority if no urgency/impact set yet */}
              {!hasTier2Assessment && (project.status !== 'approved' && project.status !== 'active') && (
                <Badge variant="outline" className={cn('text-xs', priorityConfig[project.priority]?.className || 'bg-muted text-muted-foreground')}>
                  {priorityConfig[project.priority]?.label || project.priority || 'Tidak Ada'}
                </Badge>
              )}
              {/* Progress Status Badge/Selector */}
              {(project.status === 'approved' || project.status === 'active') && (
                isSuperAdmin ? (
                  <Select value={project.progress_status || 'in_progress'} onValueChange={(v) => handleUpdateProgressStatus(v as ProjectProgressStatus)}>
                    <SelectTrigger className="h-6 w-auto gap-1 px-2 text-xs border-dashed">
                      {(() => {
                        const status = project.progress_status || 'in_progress';
                        const Icon = progressStatusConfig[status].icon;
                        return (
                          <span className={cn('font-medium flex items-center gap-1')}>
                            <Icon className="w-3 h-3" />
                            {progressStatusConfig[status].label}
                          </span>
                        );
                      })()}
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="in_progress">
                        <span className="flex items-center gap-2">
                          <PlayCircle className="w-4 h-4 text-success" />
                          Aktif
                        </span>
                      </SelectItem>
                      <SelectItem value="on_progress">
                        <span className="flex items-center gap-2">
                          <LoaderCircle className="w-4 h-4 text-primary" />
                          On Progress
                        </span>
                      </SelectItem>
                      <SelectItem value="on_hold">
                        <span className="flex items-center gap-2">
                          <PauseCircle className="w-4 h-4 text-warning" />
                          Pending
                        </span>
                      </SelectItem>
                      <SelectItem value="completed">
                        <span className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-primary" />
                          Selesai
                        </span>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                ) : project.progress_status && (
                  (() => {
                    const config = progressStatusConfig[project.progress_status];
                    const Icon = config.icon;
                    return (
                      <Badge variant="outline" className={cn('text-xs', config.className)}>
                        <Icon className="w-3 h-3 mr-1" />
                        {config.label}
                      </Badge>
                    );
                  })()
                )
              )}
            </div>
            {isEditing ? (
              <Input value={editForm.title} onChange={(e) => setEditForm(prev => ({ ...prev, title: e.target.value }))}
                className="text-2xl font-bold h-auto py-1" placeholder="Judul proyek" />
            ) : (
              <h1 className="text-2xl font-bold text-foreground">{project.title}</h1>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {/* Super Admin: Share, Assign Users & Unit Kerja Buttons */}
            {isSuperAdmin && project.status === 'approved' && !isEditing && (
              <>
                <Button variant="outline" size="sm" onClick={handleShareProject} disabled={sharingProject} className="gap-2">
                  <Share2 className="w-4 h-4" /> {sharingProject ? 'Menyiapkan...' : 'Share Proyek'}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setShowAssignmentDialog(true)} className="gap-2">
                  <Users className="w-4 h-4" /> Assign User
                </Button>
                <Button variant="outline" size="sm" onClick={() => setShowUnitKerjaAssignmentDialog(true)} className="gap-2">
                  <Building2 className="w-4 h-4" /> Assign Unit Kerja
                </Button>
              </>
            )}
            {/* Admin Delete Button */}
            {isSuperAdmin && !isEditing && (
              <Button variant="outline" size="sm" onClick={handleDeleteProject} className="gap-2 text-destructive hover:text-destructive hover:bg-destructive/10">
                <Trash2 className="w-4 h-4" /> Hapus
              </Button>
            )}
            {/* Admin Edit Button */}
            {canEdit && !isEditing && (
              <Button variant="outline" size="sm" onClick={startEditing} className="gap-2">
                <Edit2 className="w-4 h-4" /> Edit
              </Button>
            )}
            {/* User Edit Request Button - only for approved projects */}
            {isProjectOwner && project.status === 'approved' && !isEditing && (
              <Button variant="outline" size="sm" onClick={() => setShowEditRequestDialog(true)} className="gap-2">
                <Send className="w-4 h-4" /> Ajukan Perubahan
              </Button>
            )}
            {isEditing && (
              <>
                <Button variant="outline" size="sm" onClick={() => setIsEditing(false)} className="gap-2">
                  <X className="w-4 h-4" /> Batal
                </Button>
                <Button size="sm" onClick={handleSaveDetails} className="gap-2">
                  <Save className="w-4 h-4" /> Simpan
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Progress hero: progres jadi fokus utama, detail pendukung diringkas */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardContent className="p-6">
              <p className="text-sm font-medium text-muted-foreground">Progres Proyek</p>
              <div className="mt-1 flex items-end gap-1">
                <span className="text-5xl font-bold leading-none tabular-nums">{avgProgress}</span>
                <span className="pb-1 text-xl font-semibold text-muted-foreground">%</span>
              </div>
              <Progress value={avgProgress} className="mt-4 h-3" />
              <p className="mt-2 text-sm text-muted-foreground">
                {totalTasks > 0
                  ? `${completedTasks} dari ${totalTasks} task selesai`
                  : 'Belum ada task pada proyek ini'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <dl className="divide-y divide-border">
                <div className="flex items-start justify-between gap-3 px-4 py-3">
                  <dt className="text-xs text-muted-foreground">Unit</dt>
                  <dd className="min-w-0 text-right text-sm font-medium">
                    {isEditing ? (
                      <Input value={editForm.unit} onChange={(e) => setEditForm(prev => ({ ...prev, unit: e.target.value }))}
                        className="h-8 text-right" />
                    ) : (
                      <>
                        {project.unit}
                        {unitKerjaAssignments.length > 0 && (
                          <span className="block text-xs font-normal text-muted-foreground">
                            {unitKerjaAssignments.map(a => a.unit_kerja?.name).filter(Boolean).join(', ')}
                          </span>
                        )}
                      </>
                    )}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 px-4 py-3">
                  <dt className="text-xs text-muted-foreground">Pengaju</dt>
                  <dd className="min-w-0 text-right text-sm font-medium">{project.requester_name}</dd>
                </div>
                <div className="flex items-start justify-between gap-3 px-4 py-3">
                  <dt className="text-xs text-muted-foreground">PIC</dt>
                  <dd className="min-w-0 text-right text-sm font-medium">
                    {isEditing ? (
                      <Select value={editForm.pic || '_none'} onValueChange={(v) => setEditForm(prev => ({ ...prev, pic: v === '_none' ? '' : v }))}>
                        <SelectTrigger className="ml-auto h-8 w-40">
                          <SelectValue placeholder="Pilih PIC" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="_none">Belum ditentukan</SelectItem>
                          {activePicOptions.map(opt => (
                            <SelectItem key={opt.name} value={opt.name}>{opt.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      project.pic || 'Belum ditentukan'
                    )}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 px-4 py-3">
                  <dt className="text-xs text-muted-foreground">Periode</dt>
                  <dd className="min-w-0 text-right text-sm font-medium">
                    {isEditing ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button variant="outline" size="sm" className={cn("h-8 text-xs", !editForm.start_date && "text-muted-foreground")}>
                              {editForm.start_date ? format(editForm.start_date, "d/M/yy") : "Mulai"}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0"><CalendarComponent mode="single" selected={editForm.start_date || undefined} onSelect={(d) => setEditForm(prev => ({ ...prev, start_date: d || null }))} /></PopoverContent>
                        </Popover>
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button variant="outline" size="sm" className={cn("h-8 text-xs", !editForm.end_date && "text-muted-foreground")}>
                              {editForm.end_date ? format(editForm.end_date, "d/M/yy") : "Selesai"}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0"><CalendarComponent mode="single" selected={editForm.end_date || undefined} onSelect={(d) => setEditForm(prev => ({ ...prev, end_date: d || null }))} /></PopoverContent>
                        </Popover>
                      </div>
                    ) : (
                      project.start_date && project.end_date
                        ? `${format(parseISO(project.start_date), 'd MMM yyyy', { locale: localeId })} - ${format(parseISO(project.end_date), 'd MMM yyyy', { locale: localeId })}`
                        : 'Belum ditentukan'
                    )}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>

        {hasTier2Assessment && (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle>Ringkasan Penilaian Prioritas Tier 2</CardTitle>
                  <CardDescription>
                    Nilai berikut adalah snapshot keputusan dan tidak dihitung ulang dari kolom urgensi/impact legacy.
                  </CardDescription>
                </div>
                {priorityAssessment && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleDownloadAssessmentForm}
                    disabled={isExportingAssessment}
                    className="gap-2"
                  >
                    <Download className="w-4 h-4" />
                    {isExportingAssessment ? 'Menyiapkan...' : 'Unduh Formulir'}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {isEditing && isSuperAdmin ? (
                <ProjectAssessmentEditSection
                  includeAssessmentUpdate={includeAssessmentUpdate}
                  onIncludeAssessmentUpdateChange={setIncludeAssessmentUpdate}
                  assessment={assessmentDraft}
                  onAssessmentChange={(next) => {
                    const prevRec = calculateSopAssessment(assessmentDraft).recommendation;
                    const nextRec = calculateSopAssessment(next).recommendation;
                    setAssessmentDraft(next);
                    if (nextRec && nextRec !== prevRec) {
                      setEditFinalDecision(mapSopRecommendationToFinalDecision(nextRec));
                      setEditOverrideReason('');
                    }
                  }}
                  finalDecision={editFinalDecision}
                  onFinalDecisionChange={setEditFinalDecision}
                  finalDecisionNote={editFinalDecisionNote}
                  onFinalDecisionNoteChange={setEditFinalDecisionNote}
                  overrideReason={editOverrideReason}
                  onOverrideReasonChange={setEditOverrideReason}
                  priorityNote={editPriorityNote}
                  onPriorityNoteChange={setEditPriorityNote}
                  proposedStartDate={editProposedStartDate}
                  onProposedStartDateChange={setEditProposedStartDate}
                  proposedEndDate={editProposedEndDate}
                  onProposedEndDateChange={setEditProposedEndDate}
                  technicalNotes={editTechnicalNotes}
                  onTechnicalNotesChange={setEditTechnicalNotes}
                />
              ) : priorityAssessment ? (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">{assessmentView?.scoreLabel}</p>
                      <p className="text-lg font-semibold">{assessmentView?.scoreText}</p>
                    </div>
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">Effort</p>
                      <p className="text-lg font-semibold">{assessmentView?.effortText}</p>
                    </div>
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">Priority Index</p>
                      <p className="text-lg font-semibold">{assessmentView?.priorityIndexText}</p>
                    </div>
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">
                        {assessmentView?.financialGateLabel ? 'Gate Finansial' : 'Kelayakan'}
                      </p>
                      <p className="text-lg font-semibold">
                        {assessmentView?.financialGateLabel ?? assessmentView?.eligibilityLabel}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Badge
                      variant="outline"
                      className={cn('text-xs', recommendationConfig[priorityAssessment.calculated_recommendation].className)}
                    >
                      Rekomendasi: {recommendationConfig[priorityAssessment.calculated_recommendation].label}
                    </Badge>
                    <Badge variant="outline" className="text-xs">
                      {project.requester_decision === 'accepted' && priorityAssessment.final_decision === 'deferred'
                        ? 'Keputusan awal Steering Committee'
                        : 'Keputusan formal'}: {finalDecisionConfig[priorityAssessment.final_decision].label}
                    </Badge>
                    {project.requester_decision === 'accepted' && priorityAssessment.final_decision === 'deferred' && (
                      <Badge variant="outline" className="text-xs bg-success/10 text-success border-success/20">
                        Respons pengaju: jadwal diterima, status operasional disetujui
                      </Badge>
                    )}
                    {assessmentView?.financialGateLabel && (
                      <Badge variant="outline" className="text-xs">
                        Checklist: {assessmentView.eligibilityLabel}
                      </Badge>
                    )}
                    {/* Proyek mandatory tidak punya kuadran: tanpa skor dan effort
                        tidak ada sumbu yang bisa disilangkan. */}
                    {assessmentView?.quadrant && (
                      <Badge
                        variant="outline"
                        className={cn('text-xs', quadrantConfig[assessmentView.quadrant].className)}
                      >
                        {quadrantConfig[assessmentView.quadrant].label}
                      </Badge>
                    )}
{/*
                    <Badge variant="outline" className="text-xs">
                      Revisi {priorityAssessment.revision_no} ┬╖ {priorityAssessment.method_version}
                    </Badge>
                    */}
                  </div>

                  {/* Daftar kriteria mengikuti metode snapshot-nya sendiri: 7 pada
                      HTO-T2-1.0, 5 pada SOP 2026, dan kosong pada proyek mandatory. */}
                  {assessmentView && assessmentView.criterionScores.some((item) => item.score !== null) && (
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                      {assessmentView.criterionScores.map(({ key, score }) => (
                        <div key={key} className="rounded-md bg-muted/50 p-2 text-center">
                          <p className="text-xs font-medium uppercase">{key}</p>
                          <p className="text-base font-semibold">
                            {score === null ? '-' : `${score}/${assessmentView.scaleMax}`}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <p className="text-sm font-medium">Catatan keputusan Steering Committee</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                        {priorityAssessment.final_decision_note || 'Tidak ada catatan.'}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm font-medium">Metadata penilaian</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Dinilai {format(parseISO(priorityAssessment.assessed_at), 'd MMMM yyyy HH:mm', { locale: localeId })}
                      </p>
                    </div>
                  </div>

                  {priorityAssessment.override_reason && (
                    <div className="rounded-lg border border-warning/30 bg-warning/5 p-3">
                      <p className="text-sm font-medium">Alasan override rekomendasi</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                        {priorityAssessment.override_reason}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Proyek ini sudah terikat ke penilaian Tier 2. Detail snapshot tidak tersedia pada sesi ini,
                  sehingga kontrol prioritas legacy tetap dikunci.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Description Card */}
        <Card>
          <CardHeader><CardTitle>Deskripsi Proyek</CardTitle></CardHeader>
          <CardContent>
            {isEditing ? (
              <textarea
                value={editForm.description}
                onChange={(e) => setEditForm(prev => ({ ...prev, description: e.target.value }))}
                className="w-full min-h-[100px] p-3 border border-border rounded-md bg-background resize-y"
                placeholder="Deskripsi proyek..."
              />
            ) : (
              <p className="text-muted-foreground whitespace-pre-wrap">{project.description}</p>
            )}
          </CardContent>
        </Card>

        {/* Attachment Card */}
        {project.attachment_url && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Paperclip className="w-5 h-5" />
                File User Requirement
              </CardTitle>
            </CardHeader>
            <CardContent>
              {(() => {
                const isImageUrl = (url: string) => {
                  const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg'];
                  const lowerUrl = url.toLowerCase();
                  return imageExtensions.some(ext => lowerUrl.includes(ext));
                };

                if (isImageUrl(project.attachment_url)) {
                  return (
                    <a
                      href={project.attachment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block"
                    >
                      <div className="relative group">
                        <img
                          src={project.attachment_url}
                          alt="File User Requirement"
                          className="max-w-full max-h-96 rounded-lg border object-contain hover:opacity-90 transition-opacity cursor-pointer"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-background/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-lg">
                          <span className="text-sm font-medium flex items-center gap-1">
                            <ExternalLink className="w-4 h-4" />
                            Buka Gambar
                          </span>
                        </div>
                      </div>
                    </a>
                  );
                } else {
                  return (
                    <a
                      href={project.attachment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors"
                    >
                      <FileText className="w-4 h-4" />
                      <span>Lihat File User Requirement</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  );
                }
              })()}
            </CardContent>
          </Card>
        )}

        {project.admin_note && (
          <Card className={cn(
            "border-l-4",
            project.status === 'rejected' && "border-l-destructive",
            project.status === 'revision' && "border-l-warning",
            project.status === 'approved' && "border-l-success"
          )}>
            <CardHeader><CardTitle className="text-base">Catatan Admin</CardTitle></CardHeader>
            <CardContent>
              <p className="text-muted-foreground">{project.admin_note}</p>
            </CardContent>
          </Card>
        )}

        {/* Kendala Section - Only for approved projects */}
        {project.status === 'approved' && (
          <KendalaSection
            project={project}
            isSuperAdmin={isSuperAdmin}
            isProjectExecutor={isExecutorViewing}
            onUpdate={() => {
              window.location.reload();
            }}
          />
        )}

        {/* Pending Reminder Days - Super Admin only, for pending projects */}
        {isSuperAdmin && (project.status === 'pending' || project.status === 'pending_creation') && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="w-5 h-5" />
                Pengaturan Reminder Pending
              </CardTitle>
              <CardDescription>
                Atur berapa hari setelah pengajuan sistem mengirim reminder bahwa proyek ini masih pending.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-4">
                <Label htmlFor="reminder-days">Kirim reminder setelah</Label>
                <Select
                  value={String((project as ProjectWithReminder).pending_reminder_days || 30)}
                  onValueChange={async (value) => {
                    const days = parseInt(value);
                    await updateProject(project.id, { pending_reminder_days: days } as Partial<ProjectWithReminder>);
                  }}
                >
                  <SelectTrigger className="w-[120px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">7 hari</SelectItem>
                    <SelectItem value="10">10 hari</SelectItem>
                    <SelectItem value="14">14 hari</SelectItem>
                    <SelectItem value="21">21 hari</SelectItem>
                    <SelectItem value="30">30 hari</SelectItem>
                    <SelectItem value="45">45 hari</SelectItem>
                    <SelectItem value="60">60 hari</SelectItem>
                  </SelectContent>
                </Select>
                <span className="text-sm text-muted-foreground">sejak pengajuan</span>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Task Tracker & Timeline - approved and active projects */}
        {(project.status === 'approved' || project.status === 'active') && (
          <Tabs defaultValue="tracker" className="w-full">
            <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
              <TabsTrigger value="tracker">Task Tracker</TabsTrigger>
              <TabsTrigger value="kanban">Kanban Board</TabsTrigger>
              <TabsTrigger value="reports">Laporan Harian</TabsTrigger>
              <TabsTrigger value="meetings">Meeting</TabsTrigger>
            </TabsList>

            <TabsContent value="tracker" className="mt-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
                  <CardTitle>Task Tracker</CardTitle>
                  <div className="flex gap-2 flex-wrap">
                    {/* Executor: Daily Report Button */}
                    {isExecutorViewing && tasks.length > 0 && (
                      <Button onClick={() => setShowDailyReportDialog(true)} variant="default" className="gap-2">
                        <FileText className="w-4 h-4" />
                        Buat Laporan Harian
                      </Button>
                    )}

                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {project.start_date && project.end_date ? (
                    <SpreadsheetGantt
                      tasks={tasks}
                      projectStartDate={project.start_date}
                      projectEndDate={project.end_date}
                      onAddTask={addTask}
                      onUpdateTask={updateTask}
                      onDeleteTask={deleteTask}
                      projectId={project.id}
                      project={project}
                      isAdmin={isSuperAdmin}
                      isProjectExecutor={isExecutorViewing}
                      isProjectOwner={isProjectOwner || false}
                    />
                  ) : (
                    <div className="px-4 py-8 text-center text-muted-foreground">
                      <p>Tanggal proyek belum ditentukan</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="kanban" className="mt-4">
              <Card>
                <CardHeader><CardTitle>Kanban Board</CardTitle></CardHeader>
                <CardContent>
                  <ProjectKanbanBoard
                    project={project}
                    tasks={tasks}
                    loading={tasksLoading}
                    canManage={isSuperAdmin || isProjectExecutor}
                    canEditDetails={isSuperAdmin}
                    isSuperAdmin={isSuperAdmin}
                    onUpdateTask={updateTask}
                    onRefreshTasks={refetchTasks}
                    onAddTask={addTask}
                    onDeleteTask={deleteTask}
                  />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="reports" className="mt-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle>Laporan Harian</CardTitle>
                  {isExecutorViewing && tasks.length > 0 && (
                    <Button onClick={() => setShowDailyReportDialog(true)} className="gap-2">
                      <FileText className="w-4 h-4" />
                      Buat Laporan
                    </Button>
                  )}
                </CardHeader>
                <CardContent>
                  <DailyReportsView
                    key={dailyReportsKey}
                    projectId={project.id}
                    tasks={tasks}
                    projectTitle={project.title}
                  />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="meetings" className="mt-4">
              <ProjectMeetingsSection
                projectId={project.id}
                canManage={isSuperAdmin || project.requester_id === user.id}
              />
            </TabsContent>

          </Tabs>
        )}

        {project.status === 'approved' && (
          <ProjectTaskListSection
            tasks={tasks}
            loading={tasksLoading}
            project={project}
            isSuperAdmin={isSuperAdmin}
            onAddTask={addTask}
            onUpdateTask={updateTask}
            onDeleteTask={deleteTask}
          />
        )}

        {/* Project Documents Section */}
        {(project.status === 'approved' || project.status === 'active') && (
          <ProjectDocumentsSection
            projectId={project.id}
            canManage={isSuperAdmin || project.requester_id === user.id}
            tasks={tasks}
            onUpdateTask={isSuperAdmin ? updateTask : undefined}
            onEditTask={isSuperAdmin ? setAttachmentEditTask : undefined}
          />
        )}

        {/* Monev Summary Section - Only for approved projects */}
        {project.status === 'approved' && (
          <MonevSummarySection
            project={project}
            tasks={tasks}
            isSuperAdmin={isSuperAdmin}
            onUpdate={() => {
              window.location.reload();
            }}
          />
        )}
      </div>

      <ConfirmChangeDialog
        open={confirmDialog.open}
        onClose={() => setConfirmDialog(prev => ({ ...prev, open: false }))}
        onConfirm={confirmDialog.onConfirm}
        title={confirmDialog.title}
        description={confirmDialog.description}
      />

      {/* User Edit Request Dialog */}
      {project && (
        <UserEditRequestDialog
          project={project}
          open={showEditRequestDialog}
          onClose={() => setShowEditRequestDialog(false)}
        />
      )}

      {project && (
        <AdminTaskEditDialog
          open={!!attachmentEditTask}
          onClose={() => setAttachmentEditTask(null)}
          task={attachmentEditTask}
          projectStartDate={project.start_date || ''}
          projectEndDate={project.end_date || ''}
          onSubmit={updateTask}
        />
      )}



      {/* Daily Report Dialog for Executor */}
      {project && (
        <DailyReportDialog
          open={showDailyReportDialog}
          onOpenChange={setShowDailyReportDialog}
          tasks={tasks}
          projectId={project.id}
          onReportSubmitted={() => {
            setDailyReportsKey(prev => prev + 1);
          }}
        />
      )}

      {/* Assignment Dialog for Super Admin */}
      {project && (
        <ProjectAssignmentDialog
          projectId={project.id}
          projectTitle={project.title}
          open={showAssignmentDialog}
          onClose={() => setShowAssignmentDialog(false)}
        />
      )}

      {/* Unit Kerja Assignment Dialog for Super Admin */}
      {project && (
        <UnitKerjaAssignmentDialog
          projectId={project.id}
          projectTitle={project.title}
          open={showUnitKerjaAssignmentDialog}
          onClose={() => setShowUnitKerjaAssignmentDialog(false)}
        />
      )}
      {/* Share Project Dialog */}
      <Dialog open={shareLink !== null} onOpenChange={open => { if (!open) setShareLink(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Link Proyek</DialogTitle>
            <DialogDescription>
              Salin tautan ini agar proyek bisa dipantau tanpa login.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input
              readOnly
              aria-label="Link proyek"
              value={shareLink ?? ''}
              onFocus={event => event.currentTarget.select()}
            />
            <Button onClick={handleCopyShareLink}>Salin</Button>
          </div>
        </DialogContent>
      </Dialog>
    </SimpleLayout>
  );
}
