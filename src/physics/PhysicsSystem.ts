import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { IPhysicsCarHandle } from '../contracts';
import type { VehicleStateSnapshot } from '../types';
import { HeroCar, type CarVisualEffect, type DriverPose } from '../entities/HeroCar';
import type { ParticleSystem } from '../systems/ParticleSystem';
import type { WorldColliderSyncHooks } from '../world/CanyonWorld';
import { createSeededRandom, randRange } from '../utils/random';

export interface SpawnedDynamicProp {
  id: number;
  mesh: THREE.Object3D;
  body: RAPIER.RigidBody;
}

export interface DrivingStepResult {
  snapshot: VehicleStateSnapshot;
  justStopped: boolean;
  crossedCliff: boolean;
  justShiftedGear: boolean;
  justLockedUp: boolean;
}

export interface PostStopReverseState {
  reverseHoldSec: number;
  triggeredReverse: boolean;
}

type MiracleFlightStage = 'none' | 'airborne' | 'landed' | 'stopped';

const FIXED_TIMESTEP = 1 / 60;
const GRAVITY_Y = -18.0;
const CLIFF_EDGE_Z = 100.0;
const MIRACLE_PAD_Y = -22.0;

// Gear upper thresholds in km/h
const GEAR_THRESHOLDS_KMH = [42, 78, 114, 146, 220] as const;

/**
 * Rapier3D physics world + threshold-braking V8 driving simulation + IPhysicsCarHandle
 * runtime bridge for EventDirector and Game orchestrator.
 */
export class PhysicsSystem implements IPhysicsCarHandle {
  private static wasmInitPromise: Promise<void> | null = null;

  private world!: RAPIER.World;
  private initialized = false;

  // Static / Kinematic world colliders
  private mainRoadBody!: RAPIER.RigidBody;
  private mainRoadCollider!: RAPIER.Collider;
  private cliffSlabBody!: RAPIER.RigidBody;
  private cliffSlabCollider!: RAPIER.Collider;

  // Hero Car Rapier body & collider
  private carBody!: RAPIER.RigidBody;
  private carCollider!: RAPIER.Collider;
  private kinematicMode = true;

  // Dynamic spawned event props & car breakapart debris
  private readonly spawnedProps: SpawnedDynamicProp[] = [];
  private readonly debrisGroup = new THREE.Group();
  private nextPropId = 1;

  // Driving state
  private posX = 0;
  private posY = 0;
  private posZ = 0;
  private speedMs = 0;
  private pitchRad = 0;
  private rollRad = 0;
  private yawRad = 0;
  private isBraking = false;
  private isReversing = false;
  private isLockedUp = false;
  private tireHeat = 0;
  private gear = 1;
  private rpmNormalized = 0.22;
  private grounded = true;

  private hasLaunchedThisRun = false;
  private hasStoppedThisRun = false;
  private shiftKickTimer = 0;
  private driveElapsedSec = 0;
  private smokeEmitTimer = 0;
  private exhaustEmitTimer = 0;
  private dustEmitTimer = 0;

  // Post-stop reverse hold tracking (`E29`)
  private postStopBrakeReleasedOnce = false;
  private reverseHoldSec = 0;
  private triggeredReverse = false;

  // Miracle Jump (`E36`) flight & touchdown state
  private miracleStage: MiracleFlightStage = 'none';
  private miracleFlightElapsed = 0;

  // Fixed-step accumulator
  private accumulator = 0;
  private rng: () => number = createSeededRandom(2026);

