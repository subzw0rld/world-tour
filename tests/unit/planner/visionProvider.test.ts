import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createGeminiVisionProvider,
  detectImageMimeType,
  imageCoordsToWorldPosition,
  normalizeVisionPayload,
  resolveVisionApiKey,
  slugifyIdentifier,
  toMeshName,
} from '@/lib/planner/visionProvider';
import { citySchema } from '@/lib/schemas/city';

const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const WEBP_BYTES = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
]);

describe('Vision POI provider (src/lib/planner/visionProvider.ts)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('projects normalized image coordinates into 3D world bounds safely', () => {
    expect(imageCoordsToWorldPosition(0.5, 0.5, 30)).toEqual([0, 30, 0]);
    expect(imageCoordsToWorldPosition(0, 1, 200)).toEqual([-120, 120, 120]);
    expect(imageCoordsToWorldPosition(Number.NaN, -5, Number.NaN)).toEqual([0, 25, -120]);
  });

  it('detects PNG, JPEG, WebP, and fallback MIME types from magic bytes', () => {
    expect(detectImageMimeType(PNG_BYTES)).toBe('image/png');
    expect(detectImageMimeType(JPEG_BYTES)).toBe('image/jpeg');
    expect(detectImageMimeType(WEBP_BYTES)).toBe('image/webp');
    expect(detectImageMimeType(Uint8Array.from([1, 2, 3]))).toBe('image/jpeg');
  });

  it('slugifies identifiers and formats PascalCase mesh names', () => {
    expect(slugifyIdentifier('Oriental Pearl TV Tower!')).toBe('oriental-pearl-tv-tower');
    expect(slugifyIdentifier('!!!', 'fallback')).toBe('fallback');
    expect(toMeshName("Monument to the People's Heroes", 0)).toBe(
      'Landmark_MonumentToThePeopleSHeroes',
    );
    expect(toMeshName('---', 2)).toBe('Landmark_Poi3');
  });

  it('normalizes raw Vision AI payload into schema-valid City + POI markers', () => {
    const output = normalizeVisionPayload(
      {
        cityName: 'Shanghai',
        country: 'China',
        description: 'Explore Shanghai skyline.',
        loadingTrivia: ['Shanghai Tower twists 120 degrees.'],
        landmarks: [
          {
            name: 'Oriental Pearl Tower',
            category: 'Tower',
            imageX: 0.4,
            imageY: 0.4,
            estimatedHeightMeters: 468,
            triggerRadius: 55,
            shortSummary: 'Iconic pink sphere tower.',
            detailedDescription: 'Completed in 1994 along the Huangpu River.',
            funFacts: ['Has 11 spheres.'],
            yearBuilt: 1994,
          },
          {
            name: 'Oriental Pearl Tower',
            category: 'Tower',
          },
          {
            name: '   ',
          },
        ],
      },
      { imageName: 'shanghai.jpg', imageBytes: JPEG_BYTES },
    );

    expect(output.analysisMode).toBe('vision-ai');
    expect(citySchema.safeParse(output.city).success).toBe(true);
    expect(output.city.landmarks).toHaveLength(2);
    expect(output.city.landmarks[0]?.id).toBe('oriental-pearl-tower');
    expect(output.city.landmarks[1]?.id).toBe('oriental-pearl-tower-2');
    expect(output.poiMarkers['oriental-pearl-tower']).toEqual({ x: 0.4, y: 0.4 });
  });

  it('calls Gemini Vision API and parses JSON response (including fenced JSON)', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '```json\n{"cityName":"Shanghai","country":"China","landmarks":[{"name":"Shanghai Tower","category":"Skyscraper","imageX":0.6,"imageY":0.3,"yearBuilt":2015}]}\n```',
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const provider = createGeminiVisionProvider({
      apiKey: 'test-gemini-key',
      fetchImpl: mockFetch,
    });

    const controller = new AbortController();
    const result = (await provider.analyze(
      {
        imageName: 'shanghai.jpg',
        imageBytes: JPEG_BYTES,
        cityName: 'Shanghai',
        country: 'China',
      },
      controller.signal,
    )) as ReturnType<typeof normalizeVisionPayload>;

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result.analysisMode).toBe('vision-ai');
    expect(result.city.landmarks[0]?.name).toBe('Shanghai Tower');
    expect(result.poiMarkers['shanghai-tower']).toEqual({ x: 0.6, y: 0.3 });
  });

  it('throws clear errors on Gemini HTTP failures, empty payloads, and non-JSON text', async () => {
    const controller = new AbortController();

    const httpFail = createGeminiVisionProvider({
      apiKey: 'k',
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('err', { status: 429 })),
    });
    await expect(
      httpFail.analyze({ imageName: 'a.png', imageBytes: PNG_BYTES }, controller.signal),
    ).rejects.toThrow(/HTTP 429/);

    const emptyFail = createGeminiVisionProvider({
      apiKey: 'k',
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [] }), { status: 200 })),
    });
    await expect(
      emptyFail.analyze({ imageName: 'a.png', imageBytes: PNG_BYTES }, controller.signal),
    ).rejects.toThrow(/empty analysis payload/i);

    const badJsonFail = createGeminiVisionProvider({
      apiKey: 'k',
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] }),
          { status: 200 },
        ),
      ),
    });
    await expect(
      badJsonFail.analyze({ imageName: 'a.png', imageBytes: PNG_BYTES }, controller.signal),
    ).rejects.toThrow(/non-JSON/i);
  });

  it('resolves Vision API key from explicit key, GEMINI_API_KEY, or GOOGLE_API_KEY', () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    expect(resolveVisionApiKey()).toBeUndefined();

    process.env.GOOGLE_API_KEY = 'google-key';
    expect(resolveVisionApiKey()).toBe('google-key');

    process.env.GEMINI_API_KEY = 'gemini-key';
    expect(resolveVisionApiKey()).toBe('gemini-key');

    expect(resolveVisionApiKey('explicit-key')).toBe('explicit-key');
  });
});
