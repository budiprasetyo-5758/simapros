import { useState } from 'react';
import { format, isSameDay } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { CalendarRange } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { describeDashboardDateFilter, type DashboardDateFilterValue } from '@/lib/dashboardDateFilter';
import { parseLocalDate } from '@/lib/timeline';

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MAX_YEAR = new Date().getFullYear() + 1;
const YEAR_OPTIONS = Array.from({ length: MAX_YEAR - 2000 + 1 }, (_, index) => MAX_YEAR - index);

export function DashboardDateFilter({
  value,
  onChange,
}: {
  value: DashboardDateFilterValue;
  onChange: (value: DashboardDateFilterValue) => void;
}) {
  const [open, setOpen] = useState(false);
  const summary = describeDashboardDateFilter(value);
  const active = value.mode !== 'all';

  const selectedFrom =
    value.mode === 'range' ? parseLocalDate(value.start || null) : value.mode === 'day' ? parseLocalDate(value.day || null) : null;
  const selectedTo = value.mode === 'range' ? parseLocalDate(value.end || null) : null;
  const selectedRange: DateRange | undefined = selectedFrom
    ? { from: selectedFrom, to: selectedTo ?? undefined }
    : undefined;
  const filterMonth = value.mode !== 'all' && value.month ? parseLocalDate(`${value.month}-01`) : null;
  const shownMonth = selectedFrom ?? filterMonth ?? new Date();

  const changeMonth = (monthIndex: number, year: number) => {
    const next = new Date(year, monthIndex, 1);
    onChange({ ...value, mode: 'month', month: format(next, 'yyyy-MM'), day: '', start: '', end: '' });
  };

  const handleSelectRange = (range: DateRange | undefined) => {
    if (!range?.from) {
      onChange({ ...value, mode: 'month', month: format(shownMonth, 'yyyy-MM'), day: '', start: '', end: '' });
      return;
    }
    const from = range.from;
    const to = range.to;
    if (!to || isSameDay(from, to)) {
      onChange({
        ...value,
        mode: 'day',
        month: format(from, 'yyyy-MM'),
        day: format(from, 'yyyy-MM-dd'),
        start: '',
        end: '',
      });
      return;
    }
    const low = from > to ? to : from;
    const high = from > to ? from : to;
    onChange({
      ...value,
      mode: 'range',
      month: format(low, 'yyyy-MM'),
      day: '',
      start: format(low, 'yyyy-MM-dd'),
      end: format(high, 'yyyy-MM-dd'),
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant={active ? 'default' : 'outline'}
          size="icon"
          className="shrink-0"
          aria-label={summary ? `Filter tanggal: ${summary}` : 'Filter tanggal'}
          title={summary ? `Filter tanggal: ${summary}` : 'Filter tanggal'}
        >
          <CalendarRange className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[260px] p-0">
        <div className="border-b px-3 py-2">
          <p className="text-sm font-medium">Filter tanggal</p>
        </div>

        <div className="flex items-center gap-1.5 px-2 pt-2">
          <Select
            value={String(shownMonth.getMonth())}
            onValueChange={(month) => changeMonth(Number(month), shownMonth.getFullYear())}
          >
            <SelectTrigger className="h-8 flex-1 text-xs" aria-label="Pilih bulan">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MONTH_NAMES.map((name, index) => (
                <SelectItem key={name} value={String(index)}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={String(shownMonth.getFullYear())}
            onValueChange={(year) => changeMonth(shownMonth.getMonth(), Number(year))}
          >
            <SelectTrigger className="h-8 w-[84px] text-xs" aria-label="Pilih tahun">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {YEAR_OPTIONS.map((year) => (
                <SelectItem key={year} value={String(year)}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Calendar
          mode="range"
          locale={localeId}
          month={shownMonth}
          onMonthChange={(month) =>
            onChange({ ...value, mode: 'month', month: format(month, 'yyyy-MM'), day: '', start: '', end: '' })
          }
          selected={selectedRange}
          onSelect={handleSelectRange}
          components={{ Caption: () => <></> }}
          className="mx-auto w-fit p-2"
        />

        <div className="flex items-start justify-between gap-2 border-t px-3 py-1.5">
          <p className="text-[10px] leading-snug text-muted-foreground">
            Pilih 1 tanggal untuk harian, 2 tanggal untuk rentang, atau pilih bulan.
          </p>
          {active && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 shrink-0 px-1.5 text-[11px]"
              onClick={() => onChange({ ...value, mode: 'all', day: '', start: '', end: '' })}
            >
              Reset
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
