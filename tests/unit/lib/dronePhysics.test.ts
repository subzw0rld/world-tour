import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  MAX_DELTA_SECONDS,
  clampDeltaTime,
  createInitialDroneState,
  resetDroneState,
  sanitizeInputVector,
  stepDronePhysics,
  type DroneState,
} from '@/lib/dronePhysics';
import { applyDroneStateToCamera } from '@/components/scene/DroneCamera';
import type { DroneConfig } from '@/types/city';

const PARIS_DRONE_CONFIG: DroneConfig = {
  spawnPosition: [0, 45, 80],
  lookAt: [0, 10, 0],
  moveSpeed: 25,
  bounds: {
    minX: -150,
    maxX: 150,
    minZ: -150,
    maxZ: 150,
  },
};

describe('dronePhysics (Happy Path & BDD)', () => {
  it('initializes drone state at spawnPosition with zero velocity and tilt', () => {
    const state = createInitialDroneState(PARIS_DRONE_CONFIG);

    expect(state.position).toEqual([0, 45, 80]);
    expect(state.velocity).toEqual({ x: 0, z: 0 });
    expect(state.tilt).toEqual({ pitch: 0, roll: 0 });
    expect(state.headingDeg).toBe(0);
  });

  it('moves forward smoothly when joystick is pushed forward (0, 1) for 1 second', () => {
    let state = createInitialDroneState(PARIS_DRONE_CONFIG);
    const dt = 1 / 60;

    for (let i = 0; i < 60; i += 1) {
      state = stepDronePhysics(state, { x: 0, y: 1 }, PARIS_DRONE_CONFIG, dt);
    }

    expect(state.position[2]).toBeLessThan(80);
    expect(state.position[2]).toBeGreaterThanOrEqual(PARIS_DRONE_CONFIG.bounds.minZ);
    expect(state.position[0]).toBeCloseTo(0, 5);
    expect(state.position[1]).toBe(45);
    expect(state.velocity.z).toBeLessThan(0);
    expect(state.tilt.pitch).toBeLessThan(0);
  });

  it('moves right and banks slightly when joystick is pushed right (1, 0)', () => {
    let state = createInitialDroneState(PARIS_DRONE_CONFIG);

    for (let i = 0; i < 30; i += 1) {
      state = stepDronePhysics(state, { x: 1, y: 0 }, PARIS_DRONE_CONFIG, 1 / 60);
    }

    expect(state.position[0]).toBeGreaterThan(0);
    expect(state.velocity.x).toBeGreaterThan(0);
    expect(state.tilt.roll).toBeLessThan(0);
    expect(state.headingDeg).toBeCloseTo(90, 0);
  });

  it('smoothly decelerates (lerp damping) to a stop when input is released', () => {
    let state = createInitialDroneState(PARIS_DRONE_CONFIG);

    for (let i = 0; i < 30; i += 1) {
      state = stepDronePhysics(state, { x: 0, y: 1 }, PARIS_DRONE_CONFIG, 1 / 60);
    }
    const peakSpeed = Math.abs(state.velocity.z);
    expect(peakSpeed).toBeGreaterThan(5);

    for (let i = 0; i < 90; i += 1) {
      state = stepDronePhysics(state, { x: 0, y: 0 }, PARIS_DRONE_CONFIG, 1 / 60);
    }

    expect(Math.abs(state.velocity.z)).toBeLessThan(0.1);
    expect(Math.abs(state.tilt.pitch)).toBeLessThan(0.01);
  });

  it('resets drone cleanly back to spawnPosition with zeroed velocity', () => {
    const moved = stepDronePhysics(
      createInitialDroneState(PARIS_DRONE_CONFIG),
      { x: 1, y: 1 },
      PARIS_DRONE_CONFIG,
      0.05,
    );
    expect(moved.position[0]).not.toBe(0);

    const reset = resetDroneState(PARIS_DRONE_CONFIG);
    expect(reset.position).toEqual(PARIS_DRONE_CONFIG.spawnPosition);
    expect(reset.velocity).toEqual({ x: 0, z: 0 });
    expect(reset.tilt).toEqual({ pitch: 0, roll: 0 });
  });
});

