BEGIN;

ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS review_started_at timestamptz;

CREATE OR REPLACE FUNCTION public.guard_project_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  evaluator boolean := coalesce(public.has_role(actor, 'super_admin'::public.app_role), false);
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.review_started_at := NULL;
    RETURN NEW;
  END IF;

  IF actor IS NOT NULL AND NOT evaluator
    AND (OLD.review_started_at IS NOT NULL OR NEW.review_started_at IS DISTINCT FROM OLD.review_started_at) THEN
    RAISE EXCEPTION 'Pengajuan sedang direview. Perubahan hanya dapat dilakukan oleh evaluator.';
  END IF;

  IF NEW.status <> 'pending' OR NEW.status IS DISTINCT FROM OLD.status
    OR NEW.current_priority_assessment_id IS DISTINCT FROM OLD.current_priority_assessment_id THEN
    NEW.review_started_at := NULL;
  ELSIF NEW.review_started_at IS NOT NULL AND OLD.review_started_at IS NULL THEN
    NEW.review_started_at := clock_timestamp();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_project_review ON public.projects;
CREATE TRIGGER guard_project_review
BEFORE INSERT OR UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.guard_project_review();

CREATE OR REPLACE FUNCTION public.edit_unreviewed_submission(
  _project_id uuid, _updated_at timestamptz, _title text, _description text,
  _unit text, _start_date date, _end_date date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF coalesce(char_length(btrim(_title)), 0) NOT BETWEEN 1 AND 200
    OR coalesce(char_length(btrim(_description)), 0) NOT BETWEEN 1 AND 5000
    OR coalesce(char_length(_unit), 0) > 100
    OR _start_date IS NULL OR _end_date IS NULL OR _end_date < _start_date THEN
    RAISE EXCEPTION 'Isian pengajuan tidak valid.';
  END IF;

  PERFORM set_config('app.project_status_write', 'on', true);

  UPDATE public.projects
  SET title = _title, description = _description, unit = _unit,
      start_date = _start_date, end_date = _end_date,
      status = 'pending',
      admin_note = CASE WHEN status = 'revision' THEN NULL ELSE admin_note END
  WHERE id = _project_id AND requester_id = auth.uid()
    AND status IN ('pending', 'revision') AND review_started_at IS NULL
    AND (status = 'revision' OR current_priority_assessment_id IS NULL) AND updated_at = _updated_at;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengajuan sudah berubah atau sedang direview. Buka kembali pengajuan untuk melihat status terbaru.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.edit_unreviewed_submission(uuid, timestamptz, text, text, text, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.edit_unreviewed_submission(uuid, timestamptz, text, text, text, date, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.check_assessment_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.governance_snapshot ? 'review_started_at' AND NOT EXISTS (
    SELECT 1 FROM public.projects
    WHERE id = NEW.project_id AND status = 'pending'
      AND review_started_at = (NEW.governance_snapshot ->> 'review_started_at')::timestamptz
  ) THEN
    RAISE EXCEPTION 'Review telah berakhir. Buka kembali pengajuan untuk melihat status terbaru.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_assessment_review ON public.project_priority_assessments;
CREATE TRIGGER check_assessment_review
BEFORE INSERT ON public.project_priority_assessments
FOR EACH ROW EXECUTE FUNCTION public.check_assessment_review();

COMMIT;
