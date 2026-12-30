import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  FolderKanban,
  Mail,
  Phone,
  Shield,
  User,
  XCircle,
} from 'lucide-react';
import { SimpleLayout } from '@/components/layout/SimpleLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import type { AppRole } from '@/hooks/useUsers';
import { supabase } from '@/integrations/supabase/client';
import { PROGRESS_STATUS_META, progressStatusOf } from '@/lib/projectStatus';
import type { ProjectProgressStatus, ProjectStatus } from '@/types/project';

type ProjectFilterTab = 'all' | 'ongoing' | 'completed' | 'other';
type InvolvementLabel = 'Pengaju' | 'Ditugaskan' | 'PIC';

interface ProfileRecord {
  id: string;
  name: string;
  email: string | null;
  gmail: string | null;
  gmail_verified: boolean;
  whatsapp: string | null;
  unit_kerja_id: string | null;
  created_at: string;
  role: AppRole;
  unit_kerja_name: string | null;
}

interface UserProjectRow {
  id: string;
  title: string;
  unit: string;
  status: ProjectStatus;
  progress_status: ProjectProgressStatus | null;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  requester_id: string;
  pic: string | null;
  master_proyek: { name: string } | null;
}

interface UserProjectItem extends UserProjectRow {
  involvements: InvolvementLabel[];
}

const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Project Executor',
  project_executor: 'Project Executor',
  user: 'User Biasa',
};

const getRoleBadgeVariant = (role: AppRole): 'default' | 'secondary' | 'outline' | 'destructive' => {
  switch (role) {
    case 'super_admin':
      return 'destructive';
    case 'admin':
    case 'project_executor':
      return 'default';
    default:
      return 'outline';
  }
};

const PROJECT_STATUS_META: Record<Exclude<ProjectStatus, 'approved' | 'active'>, { label: string; className: string }> = {
  pending: { label: 'Menunggu Approval', className: 'bg-warning/10 text-warning border-warning/20' },
  pending_creation: { label: 'Menunggu Pembuatan', className: 'bg-warning/10 text-warning border-warning/20' },
  revision: { label: 'Perlu Revisi', className: 'bg-revision/10 text-revision border-revision/20' },
  deprioritized: { label: 'Ditunda', className: 'bg-muted text-muted-foreground border-border' },
  rejected: { label: 'Ditolak', className: 'bg-red-50 text-red-700 border-red-200 dark:bg-destructive/10 dark:text-red-400 dark:border-destructive/30' },
};

const isPortfolioProject = (status: ProjectStatus) => status === 'approved' || status === 'active';

function formatDateSafe(value: string | null | undefined, pattern: string): string | null {
  if (!value) return null;
  try {
    return format(parseISO(value), pattern, { locale: localeId });
  } catch {
    return null;
  }
}

