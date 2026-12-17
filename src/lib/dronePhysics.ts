import type { DroneBounds, DroneConfig, Vec3 } from '@/types/city';

export interface InputVector2D {
  x: number;
  y: number;
}

export interface DroneState {
  position: Vec3;
  velocity: {
    x: number;
    z: number;
  };
  tilt: {
    pitch: number;
    roll: number;
  };
  headingDeg: number;
}

export const MAX_DELTA_SECONDS = 0.1;
const VELOCITY_DAMPING_RATE = 8;
const TILT_DAMPING_RATE = 10;
const MAX_TILT_RADIANS = 0.14;
const STOP_EPSILON = 0.001;

function safeFinite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function normalizeBounds(bounds: DroneBounds): DroneBounds {
  const minX = Math.min(safeFinite(bounds.minX, -150), safeFinite(bounds.maxX, 150));
  const maxX = Math.max(safeFinite(bounds.minX, -150), safeFinite(bounds.maxX, 150));
  const minZ = Math.min(safeFinite(bounds.minZ, -150), safeFinite(bounds.maxZ, 150));
  const maxZ = Math.max(safeFinite(bounds.minZ, -150), safeFinite(bounds.maxZ, 150));
  return { minX, maxX, minZ, maxZ };
}

export function clampDeltaTime(dtSeconds: number): number {
  if (Number.isNaN(dtSeconds) || dtSeconds <= 0) {
    return 0;
  }
  if (dtSeconds === Number.POSITIVE_INFINITY) {
    return MAX_DELTA_SECONDS;
  }
  return Math.min(dtSeconds, MAX_DELTA_SECONDS);
}

export function sanitizeInputVector(input: InputVector2D): InputVector2D {
  const x = safeFinite(input.x, 0);
  const y = safeFinite(input.y, 0);
  const magnitude = Math.hypot(x, y);

  if (magnitude === 0) {
    return { x: 0, y: 0 };
  }

  if (magnitude > 1) {
    return {
      x: x / magnitude,
      y: y / magnitude,
    };
  }

  return { x, y };
}

export function createInitialDroneState(config: DroneConfig): DroneState {
  const bounds = normalizeBounds(config.bounds);
  const spawnX = clamp(safeFinite(config.spawnPosition[0], 0), bounds.minX, bounds.maxX);
  const spawnY = safeFinite(config.spawnPosition[1], 45);
  const spawnZ = clamp(safeFinite(config.spawnPosition[2], 80), bounds.minZ, bounds.maxZ);

  return {
    position: [spawnX, spawnY, spawnZ],
    velocity: { x: 0, z: 0 },
    tilt: { pitch: 0, roll: 0 },
    headingDeg: 0,
  };
}

export function resetDroneState(config: DroneConfig): DroneState {
  return createInitialDroneState(config);
}

export function stepDronePhysics(
  current: DroneState,
  rawInput: InputVector2D,
  config: DroneConfig,
  rawDtSeconds: number,
): DroneState {
  const dt = clampDeltaTime(rawDtSeconds);
  const input = sanitizeInputVector(rawInput);
  const bounds = normalizeBounds(config.bounds);
  const moveSpeed = Math.max(0, safeFinite(config.moveSpeed, 25));

  const currentX = clamp(
    safeFinite(current.position[0], config.spawnPosition[0]),
    bounds.minX,
    bounds.maxX,
  );
  const currentY = safeFinite(current.position[1], config.spawnPosition[1]);
  const currentZ = clamp(
    safeFinite(current.position[2], config.spawnPosition[2]),
    bounds.minZ,
    bounds.maxZ,
  );
  const currentVx = safeFinite(current.velocity.x, 0);
  const currentVz = safeFinite(current.velocity.z, 0);
  const currentPitch = safeFinite(current.tilt.pitch, 0);
  const currentRoll = safeFinite(current.tilt.roll, 0);
  const currentHeading = safeFinite(current.headingDeg, 0);

  // Pushing forward (+y) moves toward -Z in Three.js world space
  const targetVx = input.x * moveSpeed;
  const targetVz = -input.y * moveSpeed;

  const velocityAlpha = 1 - Math.exp(-VELOCITY_DAMPING_RATE * dt);
  let nextVx = currentVx + (targetVx - currentVx) * velocityAlpha;
  let nextVz = currentVz + (targetVz - currentVz) * velocityAlpha;

  if (Math.abs(nextVx) < STOP_EPSILON && targetVx === 0) {
    nextVx = 0;
  }
  if (Math.abs(nextVz) < STOP_EPSILON && targetVz === 0) {
    nextVz = 0;
  }

  const unclampedX = currentX + nextVx * dt;
  const unclampedZ = currentZ + nextVz * dt;

  const nextX = clamp(unclampedX, bounds.minX, bounds.maxX);
  const nextZ = clamp(unclampedZ, bounds.minZ, bounds.maxZ);

  if (nextX !== unclampedX) {
    nextVx = 0;
  }
  if (nextZ !== unclampedZ) {
    nextVz = 0;
  }

  const speedDenominator = moveSpeed > 0 ? moveSpeed : 1;
  const targetPitch = (nextVz / speedDenominator) * MAX_TILT_RADIANS;
  const targetRoll = -(nextVx / speedDenominator) * MAX_TILT_RADIANS;
  const tiltAlpha = 1 - Math.exp(-TILT_DAMPING_RATE * dt);

  const nextPitch = currentPitch + (targetPitch - currentPitch) * tiltAlpha;
  const nextRoll = currentRoll + (targetRoll - currentRoll) * tiltAlpha;

  let nextHeading = currentHeading;
  if (Math.hypot(nextVx, nextVz) > 0.25) {
    // 0 deg = North (-Z), 90 deg = East (+X)
    const rad = Math.atan2(nextVx, -nextVz);
    nextHeading = ((rad * 180) / Math.PI + 360) % 360;
  }

  return {
    position: [nextX, currentY, nextZ],
    velocity: { x: nextVx, z: nextVz },
    tilt: { pitch: nextPitch, roll: nextRoll },
    headingDeg: nextHeading,
  };
}
