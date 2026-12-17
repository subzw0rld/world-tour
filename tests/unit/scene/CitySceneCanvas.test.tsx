import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  CitySceneCanvas,
  getCappedDevicePixelRatio,
  type SceneRenderer,
} from '@/components/scene/CitySceneCanvas';
import {
  createDepthProjectedCityMesh,
  DEPTH_PLANE_HEIGHT,
  DEPTH_PLANE_SEGMENTS_X,
  DEPTH_PLANE_SEGMENTS_Y,
  DEPTH_PLANE_WIDTH,
} from '@/components/scene/DepthProjectedMesh';
import type { InputVector2D } from '@/lib/dronePhysics';
import type { City } from '@/types/city';

const PARIS_CITY: City = {
  id: 'paris',
  name: 'Paris',
  country: 'France',
  description: 'Explore the City of Light.',
  thumbnailUrl: '/images/cities/paris-thumb.webp',
  model: {
    url: '/models/paris-compressed.glb',
    fileSizeMB: 4.8,
    dracoCompressed: true,
  },
  droneConfig: {
    spawnPosition: [0, 45, 80],
    lookAt: [0, 10, 0],
    moveSpeed: 25,
    bounds: { minX: -150, maxX: 150, minZ: -150, maxZ: 150 },
  },
  loadingTrivia: ['Eiffel Tower trivia!'],
  landmarks: [],
};

function createMockRenderer(canvas: HTMLCanvasElement): SceneRenderer & {
  setPixelRatio: ReturnType<typeof vi.fn>;
  setSize: ReturnType<typeof vi.fn>;
  render: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
} {
  return {
    domElement: canvas,
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn(),
  };
}

