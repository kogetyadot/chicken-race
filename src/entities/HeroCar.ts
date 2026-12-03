import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../assets/MaterialLibrary';

export type DriverPose = 'normal' | 'relief_recline' | 'panic' | 'cheer';
export type CarVisualEffect = 'none' | 'tire_fire' | 'frozen' | 'airbag';

export interface DetachableDebrisPiece {
  mesh: THREE.Object3D;
  worldPosition: THREE.Vector3;
  worldQuaternion: THREE.Quaternion;
  halfExtents: [number, number, number];
  shape: 'box' | 'cylinder';
}

export interface HeroCarVisualInput {
  speedMs: number;
  isBraking: boolean;
  isReversing?: boolean;
  isLockedUp: boolean;
  steerAngleRad?: number;
  targetPitchRad: number;
  targetRollRad: number;
  rpmNormalized: number;
}

/**
 * Bespoke 1970s Southwest Canyon Stunt Muscle Coupe (#77).
 * - Dimensions: length ≈ 4.22m (z = -2.10..+2.12), width ≈ 1.96m, wheel contact at local y = 0.0.
 * - Independent suspension `chassisGroup` pitches on braking/shifts and bounces on E31 / landing.
 * - Open-top targa cockpit showcases the Stunt Driver (helmet, visor, steering arms, 4-link yellow scarf,
 *   and expressive poses including E27 'relief_recline' leaning 39 deg backward!).
 */
export class HeroCar {
  public readonly root = new THREE.Group();
  public readonly chassisGroup = new THREE.Group();

  public static readonly WHEEL_RADIUS = 0.38;
  public static readonly WHEEL_WIDTH = 0.3;
  public static readonly FRONT_AXLE_Z = 1.28;
  public static readonly REAR_AXLE_Z = -1.26;
  public static readonly TRACK_HALF_X = 0.88;

  private readonly wheelSteerGroups: THREE.Group[] = [];
  private readonly wheelSpinGroups: THREE.Group[] = [];

  // Detachable parts for `triggerCarBreakapart`
  private readonly hoodPart = new THREE.Group();
  private readonly frontBumperPart = new THREE.Group();
  private readonly rearSpoilerPart = new THREE.Group();
  private readonly blowerScoopGroup = new THREE.Group();

  // Driver rig
  private readonly seatPivot = new THREE.Group();
  private readonly driverTorsoGroup = new THREE.Group();
  private readonly driverHeadGroup = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly steeringWheelGroup = new THREE.Group();
  private readonly scarfSegments: THREE.Group[] = [];

  // Special visual FX attachments
  private readonly tireFireGroup = new THREE.Group();
  private readonly flameCones: THREE.Mesh[] = [];
  private readonly airbagGroup = new THREE.Group();
  private readonly frostGroup = new THREE.Group();

  // World-space query anchors
  private readonly rearLeftContactAnchor = new THREE.Object3D();
  private readonly rearRightContactAnchor = new THREE.Object3D();
  private readonly leftExhaustAnchor = new THREE.Object3D();
  private readonly rightExhaustAnchor = new THREE.Object3D();

  // State
  private driverPose: DriverPose = 'normal';
  private visualEffect: CarVisualEffect = 'none';
  private visualEffectProgress = 0;

  private currentChassisPitch = 0;
  private currentChassisRoll = 0;
  private suspensionOffsetY = 0;
  private suspensionVelY = 0;
  private currentSeatRecline = 0;
  private wheelSpinAngle = 0;
  private animTime = 0;

  private contactShadowMesh!: THREE.Mesh;
  private contactShadowMat!: THREE.MeshBasicMaterial;
  private contactShadowTex!: THREE.CanvasTexture;

  private readonly disposableGeometries: THREE.BufferGeometry[] = [];

  constructor(private readonly materials: MaterialLibrary) {
    this.root.name = 'HeroCar';
    this.chassisGroup.name = 'HeroCarChassis';

    this.buildWheels();
    this.buildSculptedChassis();
    this.buildCockpitAndDriver();
    this.buildVisualEffectProps();
    this.buildContactBlobShadow();
    this.setupWorldAnchors();
    this.optimizeStaticChassisMeshes();

    this.root.add(this.chassisGroup);
  }

  /**
   * Merges static direct-child meshes that share the exact same material inside each
   * rigid group, preserving all animated/detachable sub-groups and FX.
   */
  private optimizeStaticChassisMeshes(): void {
    const groupsToBatch: THREE.Group[] = [
      this.chassisGroup,
      this.hoodPart,
      this.frontBumperPart,
      this.rearSpoilerPart,
      this.blowerScoopGroup,
      this.driverTorsoGroup,
      this.driverHeadGroup,
      this.steeringWheelGroup,
    ];
    for (const group of groupsToBatch) {
      this.batchGroupByMaterial(group);
    }
  }

