import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Home } from 'lucide-react';
import * as THREE from 'three';
import {
  fetchCityData,
  fetchCityManifest,
  getFeaturedLandmark,
  type CityManifestEntry,
  type CityPreset,
  type LandmarkPreset,
} from '@/cities';
import { FlythroughCameraController, type CameraMode } from '@/cameraController';
import { buildEcefToLocalYUpMatrix, geoToLocalYUp } from '@/geoFrame';
import { LandmarkHighlight } from '@/landmarkHighlight';
import { TilesManager } from '@/tilesManager';
import { JarvisOrb } from '@/components/JarvisOrb';
import { TouchJoystick } from '@/components/TouchJoystick';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
const DEFAULT_CITY_ID = 'paris';
const TOUR_DWELL_SEC = 10;
const CITY_TOUR_OPTION_VALUE = 'tour';
const RING_CIRCUMFERENCE = 2 * Math.PI * 16;

interface CityTourState {
  active: boolean;
  landmarkIndex: number;
  phase: 'transit' | 'dwell';
  dwellRemainingSec: number;
  lastDisplayedSec: number;
}

interface TransitLoaderState {
  visible: boolean;
  phase: string;
  target: string;
  baseDetail: string;
  detail: string;
}

interface TourTimerState {
  visible: boolean;
  stopNumber: number;
  totalStops: number;
  nextLandmarkName: string;
  remainingSec: number;
  paused: boolean;
}

interface TelemetryState {
  altitude: number;
  visibleTiles: number;
  attributionText: string;
  logoUrl: string | null;
}

