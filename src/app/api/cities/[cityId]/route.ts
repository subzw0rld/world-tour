import { type NextRequest, NextResponse } from 'next/server';
import { getCityById, type CityServiceErrorCode } from '@/lib/cities';

const STATUS_BY_ERROR_CODE: Record<CityServiceErrorCode, number> = {
  INVALID_CITY_ID: 400,
  CITY_NOT_FOUND: 404,
  INVALID_CITY_DATA: 422,
  STORAGE_ERROR: 503,
};

interface CityRouteContext {
  params: Promise<{ cityId: string }>;
}

export async function GET(
  _request: NextRequest,
  context: CityRouteContext,
): Promise<NextResponse> {
  const { cityId } = await context.params;
  const result = await getCityById(cityId);

  if (!result.ok) {
    const status = STATUS_BY_ERROR_CODE[result.error.code];
    return NextResponse.json(
      {
        error: result.error.message,
        code: result.error.code,
        ...(result.error.details ? { details: result.error.details } : {}),
      },
      { status },
    );
  }

  return NextResponse.json({ city: result.data }, { status: 200 });
}