  private batchGroupByMaterial(group: THREE.Group): void {
    group.updateMatrixWorld(true);
    const byMaterial = new Map<THREE.Material, THREE.Mesh[]>();

    for (const child of [...group.children]) {
      if (!(child instanceof THREE.Mesh)) continue;
      if (Array.isArray(child.material)) continue;
      const list = byMaterial.get(child.material) ?? [];
      list.push(child);
      byMaterial.set(child.material, list);
    }

    for (const [mat, meshes] of byMaterial.entries()) {
      if (meshes.length <= 1) continue;
      const geos: THREE.BufferGeometry[] = [];
      let castShadow = false;
      let receiveShadow = false;

      for (const m of meshes) {
        m.updateMatrix();
        const cloned = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        cloned.applyMatrix4(m.matrix);
        // Strip mismatched optional attributes if any, keep position/normal/uv
        if (!cloned.attributes.uv) {
          const count = cloned.attributes.position.count;
          cloned.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        geos.push(cloned);
        if (m.castShadow) castShadow = true;
        if (m.receiveShadow) receiveShadow = true;
      }

      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;

      for (const m of meshes) {
        group.remove(m);
      }
      const batched = new THREE.Mesh(this.trackGeo(merged), mat);
      batched.castShadow = castShadow;
      batched.receiveShadow = receiveShadow;
      group.add(batched);
    }
  }

  public setDriverPose(pose: DriverPose): void {
    this.driverPose = pose;
  }

  public getDriverPose(): DriverPose {
    return this.driverPose;
  }

  public setCarVisualEffect(effect: CarVisualEffect, progress = 1): void {
    this.visualEffect = effect;
    this.visualEffectProgress = Math.max(0, Math.min(2, progress));

    this.tireFireGroup.visible = effect === 'tire_fire';
    this.airbagGroup.visible = effect === 'airbag';
    this.frostGroup.visible = effect === 'frozen';
  }

  public triggerSuspensionImpulse(verticalVel: number, pitchKickRad = 0): void {
    this.suspensionVelY += verticalVel;
    this.currentChassisPitch += pitchKickRad;
  }

  public getRearSkidWorldPositions(
    outLeft: THREE.Vector3,
    outRight: THREE.Vector3
  ): void {
    this.root.updateMatrixWorld(true);
    this.rearLeftContactAnchor.getWorldPosition(outLeft);
    this.rearRightContactAnchor.getWorldPosition(outRight);
  }

  public getExhaustWorldPositions(
    outLeft: THREE.Vector3,
    outRight: THREE.Vector3
  ): void {
    this.root.updateMatrixWorld(true);
    this.leftExhaustAnchor.getWorldPosition(outLeft);
    this.rightExhaustAnchor.getWorldPosition(outRight);
  }

  /**
   * Hides detachable cosmetic sub-assemblies on the car and returns cloned Three.js meshes
   * with their exact current world transforms so PhysicsSystem can launch them as Rapier debris!
   */
  public extractBreakapartPieces(): DetachableDebrisPiece[] {
    this.root.updateMatrixWorld(true);
    const pieces: DetachableDebrisPiece[] = [];

    const detachList: Array<{
      part: THREE.Object3D;
      halfExtents: [number, number, number];
      shape: 'box' | 'cylinder';
    }> = [
      { part: this.hoodPart, halfExtents: [0.68, 0.08, 0.62], shape: 'box' },
      { part: this.frontBumperPart, halfExtents: [0.92, 0.11, 0.14], shape: 'box' },
      { part: this.rearSpoilerPart, halfExtents: [0.86, 0.18, 0.18], shape: 'box' },
    ];

    for (const item of detachList) {
      if (!item.part.visible) continue;
      const wp = new THREE.Vector3();
      const wq = new THREE.Quaternion();
      item.part.getWorldPosition(wp);
      item.part.getWorldQuaternion(wq);

      const clone = item.part.clone(true);
      clone.position.set(0, 0, 0);
      clone.rotation.set(0, 0, 0);
      item.part.visible = false;

      pieces.push({
        mesh: clone,
        worldPosition: wp,
        worldQuaternion: wq,
        halfExtents: item.halfExtents,
        shape: item.shape,
      });
    }

    // Bonus flying spare stunt wheel from trunk area
    if (this.wheelSpinGroups.length > 0) {
      const wheelClone = this.wheelSpinGroups[2].clone(true);
      wheelClone.position.set(0, 0, 0);
      const wp = new THREE.Vector3(0, 0.72, -1.45).applyMatrix4(this.root.matrixWorld);
      const wq = new THREE.Quaternion().setFromRotationMatrix(this.root.matrixWorld);
      pieces.push({
        mesh: wheelClone,
        worldPosition: wp,
        worldQuaternion: wq,
        halfExtents: [HeroCar.WHEEL_WIDTH * 0.5, HeroCar.WHEEL_RADIUS, 0],
        shape: 'cylinder',
      });
    }

    return pieces;
  }

  public reset(): void {
    this.hoodPart.visible = true;
    this.frontBumperPart.visible = true;
    this.rearSpoilerPart.visible = true;

    this.driverPose = 'normal';
    this.setCarVisualEffect('none', 0);

    this.currentChassisPitch = 0;
    this.currentChassisRoll = 0;
    this.suspensionOffsetY = 0;
    this.suspensionVelY = 0;
    this.currentSeatRecline = 0;
    this.wheelSpinAngle = 0;

    this.chassisGroup.position.set(0, 0, 0);
    this.chassisGroup.rotation.set(0, 0, 0);
    this.seatPivot.rotation.set(0, 0, 0);
    this.materials.brakeLight.emissiveIntensity = 0.35;
    this.materials.reverseLight.emissiveIntensity = 0.0;
    if (this.contactShadowMesh && this.contactShadowMat) {
      this.contactShadowMesh.visible = true;
      this.contactShadowMesh.position.set(0, 0.025, 0);
      this.contactShadowMat.opacity = 0.62;
    }
  }

  public updateVisuals(dt: number, state: HeroCarVisualInput): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.animTime += safeDt;

    // 1. Spring-damper vertical suspension + smooth pitch/roll response
    const springK = 145;
    const damperC = 17;
    const accelY = -springK * this.suspensionOffsetY - damperC * this.suspensionVelY;
    this.suspensionVelY += accelY * safeDt;
    this.suspensionOffsetY = Math.max(
      -0.14,
      Math.min(0.22, this.suspensionOffsetY + this.suspensionVelY * safeDt)
    );

    // Subtle V8 idle & high-RPM rumble
    const engineRumble =
      Math.sin(this.animTime * (34 + state.rpmNormalized * 38)) *
      (0.002 + state.rpmNormalized * 0.003);

    const lerpRate = Math.min(1, safeDt * 14);
    this.currentChassisPitch += (state.targetPitchRad - this.currentChassisPitch) * lerpRate;
    this.currentChassisRoll += (state.targetRollRad - this.currentChassisRoll) * lerpRate;

    this.chassisGroup.position.y = this.suspensionOffsetY + engineRumble;
    this.chassisGroup.rotation.x = this.currentChassisPitch;
    this.chassisGroup.rotation.z = this.currentChassisRoll;

    // Supercharger hood scoop quiver with RPM
    this.blowerScoopGroup.rotation.z =
      Math.sin(this.animTime * 48) * (0.01 + state.rpmNormalized * 0.025);

    // 2. Brake & Reverse lights (crisp 0.35 -> 3.2 emissive pop on braking)
    this.materials.brakeLight.emissiveIntensity = state.isBraking ? 3.2 : 0.35;
    this.materials.reverseLight.emissiveIntensity = state.isReversing ? 3.0 : 0.0;

    // 3. Wheel spin (locks up visually when tires lock!) & front steering
    if (!state.isLockedUp) {
      this.wheelSpinAngle += (state.speedMs / HeroCar.WHEEL_RADIUS) * safeDt;
    }
    const steer = state.steerAngleRad ?? 0;
    for (let i = 0; i < this.wheelSpinGroups.length; i++) {
      this.wheelSpinGroups[i].rotation.x = this.wheelSpinAngle;
      if (i < 2) {
        this.wheelSteerGroups[i].rotation.y = steer;
      }
    }
    this.steeringWheelGroup.rotation.z = -steer * 3.5;

    // 4. Stunt Driver pose & scarf wind animation
    this.updateDriverRig(safeDt, state.speedMs, state.isBraking);

    // 5. Special FX animation
    this.updateEffectAttachments();

    // 6. Grounded contact blob shadow (tracks road at y=0.025m, fades smoothly when airborne/falling)
    if (this.contactShadowMesh && this.contactShadowMat) {
      const carY = this.root.position.y;
      const carZ = this.root.position.z;
      const overRoad = carZ <= 100.6 && carY > -0.6 && carY < 1.8;
      if (!overRoad) {
        this.contactShadowMesh.visible = false;
      } else {
        const heightAboveRoad = Math.max(0, carY);
        const fade = heightAboveRoad <= 0.25 ? 1 : Math.max(0, 1 - (heightAboveRoad - 0.25) / 1.35);
        this.contactShadowMesh.visible = fade > 0.02;
        this.contactShadowMat.opacity = 0.62 * fade;
        this.contactShadowMesh.position.y = Math.max(-0.5, 0.025 - carY);
      }
    }
  }

