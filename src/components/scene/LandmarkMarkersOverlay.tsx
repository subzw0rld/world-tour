'use client';

import { useEffect, useRef } from 'react';
import { Check, MapPin } from 'lucide-react';
import type { ProjectedLandmarkMarker } from '@/lib/landmarkInteraction';
import type { Landmark } from '@/types/city';

export interface LandmarkMarkersOverlayProps {
  markers: ProjectedLandmarkMarker[];
  discoveredIds?: ReadonlySet<string>;
  isSelectionLocked?: boolean;
  onSelectLandmark: (landmark: Landmark) => void;
}

export function LandmarkMarkersOverlay({
  markers,
  discoveredIds,
  isSelectionLocked = false,
  onSelectLandmark,
}: LandmarkMarkersOverlayProps) {
  const pendingLockRef = useRef(false);

  useEffect(() => {
    if (!isSelectionLocked) {
      pendingLockRef.current = false;
    }
  }, [isSelectionLocked]);

  if (markers.length === 0) {
    return null;
  }

  const handleMarkerClick = (landmark: Landmark) => {
    if (isSelectionLocked || pendingLockRef.current) {
      return;
    }
    pendingLockRef.current = true;
    onSelectLandmark(landmark);
  };

  return (
    <div
      data-testid="landmark-markers-overlay"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      {markers.map(({ landmark, x, y }) => {
        const isDiscovered = discoveredIds?.has(landmark.id) ?? false;

        return (
          <button
            key={landmark.id}
            type="button"
            data-testid={`landmark-marker-${landmark.id}`}
            aria-label={`Inspect ${landmark.name}`}
            disabled={isSelectionLocked}
            onClick={() => handleMarkerClick(landmark)}
            style={{
              left: `${Math.round(x)}px`,
              top: `${Math.round(y)}px`,
            }}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full flex items-center gap-2 rounded-full border-2 border-white bg-slate-950/90 px-3.5 py-2 text-sm font-bold text-white shadow-xl backdrop-blur-md transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 disabled:pointer-events-none disabled:opacity-60"
          >
            <span
              className={`relative flex h-6 w-6 items-center justify-center rounded-full ${
                isDiscovered ? 'bg-emerald-500 text-slate-950' : 'bg-amber-400 text-slate-950'
              }`}
            >
              {!isDiscovered && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
              )}
              {isDiscovered ? (
                <Check className="relative h-3.5 w-3.5 stroke-[3]" />
              ) : (
                <MapPin className="relative h-3.5 w-3.5 stroke-[2.5]" />
              )}
            </span>
            <span className="whitespace-nowrap">{landmark.name}</span>
          </button>
        );
      })}
    </div>
  );
}
