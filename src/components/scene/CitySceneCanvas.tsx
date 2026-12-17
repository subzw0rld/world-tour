'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import * as THREE from 'three';
import {
  createDepthProjectedCityMesh,
  type DepthProjectedMeshHandle,
} from '@/components/scene/DepthProjectedMesh';
import { applyDroneStateToCamera } from '@/components/scene/DroneCamera';
import { LandmarkMarkersOverlay } from '@/components/scene/LandmarkMarkersOverlay';
import {
  isLoadedDepthSceneAsset,
  type LoadedDepthSceneAsset,
} from '@/hooks/useAssetLoader';
import {
  createInitialDroneState,
  resetDroneState,
  stepDronePhysics,
  type DroneState,
  type InputVector2D,
} from '@/lib/dronePhysics';
import {
  createLandmarkColliders,
  haltDroneState,
  projectLandmarksToScreen,
  raycastLandmarkFromPointer,
  raycastWorldCoordinatesFromPointer,
  type ProjectedLandmarkMarker,
} from '@/lib/landmarkInteraction';
import { createThrottledProximityChecker } from '@/lib/proximity';
import type { City, Landmark } from '@/types/city';

export interface SceneRenderer {
  setPixelRatio: (value: number) => void;
  setSize: (width: number, height: number, updateStyle?: boolean) => void;
  render: (scene: THREE.Scene, camera: THREE.Camera) => void;
  dispose: () => void;
  domElement: HTMLCanvasElement;
  toneMapping?: THREE.ToneMapping;
  outputColorSpace?: string;
}

export interface CitySceneCanvasProps {
  city: City;
  cityModel: unknown;
  inputVectorRef: React.MutableRefObject<InputVector2D>;
  resetSignal: number;
  flightPaused?: boolean;
  selectedLandmarkId?: string | null;
  discoveredLandmarkIds?: ReadonlySet<string>;
  onSelectLandmark?: (landmark: Landmark) => void;
  onHeadingChange?: (headingDeg: number) => void;
  createRenderer?: (canvas: HTMLCanvasElement) => SceneRenderer;
  createDepthMesh?: (asset: LoadedDepthSceneAsset) => DepthProjectedMeshHandle;
  isWebGLSupported?: () => boolean;
}

export function getCappedDevicePixelRatio(rawDpr?: number): number {
  const value =
    rawDpr !== undefined
      ? rawDpr
      : typeof window !== 'undefined'
        ? window.devicePixelRatio
        : 1;

  if (!Number.isFinite(value) || value <= 0) {
    return 1;
  }

  return Math.min(value, 2);
}

