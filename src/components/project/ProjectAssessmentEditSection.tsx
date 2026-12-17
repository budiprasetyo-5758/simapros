import { CheckCircle, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SopMandatoryGateSelector } from '@/components/project/SopMandatoryGateSelector';
import { SopPriorityScoringSelector } from '@/components/project/SopPriorityScoringSelector';
import { finalDecisionConfig, recommendationConfig } from '@/lib/priorityScoring';
import {
  SOP_SOURCE_REFERENCE,
  calculateSopAssessment,
  getSopValidationErrors,
  mapSopRecommendationToFinalDecision,
} from '@/lib/sopPriority2026';
import type { PriorityFinalDecision } from '@/types/priorityAssessment';
import type { SopAssessmentDraft } from '@/types/sopPriority2026';
import { cn } from '@/lib/utils';

interface ProjectAssessmentEditSectionProps {
  includeAssessmentUpdate: boolean;
  onIncludeAssessmentUpdateChange: (checked: boolean) => void;
  assessment: SopAssessmentDraft;
  onAssessmentChange: (next: SopAssessmentDraft) => void;
  finalDecision: PriorityFinalDecision | '';
  onFinalDecisionChange: (next: PriorityFinalDecision) => void;
  finalDecisionNote: string;
  onFinalDecisionNoteChange: (next: string) => void;
  overrideReason: string;
  onOverrideReasonChange: (next: string) => void;
  priorityNote: string;
  onPriorityNoteChange: (next: string) => void;
  proposedStartDate: string;
  onProposedStartDateChange: (next: string) => void;
  proposedEndDate: string;
  onProposedEndDateChange: (next: string) => void;
  technicalNotes: string;
  onTechnicalNotesChange: (next: string) => void;
  disabled?: boolean;
}

/**
 * Form evaluasi ulang inline di halaman Detail Proyek saat Super Admin mengedit proyek.
 * Diisi awal dengan snapshot penilaian yang sudah ada agar skor dan keputusan bisa diubah.
 */
