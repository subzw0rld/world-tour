import type { CameraMode } from './cameraController';
import type { CityManifestEntry, CityPreset, LandmarkPreset } from './cities';
import type { TilesStats } from './tilesManager';

export const CITY_TOUR_OPTION_VALUE = '__city_tour__';

export interface HudCallbacks {
  onSelectCity: (cityId: string) => void;
  onSelectLandmark: (landmarkId: string) => void;
  onModeChange: (mode: CameraMode) => void;
  onTogglePause: () => void;
  onSkipTourStop: () => void;
}

export class HudController {
  private readonly citySelect: HTMLSelectElement;
  private readonly landmarkSelect: HTMLSelectElement;
  private readonly flythroughBtn: HTMLButtonElement;
  private readonly orbitBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly intelBtn: HTMLButtonElement;
  private readonly altitudeEl: HTMLElement;
  private readonly tilesCountEl: HTMLElement;
  private readonly attributionTextEl: HTMLElement;
  private readonly attributionLogoEl: HTMLImageElement;
  private readonly statusBannerEl: HTMLElement;

  // Jarvis-style Landmark Dialog elements
  private readonly dialogEl: HTMLDialogElement;
  private readonly dialogCloseBtn: HTMLButtonElement;
  private readonly dialogStatusEl: HTMLElement;
  private readonly dialogTitleEl: HTMLElement;
  private readonly dialogCategoryEl: HTMLElement;
  private readonly dialogYearEl: HTMLElement;
  private readonly dialogHeightEl: HTMLElement;
  private readonly dialogCoordsEl: HTMLElement;
  private readonly dialogSummaryEl: HTMLElement;
  private readonly dialogFactsEl: HTMLUListElement;

  // Transit / Loading HUD elements
  private readonly transitLoaderEl: HTMLElement;
  private readonly transitPhaseEl: HTMLElement;
  private readonly transitTargetEl: HTMLElement;
  private readonly transitDetailEl: HTMLElement;

  // City Tour 10s Countdown HUD elements
  private readonly tourTimerEl: HTMLElement;
  private readonly tourRingProgressEl: SVGCircleElement;
  private readonly tourTimerSecEl: HTMLElement;
  private readonly tourTimerStopEl: HTMLElement;
  private readonly tourTimerNextEl: HTMLElement;
  private readonly tourTimerSkipBtn: HTMLButtonElement;

  private lastAttributionText = '';
  private lastLogoUrl: string | null = null;
  private activeLandmark: LandmarkPreset | null = null;
  private activeCityName: string | undefined;
  private closeTimerId: number | null = null;
  private loaderHideTimerId: number | null = null;
  private loaderActive = false;
  private loaderBaseDetail = '';

  constructor(callbacks: HudCallbacks) {
    this.citySelect = document.getElementById('city-select') as HTMLSelectElement;
    this.landmarkSelect = document.getElementById('landmark-select') as HTMLSelectElement;
    this.flythroughBtn = document.getElementById('btn-flythrough') as HTMLButtonElement;
    this.orbitBtn = document.getElementById('btn-orbit') as HTMLButtonElement;
    this.pauseBtn = document.getElementById('btn-pause') as HTMLButtonElement;
    this.intelBtn = document.getElementById('btn-intel') as HTMLButtonElement;
    this.altitudeEl = document.getElementById('hud-altitude') as HTMLElement;
    this.tilesCountEl = document.getElementById('hud-tiles') as HTMLElement;
    this.attributionTextEl = document.getElementById('attribution-text') as HTMLElement;
    this.attributionLogoEl = document.getElementById('attribution-logo') as HTMLImageElement;
    this.statusBannerEl = document.getElementById('status-banner') as HTMLElement;

    this.dialogEl = document.getElementById('landmark-dialog') as HTMLDialogElement;
    this.dialogCloseBtn = document.getElementById('landmark-dialog-close') as HTMLButtonElement;
    this.dialogStatusEl = document.getElementById('landmark-status-label') as HTMLElement;
    this.dialogTitleEl = document.getElementById('landmark-dialog-title') as HTMLElement;
    this.dialogCategoryEl = document.getElementById('landmark-category') as HTMLElement;
    this.dialogYearEl = document.getElementById('landmark-year') as HTMLElement;
    this.dialogHeightEl = document.getElementById('landmark-height') as HTMLElement;
    this.dialogCoordsEl = document.getElementById('landmark-coords') as HTMLElement;
    this.dialogSummaryEl = document.getElementById('landmark-summary') as HTMLElement;
    this.dialogFactsEl = document.getElementById('landmark-facts') as HTMLUListElement;

    this.transitLoaderEl = document.getElementById('transit-loader') as HTMLElement;
    this.transitPhaseEl = document.getElementById('transit-phase') as HTMLElement;
    this.transitTargetEl = document.getElementById('transit-target') as HTMLElement;
    this.transitDetailEl = document.getElementById('transit-detail') as HTMLElement;

    this.tourTimerEl = document.getElementById('tour-timer') as HTMLElement;
    this.tourRingProgressEl = document.getElementById('tour-ring-progress') as unknown as SVGCircleElement;
    this.tourTimerSecEl = document.getElementById('tour-timer-sec') as HTMLElement;
    this.tourTimerStopEl = document.getElementById('tour-timer-stop') as HTMLElement;
    this.tourTimerNextEl = document.getElementById('tour-timer-next') as HTMLElement;
    this.tourTimerSkipBtn = document.getElementById('tour-timer-skip') as HTMLButtonElement;

    this.citySelect.addEventListener('change', () => {
      callbacks.onSelectCity(this.citySelect.value);
    });

    this.landmarkSelect.addEventListener('change', () => {
      callbacks.onSelectLandmark(this.landmarkSelect.value);
    });

    this.flythroughBtn.addEventListener('click', () => {
      callbacks.onModeChange('flythrough');
    });

    this.orbitBtn.addEventListener('click', () => {
      callbacks.onModeChange('orbit');
    });

    this.pauseBtn.addEventListener('click', () => {
      callbacks.onTogglePause();
    });

    this.intelBtn.addEventListener('click', () => {
      if (this.dialogEl.open && !this.dialogEl.classList.contains('is-closing')) {
        this.hideLandmarkDialog();
      } else if (this.activeLandmark) {
        this.showLandmarkDialog(this.activeLandmark, this.activeCityName);
      }
    });

    this.dialogCloseBtn.addEventListener('click', () => {
      this.hideLandmarkDialog();
    });

    this.tourTimerSkipBtn.addEventListener('click', () => {
      callbacks.onSkipTourStop();
    });
  }

