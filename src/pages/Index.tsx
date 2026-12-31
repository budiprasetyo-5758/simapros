import { canEditSubmission } from '@/lib/projectStatus';
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { SimpleLayout } from "@/components/layout/SimpleLayout";
import { ProjectCard, priorityConfig } from "@/components/dashboard/ProjectCard";
import { useAuth } from "@/hooks/useAuth";
import { useProjects } from "@/hooks/useProjects";
import { useMasterProyek } from "@/hooks/useMasterProyek";
import { useEditRequestCounts } from "@/hooks/useEditRequestCounts";
import { FileText, FolderKanban, PlayCircle, PauseCircle, CheckCircle2, XCircle, AlertTriangle, Search, ListTodo, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Share2, Link2, Copy, Check, X, Clock, Info, LoaderCircle } from "lucide-react";
import { ProjectActivityChart } from "@/components/dashboard/ProjectActivityChart";
import { DashboardTodoList } from "@/components/dashboard/DashboardTodoList";
import { DashboardDateFilter } from "@/components/dashboard/DashboardDateFilter";
import {
  createDefaultDashboardDateFilter,
  describeDashboardDateFilter,
  matchesDashboardDateFilter,
  type DashboardDateFilterValue,
} from "@/lib/dashboardDateFilter";
import { ProjectStatusBoard } from "@/components/dashboard/ProjectStatusBoard";
import { PROGRESS_STATUS_META, isKnownProgressStatus } from "@/lib/projectStatus";
import { useProjectEditRequests } from "@/hooks/useProjectEditRequests";
import { Button } from "@/components/ui/button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { id } from "date-fns/locale";
import { ProjectProgressStatus, Project, GanttTask } from "@/types/project";
import type { PriorityFinalDecision, PriorityRecommendation } from "@/types/priorityAssessment";
import { supabase } from "@/integrations/supabase/client";
import { usePicOptions } from "@/hooks/usePicOptions";
import { PriorityDecisionDialog } from "@/components/project/PriorityDecisionDialog";
import { ProjectEvaluationDialog } from "@/components/approval/ProjectEvaluationDialog";
import { createProjectEvaluationHandlers } from "@/lib/projectEvaluationActions";
import { buildPriorityAssessmentView } from "@/lib/priorityAssessmentView";

type CurrentPriorityAssessmentSnapshot = NonNullable<Project['current_priority_assessment']> & {
  priority_index?: number | string | null;
  score_percent?: number | string | null;
  calculated_recommendation?: PriorityRecommendation | null;
  recommendation?: PriorityRecommendation | null;
  final_decision?: PriorityFinalDecision | null;
};

interface MonitoringLink {
  id: string;
  token: string;
  created_at: string;
}

interface MonitoringLinksQueryBuilder {
  select: (columns: string) => MonitoringLinksQueryBuilder;
  eq: (column: string, value: boolean) => MonitoringLinksQueryBuilder;
  order: (
    column: string,
    options: { ascending: boolean },
  ) => Promise<{ data: MonitoringLink[] | null }>;
  insert: (values: { created_by: string }) => {
    select: (columns: string) => {
      single: () => Promise<{ data: MonitoringLink | null; error: unknown }>;
    };
  };
}

const monitoringLinksTable = () =>
  (supabase.from as unknown as (table: string) => MonitoringLinksQueryBuilder)('monitoring_links');

const getCurrentAssessment = (project: Project): CurrentPriorityAssessmentSnapshot | null =>
  project.current_priority_assessment ?? null;

const hasTier2AssessmentPointer = (project: Project) =>
  Boolean(project.current_priority_assessment_id || project.current_priority_assessment);

const toFiniteNumber = (value?: number | string | null) => {
  const numberValue = typeof value === 'string' ? Number(value) : value;
  return typeof numberValue === 'number' && Number.isFinite(numberValue) ? numberValue : null;
};

const assessmentLaneRank = (project: Project) => {
  const assessment = getCurrentAssessment(project);
  if (!assessment) return null;

  // Keputusan Steering Committee "deferred" tetap dipertahankan sebagai
  // snapshot audit. Setelah pengaju menerima jadwal, status operasionalnya
  // menjadi approved dan proyek harus kembali ke lane eksekusi.
  if (project.requester_decision === 'accepted' && project.status === 'approved') return 0;

  const lane = assessment.final_decision
    ?? assessment.calculated_recommendation
    ?? assessment.recommendation;
  // Lane 0 = dieksekusi, 1 = bersyarat, 2 = tertahan/ditunda, 3 = ditutup.
  // Keluaran SOP 2026 (mandatory/queued/gated) ikut dipetakan di sini supaya
  // proyek Priority 0 selalu berada di atas proyek yang sekadar disetujui.
  const ranks: Record<PriorityFinalDecision | PriorityRecommendation, number> = {
    mandatory: -1,
    approved: 0,
    go: 0,
    queued: 0,
    conditional: 1,
    conditional_go: 1,
    gated: 2,
    deferred: 2,
    defer: 2,
    rejected: 3,
    no_go: 3,
  };
  return lane ? ranks[lane] : 4;
};

type DashboardSort = 'priority' | 'score_desc' | 'newest' | 'deadline' | 'manual';
const PAGE_SIZE = 8;

// Kelipatan 12 agar baris card genap: 3 card/baris (executor) dan 4 card/baris.
const PAGE_SIZE_OPTIONS = [12, 24, 36, 48];