export function ProjectAssessmentEditSection({
  includeAssessmentUpdate,
  onIncludeAssessmentUpdateChange,
  assessment,
  onAssessmentChange,
  finalDecision,
  onFinalDecisionChange,
  finalDecisionNote,
  onFinalDecisionNoteChange,
  overrideReason,
  onOverrideReasonChange,
  priorityNote,
  onPriorityNoteChange,
  proposedStartDate,
  onProposedStartDateChange,
  proposedEndDate,
  onProposedEndDateChange,
  technicalNotes,
  onTechnicalNotesChange,
  disabled = false,
}: ProjectAssessmentEditSectionProps) {
  const assessmentResult = calculateSopAssessment(assessment);
  const validationErrors = getSopValidationErrors(assessment);
  const recommendedDecision = assessmentResult.recommendation
    ? mapSopRecommendationToFinalDecision(assessmentResult.recommendation)
    : null;
  const decisionOverridesRecommendation = Boolean(
    finalDecision && recommendedDecision && finalDecision !== recommendedDecision,
  );
  const needsDeferredSchedule = finalDecision === 'deferred';

  const markDirty = () => {
    if (!includeAssessmentUpdate) onIncludeAssessmentUpdateChange(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <h4 className="font-semibold text-primary">
              Edit Penilaian Prioritas ({SOP_SOURCE_REFERENCE})
            </h4>
            <p className="mt-1 text-sm text-muted-foreground">
              Ubah skor, bukti, checklist, atau keputusan Steering Committee. Saat disimpan, sistem
              mencatat revisi penilaian baru sebagai snapshot audit.
            </p>
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium">
          <Checkbox
            checked={includeAssessmentUpdate}
            onCheckedChange={(checked) => onIncludeAssessmentUpdateChange(checked === true)}
            disabled={disabled}
          />
          <span>Simpan revisi penilaian</span>
        </label>
      </div>

      <SopMandatoryGateSelector
        value={assessment}
        onChange={(next) => {
          markDirty();
          onAssessmentChange(next);
        }}
        disabled={disabled}
      />

      {!assessmentResult.isMandatory && (
        <SopPriorityScoringSelector
          value={assessment}
          onChange={(next) => {
            markDirty();
            onAssessmentChange(next);
          }}
          disabled={disabled}
        />
      )}

      <div className="space-y-4 rounded-xl border border-border p-4">
        <div className="flex items-start gap-2">
          <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <h4 className="font-semibold">Keputusan Final Steering Committee</h4>
            <p className="mt-1 text-sm text-muted-foreground">
              Jika keputusan berbeda dari rekomendasi kalkulator, alasan override wajib dicatat.
            </p>
          </div>
        </div>

        {assessmentResult.recommendation && (
          <div
            className={cn(
              'rounded-lg border p-3 text-sm',
              recommendationConfig[assessmentResult.recommendation].className,
            )}
          >
            <strong>Rekomendasi kalkulator:</strong>{' '}
            {recommendationConfig[assessmentResult.recommendation].label}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {(Object.keys(finalDecisionConfig) as PriorityFinalDecision[]).map((decision) => (
            <Button
              key={decision}
              type="button"
              variant="outline"
              disabled={disabled || validationErrors.length > 0}
              aria-pressed={finalDecision === decision}
              onClick={() => {
                markDirty();
                onFinalDecisionChange(decision);
              }}
              className={cn(
                'h-auto min-h-20 items-start justify-start whitespace-normal p-3 text-left',
                finalDecision === decision && 'border-primary bg-primary/5 ring-2 ring-primary/20',
              )}
            >
              <span>
                <span className="block text-sm font-semibold">{finalDecisionConfig[decision].label}</span>
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  {finalDecisionConfig[decision].description}
                </span>
              </span>
            </Button>
          ))}
        </div>

        <div className="space-y-2">
          <Label htmlFor="edit-final-decision-note">Catatan Keputusan Final *</Label>
          <Textarea
            id="edit-final-decision-note"
            value={finalDecisionNote}
            onChange={(event) => {
              markDirty();
              onFinalDecisionNoteChange(event.target.value);
            }}
            disabled={disabled}
            rows={3}
            placeholder="Ringkas keputusan rapat, syarat yang ditetapkan, kapasitas, dependensi, atau periode pelaksanaan..."
          />
        </div>

        {decisionOverridesRecommendation && (
          <div className="space-y-2 rounded-lg border border-warning/30 bg-warning/5 p-3">
            <Label htmlFor="edit-override-reason" className="text-warning">
              Alasan Override *
            </Label>
            <Textarea
              id="edit-override-reason"
              value={overrideReason}
              onChange={(event) => {
                markDirty();
                onOverrideReasonChange(event.target.value);
              }}
              disabled={disabled}
              rows={3}
              placeholder="Jelaskan data/kondisi yang membuat Steering Committee mengambil keputusan berbeda dari rekomendasi kalkulator..."
            />
          </div>
        )}

        {needsDeferredSchedule && (
          <div className="space-y-4 rounded-lg border border-warning/30 bg-warning/5 p-3">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <Label htmlFor="edit-proposed-start">Usulan Tanggal Mulai *</Label>
                <Input
                  id="edit-proposed-start"
                  type="date"
                  value={proposedStartDate}
                  onChange={(event) => {
                    markDirty();
                    onProposedStartDateChange(event.target.value);
                  }}
                  disabled={disabled}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="edit-proposed-end">Usulan Tanggal Selesai *</Label>
                <Input
                  id="edit-proposed-end"
                  type="date"
                  value={proposedEndDate}
                  onChange={(event) => {
                    markDirty();
                    onProposedEndDateChange(event.target.value);
                  }}
                  disabled={disabled}
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="edit-priority-note">Konteks untuk Pengaju *</Label>
              <Textarea
                id="edit-priority-note"
                value={priorityNote}
                onChange={(event) => {
                  markDirty();
                  onPriorityNoteChange(event.target.value);
                }}
                disabled={disabled}
                rows={3}
                className="mt-1"
                placeholder="Jelaskan alasan penundaan, dependensi, syarat peninjauan ulang, dan usulan jadwal..."
              />
            </div>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="edit-technical-notes">Catatan Teknis untuk Eksekutor (Opsional)</Label>
          <Textarea
            id="edit-technical-notes"
            value={technicalNotes}
            onChange={(event) => {
              markDirty();
              onTechnicalNotesChange(event.target.value);
            }}
            disabled={disabled}
            rows={2}
            placeholder="Tambahkan catatan atau instruksi khusus untuk tim eksekutor..."
          />
        </div>

        {includeAssessmentUpdate && validationErrors.length > 0 && (
          <div className="rounded-lg border border-warning/30 bg-warning/5 p-3">
            <p className="text-sm font-semibold text-warning">Penilaian belum dapat dikirim</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {validationErrors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