  public setCityList(cities: CityManifestEntry[], selectedId?: string): void {
    this.citySelect.replaceChildren();

    const citiesByCountry = new Map<string, CityManifestEntry[]>();
    for (const city of cities) {
      const group = citiesByCountry.get(city.country) ?? [];
      group.push(city);
      citiesByCountry.set(city.country, group);
    }

    const sortedCountries = Array.from(citiesByCountry.keys()).sort((a, b) =>
      a.localeCompare(b),
    );

    for (const country of sortedCountries) {
      const optgroup = document.createElement('optgroup');
      optgroup.label = country;

      const countryCities = (citiesByCountry.get(country) ?? []).sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      for (const city of countryCities) {
        const option = document.createElement('option');
        option.value = city.id;
        option.textContent = city.name;
        optgroup.appendChild(option);
      }

      this.citySelect.appendChild(optgroup);
    }

    if (selectedId) {
      this.citySelect.value = selectedId;
    }
  }

  public setLandmarkList(city: CityPreset, selectedLandmarkId: string): void {
    this.landmarkSelect.replaceChildren();

    const tourOption = document.createElement('option');
    tourOption.value = CITY_TOUR_OPTION_VALUE;
    tourOption.textContent = `All Landmarks (${city.name} Tour)`;
    this.landmarkSelect.appendChild(tourOption);

    for (const landmark of city.landmarks) {
      const option = document.createElement('option');
      option.value = landmark.id;
      option.textContent =
        landmark.id === city.featuredLandmarkId
          ? `★ ${landmark.name}`
          : landmark.name;
      this.landmarkSelect.appendChild(option);
    }

    this.landmarkSelect.value = selectedLandmarkId;
  }

  public setActiveLandmark(landmark: LandmarkPreset | null, cityName?: string): void {
    this.activeLandmark = landmark;
    this.activeCityName = cityName;
    this.intelBtn.disabled = landmark === null;
  }

  public showLandmarkDialog(landmark: LandmarkPreset, cityName?: string): void {
    if (this.closeTimerId !== null) {
      window.clearTimeout(this.closeTimerId);
      this.closeTimerId = null;
    }

    this.activeLandmark = landmark;
    this.activeCityName = cityName;
    this.dialogEl.classList.remove('is-closing');

    this.dialogStatusEl.textContent = cityName
      ? `${cityName.toUpperCase()} // TARGET LOCKED`
      : 'TARGET LOCKED // TELEMETRY';
    this.dialogTitleEl.textContent = landmark.name;
    this.dialogCategoryEl.textContent = landmark.category;
    this.dialogYearEl.textContent = String(landmark.yearBuilt);
    this.dialogHeightEl.textContent = `${landmark.heightMeters} m`;

    const latDir = landmark.lat >= 0 ? 'N' : 'S';
    const lonDir = landmark.lon >= 0 ? 'E' : 'W';
    this.dialogCoordsEl.textContent = `${Math.abs(landmark.lat).toFixed(4)}° ${latDir}, ${Math.abs(landmark.lon).toFixed(4)}° ${lonDir}`;
    this.dialogSummaryEl.textContent = landmark.summary;

    this.dialogFactsEl.replaceChildren();
    for (const fact of landmark.funFacts) {
      const li = document.createElement('li');
      li.textContent = fact;
      this.dialogFactsEl.appendChild(li);
    }

    if (!this.dialogEl.open) {
      this.dialogEl.show();
    }
    this.intelBtn.classList.add('active');
    this.intelBtn.disabled = false;
  }

