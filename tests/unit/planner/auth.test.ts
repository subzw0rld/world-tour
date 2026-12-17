import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkPlannerApiAccess, isPlannerEnabled } from '@/lib/planner/auth';

describe('planner auth gating (src/lib/planner/auth.ts)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.ENABLE_CITY_PLANNER;
    delete process.env.CITY_PLANNER_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('disables planner by default when ENABLE_CITY_PLANNER is unset or false', () => {
    expect(isPlannerEnabled()).toBe(false);
    process.env.ENABLE_CITY_PLANNER = 'false';
    expect(isPlannerEnabled()).toBe(false);
  });

  it('enables planner only when ENABLE_CITY_PLANNER is explicitly "true"', () => {
    process.env.ENABLE_CITY_PLANNER = 'true';
    expect(isPlannerEnabled()).toBe(true);
  });

  it('returns 404 when planner is disabled even if a header is sent', () => {
    const headers = new Headers({ 'x-planner-key': 'anything' });
    const result = checkPlannerApiAccess(headers);
    expect(result).toEqual({
      allowed: false,
      status: 404,
      code: 'PLANNER_DISABLED',
      message: 'Not found.',
    });
  });

  it('allows access when enabled and no secret is configured', () => {
    process.env.ENABLE_CITY_PLANNER = 'true';
    const result = checkPlannerApiAccess(new Headers());
    expect(result).toEqual({ allowed: true });
  });

  it('returns 403 when enabled with CITY_PLANNER_SECRET and header is missing or wrong', () => {
    process.env.ENABLE_CITY_PLANNER = 'true';
    process.env.CITY_PLANNER_SECRET = 'top-secret-key';

    const missing = checkPlannerApiAccess(new Headers());
    expect(missing.allowed).toBe(false);
    if (!missing.allowed) {
      expect(missing.status).toBe(403);
      expect(missing.code).toBe('PLANNER_UNAUTHORIZED');
    }

    const wrong = checkPlannerApiAccess(new Headers({ 'x-planner-key': 'wrong-key' }));
    expect(wrong.allowed).toBe(false);
    if (!wrong.allowed) {
      expect(wrong.status).toBe(403);
      expect(wrong.code).toBe('PLANNER_UNAUTHORIZED');
    }
  });

  it('allows access when enabled and x-planner-key matches CITY_PLANNER_SECRET', () => {
    process.env.ENABLE_CITY_PLANNER = 'true';
    process.env.CITY_PLANNER_SECRET = 'top-secret-key';

    const result = checkPlannerApiAccess(new Headers({ 'x-planner-key': 'top-secret-key' }));
    expect(result).toEqual({ allowed: true });
  });
});
