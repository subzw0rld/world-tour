'use client';

import { Compass, MapPin, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { CitySummary } from '@/types/city';

export interface CitySelectionGridProps {
  initialCities?: CitySummary[];
  initialError?: string | null;
}

export function CitySelectionGrid({
  initialCities,
  initialError = null,
}: CitySelectionGridProps) {
  const [cities, setCities] = useState<CitySummary[]>(initialCities ?? []);
  const [error, setError] = useState<string | null>(initialError);
  const [isLoading, setIsLoading] = useState<boolean>(initialCities === undefined);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const loadCities = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/cities', { signal });
      const payload = (await response.json()) as { cities?: CitySummary[]; error?: string };

      if (!response.ok) {
        setError(payload.error ?? 'Could not load cities right now. Please try again.');
        return;
      }

      setCities(Array.isArray(payload.cities) ? payload.cities : []);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to reach the city list.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCities !== undefined) {
      return;
    }

    const controller = new AbortController();
    void loadCities(controller.signal);
    return () => controller.abort();
  }, [initialCities, loadCities]);

  const markImageBroken = (cityId: string) => {
    setBrokenImages((prev) => ({ ...prev, [cityId]: true }));
  };

  if (error) {
    return (
      <Card className="mx-auto max-w-lg text-center">
        <CardHeader>
          <CardTitle>Oops! We couldn&apos;t load the cities</CardTitle>
          <CardDescription>Check your connection and give it another try.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {error}
          </div>
          <Button onClick={() => void loadCities()} disabled={isLoading}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Try Again
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
        {[1, 2, 3].map((slot) => (
          <Card key={slot} className="overflow-hidden">
            <div className="h-44 w-full animate-pulse bg-muted" />
            <CardHeader>
              <div className="h-5 w-1/2 animate-pulse rounded bg-muted" />
              <div className="h-4 w-full animate-pulse rounded bg-muted" />
            </CardHeader>
          </Card>
        ))}
      </div>
    );
  }

  if (cities.length === 0) {
    return (
      <Card className="mx-auto max-w-lg text-center">
        <CardHeader>
          <CardTitle>No cities ready to fly yet</CardTitle>
          <CardDescription>
            Check back soon for new 3D destinations to explore by drone!
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => void loadCities()}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Refresh Cities
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <section aria-label="Available Cities" className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {cities.map((city) => {
        const landmarkLabel =
          city.landmarkCount === 1 ? '1 Landmark' : `${city.landmarkCount} Landmarks`;

        return (
          <Card
            key={city.id}
            className="flex flex-col overflow-hidden transition-shadow hover:shadow-md"
          >
            <div className="relative h-44 w-full overflow-hidden bg-muted">
              {brokenImages[city.id] ? (
                <div
                  data-testid={`city-fallback-${city.id}`}
                  className="flex h-full w-full flex-col items-center justify-center gap-2 bg-secondary text-muted-foreground"
                >
                  <Compass className="h-10 w-10" aria-hidden="true" />
                  <span className="text-sm font-medium">{city.name}</span>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={city.thumbnailUrl}
                  alt={`${city.name} preview`}
                  loading="lazy"
                  className="h-full w-full object-cover"
                  onError={() => markImageBroken(city.id)}
                />
              )}
            </div>

            <CardHeader className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <CardTitle>{city.name}</CardTitle>
                <Badge>{city.country}</Badge>
              </div>
              <CardDescription className="mt-1">{city.description}</CardDescription>
            </CardHeader>

            <CardContent className="flex items-center justify-between gap-3 pt-0">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {landmarkLabel}
              </span>
              <Link
                href={`/tour/${city.id}`}
                aria-label={`Explore ${city.name}`}
                className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Start Flight
              </Link>
            </CardContent>
          </Card>
        );
      })}
    </section>
  );
}
