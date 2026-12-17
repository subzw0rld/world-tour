import { describe, expect, it } from 'vitest';
import {
  computeDistance3D,
  createThrottledProximityChecker,
  evaluateLandmarkProximity,
} from '@/lib/proximity';
import type { Landmark, Vec3 } from '@/types/city';

function makeLandmark(overrides: Partial<Landmark> & { id: string }): Landmark {
  return {
    id: overrides.id,
    name: overrides.name ?? `Landmark ${overrides.id}`,
    category: overrides.category ?? 'Monument',
    meshName: overrides.meshName ?? `Mesh_${overrides.id}`,
    position: overrides.position ?? [0, 0, 0],
    triggerRadius: overrides.triggerRadius ?? 50,
    shortSummary: overrides.shortSummary ?? 'Short summary.',
    detailedDescription: overrides.detailedDescription ?? 'Detailed description.',
    funFacts: overrides.funFacts ?? ['Fun fact 1'],
    yearBuilt: overrides.yearBuilt,
    imageUrl: overrides.imageUrl,
  };
}

describe('Proximity Detection Engine (Task 4.1)', () => {
  describe('computeDistance3D', () => {
    it('calculates exact 3D Euclidean distance between two points', () => {
      expect(computeDistance3D([0, 0, 0], [3, 4, 0])).toBe(5);
      expect(computeDistance3D([10, 20, 30], [10, 20, 30])).toBe(0);
      expect(computeDistance3D([-3, 0, -4], [0, 0, 0])).toBe(5);
    });

    it('returns Infinity when any coordinate is NaN or Infinity', () => {
      expect(computeDistance3D([Number.NaN, 0, 0], [0, 0, 0])).toBe(Number.POSITIVE_INFINITY);
      expect(computeDistance3D([0, 0, 0], [0, Number.POSITIVE_INFINITY, 0])).toBe(
        Number.POSITIVE_INFINITY,
      );
      expect(computeDistance3D([Number.NEGATIVE_INFINITY, 0, 0], [1, 2, 3])).toBe(
        Number.POSITIVE_INFINITY,
      );
    });
  });

  describe('evaluateLandmarkProximity', () => {
    it('activates landmarks within triggerRadius and ignores those outside', () => {
      const landmarks = [
        makeLandmark({ id: 'eiffel', position: [0, 35, 0], triggerRadius: 60 }),
        makeLandmark({ id: 'louvre', position: [120, 18, -80], triggerRadius: 55 }),
      ];

      const result = evaluateLandmarkProximity([0, 45, 40], landmarks);

      expect(result.activeLandmarkIds).toEqual(['eiffel']);
      expect(result.nearestLandmark?.id).toBe('eiffel');
      expect(result.distances.eiffel).toBeCloseTo(Math.hypot(0, 10, 40), 5);
    });

    it('handles empty landmark arrays without throwing', () => {
      const result = evaluateLandmarkProximity([0, 45, 80], []);
      expect(result.activeLandmarkIds).toEqual([]);
      expect(result.nearestLandmark).toBeNull();
      expect(result.distances).toEqual({});
    });

    it('ignores landmarks with zero, negative, or non-finite triggerRadius', () => {
      const landmarks = [
        makeLandmark({ id: 'zero', position: [0, 45, 80], triggerRadius: 0 }),
        makeLandmark({ id: 'neg', position: [0, 45, 80], triggerRadius: -25 }),
        makeLandmark({ id: 'nan', position: [0, 45, 80], triggerRadius: Number.NaN }),
        makeLandmark({ id: 'inf', position: [0, 45, 80], triggerRadius: Number.POSITIVE_INFINITY }),
      ];

      const result = evaluateLandmarkProximity([0, 45, 80], landmarks);
      expect(result.activeLandmarkIds).toEqual([]);
      expect(result.nearestLandmark).toBeNull();
    });

    it('handles overlapping landmark radii deterministically sorted by distance then id', () => {
      const landmarks = [
        makeLandmark({ id: 'b-tower', position: [10, 0, 0], triggerRadius: 50 }),
        makeLandmark({ id: 'a-arch', position: [-10, 0, 0], triggerRadius: 50 }),
        makeLandmark({ id: 'c-museum', position: [5, 0, 0], triggerRadius: 50 }),
      ];

      const result = evaluateLandmarkProximity([0, 0, 0], landmarks);
      expect(result.activeLandmarkIds).toEqual(['c-museum', 'a-arch', 'b-tower']);
      expect(result.nearestLandmark?.id).toBe('c-museum');
    });

    it('applies hysteresis to prevent flickering at the triggerRadius boundary', () => {
      const landmark = makeLandmark({ id: 'eiffel', position: [0, 0, 0], triggerRadius: 50 });

      // Outside before entering (52 > 50) -> inactive
      const beforeEnter = evaluateLandmarkProximity([52, 0, 0], [landmark], new Set());
      expect(beforeEnter.activeLandmarkIds).toEqual([]);

      // Inside (49 <= 50) -> active
      const entered = evaluateLandmarkProximity([49, 0, 0], [landmark], new Set());
      expect(entered.activeLandmarkIds).toEqual(['eiffel']);

      // Slightly outside (52 <= 50 * 1.1 = 55) while previously active -> stays active (no flicker)
      const boundaryJitter = evaluateLandmarkProximity(
        [52, 0, 0],
        [landmark],
        new Set(['eiffel']),
      );
      expect(boundaryJitter.activeLandmarkIds).toEqual(['eiffel']);

      // Well outside (56 > 55) -> deactivates cleanly
      const exited = evaluateLandmarkProximity([56, 0, 0], [landmark], new Set(['eiffel']));
      expect(exited.activeLandmarkIds).toEqual([]);
    });

    it('safely returns empty results when drone position contains non-finite values', () => {
      const landmark = makeLandmark({ id: 'eiffel', position: [0, 0, 0], triggerRadius: 50 });
      const badPos: Vec3 = [Number.NaN, 45, 0];
      const result = evaluateLandmarkProximity(badPos, [landmark]);
      expect(result.activeLandmarkIds).toEqual([]);
      expect(result.nearestLandmark).toBeNull();
    });
  });

  describe('createThrottledProximityChecker', () => {
    it('throttles evaluations by intervalMs and preserves hysteresis state across ticks', () => {
      const landmark = makeLandmark({ id: 'eiffel', position: [0, 0, 0], triggerRadius: 50 });
      const checker = createThrottledProximityChecker(150, 0.1);

      // First call always runs
      const t0 = checker.check([45, 0, 0], [landmark], 1000);
      expect(t0?.activeLandmarkIds).toEqual(['eiffel']);

      // Within throttle window -> returns null (skipped)
      const t1 = checker.check([52, 0, 0], [landmark], 1080);
      expect(t1).toBeNull();

      // After throttle window -> evaluates with hysteresis (52 <= 55, stays active)
      const t2 = checker.check([52, 0, 0], [landmark], 1160);
      expect(t2?.activeLandmarkIds).toEqual(['eiffel']);

      // Beyond exit threshold -> deactivates
      const t3 = checker.check([60, 0, 0], [landmark], 1320);
      expect(t3?.activeLandmarkIds).toEqual([]);

      // Reset clears throttle and hysteresis state
      checker.reset();
      const t4 = checker.check([52, 0, 0], [landmark], 1330);
      expect(t4?.activeLandmarkIds).toEqual([]);
    });

    it('handles non-finite or backwards timestamps safely', () => {
      const landmark = makeLandmark({ id: 'eiffel', position: [0, 0, 0], triggerRadius: 50 });
      const checker = createThrottledProximityChecker(-10, -0.5);

      const first = checker.check([10, 0, 0], [landmark], 500);
      expect(first?.activeLandmarkIds).toEqual(['eiffel']);

      // Non-finite timestamp is ignored safely
      expect(checker.check([10, 0, 0], [landmark], Number.NaN)).toBeNull();

      // Backwards timestamp does not lock up the checker
      const backwards = checker.check([10, 0, 0], [landmark], 100);
      expect(backwards?.activeLandmarkIds).toEqual(['eiffel']);
    });
  });
});
