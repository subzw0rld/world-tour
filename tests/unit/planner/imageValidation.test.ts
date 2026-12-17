import { describe, expect, it } from 'vitest';
import {
  MAX_PLANNER_IMAGE_BYTES,
  validatePlannerImage,
} from '@/lib/planner/imageValidation';

const PNG_HEADER = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_HEADER = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const WEBP_HEADER = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

describe('validatePlannerImage (src/lib/planner/imageValidation.ts)', () => {
  it('accepts valid PNG, JPEG, and WebP buffers with matching MIME types', () => {
    expect(
      validatePlannerImage({
        name: 'skyline.png',
        mimeType: 'image/png',
        bytes: PNG_HEADER,
      }).ok,
    ).toBe(true);

    expect(
      validatePlannerImage({
        name: 'aerial.jpg',
        mimeType: 'image/jpeg',
        bytes: JPEG_HEADER,
      }).ok,
    ).toBe(true);

    expect(
      validatePlannerImage({
        name: 'map.webp',
        mimeType: 'image/webp',
        bytes: WEBP_HEADER,
      }).ok,
    ).toBe(true);
  });

  it('rejects empty uploads', () => {
    const result = validatePlannerImage({
      name: 'empty.png',
      mimeType: 'image/png',
      bytes: new Uint8Array(0),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('EMPTY_FILE');
      expect(result.error.status).toBe(400);
    }
  });

  it('rejects oversized payloads (> MAX_PLANNER_IMAGE_BYTES)', () => {
    const oversized = new Uint8Array(MAX_PLANNER_IMAGE_BYTES + 1);
    oversized.set(PNG_HEADER, 0);

    const result = validatePlannerImage({
      name: 'huge.png',
      mimeType: 'image/png',
      bytes: oversized,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('FILE_TOO_LARGE');
      expect(result.error.status).toBe(413);
    }
  });

  it('rejects unsupported MIME types (e.g., text/plain, application/pdf, image/svg+xml)', () => {
    for (const mimeType of ['text/plain', 'application/pdf', 'image/svg+xml', '']) {
      const result = validatePlannerImage({
        name: 'not-image.txt',
        mimeType,
        bytes: PNG_HEADER,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
        expect(result.error.status).toBe(400);
      }
    }
  });

  it('rejects corrupted or spoofed binary headers claiming to be an image', () => {
    const fakePng = new TextEncoder().encode('<!DOCTYPE html><script>alert(1)</script>');
    const result = validatePlannerImage({
      name: 'spoof.png',
      mimeType: 'image/png',
      bytes: fakePng,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('CORRUPTED_IMAGE');
      expect(result.error.status).toBe(400);
    }

    const truncatedWebp = Uint8Array.from([0x52, 0x49, 0x46, 0x46]);
    const webpResult = validatePlannerImage({
      name: 'bad.webp',
      mimeType: 'image/webp',
      bytes: truncatedWebp,
    });
    expect(webpResult.ok).toBe(false);
    if (!webpResult.ok) {
      expect(webpResult.error.code).toBe('CORRUPTED_IMAGE');
    }
  });
});
