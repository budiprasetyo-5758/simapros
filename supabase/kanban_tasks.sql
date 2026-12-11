CREATE TABLE IF NOT EXISTS public.project_kanban_columns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_default boolean NOT NULL DEFAULT false,
  default_status text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_kanban_default_status_check CHECK (
    default_status IS NULL OR default_status IN ('not_started', 'in_progress', 'completed', 'pending')
  ),
  CONSTRAINT project_kanban_project_id_id_key UNIQUE (project_id, id)
);

CREATE INDEX IF NOT EXISTS project_kanban_columns_project_order_idx
  ON public.project_kanban_columns(project_id, sort_order);

ALTER TABLE public.project_kanban_columns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can view kanban columns" ON public.project_kanban_columns;
CREATE POLICY "Project members can view kanban columns"
  ON public.project_kanban_columns FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_id
        AND (
          p.requester_id = auth.uid()
          OR public.has_role(auth.uid(), 'admin'::app_role)
          OR public.has_role(auth.uid(), 'super_admin'::app_role)
          OR (public.has_role(auth.uid(), 'project_executor'::app_role) AND p.status IN ('approved'::project_status, 'active'::project_status))
        )
    )
  );

DROP POLICY IF EXISTS "Admins manage kanban columns" ON public.project_kanban_columns;
CREATE POLICY "Admins manage kanban columns"
  ON public.project_kanban_columns FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "Executors manage approved project kanban columns" ON public.project_kanban_columns;
CREATE POLICY "Executors manage approved project kanban columns"
  ON public.project_kanban_columns FOR ALL
  USING (
    public.has_role(auth.uid(), 'project_executor'::app_role)
    AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.status IN ('approved'::project_status, 'active'::project_status))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'project_executor'::app_role)
    AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.status IN ('approved'::project_status, 'active'::project_status))
  );

DROP POLICY IF EXISTS "Requesters manage own kanban columns" ON public.project_kanban_columns;
CREATE POLICY "Requesters view own kanban columns"
  ON public.project_kanban_columns FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.requester_id = auth.uid()));

ALTER TABLE public.gantt_tasks
  ADD COLUMN IF NOT EXISTS kanban_column_id uuid,
  ADD COLUMN IF NOT EXISTS kanban_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS progress_before_completion integer;

DO $$ BEGIN
  ALTER TABLE public.gantt_tasks
    ADD CONSTRAINT gantt_tasks_kanban_column_project_fkey
    FOREIGN KEY (project_id, kanban_column_id)
    REFERENCES public.project_kanban_columns(project_id, id)
    ON DELETE SET NULL (kanban_column_id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS gantt_tasks_project_kanban_order_idx
  ON public.gantt_tasks(project_id, kanban_column_id, kanban_order);

DO $$
DECLARE
  status_check record;
BEGIN
  FOR status_check IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.gantt_tasks'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%not_started%'
  LOOP
    EXECUTE format('ALTER TABLE public.gantt_tasks DROP CONSTRAINT %I', status_check.conname);
  END LOOP;

  ALTER TABLE public.gantt_tasks
    ADD CONSTRAINT gantt_tasks_status_check
    CHECK (status IN ('not_started', 'in_progress', 'completed', 'pending'));
END
$$;
