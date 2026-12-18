import { Fragment, memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Home } from 'lucide-react';
import type { CameraMode } from '@/cameraController';
import type { CityManifestEntry } from '@/cities';
import { CITY_TOUR_OPTION_VALUE, useHudStore } from '@/stores/hudStore';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface TopBarProps {
  cityId?: string;
  onCityChange: (cityId: string) => void;
  onLandmarkChange: (landmarkId: string) => void;
  onModeChange: (mode: CameraMode) => void;
  onTogglePause: () => void;
  onToggleIntel: () => void;
}

export const TopBar = memo(function TopBar({
  cityId,
  onCityChange,
  onLandmarkChange,
  onModeChange,
  onTogglePause,
  onToggleIntel,
}: TopBarProps) {
  const manifestEntries = useHudStore((s) => s.manifestEntries);
  const activeCity = useHudStore((s) => s.activeCity);
  const selectedLandmarkId = useHudStore((s) => s.selectedLandmarkId);
  const activeLandmark = useHudStore((s) => s.activeLandmark);
  const cameraMode = useHudStore((s) => s.cameraMode);
  const paused = useHudStore((s) => s.paused);
  const dialogOpen = useHudStore((s) => s.dialogOpen);

  const groupedCities = useMemo(() => {
    const byCountry = new Map<string, CityManifestEntry[]>();
    for (const city of manifestEntries) {
      const list = byCountry.get(city.country) ?? [];
      list.push(city);
      byCountry.set(city.country, list);
    }
    return Array.from(byCountry.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([country, cities]) => ({
        country,
        cities: cities.sort((a, b) => a.name.localeCompare(b.name)),
      }));
  }, [manifestEntries]);

  return (
    <header className="pointer-events-none fixed inset-x-4 top-4 z-10 flex flex-nowrap items-center justify-between gap-2">
      <div className="pointer-events-auto flex min-w-0 flex-nowrap items-center gap-2 rounded-lg border border-sky-400/30 bg-[rgba(5,11,22,0.86)] px-2.5 py-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.35)] backdrop-blur-xl">
        <Link
          to="/"
          aria-label="Back to all cities"
          title="Back to all cities"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-sky-400/25 bg-sky-400/10 text-sky-300 transition-colors hover:border-sky-400/60 hover:bg-sky-400/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
        >
          <Home className="size-4" />
        </Link>

        {/* Categorized City Select (shadcn/ui) */}
        <Select
          value={activeCity?.id ?? cityId ?? ''}
          onValueChange={onCityChange}
        >
          <SelectTrigger aria-label="Select city" className="h-8 w-[140px] min-w-0 lg:w-[165px]">
            <SelectValue placeholder="Select city" />
          </SelectTrigger>
          <SelectContent>
            {groupedCities.map(({ country, cities }, idx) => (
              <Fragment key={country}>
                {idx > 0 && <SelectSeparator />}
                <SelectGroup>
                  <SelectLabel>{country}</SelectLabel>
                  {cities.map((city) => (
                    <SelectItem key={city.id} value={city.id}>
                      {city.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </Fragment>
            ))}
          </SelectContent>
        </Select>

        {/* Landmark Select (shadcn/ui) */}
        <Select
          value={selectedLandmarkId}
          onValueChange={onLandmarkChange}
          disabled={!activeCity}
        >
          <SelectTrigger aria-label="Select landmark" className="h-8 w-[180px] min-w-0 lg:w-[220px]">
            <SelectValue placeholder="Select landmark" />
          </SelectTrigger>
          <SelectContent>
            {activeCity && (
              <>
                <SelectItem value={CITY_TOUR_OPTION_VALUE}>
                  All Landmarks ({activeCity.name} Tour)
                </SelectItem>
                <SelectSeparator />
                {activeCity.landmarks.map((landmark) => (
                  <SelectItem key={landmark.id} value={landmark.id}>
                    {landmark.id === activeCity.featuredLandmarkId
                      ? `★ ${landmark.name}`
                      : landmark.name}
                  </SelectItem>
                ))}
              </>
            )}
          </SelectContent>
        </Select>

        {/* Action Buttons (shadcn/ui) */}
        <Button
          type="button"
          size="sm"
          variant={cameraMode === 'flythrough' ? 'default' : 'hud'}
          onClick={() => onModeChange('flythrough')}
        >
          Flythrough
        </Button>
        <Button
          type="button"
          size="sm"
          variant={cameraMode === 'orbit' ? 'default' : 'hud'}
          onClick={() => onModeChange('orbit')}
        >
          Free Orbit
        </Button>
        <Button
          type="button"
          size="sm"
          variant="hud"
          disabled={cameraMode !== 'flythrough'}
          onClick={onTogglePause}
        >
          {paused ? 'Resume' : 'Pause'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={dialogOpen ? 'default' : 'hud'}
          disabled={!activeLandmark}
          onClick={onToggleIntel}
        >
          Intel
        </Button>
      </div>
    </header>
  );
});
