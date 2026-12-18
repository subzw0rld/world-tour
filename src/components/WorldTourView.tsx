import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as THREE from 'three';
import {
  fetchCityData,
  fetchCityManifest,
  getFeaturedLandmark,
  type CityPreset,
  type LandmarkPreset,
} from '@/cities';
import { FlythroughCameraController, type CameraMode } from '@/cameraController';
import { buildEcefToLocalYUpMatrix, geoToLocalYUp } from '@/geoFrame';
import { LandmarkHighlight } from '@/landmarkHighlight';
import { formatCoords } from '@/lib/format';
import {
  CITY_TOUR_OPTION_VALUE,
  TOUR_DWELL_SEC,
  useHudStore,
} from '@/stores/hudStore';
import { TilesManager } from '@/tilesManager';
import { TouchJoystick } from '@/components/TouchJoystick';
import { IntelDialog } from '@/components/hud/IntelDialog';
import { Telemetry } from '@/components/hud/Telemetry';
import { TopBar } from '@/components/hud/TopBar';
import { TourTimer } from '@/components/hud/TourTimer';
import { TransitLoader } from '@/components/hud/TransitLoader';

const API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
const DEFAULT_CITY_ID = 'paris';

interface CityTourState {
  active: boolean;
  landmarkIndex: number;
  phase: 'transit' | 'dwell';
  dwellRemainingSec: number;
  lastDisplayedSec: number;
}

