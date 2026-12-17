export const MAX_PLANNER_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export type AllowedImageMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

const ALLOWED_MIME_TYPES = new Set<string>(['image/png', 'image/jpeg', 'image/webp']);

export interface PlannerImageInput {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

export type ImageValidationErrorCode =
  | 'EMPTY_FILE'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'CORRUPTED_IMAGE';

export interface ImageValidationError {
  code: ImageValidationErrorCode;
  status: 400 | 413;
  message: string;
}

export type ImageValidationResult =
  | { ok: true; mimeType: AllowedImageMimeType }
  | { ok: false; error: ImageValidationError };

function hasPngSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function hasJpegSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function hasWebpSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

function matchesSignature(mimeType: AllowedImageMimeType, bytes: Uint8Array): boolean {
  switch (mimeType) {
    case 'image/png':
      return hasPngSignature(bytes);
    case 'image/jpeg':
      return hasJpegSignature(bytes);
    case 'image/webp':
      return hasWebpSignature(bytes);
  }
}

export function validatePlannerImage(input: PlannerImageInput): ImageValidationResult {
  if (input.bytes.byteLength === 0) {
    return {
      ok: false,
      error: {
        code: 'EMPTY_FILE',
        status: 400,
        message: 'Uploaded image file is empty.',
      },
    };
  }

  if (input.bytes.byteLength > MAX_PLANNER_IMAGE_BYTES) {
    return {
      ok: false,
      error: {
        code: 'FILE_TOO_LARGE',
        status: 413,
        message: `Image exceeds the maximum allowed size of ${MAX_PLANNER_IMAGE_BYTES / (1024 * 1024)} MB.`,
      },
    };
  }

  if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
    return {
      ok: false,
      error: {
        code: 'UNSUPPORTED_MEDIA_TYPE',
        status: 400,
        message: 'Unsupported file type. Upload a PNG, JPEG, or WebP image.',
      },
    };
  }

  const mimeType = input.mimeType as AllowedImageMimeType;
  if (!matchesSignature(mimeType, input.bytes)) {
    return {
      ok: false,
      error: {
        code: 'CORRUPTED_IMAGE',
        status: 400,
        message: 'Uploaded file header does not match a valid image binary.',
      },
    };
  }

  return { ok: true, mimeType };
}
