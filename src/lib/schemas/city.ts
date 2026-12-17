import { z } from 'zod';

const finiteNumber = z.number().finite();

export const vec3Schema = z.tuple([finiteNumber, finiteNumber, finiteNumber]);

export const cityIdSchema = z
  .string()
  .min(1, 'City ID is required')
  .max(64, 'City ID must be 64 characters or fewer')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'City ID must be lowercase alphanumeric with hyphens only');

export const cityGeoSchema = z.object({
  timezone: z.string().min(1),
  lat: finiteNumber.min(-90).max(90),
  lng: finiteNumber.min(-180).max(180),
  radiusKm: finiteNumber.positive('radiusKm must be greater than 0'),
});

export const landmarkSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  meshName: z.string().min(1),
  modelPath: z.string().min(1).optional(),
  lat: finiteNumber.min(-90).max(90).optional(),
  lng: finiteNumber.min(-180).max(180).optional(),
  position: vec3Schema,
  scale: finiteNumber.positive().optional(),
  rotationY: finiteNumber.optional(),
  cullRadius: finiteNumber.nonnegative().optional(),
  colliderRadius: finiteNumber.positive('colliderRadius must be greater than 0').optional(),
  triggerRadius: finiteNumber.positive('triggerRadius must be greater than 0'),
  shortSummary: z.string().min(1),
  detailedDescription: z.string().min(1),
  funFacts: z.array(z.string().min(1)),
  yearBuilt: z.number().int().optional(),
  imageUrl: z.string().min(1).optional(),
});

export const droneBoundsSchema = z
  .object({
    minX: finiteNumber,
    maxX: finiteNumber,
    minZ: finiteNumber,
    maxZ: finiteNumber,
  })
  .refine((b) => b.minX < b.maxX, {
    message: 'bounds.minX must be strictly less than bounds.maxX',
    path: ['minX'],
  })
  .refine((b) => b.minZ < b.maxZ, {
    message: 'bounds.minZ must be strictly less than bounds.maxZ',
    path: ['minZ'],
  });

export const droneConfigSchema = z
  .object({
    spawnPosition: vec3Schema,
    lookAt: vec3Schema,
    moveSpeed: finiteNumber.positive('moveSpeed must be greater than 0'),
    bounds: droneBoundsSchema,
    maxYawRad: finiteNumber.nonnegative().optional(),
    maxPitchRad: finiteNumber.nonnegative().optional(),
  })
  .superRefine((cfg, ctx) => {
    const [spawnX, , spawnZ] = cfg.spawnPosition;
    const { minX, maxX, minZ, maxZ } = cfg.bounds;

    if (spawnX < minX || spawnX > maxX) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'spawnPosition X must lie within bounds [minX, maxX]',
        path: ['spawnPosition', 0],
      });
    }

    if (spawnZ < minZ || spawnZ > maxZ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'spawnPosition Z must lie within bounds [minZ, maxZ]',
        path: ['spawnPosition', 2],
      });
    }
  });

export const cityModelSchema = z
  .object({
    url: z.string().min(1).optional(),
    baseUrl: z.string().min(1).optional(),
    imageUrl: z.string().min(1).optional(),
    depthMapUrl: z.string().min(1).optional(),
    displacementScale: finiteNumber.positive('displacementScale must be greater than 0').optional(),
    fileSizeMB: finiteNumber.positive('fileSizeMB must be greater than 0'),
    dracoCompressed: z.boolean(),
    hasEmissiveWindows: z.boolean().optional(),
  })
  .refine((m) => Boolean(m.baseUrl || m.url || m.imageUrl), {
    message: 'Either model.baseUrl, model.url, or model.imageUrl is required',
    path: ['baseUrl'],
  });

export const citySchema = z.object({
  id: cityIdSchema,
  name: z.string().min(1),
  country: z.string().min(1),
  description: z.string().min(1),
  thumbnailUrl: z.string().min(1),
  geo: cityGeoSchema.optional(),
  model: cityModelSchema,
  droneConfig: droneConfigSchema,
  loadingTrivia: z.array(z.string().min(1)),
  landmarks: z.array(landmarkSchema),
});

export function getCityModelUrl(model: CityModel): string {
  return model.imageUrl ?? model.baseUrl ?? model.url ?? '';
}

export const citySummarySchema = z.object({
  id: cityIdSchema,
  name: z.string().min(1),
  country: z.string().min(1),
  description: z.string().min(1),
  thumbnailUrl: z.string().min(1),
  landmarkCount: z.number().int().nonnegative(),
});

export type Vec3 = z.infer<typeof vec3Schema>;
export type CityGeo = z.infer<typeof cityGeoSchema>;
export type Landmark = z.infer<typeof landmarkSchema>;
export type DroneBounds = z.infer<typeof droneBoundsSchema>;
export type DroneConfig = z.infer<typeof droneConfigSchema>;
export type CityModel = z.infer<typeof cityModelSchema>;
export type City = z.infer<typeof citySchema>;
export type CitySummary = z.infer<typeof citySummarySchema>;

export interface CityValidationIssue {
  path: string;
  message: string;
}

export interface CityValidationError {
  code: 'INVALID_JSON' | 'VALIDATION_ERROR';
  message: string;
  issues: CityValidationIssue[];
}

export type ParseCityResult =
  | { ok: true; data: City }
  | { ok: false; error: CityValidationError };

export function toCitySummary(city: City): CitySummary {
  return {
    id: city.id,
    name: city.name,
    country: city.country,
    description: city.description,
    thumbnailUrl: city.thumbnailUrl,
    landmarkCount: city.landmarks.length,
  };
}

export function parseCityJson(raw: string): ParseCityResult {
  if (raw.trim().length === 0) {
    return {
      ok: false,
      error: {
        code: 'INVALID_JSON',
        message: 'City JSON input is empty.',
        issues: [],
      },
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Malformed JSON syntax.';
    return {
      ok: false,
      error: {
        code: 'INVALID_JSON',
        message: `Failed to parse city JSON: ${message}`,
        issues: [],
      },
    };
  }

  const result = citySchema.safeParse(parsed);
  if (!result.success) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'City JSON failed schema validation.',
        issues: result.error.issues.map((issue) => ({
          path: issue.path.join('.') || '(root)',
          message: issue.message,
        })),
      },
    };
  }

  return { ok: true, data: result.data };
}
