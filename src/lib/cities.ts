import fs from 'node:fs/promises';
import path from 'node:path';
import {
  cityIdSchema,
  parseCityJson,
  toCitySummary,
  type City,
  type CitySummary,
  type CityValidationIssue,
} from '@/lib/schemas/city';

export type CityServiceErrorCode =
  | 'INVALID_CITY_ID'
  | 'CITY_NOT_FOUND'
  | 'INVALID_CITY_DATA'
  | 'STORAGE_ERROR';

export interface CityServiceError {
  code: CityServiceErrorCode;
  message: string;
  details?: CityValidationIssue[];
}

export type CityServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: CityServiceError };

const DEFAULT_CITIES_DIR = path.join(process.cwd(), 'data', 'cities');

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}

export async function getAllCities(
  citiesDir: string = DEFAULT_CITIES_DIR,
): Promise<CityServiceResult<CitySummary[]>> {
  let entries;
  try {
    entries = await fs.readdir(citiesDir, { withFileTypes: true });
  } catch {
    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message: 'Unable to read cities directory.',
      },
    };
  }

  const jsonFiles = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json'));
  const summaries: CitySummary[] = [];

  for (const file of jsonFiles) {
    const filePath = path.join(citiesDir, file.name);
    let raw: string;
    try {
      raw = await fs.readFile(filePath, 'utf-8');
    } catch {
      continue;
    }

    const parsed = parseCityJson(raw);
    if (parsed.ok) {
      summaries.push(toCitySummary(parsed.data));
    }
  }

  summaries.sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, data: summaries };
}

export async function getCityById(
  cityId: string,
  citiesDir: string = DEFAULT_CITIES_DIR,
): Promise<CityServiceResult<City>> {
  const idValidation = cityIdSchema.safeParse(cityId);
  if (!idValidation.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_CITY_ID',
        message: 'Invalid city identifier format.',
      },
    };
  }

  const resolvedDir = path.resolve(citiesDir);
  const filePath = path.resolve(resolvedDir, `${idValidation.data}.json`);
  if (!filePath.startsWith(`${resolvedDir}${path.sep}`)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_CITY_ID',
        message: 'Invalid city identifier path.',
      },
    };
  }

  let raw: string;
  try {
    raw = await fs.readFile(filePath, 'utf-8');
  } catch (error) {
    if (isNodeError(error) && error.code === 'ENOENT') {
      return {
        ok: false,
        error: {
          code: 'CITY_NOT_FOUND',
          message: `City "${idValidation.data}" was not found.`,
        },
      };
    }

    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message: `Unable to read data for city "${idValidation.data}".`,
      },
    };
  }

  const parsed = parseCityJson(raw);
  if (!parsed.ok) {
    return {
      ok: false,
      error: {
        code: 'INVALID_CITY_DATA',
        message: parsed.error.message,
        details: parsed.error.issues,
      },
    };
  }

  return { ok: true, data: parsed.data };
}
