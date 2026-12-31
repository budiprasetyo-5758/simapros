import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { finalDecisionConfig } from '@/lib/priorityScoring';
import type { Project, ProjectStatus } from '@/types/project';
import type { SopAssessmentDecisionPayload } from '@/types/sopPriority2026';

type EvaluationNotificationType =
  | 'proposal_approved'
  | 'proposal_rejected'
  | 'proposal_revision'
  | 'priority_decision_required';

export async function sendProjectReviewNotification(projectId: string, reviewStartedAt: string) {
  try {
    const { data, error } = await supabase.functions.invoke('send-notification', {
      body: { type: 'proposal_under_review', projectId, reviewStartedAt },
    });
    if (error) throw error;
    return { status: data?.emailSent ? 'sent' : 'in_app_only' } as const;
  } catch (error) {
    console.error('Error sending review notification:', error);
    let detail = 'Status review tersimpan. Periksa log Edge Function send-notification.';
    if (error instanceof FunctionsHttpError) {
      const response = error.context as Response;
      const body = await response.json().catch(() => null);
      console.error('Review notification response:', response.status, body);
      if (response.status === 404 || body?.error === 'userId is required for single-user notifications') {
        detail = 'Versi terbaru Edge Function send-notification perlu diterbitkan di Supabase.';
      } else if (response.status === 401) {
        detail = 'Sesi evaluator ditolak saat mengirim notifikasi. Silakan masuk kembali.';
      } else if (response.status === 403) {
        detail = 'Layanan notifikasi tidak mengenali sesi ini sebagai Super Admin.';
      } else if (response.status === 409) {
        detail = 'Status review sudah berubah sebelum notifikasi sempat dikirim.';
      }
    }
    return { status: 'failed', detail } as const;
  }
}

interface EvaluationActionDeps {
  projects: Project[];
  recordPriorityAssessment: (
    projectId: string,
    payload: SopAssessmentDecisionPayload,
  ) => Promise<{ success: boolean }>;
  updateProjectStatus: (
    projectId: string,
    status: ProjectStatus,
    adminNote?: string,
    reviewStartedAt?: string,
  ) => Promise<{ success: boolean }>;
  toast: (opts: {
    title: string;
    description?: string;
    variant?: 'default' | 'destructive';
  }) => void;
}

async function sendEvaluationNotification(
  type: EvaluationNotificationType,
  userId: string,
  projectId: string,
  projectTitle: string,
  adminNote?: string,
): Promise<boolean> {
  try {
    const { error } = await supabase.functions.invoke('send-notification', {
      body: {
        type,
        userId,
        projectId,
        projectTitle,
        adminNote,
        sendEmail: true,
      },
    });
    if (error) throw error;
    return true;
  } catch (error) {
    console.error('Error sending notification:', error);
    return false;
  }
}

/**
 * Membuat handler keputusan prioritas dan permintaan revisi untuk
 * ProjectEvaluationDialog agar dapat dipakai ulang di Antrean Approval dan Dashboard.
 */
export function createProjectEvaluationHandlers({
  projects,
  recordPriorityAssessment,
  updateProjectStatus,
  toast,
}: EvaluationActionDeps) {
  const handlePriorityDecision = async (
    projectId: string,
    payload: SopAssessmentDecisionPayload,
  ): Promise<boolean> => {
    const project = projects.find((p) => p.id === projectId);
    const result = await recordPriorityAssessment(projectId, payload);
    if (!result.success) return false;

    const isGated = payload.assessment.final_decision === 'gated';
    let notificationSent = true;
    if (project && !isGated) {
      const isDeferred = payload.assessment.final_decision === 'deferred';
      const isRejected = payload.assessment.final_decision === 'rejected';
      const isConditional = payload.assessment.final_decision === 'conditional';
      notificationSent = await sendEvaluationNotification(
        isDeferred
          ? 'priority_decision_required'
          : isRejected
            ? 'proposal_rejected'
            : 'proposal_approved',
        project.requester_id,
        projectId,
        payload.editedData.title || project.title,
        isConditional
          ? `Disetujui bersyarat. ${payload.assessment.final_decision_note}`
          : payload.assessment.final_decision_note,
      );
    }

    const decisionLabel = finalDecisionConfig[payload.assessment.final_decision].label;
    toast({
      title: notificationSent ? 'Penilaian Prioritas Tersimpan' : 'Penilaian Tersimpan, Notifikasi Gagal',
      description: notificationSent
        ? isGated
          ? `${decisionLabel}. Proyek tetap di Antrean Approval dan masuk lane GATED di Master Queue. Pengaju TIDAK dinotifikasi — jadwalkan sesi probing untuk justifikasi biaya-manfaat.`
          : payload.assessment.final_decision === 'deferred'
            ? `${decisionLabel}. Pengaju diminta meninjau jadwal usulan.`
            : payload.assessment.final_decision === 'conditional'
              ? `${decisionLabel}. Proyek masuk portofolio dengan syarat yang tercatat pada snapshot.`
              : `${decisionLabel}. Snapshot penilaian dan keputusan telah disimpan.`
        : 'Keputusan sudah aman tersimpan, tetapi notifikasi kepada pengaju perlu dikirim ulang.',
      variant: notificationSent ? 'default' : 'destructive',
    });
    return true;
  };

  const handleRevision = async (projectId: string, revisionNote: string, reviewStartedAt: string): Promise<boolean> => {
    const project = projects.find((p) => p.id === projectId);
    const result = await updateProjectStatus(projectId, 'revision', revisionNote, reviewStartedAt);

    if (result.success) {
      if (project) {
        await sendEvaluationNotification(
          'proposal_revision',
          project.requester_id,
          projectId,
          project.title,
          revisionNote,
        );
      }

      toast({
        title: 'Permintaan Revisi Dikirim',
        description: 'Pengaju akan menerima notifikasi untuk memperbaiki pengajuan.',
      });
      return true;
    }

    toast({
      title: 'Gagal',
      description: 'Terjadi kesalahan saat mengirim permintaan revisi.',
      variant: 'destructive',
    });
    return false;
  };

  return { handlePriorityDecision, handleRevision };
}
