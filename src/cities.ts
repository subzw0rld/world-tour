export interface LandmarkPreset {
  id: string;
  name: string;
  category: string;
  yearBuilt: number;
  heightMeters: number;
  lat: number;
  lon: number;
  altitude: number;
  orbitRadius: number;
  orbitAltitude: number;
  lookAtHeight: number;
  summary: string;
  funFacts: string[];
}

export interface CityPreset {
  id: string;
  name: string;
  country: string;
  featuredLandmarkId: string;
  lat: number;
  lon: number;
  altitude: number;
  tourDurationSec: number;
  cameraPath: [number, number, number][];
  lookAtPath: [number, number, number][];
  landmarks: LandmarkPreset[];
}

export interface CityManifestEntry {
  id: string;
  name: string;
  country: string;
  featuredLandmarkId: string;
  landmarkCount: number;
  file: string;
}

export interface CityManifest {
  count: number;
  cities: CityManifestEntry[];
}

const cityCache = new Map<string, CityPreset>();

export async function fetchCityManifest(): Promise<CityManifest> {
  const res = await fetch('/data/cities/index.json');
  if (!res.ok) {
    throw new Error(`Failed to load city manifest (${res.status})`);
  }
  return (await res.json()) as CityManifest;
}

export async function fetchCityData(
  entry: CityManifestEntry,
): Promise<CityPreset> {
  const cached = cityCache.get(entry.id);
  if (cached) return cached;

  const res = await fetch(entry.file);
  if (!res.ok) {
    throw new Error(`Failed to load city data for ${entry.name} (${res.status})`);
  }

  const data = (await res.json()) as CityPreset;
  cityCache.set(entry.id, data);
  return data;
}

export function getFeaturedLandmark(city: CityPreset): LandmarkPreset {
  return (
    city.landmarks.find((l) => l.id === city.featuredLandmarkId) ??
    city.landmarks[0]
  );
}
