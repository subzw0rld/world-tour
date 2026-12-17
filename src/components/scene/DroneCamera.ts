import * as THREE from 'three';
import type { DroneState } from '@/lib/dronePhysics';
import type { DroneConfig } from '@/types/city';

export const DEFAULT_MAX_YAW_RAD = 0.14;
export const DEFAULT_MAX_PITCH_RAD = 0.1;
const PARALLAX_CONVERGENCE = 0.45;
const MAX_ROLL_RAD = 0.08;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function normalizeAngleDelta(angle: number, reference: number): number {
  let delta = angle - reference;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function computeLookEulerYXZ(
  fromX: number,
  fromY: number,
  fromZ: number,
  toX: number,
  toY: number,
  toZ: number,
): THREE.Euler {
  const mat = new THREE.Matrix4().lookAt(
    new THREE.Vector3(fromX, fromY, fromZ),
    new THREE.Vector3(toX, toY, toZ),
    new THREE.Vector3(0, 1, 0),
  );
  return new THREE.Euler().setFromRotationMatrix(mat, 'YXZ');
}

export function applyDroneStateToCamera(
  camera: THREE.PerspectiveCamera,
  state: DroneState,
  config: DroneConfig,
): void {
  const [x, y, z] = state.position;
  camera.position.set(x, y, z);

  const [spawnX, spawnY, spawnZ] = config.spawnPosition;
  const [lookX, lookY, lookZ] = config.lookAt;

  // Base front-aerial orientation at spawn
  const baseEuler = computeLookEulerYXZ(spawnX, spawnY, spawnZ, lookX, lookY, lookZ);

  // Blend parallel look with subtle inward convergence toward lookAt for smooth 2.5D parallax
  const parallelTargetX = x + (lookX - spawnX);
  const parallelTargetY = y + (lookY - spawnY);
  const parallelTargetZ = z + (lookZ - spawnZ);

  const targetX = parallelTargetX + (lookX - parallelTargetX) * PARALLAX_CONVERGENCE;
  const targetY = parallelTargetY + (lookY - parallelTargetY) * PARALLAX_CONVERGENCE;
  const targetZ = parallelTargetZ + (lookZ - parallelTargetZ) * PARALLAX_CONVERGENCE;

  const desiredEuler = computeLookEulerYXZ(x, y, z, targetX, targetY, targetZ);

  const maxYawRad =
    typeof config.maxYawRad === 'number' && Number.isFinite(config.maxYawRad)
      ? Math.max(0, config.maxYawRad)
      : DEFAULT_MAX_YAW_RAD;
  const maxPitchRad =
    typeof config.maxPitchRad === 'number' && Number.isFinite(config.maxPitchRad)
      ? Math.max(0, config.maxPitchRad)
      : DEFAULT_MAX_PITCH_RAD;

  const rawYawDelta = normalizeAngleDelta(desiredEuler.y, baseEuler.y);
  const rawPitchDelta =
    normalizeAngleDelta(desiredEuler.x, baseEuler.x) + state.tilt.pitch * 0.5;

  const clampedYaw = baseEuler.y + clamp(rawYawDelta, -maxYawRad, maxYawRad);
  const clampedPitch = baseEuler.x + clamp(rawPitchDelta, -maxPitchRad, maxPitchRad);
  const clampedRoll = clamp(state.tilt.roll * 0.5, -MAX_ROLL_RAD, MAX_ROLL_RAD);

  camera.rotation.order = 'YXZ';
  camera.rotation.set(clampedPitch, clampedYaw, clampedRoll, 'YXZ');
}
