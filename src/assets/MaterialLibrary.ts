import * as THREE from 'three';
import type { DistanceSignId, ProceduralTextures } from './ProceduralTextures';

/**
 * Shared physically-based MaterialLibrary for CanyonWorld, HeroCar, and dynamic physics props.
 * Keeps shader variants and draw calls tight while delivering glossy clearcoat car paint,
 * brushed chrome, matte rubber, stratified canyon sandstone, and dynamic brake/ice states.
 */
export class MaterialLibrary {
  // World materials
  public readonly canyonRock: THREE.MeshStandardMaterial;
  public readonly canyonRockCliffFace: THREE.MeshStandardMaterial;
  public readonly mesaStrataWarm: THREE.MeshStandardMaterial;
  public readonly mesaStrataMid: THREE.MeshStandardMaterial;
  public readonly mesaStrataDeep: THREE.MeshStandardMaterial;
  public readonly desertGround: THREE.MeshStandardMaterial;
  public readonly gravelShoulder: THREE.MeshStandardMaterial;

  public readonly roadAsphalt: THREE.MeshStandardMaterial;
  public readonly roadCliffZone: THREE.MeshStandardMaterial;
  public readonly roadStartGrid: THREE.MeshStandardMaterial;
  public readonly roadConveyor: THREE.MeshStandardMaterial;
  public readonly roadIce: THREE.MeshPhysicalMaterial;

  public readonly guardrailSteel: THREE.MeshStandardMaterial;
  public readonly signPostMetal: THREE.MeshStandardMaterial;
  public readonly woodUtility: THREE.MeshStandardMaterial;
  public readonly cactusGreen: THREE.MeshStandardMaterial;
  public readonly boulderTerracotta: THREE.MeshStandardMaterial;
  public readonly cloudCream: THREE.MeshStandardMaterial;
  public readonly condorDark: THREE.MeshStandardMaterial;
  public readonly gantryTrussRed: THREE.MeshStandardMaterial;
  public readonly gantryBannerMat: THREE.MeshStandardMaterial;
  public readonly hazardBeaconMat: THREE.MeshStandardMaterial;

  // Miracle Landing Mesa materials
  public readonly miraclePadMat: THREE.MeshStandardMaterial;
  public readonly miracleBannerMat: THREE.MeshStandardMaterial;
  public readonly goldTrophy: THREE.MeshPhysicalMaterial;
  public readonly podiumVelvet: THREE.MeshStandardMaterial;
  public readonly crewYellow: THREE.MeshStandardMaterial;
  public readonly crewBlue: THREE.MeshStandardMaterial;

  // Hero Car & Stunt Driver materials
  public readonly carBodyRed: THREE.MeshPhysicalMaterial;
  public readonly carStripeCream: THREE.MeshPhysicalMaterial;
  public readonly carDecalRoundel: THREE.MeshStandardMaterial;
  public readonly carChrome: THREE.MeshStandardMaterial;
  public readonly carDarkTrim: THREE.MeshStandardMaterial;
  public readonly carInterior: THREE.MeshStandardMaterial;
  public readonly carWindshield: THREE.MeshPhysicalMaterial;
  public readonly tireRubber: THREE.MeshStandardMaterial;
  public readonly wheelRimChrome: THREE.MeshStandardMaterial;
  public readonly brakeCaliperGold: THREE.MeshStandardMaterial;
  public readonly headlightGlow: THREE.MeshStandardMaterial;
  public readonly brakeLight: THREE.MeshStandardMaterial;
  public readonly reverseLight: THREE.MeshStandardMaterial;

  public readonly driverHelmet: THREE.MeshPhysicalMaterial;
  public readonly driverVisor: THREE.MeshPhysicalMaterial;
  public readonly driverSuit: THREE.MeshStandardMaterial;
  public readonly driverScarf: THREE.MeshStandardMaterial;

