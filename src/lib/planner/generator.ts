import fs from 'node:fs/promises';
import path from 'node:path';
import {
  citySchema,
  landmarkSchema,
  type City,
  type CityValidationIssue,
  type Landmark,
} from '@/lib/schemas/city';
import {
  createGeminiVisionProvider,
  DEFAULT_DRONE_BOUNDS,
  resolveVisionApiKey,
  slugifyIdentifier,
  type CityAnalysisOutput,
  type PoiImageCoordinates,
} from '@/lib/planner/visionProvider';

export interface CityAnalysisInput {
  imageName: string;
  imageBytes: Uint8Array;
  cityName?: string;
  country?: string;
}

export interface CityAnalysisProvider {
  analyze: (input: CityAnalysisInput, signal: AbortSignal) => Promise<unknown>;
}

export interface AnalyzeCityOptions extends CityAnalysisInput {
  provider?: CityAnalysisProvider;
  visionApiKey?: string;
  timeoutMs?: number;
}

export interface GenerateCityOptions extends AnalyzeCityOptions {
  citiesDir?: string;
  modelsDir?: string;
  curatedLandmarks?: unknown;
  description?: string;
  loadingTrivia?: unknown;
}

export type GeneratorErrorCode =
  | 'GENERATION_TIMEOUT'
  | 'PROVIDER_ERROR'
  | 'GENERATED_SCHEMA_INVALID'
  | 'PERSISTENCE_ERROR';

export interface GeneratorError {
  code: GeneratorErrorCode;
  status: 422 | 502 | 504 | 500;
  message: string;
  details?: CityValidationIssue[];
}

export interface AnalyzedCityData {
  city: City;
  poiMarkers: Record<string, PoiImageCoordinates>;
  analysisMode: 'vision-ai' | 'fallback';
}

export interface GeneratedCityAssets extends AnalyzedCityData {
  jsonPath: string;
  modelPath: string;
}

export type AnalyzeCityResult =
  | { ok: true; data: AnalyzedCityData }
  | { ok: false; error: GeneratorError };

export type GenerateCityResult =
  | { ok: true; data: GeneratedCityAssets }
  | { ok: false; error: GeneratorError };

const DEFAULT_CITIES_DIR = path.join(process.cwd(), 'data', 'cities');
const DEFAULT_MODELS_DIR = path.join(process.cwd(), 'public', 'models');
const DEFAULT_TIMEOUT_MS = 30_000;