  public setDialogStatus(statusText: string): void {
    this.dialogStatusEl.textContent = statusText;
  }

  public hideLandmarkDialog(): void {
    this.intelBtn.classList.remove('active');
    if (!this.dialogEl.open || this.dialogEl.classList.contains('is-closing')) {
      return;
    }

    // Blur out of focus and fade away before closing
    this.dialogEl.classList.add('is-closing');
    if (this.closeTimerId !== null) {
      window.clearTimeout(this.closeTimerId);
    }
    this.closeTimerId = window.setTimeout(() => {
      this.closeTimerId = null;
      this.dialogEl.classList.remove('is-closing');
      if (this.dialogEl.open) {
        this.dialogEl.close();
      }
    }, 240);
  }

  public setMode(mode: CameraMode, paused: boolean): void {
    this.flythroughBtn.classList.toggle('active', mode === 'flythrough');
    this.orbitBtn.classList.toggle('active', mode === 'orbit');
    this.pauseBtn.disabled = mode !== 'flythrough';
    this.pauseBtn.textContent = paused ? 'Resume' : 'Pause';
  }

  public showBanner(message: string | null): void {
    if (!message) {
      this.statusBannerEl.hidden = true;
      this.statusBannerEl.textContent = '';
      return;
    }
    this.statusBannerEl.hidden = false;
    this.statusBannerEl.textContent = message;
  }

  public showTransitLoader(phase: string, target: string, detail: string): void {
    if (this.loaderHideTimerId !== null) {
      window.clearTimeout(this.loaderHideTimerId);
      this.loaderHideTimerId = null;
    }
    this.loaderActive = true;
    this.loaderBaseDetail = detail;
    this.transitPhaseEl.textContent = phase;
    this.transitTargetEl.textContent = target;
    this.transitDetailEl.textContent = detail;
    this.transitLoaderEl.classList.remove('is-hiding');
    this.transitLoaderEl.hidden = false;
  }

  public updateTourTimer(
    stopNumber: number,
    totalStops: number,
    nextLandmarkName: string,
    remainingSec: number,
    totalSec: number,
    paused: boolean,
  ): void {
    const clamped = Math.max(0, remainingSec);
    const ratio = Math.min(1, Math.max(0, clamped / Math.max(totalSec, 0.01)));
    const circumference = 2 * Math.PI * 16;

    this.tourRingProgressEl.style.strokeDashoffset = `${(circumference * (1 - ratio)).toFixed(2)}`;
    this.tourTimerSecEl.textContent = `${Math.ceil(clamped)}`;
    this.tourTimerStopEl.textContent = paused
      ? `CITY TOUR // STOP ${stopNumber} OF ${totalStops} (PAUSED)`
      : `CITY TOUR // STOP ${stopNumber} OF ${totalStops}`;
    this.tourTimerNextEl.textContent = `Next: ${nextLandmarkName}`;
    this.tourTimerEl.hidden = false;
  }

  public hideTourTimer(): void {
    this.tourTimerEl.hidden = true;
  }

  public hideTransitLoader(): void {
    this.loaderActive = false;
    if (this.transitLoaderEl.hidden || this.transitLoaderEl.classList.contains('is-hiding')) {
      return;
    }
    this.transitLoaderEl.classList.add('is-hiding');
    if (this.loaderHideTimerId !== null) {
      window.clearTimeout(this.loaderHideTimerId);
    }
    this.loaderHideTimerId = window.setTimeout(() => {
      this.loaderHideTimerId = null;
      this.transitLoaderEl.classList.remove('is-hiding');
      this.transitLoaderEl.hidden = true;
    }, 220);
  }

  public updateTelemetry(altitudeMeters: number, stats: TilesStats): void {
    this.altitudeEl.textContent = `${Math.round(altitudeMeters)} m`;
    this.tilesCountEl.textContent = `${stats.visibleTiles} visible`;

    if (this.loaderActive) {
      const pct = Math.round(stats.loadProgress * 100);
      this.transitDetailEl.textContent =
        stats.visibleTiles > 0
          ? `${this.loaderBaseDetail} • ${stats.visibleTiles} tiles (${pct}%)`
          : this.loaderBaseDetail;
    }

    const nextText =
      stats.attributions.length > 0
        ? stats.attributions.join(' • ')
        : 'Map data © Google';

    if (nextText !== this.lastAttributionText) {
      this.lastAttributionText = nextText;
      this.attributionTextEl.textContent = nextText;
    }

    if (stats.logoUrl !== this.lastLogoUrl) {
      this.lastLogoUrl = stats.logoUrl;
      if (stats.logoUrl) {
        this.attributionLogoEl.src = stats.logoUrl;
        this.attributionLogoEl.hidden = false;
      } else {
        this.attributionLogoEl.hidden = true;
      }
    }
  }
}
