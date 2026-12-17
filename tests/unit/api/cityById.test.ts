import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/cities/[cityId]/route';
import * as citiesLib from '@/lib/cities';

function makeContext(cityId: string): { params: Promise<{ cityId: string }> } {
  return { params: Promise.resolve({ cityId }) };
}

describe('GET /api/cities/[cityId]', () => {
  it('returns 200 with full validated Paris city data', async () => {
    const req = new NextRequest('http://localhost:3000/api/cities/paris');
    const response = await GET(req, makeContext('paris'));

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      city: { id: string; name: string; landmarks: unknown[] };
    };
    expect(body.city.id).toBe('paris');
    expect(body.city.name).toBe('Paris');
    expect(body.city.landmarks.length).toBeGreaterThanOrEqual(1);
  });

  it('returns 404 structured JSON for non-existent city IDs', async () => {
    const req = new NextRequest('http://localhost:3000/api/cities/atlantis');
    const response = await GET(req, makeContext('atlantis'));

    expect(response.status).toBe(404);
    const body = (await response.json()) as { code: string; error: string };
    expect(body.code).toBe('CITY_NOT_FOUND');
    expect(body.error).toContain('atlantis');
  });

  it('returns 400 structured JSON for path-traversal and malformed city IDs', async () => {
    const attacks = ['../../etc/passwd', '..%2F..%2Fetc%2Fpasswd', 'paris/../../secret', ''];
    for (const attack of attacks) {
      const req = new NextRequest('http://localhost:3000/api/cities/invalid');
      const response = await GET(req, makeContext(attack));

      expect(response.status).toBe(400);
      const body = (await response.json()) as { code: string; error: string };
      expect(body.code).toBe('INVALID_CITY_ID');
    }
  });

  it('returns 422 structured JSON when a city file on disk is corrupted or schema-invalid', async () => {
    vi.spyOn(citiesLib, 'getCityById').mockResolvedValueOnce({
      ok: false,
      error: {
        code: 'INVALID_CITY_DATA',
        message: 'City data is corrupted.',
        details: [{ path: 'model.url', message: 'Required' }],
      },
    });

    const req = new NextRequest('http://localhost:3000/api/cities/corrupt-city');
    const response = await GET(req, makeContext('corrupt-city'));

    expect(response.status).toBe(422);
    const body = (await response.json()) as {
      code: string;
      error: string;
      details: unknown[];
    };
    expect(body.code).toBe('INVALID_CITY_DATA');
    expect(body.details).toHaveLength(1);
  });

  it('returns 503 structured JSON on unexpected storage errors without crashing', async () => {
    vi.spyOn(citiesLib, 'getCityById').mockResolvedValueOnce({
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message: 'Disk read failed.',
      },
    });

    const req = new NextRequest('http://localhost:3000/api/cities/paris');
    const response = await GET(req, makeContext('paris'));

    expect(response.status).toBe(503);
    const body = (await response.json()) as { code: string; error: string };
    expect(body.code).toBe('STORAGE_ERROR');
  });
});
