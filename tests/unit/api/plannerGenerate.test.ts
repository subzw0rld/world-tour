// @vitest-environment node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/planner/generate/route';
import * as generatorLib from '@/lib/planner/generator';

const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

function createMultipartRequest(
  fields: Record<string, string | File>,
  headers: Record<string, string> = {},
): NextRequest {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.append(key, value);
  }
  return new NextRequest('http://localhost:3000/api/planner/generate', {
    method: 'POST',
    body: formData,
    headers,
  });
}

describe('POST /api/planner/generate', () => {
  const originalEnv = { ...process.env };
  let tempRoot: string;

  beforeEach(async () => {
    delete process.env.ENABLE_CITY_PLANNER;
    delete process.env.CITY_PLANNER_SECRET;
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'world-tour-api-planner-'));
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it('returns 404 when City Planner Mode is disabled', async () => {
    const file = new File([PNG_BYTES], 'rome.png', { type: 'image/png' });
    const req = createMultipartRequest({ image: file });
    const res = await POST(req);
    expect(res.status).toBe(404);
  });

  it('returns 403 when enabled with secret and header is missing/wrong', async () => {
    process.env.ENABLE_CITY_PLANNER = 'true';
    process.env.CITY_PLANNER_SECRET = 'secret-123';

    const file = new File([PNG_BYTES], 'rome.png', { type: 'image/png' });
    const req = createMultipartRequest({ image: file }, { 'x-planner-key': 'wrong' });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('returns 400 when image field is missing or request body is not valid formData', async () => {
    process.env.ENABLE_CITY_PLANNER = 'true';

    const noFileReq = createMultipartRequest({ cityName: 'Rome' });
    const noFileRes = await POST(noFileReq);
    expect(noFileRes.status).toBe(400);

    const badBodyReq = new NextRequest('http://localhost:3000/api/planner/generate', {
      method: 'POST',
      body: 'not-multipart',
      headers: { 'content-type': 'application/json' },
    });
    const badBodyRes = await POST(badBodyReq);
    expect(badBodyRes.status).toBe(400);
  });

  it('returns 400 for non-image or corrupted file uploads', async () => {
    process.env.ENABLE_CITY_PLANNER = 'true';

    const fakeFile = new File(['not an image'], 'fake.png', { type: 'image/png' });
    const req = createMultipartRequest({ image: fakeFile });
    const res = await POST(req);
    expect(res.status).toBe(400);

    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('CORRUPTED_IMAGE');
  });

  it('returns 201 with generated city metadata for an authorized valid image upload', async () => {
    process.env.ENABLE_CITY_PLANNER = 'true';
    process.env.CITY_PLANNER_SECRET = 'secret-123';

    const realGenerate = generatorLib.generateAndSaveCity;
    vi.spyOn(generatorLib, 'generateAndSaveCity').mockImplementationOnce((input) =>
      realGenerate({
        ...input,
        citiesDir: path.join(tempRoot, 'data', 'cities'),
        modelsDir: path.join(tempRoot, 'public', 'models'),
      }),
    );

    const file = new File([PNG_BYTES], 'venice.png', { type: 'image/png' });
    const req = createMultipartRequest(
      { image: file, cityName: 'Venice', country: 'Italy' },
      { 'x-planner-key': 'secret-123' },
    );
    const res = await POST(req);
    expect(res.status).toBe(201);

    const body = (await res.json()) as {
      city: { id: string; name: string };
      modelPath: string;
      jsonPath: string;
    };
    expect(body.city.id).toBe('venice');
    expect(body.city.name).toBe('Venice');
    expect(body.modelPath).toContain('venice-compressed.glb');
  });

  it('propagates 504 timeout errors cleanly without crashing', async () => {
    process.env.ENABLE_CITY_PLANNER = 'true';
    vi.spyOn(generatorLib, 'generateAndSaveCity').mockResolvedValueOnce({
      ok: false,
      error: {
        code: 'GENERATION_TIMEOUT',
        status: 504,
        message: 'City generation timed out.',
      },
    });

    const file = new File([PNG_BYTES], 'rome.png', { type: 'image/png' });
    const req = createMultipartRequest({ image: file });
    const res = await POST(req);
    expect(res.status).toBe(504);

    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('GENERATION_TIMEOUT');
  });

  it('supports mode=analyze to return identified POIs without saving to disk', async () => {
    process.env.ENABLE_CITY_PLANNER = 'true';

    const file = new File([PNG_BYTES], 'shanghai.png', { type: 'image/png' });
    const req = createMultipartRequest({
      image: file,
      cityName: 'Shanghai',
      country: 'China',
      mode: 'analyze',
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      city: { id: string; landmarks: Array<{ id: string }> };
      poiMarkers: Record<string, { x: number; y: number }>;
      analysisMode: string;
    };
    expect(body.city.id).toBe('shanghai');
    expect(body.city.landmarks.length).toBeGreaterThan(0);
    expect(body.analysisMode).toBe('fallback');
  });

  it('returns 400 when landmarks or loadingTrivia form fields contain malformed JSON', async () => {
    process.env.ENABLE_CITY_PLANNER = 'true';

    const file = new File([PNG_BYTES], 'shanghai.png', { type: 'image/png' });
    const badLandmarksReq = createMultipartRequest({
      image: file,
      landmarks: '{not valid json',
    });
    const badLandmarksRes = await POST(badLandmarksReq);
    expect(badLandmarksRes.status).toBe(400);

    const badTriviaReq = createMultipartRequest({
      image: file,
      loadingTrivia: '{bad',
    });
    const badTriviaRes = await POST(badTriviaReq);
    expect(badTriviaRes.status).toBe(400);
  });

  it('propagates analysis provider errors during mode=analyze', async () => {
    process.env.ENABLE_CITY_PLANNER = 'true';
    vi.spyOn(generatorLib, 'analyzeCityImage').mockResolvedValueOnce({
      ok: false,
      error: {
        code: 'PROVIDER_ERROR',
        status: 502,
        message: 'Vision API failed.',
      },
    });

    const file = new File([PNG_BYTES], 'shanghai.png', { type: 'image/png' });
    const req = createMultipartRequest({ image: file, mode: 'analyze' });
    const res = await POST(req);
    expect(res.status).toBe(502);
  });
});
