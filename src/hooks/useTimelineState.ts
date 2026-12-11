import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildTimelineScale,
  getTodayOffset,
  type TimelineViewMode,
} from '@/lib/timeline';
import type { GanttTask } from '@/types/project';

interface UseTimelineStateOptions {
  projectStartDate: string;
  projectEndDate: string;
  tasks: GanttTask[];
}

export function useTimelineState({ projectStartDate, projectEndDate, tasks }: UseTimelineStateOptions) {
  const [viewMode, setViewMode] = useState<TimelineViewMode>('month');
  const [today] = useState(() => new Date());
  const [collapsedPhases, setCollapsedPhases] = useState<Set<string>>(new Set());
  const [collapsedTasks, setCollapsedTasks] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  const scale = useMemo(
    () =>
      buildTimelineScale(
        viewMode,
        projectStartDate,
        projectEndDate,
        // Day view must contain today even when the project window has passed.
        viewMode === 'day' ? { includeDate: today } : undefined,
      ),
    [viewMode, projectStartDate, projectEndDate, today],
  );

  const todayOffset = useMemo(() => getTodayOffset(scale, today), [scale, today]);

  const scrollToOffset = useCallback(
    (offset: number, behavior: ScrollBehavior = 'smooth') => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTo({ left: Math.max(0, offset - el.clientWidth / 3), behavior });
    },
    [],
  );

  const scrollToToday = useCallback(() => {
    if (todayOffset === null) return;
    scrollToOffset(todayOffset);
  }, [scrollToOffset, todayOffset]);

  const scrollByPage = useCallback((direction: 1 | -1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' });
  }, []);

  // Auto-scroll to today once per mode/range change; the column is stable afterwards.
  useEffect(() => {
    if (todayOffset === null) return;
    const frame = requestAnimationFrame(() => scrollToOffset(todayOffset, 'auto'));
    return () => cancelAnimationFrame(frame);
  }, [todayOffset, scrollToOffset, scale.mode, scale.rangeStart, scale.rangeEnd]);

  const togglePhase = useCallback((phase: string) => {
    setCollapsedPhases((prev) => {
      const next = new Set(prev);
      if (next.has(phase)) next.delete(phase);
      else next.add(phase);
      return next;
    });
  }, []);

  const toggleTask = useCallback((taskId: string) => {
    setCollapsedTasks((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  const toggleAll = useCallback(
    (phases: string[]) => {
      setCollapsedPhases((prev) =>
        phases.length > 0 && phases.every((phase) => prev.has(phase)) ? new Set() : new Set(phases),
      );
    },
    [],
  );

  return {
    viewMode,
    setViewMode,
    scale,
    todayOffset,
    todayInRange: todayOffset !== null,
    scrollRef,
    scrollToToday,
    scrollByPage,
    collapsedPhases,
    collapsedTasks,
    togglePhase,
    toggleTask,
    toggleAll,
    hasTasks: tasks.length > 0,
  };
}