function formatCoords(lat: number, lon: number, decimals = 3): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(decimals)}° ${latDir}, ${Math.abs(lon).toFixed(decimals)}° ${lonDir}`;
}

export function WorldTourView() {
  const { cityId, landmarkId } = useParams<{
    cityId: string;
    landmarkId?: string;
  }>();
  const navigate = useNavigate();

  const [manifestEntries, setManifestEntries] = useState<CityManifestEntry[]>([]);
  const [activeCity, setActiveCity] = useState<CityPreset | null>(null);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string>('');
  const [activeLandmark, setActiveLandmark] = useState<LandmarkPreset | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogStatus, setDialogStatus] = useState('TARGET LOCKED // TELEMETRY');
  const [cameraMode, setCameraMode] = useState<CameraMode>('flythrough');
  const [paused, setPaused] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const [transitLoader, setTransitLoader] = useState<TransitLoaderState>({
    visible: false,
    phase: 'CALIBRATING VECTOR',
    target: 'Loading...',
    baseDetail: 'Streaming photorealistic 3D tiles',
    detail: 'Streaming photorealistic 3D tiles',
  });

  const [tourTimer, setTourTimer] = useState<TourTimerState>({
    visible: false,
    stopNumber: 1,
    totalStops: 4,
    nextLandmarkName: '',
    remainingSec: TOUR_DWELL_SEC,
    paused: false,
  });

  const [telemetry, setTelemetry] = useState<TelemetryState>({
    altitude: 0,
    visibleTiles: 0,
    attributionText: 'Map data © Google',
    logoUrl: null,
  });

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

  // Group cities alphabetically by country for the shadcn Select dropdown
  const groupedCities = useMemo(() => {
    const byCountry = new Map<string, CityManifestEntry[]>();
    for (const city of manifestEntries) {
      const list = byCountry.get(city.country) ?? [];
      list.push(city);
      byCountry.set(city.country, list);
    }
    return Array.from(byCountry.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([country, cities]) => ({
        country,
        cities: cities.sort((a, b) => a.name.localeCompare(b.name)),
      }));
  }, [manifestEntries]);

  const stopCityTour = useCallback(() => {
    tourStateRef.current.active = false;
    tourStateRef.current.lastDisplayedSec = -1;
    setTourTimer((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  }, []);

  const showTransitLoader = useCallback(
    (phase: string, target: string, detail: string) => {
      loaderActiveRef.current = true;
      loaderBaseDetailRef.current = detail;
      setTransitLoader({
        visible: true,
        phase,
        target,
        baseDetail: detail,
        detail,
      });
    },
    [],
  );

  const hideTransitLoader = useCallback(() => {
    loaderActiveRef.current = false;
    setTransitLoader((prev) => (prev.visible ? { ...prev, visible: false } : prev));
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
      setActiveLandmark(landmark);
      setDialogStatus(
        cityName
          ? `${cityName.toUpperCase()} // TARGET LOCKED`
          : 'TARGET LOCKED // TELEMETRY',
      );
      setDialogOpen(true);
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

      tourStateRef.current = {
        active: true,
        landmarkIndex: safeIdx,
        phase: 'transit',
        dwellRemainingSec: TOUR_DWELL_SEC,
        lastDisplayedSec: -1,
      };

      setDialogOpen(false);
      setTourTimer((prev) => ({ ...prev, visible: false }));
      landmarkHighlightRef.current?.clear();
      setActiveLandmark(landmark);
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
      setCameraMode(controller.getMode());
      setPaused(controller.isPaused());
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
        setCameraMode(mode);
        setPaused(cameraController.isPaused());
      },
    );
    cameraControllerRef.current = cameraController;

    const tilesManager = new TilesManager(
      scene,
      camera,
      renderer,
      API_KEY,
      (errorMessage) => {
        setBannerMessage(`3D Tiles error: ${errorMessage}`);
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

        if (now - lastHudSyncTime > 90) {
          setTourTimer({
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
          setDialogStatus(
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

        setTelemetry((prev) =>
          prev.altitude === alt &&
          prev.visibleTiles === stats.visibleTiles &&
          prev.attributionText === attrText &&
          prev.logoUrl === stats.logoUrl
            ? prev
            : {
                altitude: alt,
                visibleTiles: stats.visibleTiles,
                attributionText: attrText,
                logoUrl: stats.logoUrl,
              },
        );

        if (loaderActiveRef.current) {
          const pct = Math.round(stats.loadProgress * 100);
          const nextDetail =
            stats.visibleTiles > 0
              ? `${loaderBaseDetailRef.current} • ${stats.visibleTiles} tiles (${pct}%)`
              : loaderBaseDetailRef.current;
          setTransitLoader((prev) =>
            prev.detail === nextDetail ? prev : { ...prev, detail: nextDetail },
          );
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
    };
  }, [advanceCityTourTo, hideTransitLoader, stopCityTour]);

  // Fetch city manifest once
  useEffect(() => {
    let cancelled = false;
    fetchCityManifest()
      .then((manifest) => {
        if (!cancelled) {
          setManifestEntries(manifest.cities);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const message =
            err instanceof Error ? err.message : 'Failed to load city manifest';
          setBannerMessage(message);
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

      if (landmarkId === CITY_TOUR_OPTION_VALUE) {
        if (loadedLandmarkIdRef.current === CITY_TOUR_OPTION_VALUE && tourStateRef.current.active) {
          return;
        }
        loadedLandmarkIdRef.current = CITY_TOUR_OPTION_VALUE;
        setSelectedLandmarkId(CITY_TOUR_OPTION_VALUE);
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
      setDialogOpen(false);
      setTourTimer((prev) => ({ ...prev, visible: false }));
      landmarkHighlightRef.current?.clear();
      setSelectedLandmarkId(targetLandmark.id);
      setActiveLandmark(targetLandmark);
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
      setCameraMode(controller.getMode());
      setPaused(controller.isPaused());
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
    setDialogOpen(false);
    landmarkHighlightRef.current?.clear();
    showTransitLoader(
      'LOADING SECTOR // 3D TILES',
      `${entry.name}, ${entry.country}`,
      'Streaming photorealistic geometry',
    );

    fetchCityData(entry)
      .then((city) => {
        if (requestId !== loadRequestTokenRef.current) return;

        activeCityRef.current = city;
        loadedCityIdRef.current = city.id;
        setActiveCity(city);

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
          setBannerMessage(
            'Missing VITE_GOOGLE_MAPS_API_KEY in .env — add your Google Cloud Map Tiles API key and restart Vite.',
          );
        } else {
          setBannerMessage(null);
        }

        const controller = cameraControllerRef.current;
        const tiles = tilesManagerRef.current;
        tiles?.loadCity(city);

        if (isTourRoute) {
          loadedLandmarkIdRef.current = CITY_TOUR_OPTION_VALUE;
          setSelectedLandmarkId(CITY_TOUR_OPTION_VALUE);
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

        setSelectedLandmarkId(initialLandmark.id);
        setActiveLandmark(initialLandmark);

        if (controller) {
          controller.setCity(city, initialLandmark, () => {
            if (requestId === loadRequestTokenRef.current) {
              hideTransitLoader();
              highlightLandmark(initialLandmark);
              openLandmarkDialog(initialLandmark, city.name);
            }
          });
          setCameraMode(controller.getMode());
          setPaused(controller.isPaused());
        }
      })
      .catch((err: unknown) => {
        if (requestId !== loadRequestTokenRef.current) return;
        hideTransitLoader();
        const message =
          err instanceof Error ? err.message : 'Failed to load city data';
        setBannerMessage(message);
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

  const handleCityChange = (nextCityId: string) => {
    if (nextCityId && nextCityId !== cityId) {
      navigate(`/city/${nextCityId}`);
    }
  };

  const handleLandmarkChange = (nextLandmarkId: string) => {
    const city = activeCityRef.current;
    if (!city || !nextLandmarkId) return;
    navigate(`/city/${city.id}/${nextLandmarkId}`);
  };

  const handleModeChange = (mode: CameraMode) => {
    const controller = cameraControllerRef.current;
    if (!controller) return;
    controller.setMode(mode);
    setCameraMode(controller.getMode());
    setPaused(controller.isPaused());
  };

  const handleTogglePause = () => {
    const controller = cameraControllerRef.current;
    if (!controller) return;
    const nextPaused = controller.togglePause();
    setCameraMode(controller.getMode());
    setPaused(nextPaused);
  };

  const handleToggleIntel = () => {
    if (dialogOpen) {
      setDialogOpen(false);
    } else if (activeLandmark) {
      openLandmarkDialog(activeLandmark, activeCity?.name);
    }
  };

  const handleSkipTourStop = () => {
    if (tourStateRef.current.active) {
      advanceCityTourTo(tourStateRef.current.landmarkIndex + 1);
    }
  };

  const ringProgressOffset = useMemo(() => {
    const ratio = Math.min(1, Math.max(0, tourTimer.remainingSec / TOUR_DWELL_SEC));
    return (RING_CIRCUMFERENCE * (1 - ratio)).toFixed(2);
  }, [tourTimer.remainingSec]);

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
      <header className="pointer-events-none fixed inset-x-4 top-4 z-10 flex flex-nowrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex min-w-0 flex-nowrap items-center gap-2 rounded-lg border border-sky-400/30 bg-[rgba(5,11,22,0.86)] px-2.5 py-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.35)] backdrop-blur-xl">
          <Link
            to="/"
            aria-label="Back to all cities"
            title="Back to all cities"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-sky-400/25 bg-sky-400/10 text-sky-300 transition-colors hover:border-sky-400/60 hover:bg-sky-400/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
          >
            <Home className="size-4" />
          </Link>

          {/* Categorized City Select (shadcn/ui) */}
          <Select
            value={activeCity?.id ?? cityId ?? ''}
            onValueChange={handleCityChange}
          >
            <SelectTrigger aria-label="Select city" className="h-8 w-[140px] min-w-0 lg:w-[165px]">
              <SelectValue placeholder="Select city" />
            </SelectTrigger>
            <SelectContent>
              {groupedCities.map(({ country, cities }, idx) => (
                <Fragment key={country}>
                  {idx > 0 && <SelectSeparator />}
                  <SelectGroup>
                    <SelectLabel>{country}</SelectLabel>
                    {cities.map((city) => (
                      <SelectItem key={city.id} value={city.id}>
                        {city.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </Fragment>
              ))}
            </SelectContent>
          </Select>

          {/* Landmark Select (shadcn/ui) */}
          <Select
            value={selectedLandmarkId}
            onValueChange={handleLandmarkChange}
            disabled={!activeCity}
          >
            <SelectTrigger aria-label="Select landmark" className="h-8 w-[180px] min-w-0 lg:w-[220px]">
              <SelectValue placeholder="Select landmark" />
            </SelectTrigger>
            <SelectContent>
              {activeCity && (
                <>
                  <SelectItem value={CITY_TOUR_OPTION_VALUE}>
                    All Landmarks ({activeCity.name} Tour)
                  </SelectItem>
                  <SelectSeparator />
                  {activeCity.landmarks.map((landmark) => (
                    <SelectItem key={landmark.id} value={landmark.id}>
                      {landmark.id === activeCity.featuredLandmarkId
                        ? `★ ${landmark.name}`
                        : landmark.name}
                    </SelectItem>
                  ))}
                </>
              )}
            </SelectContent>
          </Select>

          {/* Action Buttons (shadcn/ui) */}
          <Button
            type="button"
            size="sm"
            variant={cameraMode === 'flythrough' ? 'default' : 'hud'}
            onClick={() => handleModeChange('flythrough')}
          >
            Flythrough
          </Button>
          <Button
            type="button"
            size="sm"
            variant={cameraMode === 'orbit' ? 'default' : 'hud'}
            onClick={() => handleModeChange('orbit')}
          >
            Free Orbit
          </Button>
          <Button
            type="button"
            size="sm"
            variant="hud"
            disabled={cameraMode !== 'flythrough'}
            onClick={handleTogglePause}
          >
            {paused ? 'Resume' : 'Pause'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={dialogOpen ? 'default' : 'hud'}
            disabled={!activeLandmark}
            onClick={handleToggleIntel}
          >
            Intel
          </Button>
        </div>
      </header>

      {/* Altitude Telemetry */}
      <div className="pointer-events-none fixed left-4 top-[72px] z-10 flex items-center rounded-lg border border-sky-400/30 bg-[rgba(5,11,22,0.86)] px-3 py-1.5 font-mono text-[11px] tracking-[0.06em] text-sky-300/80 tabular-nums shadow-[0_8px_28px_rgba(0,0,0,0.35)] backdrop-blur-xl">
        <span>
          ALT <strong className="ml-1 font-semibold text-sky-50">{telemetry.altitude} m</strong>
        </span>
      </div>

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
      {transitLoader.visible && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[66px] left-1/2 z-[18] flex w-[min(460px,calc(100vw-36px))] min-w-[min(360px,calc(100vw-36px))] -translate-x-1/2 items-center gap-4 rounded border border-sky-400/35 bg-gradient-to-b from-[rgba(4,11,22,0.9)] to-[rgba(5,14,28,0.86)] px-4 py-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.48),0_0_22px_rgba(14,165,233,0.2)] backdrop-blur-xl"
        >
          <div className="relative grid h-[42px] w-[42px] shrink-0 place-items-center" aria-hidden="true">
            <span className="ring-outer absolute inset-0 rounded-full border-2 border-transparent border-r-sky-400/35 border-t-sky-300" />
            <span className="ring-inner absolute inset-[7px] rounded-full border-2 border-transparent border-b-sky-400 border-l-sky-300/45" />
            <span className="jarvis-pulse h-[7px] w-[7px] rounded-full bg-sky-300 shadow-[0_0_12px_#38bdf8]" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-sky-300">
              {transitLoader.phase}
            </span>
            <strong className="truncate text-[15px] font-bold text-sky-50">
              {transitLoader.target}
            </strong>
            <span className="truncate font-mono text-[11px] text-sky-300/75">
              {transitLoader.detail}
            </span>
            <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-sky-400/15" aria-hidden="true">
              <div className="transit-bar-fill h-full w-[35%] rounded-full bg-gradient-to-r from-sky-400/25 to-sky-300" />
            </div>
          </div>
        </div>
      )}

      {/* City Tour 10s Countdown HUD */}
      {tourTimer.visible && (
        <div
          role="status"
          aria-live="off"
          className="fixed bottom-[66px] left-1/2 z-[16] flex min-w-[min(340px,calc(100vw-36px))] -translate-x-1/2 items-center gap-3.5 rounded-md border border-sky-400/35 bg-gradient-to-b from-[rgba(4,11,22,0.9)] to-[rgba(5,14,28,0.86)] px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.45),0_0_20px_rgba(14,165,233,0.16)] backdrop-blur-xl"
        >
          <div className="relative grid h-10 w-10 shrink-0 place-items-center" aria-hidden="true">
            <svg viewBox="0 0 40 40" className="h-10 w-10 -rotate-90">
              <circle
                cx="20"
                cy="20"
                r="16"
                fill="none"
                stroke="rgba(56, 189, 248, 0.18)"
                strokeWidth="3"
              />
              <circle
                cx="20"
                cy="20"
                r="16"
                fill="none"
                stroke="#7dd3fc"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE.toFixed(2)}
                strokeDashoffset={ringProgressOffset}
                className="drop-shadow-[0_0_5px_rgba(56,189,248,0.7)]"
              />
            </svg>
            <span className="absolute font-mono text-[13px] font-bold tabular-nums text-sky-50">
              {Math.ceil(tourTimer.remainingSec)}
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-sky-300">
              {tourTimer.paused
                ? `CITY TOUR // STOP ${tourTimer.stopNumber} OF ${tourTimer.totalStops} (PAUSED)`
                : `CITY TOUR // STOP ${tourTimer.stopNumber} OF ${tourTimer.totalStops}`}
            </span>
            <strong className="truncate text-[13px] font-semibold text-sky-50">
              Next: {tourTimer.nextLandmarkName}
            </strong>
          </div>
          <Button
            type="button"
            variant="hud"
            size="sm"
            onClick={handleSkipTourStop}
            className="shrink-0"
          >
            Next &#9656;
          </Button>
        </div>
      )}

      {/* Jarvis Landmark Intel Dialog (shadcn/ui Dialog) */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen} modal={false}>
        <DialogContent
          showOverlay={false}
          hideDefaultClose
          onInteractOutside={(e) => e.preventDefault()}
          className="jarvis-dialog-panel right-4 top-[72px] max-h-[calc(100vh-88px)] w-[min(350px,calc(100vw-32px))] overflow-y-auto rounded-[2px] px-5 pb-4 pt-4"
        >
          <div className="jarvis-corner tl" aria-hidden="true" />
          <div className="jarvis-corner tr" aria-hidden="true" />
          <div className="jarvis-corner bl" aria-hidden="true" />
          <div className="jarvis-corner br" aria-hidden="true" />

          <div className="flex items-center gap-2 font-mono text-[10px] font-semibold tracking-[0.16em] text-sky-300">
            <span
              className="jarvis-pulse h-[7px] w-[7px] rounded-full bg-sky-400 shadow-[0_0_10px_#38bdf8]"
              aria-hidden="true"
            />
            <span>{dialogStatus}</span>
          </div>

          {activeLandmark && (
            <>
              <div className="flex items-center gap-3.5">
                <JarvisOrb size={74} />
                <DialogHeader className="min-w-0 flex-1 items-start gap-1.5">
                  <DialogTitle>{activeLandmark.name}</DialogTitle>
                  <span className="rounded-[3px] bg-emerald-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-teal-300">
                    {activeLandmark.category}
                  </span>
                </DialogHeader>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-0.5 border-l-2 border-sky-400/60 bg-sky-400/[0.06] px-2.5 py-2">
                  <span className="font-mono text-[9px] tracking-[0.14em] text-sky-300/75">
                    BUILT
                  </span>
                  <strong className="font-mono text-[13px] font-semibold tabular-nums text-sky-50">
                    {activeLandmark.yearBuilt}
                  </strong>
                </div>
                <div className="flex flex-col gap-0.5 border-l-2 border-sky-400/60 bg-sky-400/[0.06] px-2.5 py-2">
                  <span className="font-mono text-[9px] tracking-[0.14em] text-sky-300/75">
                    ELEVATION
                  </span>
                  <strong className="font-mono text-[13px] font-semibold tabular-nums text-sky-50">
                    {activeLandmark.heightMeters} m
                  </strong>
                </div>
                <div className="col-span-2 flex flex-col gap-0.5 border-l-2 border-sky-400/60 bg-sky-400/[0.06] px-2.5 py-2">
                  <span className="font-mono text-[9px] tracking-[0.14em] text-sky-300/75">
                    COORDINATES
                  </span>
                  <strong className="font-mono text-[13px] font-semibold tabular-nums text-sky-50">
                    {formatCoords(activeLandmark.lat, activeLandmark.lon, 4)}
                  </strong>
                </div>
              </div>

              <DialogDescription>{activeLandmark.summary}</DialogDescription>

              <div className="flex flex-col gap-2 border-t border-sky-400/20 pt-3">
                <span className="font-mono text-[9.5px] font-semibold tracking-[0.16em] text-sky-300">
                  INTEL BRIEFING
                </span>
                <ul className="flex list-none flex-col gap-1.5 text-[12.5px] leading-snug text-sky-100/85">
                  {activeLandmark.funFacts.map((fact) => (
                    <li
                      key={fact}
                      className="relative pl-3.5 before:absolute before:left-0 before:top-[7px] before:h-[5px] before:w-[5px] before:rounded-full before:bg-sky-400 before:shadow-[0_0_6px_#38bdf8]"
                    >
                      {fact}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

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
