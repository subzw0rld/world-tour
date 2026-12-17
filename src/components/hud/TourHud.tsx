'use client';

import Link from 'next/link';
import { ArrowLeft, Compass, MapPin, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { VirtualJoystick } from '@/components/hud/VirtualJoystick';
import type { InputVector2D } from '@/lib/dronePhysics';

export interface TourHudProps {
  cityName: string;
  discoveredCount: number;
  totalLandmarks: number;
  headingDeg: number;
  controlsDisabled?: boolean;
  onResetDrone: () => void;
  onInputChange: (vector: InputVector2D) => void;
}

export function TourHud({
  cityName,
  discoveredCount,
  totalLandmarks,
  headingDeg,
  controlsDisabled = false,
  onResetDrone,
  onInputChange,
}: TourHudProps) {
  const safeHeading = Number.isFinite(headingDeg) ? Math.round(headingDeg) : 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex h-9 items-center justify-center rounded-md bg-slate-950/75 px-3 text-sm font-medium text-white backdrop-blur-md transition-colors hover:bg-slate-900/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Back to Cities
          </Link>
          <Badge className="bg-slate-950/75 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
            {cityName}
          </Badge>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <Badge className="flex items-center gap-1.5 bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md">
            <MapPin className="h-3.5 w-3.5 text-amber-400" />
            <span>
              {discoveredCount} / {totalLandmarks} Landmarks
            </span>
          </Badge>

          <div
            aria-label={`Compass heading ${safeHeading} degrees`}
            className="flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md"
          >
            <Compass
              className="h-4 w-4 text-sky-400 transition-transform duration-150"
              style={{ transform: `rotate(${safeHeading}deg)` }}
            />
            <span>{safeHeading}&deg;</span>
          </div>

          <Button
            type="button"
            variant="secondary"
            onClick={onResetDrone}
            className="h-9 bg-slate-950/75 px-3 text-white hover:bg-slate-900/90"
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reset Drone
          </Button>
        </div>
      </header>

      <footer className="flex items-end justify-between gap-4">
        <div className="pointer-events-auto">
          <VirtualJoystick onChange={onInputChange} disabled={controlsDisabled} />
        </div>
      </footer>
    </div>
  );
}
