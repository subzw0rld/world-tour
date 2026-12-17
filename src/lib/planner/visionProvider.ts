import type { City, DroneBounds, Landmark, Vec3 } from '@/lib/schemas/city';
import type { CityAnalysisInput, CityAnalysisProvider } from '@/lib/planner/generator';

export interface PoiImageCoordinates {
  x: number;
  y: number;
}

export interface CityAnalysisOutput {
  city: City;
  poiMarkers: Record<string, PoiImageCoordinates>;
  analysisMode: 'vision-ai' | 'fallback';
}

export const DEFAULT_DRONE_BOUNDS: DroneBounds = {
  minX: -150,
  maxX: 150,
  minZ: -150,
  maxZ: 150,
};

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export function slugifyIdentifier(raw: string, fallback = 'item'): string {
  const base = raw
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base.length > 0 ? base.slice(0, 48) : fallback;
}

export function toMeshName(name: string, index: number): string {
  const pascal = name
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return `Landmark_${pascal || `Poi${index + 1}`}`;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Projects normalized image coordinates (x, y in [0, 1]) into 3D drone world bounds.
 */
export function imageCoordsToWorldPosition(
  x: number,
  y: number,
  elevation = 25,
  bounds: DroneBounds = DEFAULT_DRONE_BOUNDS,
): Vec3 {
  const nx = clamp01(x);
  const ny = clamp01(y);
  const marginX = (bounds.maxX - bounds.minX) * 0.1;
  const marginZ = (bounds.maxZ - bounds.minZ) * 0.1;
  const usableMinX = bounds.minX + marginX;
  const usableMaxX = bounds.maxX - marginX;
  const usableMinZ = bounds.minZ + marginZ;
  const usableMaxZ = bounds.maxZ - marginZ;

  const worldX = round1(usableMinX + nx * (usableMaxX - usableMinX));
  const worldZ = round1(usableMinZ + ny * (usableMaxZ - usableMinZ));
  const safeElevation = Number.isFinite(elevation)
    ? round1(Math.min(120, Math.max(5, elevation)))
    : 25;

  return [worldX, safeElevation, worldZ];
}

export function detectImageMimeType(bytes: Uint8Array): string {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

interface RawVisionLandmark {
  name?: unknown;
  category?: unknown;
  imageX?: unknown;
  imageY?: unknown;
  estimatedHeightMeters?: unknown;
  triggerRadius?: unknown;
  shortSummary?: unknown;
  detailedDescription?: unknown;
  funFacts?: unknown;
  yearBuilt?: unknown;
}

interface RawVisionPayload {
  cityName?: unknown;
  country?: unknown;
  description?: unknown;
  loadingTrivia?: unknown;
  landmarks?: unknown;
}

function buildVisionPrompt(cityNameHint?: string, countryHint?: string): string {
  const hints: string[] = [];
  if (cityNameHint?.trim()) hints.push(`City hint: ${cityNameHint.trim()}`);
  if (countryHint?.trim()) hints.push(`Country hint: ${countryHint.trim()}`);
  const hintBlock = hints.length > 0 ? `\nUser-provided hints:\n${hints.join('\n')}\n` : '';

  return [
    'You are an urban geography and architecture expert for an educational 3D virtual city tour game for ages 8+.',
    'Analyze the uploaded city image and identify all prominent visible points of interest (skyscrapers, towers, monuments, bridges, historic buildings, waterfronts, museums, parks, plazas).',
    hintBlock,
    'Return ONLY valid JSON matching this exact shape:',
    '{',
    '  "cityName": "string",',
    '  "country": "string",',
    '  "description": "1-2 sentence kid-friendly overview of the city",',
    '  "loadingTrivia": ["fun fact 1", "fun fact 2"],',
    '  "landmarks": [',
    '    {',
    '      "name": "Landmark Name",',
    '      "category": "Tower | Skyscraper | Monument | Museum | Historic | Waterfront | Bridge | Park | Architecture | Landmark",',
    '      "imageX": 0.5,',
    '      "imageY": 0.4,',
    '      "estimatedHeightMeters": 120,',
    '      "triggerRadius": 55,',
    '      "shortSummary": "1 concise sentence for ages 8+",',
    '      "detailedDescription": "2-3 engaging educational sentences",',
    '      "funFacts": ["fact 1", "fact 2"],',
    '      "yearBuilt": 1994',
    '    }',
    '  ]',
    '}',
    'Rules:',
    '- Identify 4 to 10 real, distinct visible POIs from the image whenever possible.',
    '- imageX is normalized horizontal position from 0.0 (left edge) to 1.0 (right edge).',
    '- imageY is normalized vertical position from 0.0 (top edge) to 1.0 (bottom edge).',
    '- yearBuilt should be an integer year if known, or omitted if unknown.',
    '- Keep all text accurate, engaging, and suitable for ages 8+.',
  ].join('\n');
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match?.[1] ? match[1].trim() : trimmed;
}

export function normalizeVisionPayload(
  raw: RawVisionPayload,
  input: CityAnalysisInput,
): CityAnalysisOutput {
  const resolvedName =
    input.cityName?.trim() ||
    (typeof raw.cityName === 'string' && raw.cityName.trim()) ||
    input.imageName.replace(/\.[^.]+$/, '');
  const id = slugifyIdentifier(resolvedName, 'custom-city');
  const displayName = resolvedName || id;
  const country =
    input.country?.trim() ||
    (typeof raw.country === 'string' && raw.country.trim()) ||
    'Unknown';
  const description =
    typeof raw.description === 'string' && raw.description.trim()
      ? raw.description.trim()
      : `Explore ${displayName} from above in a 3D virtual city tour.`;

  const loadingTrivia = Array.isArray(raw.loadingTrivia)
    ? raw.loadingTrivia
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : [];

  const rawLandmarks = Array.isArray(raw.landmarks) ? (raw.landmarks as RawVisionLandmark[]) : [];
  const usedIds = new Set<string>();
  const usedMeshes = new Set<string>();
  const poiMarkers: Record<string, PoiImageCoordinates> = {};
  const landmarks: Landmark[] = [];

  for (let i = 0; i < rawLandmarks.length; i += 1) {
    const item = rawLandmarks[i];
    if (!item) continue;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) continue;

    let landmarkId = slugifyIdentifier(name, `poi-${i + 1}`);
    if (usedIds.has(landmarkId)) {
      landmarkId = `${landmarkId}-${i + 1}`;
    }
    usedIds.add(landmarkId);

    let meshName = toMeshName(name, i);
    if (usedMeshes.has(meshName)) {
      meshName = `${meshName}${i + 1}`;
    }
    usedMeshes.add(meshName);

    const imageX = typeof item.imageX === 'number' ? clamp01(item.imageX) : 0.5;
    const imageY = typeof item.imageY === 'number' ? clamp01(item.imageY) : 0.5;
    poiMarkers[landmarkId] = { x: round1(imageX * 100) / 100, y: round1(imageY * 100) / 100 };

    const heightMeters =
      typeof item.estimatedHeightMeters === 'number' && Number.isFinite(item.estimatedHeightMeters)
        ? item.estimatedHeightMeters
        : 80;
    const elevation = Math.min(75, Math.max(12, round1(heightMeters / 8)));
    const position = imageCoordsToWorldPosition(imageX, imageY, elevation, DEFAULT_DRONE_BOUNDS);

    const triggerRadius =
      typeof item.triggerRadius === 'number' && Number.isFinite(item.triggerRadius) && item.triggerRadius > 0
        ? round1(Math.min(90, Math.max(30, item.triggerRadius)))
        : 55;

    const category =
      typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'Landmark';
    const shortSummary =
      typeof item.shortSummary === 'string' && item.shortSummary.trim()
        ? item.shortSummary.trim()
        : `A notable ${category.toLowerCase()} identified in ${displayName}.`;
    const detailedDescription =
      typeof item.detailedDescription === 'string' && item.detailedDescription.trim()
        ? item.detailedDescription.trim()
        : `${name} is a prominent ${category.toLowerCase()} spotted in the ${displayName} skyline.`;
    const funFacts = Array.isArray(item.funFacts)
      ? item.funFacts
          .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
          .map((f) => f.trim())
      : [];

    const landmark: Landmark = {
      id: landmarkId,
      name,
      category,
      meshName,
      position,
      triggerRadius,
      shortSummary,
      detailedDescription,
      funFacts: funFacts.length > 0 ? funFacts : [`Spotted in the ${displayName} reference image.`],
      ...(typeof item.yearBuilt === 'number' && Number.isInteger(item.yearBuilt)
        ? { yearBuilt: item.yearBuilt }
        : {}),
    };

    landmarks.push(landmark);
  }

  const city: City = {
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
      loadingTrivia.length > 0
        ? loadingTrivia
        : [`Welcome to ${displayName}! Look around for highlighted landmarks as you fly.`],
    landmarks,
  };

  return {
    city,
    poiMarkers,
    analysisMode: 'vision-ai',
  };
}

export interface GeminiVisionProviderOptions {
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
}

export function createGeminiVisionProvider(
  options: GeminiVisionProviderOptions,
): CityAnalysisProvider {
  const model = options.model ?? process.env.GEMINI_VISION_MODEL ?? DEFAULT_GEMINI_MODEL;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  return {
    async analyze(input: CityAnalysisInput, signal: AbortSignal): Promise<CityAnalysisOutput> {
      const mimeType = detectImageMimeType(input.imageBytes);
      const base64Data = Buffer.from(input.imageBytes).toString('base64');
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(options.apiKey)}`;

      const response = await fetchFn(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: buildVisionPrompt(input.cityName, input.country) },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: base64Data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`Gemini Vision API returned HTTP ${response.status}.`);
      }

      const envelope = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string }>;
          };
        }>;
      };

      const rawText = envelope.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText || typeof rawText !== 'string') {
        throw new Error('Gemini Vision API returned an empty analysis payload.');
      }

      let parsed: RawVisionPayload;
      try {
        parsed = JSON.parse(stripJsonFences(rawText)) as RawVisionPayload;
      } catch {
        throw new Error('Gemini Vision API returned non-JSON analysis output.');
      }

      return normalizeVisionPayload(parsed, input);
    },
  };
}

export function resolveVisionApiKey(explicitKey?: string): string | undefined {
  const candidate =
    explicitKey?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim();
  return candidate && candidate.length > 0 ? candidate : undefined;
}
