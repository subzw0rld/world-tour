import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  createLandmarkColliders,
  haltDroneState,
  projectLandmarksToScreen,
  raycastLandmarkFromPointer,
  raycastWorldCoordinatesFromPointer,
  resolveLandmarkWorldPosition,
} from '@/lib/landmarkInteraction';
import { LandmarkMarkersOverlay } from '@/components/scene/LandmarkMarkersOverlay';
import type { DroneState } from '@/lib/dronePhysics';
import type { Landmark } from '@/types/city';

const EIFFEL: Landmark = {
  id: 'eiffel-tower',
  name: 'Eiffel Tower',
  category: 'Monument',
  meshName: 'Landmark_EiffelTower',
  position: [0, 35, 0],
  triggerRadius: 60,
  shortSummary: 'Iconic iron tower.',
  detailedDescription: 'Built in 1889.',
  funFacts: ['Grows in summer.'],
  yearBuilt: 1889,
};

const LOUVRE: Landmark = {
  id: 'louvre-museum',
  name: 'Louvre Museum',
  category: 'Museum',
  meshName: 'Landmark_Louvre',
  position: [5, 35, 0],
  triggerRadius: 60,
  shortSummary: 'World-famous museum.',
  detailedDescription: 'Houses the Mona Lisa.',
  funFacts: ['673 glass panes.'],
  yearBuilt: 1793,
};

