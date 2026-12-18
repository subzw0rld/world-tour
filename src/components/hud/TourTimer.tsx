import { memo, useMemo } from 'react';
import { TOUR_DWELL_SEC, useHudStore } from '@/stores/hudStore';
import { Button } from '@/components/ui/button';

const RING_CIRCUMFERENCE = 2 * Math.PI * 16;

interface TourTimerProps {
  onSkipStop: () => void;
}

export const TourTimer = memo(function TourTimer({ onSkipStop }: TourTimerProps) {
  const tourTimer = useHudStore((s) => s.tourTimer);

  const ringProgressOffset = useMemo(() => {
    const ratio = Math.min(1, Math.max(0, tourTimer.remainingSec / TOUR_DWELL_SEC));
    return (RING_CIRCUMFERENCE * (1 - ratio)).toFixed(2);
  }, [tourTimer.remainingSec]);

  if (!tourTimer.visible) return null;

  return (
    <div
      role="status"
      aria-live="off"
      className="fixed bottom-[66px] left-1/2 z-[16] flex min-w-[min(340px,calc(100vw-36px))] -translate-x-1/2 items-center gap-3.5 rounded-md border border-sky-400/35 bg-gradient-to-b from-[rgba(4,11,22,0.9)] to-[rgba(5,14,28,0.86)] px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.45),0_0_20px_rgba(14,165,233,0.16)] backdrop-blur-xl"
    >
      <div className="relative grid h-10 w-10 shrink-0 place-items-center" aria-hidden="true">
        <svg viewBox="0 0 40 40" className="h-10 w-10 -rotate-90">
          <circle
            cx="20"
            cy="20"
            r="16"
            fill="none"
            stroke="rgba(56, 189, 248, 0.18)"
            strokeWidth="3"
          />
          <circle
            cx="20"
            cy="20"
            r="16"
            fill="none"
            stroke="#7dd3fc"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE.toFixed(2)}
            strokeDashoffset={ringProgressOffset}
            className="drop-shadow-[0_0_5px_rgba(56,189,248,0.7)]"
          />
        </svg>
        <span className="absolute font-mono text-[13px] font-bold tabular-nums text-sky-50">
          {Math.ceil(tourTimer.remainingSec)}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-sky-300">
          {tourTimer.paused
            ? `CITY TOUR // STOP ${tourTimer.stopNumber} OF ${tourTimer.totalStops} (PAUSED)`
            : `CITY TOUR // STOP ${tourTimer.stopNumber} OF ${tourTimer.totalStops}`}
        </span>
        <strong className="truncate text-[13px] font-semibold text-sky-50">
          Next: {tourTimer.nextLandmarkName}
        </strong>
      </div>
      <Button
        type="button"
        variant="hud"
        size="sm"
        onClick={onSkipStop}
        className="shrink-0"
      >
        Next &#9656;
      </Button>
    </div>
  );
});
