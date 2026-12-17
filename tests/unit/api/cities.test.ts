import { describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/cities/route';
import * as citiesLib from '@/lib/cities';

describe('GET /api/cities', () => {
  it('returns 200 with validated city summaries including Paris', async () => {
    const response = await GET();
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      cities: Array<{ id: string; name: string; landmarkCount: number }>;
    };
    expect(Array.isArray(body.cities)).toBe(true);
    const paris = body.cities.find((c) => c.id === 'paris');
    expect(paris).toBeDefined();
    expect(paris?.name).toBe('Paris');
    expect(paris?.landmarkCount).toBeGreaterThanOrEqual(1);
  });

  it('returns clean 503 JSON when city storage is unavailable', async () => {
    vi.spyOn(citiesLib, 'getAllCities').mockResolvedValueOnce({
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message: 'Unable to read cities directory.',
      },
    });

    const response = await GET();
    expect(response.status).toBe(503);

    const body = (await response.json()) as { code: string; error: string };
    expect(body.code).toBe('STORAGE_ERROR');
    expect(body.error).toBe('Unable to read cities directory.');
  });
});
