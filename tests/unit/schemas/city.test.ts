import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  cityIdSchema,
  citySchema,
  citySummarySchema,
  landmarkSchema,
  parseCityJson,
  toCitySummary,
} from '@/lib/schemas/city';

const validLandmark = {
  id: 'eiffel-tower',
  name: 'Eiffel Tower',
  category: 'Monument',
  meshName: 'Landmark_EiffelTower',
  position: [0, 35, 0] as [number, number, number],
  triggerRadius: 60,
  shortSummary: "An iconic iron lattice tower built for the 1889 World's Fair.",
  detailedDescription:
    'Designed by Gustave Eiffel, this 330-meter-tall tower was once the tallest man-made structure in the world.',
  funFacts: [
    'It takes 60 tons of paint every 7 years to keep it from rusting.',
    'There are 1,665 steps to reach the very top.',
  ],
  yearBuilt: 1889,
  imageUrl: '/images/landmarks/eiffel-tower.webp',
};

const validCity = {
  id: 'paris',
  name: 'Paris',
  country: 'France',
  description: 'Explore the City of Light from above.',
  thumbnailUrl: '/images/cities/paris-thumb.webp',
  model: {
    url: '/models/paris-compressed.glb',
    fileSizeMB: 4.8,
    dracoCompressed: true,
  },
  droneConfig: {
    spawnPosition: [0, 45, 80] as [number, number, number],
    lookAt: [0, 10, 0] as [number, number, number],
    moveSpeed: 25,
    bounds: {
      minX: -150,
      maxX: 150,
      minZ: -150,
      maxZ: 150,
    },
  },
  loadingTrivia: [
    'Did you know? The Eiffel Tower grows up to 15 cm taller during hot summer days!',
  ],
  landmarks: [validLandmark],
};

describe('cityIdSchema', () => {
  it('accepts lowercase alphanumeric slugs with hyphens', () => {
    expect(cityIdSchema.safeParse('paris').success).toBe(true);
    expect(cityIdSchema.safeParse('new-york-2').success).toBe(true);
  });

  it('rejects path-traversal, uppercase, spaces, and empty strings', () => {
    const invalidIds = [
      '',
      '   ',
      'Paris',
      'new york',
      '../../etc/passwd',
      '../paris',
      'paris/sub',
      'paris.json',
      '.env',
    ];

    for (const badId of invalidIds) {
      expect(cityIdSchema.safeParse(badId).success).toBe(false);
    }
  });
});

describe('landmarkSchema', () => {
  it('validates a complete landmark', () => {
    const result = landmarkSchema.safeParse(validLandmark);
    expect(result.success).toBe(true);
  });

  it('allows optional yearBuilt and imageUrl to be omitted and empty funFacts', () => {
    const { yearBuilt: _yb, imageUrl: _img, ...minimal } = validLandmark;
    void _yb;
    void _img;
    const result = landmarkSchema.safeParse({ ...minimal, funFacts: [] });
    expect(result.success).toBe(true);
  });

  it('rejects missing required fields and wrong types', () => {
    expect(landmarkSchema.safeParse({ ...validLandmark, meshName: '' }).success).toBe(false);
    expect(landmarkSchema.safeParse({ ...validLandmark, position: [0, 35] }).success).toBe(false);
    expect(landmarkSchema.safeParse({ ...validLandmark, position: [0, 35, 0, 1] }).success).toBe(
      false,
    );
    expect(landmarkSchema.safeParse({ ...validLandmark, yearBuilt: '1889' }).success).toBe(false);
    expect(landmarkSchema.safeParse({ ...validLandmark, yearBuilt: 1889.5 }).success).toBe(false);
  });

  it('rejects non-positive triggerRadius and non-finite coordinates', () => {
    expect(landmarkSchema.safeParse({ ...validLandmark, triggerRadius: 0 }).success).toBe(false);
    expect(landmarkSchema.safeParse({ ...validLandmark, triggerRadius: -15 }).success).toBe(false);
    expect(
      landmarkSchema.safeParse({ ...validLandmark, position: [Number.NaN, 10, 0] }).success,
    ).toBe(false);
    expect(
      landmarkSchema.safeParse({ ...validLandmark, position: [0, Number.POSITIVE_INFINITY, 0] })
        .success,
    ).toBe(false);
  });
});