/* v8 ignore start */
function defaultIsWebGLSupported(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const testCanvas = document.createElement('canvas');
    return Boolean(testCanvas.getContext('webgl2') || testCanvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function defaultCreateRenderer(canvas: HTMLCanvasElement): SceneRenderer {
  return new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
}

function defaultCreateDepthMesh(asset: LoadedDepthSceneAsset): DepthProjectedMeshHandle {
  return createDepthProjectedCityMesh(asset);
}
/* v8 ignore stop */

export function CitySceneCanvas({
  city,
  cityModel,
  inputVectorRef,
  resetSignal,
  flightPaused = false,
  selectedLandmarkId = null,
  discoveredLandmarkIds,
  onSelectLandmark,
  onHeadingChange,
  createRenderer = defaultCreateRenderer,
  createDepthMesh = defaultCreateDepthMesh,
  isWebGLSupported = defaultIsWebGLSupported,
}: CitySceneCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const droneStateRef = useRef<DroneState>(createInitialDroneState(city.droneConfig));
  const onHeadingChangeRef = useRef(onHeadingChange);
  onHeadingChangeRef.current = onHeadingChange;
  const onSelectLandmarkRef = useRef(onSelectLandmark);
  onSelectLandmarkRef.current = onSelectLandmark;
  const createRendererRef = useRef(createRenderer);
  createRendererRef.current = createRenderer;
  const createDepthMeshRef = useRef(createDepthMesh);
  createDepthMeshRef.current = createDepthMesh;
  const flightPausedRef = useRef(flightPaused);
  flightPausedRef.current = flightPaused;
  const selectedLandmarkIdRef = useRef(selectedLandmarkId);
  selectedLandmarkIdRef.current = selectedLandmarkId;
  const selectionGuardRef = useRef(false);

  const [webglUnsupported, setWebglUnsupported] = useState<boolean>(() => !isWebGLSupported());
  const [contextLost, setContextLost] = useState(false);
  const [projectedMarkers, setProjectedMarkers] = useState<ProjectedLandmarkMarker[]>([]);

  useEffect(() => {
    if (!selectedLandmarkId) {
      selectionGuardRef.current = false;
    }
  }, [selectedLandmarkId]);

  useEffect(() => {
    if (flightPaused) {
      inputVectorRef.current = { x: 0, y: 0 };
      droneStateRef.current = haltDroneState(droneStateRef.current);
    }
  }, [flightPaused, inputVectorRef]);

  const handleSelectLandmarkSafely = useCallback(
    (landmark: Landmark) => {
      if (selectedLandmarkIdRef.current !== null || selectionGuardRef.current) {
        return;
      }
      selectionGuardRef.current = true;
      inputVectorRef.current = { x: 0, y: 0 };
      droneStateRef.current = haltDroneState(droneStateRef.current);
      onSelectLandmarkRef.current?.(landmark);
    },
    [inputVectorRef],
  );

  useEffect(() => {
    if (resetSignal > 0) {
      droneStateRef.current = resetDroneState(city.droneConfig);
      onHeadingChangeRef.current?.(0);
    }
  }, [resetSignal, city.droneConfig]);

  useEffect(() => {
    if (webglUnsupported) {
      return;
    }

    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) {
      return;
    }

    let renderer: SceneRenderer;
    try {
      renderer = createRendererRef.current(canvas);
    } catch {
      setWebglUnsupported(true);
      return;
    }

    // Match original twilight reference photo pixels accurately with zero tone-mapping distortion
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    let ownedDepthMeshHandle: DepthProjectedMeshHandle | null = null;
    let attachedCityObject: THREE.Object3D | null = null;

    if (isLoadedDepthSceneAsset(cityModel)) {
      ownedDepthMeshHandle = createDepthMeshRef.current(cityModel);
      attachedCityObject = ownedDepthMeshHandle.mesh;
      scene.add(ownedDepthMeshHandle.mesh);
    } else if (cityModel instanceof THREE.Object3D) {
      attachedCityObject = cityModel;
      scene.add(cityModel);
    }

    const collidersHandle = createLandmarkColliders(city.landmarks);
    scene.add(collidersHandle.group);

    const initialWidth = container.clientWidth || window.innerWidth || 1024;
    const initialHeight = container.clientHeight || window.innerHeight || 768;

    const camera = new THREE.PerspectiveCamera(45, initialWidth / initialHeight, 0.5, 2400);
    droneStateRef.current = createInitialDroneState(city.droneConfig);
    applyDroneStateToCamera(camera, droneStateRef.current, city.droneConfig);

    renderer.setPixelRatio(getCappedDevicePixelRatio());
    renderer.setSize(initialWidth, initialHeight, false);

    let rafId = 0;
    let isPaused = false;
    let lastTimestamp: number | null = null;
    let lastReportedHeading = -1;
    let activeLandmarks: Landmark[] = [];
    let lastMarkerSignature = '';
    const proximityChecker = createThrottledProximityChecker();

    const syncProjectedMarkers = () => {
      if (activeLandmarks.length === 0) {
        if (lastMarkerSignature !== '') {
          lastMarkerSignature = '';
          setProjectedMarkers([]);
        }
        return;
      }

      const width = container.clientWidth || window.innerWidth || 1024;
      const height = container.clientHeight || window.innerHeight || 768;
      const nextMarkers = projectLandmarksToScreen(
        activeLandmarks,
        camera,
        width,
        height,
        collidersHandle.group,
      );
      const signature = nextMarkers
        .map((m) => `${m.landmark.id}:${Math.round(m.x)}:${Math.round(m.y)}`)
        .join('|');

      if (signature !== lastMarkerSignature) {
        lastMarkerSignature = signature;
        setProjectedMarkers(nextMarkers);
      }
    };

    const animate = (timestamp: number) => {
      if (isPaused) {
        return;
      }

      const dtSeconds = lastTimestamp === null ? 0 : (timestamp - lastTimestamp) / 1000;
      lastTimestamp = timestamp;

      if (flightPausedRef.current) {
        droneStateRef.current = haltDroneState(droneStateRef.current);
      } else {
        droneStateRef.current = stepDronePhysics(
          droneStateRef.current,
          inputVectorRef.current,
          city.droneConfig,
          dtSeconds,
        );
      }

      applyDroneStateToCamera(camera, droneStateRef.current, city.droneConfig);
      camera.updateMatrixWorld();

      renderer.render(scene, camera);

      const proximity = proximityChecker.check(
        droneStateRef.current.position,
        city.landmarks,
        timestamp,
      );
      if (proximity) {
        activeLandmarks = proximity.activeLandmarks;
      }
      syncProjectedMarkers();

      const roundedHeading = Math.round(droneStateRef.current.headingDeg);
      if (roundedHeading !== lastReportedHeading) {
        lastReportedHeading = roundedHeading;
        onHeadingChangeRef.current?.(roundedHeading);
      }

      rafId = window.requestAnimationFrame(animate);
    };

    const handleCanvasClick = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();

      if (event.shiftKey && process.env.NODE_ENV !== 'production') {
        const coords = raycastWorldCoordinatesFromPointer(
          event.clientX,
          event.clientY,
          rect,
          camera,
          attachedCityObject,
        );
        if (coords) {
          console.log('[WorldTour Dev] Clicked 3D world coordinates:', coords);
        }
        return;
      }

      if (city.landmarks.length === 0) {
        return;
      }

      const hitLandmark = raycastLandmarkFromPointer(
        event.clientX,
        event.clientY,
        rect,
        camera,
        collidersHandle.group,
        city.landmarks,
      );
      if (hitLandmark) {
        handleSelectLandmarkSafely(hitLandmark);
      }
    };

    const startLoop = () => {
      isPaused = false;
      lastTimestamp = null;
      rafId = window.requestAnimationFrame(animate);
    };

    const handleResize = () => {
      const width = container.clientWidth || window.innerWidth || 1024;
      const height = container.clientHeight || window.innerHeight || 768;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(getCappedDevicePixelRatio());
      renderer.setSize(width, height, false);
    };

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      isPaused = true;
      window.cancelAnimationFrame(rafId);
      setContextLost(true);
    };

    const handleContextRestored = () => {
      setContextLost(false);
      startLoop();
    };

    window.addEventListener('resize', handleResize);
    canvas.addEventListener('click', handleCanvasClick);
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    startLoop();

    return () => {
      isPaused = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('click', handleCanvasClick);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      scene.remove(collidersHandle.group);
      collidersHandle.dispose();
      if (ownedDepthMeshHandle) {
        scene.remove(ownedDepthMeshHandle.mesh);
        ownedDepthMeshHandle.dispose();
      } else if (attachedCityObject) {
        scene.remove(attachedCityObject);
      }
      renderer.dispose();
    };
  }, [city, cityModel, handleSelectLandmarkSafely, inputVectorRef, webglUnsupported]);

  if (webglUnsupported) {
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 p-8 text-center text-white"
      >
        <h1 className="text-2xl font-bold">3D Graphics Unavailable</h1>
        <p className="max-w-md text-sm text-slate-300">
          3D graphics are not supported or are currently disabled in this browser. Try enabling
          WebGL or opening the tour on a modern browser.
        </p>
        <Link
          href="/"
          className="inline-flex h-10 items-center justify-center rounded-md bg-sky-500 px-4 py-2 text-sm font-medium text-white hover:bg-sky-600"
        >
          Back to Cities
        </Link>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <canvas
        ref={canvasRef}
        data-testid="city-scene-canvas"
        aria-label={`${city.name} 3D aerial city tour`}
        className="block h-full w-full"
      />
      <LandmarkMarkersOverlay
        markers={projectedMarkers}
        discoveredIds={discoveredLandmarkIds}
        isSelectionLocked={selectedLandmarkId !== null}
        onSelectLandmark={handleSelectLandmarkSafely}
      />
      {contextLost && (
        <div
          role="status"
          className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-6 text-center text-white backdrop-blur-sm"
        >
          <div className="max-w-sm rounded-xl border border-white/20 bg-slate-900 p-6 shadow-2xl">
            <h2 className="text-lg font-semibold">Graphics Paused</h2>
            <p className="mt-2 text-sm text-slate-300">
              Restoring 3D view for {city.name}. Hang tight!
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
