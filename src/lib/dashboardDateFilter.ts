import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { parseLocalDate } from '@/lib/timeline';

export type DashboardDateFilterMode = 'all' | 'month' | 'day' | 'range';

export interface DashboardDateFilterValue {
  mode: DashboardDateFilterMode;
  // yyyy-MM: bulan yang ditampilkan kalender sekaligus filter bulanan.
  month: string;
  // yyyy-MM-dd: filter satu tanggal.
  day: string;
  // yyyy-MM-dd: batas rentang tanggal (inklusif).
  start: string;
  end: string;
}

export const createDefaultDashboardDateFilter = (today: Date = new Date()): DashboardDateFilterValue => ({
  mode: 'all',
  month: format(today, 'yyyy-MM'),
  day: '',
  start: '',
  end: '',
});

// Filter memakai tanggal masuk proyek (created_at) agar angka dan daftar proyek
// di dashboard menunjuk periode yang sama.
export function matchesDashboardDateFilter(
  createdAt: string | null | undefined,
  filter: DashboardDateFilterValue,
): boolean {
  if (filter.mode === 'all') return true;
  if (filter.mode === 'month' && !filter.month) return true;
  if (filter.mode === 'day' && !filter.day) return true;
  if (filter.mode === 'range' && !filter.start && !filter.end) return true;

  const date = parseLocalDate(createdAt ?? null);
  if (!date) return false;
  const iso = format(date, 'yyyy-MM-dd');

  if (filter.mode === 'day') return iso === filter.day;
  if (filter.mode === 'month') return iso.startsWith(filter.month);

  // Batas kosong = terbuka; rentang terbalik tetap dipakai sebagai batas bawah/atas.
  const reversed = Boolean(filter.start && filter.end && filter.start > filter.end);
  const from = reversed ? filter.end : filter.start;
  const to = reversed ? filter.start : filter.end;
  if (from && iso < from) return false;
  if (to && iso > to) return false;
  return true;
}

export function describeDashboardDateFilter(filter: DashboardDateFilterValue): string {
  if (filter.mode === 'day' && filter.day) {
    const date = parseLocalDate(filter.day);
    return date ? format(date, 'd MMM yyyy', { locale: localeId }) : filter.day;
  }
  if (filter.mode === 'range') {
    const start = parseLocalDate(filter.start || null);
    const end = parseLocalDate(filter.end || null);
    if (start && end) {
      const from = start > end ? end : start;
      const to = start > end ? start : end;
      return `${format(from, 'd MMM yyyy', { locale: localeId })} s/d ${format(to, 'd MMM yyyy', { locale: localeId })}`;
    }
    if (start) return `Mulai ${format(start, 'd MMM yyyy', { locale: localeId })}`;
    if (end) return `Sampai ${format(end, 'd MMM yyyy', { locale: localeId })}`;
  }
  if (filter.mode === 'month' && filter.month) {
    const date = parseLocalDate(`${filter.month}-01`);
    return date ? format(date, 'MMMM yyyy', { locale: localeId }) : filter.month;
  }
  return '';
}
