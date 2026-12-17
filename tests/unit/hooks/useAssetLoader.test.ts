import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultDepthSceneLoadAdapter,
  getDepthSceneAssetUrls,
  isLoadedDepthSceneAsset,
  useAssetLoader,
  type DepthSceneLoadAdapter,
  type LoadedDepthSceneAsset,
} from '@/hooks/useAssetLoader';
import type { City } from '@/types/city';

const shanghaiCity: City = {
  id: 'shanghai',
  name: 'Shanghai',
  country: 'China',
  description: 'Explore Shanghai from above.',
  thumbnailUrl: '/images/cities/shanghai-ref.jpg',
  model: {
    imageUrl: '/images/cities/shanghai-ref.jpg',
    depthMapUrl: '/images/cities/shanghai-depth.png',
    displacementScale: 30,
    fileSizeMB: 2.4,
    dracoCompressed: false,
  },
  droneConfig: {
    spawnPosition: [0, 0, 102],
    lookAt: [0, 0, 15],
    moveSpeed: 28,
    maxYawRad: 0.14,
    maxPitchRad: 0.1,
    bounds: { minX: -18, maxX: 18, minZ: 72, maxZ: 108 },
  },
  loadingTrivia: ['Shanghai Tower trivia!'],
  landmarks: [],
};

describe('useAssetLoader (2.5D Depth-Projected Photo)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves color image, depth map, and displacementScale from city metadata or defaults', () => {
    expect(getDepthSceneAssetUrls(shanghaiCity)).toEqual({
      colorUrl: '/images/cities/shanghai-ref.jpg',
      depthUrl: '/images/cities/shanghai-depth.png',
      displacementScale: 30,
    });

    const fallbackCity: City = {
      ...shanghaiCity,
      id: 'paris',
      model: {
        url: '/models/paris-compressed.glb',
        fileSizeMB: 1.5,
        dracoCompressed: false,
      },
    };
    expect(getDepthSceneAssetUrls(fallbackCity)).toEqual({
      colorUrl: '/images/cities/paris-ref.jpg',
      depthUrl: '/images/cities/paris-depth.png',
      displacementScale: 30,
    });
  });

  it('progresses through all stages to isReady: true with real-time progress reporting', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ city: shanghaiCity }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const fakeAsset: LoadedDepthSceneAsset = {
      kind: 'depth-projected',
      colorUrl: '/images/cities/shanghai-ref.jpg',
      depthUrl: '/images/cities/shanghai-depth.png',
      displacementScale: 30,
    };

    const loadScene: DepthSceneLoadAdapter = async (_city, { onProgress, onDecompressing }) => {
      onProgress(1.0 * 1024 * 1024, 0);
      onProgress(2.4 * 1024 * 1024, 2.4 * 1024 * 1024);
      onDecompressing();
      return fakeAsset;
    };

    const { result } = renderHook(() => useAssetLoader('shanghai', { loadScene }));

    await waitFor(() => {
      expect(result.current.isReady).toBe(true);
    });

    expect(result.current.stage).toBe('calibration');
    expect(result.current.progress).toBe(100);
    expect(result.current.city?.id).toBe('shanghai');
    expect(result.current.scene).toBe(fakeAsset);
    expect(isLoadedDepthSceneAsset(result.current.scene)).toBe(true);
    expect(isLoadedDepthSceneAsset(null)).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('halts cleanly on 404/503 metadata fetch errors and recovers on retry()', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'City not found.' }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ city: shanghaiCity }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

    const loadScene: DepthSceneLoadAdapter = async () => ({
      kind: 'depth-projected',
      colorUrl: '/images/cities/shanghai-ref.jpg',
      depthUrl: '/images/cities/shanghai-depth.png',
      displacementScale: 30,
    });

    const { result } = renderHook(() => useAssetLoader('shanghai', { loadScene }));

    await waitFor(() => {
      expect(result.current.error).toContain('City not found.');
    });
    expect(result.current.isReady).toBe(false);

    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(result.current.isReady).toBe(true);
    });
    expect(result.current.error).toBeNull();
  });

  it('catches mid-download depth asset failures cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ city: shanghaiCity }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const loadScene: DepthSceneLoadAdapter = async (_city, { onProgress }) => {
      onProgress(512 * 1024, 2.4 * 1024 * 1024);
      throw new Error('503 Service Unavailable while downloading shanghai-depth.png');
    };

    const { result } = renderHook(() => useAssetLoader('shanghai', { loadScene }));

    await waitFor(() => {
      expect(result.current.error).toContain('503 Service Unavailable');
    });
    expect(result.current.isReady).toBe(false);
  });

  it('aborts in-flight requests cleanly when unmounted mid-load', async () => {
    let capturedSignal: AbortSignal | undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          capturedSignal = init?.signal ?? undefined;
          capturedSignal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    const { unmount } = renderHook(() => useAssetLoader('shanghai'));
    unmount();

    expect(capturedSignal?.aborted).toBe(true);
  });
});

describe('defaultDepthSceneLoadAdapter (color photo + 16-bit depth map)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches both reference photo and depth map with streaming progress', async () => {
    const colorStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]));
        controller.close();
      },
    });
    const depthStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([4, 5]));
        controller.close();
      },
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(colorStream, { status: 200, headers: { 'content-length': '3' } }),
      )
      .mockResolvedValueOnce(
        new Response(depthStream, { status: 200, headers: { 'content-length': '2' } }),
      );

    const onProgress = vi.fn();
    const onDecompressing = vi.fn();
    const controller = new AbortController();

    const asset = (await defaultDepthSceneLoadAdapter(shanghaiCity, {
      signal: controller.signal,
      onProgress,
      onDecompressing,
    })) as LoadedDepthSceneAsset;

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(asset).toEqual({
      kind: 'depth-projected',
      colorUrl: '/images/cities/shanghai-ref.jpg',
      depthUrl: '/images/cities/shanghai-depth.png',
      displacementScale: 30,
    });
    expect(onProgress).toHaveBeenCalled();
    expect(onDecompressing).toHaveBeenCalledTimes(1);
  });

  it('rejects cleanly when reference photo or depth map returns 404', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1]), { status: 200 }));

    const controller = new AbortController();
    await expect(
      defaultDepthSceneLoadAdapter(shanghaiCity, {
        signal: controller.signal,
        onProgress: vi.fn(),
        onDecompressing: vi.fn(),
      }),
    ).rejects.toThrow(/Failed to load city reference photo/);

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(new Uint8Array([1]), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));

    await expect(
      defaultDepthSceneLoadAdapter(shanghaiCity, {
        signal: controller.signal,
        onProgress: vi.fn(),
        onDecompressing: vi.fn(),
      }),
    ).rejects.toThrow(/Failed to load city depth map/);
  });

  it('rejects immediately with AbortError when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      defaultDepthSceneLoadAdapter(shanghaiCity, {
        signal: controller.signal,
        onProgress: vi.fn(),
        onDecompressing: vi.fn(),
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
