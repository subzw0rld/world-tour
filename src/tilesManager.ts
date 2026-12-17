import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import {
  GLTFExtensionsPlugin,
  GoogleCloudAuthPlugin,
  ReorientationPlugin,
  TileCompressionPlugin,
  UnloadTilesPlugin,
  UpdateOnChangePlugin,
} from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { CityPreset } from './cities';
import { applyLocalENUReorientation } from './geoFrame';

export const GOOGLE_3D_TILES_ROOT_URL =
  'https://tile.googleapis.com/v1/3dtiles/root.json';

export interface TilesStats {
  visibleTiles: number;
  activeTiles: number;
  loadProgress: number;
  attributions: string[];
  logoUrl: string | null;
}

export class TilesManager {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly apiKey: string;
  private readonly dracoLoader: DRACOLoader;
  private readonly ktx2Loader: KTX2Loader;

  private tiles: TilesRenderer | null = null;
  private onError?: (message: string) => void;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
    apiKey: string,
    onError?: (message: string) => void,
  ) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.apiKey = apiKey;
    this.onError = onError;

    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('/draco/');

    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath('/basis/');
    this.ktx2Loader.detectSupport(this.renderer);
  }

  public loadCity(city: CityPreset): void {
    this.disposeTiles();

    if (!this.apiKey) {
      return;
    }

    const tiles = new TilesRenderer(GOOGLE_3D_TILES_ROOT_URL);

    // 1. Google Cloud Map Tiles Auth with auto-refreshing session tokens
    tiles.registerPlugin(
      new GoogleCloudAuthPlugin({
        apiToken: this.apiKey,
        autoRefreshToken: true,
        useRecommendedSettings: true,
      }),
    );

    // 2. Draco + KTX2 geometry/texture decoding (shared loaders; autoDispose: false)
    tiles.registerPlugin(
      new GLTFExtensionsPlugin({
        dracoLoader: this.dracoLoader,
        ktxLoader: this.ktx2Loader,
        autoDispose: false,
      }),
    );

    // 3. Reorient ECEF globe to local Y-Up ENU (+X East, +Y Up, -Z North)
    const latRad = THREE.MathUtils.degToRad(city.lat);
    const lonRad = THREE.MathUtils.degToRad(city.lon);
    tiles.registerPlugin(
      new ReorientationPlugin({
        lat: latRad,
        lon: lonRad,
        height: city.altitude,
        azimuth: Math.PI,
        recenter: true,
      }),
    );

    // 4. Compression, change-driven updates, and memory unloading
    tiles.registerPlugin(new TileCompressionPlugin());
    tiles.registerPlugin(new UpdateOnChangePlugin());
    tiles.registerPlugin(
      new UnloadTilesPlugin({
        delay: 1000,
        bytesTarget: 400 * 1024 * 1024,
      }),
    );

    // 5. Performance & cache tuning per blueprint
    tiles.errorTarget = 12;
    tiles.lruCache.minBytesSize = 400 * 1024 * 1024;
    tiles.lruCache.maxBytesSize = 800 * 1024 * 1024;
    tiles.downloadQueue.maxJobs = 12;
    tiles.parseQueue.maxJobs = 4;

    // Ensure local ENU Y-Up frame is applied immediately and after root tileset load
    applyLocalENUReorientation(
      tiles.group,
      city.lat,
      city.lon,
      city.altitude,
    );
    tiles.addEventListener('load-root-tileset', () => {
      applyLocalENUReorientation(
        tiles.group,
        city.lat,
        city.lon,
        city.altitude,
      );
    });

    tiles.addEventListener('load-error', (event) => {
      const msg = event.error?.message || 'Failed to load 3D tileset';
      this.onError?.(msg);
    });

    tiles.setCamera(this.camera);
    tiles.setResolutionFromRenderer(this.camera, this.renderer);

    this.scene.add(tiles.group);
    this.tiles = tiles;
  }

  public setResolution(): void {
    if (this.tiles) {
      this.tiles.setResolutionFromRenderer(this.camera, this.renderer);
    }
  }

  public update(): void {
    if (!this.tiles) return;
    // Camera world matrix MUST be updated before tiles.update()
    this.camera.updateMatrixWorld();
    this.tiles.update();
  }

  public getStats(): TilesStats {
    if (!this.tiles) {
      return {
        visibleTiles: 0,
        activeTiles: 0,
        loadProgress: 0,
        attributions: [],
        logoUrl: null,
      };
    }

    const rawAttributions = this.tiles.getAttributions();
    const textSet = new Set<string>();
    let logoUrl: string | null = null;

    for (const attr of rawAttributions) {
      if (attr.type === 'string' && typeof attr.value === 'string') {
        for (const part of attr.value.split(';')) {
          const trimmed = part.trim();
          if (trimmed) textSet.add(trimmed);
        }
      } else if (attr.type === 'image' && typeof attr.value === 'string') {
        logoUrl = attr.value;
      }
    }

    return {
      visibleTiles: this.tiles.visibleTiles.size,
      activeTiles: this.tiles.activeTiles.size,
      loadProgress: this.tiles.loadProgress,
      attributions: Array.from(textSet),
      logoUrl,
    };
  }

  public disposeTiles(): void {
    if (!this.tiles) return;
    this.scene.remove(this.tiles.group);
    this.tiles.dispose();
    this.tiles = null;
  }

  public disposeAll(): void {
    this.disposeTiles();
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
  }
}
