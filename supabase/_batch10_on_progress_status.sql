-- Status proyek "On Progress" + pengajuan perubahan status oleh Project Eksekutor.
-- Jalankan sekali di SQL editor Supabase SEBELUM deploy frontend.
--
-- Rollback: kembalikan constraint lama, tetapi jalankan dulu
--   UPDATE public.projects SET progress_status = 'in_progress' WHERE progress_status = 'on_progress';
-- karena CHECK lama menolak nilai on_progress.

-- 1. Tambah nilai status. Kolomnya TEXT + CHECK (bukan enum), jadi cukup ganti constraint.
ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_progress_status_check;
ALTER TABLE public.projects ADD CONSTRAINT projects_progress_status_check
  CHECK (progress_status IN ('in_progress', 'on_progress', 'on_hold', 'completed'));

-- 2. Urutan kartu manual di dalam kolom Papan Proyek.
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS kanban_order integer;

-- 3. Status yang diusulkan pada permintaan perubahan proyek.
ALTER TABLE public.project_edit_requests
  ADD COLUMN IF NOT EXISTS proposed_progress_status text
  CHECK (proposed_progress_status IN ('in_progress', 'on_progress', 'on_hold', 'completed'));

-- 4. Perubahan status hanya boleh diajukan eksekutor yang di-assign ke proyek itu.
--    Permintaan judul/deskripsi/tanggal tetap hanya untuk pemilik/pengaju (perilaku lama).
DROP POLICY IF EXISTS "Users can create edit requests for their projects" ON public.project_edit_requests;
CREATE POLICY "Users can create edit requests for their projects"
ON public.project_edit_requests
FOR INSERT
WITH CHECK (
  auth.uid() = requester_id
  AND (
    (proposed_progress_status IS NOT NULL AND public.is_assigned_to_project(auth.uid(), project_id))
    OR (proposed_progress_status IS NULL AND public.is_project_owner(auth.uid(), project_id))
  )
);