export default function UserProfile() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user: currentUser, isAdmin, loading: authLoading } = useAuth();

  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [projects, setProjects] = useState<UserProjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [activeTab, setActiveTab] = useState<ProjectFilterTab>('all');

  useEffect(() => {
    if (!authLoading && !currentUser) {
      navigate('/auth');
    }
    if (!authLoading && currentUser && !isAdmin) {
      navigate('/');
    }
  }, [authLoading, currentUser, isAdmin, navigate]);

  const loadUserProfile = useCallback(async () => {
    if (!id || !isAdmin) return;
    setLoading(true);
    setError(null);
    setNotFound(false);

    try {
      const [
        { data: profileRow, error: profileError },
        { data: roleRow, error: roleError },
        { data: assignmentRows, error: assignmentError },
        { data: projectRows, error: projectError },
      ] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, name, email, gmail, gmail_verified, whatsapp, unit_kerja_id, created_at')
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', id)
          .maybeSingle(),
        supabase
          .from('project_assignments')
          .select('project_id')
          .eq('user_id', id),
        supabase
          .from('projects')
          .select('id, title, unit, status, progress_status, start_date, end_date, created_at, requester_id, pic, master_proyek:master_proyek_id(name)')
          .order('created_at', { ascending: false }),
      ]);

      if (profileError) throw profileError;
      if (roleError) throw roleError;
      if (assignmentError) throw assignmentError;
      if (projectError) throw projectError;

      if (!profileRow) {
        setProfile(null);
        setProjects([]);
        setNotFound(true);
        return;
      }

      let unitKerjaName: string | null = null;
      if (profileRow.unit_kerja_id) {
        const { data: unitRow } = await supabase
          .from('unit_kerja')
          .select('name')
          .eq('id', profileRow.unit_kerja_id)
          .maybeSingle();
        unitKerjaName = unitRow?.name ?? null;
      }

      setProfile({
        id: profileRow.id,
        name: profileRow.name,
        email: profileRow.email,
        gmail: profileRow.gmail,
        gmail_verified: Boolean((profileRow as { gmail_verified?: boolean }).gmail_verified),
        whatsapp: profileRow.whatsapp,
        unit_kerja_id: profileRow.unit_kerja_id,
        created_at: profileRow.created_at,
        role: (roleRow?.role as AppRole) || 'user',
        unit_kerja_name: unitKerjaName,
      });

      const assignedIds = new Set((assignmentRows || []).map((row) => row.project_id));
      const normalizedName = profileRow.name.trim().toLowerCase();

      const relatedProjects: UserProjectItem[] = [];
      for (const raw of (projectRows || []) as unknown as UserProjectRow[]) {
        const involvements: InvolvementLabel[] = [];
        if (raw.requester_id === id) involvements.push('Pengaju');
        if (assignedIds.has(raw.id)) involvements.push('Ditugaskan');
        if (normalizedName && raw.pic?.trim().toLowerCase() === normalizedName) {
          involvements.push('PIC');
        }
        if (involvements.length > 0) {
          relatedProjects.push({ ...raw, involvements });
        }
      }

      setProjects(relatedProjects);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat profil pengguna.');
    } finally {
      setLoading(false);
    }
  }, [id, isAdmin]);

  useEffect(() => {
    if (!authLoading && currentUser && isAdmin) {
      void loadUserProfile();
    }
  }, [authLoading, currentUser, isAdmin, loadUserProfile]);

  const counts = useMemo(() => {
    let ongoing = 0;
    let completed = 0;
    let other = 0;
    for (const p of projects) {
      if (isPortfolioProject(p.status)) {
        if (progressStatusOf(p) === 'completed') completed++;
        else ongoing++;
      } else {
        other++;
      }
    }
    return { all: projects.length, ongoing, completed, other };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    if (activeTab === 'all') return projects;
    if (activeTab === 'ongoing') {
      return projects.filter((p) => isPortfolioProject(p.status) && progressStatusOf(p) !== 'completed');
    }
    if (activeTab === 'completed') {
      return projects.filter((p) => isPortfolioProject(p.status) && progressStatusOf(p) === 'completed');
    }
    return projects.filter((p) => !isPortfolioProject(p.status));
  }, [projects, activeTab]);

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
      </div>
    );
  }

  if (!isAdmin) return null;

  return (
    <SimpleLayout>
      <div className="mx-auto max-w-4xl space-y-6">
        <Button type="button" variant="ghost" onClick={() => navigate('/users')} className="-ml-2">
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          Kembali ke Manajemen Pengguna
        </Button>

        {error ? (
          <div className="rounded-2xl border border-destructive/30 bg-card p-8 text-center shadow-sm">
            <AlertCircle className="mx-auto mb-3 h-10 w-10 text-destructive" aria-hidden="true" />
            <h1 className="text-lg font-semibold text-foreground">Gagal Memuat Profil</h1>
            <p className="mt-1 text-sm text-muted-foreground">{error}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button type="button" variant="outline" onClick={() => navigate('/users')}>
                Kembali
              </Button>
              <Button type="button" onClick={() => void loadUserProfile()}>
                Coba Lagi
              </Button>
            </div>
          </div>
        ) : notFound || !profile ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center shadow-sm">
            <User className="mx-auto mb-3 h-10 w-10 text-muted-foreground" aria-hidden="true" />
            <h1 className="text-lg font-semibold text-foreground">Pengguna Tidak Ditemukan</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Akun pengguna yang diminta tidak tersedia atau sudah dihapus.
            </p>
            <Button type="button" onClick={() => navigate('/users')} className="mt-4">
              Kembali ke Manajemen Pengguna
            </Button>
          </div>
        ) : (
          <>
            {/* Profile Info Card */}
            <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  {profile.role === 'super_admin' || profile.role === 'admin' || profile.role === 'project_executor' ? (
                    <Shield className="h-7 w-7" aria-hidden="true" />
                  ) : (
                    <User className="h-7 w-7" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold tracking-tight text-card-foreground">
                      {profile.name}
                    </h1>
                    <Badge variant={getRoleBadgeVariant(profile.role)}>
                      {ROLE_LABELS[profile.role]}
                    </Badge>
                    {profile.id === currentUser?.id && (
                      <Badge variant="outline" className="text-xs">Anda</Badge>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Terdaftar sejak {formatDateSafe(profile.created_at, 'd MMMM yyyy') ?? '-'}
                  </p>
                </div>
              </div>

              <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-border/70 pt-5 text-sm sm:grid-cols-2">
                <div className="flex items-start gap-2.5">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Email Akun</dt>
                    <dd className="truncate font-medium text-card-foreground">{profile.email || '-'}</dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Gmail Notifikasi</dt>
                    <dd className="flex flex-wrap items-center gap-1.5 font-medium text-card-foreground">
                      <span className="truncate">{profile.gmail || '-'}</span>
                      {profile.gmail && (
                        profile.gmail_verified ? (
                          <span className="inline-flex items-center gap-1 text-xs font-normal text-green-700 dark:text-green-400">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Terverifikasi
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Belum terverifikasi
                          </span>
                        )
                      )}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">No. WhatsApp</dt>
                    <dd className="font-medium tabular-nums text-card-foreground">{profile.whatsapp || '-'}</dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Unit Kerja</dt>
                    <dd className="truncate font-medium text-card-foreground">{profile.unit_kerja_name || '-'}</dd>
                  </div>
                </div>
              </dl>
            </section>

            {/* Project Stats Filter Strip */}
            <section aria-labelledby="user-projects-heading" className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="user-projects-heading" className="text-lg font-semibold text-foreground">
                  Riwayat &amp; Proyek Terkait
                </h2>
                <span className="text-xs text-muted-foreground">
                  Menampilkan {filteredProjects.length} dari {projects.length} proyek
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    { key: 'all', label: 'Total Proyek', value: counts.all },
                    { key: 'ongoing', label: 'Sedang Berjalan', value: counts.ongoing },
                    { key: 'completed', label: 'Selesai', value: counts.completed },
                    { key: 'other', label: 'Pengajuan / Lainnya', value: counts.other },
                  ] as const
                ).map((tab) => {
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setActiveTab(tab.key)}
                      className={`min-h-[44px] cursor-pointer rounded-xl border bg-card px-4 py-3 text-left transition-all hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                        isActive ? 'border-primary ring-2 ring-primary' : 'border-border'
                      }`}
                    >
                      <p className="text-xl font-bold tabular-nums text-card-foreground">{tab.value}</p>
                      <p className="text-xs text-muted-foreground">{tab.label}</p>
                    </button>
                  );
                })}
              </div>

              {/* Project List */}
              {filteredProjects.length === 0 ? (
                <div className="rounded-xl border border-border bg-card p-8 text-center">
                  <FolderKanban className="mx-auto mb-2.5 h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
                  <p className="text-sm font-medium text-foreground">
                    {projects.length === 0
                      ? 'Belum ada proyek yang terkait dengan pengguna ini.'
                      : 'Tidak ada proyek pada kategori ini.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {filteredProjects.map((project) => {
                    const portfolio = isPortfolioProject(project.status);
                    const progressMeta = portfolio ? PROGRESS_STATUS_META[progressStatusOf(project)] : null;
                    const statusMeta = !portfolio ? PROJECT_STATUS_META[project.status as Exclude<ProjectStatus, 'approved' | 'active'>] : null;
                    const startText = formatDateSafe(project.start_date, 'd MMM');
                    const endText = formatDateSafe(project.end_date, 'd MMM yy');

                    return (
                      <Link
                        key={project.id}
                        to={`/project/${project.id}`}
                        className="flex h-full flex-col rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        <div className="mb-2 flex flex-wrap items-center gap-1.5">
                          {progressMeta && (
                            <Badge variant="outline" className={`text-[11px] ${progressMeta.badge}`}>
                              {progressMeta.label}
                            </Badge>
                          )}
                          {statusMeta && (
                            <Badge variant="outline" className={`text-[11px] ${statusMeta.className}`}>
                              {statusMeta.label}
                            </Badge>
                          )}
                          {project.involvements.map((roleLabel) => (
                            <Badge key={roleLabel} variant="secondary" className="text-[11px] font-normal">
                              {roleLabel}
                            </Badge>
                          ))}
                        </div>

                        <h3 className="text-sm font-semibold leading-snug text-card-foreground line-clamp-2">
                          {project.title}
                        </h3>

                        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-xs text-muted-foreground">
                          {project.master_proyek?.name && (
                            <span className="flex min-w-0 items-center gap-1">
                              <FolderKanban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">{project.master_proyek.name}</span>
                            </span>
                          )}
                          <span className="flex min-w-0 items-center gap-1">
                            <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{project.unit}</span>
                          </span>
                          <span className="flex items-center gap-1 tabular-nums">
                            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {startText && endText
                                ? `${startText} - ${endText}`
                                : formatDateSafe(project.created_at, 'd MMM yy') ?? '-'}
                            </span>
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </SimpleLayout>
  );
}
