import type { Landmark, Vec3 } from '@/types/city';

export interface ProximityResult {
  activeLandmarkIds: string[];
  activeLandmarks: Landmark[];
  nearestLandmark: Landmark | null;
  distances: Record<string, number>;
}

export interface ThrottledProximityChecker {
  check: (
    dronePosition: Vec3,
    landmarks: readonly Landmark[],
    timestampMs: number,
  ) => ProximityResult | null;
  reset: () => void;
}

export const DEFAULT_PROXIMITY_INTERVAL_MS = 150;
export const DEFAULT_HYSTERESIS_RATIO = 0.1;

function isValidVec3(v: Vec3): boolean {
  return Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
}

export function computeDistance3D(a: Vec3, b: Vec3): number {
  if (!isValidVec3(a) || !isValidVec3(b)) {
    return Number.POSITIVE_INFINITY;
  }

  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.hypot(dx, dy, dz);
}

export function evaluateLandmarkProximity(
  dronePosition: Vec3,
  landmarks: readonly Landmark[],
  previouslyActiveIds: ReadonlySet<string> = new Set(),
  hysteresisRatio: number = DEFAULT_HYSTERESIS_RATIO,
): ProximityResult {
  if (!landmarks || landmarks.length === 0 || !isValidVec3(dronePosition)) {
    return {
      activeLandmarkIds: [],
      activeLandmarks: [],
      nearestLandmark: null,
      distances: {},
    };
  }

  const safeHysteresis =
    Number.isFinite(hysteresisRatio) && hysteresisRatio > 0 ? hysteresisRatio : 0;

  const distances: Record<string, number> = {};
  const activeEntries: Array<{ landmark: Landmark; distance: number }> = [];

  for (const landmark of landmarks) {
    const radius = landmark.triggerRadius;
    if (!Number.isFinite(radius) || radius <= 0) {
      continue;
    }

    const distance = computeDistance3D(dronePosition, landmark.position);
    if (!Number.isFinite(distance)) {
      continue;
    }

    distances[landmark.id] = distance;

    const wasActive = previouslyActiveIds.has(landmark.id);
    const effectiveRadius = wasActive ? radius * (1 + safeHysteresis) : radius;

    if (distance <= effectiveRadius) {
      activeEntries.push({ landmark, distance });
    }
  }

  activeEntries.sort((a, b) => {
    if (a.distance !== b.distance) {
      return a.distance - b.distance;
    }
    return a.landmark.id.localeCompare(b.landmark.id);
  });

  const activeLandmarks = activeEntries.map((entry) => entry.landmark);
  const activeLandmarkIds = activeLandmarks.map((landmark) => landmark.id);

  return {
    activeLandmarkIds,
    activeLandmarks,
    nearestLandmark: activeLandmarks[0] ?? null,
    distances,
  };
}

export function createThrottledProximityChecker(
  intervalMs: number = DEFAULT_PROXIMITY_INTERVAL_MS,
  hysteresisRatio: number = DEFAULT_HYSTERESIS_RATIO,
): ThrottledProximityChecker {
  const safeIntervalMs = Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : 0;
  let lastCheckMs: number | null = null;
  let activeIds = new Set<string>();

  return {
    check(
      dronePosition: Vec3,
      landmarks: readonly Landmark[],
      timestampMs: number,
    ): ProximityResult | null {
      if (!Number.isFinite(timestampMs)) {
        return null;
      }

      if (
        lastCheckMs !== null &&
        timestampMs >= lastCheckMs &&
        timestampMs - lastCheckMs < safeIntervalMs
      ) {
        return null;
      }

      lastCheckMs = timestampMs;
      const result = evaluateLandmarkProximity(
        dronePosition,
        landmarks,
        activeIds,
        hysteresisRatio,
      );
      activeIds = new Set(result.activeLandmarkIds);
      return result;
    },
    reset() {
      lastCheckMs = null;
      activeIds = new Set<string>();
    },
  };
}
