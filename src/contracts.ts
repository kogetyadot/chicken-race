import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type {
  CameraDirective,
  EventDefinition,
  RunTelemetry,
  SoundCueId,
  VehicleStateSnapshot,
} from './types';

/**
 * Shared runtime API exposed by PhysicsSystem + HeroCar + WorldScene + SoundSystem
 * to EventDirector and Game orchestrator. Keeping this contract in `src/contracts.ts`
 * guarantees clean parallel compilation between World/Physics, Events, and UI/Audio!
 */
export interface IPhysicsCarHandle {
  /** Enable/disable Rapier dynamic gravity & collisions vs kinematic/scripted override */
  setKinematicMode(kinematic: boolean): void;
  /** Get current world position of car center (road surface y = 0, start line z = 0, cliff z = 100) */
  getPosition(out?: THREE.Vector3): THREE.Vector3;
  /** Set position directly (works in both kinematic & dynamic modes) */
  setPosition(x: number, y: number, z: number): void;
  /** Get current world quaternion */
  getQuaternion(out?: THREE.Quaternion): THREE.Quaternion;
  /** Set rotation via Euler radians */
  setRotationEuler(pitchX: number, yawY: number, rollZ: number): void;
  /** Apply instantaneous linear velocity (switches to dynamic mode automatically if needed) */
  setVelocity(vx: number, vy: number, vz: number): void;
  /** Get current linear velocity */
  getVelocity(out?: THREE.Vector3): THREE.Vector3;
  /** Apply instantaneous angular velocity (rad/s) */
  setAngularVelocity(wx: number, wy: number, wz: number): void;
  /** Apply continuous force or impulse */
  applyImpulse(ix: number, iy: number, iz: number, torqueX?: number, torqueY?: number, torqueZ?: number): void;
  /** Spawn a dynamic rigid-body prop in Rapier that collides with the car & road, synced to a Three.js Object3D */
  spawnDynamicProp(options: {
    mesh: THREE.Object3D;
    shape: 'box' | 'sphere' | 'cylinder';
    halfExtents?: [number, number, number]; // for box: [hx, hy, hz]; cylinder: [halfHeight, radius, 0]
    radius?: number;                        // for sphere
    position: [number, number, number];
    velocity?: [number, number, number];
    angularVelocity?: [number, number, number];
    mass?: number;
    restitution?: number;
    friction?: number;
  }): number;
  /** Detach comical car parts (bumper, hood, spoiler, wheel) as flying physics debris! */
  triggerCarBreakapart(intensity?: number): void;
  /** Set driver visual pose inside cockpit ('normal' | 'relief_recline' | 'panic' | 'cheer') */
  setDriverPose(pose: 'normal' | 'relief_recline' | 'panic' | 'cheer'): void;
  /** Toggle rocket flames on rear tires (for E32) or visual frost/effects */
  setCarVisualEffect(effect: 'none' | 'tire_fire' | 'frozen' | 'airbag', progress?: number): void;
  /** Access raw Rapier world if needed */
  getRapierWorld(): RAPIER.World;
}

export interface IWorldEventHooks {
  /** Tilt road around a pivot z (for E08 seesaw: angleRad > 0 tilts cliff side DOWN) */
  setRoadTilt(pivotZ: number, angleRad: number): void;
  /** Show/scroll conveyor chevrons on road surface (for E03) */
  setConveyorMode(active: boolean, speed: number): void;
  /** Turn road section into glossy blue ice (for E21 curling) */
  setIceRoadMode(active: boolean): void;
  /** Collapse cliff edge slab from `splitZ`..`100m` downward/rotating into abyss (for E26) */
  collapseCliffSlab(splitZ: number, dropProgress: number): void;
  /** Tip start-line gantry arch forward (for E33, angleRad 0 -> Math.PI/2) */
  setStartArchTip(angleRad: number): void;
  /** Hide road segment locally (e.g. crocodile E19 or tongue E12) */
  setRoadSurfaceVisible(visible: boolean): void;
  /** Trigger celebration fireworks/confetti & trophy on hidden lower landing mesa (E36) */
  setMiracleLandingCelebration(active: boolean, elapsed: number): void;
  /** Emit dust/spark/splash/smoke burst in world space */
  emitBurst(
    type: 'dust' | 'sparks' | 'water' | 'fire' | 'confetti' | 'smoke' | 'coins',
    position: THREE.Vector3,
    count?: number
  ): void;
  /** Reset all road deformations/modes back to pristine highway */
  resetWorldEffects(): void;
}

export interface EventExecutionContext {
  scene: THREE.Scene;
  eventGroup: THREE.Group; // Dedicated group cleared automatically on run reset
  car: IPhysicsCarHandle;
  world: IWorldEventHooks;
  playSound: (cue: SoundCueId, pitchScale?: number, volume?: number) => void;
  setCamera: (directive: CameraDirective) => void;
  addScreenShake: (trauma: number) => void;
  flashScreen: (colorCss?: string, durationMs?: number) => void;
  showCallout: (text: string, subtext?: string, tone?: 'danger' | 'funny' | 'miracle') => void;
  rng: () => number;
  telemetry: RunTelemetry;
  stopDistanceM: number;
}

export interface EventScriptResult {
  /** True once the car has definitively fallen below cliff (`y < -14` or `z > 103.5 && y < -6`) or completed E36 */
  finished: boolean;
}

export interface ISoundSystem {
  unlock(): Promise<void>;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  setBgmMuted(muted: boolean): void;
  isBgmMuted(): boolean;
  startBgm(mode: 'title' | 'drive' | 'miracle' | 'stop'): void;
  stopBgm(): void;
  updateVehicleAudio(snapshot: VehicleStateSnapshot | null, active: boolean): void;
  playCue(cue: SoundCueId, pitchScale?: number, volume?: number): void;
}
