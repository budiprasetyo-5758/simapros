interface TodayMarkerProps {
  offset: number;
  variant?: 'line' | 'header';
}

export function TodayMarker({ offset, variant = 'line' }: TodayMarkerProps) {
  if (variant === 'header') {
    return (
      <div
        className="pointer-events-none absolute inset-y-0 z-20"
        style={{ left: offset }}
        aria-hidden="true"
      >
        <div className="h-full w-0 border-l border-dashed border-destructive" />
        <span className="absolute left-1 top-0.5 whitespace-nowrap rounded-full bg-destructive px-1.5 py-0.5 text-[9px] font-semibold text-destructive-foreground shadow-sm">
          Hari Ini
        </span>
      </div>
    );
  }

  return (
    <div
      className="pointer-events-none absolute inset-y-0 z-10 w-0 border-l border-dashed border-destructive/70"
      style={{ left: offset }}
      aria-hidden="true"
    />
  );
}
