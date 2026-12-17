import * as THREE from 'three';
import type { DroneState } from '@/lib/dronePhysics';
import type { Landmark, Vec3 } from '@/types/city';

export interface ProjectedLandmarkMarker {
  landmark: Landmark;
  x: number;
  y: number;
}

export interface LandmarkCollidersHandle {
  group: THREE.Group;
  dispose: () => void;
}

const MARKER_VERTICAL_OFFSET = 6;
const VIEWPORT_PADDING_PX = 36;
const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export function createLandmarkColliders(landmarks: readonly Landmark[]): LandmarkCollidersHandle {
  const group = new THREE.Group();
  group.name = 'LandmarkColliders';

  const geometries: THREE.BufferGeometry[] = [];
  const material = new THREE.MeshBasicMaterial({
    visible: false,
    side: THREE.DoubleSide,
  });

  for (const landmark of landmarks) {
    const colliderRadius = landmark.colliderRadius ?? Math.min(landmark.triggerRadius, 12);
    const geometry = new THREE.SphereGeometry(colliderRadius, 16, 16);
    geometries.push(geometry);

    const sphere = new THREE.Mesh(geometry, material);
    sphere.name = landmark.meshName;
    sphere.visible = false;
    sphere.position.set(landmark.position[0], landmark.position[1], landmark.position[2]);
    sphere.userData = { landmarkId: landmark.id };
    group.add(sphere);
  }

  group.updateMatrixWorld(true);

  return {
    group,
    dispose: () => {
      for (const geometry of geometries) {
        geometry.dispose();
      }
      material.dispose();
    },
  };
}

export function resolveLandmarkWorldPosition(
  landmark: Landmark,
  cityModel: THREE.Object3D | null,
): THREE.Vector3 {
  if (cityModel) {
    const targetObj = cityModel.getObjectByName(landmark.meshName);
    if (targetObj) {
      const worldPos = new THREE.Vector3();
      targetObj.getWorldPosition(worldPos);
      if (
        Number.isFinite(worldPos.x) &&
        Number.isFinite(worldPos.y) &&
        Number.isFinite(worldPos.z)
      ) {
        return worldPos;
      }
    }
  }

  return new THREE.Vector3(landmark.position[0], landmark.position[1], landmark.position[2]);
}

export function projectLandmarksToScreen(
  landmarks: readonly Landmark[],
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number,
  cityModel: THREE.Object3D | null,
): ProjectedLandmarkMarker[] {
  if (
    landmarks.length === 0 ||
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0
  ) {
    return [];
  }

  const projected: ProjectedLandmarkMarker[] = [];

  for (const landmark of landmarks) {
    const worldPos = resolveLandmarkWorldPosition(landmark, cityModel);
    worldPos.y += MARKER_VERTICAL_OFFSET;

    const ndc = worldPos.project(camera);

    // Filter points behind the camera or outside NDC depth range
    if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y) || ndc.z < -1 || ndc.z > 1) {
      continue;
    }

    const screenX = ((ndc.x + 1) / 2) * viewportWidth;
    const screenY = ((-ndc.y + 1) / 2) * viewportHeight;

    if (
      screenX < -VIEWPORT_PADDING_PX ||
      screenX > viewportWidth + VIEWPORT_PADDING_PX ||
      screenY < -VIEWPORT_PADDING_PX ||
      screenY > viewportHeight + VIEWPORT_PADDING_PX
    ) {
      continue;
    }

    projected.push({
      landmark,
      x: Math.min(Math.max(screenX, VIEWPORT_PADDING_PX), viewportWidth - VIEWPORT_PADDING_PX),
      y: Math.min(Math.max(screenY, VIEWPORT_PADDING_PX), viewportHeight - VIEWPORT_PADDING_PX),
    });
  }

  return projected;
}

export function raycastLandmarkFromPointer(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  camera: THREE.Camera,
  targetRoot: THREE.Object3D | null,
  landmarks: readonly Landmark[],
): Landmark | null {
  if (!targetRoot || landmarks.length === 0 || rect.width <= 0 || rect.height <= 0) {
    return null;
  }

  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

  if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) {
    return null;
  }

  const idLookup = new Map<string, Landmark>();
  const meshLookup = new Map<string, Landmark>();
  for (const landmark of landmarks) {
    idLookup.set(landmark.id, landmark);
    meshLookup.set(landmark.meshName, landmark);
  }

  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);

  const intersections = raycaster.intersectObject(targetRoot, true);
  for (const hit of intersections) {
    let cursor: THREE.Object3D | null = hit.object;
    while (cursor) {
      const id = typeof cursor.userData?.landmarkId === 'string' ? cursor.userData.landmarkId : null;
      const matched = (id ? idLookup.get(id) : undefined) ?? meshLookup.get(cursor.name);
      if (matched) {
        return matched;
      }
      cursor = cursor.parent;
    }
  }

  return null;
}

export function raycastWorldCoordinatesFromPointer(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  camera: THREE.Camera,
  splatTarget: THREE.Object3D | null,
): Vec3 | null {
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }

  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

  if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) {
    return null;
  }

  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);

  let hitPoint: THREE.Vector3 | null = null;

  if (splatTarget) {
    splatTarget.updateMatrixWorld(true);
    const intersections = raycaster.intersectObject(splatTarget, true);
    if (intersections.length > 0 && intersections[0]) {
      hitPoint = intersections[0].point.clone();
    }
  }

  if (!hitPoint) {
    const planeHit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(GROUND_PLANE, planeHit)) {
      hitPoint = planeHit;
    }
  }

  if (!hitPoint) {
    return null;
  }

  return [
    Math.round(hitPoint.x * 100) / 100,
    Math.round(hitPoint.y * 100) / 100,
    Math.round(hitPoint.z * 100) / 100,
  ];
}

export function haltDroneState(state: DroneState): DroneState {
  return {
    position: [...state.position],
    velocity: { x: 0, z: 0 },
    tilt: { pitch: 0, roll: 0 },
    headingDeg: state.headingDeg,
  };
}
