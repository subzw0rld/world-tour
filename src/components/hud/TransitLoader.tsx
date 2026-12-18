import { memo } from 'react';
import { useHudStore } from '@/stores/hudStore';

export const TransitLoader = memo(function TransitLoader() {
  const transitLoader = useHudStore((s) => s.transitLoader);

  if (!transitLoader.visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[66px] left-1/2 z-[18] flex w-[min(460px,calc(100vw-36px))] min-w-[min(360px,calc(100vw-36px))] -translate-x-1/2 items-center gap-4 rounded border border-sky-400/35 bg-gradient-to-b from-[rgba(4,11,22,0.9)] to-[rgba(5,14,28,0.86)] px-4 py-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.48),0_0_22px_rgba(14,165,233,0.2)] backdrop-blur-xl"
    >
      <div className="relative grid h-[42px] w-[42px] shrink-0 place-items-center" aria-hidden="true">
        <span className="ring-outer absolute inset-0 rounded-full border-2 border-transparent border-r-sky-400/35 border-t-sky-300" />
        <span className="ring-inner absolute inset-[7px] rounded-full border-2 border-transparent border-b-sky-400 border-l-sky-300/45" />
        <span className="jarvis-pulse h-[7px] w-[7px] rounded-full bg-sky-300 shadow-[0_0_12px_#38bdf8]" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-sky-300">
          {transitLoader.phase}
        </span>
        <strong className="truncate text-[15px] font-bold text-sky-50">
          {transitLoader.target}
        </strong>
        <span className="truncate font-mono text-[11px] text-sky-300/75">
          {transitLoader.detail}
        </span>
        <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-sky-400/15" aria-hidden="true">
          <div className="transit-bar-fill h-full w-[35%] rounded-full bg-gradient-to-r from-sky-400/25 to-sky-300" />
        </div>
      </div>
    </div>
  );
});
