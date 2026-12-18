import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CityPreset, LandmarkPreset } from './cities';
import { buildEcefToLocalYUpMatrix, geoToLocalYUp } from './geoFrame';

export type CameraMode = 'flythrough' | 'orbit';

const MIN_ALTITUDE = 15;
const DAMPING_LAMBDA = 4.5;
const TRANSITION_DURATION_SEC = 2.6;

const FLIGHT_KEYS = new Set<string>([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

interface FlightTransition {
  startPos: THREE.Vector3;
  startLookAt: THREE.Vector3;
  endPos: THREE.Vector3;
  endLookAt: THREE.Vector3;
  elapsed: number;
  duration: number;
  onArrival?: () => void;
}

export class FlythroughCameraController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly domElement: HTMLElement;

  private currentCity: CityPreset | null = null;
  private ecefToLocal = new THREE.Matrix4();

  private positionCurve: THREE.CatmullRomCurve3 | null = null;
  private lookAtCurve: THREE.CatmullRomCurve3 | null = null;
  private tourDurationSec = 60;
  private splineProgress = 0;
  private transition: FlightTransition | null = null;

  private mode: CameraMode = 'flythrough';
  private paused = false;
  private onModeChange?: (mode: CameraMode) => void;

  private readonly pressedKeys = new Set<string>();
  private readonly joystickInput = { x: 0, y: 0, altitude: 0 };
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private readonly smoothedLookAt = new THREE.Vector3();
  private readonly forwardVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();
  private readonly moveDelta = new THREE.Vector3();

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    onModeChange?: (mode: CameraMode) => void,
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.onModeChange = onModeChange;

    this.controls = new OrbitControls(this.camera, this.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 25;
    this.controls.maxDistance = 15000;
    this.controls.screenSpacePanning = false;

    this.controls.addEventListener('start', this.handleUserInteract);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  public setCity(
    city: CityPreset,
    initialLandmark?: LandmarkPreset,
    onArrival?: () => void,
  ): void {
    this.currentCity = city;
    buildEcefToLocalYUpMatrix(
      city.lat,
      city.lon,
      city.altitude,
      this.ecefToLocal,
    );

    this.transition = null;
    this.paused = false;

    if (initialLandmark) {
      this.buildLandmarkSpline(initialLandmark);
    } else {
      this.buildCityTourSpline(city);
    }

    // Start slightly pulled back and glide in so arrival triggers the Jarvis HUD
    this.splineProgress = 0;
    if (this.positionCurve && this.lookAtCurve) {
      const endPos = this.positionCurve.getPointAt(0, new THREE.Vector3());
      const endLookAt = this.lookAtCurve.getPointAt(0, new THREE.Vector3());

      const offset = endPos.clone().sub(endLookAt).multiplyScalar(1.45);
      const approachStart = endLookAt.clone().add(offset);
      approachStart.y += 140;

      this.camera.position.copy(approachStart);
      this.smoothedLookAt.copy(endLookAt);
      this.controls.target.copy(endLookAt);
      this.camera.lookAt(this.smoothedLookAt);

      this.transition = {
        startPos: approachStart,
        startLookAt: endLookAt.clone(),
        endPos,
        endLookAt,
        elapsed: 0,
        duration: 1.8,
        onArrival,
      };
    }

    this.setMode('flythrough');
    this.updateClipPlanes();
  }

  public flyToLandmark(landmark: LandmarkPreset, onArrival?: () => void): void {
    if (!this.currentCity) return;

    this.buildLandmarkSpline(landmark);
    this.beginSmoothTransition(onArrival);
  }

  public startCityTour(): void {
    if (!this.currentCity) return;

    this.buildCityTourSpline(this.currentCity);
    this.beginSmoothTransition();
  }

  private buildCityTourSpline(city: CityPreset): void {
    const posPoints = city.cameraPath.map(
      ([x, y, z]) => new THREE.Vector3(x, y, z),
    );
    const lookPoints = city.lookAtPath.map(
      ([x, y, z]) => new THREE.Vector3(x, y, z),
    );

    this.positionCurve = new THREE.CatmullRomCurve3(posPoints, true, 'catmullrom', 0.5);
    this.lookAtCurve = new THREE.CatmullRomCurve3(lookPoints, true, 'catmullrom', 0.5);
    this.tourDurationSec = city.tourDurationSec;
  }

  private buildLandmarkSpline(landmark: LandmarkPreset): void {
    const center = geoToLocalYUp(
      landmark.lat,
      landmark.lon,
      landmark.altitude,
      this.ecefToLocal,
    );

    const r = landmark.orbitRadius;
    const alt = Math.max(MIN_ALTITUDE + 40, center.y + landmark.orbitAltitude);
    const lookY = center.y + landmark.lookAtHeight;

    const segments = 6;
    const posPoints: THREE.Vector3[] = [];
    const lookPoints: THREE.Vector3[] = [];

    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const elevationWave = Math.sin(angle * 2) * 28;
      posPoints.push(
        new THREE.Vector3(
          center.x + Math.sin(angle) * r,
          alt + elevationWave,
          center.z + Math.cos(angle) * r,
        ),
      );
      lookPoints.push(
        new THREE.Vector3(
          center.x + Math.sin(angle) * 14,
          lookY,
          center.z + Math.cos(angle) * 14,
        ),
      );
    }

    this.positionCurve = new THREE.CatmullRomCurve3(posPoints, true, 'catmullrom', 0.5);
    this.lookAtCurve = new THREE.CatmullRomCurve3(lookPoints, true, 'catmullrom', 0.5);
    this.tourDurationSec = 42;
  }

  private beginSmoothTransition(onArrival?: () => void): void {
    if (!this.positionCurve || !this.lookAtCurve) return;

    this.splineProgress = 0;
    const endPos = this.positionCurve.getPointAt(0, new THREE.Vector3());
    const endLookAt = this.lookAtCurve.getPointAt(0, new THREE.Vector3());

    this.transition = {
      startPos: this.camera.position.clone(),
      startLookAt: this.smoothedLookAt.clone(),
      endPos,
      endLookAt,
      elapsed: 0,
      duration: TRANSITION_DURATION_SEC,
      onArrival,
    };

    this.paused = false;
    this.setMode('flythrough');
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public setMode(nextMode: CameraMode): void {
    if (this.mode === nextMode) return;
    this.mode = nextMode;

    if (nextMode === 'orbit') {
      this.transition = null;
      this.controls.target.copy(this.smoothedLookAt);
      this.controls.update();
    } else {
      this.paused = false;
    }

    this.onModeChange?.(nextMode);
  }

  public togglePause(): boolean {
    if (this.mode !== 'flythrough') {
      this.setMode('flythrough');
      this.paused = false;
      return this.paused;
    }
    this.paused = !this.paused;
    return this.paused;
  }

  public getAltitude(): number {
    return Math.max(0, this.camera.position.y);
  }

  public setJoystickInput(x: number, y: number, altitude = 0): void {
    this.joystickInput.x = THREE.MathUtils.clamp(x, -1, 1);
    this.joystickInput.y = THREE.MathUtils.clamp(y, -1, 1);
    this.joystickInput.altitude = THREE.MathUtils.clamp(altitude, -1, 1);

    if (
      (Math.abs(this.joystickInput.x) > 0.01 ||
        Math.abs(this.joystickInput.y) > 0.01 ||
        Math.abs(this.joystickInput.altitude) > 0.01) &&
      this.mode === 'flythrough'
    ) {
      this.setMode('orbit');
    }
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);

    if (this.mode === 'flythrough' && this.positionCurve && this.lookAtCurve) {
      if (this.transition) {
        this.transition.elapsed += safeDt;
        const rawT = Math.min(
          1,
          this.transition.elapsed / this.transition.duration,
        );
        // Smoothstep-cubic easing for cinematic flight to the landmark
        const easedT =
          rawT < 0.5
            ? 4 * rawT * rawT * rawT
            : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

        // Slight parabolic arc lift during long flights between landmarks
        const dist = this.transition.startPos.distanceTo(this.transition.endPos);
        const arcLift = Math.min(dist * 0.14, 380) * Math.sin(rawT * Math.PI);

        this.camera.position.lerpVectors(
          this.transition.startPos,
          this.transition.endPos,
          easedT,
        );
        this.camera.position.y += arcLift;

        this.smoothedLookAt.lerpVectors(
          this.transition.startLookAt,
          this.transition.endLookAt,
          easedT,
        );
        this.camera.lookAt(this.smoothedLookAt);

        if (rawT >= 1) {
          const arrivalCallback = this.transition.onArrival;
          this.transition = null;
          arrivalCallback?.();
        }
      } else {
        if (!this.paused) {
          this.splineProgress =
            (this.splineProgress + safeDt / this.tourDurationSec) % 1;
        }

        this.positionCurve.getPointAt(this.splineProgress, this.desiredPos);
        this.lookAtCurve.getPointAt(this.splineProgress, this.desiredLookAt);

        const alpha = 1 - Math.exp(-DAMPING_LAMBDA * safeDt);
        this.camera.position.lerp(this.desiredPos, alpha);
        this.smoothedLookAt.lerp(this.desiredLookAt, alpha);
        this.camera.lookAt(this.smoothedLookAt);
      }
    } else {
      this.applyFreeFlightKeys(safeDt);
      this.controls.update();
      this.smoothedLookAt.copy(this.controls.target);
    }

    if (this.camera.position.y < MIN_ALTITUDE) {
      this.camera.position.y = MIN_ALTITUDE;
    }

    this.updateClipPlanes();
  }

  private applyFreeFlightKeys(dt: number): void {
    const hasJoystick =
      Math.abs(this.joystickInput.x) > 0.01 ||
      Math.abs(this.joystickInput.y) > 0.01 ||
      Math.abs(this.joystickInput.altitude) > 0.01;

    if (this.pressedKeys.size === 0 && !hasJoystick) return;

    const altitude = Math.max(30, this.camera.position.y);
    const boost =
      this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight')
        ? 2.5
        : 1.0;
    const speed = THREE.MathUtils.clamp(altitude * 0.55, 25, 1600) * boost;

    this.camera.getWorldDirection(this.forwardVec);
    this.forwardVec.y = 0;
    if (this.forwardVec.lengthSq() > 1e-6) {
      this.forwardVec.normalize();
    } else {
      this.forwardVec.set(0, 0, -1);
    }
    this.rightVec
      .crossVectors(this.forwardVec, THREE.Object3D.DEFAULT_UP)
      .normalize();

    this.moveDelta.set(0, 0, 0);

    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) {
      this.moveDelta.add(this.forwardVec);
    }
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) {
      this.moveDelta.sub(this.forwardVec);
    }
    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) {
      this.moveDelta.add(this.rightVec);
    }
    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) {
      this.moveDelta.sub(this.rightVec);
    }
    if (this.pressedKeys.has('KeyE')) {
      this.moveDelta.y += 1;
    }
    if (this.pressedKeys.has('KeyQ')) {
      this.moveDelta.y -= 1;
    }

    if (hasJoystick) {
      this.moveDelta.addScaledVector(this.rightVec, this.joystickInput.x);
      this.moveDelta.addScaledVector(this.forwardVec, this.joystickInput.y);
      this.moveDelta.y += this.joystickInput.altitude;
    }

    const len = this.moveDelta.length();
    if (len > 0) {
      const clampedScale = Math.min(1, len);
      this.moveDelta.divideScalar(len).multiplyScalar(speed * clampedScale * dt);
      this.camera.position.add(this.moveDelta);
      this.controls.target.add(this.moveDelta);
    }
  }

  private updateClipPlanes(): void {
    const altitude = Math.max(20, this.camera.position.y);
    const nextNear = THREE.MathUtils.clamp(altitude * 0.01, 1, 500);
    const nextFar = Math.max(25000, altitude * 40);

    if (
      Math.abs(this.camera.near - nextNear) > 0.5 ||
      Math.abs(this.camera.far - nextFar) > 500
    ) {
      this.camera.near = nextNear;
      this.camera.far = nextFar;
      this.camera.updateProjectionMatrix();
    }
  }

  private readonly handleUserInteract = (): void => {
    if (this.mode === 'flythrough') {
      this.setMode('orbit');
    }
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    ) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable ||
        target.closest(
          '[role="listbox"], [role="option"], [role="menu"], [role="menuitem"], [aria-expanded="true"]',
        ) !== null)
    ) {
      return;
    }

    if (FLIGHT_KEYS.has(event.code)) {
      if (this.mode === 'flythrough') {
        this.setMode('orbit');
      }
      this.pressedKeys.add(event.code);
    } else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      this.pressedKeys.add(event.code);
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.code);
  };

  private readonly handleBlur = (): void => {
    this.pressedKeys.clear();
  };

  public dispose(): void {
    this.controls.removeEventListener('start', this.handleUserInteract);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.controls.dispose();
  }
}
