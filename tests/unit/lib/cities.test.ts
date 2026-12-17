import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getAllCities, getCityById } from '@/lib/cities';

const validCityFixture = {
  id: 'tokyo',
  name: 'Tokyo',
  country: 'Japan',
  description: 'Fly over neon skylines and peaceful shrines.',
  thumbnailUrl: '/images/cities/tokyo-thumb.webp',
  model: {
    url: '/models/tokyo-compressed.glb',
    fileSizeMB: 5.2,
    dracoCompressed: true,
  },
  droneConfig: {
    spawnPosition: [0, 50, 90],
    lookAt: [0, 10, 0],
    moveSpeed: 30,
    bounds: {
      minX: -200,
      maxX: 200,
      minZ: -200,
      maxZ: 200,
    },
  },
  loadingTrivia: ['Tokyo has the busiest pedestrian crossing in the world at Shibuya.'],
  landmarks: [
    {
      id: 'tokyo-tower',
      name: 'Tokyo Tower',
      category: 'Monument',
      meshName: 'Landmark_TokyoTower',
      position: [10, 40, -20],
      triggerRadius: 65,
      shortSummary: 'A bright red-and-white communications and observation tower.',
      detailedDescription: 'Inspired by the Eiffel Tower, Tokyo Tower stands 333 meters tall.',
      funFacts: ['It is painted international orange and white to comply with air safety rules.'],
      yearBuilt: 1958,
      imageUrl: '/images/landmarks/tokyo-tower.webp',
    },
  ],
};

describe('cities repository (src/lib/cities.ts)', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'world-tour-cities-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe('getAllCities', () => {
    it('loads valid cities from the default data/cities directory', async () => {
      const result = await getAllCities();
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.some((c) => c.id === 'paris')).toBe(true);
      }
    });

    it('skips corrupted JSON, schema-invalid files, and non-JSON files cleanly', async () => {
      await fs.writeFile(path.join(tempDir, 'tokyo.json'), JSON.stringify(validCityFixture));
      await fs.writeFile(path.join(tempDir, 'corrupt.json'), '{ invalid json');
      await fs.writeFile(path.join(tempDir, 'invalid.json'), JSON.stringify({ id: 'invalid' }));
      await fs.writeFile(path.join(tempDir, 'notes.txt'), 'not a city');

      const result = await getAllCities(tempDir);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveLength(1);
        expect(result.data[0]?.id).toBe('tokyo');
        expect(result.data[0]?.landmarkCount).toBe(1);
      }
    });

    it('returns STORAGE_ERROR without throwing when directory does not exist', async () => {
      const missingDir = path.join(tempDir, 'does-not-exist');
      const result = await getAllCities(missingDir);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('STORAGE_ERROR');
      }
    });
  });

  describe('getCityById', () => {
    it('returns the validated city for a valid existing ID', async () => {
      await fs.writeFile(path.join(tempDir, 'tokyo.json'), JSON.stringify(validCityFixture));

      const result = await getCityById('tokyo', tempDir);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.id).toBe('tokyo');
        expect(result.data.landmarks).toHaveLength(1);
      }
    });

    it('returns INVALID_CITY_ID for path traversal and malformed IDs without touching disk', async () => {
      const badIds = ['../../etc/passwd', '../paris', 'tokyo/sub', 'TOKYO', ' ', '', '.env'];
      for (const badId of badIds) {
        const result = await getCityById(badId, tempDir);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_CITY_ID');
        }
      }
    });

    it('returns CITY_NOT_FOUND for a valid slug that does not exist on disk', async () => {
      const result = await getCityById('atlantis', tempDir);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('CITY_NOT_FOUND');
      }
    });

    it('returns INVALID_CITY_DATA for corrupted JSON syntax on disk', async () => {
      await fs.writeFile(path.join(tempDir, 'broken.json'), '{ corrupted');
      const result = await getCityById('broken', tempDir);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_CITY_DATA');
      }
    });

    it('returns INVALID_CITY_DATA when file JSON fails Zod schema validation', async () => {
      await fs.writeFile(path.join(tempDir, 'bad-schema.json'), JSON.stringify({ id: 'bad-schema' }));
      const result = await getCityById('bad-schema', tempDir);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_CITY_DATA');
        expect(result.error.details).toBeDefined();
      }
    });

    it('returns STORAGE_ERROR when the city path is a directory instead of a readable file', async () => {
      await fs.mkdir(path.join(tempDir, 'folder-city.json'));
      const result = await getCityById('folder-city', tempDir);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('STORAGE_ERROR');
      }
    });
  });
});
