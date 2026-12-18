import { memo } from 'react';
import { useHudStore } from '@/stores/hudStore';

export const Telemetry = memo(function Telemetry() {
  const altitude = useHudStore((s) => s.telemetry.altitude);

  return (
    <div className="pointer-events-none fixed left-4 top-[72px] z-10 flex items-center rounded-lg border border-sky-400/30 bg-[rgba(5,11,22,0.86)] px-3 py-1.5 font-mono text-[11px] tracking-[0.06em] text-sky-300/80 tabular-nums shadow-[0_8px_28px_rgba(0,0,0,0.35)] backdrop-blur-xl">
      <span>
        ALT <strong className="ml-1 font-semibold text-sky-50">{altitude} m</strong>
      </span>
    </div>
  );
});
