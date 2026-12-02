import * as THREE from 'three';
import type { CameraDirective, CameraMode } from '../types';

function pseudoNoise(t: number, seed: number): number {
  const x = Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  private mode: CameraMode = 'title_orbit';
  private customPosOffset: THREE.Vector3 | null = null;
  private customLookOffset: THREE.Vector3 | null = null;
  private targetFov = 52;
  private currentPos = new THREE.Vector3(4.5, 2.8, -6.5);
  private currentLook = new THREE.Vector3(0, 1.0, 6.0);
  private desiredPos = new THREE.Vector3();
  private desiredLook = new THREE.Vector3();

  private trauma = 0;
  private shakeTime = 0;
  private orbitTime = 0;
  private reducedMotion = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(52, aspect, 0.25, 950);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    if (enabled) this.trauma = 0;
  }

  public addTrauma(amount: number): void {
    if (this.reducedMotion) return;
    this.trauma = Math.min(1.0, this.trauma + amount);
  }

  public setDirective(directive: CameraDirective): void {
    this.mode = directive.mode;
    this.customPosOffset = directive.positionOffset ? directive.positionOffset.clone() : null;
    this.customLookOffset = directive.lookOffset ? directive.lookOffset.clone() : null;
    if (directive.fov !== undefined) {
      this.targetFov = directive.fov;
    }
    if (directive.shakeTrauma !== undefined && directive.shakeTrauma > 0) {
      this.addTrauma(directive.shakeTrauma);
    }
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public snapToTarget(
    carPos: THREE.Vector3,
    speedMs = 0,
    countdownProgress = 0
  ): void {
    this.computeDesired(carPos, speedMs, countdownProgress);
    this.currentPos.copy(this.desiredPos);
    this.currentLook.copy(this.desiredLook);
    this.camera.fov = this.targetFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  private computeDesired(
    carPos: THREE.Vector3,
    speedMs: number,
    countdownProgress: number
  ): void {
    const isPortrait = this.camera.aspect < 0.92;
    const portraitBack = isPortrait ? 2.6 : 0.0;
    const portraitUp = isPortrait ? 0.85 : 0.0;
    const portraitFovBoost = isPortrait ? 7 : 0;

    switch (this.mode) {
      case 'title_orbit': {
        // Car sits at z = 2.8m (ahead of z = 0 start gantry); keep camera in front of gantry banner (z > 0.2m look-clear)
        // and frame 100% of the #77 stunt coupe + sunlit 100m canyon highway cleanly on both mobile & desktop!
        const baseAngle = isPortrait ? 0.22 : 0.38;
        const sway = Math.sin(this.orbitTime * 0.38) * (isPortrait ? 0.14 : 0.26);
        const angle = baseAngle + sway;
        const dist = isPortrait ? 6.6 : 6.2;
        this.desiredPos.set(
          carPos.x + Math.sin(angle) * dist,
          carPos.y + (isPortrait ? 2.45 : 2.15) + Math.sin(this.orbitTime * 0.55) * 0.14,
          carPos.z - Math.cos(angle) * dist
        );
        this.desiredLook.set(
          carPos.x + (isPortrait ? 0.15 : 0.3),
          carPos.y + (isPortrait ? 0.95 : 1.05),
          carPos.z + (isPortrait ? 4.2 : 11.5)
        );
        this.targetFov = isPortrait ? 54 : 50;
        break;
      }

      case 'countdown_hero': {
        // Sweeps smoothly from dramatic 3/4 side-rear angle into clean chase camera by GO!
        const t = Math.min(1, Math.max(0, countdownProgress));
        const ease = t * t * (3 - 2 * t);
        const startX = isPortrait ? 2.4 : 3.8;
        const startZ = carPos.z - (isPortrait ? 6.4 : 5.4);
        const endZ = carPos.z - (8.4 + portraitBack);
        this.desiredPos.set(
          THREE.MathUtils.lerp(startX, 0, ease),
          THREE.MathUtils.lerp(2.3, 3.65 + portraitUp, ease),
          THREE.MathUtils.lerp(startZ, endZ, ease)
        );
        this.desiredLook.set(
          0,
          THREE.MathUtils.lerp(1.0, 1.35, ease),
          THREE.MathUtils.lerp(carPos.z + 10, carPos.z + 18, ease)
        );
        this.targetFov = 52 + portraitFovBoost;
        break;
      }

      case 'drive_chase': {
        const speedRatio = Math.min(1, speedMs / 48);
        this.desiredPos.set(
          carPos.x * 0.55,
          Math.max(1.2, carPos.y) + 3.65 + portraitUp - speedRatio * 0.28,
          carPos.z - (8.4 + portraitBack - speedRatio * 0.6)
        );
        // Look ahead toward the 100m cliff edge so remaining distance is crystal clear
        const lookAhead = THREE.MathUtils.lerp(16, 24, speedRatio);
        this.desiredLook.set(carPos.x * 0.35, Math.max(0, carPos.y) + 1.2, carPos.z + lookAhead);
        this.targetFov = (this.reducedMotion ? 54 : 52 + speedRatio * 11) + portraitFovBoost;
        break;
      }

      case 'brake_closeup': {
        const speedRatio = Math.min(1, speedMs / 45);
        this.desiredPos.set(
          carPos.x * 0.6 + 0.9,
          Math.max(1.0, carPos.y) + 3.15 + portraitUp * 0.8,
          carPos.z - (7.2 + portraitBack * 0.85)
        );
        this.desiredLook.set(carPos.x * 0.3, Math.max(0, carPos.y) + 1.0, Math.min(104, carPos.z + 14 + speedRatio * 6));
        this.targetFov = 54 + speedRatio * 6 + portraitFovBoost;
        break;
      }

      case 'stop_suspense': {
        // Frame both the stopped car and the cliff edge ahead during the comedic "間"
        const nearCliff = carPos.z > 88;
        this.desiredPos.set(
          carPos.x + (nearCliff ? 3.8 : 3.2),
          Math.max(0.8, carPos.y) + (nearCliff ? 2.15 : 2.75) + portraitUp * 0.5,
          carPos.z - (nearCliff ? 4.8 : 6.8) - portraitBack * 0.6
        );
        this.desiredLook.set(
          carPos.x,
          Math.max(0, carPos.y) + 0.85,
          nearCliff ? Math.min(101.5, carPos.z + 3.8) : carPos.z + 8.5
        );
        this.targetFov = (nearCliff ? 46 : 50) + portraitFovBoost;
        break;
      }

      case 'event_wide': {
        const offset = this.customPosOffset ?? new THREE.Vector3(7.5, 5.2, -9.5);
        const lookOff = this.customLookOffset ?? new THREE.Vector3(0, 1.1, 4.5);
        this.desiredPos.set(
          carPos.x + offset.x * (isPortrait ? 1.18 : 1.0),
          Math.max(-8, carPos.y) + offset.y + portraitUp,
          carPos.z + offset.z - portraitBack
        );
        this.desiredLook.set(carPos.x + lookOff.x, Math.max(-12, carPos.y) + lookOff.y, carPos.z + lookOff.z);
        this.targetFov = 54 + portraitFovBoost;
        break;
      }

      case 'event_low_angle': {
        const offset = this.customPosOffset ?? new THREE.Vector3(4.6, 1.65, -5.8);
        const lookOff = this.customLookOffset ?? new THREE.Vector3(0, 1.35, 3.0);
        this.desiredPos.set(
          carPos.x + offset.x,
          Math.max(0.6, carPos.y + offset.y),
          carPos.z + offset.z - portraitBack * 0.7
        );
        this.desiredLook.set(carPos.x + lookOff.x, carPos.y + lookOff.y, carPos.z + lookOff.z);
        this.targetFov = 52 + portraitFovBoost;
        break;
      }

      case 'event_overhead': {
        const offset = this.customPosOffset ?? new THREE.Vector3(5.5, 11.5, -8.5);
        const lookOff = this.customLookOffset ?? new THREE.Vector3(0, 0.6, 3.5);
        this.desiredPos.set(
          carPos.x + offset.x,
          Math.max(4.0, carPos.y) + offset.y + portraitUp * 1.4,
          carPos.z + offset.z - portraitBack
        );
        this.desiredLook.set(carPos.x + lookOff.x, carPos.y + lookOff.y, carPos.z + lookOff.z);
        this.targetFov = 55 + portraitFovBoost;
        break;
      }

      case 'event_front_micro': {
        // Razor-edge close-up for E27 (reclining seat) & E28 (blue butterfly on overhanging hood!)
        const offset = this.customPosOffset ?? new THREE.Vector3(4.1, 1.45, 3.4);
        const lookOff = this.customLookOffset ?? new THREE.Vector3(0, 0.55, 0.95);
        this.desiredPos.set(
          carPos.x + offset.x * (isPortrait ? 1.24 : 1.0),
          Math.max(-2, carPos.y) + offset.y,
          carPos.z + offset.z
        );
        this.desiredLook.set(carPos.x + lookOff.x, carPos.y + lookOff.y, carPos.z + lookOff.z);
        this.targetFov = 46 + portraitFovBoost;
        break;
      }

      case 'cliff_plunge': {
        // Crane over the z=100m precipice to watch the car tumble down the sheer canyon chasm!
        const cliffCamZ = Math.min(103.5, Math.max(94.5, carPos.z - 5.5));
        this.desiredPos.set(
          THREE.MathUtils.clamp(carPos.x + 6.2, -12, 12),
          Math.max(-3.5, carPos.y * 0.22 + 5.6),
          cliffCamZ
        );
        this.desiredLook.set(
          carPos.x * 0.7,
          Math.max(-52, carPos.y - 0.5),
          Math.max(101.0, carPos.z)
        );
        this.targetFov = 56 + portraitFovBoost;
        break;
      }

      case 'miracle_leap': {
        // Epic soaring chase camera revealing the hidden lower Miracle Mesa at z=136..176, y=-22!
        this.desiredPos.set(
          carPos.x + 4.8,
          carPos.y + 5.2 + portraitUp,
          carPos.z - (10.5 + portraitBack)
        );
        this.desiredLook.set(carPos.x, carPos.y - 2.4, carPos.z + 18.0);
        this.targetFov = 60 + portraitFovBoost;
        break;
      }

      case 'miracle_celebration': {
        const angle = this.orbitTime * 0.75 + 0.6;
        const radius = isPortrait ? 10.5 : 8.4;
        this.desiredPos.set(
          carPos.x + Math.sin(angle) * radius,
          carPos.y + 3.2 + portraitUp * 0.6,
          carPos.z + Math.cos(angle) * radius
        );
        this.desiredLook.set(carPos.x, carPos.y + 1.2, carPos.z + 1.5);
        this.targetFov = 52 + portraitFovBoost;
        break;
      }
    }
  }

  public update(
    dt: number,
    carPos: THREE.Vector3,
    speedMs = 0,
    countdownProgress = 0
  ): void {
    const clampedDt = Math.min(dt, 0.1);
    if (!this.reducedMotion) {
      this.orbitTime += clampedDt;
    }
    this.computeDesired(carPos, speedMs, countdownProgress);

    const posDamp = this.mode === 'drive_chase' || this.mode === 'brake_closeup' ? 11.0 : 5.8;
    const lookDamp = this.mode === 'drive_chase' || this.mode === 'brake_closeup' ? 14.0 : 7.5;
    const alphaPos = 1 - Math.exp(-posDamp * clampedDt);
    const alphaLook = 1 - Math.exp(-lookDamp * clampedDt);

    this.currentPos.lerp(this.desiredPos, alphaPos);
    this.currentLook.lerp(this.desiredLook, alphaLook);

    const nextFov = THREE.MathUtils.lerp(this.camera.fov, this.targetFov, 1 - Math.exp(-8 * clampedDt));
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);

    // Apply deterministic trauma² screenshake after base transform
    if (this.trauma > 0 && !this.reducedMotion) {
      this.shakeTime += clampedDt;
      this.trauma = Math.max(0, this.trauma - 1.55 * clampedDt);
      const shake = this.trauma * this.trauma;
      const freq = this.shakeTime * 34;
      this.camera.position.x += 0.58 * shake * pseudoNoise(freq, 1);
      this.camera.position.y += 0.52 * shake * pseudoNoise(freq, 2);
      this.camera.rotation.z += 0.085 * shake * pseudoNoise(freq, 3);
    }
  }
}
