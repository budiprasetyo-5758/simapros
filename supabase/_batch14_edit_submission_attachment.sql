BEGIN;

CREATE OR REPLACE FUNCTION public.edit_unreviewed_submission(
  _project_id uuid, _updated_at timestamptz, _title text, _description text,
  _unit text, _start_date date, _end_date date,
  _change_attachment boolean, _attachment_url text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  attachment_path text;
BEGIN
  IF coalesce(char_length(btrim(_title)), 0) NOT BETWEEN 1 AND 200
    OR coalesce(char_length(btrim(_description)), 0) NOT BETWEEN 1 AND 5000
    OR coalesce(char_length(_unit), 0) > 100
    OR _start_date IS NULL OR _end_date IS NULL OR _end_date < _start_date THEN
    RAISE EXCEPTION 'Isian pengajuan tidak valid.';
  END IF;

  IF _change_attachment AND _attachment_url IS NOT NULL THEN
    attachment_path := substring(_attachment_url FROM '^https?://[^/]+/storage/v1/object/public/project-attachments/([^/?#]+/[^/?#]+)$');
    IF attachment_path IS NULL OR split_part(attachment_path, '/', 1) IS DISTINCT FROM auth.uid()::text
      OR NOT EXISTS (
        SELECT 1 FROM storage.objects WHERE bucket_id = 'project-attachments' AND name = attachment_path
      ) THEN
      RAISE EXCEPTION 'Lampiran pengajuan tidak valid.';
    END IF;
  END IF;

  PERFORM set_config('app.project_status_write', 'on', true);

  UPDATE public.projects
  SET title = _title, description = _description, unit = _unit,
      start_date = _start_date, end_date = _end_date,
      status = 'pending',
      attachment_url = CASE WHEN _change_attachment THEN _attachment_url ELSE attachment_url END,
      admin_note = CASE WHEN status = 'revision' THEN NULL ELSE admin_note END
  WHERE id = _project_id AND requester_id = auth.uid()
    AND status IN ('pending', 'revision') AND review_started_at IS NULL
    AND (status = 'revision' OR current_priority_assessment_id IS NULL) AND updated_at = _updated_at;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengajuan sudah berubah atau sedang direview. Buka kembali pengajuan untuk melihat status terbaru.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.edit_unreviewed_submission(uuid, timestamptz, text, text, text, date, date, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.edit_unreviewed_submission(uuid, timestamptz, text, text, text, date, date, boolean, text) TO authenticated;

COMMIT;