function PageSizeSelect({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <Select value={String(value)} onValueChange={(nextValue) => onChange(Number(nextValue))}>
      <SelectTrigger className="w-[150px]" aria-label="Jumlah proyek per halaman">
        <SelectValue placeholder="Tampilkan" />
      </SelectTrigger>
      <SelectContent>
        {PAGE_SIZE_OPTIONS.map((size) => (
          <SelectItem key={size} value={String(size)}>Tampilkan {size}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PaginatedProjectGrid({
  projects,
  pageSize,
  resetKey,
  className,
  renderProject,
}: {
  projects: Project[];
  pageSize: number;
  resetKey: string;
  className: string;
  renderProject: (project: Project) => ReactNode;
}) {
  const [page, setPage] = useState(1);

  // Filter, sort, atau ukuran halaman berubah -> mulai lagi dari halaman pertama.
  useEffect(() => {
    setPage(1);
  }, [resetKey, pageSize]);

  const totalPages = Math.max(1, Math.ceil(projects.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const visibleProjects = projects.slice(start, start + pageSize);

  return (
    <>
      <div className={className}>
        {visibleProjects.map(renderProject)}
      </div>
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2">
          <p className="text-sm text-muted-foreground">
            Menampilkan {start + 1}–{Math.min(start + pageSize, projects.length)} dari {projects.length}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1}>
              <ChevronLeft className="w-4 h-4 mr-1" /> Sebelumnya
            </Button>
            <span className="text-sm text-muted-foreground">Halaman {currentPage} dari {totalPages}</span>
            <Button variant="outline" size="sm" onClick={() => setPage(currentPage + 1)} disabled={currentPage >= totalPages}>
              Berikutnya <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

export default function Index() {
  const navigate = useNavigate();
  const { user, loading: authLoading, isAdmin, isSuperAdmin, isProjectExecutor, profile } = useAuth();
  const {
    projects,
    loading: projectsLoading,
    respondToPriority,
    reorderProjects,
    recordPriorityAssessment,
    updateProjectStatus,
    updateReviewState,
  } = useProjects({ pollReviews: true });
  const { masterProyek } = useMasterProyek();
  const { activePicOptions } = usePicOptions('project');
  const { getCount, pendingStatusByProject, refetch: refetchEditRequestCounts } = useEditRequestCounts();
  const { createEditRequest } = useProjectEditRequests();
  const [masterFilter, setMasterFilter] = useState<string>("all");
  const [picFilter, setPicFilter] = useState<string>("all");
  const [progressFilter, setProgressFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<DashboardSort>("priority");
  const [pageSize, setPageSize] = useState(12);
  const [overdueTasks, setOverdueTasks] = useState<(GanttTask & { project_title: string; master_proyek_id?: string })[]>([]);
  const [showAllOverdueTasks, setShowAllOverdueTasks] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState<DashboardDateFilterValue>(createDefaultDashboardDateFilter);
  const [priorityDecisionProject, setPriorityDecisionProject] = useState<Project | null>(null);
  const [evaluationProject, setEvaluationProject] = useState<Project | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [requestingProjectId, setRequestingProjectId] = useState<string | null>(null);
  // Proyek eksekutor dibatasi ke yang di-assign atau yang ia buat sendiri.
  const [assignedProjectIds, setAssignedProjectIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user || !isProjectExecutor || isSuperAdmin) return;
    let cancelled = false;
    supabase
      .from("project_assignments")
      .select("project_id")
      .eq("user_id", user.id)
      .then(({ data }) => {
        if (!cancelled) setAssignedProjectIds(new Set((data ?? []).map((row) => row.project_id)));
      });
    return () => {
      cancelled = true;
    };
  }, [user, isProjectExecutor, isSuperAdmin]);

// kembali ke halaman 1 saat urutan, filter, atau pencarian berubah
useEffect(() => {
  setCurrentPage(1);
}, [sortBy, picFilter, masterFilter, progressFilter, searchQuery]);
  const { toast } = useToast();

  // Semua daftar card memakai kunci reset yang sama agar pagination kembali ke
  // halaman pertama ketika filter, pencarian, atau urutan berubah.
  const filterResetKey = [
    searchQuery,
    masterFilter,
    picFilter,
    progressFilter,
    sortBy,
    dateFilter.mode,
    dateFilter.month,
    dateFilter.day,
    dateFilter.start,
    dateFilter.end,
  ].join('|');

  // Share dashboard state
  const [showSharePopover, setShowSharePopover] = useState(false);
  const [monitoringLinks, setMonitoringLinks] = useState<{ id: string; token: string; created_at: string }[]>([]);
  const [shareCopied, setShareCopied] = useState<string | null>(null);
  const [generatingLink, setGeneratingLink] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/auth");
    }
    // Redirect to profile page if profile is not completed
    if (!authLoading && user && profile && !profile.profile_completed) {
      navigate("/profile");
    }
  }, [user, authLoading, profile, navigate]);

  // Fetch monitoring links for super admin
  useEffect(() => {
    if (!user || !isSuperAdmin) return;
    monitoringLinksTable().select('id, token, created_at').eq('is_active', true).order('created_at', { ascending: false }).then(({ data }) => {
      setMonitoringLinks(data ?? []);
    });
  }, [user, isSuperAdmin]);

  const handleGenerateMonitoringLink = async () => {
    setGeneratingLink(true);
    const { data, error } = await monitoringLinksTable().insert({ created_by: user!.id }).select('id, token, created_at').single();
    if (error) { toast({ title: 'Gagal', description: 'Gagal membuat link', variant: 'destructive' }); setGeneratingLink(false); return; }
    if (!data) { toast({ title: 'Gagal', description: 'Data link tidak tersedia', variant: 'destructive' }); setGeneratingLink(false); return; }
    setMonitoringLinks(prev => [data, ...prev]);
    const url = `${window.location.origin}/monitor/${data.token}`;
    navigator.clipboard.writeText(url);
    setShareCopied(data.id);
    toast({ title: 'Link dibuat & disalin!', description: 'Link monitoring berhasil dibuat dan disalin ke clipboard.' });
    setTimeout(() => setShareCopied(null), 2000);
    setGeneratingLink(false);
  };

  const handleCopyMonitoringLink = (token: string, id: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/monitor/${token}`);
    setShareCopied(id);
    toast({ title: 'Link disalin!' });
    setTimeout(() => setShareCopied(null), 2000);
  };

  // Fetch overdue tasks for executor dashboard
  useEffect(() => {
    const fetchOverdueTasks = async () => {
      if (!user || !projects.length) return;

      const activeProjectIds = projects
        .filter(p => p.status === 'approved' || p.status === 'active')
        .map(p => p.id);

      if (activeProjectIds.length === 0) {
        setOverdueTasks([]);
        return;
      }

      const today = new Date().toISOString().split('T')[0];

      const { data, error } = await supabase
        .from('gantt_tasks')
        .select('*')
        .in('project_id', activeProjectIds)
        .lt('end_date', today)
        .neq('status', 'completed');

      if (!error && data) {
        const tasksWithProject = data.map(task => {
          const project = projects.find(p => p.id === task.project_id);
          return {
            id: task.id,
            project_id: task.project_id,
            name: task.name,
            description: task.description || '',
            pic: task.pic || '',
            start_date: task.start_date,
            end_date: task.end_date,
            progress: task.progress || 0,
            status: (task.status as GanttTask['status']) || 'not_started',
            wbs_number: task.wbs_number || '',
            monev: task.monev || '',
            phase: task.phase || '',
            parent_task_id: (task as unknown as { parent_task_id?: string | null }).parent_task_id || null,
            project_title: project?.title || 'Unknown Project',
            master_proyek_id: project?.master_proyek_id,
          };
        });
        setOverdueTasks(tasksWithProject);
      }
    };

    fetchOverdueTasks();
  }, [user, projects]);

  if (authLoading || projectsLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Memuat...</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  // For project executors, only show approved/active projects they created or are assigned to
  // For super admins, show all projects
  // For regular users, show their own projects (handled by RLS)
  const displayProjects = isProjectExecutor && !isSuperAdmin
    ? projects.filter(p =>
        (p.status === 'approved' || p.status === 'active') &&
        (p.requester_id === user.id || assignedProjectIds.has(p.id))
      )
    : projects;

  // Papan eksekutor tetap menampilkan semua proyek yang di-assign; filter
  // tanggal hanya berlaku pada dashboard utama.
  const dateFilteredProjects = isProjectExecutor && !isSuperAdmin
    ? displayProjects
    : displayProjects.filter((project) => matchesDashboardDateFilter(project.created_at, dateFilter));

  // Apply search filter
  let filteredProjects = searchQuery.trim()
    ? dateFilteredProjects.filter(p =>
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.unit.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.requester_name.toLowerCase().includes(searchQuery.toLowerCase())
    )
    : dateFilteredProjects;

  // Apply master proyek filter
  filteredProjects = masterFilter === "all"
    ? filteredProjects
    : filteredProjects.filter(p => p.master_proyek_id === masterFilter);

  // Apply PIC filter
  filteredProjects = picFilter === "all"
    ? filteredProjects
    : filteredProjects.filter(p => p.pic === picFilter);

  // Apply progress/rejected status filter
  if (progressFilter === "rejected") {
    filteredProjects = filteredProjects.filter((p) => p.status === "rejected");
  } else if (progressFilter !== "all") {
    filteredProjects = filteredProjects.filter(p =>
      (p.status === 'approved' || p.status === 'active') &&
      p.progress_status === progressFilter
    );
  }

  const stats = {
    // Only count approved/active projects in total â€” pending, rejected, and revision are excluded
    total: dateFilteredProjects.filter((p) => p.status === "approved" || p.status === "active").length,
    approved: dateFilteredProjects.filter((p) => p.status === "approved" || p.status === "active").length,
    pending: dateFilteredProjects.filter((p) => p.status === "pending" || p.status === "pending_creation").length,
    revision: dateFilteredProjects.filter((p) => p.status === "revision").length,
    rejected: dateFilteredProjects.filter((p) => p.status === "rejected").length,
  };

  const activeProjects = filteredProjects.filter((p) => p.status === "approved" || p.status === "active");
  const pendingProjects = filteredProjects.filter((p) =>
    (p.status === "pending" || p.status === "pending_creation")
    && (!isProjectExecutor || p.requester_id === user?.id));
  const rejectedProjects = filteredProjects.filter((p) => p.status === "rejected");
  const revisionProjects = filteredProjects.filter((p) => p.status === "revision" && p.requester_id === user?.id);
  // Keputusan "Ditunda" membutuhkan tanggapan pengaju atas jadwal tindak lanjut.
  const deprioritizedProjects = filteredProjects.filter((p) => p.status === "deprioritized");

  const dateFilterLabel = describeDashboardDateFilter(dateFilter);
  const hasBaseActiveProjects = displayProjects.some(
    (p) => p.status === "approved" || p.status === "active",
  );
  // Section tetap tampil saat filter tanggal aktif agar tombol kalender tidak hilang.
  const showActiveProjectsSection =
    progressFilter !== "rejected" &&
    (activeProjects.length > 0 || (dateFilter.mode !== "all" && hasBaseActiveProjects));

  // Progress status counts - computed from dateFilteredProjects (NOT filteredProjects) so counts stay stable
  const approvedActiveUnfiltered = dateFilteredProjects.filter(p => p.status === 'approved' || p.status === 'active');
  const progressCounts = {
    in_progress: approvedActiveUnfiltered.filter(p => p.progress_status === 'in_progress').length,
    on_progress: approvedActiveUnfiltered.filter(p => p.progress_status === 'on_progress').length,
    on_hold: approvedActiveUnfiltered.filter(p => p.progress_status === 'on_hold').length,
    completed: approvedActiveUnfiltered.filter(p => p.progress_status === 'completed').length,
  };

  // Snapshot penilaian menjadi sumber ranking resmi: lane keputusan/rekomendasi,
  // lalu Total Skor ternormalisasi (score_percent) tertinggi.
  //
  // Memakai score_percent, BUKAN impact_score mentah maupun Priority Index.
  // impact_score berskala 1-5 pada snapshot lama dan 1-10 pada snapshot SOP,
  // sehingga membandingkannya langsung akan menempatkan proyek lama di bawah
  // tanpa gejala yang terlihat. Priority Index dibuang dari ranking karena SOP
  // mengurutkan murni dari Total Skor Akhir — proyek berdampak besar bereffort
  // berat tidak boleh tergeser proyek kecil yang mudah dikerjakan.
  const compareByPriority = (a: Project, b: Project) => {
    const aAssessment = getCurrentAssessment(a);
    const bAssessment = getCurrentAssessment(b);

    if (aAssessment && bAssessment) {
      const laneDiff = (assessmentLaneRank(a) ?? 4) - (assessmentLaneRank(b) ?? 4);
      if (laneDiff !== 0) return laneDiff;

      const aScore = buildPriorityAssessmentView(aAssessment).scorePercent ?? Number.NEGATIVE_INFINITY;
      const bScore = buildPriorityAssessmentView(bAssessment).scorePercent ?? Number.NEGATIVE_INFINITY;
      const scoreDiff = bScore - aScore;
      if (scoreDiff !== 0) return scoreDiff;
    } else if (aAssessment || bAssessment) {
      return aAssessment ? -1 : 1;
    } else if (hasTier2AssessmentPointer(a) || hasTier2AssessmentPointer(b)) {
      // Pointer Tier 2 tanpa objek relasi berarti snapshot tidak berhasil dimuat
      // (misalnya karena kontrak/RLS), bukan proyek legacy yang boleh diranking
      // memakai kolom prioritas lama.
      if (hasTier2AssessmentPointer(a) !== hasTier2AssessmentPointer(b)) {
        return hasTier2AssessmentPointer(a) ? -1 : 1;
      }
    } else {
      const legacyPriorityRank = (project: Project) => (project.is_priority === false ? 1 : 0);
      const legacyPriorityDiff = legacyPriorityRank(a) - legacyPriorityRank(b);
      if (legacyPriorityDiff !== 0) return legacyPriorityDiff;
    }

    const order: Record<ProjectProgressStatus, number> = { 'in_progress': 0, 'on_progress': 1, 'on_hold': 2, 'completed': 3 };
    const aOrder = order[a.progress_status || 'in_progress'];
    const bOrder = order[b.progress_status || 'in_progress'];
    return aOrder - bOrder;
  };

  // "Skor Tertinggi": urutan murni Total Skor Akhir (score_percent) tanpa lane
  // keputusan. Proyek mandatory (Priority 0) tidak punya skor dan tetap teratas;
  // proyek tanpa snapshot penilaian diletakkan paling bawah.
  const compareByScore = (a: Project, b: Project) => {
    const aAssessment = getCurrentAssessment(a);
    const bAssessment = getCurrentAssessment(b);
    const aMandatory = aAssessment ? buildPriorityAssessmentView(aAssessment).isMandatory : false;
    const bMandatory = bAssessment ? buildPriorityAssessmentView(bAssessment).isMandatory : false;
    if (aMandatory !== bMandatory) return aMandatory ? -1 : 1;

    const aScore = aAssessment ? buildPriorityAssessmentView(aAssessment).scorePercent : null;
    const bScore = bAssessment ? buildPriorityAssessmentView(bAssessment).scorePercent : null;
    if (aScore === null && bScore === null) return a.title.localeCompare(b.title);
    if (aScore === null) return 1;
    if (bScore === null) return -1;
    if (aScore !== bScore) return bScore - aScore;
    return a.title.localeCompare(b.title);
  };

  const compareByNewest = (a: Project, b: Project) =>
    new Date(b.created_at).getTime() - new Date(a.created_at).getTime();

  // Deadline terdekat lebih dulu; proyek tanpa end_date paling bawah.
  const compareByDeadline = (a: Project, b: Project) => {
    if (!a.end_date && !b.end_date) return a.title.localeCompare(b.title);
    if (!a.end_date) return 1;
    if (!b.end_date) return -1;
    return a.end_date.localeCompare(b.end_date) || a.title.localeCompare(b.title);
  };

  // Urutan kartu yang pernah di-drag; proyek tanpa kanban_order ikut prioritas.
  const compareByManual = (a: Project, b: Project) =>
    (a.kanban_order ?? Number.MAX_SAFE_INTEGER) - (b.kanban_order ?? Number.MAX_SAFE_INTEGER)
    || compareByPriority(a, b);

  const sortedActiveProjects = [...activeProjects].sort((a, b) => {
    switch (sortBy) {
      case 'score_desc':
        return compareByScore(a, b);
      case 'newest':
        return compareByNewest(a, b);
      case 'deadline':
        return compareByDeadline(a, b);
      case 'manual':
        return compareByManual(a, b);
      default:
        return compareByPriority(a, b);
    }
  });
    const totalPages = Math.max(1, Math.ceil(sortedActiveProjects.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedActiveProjects = sortedActiveProjects.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  // Get role-specific welcome message
  const getWelcomeMessage = () => {
    if (isSuperAdmin) {
      return "Kelola approval dan review semua perubahan project.";
    } else if (isProjectExecutor) {
      return "Kelola timeline dan update project yang telah disetujui. Semua perubahan membutuhkan approval Super Admin.";
    }
    return "Pantau status proyek Anda dan ajukan proyek baru.";
  };

  // Check if user is a regular user (not admin or executor)
  const isRegularUser = !isSuperAdmin && !isProjectExecutor;

  // Keputusan pengaju atas proyek berstatus Ditunda. Transisi status dijalankan
  // lewat RPC agar pengaju tidak perlu hak UPDATE langsung ke tabel projects.
  const {
    handlePriorityDecision: handleEvaluationPriorityDecision,
    handleRevision: handleEvaluationRevision,
  } = createProjectEvaluationHandlers({
    projects,
    recordPriorityAssessment,
    updateProjectStatus,
    toast,
  });

  const handlePriorityDecision = async (projectId: string, decision: 'accepted' | 'withdrawn') => {
    const result = await respondToPriority(projectId, decision);

    if (!result.success) {
      toast({
        title: "Gagal",
        description: "Terjadi kesalahan saat menyimpan keputusan Anda.",
        variant: "destructive",
      });
      return;
    }

    // Beri tahu HTO bahwa bola sudah tidak di tangan pengaju lagi
    const project = projects.find(p => p.id === projectId);
    if (project) {
      try {
        await supabase.functions.invoke('send-notification', {
          body: {
            type: decision === 'accepted' ? 'priority_accepted' : 'priority_withdrawn',
            projectId,
            projectTitle: project.title,
            notifySuperAdmins: true,
            sendEmail: true,
          },
        });
      } catch (error) {
        if (import.meta.env.DEV) {
          console.error('Error sending priority decision notification:', error);
        }
      }
    }

    toast({
      title: decision === 'accepted' ? "Jadwal Diterima" : "Pengajuan Ditarik",
      description: decision === 'accepted'
        ? "Proyek masuk antrean pengerjaan dengan jadwal yang diusulkan."
        : "Pengajuan Anda telah dibatalkan.",
    });
  };

  const handleRequestStatusChange = async (project: Project, next: ProjectProgressStatus) => {
    // Status hanya boleh diajukan untuk proyek yang di-assign ke eksekutor ini.
    if (!assignedProjectIds.has(project.id)) {
      toast({
        title: 'Tidak di-assign',
        description: 'Anda hanya dapat mengubah status proyek yang di-assign ke Anda.',
        variant: 'destructive',
      });
      return false;
    }
    if (pendingStatusByProject[project.id]) {
      toast({
        title: 'Sudah ada pengajuan',
        description: 'Tunggu approval Super Admin sebelum mengajukan status lain.',
      });
      return false;
    }

    setRequestingProjectId(project.id);
    const result = await createEditRequest(project.id, { proposed_progress_status: next });
    setRequestingProjectId(null);
    if (!result.success) return false;
    await refetchEditRequestCounts();
    return true;
  };

  const handleReorderProjects = async (ordered: Project[]) => {
    setSortBy('manual');
    await reorderProjects(ordered.map((project, index) => ({ id: project.id, kanban_order: index })));
  };

  // Executor-specific view
  if (isProjectExecutor && !isSuperAdmin) {
    // Dipakai filter alert task di bawah papan.
    const executorVisibleProjects = activeProjects;
    const ownSubmissions = projects.filter(project =>
      project.requester_id === user.id && ['pending', 'revision', 'rejected'].includes(project.status)
      && project.title.toLowerCase().includes(searchQuery.trim().toLowerCase()));

    return (
      <SimpleLayout>
        <div className="space-y-6">
          {/* Minimal welcome */}
          <div>
            <h1 className="text-xl font-semibold text-foreground">Selamat Datang, {profile?.name || "Eksekutor"}</h1>
            <p className="text-sm text-muted-foreground">{getWelcomeMessage()}</p>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Cari proyek berdasarkan judul, deskripsi, unit, atau pengaju..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>

          {/* Papan proyek ala kanban: satu kolom per status progres. */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Papan Proyek</h2>
              <div className="flex flex-col sm:flex-row gap-2">
                <Select value={sortBy} onValueChange={(value) => setSortBy(value as DashboardSort)}>
                  <SelectTrigger className="w-full sm:w-[180px]">
                    <SelectValue placeholder="Urutkan" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="priority">Prioritas</SelectItem>
                    <SelectItem value="score_desc">Skor Tertinggi</SelectItem>
                    <SelectItem value="newest">Terbaru</SelectItem>
                    <SelectItem value="deadline">Deadline Terdekat</SelectItem>
                    <SelectItem value="manual">Urutan manual</SelectItem>
                  </SelectContent>
                </Select>
                <SearchableSelect
                  value={masterFilter}
                  onValueChange={setMasterFilter}
                  placeholder="Filter kategori"
                  searchPlaceholder="Cari kategori..."
                  triggerClassName="w-full sm:w-[200px]"
                  className="w-[200px]"
                  options={[
                    { value: "all", label: "Semua Kategori" },
                    ...masterProyek.map((mp) => ({ value: mp.id, label: mp.name })),
                  ]}
                />
              </div>
            </div>

            <ProjectStatusBoard
              projects={sortedActiveProjects}
              assignedProjectIds={assignedProjectIds}
              pendingStatusByProject={pendingStatusByProject}
              requestingProjectId={requestingProjectId}
              onOpenProject={(project) => navigate(`/project/${project.id}`)}
              onRequestStatusChange={handleRequestStatusChange}
              onReorder={handleReorderProjects}
            />
          </div>

          {ownSubmissions.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Pengajuan Saya</h2>
              <PaginatedProjectGrid
                projects={ownSubmissions}
                pageSize={pageSize}
                resetKey={filterResetKey}
                className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
                renderProject={project => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    compact
                    onClick={canEditSubmission(project, user.id) ? () => navigate(`/edit/${project.id}`) : undefined}
                  />
                )}
              />
            </section>
          )}

          {/* Overdue Tasks Alert */}
          {(() => {
            // Apply search and category filters to overdue tasks
            let filteredOverdueTasks = overdueTasks;
            if (searchQuery.trim()) {
              const q = searchQuery.toLowerCase();
              filteredOverdueTasks = filteredOverdueTasks.filter(t =>
                t.name.toLowerCase().includes(q) ||
                t.project_title.toLowerCase().includes(q) ||
                t.pic.toLowerCase().includes(q)
              );
            }
            if (masterFilter !== "all") {
              filteredOverdueTasks = filteredOverdueTasks.filter(t => t.master_proyek_id === masterFilter);
            }
            const visibleProjectIds = new Set(executorVisibleProjects.map(p => p.id));
            filteredOverdueTasks = filteredOverdueTasks.filter(t => visibleProjectIds.has(t.project_id));

            const visibleTasks = showAllOverdueTasks ? filteredOverdueTasks : filteredOverdueTasks.slice(0, 3);
            const hasMore = filteredOverdueTasks.length > 3;

            return filteredOverdueTasks.length > 0 ? (
              <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4">
                <h3 className="font-semibold text-destructive flex items-center gap-2 mb-3">
                  <ListTodo className="w-5 h-5" />
                  Task Melewati Deadline ({filteredOverdueTasks.length})
                </h3>
                <div className="space-y-2">
                  {visibleTasks.map((task) => (
                    <div
                      key={task.id}
                      className="bg-background/80 border border-border rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => navigate(`/project/${task.project_id}`)}
                    >
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">{task.name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          Proyek: {task.project_title}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 flex-shrink-0">
                        {task.pic && (
                          <Badge variant="outline" className="text-xs">
                            PIC: {task.pic}
                          </Badge>
                        )}
                        <Badge variant="destructive" className="text-xs">
                          {format(new Date(task.end_date), "dd MMM yyyy", { locale: id })}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
                {hasMore && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAllOverdueTasks(!showAllOverdueTasks)}
                    className="w-full mt-3 text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    {showAllOverdueTasks ? (
                      <><ChevronUp className="w-4 h-4 mr-2" /> Sembunyikan</>
                    ) : (
                      <><ChevronDown className="w-4 h-4 mr-2" /> Lihat Semua ({filteredOverdueTasks.length} task)</>)}
                  </Button>
                )}
              </div>
            ) : null;
          })()}

        </div>
      </SimpleLayout>
    );
  }

  // Regular user and Super Admin view
  return (
    <SimpleLayout>
      <div className="space-y-6">
        {/* Minimal welcome */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-foreground">
              Selamat Datang, {profile?.name || "User"}
            </h1>
            <p className="text-sm text-muted-foreground">{getWelcomeMessage()}</p>
          </div>
            {isSuperAdmin && (
              <div className="relative">
                <Button
                  onClick={() => setShowSharePopover(!showSharePopover)}
                  variant="outline"
                  className="gap-2"
                >
                  <Share2 className="w-4 h-4" /> Share Dashboard
                </Button>
                {showSharePopover && (
                  <div className="absolute right-0 top-full mt-2 w-80 bg-card border border-border rounded-xl shadow-xl z-50 p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-semibold text-sm">
                        Link Monitoring Proyek
                      </h3>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => setShowSharePopover(false)}
                      >
                        <X className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground mb-3">
                      Bagikan link ini agar atasan bisa memantau proyek tanpa
                      login.
                    </p>
                    <Button
                      onClick={handleGenerateMonitoringLink}
                      disabled={generatingLink}
                      className="w-full mb-3 gap-2"
                      size="sm"
                    >
                      <Link2 className="w-4 h-4" />{" "}
                      {generatingLink ? "Membuat..." : "Buat Link Baru"}
                    </Button>
                    {monitoringLinks.length > 0 && (
                      <div className="space-y-2 max-h-40 overflow-y-auto">
                        {monitoringLinks.map((link) => (
                          <div
                            key={link.id}
                            className="flex items-center gap-2 p-2 bg-muted/50 rounded-lg"
                          >
                            <p className="text-[10px] text-muted-foreground font-mono truncate flex-1">
                              /monitor/{link.token.slice(0, 8)}...
                            </p>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 text-xs"
                              onClick={() =>
                                handleCopyMonitoringLink(link.token, link.id)
                              }
                            >
                              {shareCopied === link.id ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              {shareCopied === link.id ? "Disalin" : "Salin"}
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Cari proyek berdasarkan judul, deskripsi, unit, atau pengaju..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>

        {/* Stats Cards - Total + Progress Status + Rejected */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <Card
            className={`cursor-pointer transition-all ${progressFilter === "all" ? "ring-2 ring-primary" : ""}`}
            onClick={() => setProgressFilter("all")}
          >
            <CardContent className="flex items-center gap-2 px-3 py-2.5">
              <FolderKanban className="w-6 h-6 shrink-0 text-primary" />
              <div>
                <div className="text-xl font-semibold leading-tight">{stats.total}</div>
                <div className="text-xs text-muted-foreground">Total Proyek</div>
              </div>
            </CardContent>
          </Card>
          <Card
            className={`cursor-pointer transition-all ${progressFilter === "in_progress" ? "ring-2 ring-success" : ""}`}
            onClick={() => setProgressFilter("in_progress")}
          >
            <CardContent className="flex items-center gap-2 px-3 py-2.5">
              <PlayCircle className="w-6 h-6 shrink-0 text-success" />
              <div>
                <div className="text-xl font-semibold leading-tight">
                  {progressCounts.in_progress}
                </div>
                <div className="text-xs text-muted-foreground">Aktif</div>
              </div>
            </CardContent>
          </Card>
          <Card
            className={`cursor-pointer transition-all ${progressFilter === "on_progress" ? "ring-2 ring-primary" : ""}`}
            onClick={() => setProgressFilter("on_progress")}
          >
            <CardContent className="flex items-center gap-2 px-3 py-2.5">
              <LoaderCircle className="w-6 h-6 shrink-0 text-primary" />
              <div>
                <div className="text-xl font-semibold leading-tight">
                  {progressCounts.on_progress}
                </div>
                <div className="text-xs text-muted-foreground">On Progress</div>
              </div>
            </CardContent>
          </Card>
          <Card
            className={`cursor-pointer transition-all ${progressFilter === "on_hold" ? "ring-2 ring-warning" : ""}`}
            onClick={() => setProgressFilter("on_hold")}
          >
            <CardContent className="flex items-center gap-2 px-3 py-2.5">
              <PauseCircle className="w-6 h-6 shrink-0 text-warning" />
              <div>
                <div className="text-xl font-semibold leading-tight">
                  {progressCounts.on_hold}
                </div>
                <div className="text-xs text-muted-foreground">Pending</div>
              </div>
            </CardContent>
          </Card>
          <Card
            className={`cursor-pointer transition-all ${progressFilter === "completed" ? "ring-2 ring-primary" : ""}`}
            onClick={() => setProgressFilter("completed")}
          >
            <CardContent className="flex items-center gap-2 px-3 py-2.5">
              <CheckCircle2 className="w-6 h-6 shrink-0 text-primary" />
              <div>
                <div className="text-xl font-semibold leading-tight">
                  {progressCounts.completed}
                </div>
                <div className="text-xs text-muted-foreground">Selesai</div>
              </div>
            </CardContent>
          </Card>
          <button
            type="button"
            aria-pressed={progressFilter === "rejected"}
            onClick={() => setProgressFilter(progressFilter === "rejected" ? "all" : "rejected")}
            className={`flex w-full min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 py-2.5 text-left text-card-foreground shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive ${progressFilter === "rejected" ? "ring-2 ring-destructive" : ""}`}
          >
            <XCircle className="w-6 h-6 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <div className="text-xl font-semibold leading-tight">
                {stats.rejected}
              </div>
              <div className="text-xs text-muted-foreground">Ditolak</div>
            </div>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ProjectActivityChart projects={dateFilteredProjects} />
          <DashboardTodoList />
        </div>

        {/* Only regular users can submit new projects */}
        {isRegularUser && (
          <Button
            size="lg"
            onClick={() => navigate("/submit")}
            className="gap-2"
          >
            <FileText className="w-5 h-5" />
            Ajukan Proyek Baru
          </Button>
        )}

        {revisionProjects.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-revision" />
              Perlu Revisi ({revisionProjects.length})
            </h2>
            <PaginatedProjectGrid
              projects={revisionProjects}
              pageSize={pageSize}
              resetKey={filterResetKey}
              className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
              renderProject={(project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  compact
                  editRequestCount={getCount(project.id).total}
                  onClick={canEditSubmission(project, user?.id) ? () => navigate(`/edit/${project.id}`) : undefined}
                />
              )}
            />
          </div>
        )}

        {/* Keputusan Ditunda: pengaju menerima jadwal tindak lanjut atau menarik pengajuan */}
        {isRegularUser && deprioritizedProjects.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
              <Clock className="w-5 h-5 text-warning" />
              Menunggu Keputusan Anda ({deprioritizedProjects.length})
            </h2>
            <p className="text-sm text-muted-foreground -mt-2">
              Steering Committee menetapkan pengajuan ini untuk ditunda. Tinjau
              snapshot penilaian dan jadwal tindak lanjut HTO, lalu terima
              jadwal atau tarik pengajuan.
            </p>
            <PaginatedProjectGrid
              projects={deprioritizedProjects}
              pageSize={pageSize}
              resetKey={filterResetKey}
              className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
              renderProject={(project) => (
                <div key={project.id}>
                  <ProjectCard
                    project={project}
                    compact
                    editRequestCount={getCount(project.id).total}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPriorityDecisionProject(project)}
                    className="mt-2 w-full text-warning border-warning/30 hover:bg-warning/10"
                  >
                    Tinjau & Putuskan
                  </Button>
                </div>
              )}
            />
          </div>
        )}

        {showActiveProjectsSection && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <h2 className="whitespace-nowrap text-lg font-semibold">
                  {isKnownProgressStatus(progressFilter)
                    ? `Proyek ${PROGRESS_STATUS_META[progressFilter].label}`
                    : 'Semua Proyek'} ({activeProjects.length})
                </h2>
                {dateFilterLabel && (
                  <Badge variant="secondary" className="font-normal">
                    {dateFilterLabel}
                  </Badge>
                )}
                <div
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
                  aria-label="Legenda warna prioritas"
                >
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 rounded-full bg-gray-400" aria-hidden="true" />
                    Rendah
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 rounded-full bg-blue-800" aria-hidden="true" />
                    Sedang / Pending
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 rounded-full bg-orange-500" aria-hidden="true" />
                    Tinggi
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 rounded-full bg-purple-600" aria-hidden="true" />
                    Urgent
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <DashboardDateFilter value={dateFilter} onChange={setDateFilter} />
                <PageSizeSelect value={pageSize} onChange={setPageSize} />
                <Select value={sortBy} onValueChange={(value) => setSortBy(value as DashboardSort)}>
                  <SelectTrigger className="w-[160px]" aria-label="Urutkan proyek">
                    <SelectValue placeholder="Urutkan" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="priority">Prioritas</SelectItem>
                    <SelectItem value="score_desc">Skor Tertinggi</SelectItem>
                    <SelectItem value="newest">Terbaru</SelectItem>
                    <SelectItem value="deadline">Deadline Terdekat</SelectItem>
                  </SelectContent>
                </Select>
                <SearchableSelect
                  value={picFilter}
                  onValueChange={setPicFilter}
                  placeholder="Filter PIC"
                  searchPlaceholder="Cari PIC..."
                  triggerClassName="w-[160px] flex-none"
                  className="w-[200px]"
                  options={[
                    { value: "all", label: "Semua PIC" },
                    ...activePicOptions.map((mp) => ({ value: mp.name, label: mp.name })),
                  ]}
                />
                <SearchableSelect
                  value={masterFilter}
                  onValueChange={setMasterFilter}
                  placeholder="Filter kategori"
                  searchPlaceholder="Cari kategori..."
                  triggerClassName="w-[180px] flex-none"
                  className="w-[200px]"
                  options={[
                    { value: "all", label: "Semua Kategori" },
                    ...masterProyek.map((mp) => ({ value: mp.id, label: mp.name })),
                  ]}
                />
              </div>
            </div>

            {activeProjects.length > 0 ? (
              <PaginatedProjectGrid
                projects={sortedActiveProjects}
                pageSize={pageSize}
                resetKey={filterResetKey}
                className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
                renderProject={(project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    showAdminNote={false}
                    compact
                    editRequestCount={getCount(project.id).total}
                    showObstaclesPreview={isSuperAdmin}
                  />
                )}
              />
            ) : (
              <p className="rounded-xl border border-dashed border-border px-3 py-8 text-center text-sm text-muted-foreground">
                Tidak ada proyek aktif yang cocok dengan filter.
              </p>
            )}
          </div>
        )}

        {pendingProjects.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Menunggu Persetujuan ({pendingProjects.length})</h2>
            <PaginatedProjectGrid
              projects={pendingProjects}
              pageSize={pageSize}
              resetKey={filterResetKey}
              className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
              renderProject={(project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  showAdminNote={false}
                  compact
                  editRequestCount={getCount(project.id).total}
                  onClick={isSuperAdmin ? () => setEvaluationProject(project)
                    : canEditSubmission(project, user?.id) ? () => navigate(`/edit/${project.id}`) : undefined}
                />
              )}
            />
          </div>
        )}

        {rejectedProjects.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-foreground">Proyek Ditolak ({rejectedProjects.length})</h2>
            <PaginatedProjectGrid
              projects={rejectedProjects}
              pageSize={pageSize}
              resetKey={filterResetKey}
              className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
              renderProject={(project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  compact
                  editRequestCount={getCount(project.id).total}
                  rejectedStyle
                  onClick={() => navigate(`/project/${project.id}`)}
                />
              )}
            />
          </div>
        )}

        {filteredProjects.length === 0 && !showActiveProjectsSection && (
          <div className="bg-card border border-border rounded-2xl p-12 text-center">
            <FileText className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-semibold">
              {progressFilter === "rejected"
                ? "Tidak Ada Proyek Ditolak"
                : dateFilter.mode !== "all"
                  ? "Tidak Ada Proyek pada Periode Ini"
                  : "Belum Ada Proyek"}
            </h3>
            <p className="text-muted-foreground mt-1">
              {progressFilter === "rejected"
                ? "Pilih Total Proyek untuk kembali melihat proyek lainnya."
                : dateFilter.mode !== "all"
                  ? "Ubah atau hapus filter tanggal untuk melihat proyek lain."
                  : isSuperAdmin
                    ? "Belum ada proyek yang diajukan."
                    : "Mulai ajukan inisiatif strategis pertama Anda."}
            </p>
            {isRegularUser && dateFilter.mode === "all" && progressFilter !== "rejected" && (
              <Button onClick={() => navigate("/submit")} className="mt-4">
                Ajukan Proyek
              </Button>
            )}
          </div>
        )}
      </div>

      <PriorityDecisionDialog
        project={priorityDecisionProject}
        open={!!priorityDecisionProject}
        onClose={() => setPriorityDecisionProject(null)}
        onDecide={handlePriorityDecision}
      />

      <ProjectEvaluationDialog
        key={evaluationProject?.id}
        project={evaluationProject}
        open={!!evaluationProject}
        onClose={() => setEvaluationProject(null)}
        onPriorityDecision={handleEvaluationPriorityDecision}
        onRevision={handleEvaluationRevision}
        onReviewChange={updateReviewState}
      />
    </SimpleLayout>
  );
}
