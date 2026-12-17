import * as THREE from 'three';

/**
 * Movie-style Screen-Space HUD Brackets + Dynamic Vignette Focus.
 * Projects the landmark's 3D ENU position into 2D screen space so brackets
 * stay razor-sharp and never clip into photorealistic 3D buildings.
 */
export class LandmarkHighlight {
  private readonly vignetteEl: HTMLElement;
  private readonly reticleEl: HTMLElement;
  private readonly labelEl: HTMLElement;

  private active = false;
  private readonly worldAnchor = new THREE.Vector3();
  private worldSpanMeters = 120;
  private worldHeightMeters = 100;

  private readonly projected = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly camUp = new THREE.Vector3();
  private readonly samplePoint = new THREE.Vector3();

  constructor() {
    this.vignetteEl = document.getElementById('landmark-vignette') as HTMLElement;
    this.reticleEl = document.getElementById('landmark-reticle') as HTMLElement;
    this.labelEl = document.getElementById('reticle-label') as HTMLElement;
  }

  public focus(
    center: THREE.Vector3,
    name: string,
    orbitRadiusMeters: number,
    heightMeters: number,
    lookAtHeightMeters: number,
  ): void {
    this.worldAnchor.set(center.x, center.y + lookAtHeightMeters * 0.72, center.z);
    this.worldSpanMeters = Math.max(75, Math.min(orbitRadiusMeters * 0.34, 180));
    this.worldHeightMeters = Math.max(60, Math.min(heightMeters * 0.85, 220));
    this.labelEl.textContent = name;
    this.active = true;

    this.vignetteEl.classList.add('is-visible');
    this.reticleEl.classList.remove('is-locking');
    void this.reticleEl.offsetWidth;
    this.reticleEl.classList.add('is-visible', 'is-locking');
  }

  public clear(): void {
    this.active = false;
    this.vignetteEl.classList.remove('is-visible');
    this.reticleEl.classList.remove('is-visible', 'is-locking');
  }

  public update(camera: THREE.PerspectiveCamera): void {
    if (!this.active) return;

    this.projected.copy(this.worldAnchor).project(camera);

    // Hide cleanly if landmark is behind the camera
    if (this.projected.z > 1 || this.projected.z < -1) {
      this.reticleEl.classList.remove('is-visible');
      return;
    }

    const width = window.innerWidth;
    const height = window.innerHeight;
    const screenX = (this.projected.x * 0.5 + 0.5) * width;
    const screenY = (-this.projected.y * 0.5 + 0.5) * height;

    // Estimate projected bracket size in pixels based on camera distance
    camera.matrixWorld.extractBasis(this.camRight, this.camUp, new THREE.Vector3());

    this.samplePoint
      .copy(this.worldAnchor)
      .addScaledVector(this.camRight, this.worldSpanMeters * 0.5)
      .project(camera);
    const halfPxW = Math.abs((this.samplePoint.x - this.projected.x) * 0.5 * width);

    this.samplePoint
      .copy(this.worldAnchor)
      .addScaledVector(this.camUp, this.worldHeightMeters * 0.5)
      .project(camera);
    const halfPxH = Math.abs((this.samplePoint.y - this.projected.y) * 0.5 * height);

    const boxW = THREE.MathUtils.clamp(halfPxW * 2, 128, Math.min(280, width * 0.42));
    const boxH = THREE.MathUtils.clamp(halfPxH * 2, 98, Math.min(240, height * 0.42));

    this.reticleEl.style.width = `${Math.round(boxW)}px`;
    this.reticleEl.style.height = `${Math.round(boxH)}px`;
    this.reticleEl.style.transform = `translate3d(${Math.round(screenX - boxW / 2)}px, ${Math.round(screenY - boxH / 2)}px, 0)`;
    this.reticleEl.classList.add('is-visible');

    // Move radial vignette focus smoothly to match landmark screen position
    const pctX = THREE.MathUtils.clamp((screenX / width) * 100, 15, 85);
    const pctY = THREE.MathUtils.clamp((screenY / height) * 100, 15, 85);
    this.vignetteEl.style.setProperty('--focus-x', `${pctX.toFixed(1)}%`);
    this.vignetteEl.style.setProperty('--focus-y', `${pctY.toFixed(1)}%`);
  }

  public dispose(): void {
    this.clear();
  }
}
