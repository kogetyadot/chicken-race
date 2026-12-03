import * as THREE from 'three';
import type { CameraDirective, CameraMode } from '../types';

function pseudoNoise(t: number, seed: number): number {
  const x = Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * Car-Relative Anchor + Offset Camera Controller.
 *
 * Why Anchor + Offset instead of world-space position lerp:
 * - World-space lerp lags behind fast targets by `v / damp` (15m..30m behind at 170..400 km/h!),
 *   causing high-speed drives, E32 tire rockets, and ballistic launches to outrun the camera.
 * - Tracking `anchorPos` tightly to `carPos` while smoothly damping `currentOffset` and
 *   `currentLookOffset` around `anchorPos` keeps the car framed with zero velocity lag while
 *   still giving buttery-smooth camera mode transitions!
 */
export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  private mode: CameraMode = 'title_orbit';
  private customPosOffset: THREE.Vector3 | null = null;
  private customLookOffset: THREE.Vector3 | null = null;
  private customFov: number | null = null;
  private targetFov = 52;

  private anchorPos = new THREE.Vector3(0, 0, 6.8);
  private currentOffset = new THREE.Vector3(3.6, 2.2, -5.8);
  private currentLookOffset = new THREE.Vector3(0.2, 1.0, 8.0);
  private desiredOffset = new THREE.Vector3();
  private desiredLookOffset = new THREE.Vector3();
  private worldPos = new THREE.Vector3();
  private worldLook = new THREE.Vector3();

  private trauma = 0;
  private shakeTime = 0;
  private orbitTime = 0;
  private reducedMotion = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(52, aspect, 0.25, 950);
    this.worldPos.copy(this.anchorPos).add(this.currentOffset);
    this.worldLook.copy(this.anchorPos).add(this.currentLookOffset);
    this.camera.position.copy(this.worldPos);
    this.camera.lookAt(this.worldLook);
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
    this.customFov = directive.fov !== undefined ? directive.fov : null;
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
    this.anchorPos.copy(carPos);
    this.computeDesiredOffsets(carPos, speedMs, countdownProgress);
    this.currentOffset.copy(this.desiredOffset);
    this.currentLookOffset.copy(this.desiredLookOffset);
    this.applyWorldTransformWithGuards();
    this.camera.fov = this.targetFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.worldPos);
    this.camera.lookAt(this.worldLook);
  }

  private computeDesiredOffsets(
    carPos: THREE.Vector3,
    speedMs: number,
    countdownProgress: number
  ): void {
    const isPortrait = this.camera.aspect < 0.92;
    const portraitBack = isPortrait ? 1.15 : 0.0;
    const portraitUp = isPortrait ? 0.32 : 0.0;
    const portraitFovBoost = isPortrait ? 5 : 0;

    switch (this.mode) {
      case 'title_orbit': {
        // Car sits at z = 6.8m (well ahead of z = 0 start gantry); frame car cleanly in the upper-center
        // so the bottom title action buttons have 0px overlap with the hero car silhouette!
        const baseAngle = isPortrait ? 0.22 : 0.46;
        const sway = Math.sin(this.orbitTime * 0.38) * (isPortrait ? 0.12 : 0.16);
        const angle = baseAngle + sway;
        const dist = isPortrait ? 6.4 : 6.7;
        this.desiredOffset.set(
          Math.sin(angle) * dist,
          (isPortrait ? 2.55 : 2.45) + Math.sin(this.orbitTime * 0.55) * 0.1,
          -Math.cos(angle) * dist
        );
        this.desiredLookOffset.set(
          isPortrait ? 0.1 : -0.45,
          isPortrait ? 0.55 : 0.32,
          isPortrait ? 4.2 : 6.8
        );
        this.targetFov = isPortrait ? 54 : 48;
        break;
      }

      case 'countdown_hero': {
        // Low-slung arcade countdown sweep that stays well below the 6.55m gantry opening on both mobile & desktop!
        const t = Math.min(1, Math.max(0, countdownProgress));
        const ease = t * t * (3 - 2 * t);
        const startX = isPortrait ? 1.35 : 1.75;
        const startY = isPortrait ? 2.1 : 1.98;
        const endY = 2.55 + portraitUp;
        const startZ = -(isPortrait ? 5.8 : 5.4);
        const endZ = -(6.8 + portraitBack);

        this.desiredOffset.set(
          THREE.MathUtils.lerp(startX, 0, ease),
          THREE.MathUtils.lerp(startY, endY, ease),
          THREE.MathUtils.lerp(startZ, endZ, ease)
        );
        this.desiredLookOffset.set(
          0,
          THREE.MathUtils.lerp(0.95, 1.15, ease),
          THREE.MathUtils.lerp(12, 18, ease)
        );
        this.targetFov = 52 + portraitFovBoost;
        break;
      }

      case 'drive_chase': {
        const speedRatio = Math.min(1, speedMs / 48);
        // Keep lateral camera subtly centered (zero lurch) and tight behind the car!
        this.desiredOffset.set(
          -carPos.x * 0.35,
          2.55 + portraitUp - speedRatio * 0.16,
          -(6.8 + portraitBack - speedRatio * 0.45)
        );
        const lookAhead = THREE.MathUtils.lerp(16, 22, speedRatio);
        this.desiredLookOffset.set(-carPos.x * 0.5, 1.12, lookAhead);
        const baseFov = this.customFov ?? (this.reducedMotion ? 54 : 52 + speedRatio * 10);
        this.targetFov = baseFov + portraitFovBoost;
        break;
      }

      case 'brake_closeup': {
        // Centered zoom-in on braking (zero lateral X jump when tapping/pumping brakes!)
        const speedRatio = Math.min(1, speedMs / 45);
        this.desiredOffset.set(
          -carPos.x * 0.35,
          2.25 + portraitUp * 0.85,
          -(5.75 + portraitBack * 0.85)
        );
        const lookZ = Math.min(104 - carPos.z, 13 + speedRatio * 5);
        this.desiredLookOffset.set(-carPos.x * 0.5, 0.96, Math.max(4.5, lookZ));
        this.targetFov = (this.customFov ?? 53 + speedRatio * 5) + portraitFovBoost;
        break;
      }

      case 'stop_suspense': {
        // Frame both the stopped car and the cliff edge ahead during the comedic "間"
        const nearCliff = carPos.z > 88;
        this.desiredOffset.set(
          nearCliff ? 3.5 : 2.95,
          (nearCliff ? 2.05 : 2.48) + portraitUp * 0.5,
          -(nearCliff ? 4.5 : 6.1) - portraitBack * 0.55
        );
        const lookAhead = nearCliff ? Math.max(2.2, Math.min(101.8 - carPos.z, 4.2)) : 8.2;
        this.desiredLookOffset.set(0, 0.85, lookAhead);
        this.targetFov = (nearCliff ? 46 : 50) + portraitFovBoost;
        break;
      }

      case 'event_wide': {
        const offset = this.customPosOffset ?? new THREE.Vector3(7.0, 4.6, -8.8);
        const lookOff = this.customLookOffset ?? new THREE.Vector3(0, 1.0, 3.2);
        this.desiredOffset.set(
          offset.x * (isPortrait ? 1.15 : 1.0),
          offset.y + portraitUp,
          offset.z - portraitBack
        );
        this.desiredLookOffset.copy(lookOff);
        this.targetFov = (this.customFov ?? 54) + portraitFovBoost;
        break;
      }

      case 'event_low_angle': {
        const offset = this.customPosOffset ?? new THREE.Vector3(4.3, 1.55, -5.4);
        const lookOff = this.customLookOffset ?? new THREE.Vector3(0, 1.15, 2.4);
        this.desiredOffset.set(
          offset.x * (isPortrait ? 1.12 : 1.0),
          offset.y + portraitUp * 0.4,
          offset.z - portraitBack * 0.65
        );
        this.desiredLookOffset.copy(lookOff);
        this.targetFov = (this.customFov ?? 52) + portraitFovBoost;
        break;
      }

      case 'event_overhead': {
        const offset = this.customPosOffset ?? new THREE.Vector3(5.2, 10.8, -8.0);
        const lookOff = this.customLookOffset ?? new THREE.Vector3(0, 0.6, 2.8);
        this.desiredOffset.set(
          offset.x,
          offset.y + portraitUp * 1.3,
          offset.z - portraitBack
        );
        this.desiredLookOffset.copy(lookOff);
        this.targetFov = (this.customFov ?? 55) + portraitFovBoost;
        break;
      }

      case 'event_front_micro': {
        // Razor-edge close-up for E27 (reclining seat) & E28 (blue butterfly on overhanging hood!)
        const offset = this.customPosOffset ?? new THREE.Vector3(4.1, 1.45, 3.4);
        const lookOff = this.customLookOffset ?? new THREE.Vector3(0, 0.55, 0.95);
        this.desiredOffset.set(
          offset.x * (isPortrait ? 1.22 : 1.0),
          offset.y,
          offset.z
        );
        this.desiredLookOffset.copy(lookOff);
        this.targetFov = (this.customFov ?? 46) + portraitFovBoost;
        break;
      }

      case 'cliff_plunge': {
        // Position camera OUT BEYOND the z = 100m vertical cliff wall (worldZ >= 102.6m)
        // so the cliff cornice NEVER occludes the falling car and high/far arcs stay centered!
        const targetWorldX = THREE.MathUtils.clamp(
          carPos.x + (isPortrait ? 6.8 : 6.0),
          -14.0,
          14.0
        );
        const targetWorldZ = Math.max(
          102.6,
          carPos.z - (isPortrait ? 8.2 : 6.8)
        );
        const targetWorldY =
          carPos.y >= 0
            ? carPos.y + 4.8 + portraitUp
            : Math.max(-28.0, carPos.y * 0.62 + 6.4 + portraitUp);

        this.desiredOffset.set(
          targetWorldX - carPos.x,
          targetWorldY - carPos.y,
          targetWorldZ - carPos.z
        );
        this.desiredLookOffset.set(
          -carPos.x * 0.2,
          -0.35,
          Math.max(0.0, 101.2 - carPos.z)
        );
        this.targetFov = (this.customFov ?? 56) + portraitFovBoost;
        break;
      }

      case 'miracle_leap': {
        // Epic soaring chase camera revealing the hidden lower Miracle Mesa at z=136..176, y=-22!
        this.desiredOffset.set(
          4.4,
          4.8 + portraitUp,
          -(9.6 + portraitBack)
        );
        this.desiredLookOffset.set(0, -2.2, 16.0);
        this.targetFov = (this.customFov ?? 60) + portraitFovBoost;
        break;
      }

      case 'miracle_celebration': {
        const angle = this.orbitTime * 0.75 + 0.6;
        const radius = isPortrait ? 10.2 : 8.2;
        this.desiredOffset.set(
          Math.sin(angle) * radius,
          3.1 + portraitUp * 0.6,
          Math.cos(angle) * radius
        );
        this.desiredLookOffset.set(0, 1.15, 1.2);
        this.targetFov = (this.customFov ?? 52) + portraitFovBoost;
        break;
      }
    }
  }

  private applyWorldTransformWithGuards(): void {
    this.worldPos.copy(this.anchorPos).add(this.currentOffset);
    this.worldLook.copy(this.anchorPos).add(this.currentLookOffset);

    // Terrain Floor Guard: never allow camera to dip inside the y = 0 highway/mesa plateau (z < 101.2m)!
    if (this.worldPos.z < 101.2 && Math.abs(this.worldPos.x) < 19.0 && this.worldPos.y < 0.85) {
      this.worldPos.y = 0.85;
      this.currentOffset.y = 0.85 - this.anchorPos.y;
    }

    // Canyon Abyss Floor Guard: never dip below the y = -70m canyon floor
    if (this.worldPos.y < -66.5) {
      this.worldPos.y = -66.5;
      this.currentOffset.y = -66.5 - this.anchorPos.y;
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

    this.computeDesiredOffsets(carPos, speedMs, countdownProgress);

    // Tight anchor tracking keeps moving cars centered with near-zero velocity lag,
    // while smooth offset damping gives cinematic angle/mode transitions!
    const anchorAlpha = 1 - Math.exp(-34.0 * clampedDt);
    this.anchorPos.lerp(carPos, anchorAlpha);

    const isDrivingMode =
      this.mode === 'drive_chase' ||
      this.mode === 'brake_closeup' ||
      this.mode === 'countdown_hero';
    const offsetDamp = isDrivingMode ? 12.0 : 7.2;
    const lookDamp = isDrivingMode ? 15.0 : 9.5;
    const alphaOffset = 1 - Math.exp(-offsetDamp * clampedDt);
    const alphaLook = 1 - Math.exp(-lookDamp * clampedDt);

    this.currentOffset.lerp(this.desiredOffset, alphaOffset);
    this.currentLookOffset.lerp(this.desiredLookOffset, alphaLook);

    this.applyWorldTransformWithGuards();

    const nextFov = THREE.MathUtils.lerp(
      this.camera.fov,
      this.targetFov,
      1 - Math.exp(-8 * clampedDt)
    );
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.worldPos);
    this.camera.lookAt(this.worldLook);

    // Apply deterministic trauma² screenshake after base transform
    if (this.trauma > 0 && !this.reducedMotion) {
      this.shakeTime += clampedDt;
      this.trauma = Math.max(0, this.trauma - 1.55 * clampedDt);
      const shake = this.trauma * this.trauma;
      const freq = this.shakeTime * 34;
      this.camera.position.x += 0.54 * shake * pseudoNoise(freq, 1);
      this.camera.position.y += 0.48 * shake * pseudoNoise(freq, 2);
      this.camera.rotation.z += 0.075 * shake * pseudoNoise(freq, 3);
    }
  }
}
