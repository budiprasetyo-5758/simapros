BEGIN;

CREATE OR REPLACE FUNCTION public.compact_task_wbs_after_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
  affected_project uuid;
BEGIN
  -- Serialize numbering changes within a project until the delete commits.
  FOR affected_project IN SELECT DISTINCT project_id FROM deleted_tasks ORDER BY project_id LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('gantt-task-wbs:' || affected_project, 0));
  END LOOP;

  WITH RECURSIVE removed_numbers AS (
    SELECT project_id, parent_task_id, lower(btrim(coalesce(phase, ''))) AS phase_key
    FROM deleted_tasks
    WHERE (parent_task_id IS NULL AND wbs_number ~ '^[0-9]+$')
       OR (parent_task_id IS NOT NULL AND wbs_number ~ '^[0-9]+([.][0-9]+)+$')
  ),
  candidates AS (
    SELECT task.id, task.project_id, task.parent_task_id, task.wbs_number, task.created_at,
      lower(btrim(coalesce(task.phase, ''))) AS phase_key,
      CASE WHEN task.parent_task_id IS NULL
        THEN task.wbs_number ~ '^[0-9]+$'
        ELSE task.wbs_number ~ '^[0-9]+([.][0-9]+)+$'
      END AS is_numbered
    FROM public.gantt_tasks AS task
    WHERE task.project_id IN (SELECT project_id FROM removed_numbers)
  ),
  ranked AS (
    SELECT task.*,
      count(*) FILTER (WHERE task.is_numbered) OVER (
        PARTITION BY task.project_id, task.parent_task_id,
          CASE WHEN task.parent_task_id IS NULL THEN task.phase_key END
        ORDER BY
          CASE WHEN task.is_numbered THEN substring(task.wbs_number FROM '[0-9]+$')::numeric END,
          task.created_at, task.id
        ROWS UNBOUNDED PRECEDING
      ) AS position,
      EXISTS (
        SELECT 1 FROM removed_numbers AS removed
        WHERE removed.project_id = task.project_id
          AND removed.parent_task_id IS NOT DISTINCT FROM task.parent_task_id
          AND (task.parent_task_id IS NOT NULL OR removed.phase_key = task.phase_key)
      ) AS compact_group
    FROM candidates AS task
  ),
  numbered AS (
    SELECT task.id, task.project_id, task.wbs_number,
      CASE WHEN task.is_numbered AND task.compact_group THEN task.position::text
        ELSE task.wbs_number END AS next_wbs
    FROM ranked AS task
    WHERE task.parent_task_id IS NULL

    UNION ALL

    SELECT child.id, child.project_id, child.wbs_number,
      CASE WHEN child.is_numbered AND nullif(parent.next_wbs, '') IS NOT NULL
        AND (child.compact_group OR parent.next_wbs IS DISTINCT FROM parent.wbs_number)
        THEN parent.next_wbs || '.' || child.position::text
        ELSE child.wbs_number END
    FROM ranked AS child
    JOIN numbered AS parent ON parent.id = child.parent_task_id AND parent.project_id = child.project_id
  )
  UPDATE public.gantt_tasks AS task
  SET wbs_number = numbered.next_wbs
  FROM numbered
  WHERE task.id = numbered.id AND task.wbs_number IS DISTINCT FROM numbered.next_wbs;

  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS compact_task_wbs_after_delete ON public.gantt_tasks;
CREATE TRIGGER compact_task_wbs_after_delete
AFTER DELETE ON public.gantt_tasks
REFERENCING OLD TABLE AS deleted_tasks
FOR EACH STATEMENT EXECUTE FUNCTION public.compact_task_wbs_after_delete();

COMMIT;