describe('dronePhysics (Break & Harden)', () => {
  it('sanitizes NaN, Infinity, -Infinity, and out-of-range vectors safely', () => {
    expect(sanitizeInputVector({ x: Number.NaN, y: Number.POSITIVE_INFINITY })).toEqual({
      x: 0,
      y: 0,
    });
    expect(sanitizeInputVector({ x: Number.NEGATIVE_INFINITY, y: Number.NaN })).toEqual({
      x: 0,
      y: 0,
    });

    const extreme = sanitizeInputVector({ x: 999, y: -999 });
    const magnitude = Math.hypot(extreme.x, extreme.y);
    expect(magnitude).toBeCloseTo(1, 5);
    expect(extreme.x).toBeGreaterThan(0);
    expect(extreme.y).toBeLessThan(0);
  });

  it('clamps massive tab-switch delta-time spikes (dt = 5.0s) and negative/NaN dt', () => {
    expect(clampDeltaTime(5.0)).toBe(MAX_DELTA_SECONDS);
    expect(clampDeltaTime(-2)).toBe(0);
    expect(clampDeltaTime(Number.NaN)).toBe(0);
    expect(clampDeltaTime(Number.POSITIVE_INFINITY)).toBe(MAX_DELTA_SECONDS);

    const start = createInitialDroneState(PARIS_DRONE_CONFIG);
    const afterSpike = stepDronePhysics(start, { x: 0, y: 1 }, PARIS_DRONE_CONFIG, 5.0);
    const maxStepDisplacement = PARIS_DRONE_CONFIG.moveSpeed * MAX_DELTA_SECONDS;

    expect(Math.abs(afterSpike.position[2] - start.position[2])).toBeLessThanOrEqual(
      maxStepDisplacement + 0.001,
    );
    expect(Number.isFinite(afterSpike.position[2])).toBe(true);
  });

  it('clamps position cleanly during continuous wall-hammering against all 4 bounds', () => {
    const directions: Array<{ x: number; y: number }> = [
      { x: 0, y: 1 }, // -Z (minZ)
      { x: 0, y: -1 }, // +Z (maxZ)
      { x: -1, y: 0 }, // -X (minX)
      { x: 1, y: 0 }, // +X (maxX)
    ];

    for (const dir of directions) {
      let state = createInitialDroneState(PARIS_DRONE_CONFIG);
      for (let i = 0; i < 600; i += 1) {
        state = stepDronePhysics(state, dir, PARIS_DRONE_CONFIG, 0.05);
        expect(state.position[0]).toBeGreaterThanOrEqual(PARIS_DRONE_CONFIG.bounds.minX);
        expect(state.position[0]).toBeLessThanOrEqual(PARIS_DRONE_CONFIG.bounds.maxX);
        expect(state.position[2]).toBeGreaterThanOrEqual(PARIS_DRONE_CONFIG.bounds.minZ);
        expect(state.position[2]).toBeLessThanOrEqual(PARIS_DRONE_CONFIG.bounds.maxZ);
        expect(Number.isFinite(state.position[0])).toBe(true);
        expect(Number.isFinite(state.position[2])).toBe(true);
      }
    }
  });

  it('recovers without NaN corruption if current state or config contains non-finite values', () => {
    const corruptedState: DroneState = {
      position: [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
      velocity: { x: Number.NaN, z: Number.POSITIVE_INFINITY },
      tilt: { pitch: Number.NaN, roll: Number.NEGATIVE_INFINITY },
      headingDeg: Number.NaN,
    };

    const next = stepDronePhysics(corruptedState, { x: 0.5, y: 0.5 }, PARIS_DRONE_CONFIG, 0.016);
    expect(Number.isFinite(next.position[0])).toBe(true);
    expect(Number.isFinite(next.position[1])).toBe(true);
    expect(Number.isFinite(next.position[2])).toBe(true);
    expect(Number.isFinite(next.velocity.x)).toBe(true);
    expect(Number.isFinite(next.velocity.z)).toBe(true);
    expect(Number.isFinite(next.headingDeg)).toBe(true);
  });

  it('handles inverted bounds gracefully without producing NaN', () => {
    const invertedConfig: DroneConfig = {
      ...PARIS_DRONE_CONFIG,
      bounds: { minX: 100, maxX: -100, minZ: 100, maxZ: -100 },
    };

    const state = createInitialDroneState(invertedConfig);
    const next = stepDronePhysics(state, { x: 1, y: 1 }, invertedConfig, 0.05);
    expect(next.position[0]).toBeGreaterThanOrEqual(-100);
    expect(next.position[0]).toBeLessThanOrEqual(100);
    expect(next.position[2]).toBeGreaterThanOrEqual(-100);
    expect(next.position[2]).toBeLessThanOrEqual(100);
  });
});

describe('DroneCamera controller', () => {
  it('positions camera at drone state, applies lookAt offset, and adds banking tilt', () => {
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
    const state: DroneState = {
      position: [10, 45, 60],
      velocity: { x: 12, z: -15 },
      tilt: { pitch: -0.08, roll: -0.06 },
      headingDeg: 40,
    };

    applyDroneStateToCamera(camera, state, PARIS_DRONE_CONFIG);

    expect(camera.position.x).toBe(10);
    expect(camera.position.y).toBe(45);
    expect(camera.position.z).toBe(60);
    expect(Number.isFinite(camera.rotation.x)).toBe(true);
    expect(Number.isFinite(camera.rotation.y)).toBe(true);
    expect(Number.isFinite(camera.rotation.z)).toBe(true);
  });

  it('clamps camera yaw and pitch within maxYawRad and maxPitchRad to prevent exposing depth edges', () => {
    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 2400);
    const config: DroneConfig = {
      spawnPosition: [0, 0, 102],
      lookAt: [0, 0, 15],
      moveSpeed: 28,
      maxYawRad: 0.14,
      maxPitchRad: 0.1,
      bounds: { minX: -18, maxX: 18, minZ: 72, maxZ: 108 },
    };
    const extremeState: DroneState = {
      position: [18, 0, 72],
      velocity: { x: 28, z: -28 },
      tilt: { pitch: -0.5, roll: -0.5 },
      headingDeg: 45,
    };

    applyDroneStateToCamera(camera, extremeState, config);

    expect(Math.abs(camera.rotation.y)).toBeLessThanOrEqual(0.14001);
    expect(Math.abs(camera.rotation.x)).toBeLessThanOrEqual(0.10001);
  });
});