  // Reusable scratch math objects (zero GC)
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(
    private readonly scene: THREE.Scene,
    public readonly heroCar: HeroCar,
    private readonly particles: ParticleSystem
  ) {
    this.debrisGroup.name = 'CarBreakapartDebris';
    this.scene.add(this.debrisGroup);
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    if (!PhysicsSystem.wasmInitPromise) {
      PhysicsSystem.wasmInitPromise = RAPIER.init();
    }
    await PhysicsSystem.wasmInitPromise;

    this.world = new RAPIER.World({ x: 0, y: GRAVITY_Y, z: 0 });
    this.world.timestep = FIXED_TIMESTEP;

    this.buildWorldColliders();
    this.buildCarRigidBody();
    this.initialized = true;
    this.reset();
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public setRng(rng: () => number): void {
    this.rng = rng;
  }

  /**
   * Returns hooks that `CanyonWorld.setColliderSyncHooks(...)` can bind so road seesaw tilt,
   * cliff-slab collapse, and road-surface hiding stay synchronized in Rapier!
   */
  public createWorldColliderSyncHooks(): WorldColliderSyncHooks {
    return {
      onRoadTilt: (pivotZ: number, angleRad: number) => {
        if (!this.initialized) return;
        this.syncTiltedRoadBody(this.mainRoadBody, 31.0, pivotZ, angleRad);
        this.syncTiltedRoadBody(this.cliffSlabBody, 90.0, pivotZ, angleRad);
      },
      onCliffSlabCollapse: (_splitZ: number, dropProgress: number) => {
        if (!this.initialized) return;
        const p = Math.max(0, dropProgress);
        if (p <= 0.0001) {
          this.cliffSlabBody.setTranslation({ x: 0, y: 0, z: 90.0 }, true);
          this.cliffSlabBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        } else {
          const fallT = Math.max(0, (p - 0.16) / 0.84);
          const dropY = p < 0.16 ? -(p / 0.16) * 0.38 : -0.38 - fallT * fallT * 56.0;
          const forwardZ = 90.0 + (p < 0.16 ? 0.1 : 0.18 + fallT * 4.8);
          const pitch = p < 0.16 ? (p / 0.16) * 0.09 : 0.09 + fallT * 1.18;
          this.tmpEuler.set(pitch, 0, fallT * 0.14, 'YXZ');
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.cliffSlabBody.setTranslation({ x: 0, y: dropY, z: forwardZ }, true);
          this.cliffSlabBody.setRotation(
            {
              x: this.tmpQuat.x,
              y: this.tmpQuat.y,
              z: this.tmpQuat.z,
              w: this.tmpQuat.w,
            },
            true
          );
        }
      },
      onRoadSurfaceVisible: (visible: boolean) => {
        if (!this.initialized) return;
        this.mainRoadCollider.setEnabled(visible);
        this.cliffSlabCollider.setEnabled(visible);
      },
    };
  }

  // ============================================================================
  // Driving Simulation (`0m .. 100m` Highway)
  // ============================================================================

  /** Optional explicit start call when countdown hits GO! (also auto-triggers on first updateDriving tick). */
  public startDrivingRun(): void {
    this.hasLaunchedThisRun = true;
    this.hasStoppedThisRun = false;
    this.driveElapsedSec = 0;
    if (this.speedMs < 5.5) {
      // Crisp V8 launch off the start line so holding brake at t=0 stops around ~0.48m (< 0.8m for E33!)
      this.speedMs = 5.5;
      this.heroCar.triggerSuspensionImpulse(0.35, -0.055);
    }
  }

  public updateDriving(
    dt: number,
    brakeHeld: boolean,
    worldSkidCallback?: (
      leftPos: THREE.Vector3,
      rightPos: THREE.Vector3,
      intensity: number
    ) => void
  ): DrivingStepResult {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    if (!this.kinematicMode) {
      this.setKinematicMode(true);
    }

    if (!this.hasLaunchedThisRun) {
      this.startDrivingRun();
    }

    this.driveElapsedSec += safeDt;
    this.isBraking = brakeHeld;
    this.isReversing = false;

    const prevGear = this.gear;
    const wasLockedUp = this.isLockedUp;
    let justStopped = false;
    let crossedCliff = false;

    if (!this.hasStoppedThisRun) {
      if (brakeHeld) {
        // Build tire heat rapidly under sustained heavy braking (0 -> 1 in ~0.94s)
        const heatBuildRate = this.speedMs > 5.0 ? 1.06 : 0.45;
        this.tireHeat = Math.min(1.25, this.tireHeat + heatBuildRate * safeDt);

        if (this.tireHeat > 0.72 && this.speedMs > 4.0) {
          this.isLockedUp = true;
        } else if (this.speedMs <= 3.2) {
          this.isLockedUp = false;
        }

        // Peak threshold grip (~31.5 m/s^2) vs locked-wheel kinetic slide (~22.5 m/s^2)
        const decel = this.isLockedUp ? 22.5 : 31.5;
        this.speedMs = Math.max(0, this.speedMs - decel * safeDt);

        if (this.speedMs === 0) {
          this.hasStoppedThisRun = true;
          this.isLockedUp = false;
          justStopped = true;
          // Crisp brake-stop suspension rebound kick!
          this.heroCar.triggerSuspensionImpulse(-0.42, 0.065);
        }
      } else {
        // Rapid tire cooling when feathering / releasing the brake!
        this.tireHeat = Math.max(0, this.tireHeat - 2.45 * safeDt);
        if (this.tireHeat <= 0.65) {
          this.isLockedUp = false;
        }

        // Roaring V8 acceleration curve:
        // Reaches 100 km/h in ~1.42s and ~172 km/h (47.8 m/s) right at z = 100.0m!
        const shiftDip = this.shiftKickTimer > 0 ? 0.55 : 1.0;
        const accel = Math.max(2.5, (23.6 - 0.34 * this.speedMs) * shiftDip);
        this.speedMs += accel * safeDt;
      }

      // Advance along +Z highway
      this.posZ += this.speedMs * safeDt;
    }

    // Subtle controllable fishtail yaw wobble when tires lock up at speed
    if (this.isLockedUp && this.speedMs > 4.0) {
      this.yawRad = Math.sin(this.driveElapsedSec * 21.5) * 0.058;
      this.posX = Math.max(-2.2, Math.min(2.2, this.posX + Math.sin(this.driveElapsedSec * 21.5) * 0.85 * safeDt));
    } else {
      this.yawRad *= Math.max(0, 1 - safeDt * 10);
    }

    // Simulated 5-speed transmission & RPM curve
    const speedKmh = this.speedMs * 3.6;
    let newGear = 1;
    for (let g = 0; g < GEAR_THRESHOLDS_KMH.length; g++) {
      if (speedKmh < GEAR_THRESHOLDS_KMH[g]) {
        newGear = g + 1;
        break;
      }
      newGear = 5;
    }
    this.gear = newGear;

    const justShiftedGear = newGear > prevGear && !brakeHeld;
    if (justShiftedGear) {
      this.shiftKickTimer = 0.09;
      this.heroCar.triggerSuspensionImpulse(0.24, -0.042);
      this.heroCar.getExhaustWorldPositions(this.tmpVecA, this.tmpVecB);
      this.particles.emitExhaustPuff(this.tmpVecA, this.tmpVecB, 1.0);
    }
    if (this.shiftKickTimer > 0) {
      this.shiftKickTimer = Math.max(0, this.shiftKickTimer - safeDt);
    }

    const gearMinKmh = this.gear === 1 ? 0 : GEAR_THRESHOLDS_KMH[this.gear - 2] * 0.78;
    const gearMaxKmh = GEAR_THRESHOLDS_KMH[this.gear - 1];
    this.rpmNormalized =
      this.speedMs <= 0.05
        ? 0.18
        : Math.max(0.22, Math.min(0.99, (speedKmh - gearMinKmh) / Math.max(10, gearMaxKmh - gearMinKmh)));

    // Chassis pitch & roll targets
    let targetPitch = 0;
    if (brakeHeld && this.speedMs > 0.3) {
      targetPitch = this.isLockedUp ? 0.095 : 0.082; // Nose-dive under heavy braking
    } else if (!brakeHeld && !this.hasStoppedThisRun && this.speedMs > 1.0) {
      targetPitch = this.shiftKickTimer > 0 ? -0.05 : -0.026; // Rear squat under V8 torque
    }
    const targetRoll = this.isLockedUp ? Math.cos(this.driveElapsedSec * 21.5) * 0.048 : 0;

    this.pitchRad = targetPitch;
    this.rollRad = targetRoll;
    this.grounded = this.posZ <= CLIFF_EDGE_Z;

    // Sync car kinematic pose at y = 0.0 road surface
    this.posY = 0.0;
    this.applyKinematicTransformToCar(this.posX, this.posY, this.posZ, 0, this.yawRad, 0);

    // Update HeroCar suspension, wheels, driver, scarf & brake lights
    this.heroCar.updateVisuals(safeDt, {
      speedMs: this.speedMs,
      isBraking: this.isBraking,
      isReversing: false,
      isLockedUp: this.isLockedUp,
      steerAngleRad: -this.yawRad * 1.6,
      targetPitchRad: targetPitch,
      targetRollRad: targetRoll,
      rpmNormalized: this.rpmNormalized,
    });

    // Skidmarks, tire smoke, exhaust puffs & desert dust
    if (brakeHeld && this.speedMs > 3.5 && this.posZ <= CLIFF_EDGE_Z) {
      const skidIntensity = this.isLockedUp
        ? 0.95
        : Math.max(0, (this.tireHeat - 0.28) * 0.95);
      if (skidIntensity > 0.08 && worldSkidCallback) {
        this.heroCar.getRearSkidWorldPositions(this.tmpVecA, this.tmpVecB);
        worldSkidCallback(this.tmpVecA, this.tmpVecB, skidIntensity);
      }

      if (this.isLockedUp) {
        this.smokeEmitTimer += safeDt;
        if (this.smokeEmitTimer >= 0.032) {
          this.smokeEmitTimer = 0;
          this.heroCar.getRearSkidWorldPositions(this.tmpVecA, this.tmpVecB);
          this.particles.emitTireSmoke(this.tmpVecA, this.tmpVecB, 0.95);
        }
      }
    }

    if (!brakeHeld && this.speedMs > 2.0 && this.posZ <= CLIFF_EDGE_Z) {
      this.exhaustEmitTimer += safeDt;
      if (this.exhaustEmitTimer >= 0.075) {
        this.exhaustEmitTimer = 0;
        this.heroCar.getExhaustWorldPositions(this.tmpVecA, this.tmpVecB);
        this.particles.emitExhaustPuff(this.tmpVecA, this.tmpVecB, 0.45);
      }

      this.dustEmitTimer += safeDt;
      if (this.dustEmitTimer >= 0.055) {
        this.dustEmitTimer = 0;
        this.tmpVecA.set(this.posX, this.posY, this.posZ);
        this.particles.emitRoadDust(this.tmpVecA, Math.min(1, this.speedMs / 40));
      }
    }

    if (this.posZ >= CLIFF_EDGE_Z) {
      crossedCliff = true;
    }

    // Step any background dynamic props if present
    this.stepDynamicWorldOnly(safeDt);

    return {
      snapshot: this.getVehicleStateSnapshot(),
      justStopped,
      crossedCliff,
      justShiftedGear,
      justLockedUp: !wasLockedUp && this.isLockedUp,
    };
  }

  /**
   * Call during `stopping_pause` if you want PhysicsSystem to track post-stop Reverse input (`E29`):
   * illuminates white reverse lamps, gently creeps backward once engaged, and flags `triggeredReverse`.
   */
  public updatePostStopReverse(dt: number, brakeOrReverseHeld: boolean): PostStopReverseState {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    if (!brakeOrReverseHeld) {
      this.postStopBrakeReleasedOnce = true;
      this.reverseHoldSec = Math.max(0, this.reverseHoldSec - safeDt * 2.0);
      this.isReversing = false;
    } else {
      // Holding continuously after stop OR re-pressing brake after stopping charges reverse gear
      const rate = this.postStopBrakeReleasedOnce ? 1.35 : 0.85;
      this.reverseHoldSec += safeDt * rate;
      this.isReversing = this.reverseHoldSec > 0.18;
      if (this.isReversing) {
        this.posZ = Math.max(-18, this.posZ - 0.55 * safeDt);
        this.applyKinematicTransformToCar(this.posX, this.posY, this.posZ, -0.02, this.yawRad, 0);
      }
      if (this.reverseHoldSec >= 0.52) {
        this.triggeredReverse = true;
      }
    }

    this.heroCar.updateVisuals(safeDt, {
      speedMs: this.isReversing ? -0.55 : 0,
      isBraking: brakeOrReverseHeld && !this.isReversing,
      isReversing: this.isReversing,
      isLockedUp: false,
      steerAngleRad: 0,
      targetPitchRad: this.isReversing ? -0.025 : 0,
      targetRollRad: 0,
      rpmNormalized: this.isReversing ? 0.35 : 0.18,
    });

    return {
      reverseHoldSec: this.reverseHoldSec,
      triggeredReverse: this.triggeredReverse,
    };
  }

  // ============================================================================
  // Cliff Crossing Outcomes (`E36` Miracle Jump & `E35` Late-Brake Plunge)
  // ============================================================================

  /**
   * Launches the HeroCar at `(0, 0.35, 100.25)` into full-throttle ballistic flight across
   * the canyon chasm onto the hidden Lower Miracle Mesa (`z = 136..176m, y = -22.0m`).
   *
   * Trajectory verification (`g = -18 m/s^2`, `y0 = 0.35m -> -22.0m`, `vy0 = +2.2 m/s`, `vz0 = 33.0 m/s`):
   * Flight time `t = 1.703s`, horizontal travel `dz = 56.2m` -> lands at `z = 156.45m` (dead center of pad!).
   */
  public launchMiracleJump(): void {
    this.miracleStage = 'airborne';
    this.miracleFlightElapsed = 0;
    this.grounded = false;
    this.isBraking = false;
    this.isLockedUp = false;

    this.setKinematicMode(false);
    this.carBody.enableCcd(true);
    this.carBody.setLinearDamping(0.0);
    this.carBody.setAngularDamping(4.5);

    this.setPosition(0, 0.35, 100.25);
    this.setRotationEuler(-0.08, 0, 0);
    this.carBody.setLinvel({ x: 0, y: 2.2, z: 33.0 }, true);
    this.carBody.setAngvel({ x: 0.06, y: 0, z: 0 }, true);
    this.carBody.wakeUp();

    this.tmpVecA.set(0, 0.3, 100.0);
    this.particles.emitBurst('sparks', this.tmpVecA, 28);
    this.particles.emitBurst('dust', this.tmpVecA, 22);
  }

  public hasMiracleLanded(): boolean {
    return this.miracleStage === 'landed' || this.miracleStage === 'stopped';
  }

  public isMiracleStopped(): boolean {
    return this.miracleStage === 'stopped';
  }

  /**
   * Switches HeroCar to Rapier dynamic body at `z = 100.25m` with forward speed clamped `<= 15.5 m/s`
   * + forward nose-over pitch torque so it ALWAYS falls short of `z = 136m` and tumbles into the abyss!
   */
  public launchLateBrakeOvershoot(currentSpeedMs: number): void {
    this.miracleStage = 'none';
    this.grounded = false;
    this.isLockedUp = false;

    const exitVz = Math.max(4.5, Math.min(15.5, currentSpeedMs));
    this.setKinematicMode(false);
    this.carBody.enableCcd(true);
    this.carBody.setLinearDamping(0.18);
    this.carBody.setAngularDamping(0.42);

    this.setPosition(this.posX, Math.max(0.08, this.posY), Math.max(100.28, this.posZ));
    this.carBody.setLinvel({ x: this.yawRad * 4.0, y: -0.8, z: exitVz }, true);
    this.carBody.setAngvel(
      {
        x: 2.15,
        y: (this.rng() - 0.5) * 0.8,
        z: (this.rng() - 0.5) * 0.9,
      },
      true
    );
    this.carBody.wakeUp();
  }

  /**
   * Advances Rapier physics world & syncs HeroCar + all dynamic props during
   * `event_playing`, `falling`, `true_clear_flight`, and `true_clear_landed` phases.
   */
  public stepPhysics(dt: number): VehicleStateSnapshot {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    if (!this.initialized) {
      return this.getVehicleStateSnapshot();
    }

    this.stepDynamicWorldOnly(safeDt);

    if (!this.kinematicMode) {
      const t = this.carBody.translation();
      const r = this.carBody.rotation();
      const v = this.carBody.linvel();

      this.posX = t.x;
      this.posY = t.y;
      this.posZ = t.z;
      this.speedMs = Math.hypot(v.x, v.y, v.z);

      this.tmpQuat.set(r.x, r.y, r.z, r.w);
      this.tmpEuler.setFromQuaternion(this.tmpQuat, 'YXZ');
      this.pitchRad = this.tmpEuler.x;
      this.yawRad = this.tmpEuler.y;
      this.rollRad = this.tmpEuler.z;

      this.heroCar.root.position.set(t.x, t.y, t.z);
      this.heroCar.root.quaternion.copy(this.tmpQuat);

      this.updateMiracleTouchdownControl(safeDt, t, v);

      this.heroCar.updateVisuals(safeDt, {
        speedMs: v.z,
        isBraking: this.miracleStage === 'landed',
        isReversing: false,
        isLockedUp: false,
        steerAngleRad: 0,
        targetPitchRad: 0,
        targetRollRad: 0,
        rpmNormalized: Math.min(1, Math.max(0.2, this.speedMs / 48)),
      });
    } else {
      // Even in scripted kinematic event phases, keep scarf/driverpose/FX animating!
      this.heroCar.updateVisuals(safeDt, {
        speedMs: this.speedMs,
        isBraking: this.isBraking,
        isReversing: this.isReversing,
        isLockedUp: this.isLockedUp,
        steerAngleRad: 0,
        targetPitchRad: this.pitchRad,
        targetRollRad: this.rollRad,
        rpmNormalized: this.rpmNormalized,
      });
    }

    return this.getVehicleStateSnapshot();
  }

  /** Alias for convenience */
  public update(dt: number): VehicleStateSnapshot {
    return this.stepPhysics(dt);
  }

  public getVehicleStateSnapshot(): VehicleStateSnapshot {
    return {
      z: this.posZ,
      x: this.posX,
      y: this.posY,
      speedMs: this.speedMs,
      speedKmh: this.speedMs * 3.6,
      isBraking: this.isBraking,
      isLockedUp: this.isLockedUp,
      tireHeat: Math.min(1, this.tireHeat),
      pitchRad: this.pitchRad,
      rollRad: this.rollRad,
      yawRad: this.yawRad,
      gear: this.gear,
      rpmNormalized: this.rpmNormalized,
      grounded: this.grounded,
    };
  }

  // ============================================================================
  // IPhysicsCarHandle Implementation (`src/contracts.ts`)
  // ============================================================================

  public setKinematicMode(kinematic: boolean): void {
    if (!this.initialized) {
      this.kinematicMode = kinematic;
      return;
    }

    // Always synchronize Rapier rigid body transform from current (posX, posY, posZ, pitch, yaw, roll)
    // BEFORE toggling body type so switching Kinematic -> Dynamic NEVER snaps back to a stale (0,0,0) origin!
    const safeY =
      !kinematic && this.posZ <= CLIFF_EDGE_Z && this.posY > -0.25
        ? Math.max(0.02, this.posY)
        : this.posY;
    this.posY = safeY;
    this.heroCar.root.position.set(this.posX, safeY, this.posZ);

    this.tmpEuler.set(this.pitchRad, this.yawRad, this.rollRad, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.heroCar.root.quaternion.copy(this.tmpQuat);
    const rot = {
      x: this.tmpQuat.x,
      y: this.tmpQuat.y,
      z: this.tmpQuat.z,
      w: this.tmpQuat.w,
    };

    this.carBody.setTranslation({ x: this.posX, y: safeY, z: this.posZ }, true);
    this.carBody.setRotation(rot, true);

    if (this.kinematicMode === kinematic) {
      if (kinematic) {
        this.carBody.setNextKinematicTranslation({ x: this.posX, y: safeY, z: this.posZ });
        this.carBody.setNextKinematicRotation(rot);
      }
      return;
    }

    this.kinematicMode = kinematic;

    if (kinematic) {
      this.carBody.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
      this.carBody.setTranslation({ x: this.posX, y: safeY, z: this.posZ }, true);
      this.carBody.setNextKinematicTranslation({ x: this.posX, y: safeY, z: this.posZ });
      this.carBody.setRotation(rot, true);
      this.carBody.setNextKinematicRotation(rot);
      this.carBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.carBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    } else {
      this.carBody.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      this.carBody.setTranslation({ x: this.posX, y: safeY, z: this.posZ }, true);
      this.carBody.setRotation(rot, true);
      this.carBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.carBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.carBody.setLinearDamping(0.14);
      this.carBody.setAngularDamping(0.45);
      this.carBody.enableCcd(true);
      this.carBody.wakeUp();
    }
  }

  public getPosition(out?: THREE.Vector3): THREE.Vector3 {
    const target = out ?? new THREE.Vector3();
    if (this.initialized && !this.kinematicMode) {
      const t = this.carBody.translation();
      this.posX = t.x;
      this.posY = t.y;
      this.posZ = t.z;
    }
    return target.set(this.posX, this.posY, this.posZ);
  }

  public setPosition(x: number, y: number, z: number): void {
    this.posX = x;
    this.posY = y;
    this.posZ = z;
    this.heroCar.root.position.set(x, y, z);

    if (!this.initialized) return;
    this.carBody.setTranslation({ x, y, z }, true);
    if (this.kinematicMode) {
      this.carBody.setNextKinematicTranslation({ x, y, z });
    }
  }

  public getQuaternion(out?: THREE.Quaternion): THREE.Quaternion {
    const target = out ?? new THREE.Quaternion();
    if (this.initialized && !this.kinematicMode) {
      const r = this.carBody.rotation();
      return target.set(r.x, r.y, r.z, r.w);
    }
    return target.copy(this.heroCar.root.quaternion);
  }

  public setRotationEuler(pitchX: number, yawY: number, rollZ: number): void {
    this.pitchRad = pitchX;
    this.yawRad = yawY;
    this.rollRad = rollZ;

    this.tmpEuler.set(pitchX, yawY, rollZ, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.heroCar.root.quaternion.copy(this.tmpQuat);

    if (!this.initialized) return;
    const rot = {
      x: this.tmpQuat.x,
      y: this.tmpQuat.y,
      z: this.tmpQuat.z,
      w: this.tmpQuat.w,
    };
    this.carBody.setRotation(rot, true);
    if (this.kinematicMode) {
      this.carBody.setNextKinematicRotation(rot);
    }
  }

  public setVelocity(vx: number, vy: number, vz: number): void {
    if (this.kinematicMode) {
      this.setKinematicMode(false);
    }
    this.speedMs = Math.hypot(vx, vy, vz);
    if (!this.initialized) return;
    this.carBody.setLinvel({ x: vx, y: vy, z: vz }, true);
    this.carBody.wakeUp();
  }

  public getVelocity(out?: THREE.Vector3): THREE.Vector3 {
    const target = out ?? new THREE.Vector3();
    if (this.initialized && !this.kinematicMode) {
      const v = this.carBody.linvel();
      return target.set(v.x, v.y, v.z);
    }
    return target.set(0, 0, this.speedMs);
  }

  public setAngularVelocity(wx: number, wy: number, wz: number): void {
    if (this.kinematicMode) {
      this.setKinematicMode(false);
    }
    if (!this.initialized) return;
    this.carBody.setAngvel({ x: wx, y: wy, z: wz }, true);
    this.carBody.wakeUp();
  }

  public applyImpulse(
    ix: number,
    iy: number,
    iz: number,
    torqueX = 0,
    torqueY = 0,
    torqueZ = 0
  ): void {
    if (this.kinematicMode) {
      this.setKinematicMode(false);
    }
    if (!this.initialized) return;

    this.carBody.applyImpulse({ x: ix, y: iy, z: iz }, true);
    if (torqueX !== 0 || torqueY !== 0 || torqueZ !== 0) {
      this.carBody.applyTorqueImpulse({ x: torqueX, y: torqueY, z: torqueZ }, true);
    }

    // Clamp extreme instantaneous velocity so massive comedic impulses never NaN or exit the skybox
    const v = this.carBody.linvel();
    const linMag = Math.hypot(v.x, v.y, v.z);
    const maxLin = 78.0;
    if (linMag > maxLin) {
      const scale = maxLin / linMag;
      this.carBody.setLinvel({ x: v.x * scale, y: v.y * scale, z: v.z * scale }, true);
    }

    const w = this.carBody.angvel();
    const angMag = Math.hypot(w.x, w.y, w.z);
    const maxAng = 16.0;
    if (angMag > maxAng) {
      const scale = maxAng / angMag;
      this.carBody.setAngvel({ x: w.x * scale, y: w.y * scale, z: w.z * scale }, true);
    }

    this.carBody.wakeUp();
  }

  public spawnDynamicProp(options: {
    mesh: THREE.Object3D;
    shape: 'box' | 'sphere' | 'cylinder';
    halfExtents?: [number, number, number];
    radius?: number;
    position: [number, number, number];
    velocity?: [number, number, number];
    angularVelocity?: [number, number, number];
    mass?: number;
    restitution?: number;
    friction?: number;
  }): number {
    const [px, py, pz] = options.position;
    options.mesh.position.set(px, py, pz);

    if (!this.initialized) {
      return -1;
    }

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(px, py, pz)
      .setCcdEnabled(true)
      .setLinearDamping(0.08)
      .setAngularDamping(0.2);

    if (options.mesh.quaternion) {
      const q = options.mesh.quaternion;
      bodyDesc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }

    const body = this.world.createRigidBody(bodyDesc);

    let colDesc: RAPIER.ColliderDesc;
    if (options.shape === 'sphere') {
      const r = Math.max(0.08, options.radius ?? options.halfExtents?.[0] ?? 0.5);
      colDesc = RAPIER.ColliderDesc.ball(r);
    } else if (options.shape === 'cylinder') {
      const hh = Math.max(0.05, options.halfExtents?.[0] ?? 0.5);
      const r = Math.max(
        0.08,
        options.halfExtents?.[1] && options.halfExtents[1] > 0
          ? options.halfExtents[1]
          : (options.radius ?? 0.5)
      );
      colDesc = RAPIER.ColliderDesc.cylinder(hh, r);
    } else {
      const hx = Math.max(0.05, options.halfExtents?.[0] ?? 0.5);
      const hy = Math.max(0.05, options.halfExtents?.[1] ?? 0.5);
      const hz = Math.max(0.05, options.halfExtents?.[2] ?? 0.5);
      colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
    }

    colDesc
      .setMass(Math.max(0.5, options.mass ?? 25.0))
      .setRestitution(options.restitution ?? 0.35)
      .setFriction(options.friction ?? 0.6);

    this.world.createCollider(colDesc, body);

    if (options.velocity) {
      body.setLinvel(
        { x: options.velocity[0], y: options.velocity[1], z: options.velocity[2] },
        true
      );
    }
    if (options.angularVelocity) {
      body.setAngvel(
        {
          x: options.angularVelocity[0],
          y: options.angularVelocity[1],
          z: options.angularVelocity[2],
        },
        true
      );
    }

    const id = this.nextPropId++;
    this.spawnedProps.push({ id, mesh: options.mesh, body });
    return id;
  }

  public triggerCarBreakapart(intensity = 1.0): void {
    const scale = Math.max(0.4, Math.min(3.0, intensity));
    const pieces = this.heroCar.extractBreakapartPieces();
    const baseVel = this.getVelocity(this.tmpVecA);

    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      piece.mesh.quaternion.copy(piece.worldQuaternion);
      this.debrisGroup.add(piece.mesh);

      const spreadAngle = (i / Math.max(1, pieces.length)) * Math.PI * 2 + this.rng() * 0.6;
      const vx = baseVel.x * 0.6 + Math.cos(spreadAngle) * randRange(this.rng, 3.5, 8.5) * scale;
      const vy = Math.max(2.5, baseVel.y * 0.4) + randRange(this.rng, 5.5, 11.5) * scale;
      const vz = baseVel.z * 0.65 + Math.sin(spreadAngle) * randRange(this.rng, 3.0, 8.0) * scale;

      this.spawnDynamicProp({
        mesh: piece.mesh,
        shape: piece.shape,
        halfExtents: piece.halfExtents,
        position: [piece.worldPosition.x, piece.worldPosition.y, piece.worldPosition.z],
        velocity: [vx, vy, vz],
        angularVelocity: [
          randRange(this.rng, -9, 9) * scale,
          randRange(this.rng, -9, 9) * scale,
          randRange(this.rng, -9, 9) * scale,
        ],
        mass: 1.4,
        restitution: 0.45,
        friction: 0.5,
      });
    }

    const carPos = this.getPosition(this.tmpVecB);
    carPos.y += 0.6;
    this.particles.emitBurst('sparks', carPos, 30);
    this.particles.emitBurst('smoke', carPos, 18);
  }

  public setDriverPose(pose: DriverPose): void {
    this.heroCar.setDriverPose(pose);
  }

  public setCarVisualEffect(effect: CarVisualEffect, progress = 1): void {
    this.heroCar.setCarVisualEffect(effect, progress);
  }

  public getRapierWorld(): RAPIER.World {
    return this.world;
  }

  // ============================================================================
  // Reset & Cleanup
  // ============================================================================

  public reset(): void {
    // 1. Remove all dynamic event & debris rigid bodies from Rapier
    if (this.initialized) {
      for (const prop of this.spawnedProps) {
        if (this.world.bodies.contains(prop.body.handle)) {
          this.world.removeRigidBody(prop.body);
        }
      }
    }
    this.spawnedProps.length = 0;

    // Clear internal car-breakapart debris meshes & dispose transient geometries
    while (this.debrisGroup.children.length > 0) {
      const child = this.debrisGroup.children[this.debrisGroup.children.length - 1];
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry?.dispose();
        }
      });
      this.debrisGroup.remove(child);
    }

