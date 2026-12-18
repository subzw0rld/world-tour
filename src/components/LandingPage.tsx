import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  Globe2,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { fetchCityManifest, type CityManifestEntry } from '@/cities';
import { JarvisOrb } from '@/components/JarvisOrb';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

function formatLandmarkSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function LandingPage() {
  const [cities, setCities] = useState<CityManifestEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState<string>('ALL');

  const loadManifest = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchCityManifest()
      .then((manifest) => {
        setCities(manifest.cities);
        setLoading(false);
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error ? err.message : 'Failed to load available cities';
        setError(message);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    document.title = 'World Tour — Photorealistic 3D Tiles Flythrough';
    loadManifest();
  }, [loadManifest]);

  const countries = useMemo(() => {
    const unique = new Set<string>();
    for (const city of cities) {
      unique.add(city.country);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [cities]);

  const totalLandmarks = useMemo(
    () => cities.reduce((sum, city) => sum + city.landmarkCount, 0),
    [cities],
  );

  const filteredCities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cities
      .filter((city) => {
        if (selectedCountry !== 'ALL' && city.country !== selectedCountry) {
          return false;
        }
        if (!q) return true;
        const landmarkLabel = formatLandmarkSlug(city.featuredLandmarkId).toLowerCase();
        return (
          city.name.toLowerCase().includes(q) ||
          city.country.toLowerCase().includes(q) ||
          landmarkLabel.includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [cities, searchQuery, selectedCountry]);

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#060d18] text-sky-50">
      {/* Subtle atmospheric background glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.14)_0%,_rgba(6,13,24,0)_58%),radial-gradient(ellipse_at_bottom_right,_rgba(46,242,201,0.08)_0%,_rgba(6,13,24,0)_50%)]"
      />

      <div className="relative mx-auto flex max-w-7xl flex-col gap-8 px-5 py-10 sm:px-8 lg:px-10">
        {/* Hero Header */}
        <header className="flex flex-col gap-6 rounded-2xl border border-sky-400/25 bg-[rgba(5,11,22,0.82)] p-6 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:p-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4">
              <div className="hidden shrink-0 sm:block">
                <JarvisOrb size={56} />
              </div>
              <div className="space-y-2">
                <p className="inline-flex items-center gap-2 font-mono text-[11px] font-bold tracking-[0.16em] text-sky-300 uppercase">
                  <Globe2 className="size-3.5 text-sky-400" aria-hidden="true" />
                  WORLD TOUR // 3D AERIAL FLYTHROUGH
                </p>
                <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  Select a City to Explore
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-sky-200/80">
                  Launch an interactive photorealistic 3D flythrough over iconic
                  skylines and landmarks around the globe.
                </p>
              </div>
            </div>

            {!loading && !error && (
              <dl className="grid shrink-0 grid-cols-3 gap-3 sm:gap-4">
                <div className="rounded-lg border border-sky-400/20 bg-slate-900/65 px-3.5 py-2.5 text-center">
                  <dt className="font-mono text-[10px] tracking-[0.12em] text-sky-300/75 uppercase">
                    Cities
                  </dt>
                  <dd className="mt-0.5 font-mono text-xl font-bold text-white">
                    {cities.length}
                  </dd>
                </div>
                <div className="rounded-lg border border-sky-400/20 bg-slate-900/65 px-3.5 py-2.5 text-center">
                  <dt className="font-mono text-[10px] tracking-[0.12em] text-sky-300/75 uppercase">
                    Countries
                  </dt>
                  <dd className="mt-0.5 font-mono text-xl font-bold text-white">
                    {countries.length}
                  </dd>
                </div>
                <div className="rounded-lg border border-sky-400/20 bg-slate-900/65 px-3.5 py-2.5 text-center">
                  <dt className="font-mono text-[10px] tracking-[0.12em] text-sky-300/75 uppercase">
                    Landmarks
                  </dt>
                  <dd className="mt-0.5 font-mono text-xl font-bold text-white">
                    {totalLandmarks}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          {/* Search & Country Filters */}
          <div className="flex flex-col gap-3 border-t border-sky-400/15 pt-5">
            <div className="relative max-w-md">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sky-300/60"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search cities, countries, or landmarks..."
                aria-label="Search cities"
                className="h-10 w-full rounded-lg border border-sky-400/30 bg-slate-950/70 pr-3.5 pl-9 text-sm text-sky-50 placeholder:text-sky-200/45 outline-none transition-colors focus-visible:border-sky-400 focus-visible:ring-2 focus-visible:ring-sky-400/40"
              />
            </div>

            {countries.length > 0 && (
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Filter cities by country"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={selectedCountry === 'ALL' ? 'default' : 'hud'}
                  onClick={() => setSelectedCountry('ALL')}
                >
                  All ({cities.length})
                </Button>
                {countries.map((country) => (
                  <Button
                    key={country}
                    type="button"
                    size="sm"
                    variant={selectedCountry === country ? 'default' : 'hud'}
                    onClick={() => setSelectedCountry(country)}
                  >
                    {country}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </header>

        {/* Main City Grid */}
        <main aria-label="Available cities">
          {loading ? (
            <div
              className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              aria-busy="true"
              aria-label="Loading cities"
            >
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-48 animate-pulse rounded-xl border border-sky-400/15 bg-slate-900/50"
                />
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center gap-4 rounded-xl border border-amber-500/40 bg-amber-950/30 p-10 text-center"
            >
              <p className="text-sm font-medium text-amber-200">{error}</p>
              <Button type="button" variant="default" onClick={loadManifest}>
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          ) : filteredCities.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-sky-400/20 bg-slate-900/40 p-12 text-center">
              <Compass className="size-8 text-sky-400/60" aria-hidden="true" />
              <p className="text-sm text-sky-200/80">
                No cities match your current filter.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCountry('ALL');
                }}
              >
                Reset filters
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredCities.map((city) => {
                const featuredLandmark = formatLandmarkSlug(
                  city.featuredLandmarkId,
                );
                return (
                  <Link
                    key={city.id}
                    to={`/city/${city.id}`}
                    className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#060d18]"
                  >
                    <Card className="h-full overflow-hidden group-hover:-translate-y-0.5 group-hover:border-sky-400/65 group-hover:bg-[rgba(12,25,46,0.9)] group-hover:shadow-[0_12px_32px_rgba(56,189,248,0.16)]">
                      {/* Top accent bar */}
                      <div
                        aria-hidden="true"
                        className="h-1 w-full bg-gradient-to-r from-sky-500/40 via-cyan-300/70 to-sky-500/40 opacity-60 transition-opacity group-hover:opacity-100"
                      />

                      <CardHeader>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-sky-300/85 uppercase">
                            <MapPin
                              className="size-3 text-sky-400"
                              aria-hidden="true"
                            />
                            {city.country}
                          </span>
                          <span className="rounded-full border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-200">
                            {city.landmarkCount} stops
                          </span>
                        </div>
                        <CardTitle className="mt-1 transition-colors group-hover:text-sky-200">
                          {city.name}
                        </CardTitle>
                      </CardHeader>

                      <CardContent>
                        <p className="flex items-center gap-1.5 text-xs text-sky-200/75">
                          <Sparkles
                            className="size-3.5 shrink-0 text-sky-400/80"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            Featured: {featuredLandmark}
                          </span>
                        </p>
                      </CardContent>

                      <CardFooter className="text-sky-300/85 group-hover:text-sky-200">
                        <span className="font-mono text-[11px] font-semibold tracking-wider uppercase">
                          Launch 3D Tour
                        </span>
                        <ArrowRight
                          className="size-4 transition-transform duration-200 group-hover:translate-x-1"
                          aria-hidden="true"
                        />
                      </CardFooter>
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
