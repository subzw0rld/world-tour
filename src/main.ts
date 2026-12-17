import * as THREE from 'three';
import {
  fetchCityData,
  fetchCityManifest,
  getFeaturedLandmark,
  type CityManifestEntry,
  type CityPreset,
  type LandmarkPreset,
} from './cities';
import { FlythroughCameraController } from './cameraController';
import { buildEcefToLocalYUpMatrix, geoToLocalYUp } from './geoFrame';
import { CITY_TOUR_OPTION_VALUE, HudController } from './hud';
import { LandmarkHighlight } from './landmarkHighlight';
import { TilesManager } from './tilesManager';
import './style.css';

const API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
const TOUR_DWELL_SEC = 10;

interface CityTourState {
  active: boolean;
  landmarkIndex: number;
  phase: 'transit' | 'dwell';
  dwellRemainingSec: number;
  lastDisplayedSec: number;
}

async function bootstrap(): Promise<void> {
  const container = document.getElementById('viewport');
  if (!container) {
    throw new Error('Missing #viewport container');
  }

  // Scene with atmospheric sky and FogExp2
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
  container.appendChild(renderer.domElement);

  let manifestEntries: CityManifestEntry[] = [];
  let activeCity: CityPreset | null = null;
  let activeEcefToLocal = new THREE.Matrix4();
  let loadRequestToken = 0;

  const tourState: CityTourState = {
    active: false,
    landmarkIndex: 0,
    phase: 'transit',
    dwellRemainingSec: TOUR_DWELL_SEC,
    lastDisplayedSec: -1,
  };

  const landmarkHighlight = new LandmarkHighlight();

  const hud = new HudController({
    onSelectCity: (cityId) => {
      void switchCity(cityId);
    },
    onSelectLandmark: (landmarkId) => {
      selectLandmark(landmarkId);
    },
    onModeChange: (mode) => {
      cameraController.setMode(mode);
      hud.setMode(cameraController.getMode(), cameraController.isPaused());
    },
    onTogglePause: () => {
      const paused = cameraController.togglePause();
      hud.setMode(cameraController.getMode(), paused);
    },
    onSkipTourStop: () => {
      if (tourState.active) {
        advanceCityTourTo(tourState.landmarkIndex + 1);
      }
    },
  });

  const cameraController = new FlythroughCameraController(
    camera,
    renderer.domElement,
    (mode) => {
      if (mode === 'orbit') {
        stopCityTour();
        hud.hideTransitLoader();
      }
      hud.setMode(mode, cameraController.isPaused());
    },
  );

  const tilesManager = new TilesManager(
    scene,
    camera,
    renderer,
    API_KEY,
    (errorMessage) => {
      hud.showBanner(`3D Tiles error: ${errorMessage}`);
    },
  );

  function stopCityTour(): void {
    tourState.active = false;
    tourState.lastDisplayedSec = -1;
    hud.hideTourTimer();
  }

  function highlightLandmark(landmark: LandmarkPreset): void {
    const localPos = geoToLocalYUp(
      landmark.lat,
      landmark.lon,
      landmark.altitude,
      activeEcefToLocal,
    );
    landmarkHighlight.focus(
      localPos,
      landmark.name,
      landmark.orbitRadius,
      landmark.heightMeters,
      landmark.lookAtHeight,
    );
  }

  function formatCoords(lat: number, lon: number): string {
    const latDir = lat >= 0 ? 'N' : 'S';
    const lonDir = lon >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(3)}°${latDir}, ${Math.abs(lon).toFixed(3)}°${lonDir}`;
  }

  function advanceCityTourTo(index: number): void {
    if (!activeCity || activeCity.landmarks.length === 0) return;

    const total = activeCity.landmarks.length;
    const safeIdx = ((index % total) + total) % total;
    const landmark = activeCity.landmarks[safeIdx];
    const targetCityName = activeCity.name;
    const requestId = ++loadRequestToken;

    tourState.active = true;
    tourState.landmarkIndex = safeIdx;
    tourState.phase = 'transit';
    tourState.dwellRemainingSec = TOUR_DWELL_SEC;
    tourState.lastDisplayedSec = -1;

    hud.hideLandmarkDialog();
    hud.hideTourTimer();
    landmarkHighlight.clear();
    hud.setActiveLandmark(landmark, targetCityName);
    hud.showTransitLoader(
      `CITY TOUR (${safeIdx + 1}/${total}) // NEXT DESTINATION`,
      landmark.name,
      `Approaching ${formatCoords(landmark.lat, landmark.lon)}`,
    );

    cameraController.flyToLandmark(landmark, () => {
      if (requestId !== loadRequestToken || !tourState.active) return;

      tourState.phase = 'dwell';
      tourState.dwellRemainingSec = TOUR_DWELL_SEC;
      tourState.lastDisplayedSec = -1;

      hud.hideTransitLoader();
      highlightLandmark(landmark);
      hud.showLandmarkDialog(landmark, targetCityName);
    });
    hud.setMode(cameraController.getMode(), cameraController.isPaused());
  }

  function selectLandmark(landmarkId: string): void {
    if (!activeCity) return;

    // Immediately blur out and dismiss dialog while in transit
    hud.hideLandmarkDialog();
    hud.hideTourTimer();
    landmarkHighlight.clear();

    if (landmarkId === CITY_TOUR_OPTION_VALUE) {
      advanceCityTourTo(0);
      return;
    }

    stopCityTour();
    const landmark = activeCity.landmarks.find((l) => l.id === landmarkId);
    if (!landmark) return;

    const targetCityName = activeCity.name;
    const requestId = ++loadRequestToken;
    hud.setActiveLandmark(landmark, targetCityName);

    hud.showTransitLoader(
      `${targetCityName.toUpperCase()} // IN TRANSIT`,
      landmark.name,
      `Locking ${formatCoords(landmark.lat, landmark.lon)}`,
    );

    cameraController.flyToLandmark(landmark, () => {
      if (requestId === loadRequestToken) {
        hud.hideTransitLoader();
        highlightLandmark(landmark);
        hud.showLandmarkDialog(landmark, targetCityName);
      }
    });
    hud.setMode(cameraController.getMode(), cameraController.isPaused());
  }

  async function switchCity(cityId: string): Promise<void> {
    const entry =
      manifestEntries.find((c) => c.id === cityId) ?? manifestEntries[0];
    if (!entry) return;

    // Immediately blur out dialog, stop any active tour, and show animated transit loader
    stopCityTour();
    hud.hideLandmarkDialog();
    hud.hideTourTimer();
    landmarkHighlight.clear();
    hud.showTransitLoader(
      'LOADING SECTOR // 3D TILES',
      `${entry.name}, ${entry.country}`,
      'Streaming photorealistic geometry',
    );
    const requestId = ++loadRequestToken;

    try {
      const city = await fetchCityData(entry);
      if (requestId !== loadRequestToken) return;

      activeCity = city;
      buildEcefToLocalYUpMatrix(
        city.lat,
        city.lon,
        city.altitude,
        activeEcefToLocal,
      );
      const featured = getFeaturedLandmark(city);

      if (!API_KEY) {
        hud.showBanner(
          'Missing VITE_GOOGLE_MAPS_API_KEY in .env — add your Google Cloud Map Tiles API key and restart Vite.',
        );
      } else {
        hud.showBanner(null);
      }

      hud.showTransitLoader(
        `${city.name.toUpperCase()} // APPROACHING`,
        featured.name,
        'Streaming 3D tiles & calibrating ENU frame',
      );

      // Render city anchored on its featured landmark; reveal Jarvis dialog & highlight on arrival
      hud.setLandmarkList(city, featured.id);
      hud.setActiveLandmark(featured, city.name);
      cameraController.setCity(city, featured, () => {
        if (requestId === loadRequestToken) {
          hud.hideTransitLoader();
          highlightLandmark(featured);
          hud.showLandmarkDialog(featured, city.name);
        }
      });
      tilesManager.loadCity(city);
      hud.setMode(cameraController.getMode(), cameraController.isPaused());
    } catch (err) {
      hud.hideTransitLoader();
      const message =
        err instanceof Error ? err.message : 'Failed to load city data';
      hud.showBanner(message);
    }
  }

  try {
    const manifest = await fetchCityManifest();
    manifestEntries = manifest.cities;
    const defaultCity =
      manifestEntries.find((c) => c.id === 'paris') ?? manifestEntries[0];
    hud.setCityList(manifestEntries, defaultCity?.id);
    if (defaultCity) {
      await switchCity(defaultCity.id);
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to load city manifest';
    hud.showBanner(message);
  }

  const handleResize = (): void => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    tilesManager.setResolution();
  };
  window.addEventListener('resize', handleResize);

  const clock = new THREE.Clock();
  let rafId = 0;

  const animate = (): void => {
    rafId = requestAnimationFrame(animate);
    const dt = clock.getDelta();

    cameraController.update(dt);
    tilesManager.update();
    landmarkHighlight.update(camera);

    // Guided city tour: dwell 10s at each destination, then advance to the next
    if (tourState.active && tourState.phase === 'dwell' && activeCity) {
      const paused = cameraController.isPaused();
      if (!paused) {
        tourState.dwellRemainingSec -= dt;
      }

      const total = activeCity.landmarks.length;
      const nextLandmark =
        activeCity.landmarks[(tourState.landmarkIndex + 1) % total];

      hud.updateTourTimer(
        tourState.landmarkIndex + 1,
        total,
        nextLandmark.name,
        tourState.dwellRemainingSec,
        TOUR_DWELL_SEC,
        paused,
      );

      const secsLeft = Math.max(0, Math.ceil(tourState.dwellRemainingSec));
      if (secsLeft !== tourState.lastDisplayedSec) {
        tourState.lastDisplayedSec = secsLeft;
        hud.setDialogStatus(
          `STOP ${tourState.landmarkIndex + 1}/${total} • NEXT: ${nextLandmark.name.toUpperCase()} (${secsLeft}s)`,
        );
      }

      if (!paused && tourState.dwellRemainingSec <= 0) {
        advanceCityTourTo(tourState.landmarkIndex + 1);
      }
    }

    renderer.render(scene, camera);
    hud.updateTelemetry(cameraController.getAltitude(), tilesManager.getStats());
  };

  animate();

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', handleResize);
    landmarkHighlight.dispose();
    cameraController.dispose();
    tilesManager.disposeAll();
    renderer.dispose();
  });
}

void bootstrap();