describe('citySchema & sample data/cities/paris.json', () => {
  it('validates the real data/cities/paris.json file', () => {
    const parisPath = path.join(process.cwd(), 'data', 'cities', 'paris.json');
    const raw = fs.readFileSync(parisPath, 'utf-8');
    const parsed = parseCityJson(raw);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.id).toBe('paris');
      expect(parsed.data.landmarks.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('derives a valid CitySummary with landmarkCount', () => {
    const summary = toCitySummary(validCity);
    expect(citySummarySchema.safeParse(summary).success).toBe(true);
    expect(summary).toEqual({
      id: 'paris',
      name: 'Paris',
      country: 'France',
      description: validCity.description,
      thumbnailUrl: validCity.thumbnailUrl,
      landmarkCount: 1,
    });
  });

  it('rejects missing required fields and invalid types', () => {
    expect(citySchema.safeParse({}).success).toBe(false);
    expect(
      citySchema.safeParse({
        ...validCity,
        model: { ...validCity.model, fileSizeMB: '4.8' },
      }).success,
    ).toBe(false);
    expect(
      citySchema.safeParse({
        ...validCity,
        model: { ...validCity.model, fileSizeMB: -1 },
      }).success,
    ).toBe(false);
    expect(
      citySchema.safeParse({
        ...validCity,
        model: { ...validCity.model, dracoCompressed: 1 },
      }).success,
    ).toBe(false);
  });

  it('rejects inverted bounds, non-positive moveSpeed, and out-of-bounds spawnPosition', () => {
    expect(
      citySchema.safeParse({
        ...validCity,
        droneConfig: {
          ...validCity.droneConfig,
          moveSpeed: 0,
        },
      }).success,
    ).toBe(false);

    expect(
      citySchema.safeParse({
        ...validCity,
        droneConfig: {
          ...validCity.droneConfig,
          bounds: { minX: 150, maxX: -150, minZ: -150, maxZ: 150 },
        },
      }).success,
    ).toBe(false);

    expect(
      citySchema.safeParse({
        ...validCity,
        droneConfig: {
          ...validCity.droneConfig,
          bounds: { minX: -150, maxX: 150, minZ: 50, maxZ: 50 },
        },
      }).success,
    ).toBe(false);

    expect(
      citySchema.safeParse({
        ...validCity,
        droneConfig: {
          ...validCity.droneConfig,
          spawnPosition: [250, 45, 80],
        },
      }).success,
    ).toBe(false);

    expect(
      citySchema.safeParse({
        ...validCity,
        droneConfig: {
          ...validCity.droneConfig,
          spawnPosition: [0, 45, -200],
        },
      }).success,
    ).toBe(false);
  });
});

describe('parseCityJson (Break & Harden)', () => {
  it('returns structured ok: true for valid city JSON', () => {
    const result = parseCityJson(JSON.stringify(validCity));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.name).toBe('Paris');
    }
  });

  it('returns INVALID_JSON without throwing for corrupted or empty syntax', () => {
    for (const raw of ['{ broken json', '', '   ', 'undefined']) {
      const result = parseCityJson(raw);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_JSON');
        expect(result.error.message.length).toBeGreaterThan(0);
      }
    }
  });

  it('returns VALIDATION_ERROR with field issues for schema-invalid JSON payloads', () => {
    for (const payload of ['null', '[]', '{}', JSON.stringify({ ...validCity, id: '../bad' })]) {
      const result = parseCityJson(payload);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('VALIDATION_ERROR');
        expect(result.error.issues.length).toBeGreaterThan(0);
      }
    }
  });
});
