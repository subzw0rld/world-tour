import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CityPreloader } from '@/components/preloader/CityPreloader';
import { clampProgress, DEFAULT_TRIVIA, getTriviaList, PRELOADER_STAGES } from '@/lib/preloader/stages';

describe('preloader stage utilities (src/lib/preloader/stages.ts)', () => {
  it('clamps NaN, Infinity, negative, and >100 values safely into [0, 100]', () => {
    expect(clampProgress(Number.NaN)).toBe(0);
    expect(clampProgress(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampProgress(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(clampProgress(-42)).toBe(0);
    expect(clampProgress(180)).toBe(100);
    expect(clampProgress(47.6)).toBe(48);
  });

  it('returns default trivia when provided array is empty or undefined', () => {
    expect(getTriviaList(undefined)).toEqual(DEFAULT_TRIVIA);
    expect(getTriviaList([])).toEqual(DEFAULT_TRIVIA);
    expect(getTriviaList(['   '])).toEqual(DEFAULT_TRIVIA);
    expect(getTriviaList(['Custom fact'])).toEqual(['Custom fact']);
  });
});

describe('CityPreloader component (Task 2.2)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('displays all 5 human-readable stages, active stage, percentage, and MB info', () => {
    render(
      <CityPreloader
        cityName="Paris"
        stage="geometry"
        progress={64}
        loadedMB={3.1}
        totalMB={4.8}
        loadingTrivia={['Fact 1', 'Fact 2']}
      />,
    );

    for (const stage of PRELOADER_STAGES) {
      expect(screen.getByText(stage.label)).toBeInTheDocument();
    }

    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '64');
    expect(screen.getByText('64%')).toBeInTheDocument();
    expect(screen.getByText(/3\.1 MB \/ 4\.8 MB/i)).toBeInTheDocument();
    expect(screen.getByText('Fact 1')).toBeInTheDocument();
  });

  it('rotates trivia tips automatically on an interval', () => {
    vi.useFakeTimers();

    render(
      <CityPreloader
        cityName="Paris"
        stage="webgl"
        progress={20}
        loadingTrivia={['First fun fact', 'Second fun fact']}
      />,
    );

    expect(screen.getByText('First fun fact')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(4500);
    });

    expect(screen.getByText('Second fun fact')).toBeInTheDocument();
  });

  it('clamps NaN and >100 progress values and falls back to default trivia when empty', () => {
    const { rerender } = render(
      <CityPreloader
        cityName="Paris"
        stage="metadata"
        progress={Number.NaN}
        loadingTrivia={[]}
      />,
    );

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByText(DEFAULT_TRIVIA[0] ?? '')).toBeInTheDocument();

    rerender(
      <CityPreloader
        cityName="Paris"
        stage="calibration"
        progress={250}
        loadingTrivia={[]}
      />,
    );

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('handles out-of-order progress events gracefully without throwing', () => {
    const { rerender } = render(
      <CityPreloader cityName="Paris" stage="decompression" progress={80} />,
    );
    expect(screen.getByText('80%')).toBeInTheDocument();

    rerender(<CityPreloader cityName="Paris" stage="geometry" progress={40} />);
    expect(screen.getByText('40%')).toBeInTheDocument();
  });

  it('shows kid-friendly error UI with Try Again and Back to Cities buttons', () => {
    const onRetry = vi.fn();
    render(
      <CityPreloader
        cityName="Paris"
        stage="geometry"
        progress={42}
        error="Could not download the 3D city model."
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/could not download/i);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    const backLink = screen.getByRole('link', { name: /back to cities/i });
    expect(backLink).toHaveAttribute('href', '/');
  });
});
