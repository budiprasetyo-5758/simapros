import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import type { ProjectProgressStatus } from '@/types/project';

interface ProjectEditCounts {
  [projectId: string]: {
    projectEditRequests: number;
    taskEditRequests: number;
    total: number;
  };
}

export function useEditRequestCounts() {
  const [counts, setCounts] = useState<ProjectEditCounts>({});
  const [pendingStatusByProject, setPendingStatusByProject] = useState<Record<string, ProjectProgressStatus>>({});
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();

  const fetchCounts = async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    try {
      // Fetch pending project edit requests
      const { data: projectRequests, error: projectError } = await supabase
        .from('project_edit_requests')
        .select('project_id, proposed_progress_status')
        .eq('status', 'pending');

      if (projectError) throw projectError;

      // Fetch pending task edit requests
      const { data: taskRequests, error: taskError } = await supabase
        .from('gantt_task_edit_requests')
        .select('project_id')
        .eq('status', 'pending');

      if (taskError) throw taskError;

      // Count by project_id
      const countMap: ProjectEditCounts = {};
      // Usulan status yang menunggu approval, dipakai badge di kartu papan.
      const statusMap: Record<string, ProjectProgressStatus> = {};

      (projectRequests || []).forEach((req) => {
        if (!countMap[req.project_id]) {
          countMap[req.project_id] = { projectEditRequests: 0, taskEditRequests: 0, total: 0 };
        }
        countMap[req.project_id].projectEditRequests += 1;
        countMap[req.project_id].total += 1;
        if (req.proposed_progress_status) {
          statusMap[req.project_id] = req.proposed_progress_status as ProjectProgressStatus;
        }
      });

      (taskRequests || []).forEach((req) => {
        if (!countMap[req.project_id]) {
          countMap[req.project_id] = { projectEditRequests: 0, taskEditRequests: 0, total: 0 };
        }
        countMap[req.project_id].taskEditRequests += 1;
        countMap[req.project_id].total += 1;
      });

      setCounts(countMap);
      setPendingStatusByProject(statusMap);
    } catch (error) {
      console.error('Error fetching edit request counts:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCounts();
  }, [user]);

  const getCount = (projectId: string) => {
    return counts[projectId] || { projectEditRequests: 0, taskEditRequests: 0, total: 0 };
  };

  const getTotalPending = () => {
    return Object.values(counts).reduce((sum, c) => sum + c.total, 0);
  };

  return {
    counts,
    pendingStatusByProject,
    loading,
    getCount,
    getTotalPending,
    refetch: fetchCounts,
  };
}