  // Special car visual effect materials
  public readonly rocketFlameOuter: THREE.MeshBasicMaterial;
  public readonly rocketFlameCore: THREE.MeshBasicMaterial;
  public readonly airbagPink: THREE.MeshStandardMaterial;
  public readonly frostShell: THREE.MeshPhysicalMaterial;

  private readonly signMaterials = new Map<DistanceSignId, THREE.MeshStandardMaterial>();
  private readonly disposable: THREE.Material[] = [];

  constructor(public readonly textures: ProceduralTextures) {
    // --- World Materials ---
    this.canyonRock = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.canyonRock,
        color: 0xf4a472,
        roughness: 0.86,
        metalness: 0.03,
      })
    );

    this.canyonRockCliffFace = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.canyonRockCliff,
        color: 0xee9560,
        roughness: 0.84,
        metalness: 0.04,
      })
    );

    this.mesaStrataWarm = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.canyonRock,
        color: 0xf6ad76,
        roughness: 0.88,
        metalness: 0.02,
      })
    );

    this.mesaStrataMid = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.canyonRock,
        color: 0xdc7648,
        roughness: 0.9,
        metalness: 0.02,
      })
    );

    this.mesaStrataDeep = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.canyonRock,
        color: 0xb8522e,
        roughness: 0.92,
        metalness: 0.03,
      })
    );

    this.desertGround = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.desertGround,
        color: 0xf2a874,
        roughness: 0.93,
        metalness: 0.02,
      })
    );

    this.gravelShoulder = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.desertGround,
        color: 0xdf8d56,
        roughness: 0.95,
        metalness: 0.01,
      })
    );

    // Main highway asphalt tiled cleanly along the 115m deck
    textures.highwayAsphalt.repeat.set(1, 9);
    this.roadAsphalt = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.highwayAsphalt,
        roughness: 0.78,
        metalness: 0.06,
      })
    );

    this.roadCliffZone = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.highwayCliffZone,
        roughness: 0.75,
        metalness: 0.06,
      })
    );

    this.roadStartGrid = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.startCheckered,
        roughness: 0.7,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );

    textures.conveyorChevron.repeat.set(1, 14);
    this.roadConveyor = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.conveyorChevron,
        roughness: 0.5,
        metalness: 0.25,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );

    textures.iceSurface.repeat.set(2, 16);
    this.roadIce = this.track(
      new THREE.MeshPhysicalMaterial({
        map: textures.iceSurface,
        color: 0x99f6ff,
        roughness: 0.06,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.92,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );

    this.guardrailSteel = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.72,
        roughness: 0.34,
      })
    );

    this.signPostMetal = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        metalness: 0.65,
        roughness: 0.42,
      })
    );

    this.woodUtility = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x6d4527,
        roughness: 0.9,
        metalness: 0.02,
      })
    );

    this.cactusGreen = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x3b873e,
        roughness: 0.78,
        metalness: 0.02,
      })
    );

    this.boulderTerracotta = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xc45a33,
        roughness: 0.9,
        metalness: 0.03,
        flatShading: true,
      })
    );

    this.cloudCream = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfff7ed,
        emissive: 0xfed7aa,
        emissiveIntensity: 0.22,
        roughness: 0.95,
        metalness: 0.0,
        flatShading: false,
      })
    );

    this.condorDark = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x27201d,
        roughness: 0.8,
        metalness: 0.05,
      })
    );

    this.gantryTrussRed = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        metalness: 0.45,
        roughness: 0.38,
      })
    );

    this.gantryBannerMat = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.gantryBanner,
        roughness: 0.55,
        metalness: 0.1,
        side: THREE.DoubleSide,
      })
    );

    this.hazardBeaconMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xff6b00,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      })
    );

    // --- Miracle Mesa Materials ---
    this.miraclePadMat = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.miracleLandingPad,
        roughness: 0.65,
        metalness: 0.08,
      })
    );

    this.miracleBannerMat = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.miracleBanner,
        emissive: 0x78350f,
        emissiveIntensity: 0.25,
        roughness: 0.45,
        metalness: 0.2,
        side: THREE.DoubleSide,
      })
    );

    this.goldTrophy = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xfacc15,
        emissive: 0xca8a04,
        emissiveIntensity: 0.22,
        metalness: 0.92,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
      })
    );

    this.podiumVelvet = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        roughness: 0.72,
        metalness: 0.08,
      })
    );

    this.crewYellow = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.6,
      })
    );

    this.crewBlue = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        roughness: 0.6,
      })
    );

    // --- Hero Car & Driver Materials ---
    this.carBodyRed = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xef233c,
        metalness: 0.24,
        roughness: 0.2,
        clearcoat: 1.0,
        clearcoatRoughness: 0.07,
      })
    );

    this.carStripeCream = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xfff8e7,
        metalness: 0.1,
        roughness: 0.22,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
      })
    );

    this.carDecalRoundel = this.track(
      new THREE.MeshStandardMaterial({
        map: textures.carNumberDecal,
        transparent: true,
        alphaTest: 0.1,
        roughness: 0.3,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );

    this.carChrome = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        metalness: 0.92,
        roughness: 0.13,
      })
    );

    this.carDarkTrim = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x1e222a,
        metalness: 0.35,
        roughness: 0.55,
      })
    );

    this.carInterior = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x262120,
        roughness: 0.82,
        metalness: 0.08,
      })
    );

    this.carWindshield = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        metalness: 0.1,
        roughness: 0.06,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.44,
        side: THREE.DoubleSide,
      })
    );

    this.tireRubber = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x191b1f,
        roughness: 0.86,
        metalness: 0.04,
      })
    );

    this.wheelRimChrome = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.88,
        roughness: 0.18,
      })
    );

    this.brakeCaliperGold = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        metalness: 0.55,
        roughness: 0.32,
      })
    );

    this.headlightGlow = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: 0xfef08a,
        emissiveIntensity: 1.5,
        roughness: 0.15,
      })
    );

    this.brakeLight = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        emissive: 0xff1a1a,
        emissiveIntensity: 0.45,
        roughness: 0.22,
      })
    );

    this.reverseLight = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        emissive: 0xffffff,
        emissiveIntensity: 0.0,
        roughness: 0.2,
      })
    );

    this.driverHelmet = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        roughness: 0.16,
        metalness: 0.08,
        clearcoat: 1.0,
      })
    );

    this.driverVisor = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        metalness: 0.65,
        roughness: 0.08,
        clearcoat: 1.0,
      })
    );

    this.driverSuit = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfff8e7,
        roughness: 0.68,
        metalness: 0.04,
      })
    );

    this.driverScarf = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xca8a04,
        emissiveIntensity: 0.15,
        roughness: 0.55,
        side: THREE.DoubleSide,
      })
    );

    this.rocketFlameOuter = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xff5500,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );

    this.rocketFlameCore = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );

    this.airbagPink = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfda4af,
        emissive: 0xf43f5e,
        emissiveIntensity: 0.14,
        roughness: 0.42,
        metalness: 0.02,
      })
    );

    this.frostShell = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xa5f3fc,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.25,
        roughness: 0.08,
        metalness: 0.1,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.76,
      })
    );

    for (const [id, tex] of textures.distanceSigns.entries()) {
      this.signMaterials.set(
        id,
        this.track(
          new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.45,
            metalness: 0.12,
          })
        )
      );
    }
  }

  public getDistanceSignMaterial(id: DistanceSignId): THREE.MeshStandardMaterial {
    const mat = this.signMaterials.get(id);
    if (!mat) {
      throw new Error(`Missing distance sign material for ${id}`);
    }
    return mat;
  }

  public dispose(): void {
    for (const mat of this.disposable) {
      mat.dispose();
    }
    this.disposable.length = 0;
    this.signMaterials.clear();
  }

  private track<T extends THREE.Material>(mat: T): T {
    this.disposable.push(mat);
    return mat;
  }
}
