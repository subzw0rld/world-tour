import { NextResponse } from 'next/server';
import { getAllCities } from '@/lib/cities';

export async function GET(): Promise<NextResponse> {
  const result = await getAllCities();

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error.message,
        code: result.error.code,
      },
      { status: 503 },
    );
  }

  return NextResponse.json({ cities: result.data }, { status: 200 });
}
