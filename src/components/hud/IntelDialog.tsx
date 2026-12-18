import { memo } from 'react';
import { formatCoords } from '@/lib/format';
import { useHudStore } from '@/stores/hudStore';
import { JarvisOrb } from '@/components/JarvisOrb';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export const IntelDialog = memo(function IntelDialog() {
  const dialogOpen = useHudStore((s) => s.dialogOpen);
  const dialogStatus = useHudStore((s) => s.dialogStatus);
  const activeLandmark = useHudStore((s) => s.activeLandmark);
  const setDialogOpen = useHudStore((s) => s.setDialogOpen);

  return (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen} modal={false}>
      <DialogContent
        showOverlay={false}
        hideDefaultClose
        onInteractOutside={(e) => e.preventDefault()}
        className="jarvis-dialog-panel right-4 top-[72px] max-h-[calc(100vh-88px)] w-[min(350px,calc(100vw-32px))] overflow-y-auto rounded-[2px] px-5 pb-4 pt-4"
      >
        <div className="jarvis-corner tl" aria-hidden="true" />
        <div className="jarvis-corner tr" aria-hidden="true" />
        <div className="jarvis-corner bl" aria-hidden="true" />
        <div className="jarvis-corner br" aria-hidden="true" />

        <div className="flex items-center gap-2 font-mono text-[10px] font-semibold tracking-[0.16em] text-sky-300">
          <span
            className="jarvis-pulse h-[7px] w-[7px] rounded-full bg-sky-400 shadow-[0_0_10px_#38bdf8]"
            aria-hidden="true"
          />
          <span>{dialogStatus}</span>
        </div>

        {activeLandmark && (
          <>
            <div className="flex items-center gap-3.5">
              <JarvisOrb size={74} />
              <DialogHeader className="min-w-0 flex-1 items-start gap-1.5">
                <DialogTitle>{activeLandmark.name}</DialogTitle>
                <span className="rounded-[3px] bg-emerald-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-teal-300">
                  {activeLandmark.category}
                </span>
              </DialogHeader>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-0.5 border-l-2 border-sky-400/60 bg-sky-400/[0.06] px-2.5 py-2">
                <span className="font-mono text-[9px] tracking-[0.14em] text-sky-300/75">
                  BUILT
                </span>
                <strong className="font-mono text-[13px] font-semibold tabular-nums text-sky-50">
                  {activeLandmark.yearBuilt}
                </strong>
              </div>
              <div className="flex flex-col gap-0.5 border-l-2 border-sky-400/60 bg-sky-400/[0.06] px-2.5 py-2">
                <span className="font-mono text-[9px] tracking-[0.14em] text-sky-300/75">
                  ELEVATION
                </span>
                <strong className="font-mono text-[13px] font-semibold tabular-nums text-sky-50">
                  {activeLandmark.heightMeters} m
                </strong>
              </div>
              <div className="col-span-2 flex flex-col gap-0.5 border-l-2 border-sky-400/60 bg-sky-400/[0.06] px-2.5 py-2">
                <span className="font-mono text-[9px] tracking-[0.14em] text-sky-300/75">
                  COORDINATES
                </span>
                <strong className="font-mono text-[13px] font-semibold tabular-nums text-sky-50">
                  {formatCoords(activeLandmark.lat, activeLandmark.lon, 4)}
                </strong>
              </div>
            </div>

            <DialogDescription>{activeLandmark.summary}</DialogDescription>

            <div className="flex flex-col gap-2 border-t border-sky-400/20 pt-3">
              <span className="font-mono text-[9.5px] font-semibold tracking-[0.16em] text-sky-300">
                INTEL BRIEFING
              </span>
              <ul className="flex list-none flex-col gap-1.5 text-[12.5px] leading-snug text-sky-100/85">
                {activeLandmark.funFacts.map((fact) => (
                  <li
                    key={fact}
                    className="relative pl-3.5 before:absolute before:left-0 before:top-[7px] before:h-[5px] before:w-[5px] before:rounded-full before:bg-sky-400 before:shadow-[0_0_6px_#38bdf8]"
                  >
                    {fact}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
});
