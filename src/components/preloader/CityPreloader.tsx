'use client';

import { CheckCircle2, Circle, Loader2, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  clampProgress,
  getStageIndex,
  getTriviaList,
  PRELOADER_STAGES,
  type PreloaderStageId,
} from '@/lib/preloader/stages';

export interface CityPreloaderProps {
  cityName: string;
  stage: PreloaderStageId;
  progress: number;
  loadedMB?: number;
  totalMB?: number;
  loadingTrivia?: readonly string[];
  error?: string | null;
  onRetry?: () => void;
}

const TRIVIA_INTERVAL_MS = 4500;

export function CityPreloader({
  cityName,
  stage,
  progress,
  loadedMB,
  totalMB,
  loadingTrivia,
  error = null,
  onRetry,
}: CityPreloaderProps) {
  const safeProgress = clampProgress(progress);
  const activeIndex = getStageIndex(stage);
  const triviaItems = getTriviaList(loadingTrivia);
  const [triviaIndex, setTriviaIndex] = useState(0);

  useEffect(() => {
    if (triviaItems.length <= 1) {
      return;
    }

    const timer = setInterval(() => {
      setTriviaIndex((prev) => (prev + 1) % triviaItems.length);
    }, TRIVIA_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [triviaItems.length]);

  const currentTrivia = triviaItems[triviaIndex % triviaItems.length] ?? triviaItems[0];
  const hasTransferStats =
    typeof loadedMB === 'number' &&
    Number.isFinite(loadedMB) &&
    typeof totalMB === 'number' &&
    Number.isFinite(totalMB) &&
    totalMB > 0;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-xl">
        <CardHeader className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Badge>Preparing Flight</Badge>
            <span className="text-sm font-semibold tabular-nums">{safeProgress}%</span>
          </div>
          <CardTitle>Loading {cityName}</CardTitle>
          <CardDescription>
            Here&apos;s what&apos;s happening behind the scenes to build your 3D city.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Progress value={safeProgress} aria-label={`Loading ${cityName}`} />
            {hasTransferStats ? (
              <p className="text-right text-xs text-muted-foreground tabular-nums">
                {loadedMB.toFixed(1)} MB / {totalMB.toFixed(1)} MB
              </p>
            ) : null}
          </div>

          <ol className="space-y-2.5" aria-label="Loading stages">
            {PRELOADER_STAGES.map((item, idx) => {
              const isCompleted = idx < activeIndex || (safeProgress === 100 && !error);
              const isActive = idx === activeIndex && !isCompleted;

              return (
                <li
                  key={item.id}
                  data-status={isCompleted ? 'completed' : isActive ? 'active' : 'pending'}
                  className="flex items-center gap-3 text-sm"
                >
                  {isCompleted ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : isActive ? (
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin text-primary"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="h-4 w-4 shrink-0 text-muted-foreground/50"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={
                      isActive
                        ? 'font-medium text-foreground'
                        : isCompleted
                          ? 'text-muted-foreground'
                          : 'text-muted-foreground/70'
                    }
                  >
                    {item.label}
                  </span>
                </li>
              );
            })}
          </ol>

          {error ? (
            <div className="space-y-4">
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {error}
              </div>
              <div className="flex flex-wrap gap-3">
                {onRetry ? <Button onClick={onRetry}>Try Again</Button> : null}
                <Link
                  href="/"
                  className="inline-flex h-10 items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  Back to Cities
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-lg bg-secondary/70 p-3.5 text-sm">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p className="text-secondary-foreground">{currentTrivia}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
