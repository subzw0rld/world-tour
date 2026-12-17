import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CitySelectionGrid } from '@/components/cities/CitySelectionGrid';
import type { CitySummary } from '@/types/city';

const sampleCities: CitySummary[] = [
  {
    id: 'paris',
    name: 'Paris',
    country: 'France',
    description: 'Explore the City of Light from above.',
    thumbnailUrl: '/images/cities/paris-thumb.webp',
    landmarkCount: 3,
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    country: 'Japan',
    description: 'Soar over neon towers and historic shrines.',
    thumbnailUrl: '/images/cities/tokyo-thumb.webp',
    landmarkCount: 1,
  },
];

describe('CitySelectionGrid (Task 2.1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders city cards with name, country, landmark count, and tour link', () => {
    const { container } = render(<CitySelectionGrid initialCities={sampleCities} />);

    expect(screen.getByText('Paris')).toBeInTheDocument();
    expect(screen.getByText('France')).toBeInTheDocument();
    expect(screen.getByText('3 Landmarks')).toBeInTheDocument();
    expect(screen.getByText('1 Landmark')).toBeInTheDocument();

    const parisLink = screen.getByRole('link', { name: /explore paris/i });
    expect(parisLink).toHaveAttribute('href', '/tour/paris');

    // Strict isolation: zero references to /planner
    expect(container.innerHTML.toLowerCase()).not.toContain('planner');
  });

  it('renders a kid-friendly empty state when no cities are available', () => {
    render(<CitySelectionGrid initialCities={[]} />);
    expect(screen.getByText(/no cities ready to fly yet/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /refresh cities/i })).toBeInTheDocument();
  });

  it('replaces broken thumbnail images with an accessible fallback without crashing', () => {
    render(<CitySelectionGrid initialCities={sampleCities} />);

    const parisImg = screen.getByRole('img', { name: /paris preview/i });
    fireEvent.error(parisImg);

    expect(screen.queryByRole('img', { name: /paris preview/i })).toBeNull();
    expect(screen.getByTestId('city-fallback-paris')).toBeInTheDocument();
  });

  it('shows a friendly error state on initialError and recovers when Try Again succeeds', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ cities: sampleCities }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    render(
      <CitySelectionGrid
        initialCities={[]}
        initialError="Could not load cities right now."
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/could not load cities/i);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));

    await waitFor(() => {
      expect(screen.getByText('Paris')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('handles BFF 503 and network errors gracefully on retry', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Cities storage offline.' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockRejectedValueOnce(new Error('Network offline'));

    render(<CitySelectionGrid initialCities={[]} />);

    fireEvent.click(screen.getByRole('button', { name: /refresh cities/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/cities storage offline/i);
    });

    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/network offline/i);
    });
  });

  it('aborts in-flight fetch cleanly when unmounted before cities load', () => {
    let capturedSignal: AbortSignal | undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          capturedSignal = init?.signal ?? undefined;
          capturedSignal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    const { unmount } = render(<CitySelectionGrid />);
    unmount();

    expect(capturedSignal?.aborted).toBe(true);
  });
});