    // 2. Restore road colliders to level pristine highway
    if (this.initialized) {
      this.mainRoadCollider.setEnabled(true);
      this.cliffSlabCollider.setEnabled(true);
      this.mainRoadBody.setTranslation({ x: 0, y: 0, z: 31.0 }, true);
      this.mainRoadBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      this.cliffSlabBody.setTranslation({ x: 0, y: 0, z: 90.0 }, true);
      this.cliffSlabBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    }

    // 3. Reset driving & vehicle state at start line `(0, 0, 0)`
    this.posX = 0;
    this.posY = 0;
    this.posZ = 0;
    this.speedMs = 0;
    this.pitchRad = 0;
    this.rollRad = 0;
    this.yawRad = 0;
    this.isBraking = false;
    this.isReversing = false;
    this.isLockedUp = false;
    this.tireHeat = 0;
    this.gear = 1;
    this.rpmNormalized = 0.18;
    this.grounded = true;

    this.hasLaunchedThisRun = false;
    this.hasStoppedThisRun = false;
    this.shiftKickTimer = 0;
    this.driveElapsedSec = 0;
    this.smokeEmitTimer = 0;
    this.exhaustEmitTimer = 0;
    this.dustEmitTimer = 0;

    this.postStopBrakeReleasedOnce = false;
    this.reverseHoldSec = 0;
    this.triggeredReverse = false;