describe('Landmark Interaction & Raycasting (Task 4.2)', () => {
  describe('resolveLandmarkWorldPosition', () => {
    it('uses the 3D mesh world position when the mesh exists in the model', () => {
      const root = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshBasicMaterial());
      mesh.name = 'Landmark_EiffelTower';
      mesh.position.set(12, 20, -8);
      root.add(mesh);
      root.updateMatrixWorld(true);

      const pos = resolveLandmarkWorldPosition(EIFFEL, root);
      expect(pos.x).toBeCloseTo(12, 4);
      expect(pos.y).toBeCloseTo(20, 4);
      expect(pos.z).toBeCloseTo(-8, 4);
    });

    it('falls back cleanly to landmark.position when the 3D mesh is missing from the .glb', () => {
      const root = new THREE.Group();
      const pos = resolveLandmarkWorldPosition(EIFFEL, root);
      expect(pos.toArray()).toEqual([0, 35, 0]);

      const posWithoutModel = resolveLandmarkWorldPosition(EIFFEL, null);
      expect(posWithoutModel.toArray()).toEqual([0, 35, 0]);
    });
  });

  describe('projectLandmarksToScreen', () => {
    it('projects in-front landmarks to valid screen coordinates and hides behind-camera landmarks', () => {
      const camera = new THREE.PerspectiveCamera(55, 800 / 600, 0.5, 1000);
      camera.position.set(0, 35, 80);
      camera.lookAt(0, 35, 0);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();

      const behindLandmark: Landmark = {
        ...LOUVRE,
        id: 'behind',
        position: [0, 35, 200],
      };

      const projected = projectLandmarksToScreen([EIFFEL, behindLandmark], camera, 800, 600, null);
      expect(projected).toHaveLength(1);
      const first = projected[0]!;
      expect(first.landmark.id).toBe('eiffel-tower');
      expect(first.x).toBeGreaterThan(0);
      expect(first.x).toBeLessThan(800);
      expect(first.y).toBeGreaterThan(0);
      expect(first.y).toBeLessThan(600);
    });

    it('returns empty array when viewport dimensions are invalid', () => {
      const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 1000);
      expect(projectLandmarksToScreen([EIFFEL], camera, 0, 600, null)).toEqual([]);
      expect(projectLandmarksToScreen([EIFFEL], camera, 800, -10, null)).toEqual([]);
    });
  });

  describe('raycastLandmarkFromPointer', () => {
    it('detects a landmark when clicking its 3D mesh or child mesh', () => {
      const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 1000);
      camera.position.set(0, 0, 50);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();

      const root = new THREE.Group();
      const landmarkGroup = new THREE.Group();
      landmarkGroup.name = 'Landmark_EiffelTower';
      const childMesh = new THREE.Mesh(
        new THREE.BoxGeometry(10, 10, 10),
        new THREE.MeshBasicMaterial(),
      );
      landmarkGroup.add(childMesh);
      root.add(landmarkGroup);
      root.updateMatrixWorld(true);

      const rect = { left: 0, top: 0, width: 400, height: 400 } as DOMRect;
      const hit = raycastLandmarkFromPointer(200, 200, rect, camera, root, [EIFFEL, LOUVRE]);
      expect(hit?.id).toBe('eiffel-tower');
    });

    it('returns null safely when model is null, rect is zero-sized, or mesh is missing', () => {
      const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 1000);
      const rect = { left: 0, top: 0, width: 400, height: 400 } as DOMRect;
      const emptyRect = { left: 0, top: 0, width: 0, height: 0 } as DOMRect;

      expect(raycastLandmarkFromPointer(200, 200, rect, camera, null, [EIFFEL])).toBeNull();
      expect(
        raycastLandmarkFromPointer(200, 200, emptyRect, camera, new THREE.Group(), [EIFFEL]),
      ).toBeNull();
      expect(
        raycastLandmarkFromPointer(200, 200, rect, camera, new THREE.Group(), [EIFFEL]),
      ).toBeNull();
    });
  });

  describe('createLandmarkColliders & raycastWorldCoordinatesFromPointer', () => {
    it('spawns invisible collider spheres at landmark position with triggerRadius that raycast cleanly', () => {
      const colliders = createLandmarkColliders([EIFFEL]);
      expect(colliders.group.children).toHaveLength(1);

      const sphere = colliders.group.children[0] as THREE.Mesh;
      expect(sphere.visible).toBe(false);
      expect(sphere.position.toArray()).toEqual([0, 35, 0]);
      expect(sphere.name).toBe('Landmark_EiffelTower');

      const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 1000);
      camera.position.set(0, 35, 120);
      camera.lookAt(0, 35, 0);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();

      const rect = { left: 0, top: 0, width: 400, height: 400 } as DOMRect;
      const hit = raycastLandmarkFromPointer(200, 200, rect, camera, colliders.group, [EIFFEL]);
      expect(hit?.id).toBe('eiffel-tower');

      colliders.dispose();
    });

    it('raycasts world coordinates against splat target or falls back to y=0 ground plane', () => {
      const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 1000);
      camera.position.set(0, 50, 50);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();

      const rect = { left: 0, top: 0, width: 400, height: 400 } as DOMRect;
      const groundCoords = raycastWorldCoordinatesFromPointer(200, 200, rect, camera, null);
      expect(groundCoords).toEqual([0, 0, 0]);
    });
  });

  describe('haltDroneState', () => {
    it('immediately zeroes velocity and tilt while preserving position and heading', () => {
      const flyingState: DroneState = {
        position: [12, 45, -30],
        velocity: { x: 25, z: -25 },
        tilt: { pitch: -0.14, roll: 0.14 },
        headingDeg: 45,
      };

      const halted = haltDroneState(flyingState);
      expect(halted.position).toEqual([12, 45, -30]);
      expect(halted.velocity).toEqual({ x: 0, z: 0 });
      expect(halted.tilt).toEqual({ pitch: 0, roll: 0 });
      expect(halted.headingDeg).toBe(45);
    });
  });

  describe('LandmarkMarkersOverlay', () => {
    it('renders floating markers and prevents duplicate clicks on overlapping landmarks when locked', () => {
      const onSelect = vi.fn();
      const markers = [
        { landmark: EIFFEL, x: 200, y: 150 },
        { landmark: LOUVRE, x: 205, y: 152 },
      ];

      const { rerender } = render(
        <LandmarkMarkersOverlay
          markers={markers}
          discoveredIds={new Set(['eiffel-tower'])}
          isSelectionLocked={false}
          onSelectLandmark={onSelect}
        />,
      );

      const eiffelBtn = screen.getByTestId('landmark-marker-eiffel-tower');
      const louvreBtn = screen.getByTestId('landmark-marker-louvre-museum');
      expect(eiffelBtn).toHaveTextContent('Eiffel Tower');
      expect(louvreBtn).toHaveTextContent('Louvre Museum');

      // Rapid double-clicks on two overlapping landmarks in the same tick
      fireEvent.click(eiffelBtn);
      fireEvent.click(louvreBtn);
      fireEvent.click(eiffelBtn);

      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onSelect).toHaveBeenCalledWith(EIFFEL);

      // While selection is locked (modal open), clicks are ignored
      rerender(
        <LandmarkMarkersOverlay
          markers={markers}
          discoveredIds={new Set(['eiffel-tower'])}
          isSelectionLocked={true}
          onSelectLandmark={onSelect}
        />,
      );

      fireEvent.click(louvreBtn);
      expect(onSelect).toHaveBeenCalledTimes(1);
    });
  });
});
