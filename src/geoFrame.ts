import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';

const ENU_TO_YUP_ROTATION = new THREE.Matrix4().makeRotationX(Math.PI / 2);

/**
 * Builds the ECEF -> Local Y-Up transform matrix anchored at (latDeg, lonDeg, altMeters).
 * Uses WGS84_ELLIPSOID.getEastNorthUpFrame so:
 *   +X = East, +Y = Up, -Z = North, and origin (0, 0, 0) sits at the anchor point.
 */
export function buildEcefToLocalYUpMatrix(
  latDeg: number,
  lonDeg: number,
  altMeters: number,
  target = new THREE.Matrix4(),
): THREE.Matrix4 {
  const latRad = THREE.MathUtils.degToRad(latDeg);
  const lonRad = THREE.MathUtils.degToRad(lonDeg);

  // Local ENU frame in ECEF: +X = East, +Y = North, +Z = Up
  const enuFrame = new THREE.Matrix4();
  WGS84_ELLIPSOID.getEastNorthUpFrame(latRad, lonRad, altMeters, enuFrame);

  // Convert local frame to Three.js Y-Up: +X = East, +Y = Up, -Z = North
  const localYUpToEcef = enuFrame.multiply(ENU_TO_YUP_ROTATION);

  // Invert to map ECEF coordinates into local Y-Up space without jitter
  return target.copy(localYUpToEcef).invert();
}

/**
 * Applies the exact ECEF -> Local ENU Y-Up transform directly to a tiles group.
 */
export function applyLocalENUReorientation(
  group: THREE.Object3D,
  latDeg: number,
  lonDeg: number,
  altMeters: number,
): THREE.Matrix4 {
  const ecefToLocal = buildEcefToLocalYUpMatrix(latDeg, lonDeg, altMeters);
  ecefToLocal.decompose(group.position, group.quaternion, group.scale);
  group.updateMatrixWorld(true);
  return ecefToLocal;
}

/**
 * Converts a WGS84 (latDeg, lonDeg, altMeters) point into local ENU Y-Up meters
 * using a city's ECEF -> Local transform matrix.
 */
export function geoToLocalYUp(
  latDeg: number,
  lonDeg: number,
  altMeters: number,
  ecefToLocalMatrix: THREE.Matrix4,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  const latRad = THREE.MathUtils.degToRad(latDeg);
  const lonRad = THREE.MathUtils.degToRad(lonDeg);
  WGS84_ELLIPSOID.getCartographicToPosition(latRad, lonRad, altMeters, target);
  return target.applyMatrix4(ecefToLocalMatrix);
}