function toTitleCase(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function isAnalysisEnvelope(value: unknown): value is CityAnalysisOutput {
  return (
    typeof value === 'object' &&
    value !== null &&
    'city' in value &&
    typeof (value as { city?: unknown }).city === 'object' &&
    (value as { city?: unknown }).city !== null &&
    'analysisMode' in value
  );
}

export const defaultCityAnalysisProvider: CityAnalysisProvider = {
  async analyze(input: CityAnalysisInput): Promise<CityAnalysisOutput> {
    const rawName = input.cityName?.trim() || input.imageName;
    const id = slugifyIdentifier(rawName, 'custom-city');
    const displayName = input.cityName?.trim() || toTitleCase(id);
    const country = input.country?.trim() || 'Unknown';
    const meshPrefix = displayName.replace(/[^A-Za-z0-9]/g, '') || 'City';
    const landmarkId = `${id}-central-landmark`;

    const city: City = {
      id,
      name: displayName,
      country,
      description: `Explore ${displayName} from above in a generated 3D virtual city tour.`,
      thumbnailUrl: `/images/cities/${id}-thumb.webp`,
      model: {
        url: `/models/${id}-compressed.glb`,
        fileSizeMB: 0.1,
        dracoCompressed: false,
      },
      droneConfig: {
        spawnPosition: [0, 45, 80],
        lookAt: [0, 10, 0],
        moveSpeed: 25,
        bounds: { ...DEFAULT_DRONE_BOUNDS },
      },
      loadingTrivia: [
        `Welcome to ${displayName}! Look around for highlighted landmarks as you fly.`,
      ],
      landmarks: [
        {
          id: landmarkId,
          name: `${displayName} Central Landmark`,
          category: 'Landmark',
          meshName: `Landmark_${meshPrefix}Center`,
          position: [0, 25, 0],
          triggerRadius: 55,
          shortSummary: `The signature centerpiece identified in the ${displayName} reference view.`,
          detailedDescription: `Generated from the uploaded ${displayName} reference image for interactive aerial exploration.`,
          funFacts: [`This landmark was mapped automatically in City Planner Mode.`],
        },
      ],
    };

    return {
      city,
      poiMarkers: { [landmarkId]: { x: 0.5, y: 0.5 } },
      analysisMode: 'fallback',
    };
  },
};

export function buildMinimalGlb(cityId: string, landmarkMeshNames: string[]): Uint8Array {
  const nodes = [
    { name: `City_${cityId}_Ground` },
    ...landmarkMeshNames.map((name) => ({ name })),
  ];

  const gltfJson = JSON.stringify({
    asset: { version: '2.0', generator: 'WorldTourCityPlanner' },
    scene: 0,
    scenes: [{ name: cityId, nodes: nodes.map((_, idx) => idx) }],
    nodes,
  });

  const rawJsonBytes = new TextEncoder().encode(gltfJson);
  const paddedJsonLength = Math.ceil(rawJsonBytes.length / 4) * 4;
  const totalLength = 12 + 8 + paddedJsonLength;

  const glb = new Uint8Array(totalLength);
  const view = new DataView(glb.buffer);

  // GLB Header: magic ("glTF"), version (2), total byte length
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLength, true);

  // JSON Chunk Header: chunk length, chunk type ("JSON" = 0x4E4F534A)
  view.setUint32(12, paddedJsonLength, true);
  view.setUint32(16, 0x4e4f534a, true);

  glb.set(rawJsonBytes, 20);
  // Pad remaining JSON chunk bytes with ASCII space (0x20) per glTF 2.0 spec
  for (let i = 20 + rawJsonBytes.length; i < totalLength; i += 1) {
    glb[i] = 0x20;
  }

  return glb;
}

function selectProvider(options: AnalyzeCityOptions): CityAnalysisProvider {
  if (options.provider) {
    return options.provider;
  }
  const visionKey = resolveVisionApiKey(options.visionApiKey);
  if (visionKey) {
    return createGeminiVisionProvider({ apiKey: visionKey });
  }
  return defaultCityAnalysisProvider;
}

export async function analyzeCityImage(options: AnalyzeCityOptions): Promise<AnalyzeCityResult> {
  const provider = selectProvider(options);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let rawCandidate: unknown;
  try {
    rawCandidate = await provider.analyze(
      {
        imageName: options.imageName,
        imageBytes: options.imageBytes,
        cityName: options.cityName,
        country: options.country,
      },
      controller.signal,
    );
  } catch (error) {
    clearTimeout(timer);
    if (timedOut) {
      return {
        ok: false,
        error: {
          code: 'GENERATION_TIMEOUT',
          status: 504,
          message: 'City generation timed out before completing.',
        },
      };
    }

    const message = error instanceof Error ? error.message : 'City analysis provider failed.';
    return {
      ok: false,
      error: {
        code: 'PROVIDER_ERROR',
        status: 502,
        message,
      },
    };
  }
  clearTimeout(timer);

  const candidateCity = isAnalysisEnvelope(rawCandidate) ? rawCandidate.city : rawCandidate;
  const poiMarkers = isAnalysisEnvelope(rawCandidate) ? rawCandidate.poiMarkers : {};
  const analysisMode = isAnalysisEnvelope(rawCandidate) ? rawCandidate.analysisMode : 'fallback';

  const validated = citySchema.safeParse(candidateCity);
  if (!validated.success) {
    return {
      ok: false,
      error: {
        code: 'GENERATED_SCHEMA_INVALID',
        status: 422,
        message: 'Generated city data failed schema validation and was not saved.',
        details: validated.error.issues.map((issue) => ({
          path: issue.path.join('.') || '(root)',
          message: issue.message,
        })),
      },
    };
  }

  return {
    ok: true,
    data: {
      city: validated.data,
      poiMarkers,
      analysisMode,
    },
  };
}

