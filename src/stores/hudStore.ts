import { create } from 'zustand';
import type { CameraMode } from '@/cameraController';
import type { CityManifestEntry, CityPreset, LandmarkPreset } from '@/cities';

export const TOUR_DWELL_SEC = 10;
export const CITY_TOUR_OPTION_VALUE = 'tour';

export interface TransitLoaderState {
  visible: boolean;
  phase: string;
  target: string;
  baseDetail: string;
  detail: string;
}

export interface TourTimerState {
  visible: boolean;
  stopNumber: number;
  totalStops: number;
  nextLandmarkName: string;
  remainingSec: number;
  paused: boolean;
}

export interface TelemetryState {
  altitude: number;
  visibleTiles: number;
  attributionText: string;
  logoUrl: string | null;
}

interface HudStoreState {
  manifestEntries: CityManifestEntry[];
  activeCity: CityPreset | null;
  selectedLandmarkId: string;
  activeLandmark: LandmarkPreset | null;
  dialogOpen: boolean;
  dialogStatus: string;
  cameraMode: CameraMode;
  paused: boolean;
  bannerMessage: string | null;
  transitLoader: TransitLoaderState;
  tourTimer: TourTimerState;
  telemetry: TelemetryState;
}

interface HudStoreActions {
  setManifestEntries: (entries: CityManifestEntry[]) => void;
  setActiveCity: (city: CityPreset | null) => void;
  setSelectedLandmarkId: (id: string) => void;
  setActiveLandmark: (landmark: LandmarkPreset | null) => void;
  setDialogOpen: (open: boolean) => void;
  setDialogStatus: (status: string) => void;
  openLandmarkDialog: (landmark: LandmarkPreset, cityName?: string) => void;
  setCameraState: (mode: CameraMode, paused: boolean) => void;
  setBannerMessage: (message: string | null) => void;
  showTransitLoader: (phase: string, target: string, detail: string) => void;
  hideTransitLoader: () => void;
  updateTransitLoaderDetail: (detail: string) => void;
  syncTourTimer: (next: TourTimerState) => void;
  hideTourTimer: () => void;
  syncTelemetry: (next: TelemetryState) => void;
  resetHud: () => void;
}

export type HudStore = HudStoreState & HudStoreActions;

const INITIAL_TRANSIT_LOADER: TransitLoaderState = {
  visible: false,
  phase: 'CALIBRATING VECTOR',
  target: 'Loading...',
  baseDetail: 'Streaming photorealistic 3D tiles',
  detail: 'Streaming photorealistic 3D tiles',
};

const INITIAL_TOUR_TIMER: TourTimerState = {
  visible: false,
  stopNumber: 1,
  totalStops: 4,
  nextLandmarkName: '',
  remainingSec: TOUR_DWELL_SEC,
  paused: false,
};

const INITIAL_TELEMETRY: TelemetryState = {
  altitude: 0,
  visibleTiles: 0,
  attributionText: 'Map data © Google',
  logoUrl: null,
};

const INITIAL_DIALOG_STATUS = 'TARGET LOCKED // TELEMETRY';

export const useHudStore = create<HudStore>((set) => ({
  manifestEntries: [],
  activeCity: null,
  selectedLandmarkId: '',
  activeLandmark: null,
  dialogOpen: false,
  dialogStatus: INITIAL_DIALOG_STATUS,
  cameraMode: 'flythrough',
  paused: false,
  bannerMessage: null,
  transitLoader: INITIAL_TRANSIT_LOADER,
  tourTimer: INITIAL_TOUR_TIMER,
  telemetry: INITIAL_TELEMETRY,

  setManifestEntries: (manifestEntries) => set({ manifestEntries }),
  setActiveCity: (activeCity) => set({ activeCity }),
  setSelectedLandmarkId: (selectedLandmarkId) => set({ selectedLandmarkId }),
  setActiveLandmark: (activeLandmark) => set({ activeLandmark }),
  setDialogOpen: (dialogOpen) => set({ dialogOpen }),
  setDialogStatus: (dialogStatus) => set({ dialogStatus }),

  openLandmarkDialog: (landmark, cityName) =>
    set({
      activeLandmark: landmark,
      dialogStatus: cityName
        ? `${cityName.toUpperCase()} // TARGET LOCKED`
        : INITIAL_DIALOG_STATUS,
      dialogOpen: true,
    }),

  setCameraState: (cameraMode, paused) =>
    set((state) =>
      state.cameraMode === cameraMode && state.paused === paused
        ? state
        : { cameraMode, paused },
    ),

  setBannerMessage: (bannerMessage) => set({ bannerMessage }),

  showTransitLoader: (phase, target, detail) =>
    set({
      transitLoader: {
        visible: true,
        phase,
        target,
        baseDetail: detail,
        detail,
      },
    }),

  hideTransitLoader: () =>
    set((state) =>
      state.transitLoader.visible
        ? { transitLoader: { ...state.transitLoader, visible: false } }
        : state,
    ),

  updateTransitLoaderDetail: (detail) =>
    set((state) =>
      state.transitLoader.detail === detail
        ? state
        : { transitLoader: { ...state.transitLoader, detail } },
    ),

  syncTourTimer: (next) =>
    set((state) => {
      const roundedRemaining = Math.round(next.remainingSec * 10) / 10;
      const prev = state.tourTimer;
      if (
        prev.visible === next.visible &&
        prev.stopNumber === next.stopNumber &&
        prev.totalStops === next.totalStops &&
        prev.nextLandmarkName === next.nextLandmarkName &&
        prev.paused === next.paused &&
        prev.remainingSec === roundedRemaining
      ) {
        return state;
      }
      return {
        tourTimer: {
          ...next,
          remainingSec: roundedRemaining,
        },
      };
    }),

  hideTourTimer: () =>
    set((state) =>
      state.tourTimer.visible
        ? { tourTimer: { ...state.tourTimer, visible: false } }
        : state,
    ),

  syncTelemetry: (next) =>
    set((state) => {
      const prev = state.telemetry;
      if (
        prev.altitude === next.altitude &&
        prev.visibleTiles === next.visibleTiles &&
        prev.attributionText === next.attributionText &&
        prev.logoUrl === next.logoUrl
      ) {
        return state;
      }
      return { telemetry: next };
    }),

  resetHud: () =>
    set({
      activeCity: null,
      selectedLandmarkId: '',
      activeLandmark: null,
      dialogOpen: false,
      dialogStatus: INITIAL_DIALOG_STATUS,
      cameraMode: 'flythrough',
      paused: false,
      bannerMessage: null,
      transitLoader: INITIAL_TRANSIT_LOADER,
      tourTimer: INITIAL_TOUR_TIMER,
      telemetry: INITIAL_TELEMETRY,
    }),
}));
