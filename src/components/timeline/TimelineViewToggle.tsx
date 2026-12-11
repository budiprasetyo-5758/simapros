import { CalendarCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { TimelineViewMode } from '@/lib/timeline';

interface TimelineViewToggleProps {
  value: TimelineViewMode;
  onChange: (mode: TimelineViewMode) => void;
  onScrollPrev: () => void;
  onScrollNext: () => void;
  onToday: () => void;
  todayInRange: boolean;
}

const MODES: { value: TimelineViewMode; label: string }[] = [
  { value: 'month', label: 'Bulanan' },
  { value: 'week', label: 'Mingguan' },
  { value: 'day', label: 'Harian' },
];

export function TimelineViewToggle({
  value,
  onChange,
  onScrollPrev,
  onScrollNext,
  onToday,
  todayInRange,
}: TimelineViewToggleProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Skala waktu"
        className="inline-flex rounded-full border border-border bg-muted/50 p-0.5"
      >
        {MODES.map((mode) => (
          <button
            key={mode.value}
            type="button"
            aria-pressed={value === mode.value}
            onClick={() => onChange(mode.value)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              value === mode.value
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {mode.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="icon"
          className="h-7 w-7 rounded-full"
          onClick={onScrollPrev}
          aria-label="Geser ke kiri"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>
        {todayInRange && (
          <Button variant="outline" size="sm" onClick={onToday} className="h-7 gap-1.5 rounded-full text-xs">
            <CalendarCheck className="h-3.5 w-3.5" />
            Hari Ini
          </Button>
        )}
        <Button
          variant="outline"
          size="icon"
          className="h-7 w-7 rounded-full"
          onClick={onScrollNext}
          aria-label="Geser ke kanan"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
