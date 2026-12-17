import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  analyzeCityImage,
  buildMinimalGlb,
  generateAndSaveCity,
  type CityAnalysisProvider,
} from '@/lib/planner/generator';
import { citySchema } from '@/lib/schemas/city';

const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe('City Planner generator (src/lib/planner/generator.ts)', () => {
  let tempRoot: string;
  let citiesDir: string;
  let modelsDir: string;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'world-tour-planner-'));
    citiesDir = path.join(tempRoot, 'data', 'cities');
    modelsDir = path.join(tempRoot, 'public', 'models');
  });

  afterEach(async () => {
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it('builds a valid binary glTF 2.0 (.glb) buffer with glTF magic header', () => {
    const glb = buildMinimalGlb('kyoto', ['Landmark_Kinkakuji']);
    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    // glTF magic: 0x46546C67 ("glTF"), version: 2
    expect(view.getUint32(0, true)).toBe(0x46546c67);
    expect(view.getUint32(4, true)).toBe(2);
    expect(view.getUint32(8, true)).toBe(glb.byteLength);
  });

  it('generates and saves schema-valid city JSON and .glb model files', async () => {
    const result = await generateAndSaveCity({
      imageName: 'kyoto-skyline.png',
      imageBytes: PNG_BYTES,
      cityName: 'Kyoto',
      country: 'Japan',
      citiesDir,
      modelsDir,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.city.id).toBe('kyoto');
      expect(citySchema.safeParse(result.data.city).success).toBe(true);

      const savedJson = await fs.readFile(path.join(citiesDir, 'kyoto.json'), 'utf-8');
      expect(citySchema.safeParse(JSON.parse(savedJson)).success).toBe(true);

      const savedGlb = await fs.readFile(path.join(modelsDir, 'kyoto-compressed.glb'));
      expect(savedGlb.byteLength).toBeGreaterThan(20);
    }
  });

  it('rejects provider output that fails citySchema and writes nothing to disk', async () => {
    const brokenProvider: CityAnalysisProvider = {
      analyze: async () => ({
        id: '../evil',
        name: '',
      }),
    };

    const result = await generateAndSaveCity({
      imageName: 'evil.png',
      imageBytes: PNG_BYTES,
      citiesDir,
      modelsDir,
      provider: brokenProvider,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('GENERATED_SCHEMA_INVALID');
      expect(result.error.status).toBe(422);
    }

    await expect(fs.access(citiesDir)).rejects.toThrow();
    await expect(fs.access(modelsDir)).rejects.toThrow();
  });

  it('returns GENERATION_TIMEOUT (504) when the AI provider exceeds timeoutMs', async () => {
    const hangingProvider: CityAnalysisProvider = {
      analyze: async (_input, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('Aborted')));
        }),
    };

    const result = await generateAndSaveCity({
      imageName: 'slow.png',
      imageBytes: PNG_BYTES,
      citiesDir,
      modelsDir,
      provider: hangingProvider,
      timeoutMs: 25,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('GENERATION_TIMEOUT');
      expect(result.error.status).toBe(504);
    }
  });

  it('returns PROVIDER_ERROR (502) when the AI provider throws an error', async () => {
    const failingProvider: CityAnalysisProvider = {
      analyze: async () => {
        throw new Error('Upstream vision model unavailable');
      },
    };

    const result = await generateAndSaveCity({
      imageName: 'fail.png',
      imageBytes: PNG_BYTES,
      citiesDir,
      modelsDir,
      provider: failingProvider,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('PROVIDER_ERROR');
      expect(result.error.status).toBe(502);
    }
  });

  it('derives city name and slug from image filename when overrides are omitted', async () => {
    const result = await generateAndSaveCity({
      imageName: 'san-francisco-aerial.png',
      imageBytes: PNG_BYTES,
      citiesDir,
      modelsDir,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.city.id).toBe('san-francisco-aerial');
      expect(result.data.city.name).toBe('San Francisco Aerial');
      expect(result.data.city.country).toBe('Unknown');
    }
  });

  it('returns PERSISTENCE_ERROR (500) and cleans up orphaned .glb if saving JSON fails', async () => {
    // Create a file where citiesDir expects a directory so mkdir/writeFile fails
    const blockingFile = path.join(tempRoot, 'blocked-cities-dir');
    await fs.writeFile(blockingFile, 'not a directory');

    const result = await generateAndSaveCity({
      imageName: 'oslo.png',
      imageBytes: PNG_BYTES,
      cityName: 'Oslo',
      country: 'Norway',
      citiesDir: blockingFile,
      modelsDir,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('PERSISTENCE_ERROR');
      expect(result.error.status).toBe(500);
    }

    // Verify no orphaned .glb remains
    await expect(fs.access(path.join(modelsDir, 'oslo-compressed.glb'))).rejects.toThrow();
  });

  it('analyzes an image without writing files to disk', async () => {
    const result = await analyzeCityImage({
      imageName: 'shanghai.png',
      imageBytes: PNG_BYTES,
      cityName: 'Shanghai',
      country: 'China',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.city.id).toBe('shanghai');
      expect(result.data.analysisMode).toBe('fallback');
      expect(Object.keys(result.data.poiMarkers).length).toBeGreaterThan(0);
    }
    await expect(fs.access(citiesDir)).rejects.toThrow();
  });

  it('saves curated landmark datapoints directly into city JSON and GLB', async () => {
    const result = await generateAndSaveCity({
      imageName: 'shanghai.png',
      imageBytes: PNG_BYTES,
      cityName: 'Shanghai',
      country: 'China',
      description: 'Futuristic riverfront skyline.',
      loadingTrivia: ['Fact 1'],
      curatedLandmarks: [
        {
          id: 'oriental-pearl-tower',
          name: 'Oriental Pearl Tower',
          category: 'Tower',
          meshName: 'Landmark_OrientalPearlTower',
          position: [-20, 50, -15],
          triggerRadius: 55,
          shortSummary: 'Famous pink sphere tower.',
          detailedDescription: 'Completed in 1994.',
          funFacts: ['Has 11 spheres.'],
          yearBuilt: 1994,
        },
      ],
      citiesDir,
      modelsDir,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.city.landmarks).toHaveLength(1);
      expect(result.data.city.landmarks[0]?.name).toBe('Oriental Pearl Tower');
      const saved = JSON.parse(await fs.readFile(path.join(citiesDir, 'shanghai.json'), 'utf-8'));
      expect(saved.landmarks[0].id).toBe('oriental-pearl-tower');
    }
  });

  it('rejects invalid curated landmark datapoints with 422 without saving', async () => {
    const result = await generateAndSaveCity({
      imageName: 'shanghai.png',
      imageBytes: PNG_BYTES,
      cityName: 'Shanghai',
      curatedLandmarks: [{ id: '', name: '' }],
      citiesDir,
      modelsDir,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('GENERATED_SCHEMA_INVALID');
      expect(result.error.status).toBe(422);
    }
    await expect(fs.access(citiesDir)).rejects.toThrow();
  });

  it('uses Gemini vision provider automatically when visionApiKey is supplied and handles fallback defaults for curated landmarks', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      cityName: 'Tokyo',
                      country: 'Japan',
                      landmarks: [
                        {
                          name: 'Tokyo Tower',
                          category: 'Tower',
                          imageX: 0.5,
                          imageY: 0.5,
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const visionResult = await analyzeCityImage({
      imageName: 'tokyo.png',
      imageBytes: PNG_BYTES,
      visionApiKey: 'test-key',
    });
    expect(visionResult.ok).toBe(true);
    if (visionResult.ok) {
      expect(visionResult.data.analysisMode).toBe('vision-ai');
      expect(visionResult.data.city.landmarks[0]?.name).toBe('Tokyo Tower');
    }
    fetchSpy.mockRestore();

    const curatedDefaults = await generateAndSaveCity({
      imageName: 'kyoto-view.png',
      imageBytes: PNG_BYTES,
      curatedLandmarks: [],
      citiesDir,
      modelsDir,
    });
    expect(curatedDefaults.ok).toBe(true);
    if (curatedDefaults.ok) {
      expect(curatedDefaults.data.city.id).toBe('kyoto-view');
      expect(curatedDefaults.data.city.country).toBe('Unknown');
    }
  });
});