    this.miracleStage = 'none';
    this.miracleFlightElapsed = 0;
    this.accumulator = 0;

    this.heroCar.reset();
    this.setKinematicMode(true);
    this.setPosition(0, 0, 0);
    this.setRotationEuler(0, 0, 0);
  }

  public dispose(): void {
    this.reset();
    this.scene.remove(this.debrisGroup);
    if (this.initialized) {
      this.world.free();
      this.initialized = false;
    }
  }

  // ============================================================================
  // Internal Rapier Setup & Step Helpers
  // ============================================================================

  private buildWorldColliders(): void {
    // 1. Main Highway Deck (`z = -28.0m .. 90.0m`, top strictly at `y = 0.0m`)
    this.mainRoadBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, 31.0)
    );
    this.mainRoadCollider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(6.8, 2.0, 59.0)
        .setTranslation(0, -2.0, 0)
        .setFriction(0.85)
        .setRestitution(0.08),
      this.mainRoadBody
    );

    // 2. Cliff Brink Slab (`z = 90.0m .. 100.0m`, top strictly at `y = 0.0m`, pivot at `z = 90.0m`)
    this.cliffSlabBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, 90.0)
    );
    this.cliffSlabCollider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(6.8, 2.0, 5.0)
        .setTranslation(0, -2.0, 5.0)
        .setFriction(0.85)
        .setRestitution(0.08),
      this.cliffSlabBody
    );

    // 3. Sheer Cliff Vertical Wall (`z = 99.4m`, `y = -4m .. -70m`)
    const cliffWallBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, -37.0, 99.4)
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(22.0, 33.0, 0.6).setFriction(0.6).setRestitution(0.25),
      cliffWallBody
    );

    // 4. Canyon Abyss Floor (`y = -70.0m`)
    const abyssBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, -72.0, 140.0)
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(320.0, 2.0, 320.0).setFriction(0.8).setRestitution(0.22),
      abyssBody
    );

    // 5. Hidden Lower Miracle Landing Mesa (`z = 136.0m .. 176.0m`, top strictly at `y = -22.0m`, width = `22.0m`)
    const miracleBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, -46.0, 156.0)
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(11.0, 24.0, 20.0).setFriction(0.95).setRestitution(0.04),
      miracleBody
    );

    // Miracle Mesa side guide curbs & cushioned catch-berm at z = 175.2m
    for (const sx of [-10.5, 10.5]) {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.6, 1.2, 20.0)
          .setTranslation(sx, 24.8, 0)
          .setFriction(0.5)
          .setRestitution(0.1),
        miracleBody
      );
    }
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(11.0, 2.2, 1.0)
        .setTranslation(0, 25.8, 19.2)
        .setFriction(1.4)
        .setRestitution(0.05),
      miracleBody
    );
  }

  private buildCarRigidBody(): void {
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(0, 0, 0)
      .setCcdEnabled(true);
    this.carBody = this.world.createRigidBody(bodyDesc);

    // Collider offset +0.52m in local Y so car origin `(0, 0, z)` sits wheels flush on `y = 0`!
    const colDesc = RAPIER.ColliderDesc.cuboid(0.94, 0.5, 2.04)
      .setTranslation(0, 0.52, 0)
      .setMass(5.0)
      .setFriction(0.62)
      .setRestitution(0.16);
    this.carCollider = this.world.createCollider(colDesc, this.carBody);
  }

  private applyKinematicTransformToCar(
    x: number,
    y: number,
    z: number,
    pitch: number,
    yaw: number,
    roll: number
  ): void {
    this.heroCar.root.position.set(x, y, z);
    this.tmpEuler.set(pitch, yaw, roll, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.heroCar.root.quaternion.copy(this.tmpQuat);

    if (!this.initialized) return;
    const rot = {
      x: this.tmpQuat.x,
      y: this.tmpQuat.y,
      z: this.tmpQuat.z,
      w: this.tmpQuat.w,
    };
    this.carBody.setTranslation({ x, y, z }, true);
    this.carBody.setNextKinematicTranslation({ x, y, z });
    this.carBody.setRotation(rot, true);
    this.carBody.setNextKinematicRotation(rot);
  }

  private syncTiltedRoadBody(
    body: RAPIER.RigidBody,
    restOriginZ: number,
    pivotZ: number,
    angleRad: number
  ): void {
    const dz = restOriginZ - pivotZ;
    // Rotate (0, 0, dz) around +X by angleRad: y' = -dz * sin(a), z' = pivotZ + dz * cos(a)
    const ny = -dz * Math.sin(angleRad);
    const nz = pivotZ + dz * Math.cos(angleRad);
    this.tmpEuler.set(angleRad, 0, 0, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);

    body.setTranslation({ x: 0, y: ny, z: nz }, true);
    body.setRotation(
      {
        x: this.tmpQuat.x,
        y: this.tmpQuat.y,
        z: this.tmpQuat.z,
        w: this.tmpQuat.w,
      },
      true
    );
  }

  private stepDynamicWorldOnly(dt: number): void {
    if (!this.initialized) return;
    if (this.kinematicMode && this.spawnedProps.length === 0) return;

    this.accumulator = Math.min(0.12, this.accumulator + dt);
    while (this.accumulator >= FIXED_TIMESTEP) {
      this.world.step();
      this.accumulator -= FIXED_TIMESTEP;
    }

    for (const prop of this.spawnedProps) {
      if (!this.world.bodies.contains(prop.body.handle)) continue;
      const pt = prop.body.translation();
      const pr = prop.body.rotation();
      prop.mesh.position.set(pt.x, pt.y, pt.z);
      prop.mesh.quaternion.set(pr.x, pr.y, pr.z, pr.w);
    }
  }

  private updateMiracleTouchdownControl(
    dt: number,
    t: RAPIER.Vector,
    v: RAPIER.Vector
  ): void {
    if (this.miracleStage === 'none') return;
    this.miracleFlightElapsed += dt;

    if (this.miracleStage === 'airborne') {
      // Keep heroic upright attitude while soaring over the chasm
      this.tmpEuler.set(
        Math.min(0.12, -0.08 + this.miracleFlightElapsed * 0.09),
        0,
        0,
        'YXZ'
      );
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.carBody.setRotation(
        {
          x: this.tmpQuat.x,
          y: this.tmpQuat.y,
          z: this.tmpQuat.z,
          w: this.tmpQuat.w,
        },
        true
      );

      if (t.y <= MIRACLE_PAD_Y + 0.35 && t.z >= 136.0 && t.z <= 176.0) {
        this.miracleStage = 'landed';
        this.grounded = true;

        // Cushion rebound & engage heroic stunt braking toward z ≈ 163.5m under the Miracle Arch!
        this.carBody.setLinvel({ x: 0, y: 0, z: Math.min(26.0, v.z) }, true);
        this.carBody.setAngvel({ x: 0, y: 0.28, z: 0 }, true);
        this.carBody.setLinearDamping(1.35);
        this.carBody.setAngularDamping(5.0);

        this.heroCar.triggerSuspensionImpulse(-0.85, 0.09);
        this.heroCar.setDriverPose('cheer');

        this.tmpVecA.set(t.x, MIRACLE_PAD_Y + 0.15, t.z);
        this.particles.emitBurst('sparks', this.tmpVecA, 36);
        this.particles.emitBurst('dust', this.tmpVecA, 28);
        this.particles.emitBurst('confetti', this.tmpVecA, 42);
      }
    } else if (this.miracleStage === 'landed') {
      this.grounded = true;
      // Smoothly brake to 0 m/s right around z = 163..165m under the Miracle Finish Arch!
      const nextVz = Math.max(0, v.z - 18.5 * dt);
      const nextVx = v.x * Math.max(0, 1 - 6.0 * dt);
      this.carBody.setLinvel({ x: nextVx, y: Math.min(0, v.y), z: nextVz }, true);

      if (nextVz <= 0.15 || t.z >= 166.5) {
        this.miracleStage = 'stopped';
        this.carBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        this.carBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
        this.heroCar.setDriverPose('cheer');
      }
    }
  }
}
