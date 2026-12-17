import { type NextRequest, NextResponse } from 'next/server';
import { checkPlannerApiAccess } from '@/lib/planner/auth';
import { analyzeCityImage, generateAndSaveCity } from '@/lib/planner/generator';
import { validatePlannerImage } from '@/lib/planner/imageValidation';

function parseOptionalJsonField(
  entry: FormDataEntryValue | null,
  fieldName: string,
): { ok: true; value: unknown } | { ok: false; message: string } {
  if (entry === null || typeof entry !== 'string' || entry.trim().length === 0) {
    return { ok: true, value: undefined };
  }
  try {
    return { ok: true, value: JSON.parse(entry) as unknown };
  } catch {
    return { ok: false, message: `Invalid JSON in "${fieldName}" field.` };
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const access = checkPlannerApiAccess(request.headers);
  if (!access.allowed) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'Expected multipart/form-data payload.', code: 'INVALID_FORM_DATA' },
      { status: 400 },
    );
  }

  const imageEntry = formData.get('image');
  if (!(imageEntry instanceof File)) {
    return NextResponse.json(
      { error: 'Missing required "image" file field.', code: 'MISSING_IMAGE' },
      { status: 400 },
    );
  }

  const bytes = new Uint8Array(await imageEntry.arrayBuffer());
  const validation = validatePlannerImage({
    name: imageEntry.name,
    mimeType: imageEntry.type,
    bytes,
  });

  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error.message, code: validation.error.code },
      { status: validation.error.status },
    );
  }

  const cityNameEntry = formData.get('cityName');
  const countryEntry = formData.get('country');
  const descriptionEntry = formData.get('description');
  const modeEntry = formData.get('mode');
  const visionApiKey = request.headers.get('x-vision-api-key') ?? undefined;

  const cityName = typeof cityNameEntry === 'string' ? cityNameEntry : undefined;
  const country = typeof countryEntry === 'string' ? countryEntry : undefined;
  const description = typeof descriptionEntry === 'string' ? descriptionEntry : undefined;
  const mode = typeof modeEntry === 'string' ? modeEntry.trim().toLowerCase() : 'save';

  if (mode === 'analyze') {
    const analysis = await analyzeCityImage({
      imageName: imageEntry.name,
      imageBytes: bytes,
      cityName,
      country,
      visionApiKey,
    });

    if (!analysis.ok) {
      return NextResponse.json(
        {
          error: analysis.error.message,
          code: analysis.error.code,
          ...(analysis.error.details ? { details: analysis.error.details } : {}),
        },
        { status: analysis.error.status },
      );
    }

    return NextResponse.json(analysis.data, { status: 200 });
  }

  const landmarksParsed = parseOptionalJsonField(formData.get('landmarks'), 'landmarks');
  if (!landmarksParsed.ok) {
    return NextResponse.json(
      { error: landmarksParsed.message, code: 'INVALID_LANDMARKS_JSON' },
      { status: 400 },
    );
  }

  const triviaParsed = parseOptionalJsonField(formData.get('loadingTrivia'), 'loadingTrivia');
  if (!triviaParsed.ok) {
    return NextResponse.json(
      { error: triviaParsed.message, code: 'INVALID_TRIVIA_JSON' },
      { status: 400 },
    );
  }

  const result = await generateAndSaveCity({
    imageName: imageEntry.name,
    imageBytes: bytes,
    cityName,
    country,
    description,
    curatedLandmarks: landmarksParsed.value,
    loadingTrivia: triviaParsed.value,
    visionApiKey,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error.message,
        code: result.error.code,
        ...(result.error.details ? { details: result.error.details } : {}),
      },
      { status: result.error.status },
    );
  }

  return NextResponse.json(result.data, { status: 201 });
}