  public dispose(): void {
    for (const geo of this.disposableGeometries) {
      geo.dispose();
    }
    this.disposableGeometries.length = 0;
    this.contactShadowMat?.dispose();
    this.contactShadowTex?.dispose();
  }

  private buildContactBlobShadow(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
      grad.addColorStop(0.0, 'rgba(8, 6, 5, 0.92)');
      grad.addColorStop(0.58, 'rgba(10, 7, 5, 0.56)');
      grad.addColorStop(0.84, 'rgba(12, 9, 7, 0.18)');
      grad.addColorStop(1.0, 'rgba(12, 9, 7, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    this.contactShadowTex = new THREE.CanvasTexture(canvas);
    this.contactShadowTex.colorSpace = THREE.SRGBColorSpace;
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const shadowGeo = this.trackGeo(new THREE.PlaneGeometry(2.65, 4.95));
    shadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMesh = new THREE.Mesh(shadowGeo, this.contactShadowMat);
    this.contactShadowMesh.position.set(0, 0.025, 0);
    this.contactShadowMesh.renderOrder = 1;
    this.root.add(this.contactShadowMesh);
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposableGeometries.push(geo);
    return geo;
  }

  private buildWheels(): void {
    const tireGeo = this.trackGeo(
      new THREE.CylinderGeometry(
        HeroCar.WHEEL_RADIUS,
        HeroCar.WHEEL_RADIUS,
        HeroCar.WHEEL_WIDTH,
        22
      )
    );
    tireGeo.rotateZ(Math.PI / 2);

    const sidewallGeo = this.trackGeo(
      new THREE.TorusGeometry(HeroCar.WHEEL_RADIUS - 0.055, 0.058, 10, 22)
    );
    sidewallGeo.rotateY(Math.PI / 2);

    const rimParts: THREE.BufferGeometry[] = [];
    const rimDishBase = new THREE.CylinderGeometry(0.24, 0.24, HeroCar.WHEEL_WIDTH + 0.015, 16);
    rimDishBase.rotateZ(Math.PI / 2);
    rimParts.push(rimDishBase.index ? rimDishBase.toNonIndexed() : rimDishBase.clone());
    rimDishBase.dispose();
    for (let s = 0; s < 3; s++) {
      const sg = new THREE.BoxGeometry(HeroCar.WHEEL_WIDTH + 0.025, 0.042, 0.42);
      sg.rotateX((s * Math.PI) / 3);
      rimParts.push(sg.index ? sg.toNonIndexed() : sg.clone());
      sg.dispose();
    }
    const mergedRimGeo = this.trackGeo(mergeGeometries(rimParts, false)!);
    rimParts.forEach((g) => g.dispose());

    const hubCapGeo = this.trackGeo(
      new THREE.CylinderGeometry(0.08, 0.09, HeroCar.WHEEL_WIDTH + 0.045, 10)
    );
    hubCapGeo.rotateZ(Math.PI / 2);

    const caliperGeo = this.trackGeo(new THREE.BoxGeometry(0.12, 0.17, 0.14));

    const makeMergedTireGeo = (isLeft: boolean) => {
      const tg = tireGeo.index ? tireGeo.toNonIndexed() : tireGeo.clone();
      const sw = sidewallGeo.index ? sidewallGeo.toNonIndexed() : sidewallGeo.clone();
      sw.translate(isLeft ? HeroCar.WHEEL_WIDTH * 0.42 : -HeroCar.WHEEL_WIDTH * 0.42, 0, 0);
      const merged = this.trackGeo(mergeGeometries([tg, sw], false)!);
      tg.dispose();
      sw.dispose();
      return merged;
    };
    const leftTireGeo = makeMergedTireGeo(true);
    const rightTireGeo = makeMergedTireGeo(false);

    const wheelCoords: Array<[number, number, boolean]> = [
      [HeroCar.TRACK_HALF_X, HeroCar.FRONT_AXLE_Z, true],   // Front-Left
      [-HeroCar.TRACK_HALF_X, HeroCar.FRONT_AXLE_Z, false], // Front-Right
      [HeroCar.TRACK_HALF_X, HeroCar.REAR_AXLE_Z, true],    // Rear-Left
      [-HeroCar.TRACK_HALF_X, HeroCar.REAR_AXLE_Z, false],  // Rear-Right
    ];

    for (const [wx, wz, isLeft] of wheelCoords) {
      const steerGroup = new THREE.Group();
      steerGroup.position.set(wx, HeroCar.WHEEL_RADIUS, wz);

      const caliper = new THREE.Mesh(caliperGeo, this.materials.brakeCaliperGold);
      caliper.position.set(isLeft ? 0.06 : -0.06, 0.06, -0.14);
      steerGroup.add(caliper);

      const spinGroup = new THREE.Group();
      const tire = new THREE.Mesh(isLeft ? leftTireGeo : rightTireGeo, this.materials.tireRubber);
      tire.castShadow = true;
      spinGroup.add(tire);

      const rim = new THREE.Mesh(mergedRimGeo, this.materials.wheelRimChrome);
      spinGroup.add(rim);

      const hub = new THREE.Mesh(hubCapGeo, this.materials.carBodyRed);
      spinGroup.add(hub);

      steerGroup.add(spinGroup);
      this.wheelSteerGroups.push(steerGroup);
      this.wheelSpinGroups.push(spinGroup);
      this.root.add(steerGroup);
    }

    // Solid steel front & rear axle bars merged into 1 draw call
    const axleGeos: THREE.BufferGeometry[] = [];
    for (const az of [HeroCar.FRONT_AXLE_Z, HeroCar.REAR_AXLE_Z]) {
      const ag = new THREE.CylinderGeometry(0.045, 0.045, 1.56, 8);
      ag.rotateZ(Math.PI / 2);
      ag.translate(0, HeroCar.WHEEL_RADIUS, az);
      axleGeos.push(ag);
    }
    const mergedAxlesGeo = this.trackGeo(mergeGeometries(axleGeos, false)!);
    axleGeos.forEach((g) => g.dispose());
    this.root.add(new THREE.Mesh(mergedAxlesGeo, this.materials.carDarkTrim));
  }

  private buildSculptedChassis(): void {
    // 1. Sculpted 1970s muscle-car wedge side profile (in Z-Y plane, extruded along X!)
    const profile = new THREE.Shape();
    profile.moveTo(-2.06, 0.36);   // Rear valance bottom
    profile.lineTo(2.04, 0.31);    // Aggressive low front chin spoiler
    profile.lineTo(2.12, 0.56);    // Forward-leaning shark-nose grille peak
    profile.lineTo(1.98, 0.72);    // Front nose bevel
    profile.lineTo(0.62, 0.80);    // Long muscular hood up to cowl
    profile.lineTo(0.46, 0.56);    // Open targa cockpit cutout front
    profile.lineTo(-0.68, 0.56);   // Open targa cockpit floor sill
    profile.lineTo(-0.82, 0.85);   // Rear tonneau haunch rise
    profile.lineTo(-1.88, 0.87);   // Fastback rear deck
    profile.lineTo(-2.08, 0.96);   // Ducktail kickup
    profile.lineTo(-2.10, 0.52);   // Rear tail panel
    profile.closePath();

    const bodyWidth = 1.72;
    const extrudeGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(profile, {
        depth: bodyWidth,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.065,
        bevelSegments: 3,
        curveSegments: 8,
      })
    );
    // ExtrudeGeometry builds shape(x=Z, y=Y) extruded along +Z_local=[0..depth].
    // Rotate +PI/2 around Y so local X_shape -> -Z or -PI/2 around Y:
    // Wait: let's verify exact rotation!
    // For rotateY(-PI/2): (x_s, y_s, z_d) -> (-z_d, y_s, x_s)!
    // Look how clean that is: x_s becomes +Z_world, y_s stays +Y_world, and z_d=[0..depth] becomes [-depth..0]!
    // Translating X by +depth/2 centers X cleanly around 0!
    extrudeGeo.rotateY(-Math.PI / 2);
    extrudeGeo.translate(bodyWidth * 0.5, 0, 0);
    extrudeGeo.computeVertexNormals();

    const mainBody = new THREE.Mesh(extrudeGeo, this.materials.carBodyRed);
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    this.chassisGroup.add(mainBody);

    // 2. Muscular flared wheel-arch fenders
    const archGeo = this.trackGeo(
      new THREE.TorusGeometry(0.44, 0.075, 8, 16, Math.PI)
    );
    archGeo.rotateY(Math.PI / 2);
    const fenderPositions: Array<[number, number]> = [
      [0.89, HeroCar.FRONT_AXLE_Z],
      [-0.89, HeroCar.FRONT_AXLE_Z],
      [0.89, HeroCar.REAR_AXLE_Z],
      [-0.89, HeroCar.REAR_AXLE_Z],
    ];
    for (const [fx, fz] of fenderPositions) {
      const arch = new THREE.Mesh(archGeo, this.materials.carBodyRed);
      arch.position.set(fx, 0.39, fz);
      arch.castShadow = true;
      this.chassisGroup.add(arch);
    }

    // Dark underbody chassis pan
    const underPan = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.62, 0.14, 3.85)),
      this.materials.carDarkTrim
    );
    underPan.position.set(0, 0.32, 0);
    this.chassisGroup.add(underPan);

    // 3. Detachable Hood Panel + Twin Cream Racing Stripes + Chrome Supercharger Blower
    this.hoodPart.position.set(0, 0.81, 1.28);
    const hoodPlate = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.38, 0.045, 1.26)),
      this.materials.carBodyRed
    );
    hoodPlate.rotation.x = 0.06;
    hoodPlate.castShadow = true;
    this.hoodPart.add(hoodPlate);

    const hoodStripeGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.052, 1.28));
    for (const sx of [-0.18, 0.18]) {
      const stripe = new THREE.Mesh(hoodStripeGeo, this.materials.carStripeCream);
      stripe.position.x = sx;
      stripe.rotation.x = 0.06;
      this.hoodPart.add(stripe);
    }

    // #77 Roundel on front hood nose
    const hoodDecal = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.56, 0.56)),
      this.materials.carDecalRoundel
    );
    hoodDecal.rotation.x = -Math.PI / 2 + 0.06;
    hoodDecal.position.set(0, 0.032, 0.32);
    this.hoodPart.add(hoodDecal);

    // Chrome V8 Supercharger Blower Scoop
    this.blowerScoopGroup.position.set(0, 0.09, -0.14);
    const blowerBase = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.44, 0.14, 0.48)),
      this.materials.carChrome
    );
    const blowerHat = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.5, 0.13, 0.42)),
      this.materials.carChrome
    );
    blowerHat.position.set(0, 0.11, 0.03);
    const intakeMouth = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.44, 0.09, 0.05)),
      this.materials.carBodyRed
    );
    intakeMouth.position.set(0, 0.11, 0.23);
    this.blowerScoopGroup.add(blowerBase, blowerHat, intakeMouth);
    this.hoodPart.add(this.blowerScoopGroup);
    this.chassisGroup.add(this.hoodPart);

    // Rear deck twin racing stripes
    const rearStripeGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.03, 1.16));
    for (const sx of [-0.18, 0.18]) {
      const rStripe = new THREE.Mesh(rearStripeGeo, this.materials.carStripeCream);
      rStripe.position.set(sx, 0.935, -1.38);
      this.chassisGroup.add(rStripe);
    }

    // Left & Right Door #77 Racing Roundels
    const doorDecalGeo = this.trackGeo(new THREE.PlaneGeometry(0.54, 0.54));
    const leftDecal = new THREE.Mesh(doorDecalGeo, this.materials.carDecalRoundel);
    leftDecal.position.set(0.932, 0.61, 0.05);
    leftDecal.rotation.y = Math.PI / 2;

    const rightDecal = new THREE.Mesh(doorDecalGeo, this.materials.carDecalRoundel);
    rightDecal.position.set(-0.932, 0.61, 0.05);
    rightDecal.rotation.y = -Math.PI / 2;
    this.chassisGroup.add(leftDecal, rightDecal);

    // Chrome side rocker trim pipes
    const sidePipeGeo = this.trackGeo(new THREE.CylinderGeometry(0.038, 0.038, 1.52, 10));
    sidePipeGeo.rotateX(Math.PI / 2);
    for (const sx of [-0.94, 0.94]) {
      const pipe = new THREE.Mesh(sidePipeGeo, this.materials.carChrome);
      pipe.position.set(sx, 0.33, 0.02);
      this.chassisGroup.add(pipe);
    }

    // 4. Front Grille, 4 Round Muscle Headlights & Detachable Chrome Front Bumper
    const grille = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.56, 0.24, 0.09)),
      this.materials.carDarkTrim
    );
    grille.position.set(0, 0.56, 2.09);
    this.chassisGroup.add(grille);

    const lampBezelGeo = this.trackGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 14));
    lampBezelGeo.rotateX(Math.PI / 2);
    const lampLensGeo = this.trackGeo(new THREE.CylinderGeometry(0.078, 0.078, 0.07, 14));
    lampLensGeo.rotateX(Math.PI / 2);

    for (const lx of [-0.62, -0.41, 0.41, 0.62]) {
      const bezel = new THREE.Mesh(lampBezelGeo, this.materials.carChrome);
      bezel.position.set(lx, 0.57, 2.12);
      const lens = new THREE.Mesh(lampLensGeo, this.materials.headlightGlow);
      lens.position.set(lx, 0.57, 2.13);
      this.chassisGroup.add(bezel, lens);
    }

    this.frontBumperPart.position.set(0, 0.39, 2.15);
    const fBumperBar = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.88, 0.13, 0.16)),
      this.materials.carChrome
    );
    fBumperBar.castShadow = true;
    const fSplitter = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.76, 0.07, 0.22)),
      this.materials.carDarkTrim
    );
    fSplitter.position.set(0, -0.09, -0.03);
    this.frontBumperPart.add(fBumperBar, fSplitter);
    this.chassisGroup.add(this.frontBumperPart);

    // 5. Rear Tail Panel: Full-width Black Garnish Strip, Distinct Glowing Brake Lamps, Smoked Reverse Lamps
    const tailPanel = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.86, 0.29, 0.1)),
      this.materials.carDarkTrim
    );
    tailPanel.position.set(0, 0.69, -2.14);
    this.chassisGroup.add(tailPanel);

    const brakeLensGeo = this.trackGeo(new THREE.BoxGeometry(0.56, 0.16, 0.08));
    for (const bx of [-0.56, 0.56]) {
      const bLight = new THREE.Mesh(brakeLensGeo, this.materials.brakeLight);
      bLight.position.set(bx, 0.69, -2.18);
      this.chassisGroup.add(bLight);
    }

    const revLensGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.09, 0.05));
    for (const rx of [-0.12, 0.12]) {
      const rLight = new THREE.Mesh(revLensGeo, this.materials.reverseLight);
      rLight.position.set(rx, 0.69, -2.175);
      this.chassisGroup.add(rLight);
    }

    const rearBumper = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.86, 0.13, 0.15)),
      this.materials.carChrome
    );
    rearBumper.position.set(0, 0.44, -2.13);
    this.chassisGroup.add(rearBumper);

    const exhaustGeo = this.trackGeo(new THREE.CylinderGeometry(0.065, 0.055, 0.36, 12));
    exhaustGeo.rotateX(Math.PI / 2);
    for (const ex of [-0.52, 0.52]) {
      const pipe = new THREE.Mesh(exhaustGeo, this.materials.carChrome);
      pipe.position.set(ex, 0.33, -2.14);
      this.chassisGroup.add(pipe);
    }

    // 6. Detachable High-Mount Stunt Wing Spoiler
    this.rearSpoilerPart.position.set(0, 1.08, -1.92);
    const wingBlade = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.76, 0.055, 0.32)),
      this.materials.carBodyRed
    );
    wingBlade.rotation.x = -0.14;
    wingBlade.castShadow = true;
    this.rearSpoilerPart.add(wingBlade);

    const strutGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.24, 0.2));
    const endplateGeo = this.trackGeo(new THREE.BoxGeometry(0.035, 0.18, 0.36));
    for (const sx of [-0.54, 0.54]) {
      const strut = new THREE.Mesh(strutGeo, this.materials.carDarkTrim);
      strut.position.set(sx, -0.11, 0);
      this.rearSpoilerPart.add(strut);
    }
    for (const ex of [-0.88, 0.88]) {
      const plate = new THREE.Mesh(endplateGeo, this.materials.carStripeCream);
      plate.position.set(ex, 0.02, 0);
      this.rearSpoilerPart.add(plate);
    }
    this.chassisGroup.add(this.rearSpoilerPart);
  }

  private buildCockpitAndDriver(): void {
    // Interior tub
    const cockpitTub = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.42, 0.26, 1.18)),
      this.materials.carInterior
    );
    cockpitTub.position.set(0, 0.56, -0.1);
    this.chassisGroup.add(cockpitTub);

    // Raked Framed Windshield
    const windshieldGroup = new THREE.Group();
    windshieldGroup.position.set(0, 0.95, 0.48);
    windshieldGroup.rotation.x = -0.56;

    const glass = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.44, 0.46)),
      this.materials.carWindshield
    );
    windshieldGroup.add(glass);

    const topFrame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.52, 0.045, 0.045)),
      this.materials.carChrome
    );
    topFrame.position.y = 0.23;
    windshieldGroup.add(topFrame);

    const pillarGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.48, 0.055));
    for (const px of [-0.74, 0.74]) {
      const pillar = new THREE.Mesh(pillarGeo, this.materials.carChrome);
      pillar.position.x = px;
      windshieldGroup.add(pillar);
    }
    this.chassisGroup.add(windshieldGroup);

    // Black Heavy-Duty Stunt Roll-Bar Hoop behind cockpit
    const rollHoop = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.62, 0.048, 10, 20, Math.PI)),
      this.materials.carDarkTrim
    );
    rollHoop.position.set(0, 0.82, -0.68);
    this.chassisGroup.add(rollHoop);

    // Dashboard & Steering Wheel
    const dash = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.38, 0.2, 0.28)),
      this.materials.carDarkTrim
    );
    dash.position.set(0, 0.77, 0.36);
    this.chassisGroup.add(dash);

    this.steeringWheelGroup.position.set(0, 0.85, 0.22);
    this.steeringWheelGroup.rotation.x = 0.38;
    const wheelRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.16, 0.024, 8, 18)),
      this.materials.carDarkTrim
    );
    const wheelSpoke = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.3, 0.028, 0.02)),
      this.materials.carChrome
    );
    this.steeringWheelGroup.add(wheelRing, wheelSpoke);
    this.chassisGroup.add(this.steeringWheelGroup);

    // --- Reclining Stunt Bucket Seat + Expressive Driver ---
    this.seatPivot.position.set(0, 0.56, -0.2);
    const seatCushion = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.56, 0.1, 0.5)),
      this.materials.carInterior
    );
    seatCushion.position.set(0, 0.04, 0.12);
    const seatBack = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.54, 0.64, 0.11)),
      this.materials.carBodyRed
    );
    seatBack.position.set(0, 0.34, -0.12);
    seatBack.rotation.x = -0.14;
    this.seatPivot.add(seatCushion, seatBack);

    // Driver Torso
    this.driverTorsoGroup.position.set(0, 0.3, 0.02);
    const torsoMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.42, 0.42, 0.24)),
      this.materials.driverSuit
    );
    torsoMesh.castShadow = true;
    const suitStripe = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.1, 0.43, 0.25)),
      this.materials.carBodyRed
    );
    this.driverTorsoGroup.add(torsoMesh, suitStripe);

    // Driver Arms
    const armGeo = this.trackGeo(new THREE.CylinderGeometry(0.058, 0.05, 0.38, 8));
    armGeo.rotateX(Math.PI / 2);
    const gloveGeo = this.trackGeo(new THREE.SphereGeometry(0.068, 10, 8));

    for (const isLeft of [true, false]) {
      const pivot = isLeft ? this.leftArmPivot : this.rightArmPivot;
      pivot.position.set(isLeft ? 0.25 : -0.25, 0.14, 0.02);
      const armMesh = new THREE.Mesh(armGeo, this.materials.driverSuit);
      armMesh.position.set(isLeft ? -0.05 : 0.05, -0.02, 0.18);
      armMesh.rotation.y = isLeft ? -0.22 : 0.22;

      const glove = new THREE.Mesh(gloveGeo, this.materials.carBodyRed);
      glove.position.set(isLeft ? -0.09 : 0.09, -0.02, 0.36);
      pivot.add(armMesh, glove);
      this.driverTorsoGroup.add(pivot);
    }

    // Oversized Stunt Helmet & Glossy Dark Visor
    this.driverHeadGroup.position.set(0, 0.36, 0.02);
    const helmetShell = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.22, 18, 14)),
      this.materials.driverHelmet
    );
    helmetShell.castShadow = true;

    const helmetStripe = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.212, 0.026, 8, 18, Math.PI * 1.25)),
      this.materials.carBodyRed
    );
    helmetStripe.rotation.y = Math.PI / 2;
    helmetStripe.rotation.z = -0.35;

    const visor = new THREE.Mesh(
      this.trackGeo(
        new THREE.SphereGeometry(0.226, 16, 10, -Math.PI * 0.34, Math.PI * 0.68, 0.95, 0.62)
      ),
      this.materials.driverVisor
    );
    visor.rotation.y = Math.PI * 0.5;
    // Actually align visor facing +Z cleanly with a curved cylinder band!
    visor.visible = false;
    const visorBand = new THREE.Mesh(
      this.trackGeo(
        new THREE.CylinderGeometry(0.218, 0.218, 0.13, 16, 1, true, -0.78, 1.56)
      ),
      this.materials.driverVisor
    );
    visorBand.position.set(0, 0.02, 0.02);

    this.driverHeadGroup.add(helmetShell, helmetStripe, visorBand);

    // 4-link Articulated Fluttering Golden Scarf streaming behind neck
    const scarfCollar = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.145, 0.036, 8, 14)),
      this.materials.driverScarf
    );
    scarfCollar.rotation.x = Math.PI / 2;
    scarfCollar.position.set(0, 0.2, 0.0);
    this.driverTorsoGroup.add(scarfCollar);

    const segGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 0.026, 0.24));
    segGeo.translate(0, 0, -0.12);

    let parentSeg: THREE.Group = this.driverTorsoGroup;
    for (let i = 0; i < 4; i++) {
      const segPivot = new THREE.Group();
      if (i === 0) {
        segPivot.position.set(0.06, 0.2, -0.12);
      } else {
        segPivot.position.set(0, 0, -0.22);
      }
      const segMesh = new THREE.Mesh(segGeo, this.materials.driverScarf);
      segMesh.scale.x = 1 - i * 0.12;
      segPivot.add(segMesh);
      parentSeg.add(segPivot);
      this.scarfSegments.push(segPivot);
      parentSeg = segPivot;
    }

    this.driverTorsoGroup.add(this.driverHeadGroup);
    this.seatPivot.add(this.driverTorsoGroup);
    this.chassisGroup.add(this.seatPivot);
  }

  private buildVisualEffectProps(): void {
    // 1. E32 Rear Tire Rocket Flames ('tire_fire')
    this.tireFireGroup.visible = false;
    const outerConeGeo = this.trackGeo(new THREE.ConeGeometry(0.28, 1.65, 12));
    outerConeGeo.rotateX(-Math.PI / 2);
    outerConeGeo.translate(0, 0, -0.82);

    const innerConeGeo = this.trackGeo(new THREE.ConeGeometry(0.15, 1.05, 10));
    innerConeGeo.rotateX(-Math.PI / 2);
    innerConeGeo.translate(0, 0, -0.52);

    for (const wx of [-HeroCar.TRACK_HALF_X, HeroCar.TRACK_HALF_X]) {
      const pod = new THREE.Group();
      pod.position.set(wx, 0.42, HeroCar.REAR_AXLE_Z - 0.32);
      const outer = new THREE.Mesh(outerConeGeo, this.materials.rocketFlameOuter);
      const inner = new THREE.Mesh(innerConeGeo, this.materials.rocketFlameCore);
      pod.add(outer, inner);
      this.flameCones.push(outer, inner);
      this.tireFireGroup.add(pod);
    }
    this.chassisGroup.add(this.tireFireGroup);

    // 2. E17 Hyper-Inflating Cockpit Airbag Balloons ('airbag')
    this.airbagGroup.visible = false;
    this.airbagGroup.position.set(0, 0.92, 0.14);
    const mainBag = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.68, 18, 14)),
      this.materials.airbagPink
    );
    const topLobe = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.48, 16, 12)),
      this.materials.driverHelmet
    );
    topLobe.position.set(0, 0.56, -0.08);
    this.airbagGroup.add(mainBag, topLobe);
    this.chassisGroup.add(this.airbagGroup);

    // 3. E21 Frozen Ice Shell ('frozen')
    this.frostGroup.visible = false;
    const iceBlock = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.08, 1.05, 4.32)),
      this.materials.frostShell
    );
    iceBlock.position.set(0, 0.58, 0.02);
    this.frostGroup.add(iceBlock);
    this.chassisGroup.add(this.frostGroup);
  }

  private setupWorldAnchors(): void {
    this.rearLeftContactAnchor.position.set(HeroCar.TRACK_HALF_X, 0.02, HeroCar.REAR_AXLE_Z);
    this.rearRightContactAnchor.position.set(-HeroCar.TRACK_HALF_X, 0.02, HeroCar.REAR_AXLE_Z);
    this.leftExhaustAnchor.position.set(0.52, 0.33, -2.26);
    this.rightExhaustAnchor.position.set(-0.52, 0.33, -2.26);

    this.root.add(
      this.rearLeftContactAnchor,
      this.rearRightContactAnchor,
      this.leftExhaustAnchor,
      this.rightExhaustAnchor
    );
  }

  private updateDriverRig(dt: number, speedMs: number, isBraking: boolean): void {
    let targetSeatPitch = 0;
    let targetHeadPitch = isBraking ? 0.22 : -Math.min(0.12, speedMs * 0.002);
    let targetHeadYaw = 0;
    let targetArmPitchL = 0;
    let targetArmPitchR = 0;

    switch (this.driverPose) {
      case 'relief_recline': {
        // E27: Dramatic 39-degree backward seat recline + relaxed hands behind helmet!
        targetSeatPitch = -0.68;
        targetHeadPitch = -0.22;
        targetArmPitchL = -1.45;
        targetArmPitchR = -1.45;
        break;
      }
      case 'panic': {
        targetSeatPitch = 0.08;
        targetHeadPitch = 0.1;
        targetHeadYaw = Math.sin(this.animTime * 28) * 0.38;
        targetArmPitchL = -1.75 + Math.sin(this.animTime * 24) * 0.45;
        targetArmPitchR = -1.75 - Math.sin(this.animTime * 24) * 0.45;
        break;
      }
      case 'cheer': {
        targetSeatPitch = -0.08;
        targetHeadPitch = -0.18;
        targetHeadYaw = Math.sin(this.animTime * 8) * 0.2;
        const pump = Math.abs(Math.sin(this.animTime * 11)) * 0.35;
        targetArmPitchL = -1.95 - pump;
        targetArmPitchR = -1.95 - pump;
        break;
      }
      case 'normal':
      default:
        break;
    }

    const rate = Math.min(1, dt * 8.5);
    this.currentSeatRecline += (targetSeatPitch - this.currentSeatRecline) * rate;
    this.seatPivot.rotation.x = this.currentSeatRecline;

    this.driverHeadGroup.rotation.x += (targetHeadPitch - this.driverHeadGroup.rotation.x) * rate;
    this.driverHeadGroup.rotation.y = targetHeadYaw;
    this.leftArmPivot.rotation.x += (targetArmPitchL - this.leftArmPivot.rotation.x) * rate;
    this.rightArmPivot.rotation.x += (targetArmPitchR - this.rightArmPivot.rotation.x) * rate;

    // Scarf wind ripple: hangs loosely at 0 speed, streams horizontally & flutters at high speed
    const windRatio = Math.min(1, Math.abs(speedMs) / 32);
    const droopBase = (1 - windRatio) * 0.42;
    for (let i = 0; i < this.scarfSegments.length; i++) {
      const seg = this.scarfSegments[i];
      const wave =
        Math.sin(this.animTime * (12 + windRatio * 26) - i * 1.15) *
        (0.06 + windRatio * 0.22);
      const sway =
        Math.cos(this.animTime * (9 + windRatio * 18) - i * 0.9) *
        (0.04 + windRatio * 0.14);
      seg.rotation.x = -droopBase + wave;
      seg.rotation.y = sway;
    }
  }

  private updateEffectAttachments(): void {
    if (this.visualEffect === 'tire_fire') {
      const flicker = 0.82 + Math.sin(this.animTime * 55) * 0.24;
      const s = Math.max(0.25, this.visualEffectProgress) * flicker;
      for (const cone of this.flameCones) {
        cone.scale.set(0.9 + (flicker - 0.8) * 0.5, 0.9 + (flicker - 0.8) * 0.5, s);
      }
    } else if (this.visualEffect === 'airbag') {
      const bagScale = Math.max(0.08, this.visualEffectProgress * 2.15);
      this.airbagGroup.scale.setScalar(bagScale);
    } else if (this.visualEffect === 'frozen') {
      const alpha = Math.max(0.15, Math.min(0.82, this.visualEffectProgress * 0.82));
      this.materials.frostShell.opacity = alpha;
    }
  }
}
