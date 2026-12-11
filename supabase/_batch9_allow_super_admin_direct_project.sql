-- Tombol "Buat" pada form Pengajuan Proyek menerbitkan proyek tanpa evaluasi
-- Tier 2. Hanya Super Admin, dan hanya status approved. Jalur lain tetap wajib
-- pending. Jalankan sekali di Supabase SQL Editor.

CREATE OR REPLACE FUNCTION public.protect_project_status_governance()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  _actor uuid := auth.uid();
  _is_super_admin boolean := COALESCE(public.has_role(auth.uid(), 'super_admin'::app_role), false);
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF _actor IS NOT NULL
       AND NEW.status <> 'pending'::public.project_status
       AND current_setting('app.project_status_write', true) IS DISTINCT FROM 'on'
       AND current_setting('app.tier2_assessment_write', true) IS DISTINCT FROM 'on'
       AND NOT (_is_super_admin AND NEW.status = 'approved'::public.project_status) THEN
      RAISE EXCEPTION 'Usulan proyek baru wajib berstatus pending dan melewati evaluasi Tier 2';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND current_setting('app.project_status_write', true) IS DISTINCT FROM 'on'
     AND current_setting('app.tier2_assessment_write', true) IS DISTINCT FROM 'on'
     AND _actor IS NOT NULL THEN
    -- Super Admin tetap boleh mengelola transisi operasional lama (misalnya
    -- revision atau active) selama belum/ tidak mengubah hasil keputusan yang
    -- sudah terikat snapshot. Persetujuan awal tanpa assessment tetap dilarang.
    IF _is_super_admin
       AND NOT (
         OLD.current_priority_assessment_id IS NULL
         AND NEW.status IN (
           'approved'::public.project_status,
           'deprioritized'::public.project_status,
           'rejected'::public.project_status
         )
       )
       AND NOT (
         OLD.current_priority_assessment_id IS NOT NULL
         AND OLD.status IN (
           'deprioritized'::public.project_status,
           'rejected'::public.project_status,
           'withdrawn'::public.project_status
         )
         AND NEW.status IN (
           'approved'::public.project_status,
           'active'::public.project_status
         )
       ) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Status proyek hanya dapat diubah melalui alur tata kelola resmi';
  END IF;
  RETURN NEW;
END;
$$;
