'use client';

import { useEffect, useId, useState } from 'react';
import { Calendar, CheckCircle2, Compass, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import type { Landmark } from '@/types/city';

export interface LandmarkModalProps {
  landmark: Landmark | null;
  open: boolean;
  discoveredCount: number;
  totalLandmarks: number;
  onClose: () => void;
}

export function LandmarkModal({
  landmark,
  open,
  discoveredCount,
  totalLandmarks,
  onClose,
}: LandmarkModalProps) {
  const titleId = useId();
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [landmark?.id, landmark?.imageUrl]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && open) {
      onClose();
    }
  };

  if (!landmark) {
    return null;
  }

  const validFunFacts = (landmark.funFacts ?? []).filter((fact) => fact.trim().length > 0);
  const showImage = Boolean(landmark.imageUrl) && !imageFailed;

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      ariaLabelledBy={titleId}
      className="border-slate-200 bg-white text-slate-900"
    >
      <div data-testid="landmark-modal-content" className="flex flex-col">
        <div className="relative">
          {showImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={landmark.imageUrl}
              alt={landmark.name}
              onError={() => setImageFailed(true)}
              className="h-48 w-full object-cover sm:h-56"
            />
          ) : (
            <div
              data-testid="landmark-image-fallback"
              className="flex h-40 w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-sky-500 via-indigo-500 to-purple-600 px-6 text-center text-white sm:h-44"
            >
              <Compass className="h-10 w-10 text-amber-300" />
              <span className="text-sm font-semibold tracking-wide uppercase opacity-90">
                {landmark.category}
              </span>
            </div>
          )}

          <button
            type="button"
            aria-label="Close landmark details"
            onClick={onClose}
            className="absolute top-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/75 text-white backdrop-blur-md transition-colors hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-sky-100 text-sky-900 hover:bg-sky-100">{landmark.category}</Badge>
            {typeof landmark.yearBuilt === 'number' && Number.isFinite(landmark.yearBuilt) && (
              <Badge className="flex items-center gap-1 bg-slate-100 text-slate-800">
                <Calendar className="h-3.5 w-3.5" />
                <span>Built in {landmark.yearBuilt}</span>
              </Badge>
            )}
            <Badge className="ml-auto flex items-center gap-1 bg-emerald-100 text-emerald-900 hover:bg-emerald-100">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                Discovered ({discoveredCount} / {totalLandmarks})
              </span>
            </Badge>
          </div>

          <div>
            <h1 id={titleId} className="text-2xl font-extrabold tracking-tight text-slate-950">
              {landmark.name}
            </h1>
            <p className="mt-1.5 text-base font-medium text-sky-900">{landmark.shortSummary}</p>
          </div>

          <p className="text-sm leading-relaxed text-slate-700">{landmark.detailedDescription}</p>

          <section
            aria-label="Fun facts"
            className="rounded-xl border border-amber-200 bg-amber-50/80 p-4"
          >
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
              <Sparkles className="h-4 w-4 text-amber-500" />
              Fun Facts
            </h2>
            {validFunFacts.length > 0 ? (
              <ul className="mt-2 space-y-2 text-sm text-amber-950">
                {validFunFacts.map((fact, index) => (
                  <li key={`${landmark.id}-fact-${index}`} className="flex items-start gap-2">
                    <span aria-hidden="true" className="mt-0.5 text-amber-500">
                      ★
                    </span>
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-amber-900/80">
                Keep flying around the city to discover more stories about this landmark!
              </p>
            )}
          </section>

          <div className="flex justify-end pt-1">
            <Button
              type="button"
              autoFocus
              onClick={onClose}
              className="w-full rounded-xl bg-sky-600 text-base font-semibold text-white hover:bg-sky-700 sm:w-auto sm:px-6"
            >
              Keep Flying
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
