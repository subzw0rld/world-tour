'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_DISPLACEMENT_SCALE } from '@/components/scene/DepthProjectedMesh';
import { clampProgress, type PreloaderStageId } from '@/lib/preloader/stages';
import type { City } from '@/types/city';

export interface LoadedDepthSceneAsset {
  kind: 'depth-projected';
  colorUrl: string;
  depthUrl: string;
  displacementScale: number;
}

export function isLoadedDepthSceneAsset(value: unknown): value is LoadedDepthSceneAsset {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<LoadedDepthSceneAsset>;
  return (
    candidate.kind === 'depth-projected' &&
    typeof candidate.colorUrl === 'string' &&
    candidate.colorUrl.length > 0 &&
    typeof candidate.depthUrl === 'string' &&
    candidate.depthUrl.length > 0 &&
    typeof candidate.displacementScale === 'number' &&
    Number.isFinite(candidate.displacementScale) &&
    candidate.displacementScale > 0
  );
}

export function getDepthSceneAssetUrls(
  city: Pick<City, 'id' | 'model'>,
): { colorUrl: string; depthUrl: string; displacementScale: number } {
  const encodedId = encodeURIComponent(city.id);
  return {
    colorUrl: city.model.imageUrl ?? `/images/cities/${encodedId}-ref.jpg`,
    depthUrl: city.model.depthMapUrl ?? `/images/cities/${encodedId}-depth.png`,
    displacementScale: city.model.displacementScale ?? DEFAULT_DISPLACEMENT_SCALE,
  };
}

export interface DepthSceneLoadCallbacks {
  signal: AbortSignal;
  onProgress: (loadedBytes: number, totalBytes: number) => void;
  onDecompressing: () => void;
}

export type DepthSceneLoadAdapter = (
  city: City,
  callbacks: DepthSceneLoadCallbacks,
) => Promise<unknown>;

export interface UseAssetLoaderOptions {
  loadScene?: DepthSceneLoadAdapter;
}

export interface AssetLoaderState {
  stage: PreloaderStageId;
  progress: number;
  loadedMB: number;
  totalMB: number;
  city: City | null;
  scene: unknown;
  error: string | null;
  isReady: boolean;
  retry: () => void;
}

const BYTES_PER_MB = 1024 * 1024;

async function readResponseBytesWithProgress(
  response: Response,
  signal: AbortSignal,
  onChunk: (chunkBytes: number) => void,
): Promise<number> {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const buffer = await response.arrayBuffer();
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    onChunk(buffer.byteLength);
    return buffer.byteLength;
  }

  const reader = response.body.getReader();
  let totalRead = 0;

  try {
    while (true) {
      if (signal.aborted) {
        await reader.cancel();
        throw new DOMException('Aborted', 'AbortError');
      }

      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      if (value && value.byteLength > 0) {
        totalRead += value.byteLength;
        onChunk(value.byteLength);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return totalRead;
}

export const defaultDepthSceneLoadAdapter: DepthSceneLoadAdapter = async (city, callbacks) => {
  if (callbacks.signal.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const { colorUrl, depthUrl, displacementScale } = getDepthSceneAssetUrls(city);

  const [colorResponse, depthResponse] = await Promise.all([
    fetch(colorUrl, { signal: callbacks.signal }),
    fetch(depthUrl, { signal: callbacks.signal }),
  ]);

  if (!colorResponse.ok) {
    throw new Error(
      `Failed to load city reference photo "${colorUrl}" (HTTP ${colorResponse.status}).`,
    );
  }
  if (!depthResponse.ok) {
    throw new Error(
      `Failed to load city depth map "${depthUrl}" (HTTP ${depthResponse.status}).`,
    );
  }

  const parseLength = (res: Response): number => {
    const header = res.headers.get('content-length');
    const parsed = header ? Number(header) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };

  const totalBytes = parseLength(colorResponse) + parseLength(depthResponse);
  let loadedBytes = 0;

  const reportChunk = (chunkBytes: number) => {
    loadedBytes += chunkBytes;
    callbacks.onProgress(loadedBytes, totalBytes);
  };

  await Promise.all([
    readResponseBytesWithProgress(colorResponse, callbacks.signal, reportChunk),
    readResponseBytesWithProgress(depthResponse, callbacks.signal, reportChunk),
  ]);

  callbacks.onDecompressing();

  const asset: LoadedDepthSceneAsset = {
    kind: 'depth-projected',
    colorUrl,
    depthUrl,
    displacementScale,
  };
  return asset;
};

export function useAssetLoader(
  cityId: string,
  options: UseAssetLoaderOptions = {},
): AssetLoaderState {
  const adapterRef = useRef<DepthSceneLoadAdapter>(
    options.loadScene ?? defaultDepthSceneLoadAdapter,
  );
  adapterRef.current = options.loadScene ?? defaultDepthSceneLoadAdapter;

  const [attempt, setAttempt] = useState(0);
  const [stage, setStage] = useState<PreloaderStageId>('metadata');
  const [progress, setProgress] = useState(0);
  const [loadedMB, setLoadedMB] = useState(0);
  const [totalMB, setTotalMB] = useState(0);
  const [city, setCity] = useState<City | null>(null);
  const [scene, setScene] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  const retry = useCallback(() => {
    setAttempt((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const run = async () => {
      setStage('metadata');
      setProgress(5);
      setLoadedMB(0);
      setTotalMB(0);
      setError(null);
      setIsReady(false);
      setScene(null);

      try {
        const response = await fetch(`/api/cities/${encodeURIComponent(cityId)}`, {
          signal: controller.signal,
        });
        const payload = (await response.json()) as { city?: City; error?: string };

        if (!active) return;

        if (!response.ok || !payload.city) {
          setError(payload.error ?? 'Could not load city metadata.');
          return;
        }

        const loadedCity = payload.city;
        setCity(loadedCity);
        setTotalMB(loadedCity.model.fileSizeMB);
        setStage('webgl');
        setProgress(20);

        if (!active) return;
        setStage('geometry');
        setProgress(25);

        const loadedAsset = await adapterRef.current(loadedCity, {
          signal: controller.signal,
          onProgress: (loadedBytes, totalBytes) => {
            if (!active) return;
            const effectiveTotal =
              totalBytes > 0 ? totalBytes : loadedCity.model.fileSizeMB * BYTES_PER_MB;
            const ratio = effectiveTotal > 0 ? Math.min(1, loadedBytes / effectiveTotal) : 0;
            setLoadedMB(loadedBytes / BYTES_PER_MB);
            setTotalMB(effectiveTotal / BYTES_PER_MB);
            setProgress(clampProgress(25 + ratio * 55));
          },
          onDecompressing: () => {
            if (!active) return;
            setStage('decompression');
            setProgress(88);
          },
        });

        if (!active) return;
        setStage('calibration');
        setScene(loadedAsset);
        setProgress(100);
        setIsReady(true);
      } catch (err) {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        const message = err instanceof Error ? err.message : 'Unexpected error while loading city.';
        setError(message);
      }
    };

    void run();

    return () => {
      active = false;
      controller.abort();
    };
  }, [cityId, attempt]);

  return {
    stage,
    progress,
    loadedMB,
    totalMB,
    city,
    scene,
    error,
    isReady,
    retry,
  };
}