describe('CitySceneCanvas (Task 3.1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('caps devicePixelRatio at 2 even on 4K/3x Retina displays', () => {
    expect(getCappedDevicePixelRatio(3)).toBe(2);
    expect(getCappedDevicePixelRatio(2)).toBe(2);
    expect(getCappedDevicePixelRatio(1.5)).toBe(1.5);
    expect(getCappedDevicePixelRatio(0)).toBe(1);
    expect(getCappedDevicePixelRatio(Number.NaN)).toBe(1);
  });

  it('mounts Three.js scene with capped DPR, lighting, city model, animation loop, and cleans up on unmount', () => {
    let mockRenderer: ReturnType<typeof createMockRenderer> | null = null;
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    Object.defineProperty(window, 'devicePixelRatio', { value: 3, configurable: true });

    const cityGroup = new THREE.Group();
    cityGroup.name = 'ParisCityModel';
    const inputRef = { current: { x: 1, y: 0 } as InputVector2D };
    const onHeadingChange = vi.fn();

    const { unmount, rerender } = render(
      <CitySceneCanvas
        city={PARIS_CITY}
        cityModel={cityGroup}
        inputVectorRef={inputRef}
        resetSignal={0}
        onHeadingChange={onHeadingChange}
        isWebGLSupported={() => true}
        createRenderer={(canvas) => {
          mockRenderer = createMockRenderer(canvas);
          return mockRenderer;
        }}
      />,
    );

    expect(screen.getByTestId('city-scene-canvas')).toBeInTheDocument();
    expect(mockRenderer).not.toBeNull();
    expect(mockRenderer!.setPixelRatio).toHaveBeenCalledWith(2);
    expect(mockRenderer!.setSize).toHaveBeenCalled();
    expect(mockRenderer!.toneMapping).toBe(THREE.NoToneMapping);
    expect(mockRenderer!.outputColorSpace).toBe(THREE.SRGBColorSpace);

    // Advance two animation frames
    act(() => {
      rafCallbacks[0]?.(1000);
      rafCallbacks[1]?.(1050);
    });
    expect(mockRenderer!.render).toHaveBeenCalled();
    expect(onHeadingChange).toHaveBeenCalled();

    // Trigger resize
    fireEvent(window, new Event('resize'));
    expect(mockRenderer!.setSize.mock.calls.length).toBeGreaterThanOrEqual(2);

    // Trigger reset signal
    rerender(
      <CitySceneCanvas
        city={PARIS_CITY}
        cityModel={cityGroup}
        inputVectorRef={inputRef}
        resetSignal={1}
        onHeadingChange={onHeadingChange}
        isWebGLSupported={() => true}
        createRenderer={(canvas) => {
          mockRenderer = createMockRenderer(canvas);
          return mockRenderer;
        }}
      />,
    );

    unmount();
    expect(cancelRafSpy).toHaveBeenCalled();
    expect(mockRenderer!.dispose).toHaveBeenCalledTimes(1);
  });

  it('handles webglcontextlost and webglcontextrestored gracefully without crashing', () => {
    let mockRenderer: ReturnType<typeof createMockRenderer> | null = null;
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const inputRef = { current: { x: 0, y: 0 } as InputVector2D };

    render(
      <CitySceneCanvas
        city={PARIS_CITY}
        cityModel={null}
        inputVectorRef={inputRef}
        resetSignal={0}
        isWebGLSupported={() => true}
        createRenderer={(canvas) => {
          mockRenderer = createMockRenderer(canvas);
          return mockRenderer;
        }}
      />,
    );

    const canvas = screen.getByTestId('city-scene-canvas');
    const lostEvent = new Event('webglcontextlost', { cancelable: true });

    act(() => {
      canvas.dispatchEvent(lostEvent);
    });

    expect(lostEvent.defaultPrevented).toBe(true);
    expect(cancelRafSpy).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(/restoring 3d view/i);

    // Invoking a queued RAF callback while paused is a safe no-op
    act(() => {
      rafCallbacks[0]?.(2000);
    });
    expect(mockRenderer!.render).not.toHaveBeenCalled();

    const restoredEvent = new Event('webglcontextrestored');
    act(() => {
      canvas.dispatchEvent(restoredEvent);
    });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(rafCallbacks.length).toBeGreaterThanOrEqual(2);
  });

  it('renders a kid-friendly fallback UI when WebGL is unsupported', () => {
    const inputRef = { current: { x: 0, y: 0 } as InputVector2D };

    render(
      <CitySceneCanvas
        city={PARIS_CITY}
        cityModel={null}
        inputVectorRef={inputRef}
        resetSignal={0}
        isWebGLSupported={() => false}
      />,
    );

    expect(screen.queryByTestId('city-scene-canvas')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/3d graphics are not supported/i);
    expect(screen.getByRole('link', { name: /back to cities/i })).toHaveAttribute('href', '/');
  });

  it('catches renderer initialization failures and displays the WebGL fallback UI', () => {
    const inputRef = { current: { x: 0, y: 0 } as InputVector2D };

    render(
      <CitySceneCanvas
        city={PARIS_CITY}
        cityModel={null}
        inputVectorRef={inputRef}
        resetSignal={0}
        isWebGLSupported={() => true}
        createRenderer={() => {
          throw new Error('WebGL context creation failed');
        }}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/3d graphics are not supported/i);
  });

  it('displays in-range landmark markers, halts max-speed flight on click, and blocks duplicate selections', () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const cityWithLandmark: City = {
      ...PARIS_CITY,
      landmarks: [
        {
          id: 'eiffel-tower',
          name: 'Eiffel Tower',
          category: 'Monument',
          meshName: 'Missing_Mesh_In_GLB',
          position: [0, 35, 40],
          triggerRadius: 80,
          shortSummary: 'Iconic tower.',
          detailedDescription: 'Built in 1889.',
          funFacts: ['Fact 1'],
          yearBuilt: 1889,
        },
      ],
    };

    const inputRef = { current: { x: 1, y: 1 } as InputVector2D };
    const onSelectLandmark = vi.fn();

    render(
      <CitySceneCanvas
        city={cityWithLandmark}
        cityModel={new THREE.Group()}
        inputVectorRef={inputRef}
        resetSignal={0}
        onSelectLandmark={onSelectLandmark}
        isWebGLSupported={() => true}
        createRenderer={(canvas) => createMockRenderer(canvas)}
      />,
    );

    act(() => {
      rafCallbacks[0]?.(1000);
      rafCallbacks[1]?.(1080);
    });

    const marker = screen.getByTestId('landmark-marker-eiffel-tower');
    expect(marker).toBeInTheDocument();

    // Clicking while flying at max speed zeroes input and fires selection only once
    fireEvent.click(marker);
    fireEvent.click(marker);

    expect(onSelectLandmark).toHaveBeenCalledTimes(1);
    expect(onSelectLandmark).toHaveBeenCalledWith(cityWithLandmark.landmarks[0]);
    expect(inputRef.current).toEqual({ x: 0, y: 0 });
  });

  it('supports raycasting clicks on 3D landmark meshes and pauses flight cleanly', () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const cityWithMesh: City = {
      ...PARIS_CITY,
      droneConfig: {
        ...PARIS_CITY.droneConfig,
        spawnPosition: [0, 10, 50],
        lookAt: [0, 10, 0],
      },
      landmarks: [
        {
          id: 'eiffel-tower',
          name: 'Eiffel Tower',
          category: 'Monument',
          meshName: 'Landmark_EiffelTower',
          position: [0, 10, 0],
          triggerRadius: 80,
          shortSummary: 'Iconic tower.',
          detailedDescription: 'Built in 1889.',
          funFacts: [],
        },
      ],
    };

    const cityGroup = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial());
    mesh.name = 'Landmark_EiffelTower';
    mesh.position.set(0, 10, 0);
    cityGroup.add(mesh);

    const inputRef = { current: { x: 0.8, y: 0.5 } as InputVector2D };
    const onSelectLandmark = vi.fn();

    const { rerender } = render(
      <CitySceneCanvas
        city={cityWithMesh}
        cityModel={cityGroup}
        inputVectorRef={inputRef}
        resetSignal={0}
        onSelectLandmark={onSelectLandmark}
        isWebGLSupported={() => true}
        createRenderer={(canvas) => createMockRenderer(canvas)}
      />,
    );

    const canvas = screen.getByTestId('city-scene-canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1024,
      height: 768,
      right: 1024,
      bottom: 768,
      x: 0,
      y: 0,
      toJSON: () => {},
    });

    act(() => {
      rafCallbacks[0]?.(1000);
    });

    fireEvent.click(canvas, { clientX: 512, clientY: 384 });
    expect(onSelectLandmark).toHaveBeenCalledTimes(1);
    expect(inputRef.current).toEqual({ x: 0, y: 0 });

    // Pause flight via prop and advance frame safely
    rerender(
      <CitySceneCanvas
        city={cityWithMesh}
        cityModel={cityGroup}
        inputVectorRef={inputRef}
        resetSignal={0}
        flightPaused={true}
        selectedLandmarkId="eiffel-tower"
        onSelectLandmark={onSelectLandmark}
        isWebGLSupported={() => true}
        createRenderer={(canvas) => createMockRenderer(canvas)}
      />,
    );

    act(() => {
      rafCallbacks[1]?.(1200);
    });

    // Clicking canvas while modal is open does not fire again
    fireEvent.click(canvas, { clientX: 512, clientY: 384 });
    expect(onSelectLandmark).toHaveBeenCalledTimes(1);
  });

  it('mounts 2.5D depth-projected PlaneGeometry(200, 112.5, 512, 512) mesh with unlit MeshBasicMaterial and logs 3D world coordinates on Shift+Click', () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const cityWithLandmark: City = {
      ...PARIS_CITY,
      droneConfig: {
        ...PARIS_CITY.droneConfig,
        spawnPosition: [0, 0, 102],
        lookAt: [0, 0, 15],
        bounds: { minX: -18, maxX: 18, minZ: 72, maxZ: 108 },
      },
      landmarks: [
        {
          id: 'oriental-pearl',
          name: 'Oriental Pearl Tower',
          category: 'Tower',
          meshName: 'Landmark_OrientalPearl',
          position: [0, 0, 15],
          triggerRadius: 120,
          shortSummary: 'Iconic tower.',
          detailedDescription: 'Built in 1994.',
          funFacts: [],
        },
      ],
    };

    const handle = createDepthProjectedCityMesh(
      {
        kind: 'depth-projected',
        colorUrl: '/images/cities/shanghai-ref.jpg',
        depthUrl: '/images/cities/shanghai-depth.png',
        displacementScale: 30,
      },
      { loadTexture: () => new THREE.Texture() },
    );

    expect(handle.mesh.geometry.parameters.width).toBe(DEPTH_PLANE_WIDTH);
    expect(handle.mesh.geometry.parameters.height).toBe(DEPTH_PLANE_HEIGHT);
    expect(handle.mesh.geometry.parameters.widthSegments).toBe(DEPTH_PLANE_SEGMENTS_X);
    expect(handle.mesh.geometry.parameters.heightSegments).toBe(DEPTH_PLANE_SEGMENTS_Y);
    expect(handle.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(handle.material.toneMapped).toBe(false);
    expect(handle.material.map?.colorSpace).toBe(THREE.SRGBColorSpace);

    // Verify custom vertex shader hook injects uDepthMap & uDisplacementScale
    const mockShader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
      fragmentShader: '',
    };
    handle.material.onBeforeCompile(
      mockShader as unknown as THREE.WebGLProgramParametersWithUniforms,
      {} as THREE.WebGLRenderer,
    );
    expect(mockShader.vertexShader).toContain('uniform sampler2D uDepthMap;');
    expect(mockShader.vertexShader).toContain('transformed.z += depthSample * uDisplacementScale;');

    handle.setDisplacementScale(35);
    expect(handle.material.userData.displacementScale).toBe(35);

    const disposeSpy = vi.spyOn(handle, 'dispose');
    const createDepthMesh = vi.fn(() => handle);
    const onSelectLandmark = vi.fn();

    const { unmount } = render(
      <CitySceneCanvas
        city={cityWithLandmark}
        cityModel={{
          kind: 'depth-projected',
          colorUrl: '/images/cities/shanghai-ref.jpg',
          depthUrl: '/images/cities/shanghai-depth.png',
          displacementScale: 30,
        }}
        inputVectorRef={{ current: { x: 0, y: 0 } }}
        resetSignal={0}
        onSelectLandmark={onSelectLandmark}
        isWebGLSupported={() => true}
        createRenderer={(canvas) => createMockRenderer(canvas)}
        createDepthMesh={createDepthMesh}
      />,
    );

    expect(createDepthMesh).toHaveBeenCalledTimes(1);

    const canvas = screen.getByTestId('city-scene-canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1024,
      height: 768,
      right: 1024,
      bottom: 768,
      x: 0,
      y: 0,
      toJSON: () => {},
    });

    act(() => {
      rafCallbacks[0]?.(1000);
    });

    fireEvent.click(canvas, { clientX: 512, clientY: 384, shiftKey: true });
    expect(onSelectLandmark).not.toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalledWith(
      '[WorldTour Dev] Clicked 3D world coordinates:',
      expect.arrayContaining([expect.any(Number), expect.any(Number), expect.any(Number)]),
    );

    unmount();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });
});