function buildCityFromCuratedLandmarks(
  options: GenerateCityOptions,
  landmarks: Landmark[],
): City {
  const rawName = options.cityName?.trim() || options.imageName;
  const id = slugifyIdentifier(rawName, 'custom-city');
  const displayName = options.cityName?.trim() || toTitleCase(id);
  const country = options.country?.trim() || 'Unknown';
  const description =
    options.description?.trim() ||
    `Explore ${displayName} from above in a generated 3D virtual city tour.`;

  const triviaList = Array.isArray(options.loadingTrivia)
    ? options.loadingTrivia.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0,
      )
    : [];

  return {
    id,
    name: displayName,
    country,
    description,
    thumbnailUrl: `/images/cities/${id}-thumb.webp`,
    model: {
      url: `/models/${id}-compressed.glb`,
      fileSizeMB: 0.1,
      dracoCompressed: false,
    },
    droneConfig: {
      spawnPosition: [0, 45, 80],
      lookAt: [0, 10, 0],
      moveSpeed: 25,
      bounds: { ...DEFAULT_DRONE_BOUNDS },
    },
    loadingTrivia:
      triviaList.length > 0
        ? triviaList
        : [`Welcome to ${displayName}! Look around for highlighted landmarks as you fly.`],
    landmarks,
  };
}

export async function generateAndSaveCity(
  options: GenerateCityOptions,
): Promise<GenerateCityResult> {
  const citiesDir = options.citiesDir ?? DEFAULT_CITIES_DIR;
  const modelsDir = options.modelsDir ?? DEFAULT_MODELS_DIR;

  let city: City;
  let poiMarkers: Record<string, PoiImageCoordinates> = {};
  let analysisMode: 'vision-ai' | 'fallback' = 'fallback';

  if (options.curatedLandmarks !== undefined) {
    const parsedLandmarks = landmarkSchema.array().safeParse(options.curatedLandmarks);
    if (!parsedLandmarks.success) {
      return {
        ok: false,
        error: {
          code: 'GENERATED_SCHEMA_INVALID',
          status: 422,
          message: 'Curated landmark datapoints failed schema validation and were not saved.',
          details: parsedLandmarks.error.issues.map((issue) => ({
            path: ['landmarks', ...issue.path].join('.'),
            message: issue.message,
          })),
        },
      };
    }

    const candidateCity = buildCityFromCuratedLandmarks(options, parsedLandmarks.data);
    const validated = citySchema.safeParse(candidateCity);
    if (!validated.success) {
      return {
        ok: false,
        error: {
          code: 'GENERATED_SCHEMA_INVALID',
          status: 422,
          message: 'Generated city data failed schema validation and was not saved.',
          details: validated.error.issues.map((issue) => ({
            path: issue.path.join('.') || '(root)',
            message: issue.message,
          })),
        },
      };
    }
    city = validated.data;
  } else {
    const analysis = await analyzeCityImage(options);
    if (!analysis.ok) {
      return analysis;
    }
    city = analysis.data.city;
    poiMarkers = analysis.data.poiMarkers;
    analysisMode = analysis.data.analysisMode;
  }

  const glbBytes = buildMinimalGlb(
    city.id,
    city.landmarks.map((l) => l.meshName),
  );

  const modelFilePath = path.join(modelsDir, `${city.id}-compressed.glb`);
  const jsonFilePath = path.join(citiesDir, `${city.id}.json`);

  try {
    await fs.mkdir(modelsDir, { recursive: true });
    await fs.mkdir(citiesDir, { recursive: true });
    await fs.writeFile(modelFilePath, glbBytes);
    await fs.writeFile(jsonFilePath, `${JSON.stringify(city, null, 2)}\n`, 'utf-8');
  } catch {
    await fs.rm(modelFilePath, { force: true }).catch(() => undefined);
    return {
      ok: false,
      error: {
        code: 'PERSISTENCE_ERROR',
        status: 500,
        message: 'Failed to save generated city assets to disk.',
      },
    };
  }

  return {
    ok: true,
    data: {
      city,
      poiMarkers,
      analysisMode,
      modelPath: `/models/${city.id}-compressed.glb`,
      jsonPath: `/data/cities/${city.id}.json`,
    },
  };
}
