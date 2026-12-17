import crypto from 'node:crypto';

export type PlannerAccessResult =
  | { allowed: true }
  | {
      allowed: false;
      status: 403 | 404;
      code: 'PLANNER_DISABLED' | 'PLANNER_UNAUTHORIZED';
      message: string;
    };

export function isPlannerEnabled(): boolean {
  return process.env.ENABLE_CITY_PLANNER === 'true';
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function checkPlannerApiAccess(headers: Headers): PlannerAccessResult {
  if (!isPlannerEnabled()) {
    return {
      allowed: false,
      status: 404,
      code: 'PLANNER_DISABLED',
      message: 'Not found.',
    };
  }

  const configuredSecret = process.env.CITY_PLANNER_SECRET?.trim();
  if (configuredSecret && configuredSecret.length > 0) {
    const provided = headers.get('x-planner-key') ?? '';
    if (!safeEqual(provided, configuredSecret)) {
      return {
        allowed: false,
        status: 403,
        code: 'PLANNER_UNAUTHORIZED',
        message: 'Forbidden.',
      };
    }
  }

  return { allowed: true };
}