export function WorldTourView() {
  const { cityId, landmarkId } = useParams<{
    cityId: string;
    landmarkId?: string;
  }>();
  const navigate = useNavigate();

  const manifestEntries = useHudStore((s) => s.manifestEntries);
  const bannerMessage = useHudStore((s) => s.bannerMessage);

  // Mutable engine refs (zero re-render overhead inside requestAnimationFrame)
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [isTouchDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0
    );
  });

  const handleJoystickChange = useCallback(
    (x: number, y: number, altitude: number) => {
      cameraControllerRef.current?.setJoystickInput(x, y, altitude);
    },
    [],
  );

  const cameraControllerRef = useRef<FlythroughCameraController | null>(null);
  const tilesManagerRef = useRef<TilesManager | null>(null);
  const landmarkHighlightRef = useRef<LandmarkHighlight | null>(null);
  const activeCityRef = useRef<CityPreset | null>(null);
  const loadedCityIdRef = useRef<string | null>(null);
  const loadedLandmarkIdRef = useRef<string | null>(null);
  const activeEcefToLocalRef = useRef<THREE.Matrix4>(new THREE.Matrix4());
  const loadRequestTokenRef = useRef(0);
  const loaderActiveRef = useRef(false);
  const loaderBaseDetailRef = useRef('');

  const tourStateRef = useRef<CityTourState>({
    active: false,
    landmarkIndex: 0,
    phase: 'transit',
    dwellRemainingSec: TOUR_DWELL_SEC,
    lastDisplayedSec: -1,
  });

  const stopCityTour = useCallback(() => {
    tourStateRef.current.active = false;
    tourStateRef.current.lastDisplayedSec = -1;
    useHudStore.getState().hideTourTimer();
  }, []);

  const showTransitLoader = useCallback(
    (phase: string, target: string, detail: string) => {
      loaderActiveRef.current = true;
      loaderBaseDetailRef.current = detail;
      useHudStore.getState().showTransitLoader(phase, target, detail);
    },
    [],
  );

  const hideTransitLoader = useCallback(() => {
    loaderActiveRef.current = false;
    useHudStore.getState().hideTransitLoader();
  }, []);

  const highlightLandmark = useCallback((landmark: LandmarkPreset) => {
    const highlight = landmarkHighlightRef.current;
    if (!highlight) return;
    const localPos = geoToLocalYUp(
      landmark.lat,
      landmark.lon,
      landmark.altitude,
      activeEcefToLocalRef.current,
    );
    highlight.focus(
      localPos,
      landmark.name,
      landmark.orbitRadius,
      landmark.heightMeters,
      landmark.lookAtHeight,
    );
  }, []);

  const openLandmarkDialog = useCallback(
    (landmark: LandmarkPreset, cityName?: string) => {
      useHudStore.getState().openLandmarkDialog(landmark, cityName);
    },
    [],
  );

  const advanceCityTourTo = useCallback(
    (index: number) => {
      const city = activeCityRef.current;
      const controller = cameraControllerRef.current;
      if (!city || !controller || city.landmarks.length === 0) return;

      const total = city.landmarks.length;
      const safeIdx = ((index % total) + total) % total;
      const landmark = city.landmarks[safeIdx];
      const targetCityName = city.name;
      const requestId = ++loadRequestTokenRef.current;
      const store = useHudStore.getState();

      tourStateRef.current = {
        active: true,
        landmarkIndex: safeIdx,
        phase: 'transit',
        dwellRemainingSec: TOUR_DWELL_SEC,
        lastDisplayedSec: -1,
      };

      store.setDialogOpen(false);
      store.hideTourTimer();
      landmarkHighlightRef.current?.clear();
      store.setActiveLandmark(landmark);
      showTransitLoader(
        `CITY TOUR (${safeIdx + 1}/${total}) // NEXT DESTINATION`,
        landmark.name,
        `Approaching ${formatCoords(landmark.lat, landmark.lon)}`,
      );

      controller.flyToLandmark(landmark, () => {
        if (
          requestId !== loadRequestTokenRef.current ||
          !tourStateRef.current.active
        ) {
          return;
        }
        tourStateRef.current.phase = 'dwell';
        tourStateRef.current.dwellRemainingSec = TOUR_DWELL_SEC;
        tourStateRef.current.lastDisplayedSec = -1;

        hideTransitLoader();
        highlightLandmark(landmark);
        openLandmarkDialog(landmark, targetCityName);
      });
      store.setCameraState(controller.getMode(), controller.isPaused());
    },
    [hideTransitLoader, highlightLandmark, openLandmarkDialog, showTransitLoader],
  );

  // Initialize Three.js scene, camera controller, and 3D Tiles manager once
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color(0xc8dcf0);
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2(skyColor.getHex(), 0.00018);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x6b7c93, 1.15);
    scene.add(hemiLight);
    const dirLight = new THREE.DirectionalLight(0xfff7e8, 0.85);
    dirLight.position.set(400, 900, 300);
    scene.add(dirLight);

    const camera = new THREE.PerspectiveCamera(
      55,
      window.innerWidth / window.innerHeight,
      1,
      25000,
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      logarithmicDepthBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.replaceChildren(renderer.domElement);

    const landmarkHighlight = new LandmarkHighlight();
    landmarkHighlightRef.current = landmarkHighlight;

    const cameraController = new FlythroughCameraController(
      camera,
      renderer.domElement,
      (mode) => {
        if (mode === 'orbit') {
          stopCityTour();
          hideTransitLoader();
        }
        useHudStore.getState().setCameraState(mode, cameraController.isPaused());
      },
    );
    cameraControllerRef.current = cameraController;

    const tilesManager = new TilesManager(
      scene,
      camera,
      renderer,
      API_KEY,
      (errorMessage) => {
        useHudStore.getState().setBannerMessage(`3D Tiles error: ${errorMessage}`);
      },
    );
    tilesManagerRef.current = tilesManager;

    const handleResize = (): void => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      tilesManager.setResolution();
    };
    window.addEventListener('resize', handleResize);

    const clock = new THREE.Clock();
    let rafId = 0;
    let lastHudSyncTime = 0;
    let lastTourTimerSyncTime = 0;

    const animate = (now: number): void => {
      rafId = requestAnimationFrame(animate);
      const dt = clock.getDelta();

      cameraController.update(dt);
      tilesManager.update();
      landmarkHighlight.update(camera);

      const city = activeCityRef.current;
      const tour = tourStateRef.current;
      if (tour.active && tour.phase === 'dwell' && city) {
        const isPaused = cameraController.isPaused();
        if (!isPaused) {
          tour.dwellRemainingSec -= dt;
        }

        const total = city.landmarks.length;
        const nextLandmark = city.landmarks[(tour.landmarkIndex + 1) % total];

        if (now - lastTourTimerSyncTime > 100) {
          lastTourTimerSyncTime = now;
          useHudStore.getState().syncTourTimer({
            visible: true,
            stopNumber: tour.landmarkIndex + 1,
            totalStops: total,
            nextLandmarkName: nextLandmark.name,
            remainingSec: Math.max(0, tour.dwellRemainingSec),
            paused: isPaused,
          });
        }

        const secsLeft = Math.max(0, Math.ceil(tour.dwellRemainingSec));
        if (secsLeft !== tour.lastDisplayedSec) {
          tour.lastDisplayedSec = secsLeft;
          useHudStore
            .getState()
            .setDialogStatus(
              `STOP ${tour.landmarkIndex + 1}/${total} • NEXT: ${nextLandmark.name.toUpperCase()} (${secsLeft}s)`,
            );
        }

        if (!isPaused && tour.dwellRemainingSec <= 0) {
          advanceCityTourTo(tour.landmarkIndex + 1);
        }
      }

      renderer.render(scene, camera);

      if (now - lastHudSyncTime > 160) {
        lastHudSyncTime = now;
        const stats = tilesManager.getStats();
        const alt = Math.round(cameraController.getAltitude());
        const attrText =
          stats.attributions.length > 0
            ? stats.attributions.join(' • ')
            : 'Map data © Google';

        const store = useHudStore.getState();
        store.syncTelemetry({
          altitude: alt,
          visibleTiles: stats.visibleTiles,
          attributionText: attrText,
          logoUrl: stats.logoUrl,
        });

        if (loaderActiveRef.current) {
          const pct = Math.round(stats.loadProgress * 100);
          const nextDetail =
            stats.visibleTiles > 0
              ? `${loaderBaseDetailRef.current} • ${stats.visibleTiles} tiles (${pct}%)`
              : loaderBaseDetailRef.current;
          store.updateTransitLoaderDetail(nextDetail);
        }
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      landmarkHighlight.dispose();
      cameraController.dispose();
      tilesManager.disposeAll();
      renderer.dispose();
      cameraControllerRef.current = null;
      tilesManagerRef.current = null;
      landmarkHighlightRef.current = null;
      useHudStore.getState().resetHud();
    };
  }, [advanceCityTourTo, hideTransitLoader, stopCityTour]);

  // Fetch city manifest once
  useEffect(() => {
    let cancelled = false;
    fetchCityManifest()
      .then((manifest) => {
        if (!cancelled) {
          useHudStore.getState().setManifestEntries(manifest.cities);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const message =
            err instanceof Error ? err.message : 'Failed to load city manifest';
          useHudStore.getState().setBannerMessage(message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync 3D scene & camera with URL route /city/:cityId/:landmarkId (supports bookmarks, refresh & back/forward)
  useEffect(() => {
    if (manifestEntries.length === 0) return;

    const targetCityId = cityId ?? DEFAULT_CITY_ID;
    const entry = manifestEntries.find((c) => c.id === targetCityId);
    if (!entry) {
      const fallback =
        manifestEntries.find((c) => c.id === DEFAULT_CITY_ID) ??
        manifestEntries[0];
      if (fallback) {
        navigate(`/city/${fallback.id}`, { replace: true });
      }
      return;
    }

    const flyWithinLoadedCity = (city: CityPreset): void => {
      const controller = cameraControllerRef.current;
      if (!controller) return;
      const store = useHudStore.getState();

      if (landmarkId === CITY_TOUR_OPTION_VALUE) {
        if (
          loadedLandmarkIdRef.current === CITY_TOUR_OPTION_VALUE &&
          tourStateRef.current.active
        ) {
          return;
        }
        loadedLandmarkIdRef.current = CITY_TOUR_OPTION_VALUE;
        store.setSelectedLandmarkId(CITY_TOUR_OPTION_VALUE);
        document.title = `All Landmarks Tour — ${city.name}, ${city.country} | World Tour 3D`;
        advanceCityTourTo(0);
        return;
      }

      const targetLandmark =
        city.landmarks.find((l) => l.id === landmarkId) ??
        getFeaturedLandmark(city);

      if (landmarkId !== targetLandmark.id) {
        navigate(`/city/${city.id}/${targetLandmark.id}`, { replace: true });
        return;
      }

      if (loadedLandmarkIdRef.current === targetLandmark.id) {
        return;
      }
      loadedLandmarkIdRef.current = targetLandmark.id;

      stopCityTour();
      store.setDialogOpen(false);
      store.hideTourTimer();
      landmarkHighlightRef.current?.clear();
      store.setSelectedLandmarkId(targetLandmark.id);
      store.setActiveLandmark(targetLandmark);
      document.title = `${targetLandmark.name} — ${city.name}, ${city.country} | World Tour 3D`;

      const requestId = ++loadRequestTokenRef.current;
      showTransitLoader(
        `${city.name.toUpperCase()} // IN TRANSIT`,
        targetLandmark.name,
        `Locking ${formatCoords(targetLandmark.lat, targetLandmark.lon)}`,
      );

      controller.flyToLandmark(targetLandmark, () => {
        if (requestId === loadRequestTokenRef.current) {
          hideTransitLoader();
          highlightLandmark(targetLandmark);
          openLandmarkDialog(targetLandmark, city.name);
        }
      });
      store.setCameraState(controller.getMode(), controller.isPaused());
    };

    // Fast path: switching landmarks within the already-loaded city (no 3D tile reload)
    if (
      loadedCityIdRef.current === entry.id &&
      activeCityRef.current &&
      activeCityRef.current.id === entry.id
    ) {
      flyWithinLoadedCity(activeCityRef.current);
      return;
    }

    const requestId = ++loadRequestTokenRef.current;

    stopCityTour();
    useHudStore.getState().setDialogOpen(false);
    landmarkHighlightRef.current?.clear();
    showTransitLoader(
      'LOADING SECTOR // 3D TILES',
      `${entry.name}, ${entry.country}`,
      'Streaming photorealistic geometry',
    );

    fetchCityData(entry)
      .then((city) => {
        if (requestId !== loadRequestTokenRef.current) return;

        const store = useHudStore.getState();
        activeCityRef.current = city;
        loadedCityIdRef.current = city.id;
        store.setActiveCity(city);

        buildEcefToLocalYUpMatrix(
          city.lat,
          city.lon,
          city.altitude,
          activeEcefToLocalRef.current,
        );

        const isTourRoute = landmarkId === CITY_TOUR_OPTION_VALUE;
        const matchedLandmark = city.landmarks.find((l) => l.id === landmarkId);
        const initialLandmark = matchedLandmark ?? getFeaturedLandmark(city);

        if (!isTourRoute && landmarkId !== initialLandmark.id) {
          navigate(`/city/${city.id}/${initialLandmark.id}`, { replace: true });
        }

        if (!API_KEY) {
          store.setBannerMessage(
            'Missing VITE_GOOGLE_MAPS_API_KEY in .env — add your Google Cloud Map Tiles API key and restart Vite.',
          );
        } else {
          store.setBannerMessage(null);
        }

        const controller = cameraControllerRef.current;
        const tiles = tilesManagerRef.current;
        tiles?.loadCity(city);

        if (isTourRoute) {
          loadedLandmarkIdRef.current = CITY_TOUR_OPTION_VALUE;
          store.setSelectedLandmarkId(CITY_TOUR_OPTION_VALUE);
          document.title = `All Landmarks Tour — ${city.name}, ${city.country} | World Tour 3D`;
          if (controller) {
            controller.setCity(city, city.landmarks[0]);
          }
          advanceCityTourTo(0);
          return;
        }

        loadedLandmarkIdRef.current = initialLandmark.id;
        document.title = `${initialLandmark.name} — ${city.name}, ${city.country} | World Tour 3D`;
        showTransitLoader(
          `${city.name.toUpperCase()} // APPROACHING`,
          initialLandmark.name,
          'Streaming 3D tiles & calibrating ENU frame',
        );

        store.setSelectedLandmarkId(initialLandmark.id);
        store.setActiveLandmark(initialLandmark);

        if (controller) {
          controller.setCity(city, initialLandmark, () => {
            if (requestId === loadRequestTokenRef.current) {
              hideTransitLoader();
              highlightLandmark(initialLandmark);
              openLandmarkDialog(initialLandmark, city.name);
            }
          });
          store.setCameraState(controller.getMode(), controller.isPaused());
        }
      })
      .catch((err: unknown) => {
        if (requestId !== loadRequestTokenRef.current) return;
        hideTransitLoader();
        const message =
          err instanceof Error ? err.message : 'Failed to load city data';
        useHudStore.getState().setBannerMessage(message);
      });
  }, [
    cityId,
    landmarkId,
    manifestEntries,
    navigate,
    advanceCityTourTo,
    stopCityTour,
    showTransitLoader,
    hideTransitLoader,
    highlightLandmark,
    openLandmarkDialog,
  ]);

  const handleCityChange = useCallback(
    (nextCityId: string) => {
      if (nextCityId && nextCityId !== cityId) {
        navigate(`/city/${nextCityId}`);
      }
    },
    [cityId, navigate],
  );

  const handleLandmarkChange = useCallback(
    (nextLandmarkId: string) => {
      const city = activeCityRef.current;
      if (!city || !nextLandmarkId) return;
      navigate(`/city/${city.id}/${nextLandmarkId}`);
    },
    [navigate],
  );

  const handleModeChange = useCallback((mode: CameraMode) => {
    const controller = cameraControllerRef.current;
    if (!controller) return;
    controller.setMode(mode);
    useHudStore
      .getState()
      .setCameraState(controller.getMode(), controller.isPaused());
  }, []);

  const handleTogglePause = useCallback(() => {
    const controller = cameraControllerRef.current;
    if (!controller) return;
    const nextPaused = controller.togglePause();
    useHudStore.getState().setCameraState(controller.getMode(), nextPaused);
  }, []);

  const handleToggleIntel = useCallback(() => {
    const { dialogOpen, activeLandmark, activeCity, setDialogOpen } =
      useHudStore.getState();
    if (dialogOpen) {
      setDialogOpen(false);
    } else if (activeLandmark) {
      openLandmarkDialog(activeLandmark, activeCity?.name);
    }
  }, [openLandmarkDialog]);

  const handleSkipTourStop = useCallback(() => {
    if (tourStateRef.current.active) {
      advanceCityTourTo(tourStateRef.current.landmarkIndex + 1);
    }
  }, [advanceCityTourTo]);

  return (
    <>
      <div
        id="viewport"
        ref={viewportRef}
        aria-label="3D Photorealistic City Viewport"
      />

      {/* Cinematic Vignette Focus + Screen-Space HUD Brackets */}
      <div id="landmark-vignette" className="landmark-vignette" aria-hidden="true" />
      <div id="landmark-reticle" className="landmark-reticle" aria-hidden="true">
        <span className="reticle-corner tl" />
        <span className="reticle-corner tr" />
        <span className="reticle-corner bl" />
        <span className="reticle-corner br" />
        <span className="reticle-dot" />
        <div className="reticle-tag">
          <span className="reticle-leader" />
          <span id="reticle-label" className="reticle-label" />
        </div>
      </div>

      {/* Top HUD Bar */}
      <TopBar
        cityId={cityId}
        onCityChange={handleCityChange}
        onLandmarkChange={handleLandmarkChange}
        onModeChange={handleModeChange}
        onTogglePause={handleTogglePause}
        onToggleIntel={handleToggleIntel}
      />

      {/* Altitude Telemetry */}
      <Telemetry />

      {/* Error / Warning Banner */}
      {bannerMessage && (
        <div
          role="alert"
          className="fixed left-1/2 top-[78px] z-20 max-w-[min(640px,calc(100vw-36px))] -translate-x-1/2 rounded-lg border border-white/20 bg-amber-700/90 px-4 py-2.5 text-center text-[13px] text-white backdrop-blur-md"
        >
          {bannerMessage}
        </div>
      )}

      {/* Transit / Loading HUD */}
      <TransitLoader />

      {/* City Tour 10s Countdown HUD */}
      <TourTimer onSkipStop={handleSkipTourStop} />

      {/* Jarvis Landmark Intel Dialog (shadcn/ui Dialog) */}
      <IntelDialog />

      {/* Bottom-left: Touch Joystick on iPad/touch, Keyboard Hint on Desktop */}
      {isTouchDevice ? (
        <TouchJoystick onChange={handleJoystickChange} />
      ) : (
        <div className="pointer-events-none fixed bottom-4 left-4 z-10 rounded-md border border-sky-400/25 bg-[rgba(5,11,22,0.82)] px-3 py-1.5 text-[11px] text-sky-300/80 backdrop-blur-md">
          Drag to orbit &bull; Scroll to zoom &bull; WASD / Q / E to fly (Shift boost)
        </div>
      )}
    </>
  );
}

export default WorldTourView;
