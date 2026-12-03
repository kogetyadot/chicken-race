import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { IWorldEventHooks } from '../contracts';
import {
  getDistanceSignAtlasUvRect,
  type DistanceSignId,
  type ProceduralTextures,
} from '../assets/ProceduralTextures';
import type { MaterialLibrary } from '../assets/MaterialLibrary';
import type { BurstParticleType, ParticleSystem } from '../systems/ParticleSystem';
import { createSeededRandom, randRange } from '../utils/random';

export interface WorldColliderSyncHooks {
  onRoadTilt?: (pivotZ: number, angleRad: number) => void;
  onCliffSlabCollapse?: (splitZ: number, dropProgress: number) => void;
  onRoadSurfaceVisible?: (visible: boolean) => void;
}

interface SkidVertexPair {
  lx: number;
  ly: number;
  lz: number;
  rx: number;
  ry: number;
  rz: number;
  intensity: number;
}

interface StuntCrewMember {
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  baseY: number;
  phase: number;
}

const MAX_SKID_SEGMENTS = 260;

/**
 * Stylized Monument-Valley / Southwest Canyon Stunt Highway & Hidden Lower Miracle Mesa.
 *
 * Spatial Contract:
 * - Road runs along `+Z`, top surface strictly at `y = 0.0m`, width = `8.8m` (`x = -4.4..+4.4m`).
 * - Start apron: `z = -25m .. 0m`; Start Gantry Arch at `z = 0.0m`.
 * - Active 100m stunt highway: `z = 0.0m .. 100.0m`.
 * - Sheer 70m vertical cliff precipice at `z = 100.0m` (`y = 0.0m -> -70.0m`).
 * - Hidden Lower Miracle Landing Mesa: `z = 136.0m .. 176.0m`, `y = -22.0m`, width = `20.0m`
 *   (naturally occluded below the `z = 100m` cliff sightline during normal driving!).
 */
export class CanyonWorld implements IWorldEventHooks {
  public static readonly ROAD_WIDTH = 8.8;
  public static readonly CLIFF_Z = 100.0;
  public static readonly ABYSS_FLOOR_Y = -70.0;
  public static readonly MIRACLE_MESA_MIN_Z = 136.0;
  public static readonly MIRACLE_MESA_MAX_Z = 176.0;
  public static readonly MIRACLE_MESA_Y = -22.0;
  public static readonly MIRACLE_MESA_WIDTH = 20.0;

  public readonly root = new THREE.Group();
  public sunLight: THREE.DirectionalLight | null = null;
  public hemiLight: THREE.HemisphereLight | null = null;

  // Dynamic road deformation hierarchy
  private readonly roadTiltPivot = new THREE.Group();
  private readonly roadTiltContent = new THREE.Group();
  private readonly mainRoadSurfaceGroup = new THREE.Group();
  private readonly cliffSlabGroup = new THREE.Group();
  private readonly startArchPivot = new THREE.Group();
  private readonly startArchBannerGroup = new THREE.Group();

  private conveyorOverlayMesh!: THREE.Mesh;
  private iceOverlayMesh!: THREE.Mesh;
  private utilityPolesMesh: THREE.Mesh | null = null;

  // Animated environment elements
  private cloudInstMesh!: THREE.InstancedMesh;
  private readonly cloudDummy = new THREE.Object3D();
  private readonly cloudItems: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; speed: number }> = [];
  private readonly condors: Array<{
    group: THREE.Group;
    leftWing: THREE.Object3D;
    rightWing: THREE.Object3D;
    angleOffset: number;
    radius: number;
    centerX: number;
    centerZ: number;
    baseY: number;
  }> = [];

  // Miracle Mesa celebration props
  private readonly miracleGroup = new THREE.Group();
  private goldenChickenTrophy!: THREE.Group;
  private readonly stuntCrew: StuntCrewMember[] = [];
  private celebrationActive = false;
  private celebrationFireworkTimer = 0;

  // Conveyor state
  private conveyorActive = false;
  private conveyorSpeed = 0;

  // Skidmark ribbon state
  private skidMesh!: THREE.Mesh;
  private skidPositions!: Float32Array;
  private skidColors!: Float32Array;
  private skidSegmentCursor = 0;
  private skidActiveSegments = 0;
  private lastSkidPair: SkidVertexPair | null = null;

  private colliderSync: WorldColliderSyncHooks | null = null;
  private elapsedTime = 0;
  private lastSlabDustEmit = 0;

  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];
  private readonly tmpVec = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly textures: ProceduralTextures,
    private readonly materials: MaterialLibrary,
    private readonly particles: ParticleSystem
  ) {
    this.root.name = 'CanyonWorld';

    this.setupLightingAndAtmosphere();
    this.buildSkyAndHorizon();
    this.buildDistantMesasAndCanyonFloor();
    this.buildMainHighwayMesa();
    this.buildRoadsideKit();
    this.buildCloudsAndCondors();
    this.buildSkidmarkPool();
    this.buildMiracleLandingMesa();

    this.scene.add(this.root);
  }

  public setColliderSyncHooks(hooks: WorldColliderSyncHooks | null): void {
    this.colliderSync = hooks;
  }

  // ============================================================================
  // IWorldEventHooks Implementation
  // ============================================================================

  public setRoadTilt(pivotZ: number, angleRad: number): void {
    this.roadTiltPivot.position.set(0, 0, pivotZ);
    this.roadTiltContent.position.set(0, 0, -pivotZ);
    // In Three.js right-handed space, +rotation.x pitches +Z (cliff end) DOWNWARD (-Y)!
    this.roadTiltPivot.rotation.set(angleRad, 0, 0);
    this.colliderSync?.onRoadTilt?.(pivotZ, angleRad);
  }

  public setConveyorMode(active: boolean, speed: number): void {
    this.conveyorActive = active;
    this.conveyorSpeed = speed;
    this.conveyorOverlayMesh.visible = active;
  }

  public setIceRoadMode(active: boolean): void {
    this.iceOverlayMesh.visible = active;
  }

  public collapseCliffSlab(splitZ: number, dropProgress: number): void {
    const p = Math.max(0, dropProgress);
    const clampedSplit = Math.max(82, Math.min(98, splitZ));
    const zOffset = clampedSplit - 90.0;

    if (p <= 0.0001) {
      this.cliffSlabGroup.position.set(0, 0, 90.0);
      this.cliffSlabGroup.rotation.set(0, 0, 0);
    } else if (p < 0.16) {
      // Dramatic pre-collapse fracture tremor
      const t = p / 0.16;
      const jitterX = Math.sin(p * 190) * 0.14 * t;
      this.cliffSlabGroup.position.set(jitterX, -t * 0.38, 90.0 + zOffset * 0.15 + t * 0.18);
      this.cliffSlabGroup.rotation.set(t * 0.09, 0, Math.cos(p * 140) * 0.02);
    } else {
      const fallT = (p - 0.16) / 0.84;
      const dropY = -0.38 - fallT * fallT * 56.0;
      const forwardZ = 90.18 + fallT * 4.8;
      this.cliffSlabGroup.position.set(0, dropY, forwardZ);
      this.cliffSlabGroup.rotation.set(0.09 + fallT * 1.18, 0, fallT * 0.14);

      if (p - this.lastSlabDustEmit > 0.08 && p < 0.75) {
        this.lastSlabDustEmit = p;
        this.tmpVec.set((Math.sin(p * 37) - 0.5) * 4.5, Math.max(-18, dropY + 0.5), clampedSplit + 1.5);
        this.particles.emitBurst('dust', this.tmpVec, 14);
      }
    }

    this.colliderSync?.onCliffSlabCollapse?.(clampedSplit, p);
  }

  public setStartArchTip(angleRad: number): void {
    // Positive rotation.x tips the z=0 gantry forward onto the +Z road like a croquet mallet!
    this.startArchPivot.rotation.x = angleRad;
    // Slide overhead banner down the gantry rails when tipping forward so it smashes squarely onto the car at z ~ 0.5..2.5m!
    const slideT = angleRad > 0.02 ? Math.min(1, (angleRad - 0.02) / 0.85) : 0;
    this.startArchBannerGroup.position.y = -5.1 * slideT;
  }

  public setRoadSurfaceVisible(visible: boolean): void {
    this.mainRoadSurfaceGroup.visible = visible;
    this.cliffSlabGroup.visible = visible;
    this.colliderSync?.onRoadSurfaceVisible?.(visible);
  }

  public setMiracleLandingCelebration(active: boolean, elapsed: number): void {
    this.celebrationActive = active;
    if (active) {
      this.miracleGroup.visible = true;
      // Rhythmic celebratory confetti, sparks & gold coin bursts around the Miracle Arch & Trophy
      if (elapsed - this.celebrationFireworkTimer >= 0.42 || elapsed < 0.05) {
        this.celebrationFireworkTimer = elapsed;
        const side = Math.sin(elapsed * 7.3) >= 0 ? 1 : -1;
        this.tmpVec.set(side * 5.6, CanyonWorld.MIRACLE_MESA_Y + 4.8, 165.5);
        this.particles.emitBurst('confetti', this.tmpVec, 34);

        this.tmpVec.set(-side * 4.2, CanyonWorld.MIRACLE_MESA_Y + 3.5, 160.0);
        this.particles.emitBurst('sparks', this.tmpVec, 18);

        this.tmpVec.set(0, CanyonWorld.MIRACLE_MESA_Y + 4.4, 171.2);
        this.particles.emitBurst('coins', this.tmpVec, 14);
      }
    } else {
      this.celebrationFireworkTimer = -1;
    }
  }

  public setMiracleMesaVisible(visible: boolean): void {
    this.miracleGroup.visible = visible;
  }

  public emitBurst(
    type: BurstParticleType,
    position: THREE.Vector3,
    count?: number
  ): void {
    this.particles.emitBurst(type, position, count);
  }

  public resetWorldEffects(): void {
    this.roadTiltPivot.position.set(0, 0, 0);
    this.roadTiltPivot.rotation.set(0, 0, 0);
    this.roadTiltContent.position.set(0, 0, 0);

    this.cliffSlabGroup.position.set(0, 0, 90.0);
    this.cliffSlabGroup.rotation.set(0, 0, 0);
    this.cliffSlabGroup.visible = true;
    this.lastSlabDustEmit = 0;

    this.mainRoadSurfaceGroup.visible = true;
    this.startArchPivot.rotation.set(0, 0, 0);
    this.startArchBannerGroup.position.set(0, 0, 0);

    this.conveyorActive = false;
    this.conveyorSpeed = 0;
    this.conveyorOverlayMesh.visible = false;
    this.iceOverlayMesh.visible = false;

    this.celebrationActive = false;
    this.celebrationFireworkTimer = -1;
    this.miracleGroup.visible = false;

    this.clearSkidmarks();

    this.colliderSync?.onRoadTilt?.(50, 0);
    this.colliderSync?.onCliffSlabCollapse?.(90, 0);
    this.colliderSync?.onRoadSurfaceVisible?.(true);
  }

  // ============================================================================
  // Skidmarks & Frame Update
  // ============================================================================

  public addSkidmarkPair(
    leftPos: THREE.Vector3,
    rightPos: THREE.Vector3,
    intensity: number
  ): void {
    const clamped = Math.max(0, Math.min(1, intensity));
    if (clamped <= 0.08) {
      this.lastSkidPair = null;
      return;
    }

    // Only stamp skidmarks on the road surface (z <= 100m, near y = 0)
    if (leftPos.z > 100.2 || rightPos.z > 100.2 || Math.abs(leftPos.y) > 0.45) {
      this.lastSkidPair = null;
      return;
    }

    const current: SkidVertexPair = {
      lx: leftPos.x,
      ly: 0.018,
      lz: leftPos.z,
      rx: rightPos.x,
      ry: 0.018,
      rz: rightPos.z,
      intensity: clamped,
    };

    if (!this.lastSkidPair) {
      this.lastSkidPair = current;
      return;
    }

    const dz = Math.hypot(current.lz - this.lastSkidPair.lz, current.lx - this.lastSkidPair.lx);
    if (dz < 0.22) {
      return;
    }
    if (dz > 3.2) {
      this.lastSkidPair = current;
      return;
    }

    this.writeSkidQuadPair(this.skidSegmentCursor, this.lastSkidPair, current);
    this.skidSegmentCursor = (this.skidSegmentCursor + 1) % MAX_SKID_SEGMENTS;
    this.skidActiveSegments = Math.min(MAX_SKID_SEGMENTS, this.skidActiveSegments + 1);
    this.lastSkidPair = current;

    this.skidMesh.geometry.attributes.position.needsUpdate = true;
    this.skidMesh.geometry.attributes.color.needsUpdate = true;
    this.skidMesh.geometry.setDrawRange(0, this.skidActiveSegments * 12);
  }

  public stopSkidmarkStreak(): void {
    this.lastSkidPair = null;
  }

  public clearSkidmarks(): void {
    this.skidPositions.fill(0);
    this.skidSegmentCursor = 0;
    this.skidActiveSegments = 0;
    this.lastSkidPair = null;
    this.skidMesh.geometry.attributes.position.needsUpdate = true;
    this.skidMesh.geometry.setDrawRange(0, 0);
  }

  public update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.elapsedTime += safeDt;

    // 1. Scroll conveyor belt texture toward +Z
    if (this.conveyorActive) {
      this.textures.conveyorChevron.offset.y =
        (this.textures.conveyorChevron.offset.y + this.conveyorSpeed * 0.22 * safeDt) % 1;
    }

    // 2. Blinking cliff-brink warning beacons (90m & 96m)
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTime * 11.0);
    this.materials.hazardBeaconMat.emissiveIntensity = 0.5 + pulse * 3.2;

    // 3. Slowly drifting canyon clouds (single InstancedMesh draw call!)
    if (this.cloudInstMesh) {
      for (let i = 0; i < this.cloudItems.length; i++) {
        const c = this.cloudItems[i];
        c.x += c.speed * safeDt;
        if (c.x > 260) c.x = -260;
        this.cloudDummy.position.set(c.x, c.y, c.z);
        this.cloudDummy.rotation.set(0, 0, 0);
        this.cloudDummy.scale.set(c.sx, c.sy, c.sz);
        this.cloudDummy.updateMatrix();
        this.cloudInstMesh.setMatrixAt(i, this.cloudDummy.matrix);
      }
      this.cloudInstMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. Circling canyon condors high over the chasm
    for (const bird of this.condors) {
      const ang = this.elapsedTime * 0.28 + bird.angleOffset;
      const nx = bird.centerX + Math.cos(ang) * bird.radius;
      const nz = bird.centerZ + Math.sin(ang) * bird.radius;
      const ny = bird.baseY + Math.sin(this.elapsedTime * 0.9 + bird.angleOffset) * 1.4;
      bird.group.position.set(nx, ny, nz);
      bird.group.rotation.y = -ang;
      bird.group.rotation.z = 0.24; // Graceful inward bank

      const flap = Math.sin(this.elapsedTime * 3.8 + bird.angleOffset * 2) * 0.22;
      bird.leftWing.rotation.z = flap;
      bird.rightWing.rotation.z = -flap;
    }

    // 5. Miracle Landing Mesa Trophy & Stunt Crew animation
    const trophySpeed = this.celebrationActive ? 3.2 : 0.85;
    this.goldenChickenTrophy.rotation.y += trophySpeed * safeDt;
    if (this.celebrationActive) {
      this.goldenChickenTrophy.position.y =
        2.05 + Math.abs(Math.sin(this.elapsedTime * 5.5)) * 0.35;
    } else {
      this.goldenChickenTrophy.position.y = 2.05;
    }

    for (const crew of this.stuntCrew) {
      if (this.celebrationActive) {
        const hop = Math.abs(Math.sin(this.elapsedTime * 8.5 + crew.phase));
        crew.group.position.y = crew.baseY + hop * 0.55;
        crew.leftArm.rotation.z = 2.4 + Math.sin(this.elapsedTime * 14 + crew.phase) * 0.45;
        crew.rightArm.rotation.z = -2.4 - Math.cos(this.elapsedTime * 14 + crew.phase) * 0.45;
      } else {
        const idleWave = Math.sin(this.elapsedTime * 3.0 + crew.phase) * 0.25;
        crew.group.position.y = crew.baseY;
        crew.leftArm.rotation.z = 2.1 + idleWave;
        crew.rightArm.rotation.z = -0.4;
      }
    }
  }

  public dispose(): void {
    for (const geo of this.disposableGeometries) {
      geo.dispose();
    }
    for (const mat of this.disposableMaterials) {
      mat.dispose();
    }
    this.disposableGeometries.length = 0;
    this.disposableMaterials.length = 0;
  }

  // ============================================================================
  // World Construction Helpers
  // ============================================================================

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposableGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.disposableMaterials.push(mat);
    return mat;
  }

  private setupLightingAndAtmosphere(): void {
    if (!this.scene.fog) {
      this.scene.fog = new THREE.FogExp2(0xfad6a5, 0.00095);
    }

    const hasDirLight = this.scene.children.some((c) => c instanceof THREE.DirectionalLight);
    if (!hasDirLight) {
      this.hemiLight = new THREE.HemisphereLight(0x67d4f8, 0xd47640, 0.9);
      this.root.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xfff5dc, 2.35);
      this.sunLight.position.set(28, 48, -14);
      this.sunLight.castShadow = true;
      const defaultMapSize = typeof window !== 'undefined' && window.innerWidth < 768 ? 1024 : 2048;
      this.sunLight.shadow.mapSize.set(defaultMapSize, defaultMapSize);
      this.sunLight.shadow.camera.near = 6;
      this.sunLight.shadow.camera.far = 140;
      this.sunLight.shadow.camera.left = -16;
      this.sunLight.shadow.camera.right = 16;
      this.sunLight.shadow.camera.top = 22;
      this.sunLight.shadow.camera.bottom = -22;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.04;
      this.sunLight.target.position.set(0, 0, 12);
      this.root.add(this.sunLight, this.sunLight.target);

      // Warm canyon bounce rim light from the sunlit red-rock chasm
      const canyonRim = new THREE.DirectionalLight(0xff9e5e, 0.58);
      canyonRim.position.set(-48, 24, 140);
      this.root.add(canyonRim);
    }
  }

  /** Keeps directional shadow frustum tightly focused around the player's car & active event props. */
  public updateShadowFocus(carZ: number): void {
    if (!this.sunLight) return;
    const focusZ = Math.max(-4, Math.min(176, carZ + 4));
    this.sunLight.target.position.set(0, 0, focusZ);
    this.sunLight.position.set(28, 48, focusZ - 26);
    this.sunLight.target.updateMatrixWorld();
  }

  /** Hides roadside utility poles during event camera closeups/3-4 shots to prevent foreground occlusion. */
  public setEventCameraClearance(active: boolean): void {
    if (this.utilityPolesMesh) {
      this.utilityPolesMesh.visible = !active;
    }
  }

  public configureShadowMapSize(size: number): void {
    if (!this.sunLight) return;
    if (this.sunLight.shadow.mapSize.x === size) return;
    this.sunLight.shadow.mapSize.set(size, size);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  private buildSkyAndHorizon(): void {
    // 1. Vibrant Sunlit Shader Sky Dome
    const skyGeo = this.trackGeo(new THREE.SphereGeometry(690, 32, 22));
    const skyMat = this.trackMat(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZenithColor: { value: new THREE.Color('#1FA2EC') },
          uMidSkyColor: { value: new THREE.Color('#65D2F7') },
          uHorizonColor: { value: new THREE.Color('#FED7AA') },
          uAbyssColor: { value: new THREE.Color('#C85E32') },
          uSunDir: { value: new THREE.Vector3(0.32, 0.36, 0.88).normalize() },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldDir;
          void main() {
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uZenithColor;
          uniform vec3 uMidSkyColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uAbyssColor;
          uniform vec3 uSunDir;
          varying vec3 vWorldDir;

          void main() {
            vec3 dir = normalize(vWorldDir);
            float h = dir.y;

            vec3 skyCol;
            if (h >= 0.0) {
              float t1 = smoothstep(0.0, 0.24, h);
              float t2 = smoothstep(0.20, 0.78, h);
              skyCol = mix(uHorizonColor, uMidSkyColor, t1);
              skyCol = mix(skyCol, uZenithColor, t2);
            } else {
              float tb = smoothstep(0.0, -0.35, h);
              skyCol = mix(uHorizonColor, uAbyssColor, tb);
            }

            // Crisp stylized sun disc + warm golden halo
            float sunCos = max(dot(dir, uSunDir), 0.0);
            float halo = pow(sunCos, 14.0) * 0.38;
            float disc = smoothstep(0.9978, 0.9991, sunCos);
            skyCol += vec3(1.0, 0.86, 0.55) * halo;
            skyCol = mix(skyCol, vec3(1.0, 0.98, 0.88), disc);

            gl_FragColor = vec4(skyCol, 1.0);
            #include <colorspace_fragment>
          }
        `,
      })
    );
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.renderOrder = -10;
    skyDome.frustumCulled = false;
    this.root.add(skyDome);

    // 2. Curved Panoramic Canyon Backdrop Arc displaying `canyon_horizon.jpg` seamlessly blended!
    const arcRadius = 465;
    const arcCenterZ = 50;
    const yBottom = -68;
    const yTop = 162;
    const segsU = 48;
    const segsV = 12;
    const halfSpanRad = Math.PI * 0.52;

    const vertCount = (segsU + 1) * (segsV + 1);
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    let ptrP = 0;
    let ptrU = 0;
    for (let iv = 0; iv <= segsV; iv++) {
      const v = iv / segsV;
      const y = yBottom + (yTop - yBottom) * v;
      for (let iu = 0; iu <= segsU; iu++) {
        const u = iu / segsU;
        // u=0 is left (+X), u=1 is right (-X) when looking down +Z!
        const angle = (0.5 - u) * 2.0 * halfSpanRad;
        const x = Math.sin(angle) * arcRadius;
        const z = arcCenterZ + Math.cos(angle) * arcRadius;

        positions[ptrP++] = x;
        positions[ptrP++] = y;
        positions[ptrP++] = z;

        uvs[ptrU++] = u;
        uvs[ptrU++] = v;
      }
    }

    for (let iv = 0; iv < segsV; iv++) {
      for (let iu = 0; iu < segsU; iu++) {
        const a = iv * (segsU + 1) + iu;
        const b = a + 1;
        const c = a + (segsU + 1);
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }

    const arcGeo = this.trackGeo(new THREE.BufferGeometry());
    arcGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    arcGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    arcGeo.setIndex(indices);

    const arcMat = this.trackMat(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: {
          uMap: { value: this.textures.canyonHorizon },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap;
          varying vec2 vUv;
          void main() {
            vec4 texel = texture2D(uMap, vUv);
            // Smooth feathering on top sky edge, bottom canyon haze, and side wrap edges
            float fadeSides = smoothstep(0.0, 0.13, vUv.x) * smoothstep(1.0, 0.87, vUv.x);
            float fadeTop = smoothstep(1.0, 0.82, vUv.y);
            float fadeBottom = smoothstep(0.0, 0.12, vUv.y);
            float alpha = fadeSides * fadeTop * fadeBottom * 0.92;
            gl_FragColor = vec4(texel.rgb, alpha);
          }
        `,
      })
    );

    const horizonArc = new THREE.Mesh(arcGeo, arcMat);
    horizonArc.renderOrder = -8;
    horizonArc.frustumCulled = false;
    this.root.add(horizonArc);
  }

  private buildDistantMesasAndCanyonFloor(): void {
    // Deep Canyon Chasm Floor at y = -70m
    const floorGeo = this.trackGeo(new THREE.PlaneGeometry(760, 760));
    floorGeo.rotateX(-Math.PI / 2);
    const floorMesh = new THREE.Mesh(floorGeo, this.materials.desertGround);
    floorMesh.position.set(0, CanyonWorld.ABYSS_FLOOR_Y, 170);
    floorMesh.receiveShadow = true;
    this.root.add(floorMesh);

    // Winding dry canyon wash ribbon on the chasm floor for scale depth when looking over z=100m
    const washPoints = [
      new THREE.Vector3(-85, -69.85, 65),
      new THREE.Vector3(-24, -69.85, 112),
      new THREE.Vector3(18, -69.85, 165),
      new THREE.Vector3(-15, -69.85, 245),
      new THREE.Vector3(38, -69.85, 340),
    ];
    const washCurve = new THREE.CatmullRomCurve3(washPoints);
    const washGeo = this.trackGeo(new THREE.TubeGeometry(washCurve, 36, 6.5, 6, false));
    washGeo.scale(1, 0.04, 1);
    const washMesh = new THREE.Mesh(washGeo, this.materials.mesaStrataWarm);
    washMesh.position.y = -67.1;
    this.root.add(washMesh);

    // 16 Stylized 3-Tier Layered Red-Rock Mesas & Buttes flanking the canyon
    const mesaSpecs: Array<[number, number, number, number, number]> = [
      // [x, z, baseRadius, totalHeight, seed]
      [-68, 35, 24, 58, 1],
      [74, 42, 26, 62, 2],
      [-92, 108, 30, 86, 3],
      [96, 114, 32, 90, 4],
      [-64, 168, 22, 68, 5],
      [68, 178, 24, 72, 6],
      [-128, 195, 38, 108, 7],
      [135, 205, 40, 114, 8],
      [-82, 255, 28, 88, 9],
      [88, 262, 30, 92, 10],
      [-165, 290, 46, 125, 11],
      [172, 298, 48, 130, 12],
      [-48, 315, 24, 78, 13],
      [56, 328, 26, 82, 14],
      [-115, -18, 30, 74, 15],
      [118, -12, 32, 76, 16],
      // Distant Monument Valley centerpiece & flanking buttes straight ahead beyond the chasm
      [0, 388, 58, 126, 17],
      [-58, 364, 34, 96, 18],
      [62, 372, 36, 100, 19],
    ];

    const tier1Geos: THREE.BufferGeometry[] = [];
    const tier2Geos: THREE.BufferGeometry[] = [];
    const tier3Geos: THREE.BufferGeometry[] = [];

    for (const [mx, mz, baseR, totalH, seed] of mesaSpecs) {
      const rng = createSeededRandom(seed * 97);
      const yaw = rng() * Math.PI * 2;

      const h1 = totalH * 0.42;
      const g1 = new THREE.CylinderGeometry(baseR * 0.68, baseR * 1.18, h1, 9);
      g1.rotateY(yaw);
      g1.translate(mx, CanyonWorld.ABYSS_FLOOR_Y + h1 * 0.5, mz);
      tier1Geos.push(g1);

      const h2 = totalH * 0.44;
      const g2 = new THREE.CylinderGeometry(baseR * 0.56, baseR * 0.66, h2, 8);
      g2.rotateY(yaw + rng() * 0.6);
      g2.translate(mx, CanyonWorld.ABYSS_FLOOR_Y + h1 + h2 * 0.5, mz);
      tier2Geos.push(g2);

      const h3 = totalH * 0.14;
      const g3 = new THREE.CylinderGeometry(baseR * 0.58, baseR * 0.54, h3, 8);
      g3.rotateY(yaw);
      g3.translate(mx, CanyonWorld.ABYSS_FLOOR_Y + h1 + h2 + h3 * 0.5, mz);
      tier3Geos.push(g3);
    }

    const m1 = this.trackGeo(mergeGeometries(tier1Geos, false)!);
    const m2 = this.trackGeo(mergeGeometries(tier2Geos, false)!);
    const m3 = this.trackGeo(mergeGeometries(tier3Geos, false)!);
    tier1Geos.forEach((g) => g.dispose());
    tier2Geos.forEach((g) => g.dispose());
    tier3Geos.forEach((g) => g.dispose());

    const mesaGroup = new THREE.Group();
    mesaGroup.name = 'CanyonMesas';
    mesaGroup.add(
      new THREE.Mesh(m1, this.materials.mesaStrataDeep),
      new THREE.Mesh(m2, this.materials.mesaStrataMid),
      new THREE.Mesh(m3, this.materials.mesaStrataWarm)
    );
    this.root.add(mesaGroup);
  }

  /** Scales BoxGeometry UVs proportionally to each face's real-world meter dimensions (prevents side-wall UV stretch). */
  private normalizeBoxUvs(
    geo: THREE.BoxGeometry,
    width: number,
    height: number,
    depth: number,
    tileMeters = 9.0
  ): THREE.BoxGeometry {
    const uv = geo.attributes.uv;
    // BoxGeometry face order: +x (d x h), -x (d x h), +y (w x d), -y (w x d), +z (w x h), -z (w x h)
    const faceDims: Array<[number, number]> = [
      [depth, height],
      [depth, height],
      [width, depth],
      [width, depth],
      [width, height],
      [width, height],
    ];
    for (let f = 0; f < 6; f++) {
      const [fw, fh] = faceDims[f];
      const su = fw / tileMeters;
      const sv = fh / tileMeters;
      const base = f * 4;
      for (let v = 0; v < 4; v++) {
        uv.setXY(base + v, uv.getX(base + v) * su, uv.getY(base + v) * sv);
      }
    }
    uv.needsUpdate = true;
    return geo;
  }

  private buildMainHighwayMesa(): void {
    const upperPlateauDepth = 120; // z = -30 .. +90
    const upperPlateauGeo = this.normalizeBoxUvs(
      new THREE.BoxGeometry(36, 16, upperPlateauDepth),
      36,
      16,
      upperPlateauDepth,
      9.0
    );
    upperPlateauGeo.translate(0, -8.02, 30);

    const lowerPrecipiceGeo = this.normalizeBoxUvs(
      new THREE.BoxGeometry(40, 56, 130),
      40,
      56,
      130,
      11.0
    );
    lowerPrecipiceGeo.translate(0, -42.0, 35.0);

    const mergedPlateauGeo = this.trackGeo(
      mergeGeometries([upperPlateauGeo, lowerPrecipiceGeo], false)!
    );
    upperPlateauGeo.dispose();
    lowerPrecipiceGeo.dispose();

    const mergedPlateau = new THREE.Mesh(mergedPlateauGeo, this.materials.canyonRockCliffFace);
    mergedPlateau.receiveShadow = true;
    this.root.add(mergedPlateau);

    // Merged cliff buttresses (1 draw call instead of 4)
    const buttressPositions: Array<[number, number, number, number]> = [
      [-14.5, -36, 99.2, 8.5],
      [-7.2, -39, 99.6, 5.4],
      [7.4, -38, 99.6, 5.6],
      [14.8, -35, 99.2, 8.8],
    ];
    const ribGeos: THREE.BufferGeometry[] = [];
    for (const [bx, by, bz, bw] of buttressPositions) {
      const rg = new THREE.CylinderGeometry(bw * 0.45, bw * 0.82, 66, 7);
      rg.translate(bx, by, bz);
      ribGeos.push(rg);
    }
    const mergedRibs = this.trackGeo(mergeGeometries(ribGeos, false)!);
    ribGeos.forEach((g) => g.dispose());
    this.root.add(new THREE.Mesh(mergedRibs, this.materials.mesaStrataDeep));

    // Merged horizontal sandstone strata ledges (1 draw call instead of 4)
    const ledgeGeos: THREE.BufferGeometry[] = [];
    for (const ly of [-18, -32, -48, -61]) {
      const lg = new THREE.BoxGeometry(38, 2.2, 2.4);
      lg.translate(0, ly, 99.3);
      ledgeGeos.push(lg);
    }
    const mergedLedges = this.trackGeo(mergeGeometries(ledgeGeos, false)!);
    ledgeGeos.forEach((g) => g.dispose());
    this.root.add(new THREE.Mesh(mergedLedges, this.materials.mesaStrataWarm));

    // Wide desert mesa top wings flanking the highway (z = -30 .. 92m) — merged into 1 draw call!
    const wingGeos: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const wg = new THREE.BoxGeometry(13.5, 0.5, 122);
      wg.translate(side * 11.15, -0.26, 31);
      wingGeos.push(wg);
    }
    const mergedWings = new THREE.Mesh(
      this.trackGeo(mergeGeometries(wingGeos, false)!),
      this.materials.gravelShoulder
    );
    mergedWings.receiveShadow = true;
    wingGeos.forEach((g) => g.dispose());
    this.root.add(mergedWings);

    // 2. Tiltable Highway Rig (`roadTiltPivot` -> `roadTiltContent`)
    this.roadTiltPivot.add(this.roadTiltContent);
    this.root.add(this.roadTiltPivot);

    // Main Highway Deck (`z = -26m .. 90.0m`, length = `116.0m`, center `z = 32.0m`, top strictly at `y = 0.0m`)
    const mainDeckLength = 116.0;
    const roadPlaneGeo = this.trackGeo(
      new THREE.PlaneGeometry(CanyonWorld.ROAD_WIDTH, mainDeckLength)
    );
    roadPlaneGeo.rotateX(-Math.PI / 2);
    const mainRoadMesh = new THREE.Mesh(roadPlaneGeo, this.materials.roadAsphalt);
    mainRoadMesh.position.set(0, 0.0, 32.0);
    mainRoadMesh.receiveShadow = true;

    // Gravel shoulder strips alongside the asphalt (`x = ±5.65m`) — merged into 1 draw call!
    const mainShoulderGeos: THREE.BufferGeometry[] = [];
    for (const sx of [5.65, -5.65]) {
      const sg = new THREE.BoxGeometry(2.6, 0.36, mainDeckLength);
      sg.translate(sx, -0.185, 32.0);
      mainShoulderGeos.push(sg);
    }
    const mergedMainShoulders = new THREE.Mesh(
      this.trackGeo(mergeGeometries(mainShoulderGeos, false)!),
      this.materials.gravelShoulder
    );
    mergedMainShoulders.receiveShadow = true;
    mainShoulderGeos.forEach((g) => g.dispose());

    // Structural roadbed girder slab underneath so seesaw tilt (`E08`) looks solid from below!
    const roadBed = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(11.6, 0.9, mainDeckLength)),
      this.materials.mesaStrataDeep
    );
    roadBed.position.set(0, -0.46, 32.0);

    // Crisp Start-Line Checkered Grid at `z = -1.8m .. 0.0m`
    const startGridGeo = this.trackGeo(new THREE.PlaneGeometry(CanyonWorld.ROAD_WIDTH - 0.3, 1.8));
    startGridGeo.rotateX(-Math.PI / 2);
    const startGridMesh = new THREE.Mesh(startGridGeo, this.materials.roadStartGrid);
    startGridMesh.position.set(0, 0.008, -0.9);
    startGridMesh.receiveShadow = true;

    this.mainRoadSurfaceGroup.add(
      mainRoadMesh,
      mergedMainShoulders,
      roadBed,
      startGridMesh
    );
    this.roadTiltContent.add(this.mainRoadSurfaceGroup);

    // 3. Detachable Cliff-Brink Slab (`z = 90.0m .. 100.0m`, pivoted at `z = 90.0m` for `E26`!)
    this.cliffSlabGroup.position.set(0, 0, 90.0);

    const cliffRoadGeo = this.trackGeo(new THREE.PlaneGeometry(CanyonWorld.ROAD_WIDTH, 10.0));
    cliffRoadGeo.rotateX(-Math.PI / 2);
    const cliffRoadMesh = new THREE.Mesh(cliffRoadGeo, this.materials.roadCliffZone);
    cliffRoadMesh.position.set(0, 0.0, 5.0);
    cliffRoadMesh.receiveShadow = true;

    const cliffShoulderGeos: THREE.BufferGeometry[] = [];
    for (const sx of [5.65, -5.65]) {
      const sg = new THREE.BoxGeometry(2.6, 0.36, 10.0);
      sg.translate(sx, -0.185, 5.0);
      cliffShoulderGeos.push(sg);
    }
    const mergedCliffShoulders = new THREE.Mesh(
      this.trackGeo(mergeGeometries(cliffShoulderGeos, false)!),
      this.materials.gravelShoulder
    );
    cliffShoulderGeos.forEach((g) => g.dispose());

    // Monumental 14m-deep overhanging red-rock cliff nose under z = 90..100m
    const cliffRockBlock = new THREE.Mesh(
      this.trackGeo(
        this.normalizeBoxUvs(new THREE.BoxGeometry(28.0, 14.0, 10.0), 28.0, 14.0, 10.0, 8.0)
      ),
      this.materials.canyonRockCliffFace
    );
    cliffRockBlock.position.set(0, -7.01, 5.0);
    cliffRockBlock.castShadow = false;
    cliffRockBlock.receiveShadow = true;

    this.cliffSlabGroup.add(cliffRoadMesh, mergedCliffShoulders, cliffRockBlock);
    this.roadTiltContent.add(this.cliffSlabGroup);

    // 4. Special Highway Surface Overlays (`E03` Conveyor & `E21` Ice Sheet)
    const overlayGeo = this.trackGeo(new THREE.PlaneGeometry(8.3, 114.0));
    overlayGeo.rotateX(-Math.PI / 2);

    this.conveyorOverlayMesh = new THREE.Mesh(overlayGeo, this.materials.roadConveyor);
    this.conveyorOverlayMesh.position.set(0, 0.016, 43.0);
    this.conveyorOverlayMesh.visible = false;

    this.iceOverlayMesh = new THREE.Mesh(overlayGeo, this.materials.roadIce);
    this.iceOverlayMesh.position.set(0, 0.015, 43.0);
    this.iceOverlayMesh.visible = false;

    this.roadTiltContent.add(this.conveyorOverlayMesh, this.iceOverlayMesh);
  }

  private buildRoadsideKit(): void {
    // 1. Start-Line Gantry Arch at `z = 0.0m` — 8.6m tall with 6.55m clear sky opening underneath so
    // the overhead banner NEVER blocks the countdown or chase camera on desktop or mobile!
    this.startArchPivot.position.set(0, 0, 0);
    this.startArchBannerGroup.position.set(0, 0, 0);

    const trussGeos: THREE.BufferGeometry[] = [];
    const padGeos: THREE.BufferGeometry[] = [];
    for (const sx of [-6.35, 6.35]) {
      const tg = new THREE.BoxGeometry(0.52, 8.6, 0.52);
      tg.translate(sx, 4.3, 0);
      trussGeos.push(tg);
      const pg = new THREE.BoxGeometry(1.1, 0.28, 1.1);
      pg.translate(sx, 0.14, 0);
      padGeos.push(pg);
    }

    const mergedTruss = new THREE.Mesh(
      this.trackGeo(mergeGeometries(trussGeos, false)!),
      this.materials.gantryTrussRed
    );
    mergedTruss.castShadow = true;
    trussGeos.forEach((g) => g.dispose());

    const mergedPads = new THREE.Mesh(
      this.trackGeo(mergeGeometries(padGeos, false)!),
      this.materials.signPostMetal
    );
    padGeos.forEach((g) => g.dispose());
    this.startArchPivot.add(mergedTruss, mergedPads);

    const topBeam = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(13.4, 0.46, 0.52)),
      this.materials.gantryTrussRed
    );
    topBeam.position.set(0, 8.45, 0);
    topBeam.castShadow = true;

    const bannerBoard = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(9.8, 1.48, 0.14)),
      this.materials.gantryBannerMat
    );
    bannerBoard.position.set(0, 7.6, 0);
    bannerBoard.castShadow = true;
    this.startArchBannerGroup.add(topBeam, bannerBoard);

    // 5 overhead race signal lamp pods & bulbs merged into 2 meshes (clear above y = 6.45m!)
    const podGeos: THREE.BufferGeometry[] = [];
    const bulbGeos: THREE.BufferGeometry[] = [];
    for (const lx of [-2.2, -1.1, 0, 1.1, 2.2]) {
      const podG = new THREE.BoxGeometry(0.36, 0.4, 0.28);
      podG.translate(lx, 6.62, -0.05);
      podGeos.push(podG);
      const bulbG = new THREE.SphereGeometry(0.12, 10, 8);
      bulbG.translate(lx, 6.62, -0.18);
      bulbGeos.push(bulbG);
    }
    this.startArchBannerGroup.add(
      new THREE.Mesh(this.trackGeo(mergeGeometries(podGeos, false)!), this.materials.carDarkTrim),
      new THREE.Mesh(this.trackGeo(mergeGeometries(bulbGeos, false)!), this.materials.headlightGlow)
    );
    podGeos.forEach((g) => g.dispose());
    bulbGeos.forEach((g) => g.dispose());

    this.startArchPivot.add(this.startArchBannerGroup);
    this.roadTiltContent.add(this.startArchPivot);

    // 2. Steel W-Beam Guardrails (`z = -16m .. 92m`, ending 8m BEFORE the cliff so 92..100m is exposed!)
    const railStartZ = -16.0;
    const railEndZ = 92.0;
    const railLen = railEndZ - railStartZ;
    const railCenterZ = (railStartZ + railEndZ) * 0.5;

    const railBeamGeos: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const bg = new THREE.BoxGeometry(0.12, 0.28, railLen);
      bg.translate(side * 4.78, 0.56, railCenterZ);
      railBeamGeos.push(bg);
    }
    const mergedRailBeams = new THREE.Mesh(
      this.trackGeo(mergeGeometries(railBeamGeos, false)!),
      this.materials.guardrailSteel
    );
    mergedRailBeams.castShadow = false;
    railBeamGeos.forEach((g) => g.dispose());
    this.roadTiltContent.add(mergedRailBeams);

    // Instanced Guardrail Posts (single draw call for 56 posts!)
    const postSpacing = 4.0;
    const postsPerSide = Math.floor(railLen / postSpacing) + 1;
    const postInst = new THREE.InstancedMesh(
      this.trackGeo(new THREE.BoxGeometry(0.12, 0.76, 0.12)),
      this.materials.signPostMetal,
      postsPerSide * 2
    );
    const dummy = new THREE.Object3D();
    let pIdx = 0;
    for (let i = 0; i < postsPerSide; i++) {
      const pz = railStartZ + i * postSpacing;
      for (const side of [-1, 1]) {
        dummy.position.set(side * 4.84, 0.38, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postInst.setMatrixAt(pIdx++, dummy.matrix);
      }
    }
    postInst.instanceMatrix.needsUpdate = true;
    this.roadTiltContent.add(postInst);

    // 3. Distance Marker Signposts every 10m (`10m`..`90m`) + `DANGER! CLIFF 100m` & Blinking Beacons
    // All sign faces share ONE distanceSignAtlasMat via remapped atlas UVs -> 2 draw calls total instead of 14!
    const roadPoleGeos: THREE.BufferGeometry[] = [];
    const cliffPoleGeos: THREE.BufferGeometry[] = [];
    const roadSignGeos: THREE.BufferGeometry[] = [];
    const cliffSignGeos: THREE.BufferGeometry[] = [];
    const cliffBeaconGeos: THREE.BufferGeometry[] = [];

    const makeAtlasSignGeo = (
      width: number,
      height: number,
      depth: number,
      id: DistanceSignId,
      worldX: number,
      worldY: number,
      worldZ: number,
      yaw: number,
      localZOffset: number
    ): THREE.BufferGeometry => {
      const geo = new THREE.BoxGeometry(width, height, depth);
      const rect = getDistanceSignAtlasUvRect(id);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        uv.setXY(
          i,
          rect.u0 + u * (rect.u1 - rect.u0),
          rect.v0 + v * (rect.v1 - rect.v0)
        );
      }
      uv.needsUpdate = true;
      geo.translate(0, worldY, localZOffset);
      geo.rotateY(yaw);
      geo.translate(worldX, 0, worldZ);
      return geo;
    };

    for (let m = 10; m <= 90; m += 10) {
      const id = `${m}m` as DistanceSignId;
      const sides = m === 50 || m >= 80 ? [-1, 1] : [-1];
      for (const side of sides) {
        const yaw = Math.PI + side * 0.18;
        const gz = m >= 90 ? m - 90 : m;
        const gx = side * 5.65;

        const plateGeo = makeAtlasSignGeo(1.55, 0.96, 0.08, id, gx, 1.95, gz, yaw, 0.085);
        const pg = new THREE.CylinderGeometry(0.06, 0.06, 2.1, 8);
        pg.translate(gx, 1.05, gz);

        if (m === 90) {
          const bg = new THREE.SphereGeometry(0.18, 10, 8);
          bg.translate(0, 2.6, 0.06);
          bg.rotateY(yaw);
          bg.translate(gx, 0, gz);
          cliffBeaconGeos.push(bg);
        }

        if (m >= 90) {
          cliffSignGeos.push(plateGeo);
          cliffPoleGeos.push(pg);
        } else {
          roadSignGeos.push(plateGeo);
          roadPoleGeos.push(pg);
        }
      }
    }

    // Urgent `DANGER! CLIFF 100m` signs + blinking beacons at `z = 96.5m` on both shoulders
    for (const side of [-1, 1]) {
      const yaw = Math.PI + side * 0.22;
      const gx = side * 5.55;
      const gz = 6.5;

      for (const lx of [-0.75, 0.75]) {
        const pg = new THREE.CylinderGeometry(0.06, 0.06, 2.1, 8);
        pg.translate(lx, 1.05, 0);
        pg.rotateY(yaw);
        pg.translate(gx, 0, gz);
        cliffPoleGeos.push(pg);
      }

      cliffSignGeos.push(
        makeAtlasSignGeo(2.5, 1.05, 0.1, 'DANGER! CLIFF 100m', gx, 1.95, gz, yaw, 0.09)
      );

      const bg = new THREE.SphereGeometry(0.18, 10, 8);
      bg.translate(0, 2.66, 0.07);
      bg.rotateY(yaw);
      bg.translate(gx, 0, gz);
      cliffBeaconGeos.push(bg);
    }

    if (roadSignGeos.length > 0) {
      const mergedRoadSigns = this.trackGeo(mergeGeometries(roadSignGeos, false)!);
      roadSignGeos.forEach((g) => g.dispose());
      this.roadTiltContent.add(new THREE.Mesh(mergedRoadSigns, this.materials.distanceSignAtlasMat));
    }
    if (cliffSignGeos.length > 0) {
      const mergedCliffSigns = this.trackGeo(mergeGeometries(cliffSignGeos, false)!);
      cliffSignGeos.forEach((g) => g.dispose());
      this.cliffSlabGroup.add(new THREE.Mesh(mergedCliffSigns, this.materials.distanceSignAtlasMat));
    }
    if (cliffBeaconGeos.length > 0) {
      const mergedBeacons = this.trackGeo(mergeGeometries(cliffBeaconGeos, false)!);
      cliffBeaconGeos.forEach((g) => g.dispose());
      this.cliffSlabGroup.add(new THREE.Mesh(mergedBeacons, this.materials.hazardBeaconMat));
    }

    if (roadPoleGeos.length > 0) {
      const mp = this.trackGeo(mergeGeometries(roadPoleGeos, false)!);
      roadPoleGeos.forEach((g) => g.dispose());
      this.roadTiltContent.add(new THREE.Mesh(mp, this.materials.signPostMetal));
    }
    if (cliffPoleGeos.length > 0) {
      const cp = this.trackGeo(mergeGeometries(cliffPoleGeos, false)!);
      cliffPoleGeos.forEach((g) => g.dispose());
      this.cliffSlabGroup.add(new THREE.Mesh(cp, this.materials.signPostMetal));
    }

    // 4. Instanced Saguaro Cacti & Faceted Desert Boulders along the Mesa Wings
    this.buildInstancedFloraAndRocks();

    // 5. Wooden Desert Utility Poles merged into 1 draw call (set back at x=12.2m to keep event cameras unobstructed)
    const utilGeos: THREE.BufferGeometry[] = [];
    for (let uz = -12; uz <= 84; uz += 24) {
      const pg = new THREE.CylinderGeometry(0.11, 0.14, 6.4, 8);
      pg.translate(12.2, 3.1, uz);
      const ag = new THREE.BoxGeometry(1.7, 0.12, 0.12);
      ag.translate(12.2, 5.9, uz);
      utilGeos.push(pg, ag);
    }
    const mergedUtil = this.trackGeo(mergeGeometries(utilGeos, false)!);
    utilGeos.forEach((g) => g.dispose());
    this.utilityPolesMesh = new THREE.Mesh(mergedUtil, this.materials.woodUtility);
    this.root.add(this.utilityPolesMesh);
  }

  private buildInstancedFloraAndRocks(): void {
    const rng = createSeededRandom(808);
    const dummy = new THREE.Object3D();

    // Saguaro trunks + side arms using 2 clean InstancedMeshes (2 draw calls total for 38 cacti!)
    const cactusCount = 38;
    const trunkInst = new THREE.InstancedMesh(
      this.trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 3.2, 8)),
      this.materials.cactusGreen,
      cactusCount
    );
    const armInst = new THREE.InstancedMesh(
      this.trackGeo(new THREE.CylinderGeometry(0.16, 0.18, 1.35, 7)),
      this.materials.cactusGreen,
      cactusCount * 2
    );

    for (let i = 0; i < cactusCount; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const cx = side * randRange(rng, 7.2, 16.5);
      const cz = randRange(rng, -22, 88);
      const scale = randRange(rng, 0.72, 1.35);
      const yaw = rng() * Math.PI * 2;

      dummy.position.set(cx, 1.55 * scale - 0.05, cz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      for (let a = 0; a < 2; a++) {
        const armDir = a === 0 ? 1 : -1;
        const offsetAngle = yaw;
        const ax = cx + Math.cos(offsetAngle) * armDir * 0.36 * scale;
        const az = cz - Math.sin(offsetAngle) * armDir * 0.36 * scale;
        dummy.position.set(ax, (1.55 + a * 0.32) * scale, az);
        dummy.rotation.set(0, yaw, -armDir * 0.48);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        armInst.setMatrixAt(i * 2 + a, dummy.matrix);
      }
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    armInst.instanceMatrix.needsUpdate = true;
    this.root.add(trunkInst, armInst);

    // Faceted Desert Boulders (50 boulders in 1 InstancedMesh!)
    const boulderCount = 50;
    const boulderInst = new THREE.InstancedMesh(
      this.trackGeo(new THREE.DodecahedronGeometry(0.85, 0)),
      this.materials.boulderTerracotta,
      boulderCount
    );
    boulderInst.receiveShadow = true;

    for (let i = 0; i < boulderCount; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const bx = side * randRange(rng, 6.4, 17.2);
      const bz = randRange(rng, -24, 89);
      const sx = randRange(rng, 0.5, 1.7);
      const sy = randRange(rng, 0.38, 1.05);
      const sz = randRange(rng, 0.5, 1.6);

      dummy.position.set(bx, sy * 0.35 - 0.05, bz);
      dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      boulderInst.setMatrixAt(i, dummy.matrix);
    }
    boulderInst.instanceMatrix.needsUpdate = true;
    this.root.add(boulderInst);
  }

  private buildCloudsAndCondors(): void {
    const rng = createSeededRandom(909);

    // Build 1 stylized 5-puff cloud template and render all 10 drifting clouds in 1 InstancedMesh draw call!
    const puffGeos: THREE.BufferGeometry[] = [];
    for (let p = 0; p < 5; p++) {
      const g = new THREE.IcosahedronGeometry(1, 2);
      const rx = (p - 2) * 7.2;
      const ry = Math.sin((p / 5) * Math.PI) * 3.1;
      const rz = (p % 2 === 0 ? 1 : -1) * 1.4;
      const sc = 5.4 + Math.sin(((p + 0.5) / 5) * Math.PI) * 4.1;
      g.scale(sc * 1.35, sc * 0.72, sc * 0.95);
      g.translate(rx, ry, rz);
      puffGeos.push(g);
    }
    const cloudTemplateGeo = this.trackGeo(mergeGeometries(puffGeos, false)!);
    puffGeos.forEach((g) => g.dispose());

    const cloudCount = 10;
    this.cloudInstMesh = new THREE.InstancedMesh(
      cloudTemplateGeo,
      this.materials.cloudCream,
      cloudCount
    );
    this.cloudInstMesh.frustumCulled = false;

    for (let i = 0; i < cloudCount; i++) {
      const cx = randRange(rng, -220, 220);
      const cy = randRange(rng, 48, 86);
      const cz = randRange(rng, 35, 290);
      const sx = randRange(rng, 0.78, 1.24);
      const sy = randRange(rng, 0.82, 1.16);
      const sz = randRange(rng, 0.8, 1.2);
      this.cloudItems.push({
        x: cx,
        y: cy,
        z: cz,
        sx,
        sy,
        sz,
        speed: randRange(rng, 1.4, 3.2),
      });
      this.cloudDummy.position.set(cx, cy, cz);
      this.cloudDummy.scale.set(sx, sy, sz);
      this.cloudDummy.updateMatrix();
      this.cloudInstMesh.setMatrixAt(i, this.cloudDummy.matrix);
    }
    this.cloudInstMesh.instanceMatrix.needsUpdate = true;
    this.root.add(this.cloudInstMesh);

    // 2 Circling Canyon Condors high over the chasm beyond z = 100m
    const bodyGeo = this.trackGeo(new THREE.ConeGeometry(0.28, 1.4, 6));
    bodyGeo.rotateX(Math.PI / 2);
    const wingGeo = this.trackGeo(new THREE.BoxGeometry(2.1, 0.06, 0.55));
    wingGeo.translate(1.05, 0, 0);

    for (let i = 0; i < 2; i++) {
      const birdGroup = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, this.materials.condorDark);

      const leftWing = new THREE.Group();
      const lwMesh = new THREE.Mesh(wingGeo, this.materials.condorDark);
      leftWing.add(lwMesh);

      const rightWing = new THREE.Group();
      const rwMesh = new THREE.Mesh(wingGeo, this.materials.condorDark);
      rwMesh.scale.x = -1;
      rightWing.add(rwMesh);

      birdGroup.add(body, leftWing, rightWing);
      this.root.add(birdGroup);

      this.condors.push({
        group: birdGroup,
        leftWing,
        rightWing,
        angleOffset: i * Math.PI * 1.1,
        radius: 26 + i * 9,
        centerX: i === 0 ? -12 : 16,
        centerZ: 132 + i * 18,
        baseY: 22 + i * 6,
      });
    }
  }

  private buildSkidmarkPool(): void {
    // Each segment writes 2 tire quads (left + right) = 4 triangles = 12 vertices
    const totalVerts = MAX_SKID_SEGMENTS * 12;
    this.skidPositions = new Float32Array(totalVerts * 3);
    this.skidColors = new Float32Array(totalVerts * 4);

    const geo = this.trackGeo(new THREE.BufferGeometry());
    const posAttr = new THREE.BufferAttribute(this.skidPositions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(this.skidColors, 4);
    colAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', colAttr);
    geo.setDrawRange(0, 0);

    const mat = this.trackMat(
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );

    this.skidMesh = new THREE.Mesh(geo, mat);
    this.skidMesh.frustumCulled = false;
    this.roadTiltContent.add(this.skidMesh);
  }

  private writeSkidQuadPair(
    segmentIdx: number,
    prev: SkidVertexPair,
    curr: SkidVertexPair
  ): void {
    const halfTireW = 0.16;
    const baseVert = segmentIdx * 12;
    const alpha = Math.min(0.82, curr.intensity * 0.78);

    const writeWheelStrip = (
      vOffset: number,
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number
    ) => {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * halfTireW;
      const nz = (dx / len) * halfTireW;

      const pts = [
        [x0 - nx, y0, z0 - nz],
        [x0 + nx, y0, z0 + nz],
        [x1 + nx, y1, z1 + nz],
        [x0 - nx, y0, z0 - nz],
        [x1 + nx, y1, z1 + nz],
        [x1 - nx, y1, z1 - nz],
      ];

      for (let i = 0; i < 6; i++) {
        const vi = vOffset + i;
        this.skidPositions[vi * 3 + 0] = pts[i][0];
        this.skidPositions[vi * 3 + 1] = pts[i][1];
        this.skidPositions[vi * 3 + 2] = pts[i][2];

        this.skidColors[vi * 4 + 0] = 0.07;
        this.skidColors[vi * 4 + 1] = 0.07;
        this.skidColors[vi * 4 + 2] = 0.08;
        this.skidColors[vi * 4 + 3] = alpha;
      }
    };

    writeWheelStrip(baseVert, prev.lx, prev.ly, prev.lz, curr.lx, curr.ly, curr.lz);
    writeWheelStrip(baseVert + 6, prev.rx, prev.ry, prev.rz, curr.rx, curr.ry, curr.rz);
  }

  // ============================================================================
  // Hidden Lower Miracle Landing Mesa (`z = 136m .. 176m`, `y = -22.0m`)
  // ============================================================================

  private buildMiracleLandingMesa(): void {
    const mesaLen = CanyonWorld.MIRACLE_MESA_MAX_Z - CanyonWorld.MIRACLE_MESA_MIN_Z; // 40m
    const centerZ = (CanyonWorld.MIRACLE_MESA_MIN_Z + CanyonWorld.MIRACLE_MESA_MAX_Z) * 0.5; // 156m
    const topY = CanyonWorld.MIRACLE_MESA_Y; // -22.0m

    this.miracleGroup.name = 'MiracleLandingMesa';
    this.miracleGroup.position.set(0, topY, centerZ);
    this.miracleGroup.visible = false;

    // 1. Monumental Red-Rock Canyon Pillar rising from y = -72m up to y = -22.0m (height = 50m)
    const pillarHeight = 50.0;
    const rockPillar = new THREE.Mesh(
      this.trackGeo(
        new THREE.BoxGeometry(CanyonWorld.MIRACLE_MESA_WIDTH + 3.0, pillarHeight, mesaLen + 2.0)
      ),
      this.materials.canyonRockCliffFace
    );
    rockPillar.position.set(0, -pillarHeight * 0.5 - 0.02, 0);
    rockPillar.receiveShadow = true;
    this.miracleGroup.add(rockPillar);

    // Tapered flared base skirt so the pillar looks rooted in the canyon floor
    const skirt = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(18, 28, 32, 10)),
      this.materials.mesaStrataDeep
    );
    skirt.position.set(0, -34.0, 0);
    this.miracleGroup.add(skirt);

    // 2. Bullseye & Checkered Stunt Landing Pad Surface strictly at `y = -22.0m`
    const padGeo = this.trackGeo(
      new THREE.PlaneGeometry(CanyonWorld.MIRACLE_MESA_WIDTH, mesaLen)
    );
    padGeo.rotateX(-Math.PI / 2);
    const padMesh = new THREE.Mesh(padGeo, this.materials.miraclePadMat);
    padMesh.position.set(0, 0.0, 0);
    padMesh.receiveShadow = true;
    this.miracleGroup.add(padMesh);

    // Side safety curbs & rear stunt tire catch-berm (at z = 175m -> local z = +19m)
    const sideCurbGeo = this.trackGeo(new THREE.BoxGeometry(0.55, 0.45, mesaLen));
    for (const sx of [-9.75, 9.75]) {
      const curb = new THREE.Mesh(sideCurbGeo, this.materials.gantryTrussRed);
      curb.position.set(sx, 0.22, 0);
      this.miracleGroup.add(curb);
    }

    const rearBerm = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(19.6, 1.35, 1.4)),
      this.materials.podiumVelvet
    );
    rearBerm.position.set(0, 0.65, 19.0);
    this.miracleGroup.add(rearBerm);

    // 3. Celebratory `MIRACLE FINISH` Championship Arch at `z = 166.0m` (raised to y = 5.95m to frame Golden Chicken Trophy!)
    const archZ = 10.0;
    const archPillarGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.38, 6.4, 12));
    for (const ax of [-6.8, 6.8]) {
      const col = new THREE.Mesh(archPillarGeo, this.materials.goldTrophy);
      col.position.set(ax, 3.2, archZ);
      this.miracleGroup.add(col);
    }
    const archBanner = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(14.4, 1.5, 0.22)),
      this.materials.miracleBannerMat
    );
    archBanner.position.set(0, 5.95, archZ);
    this.miracleGroup.add(archBanner);

    // 4. Giant Golden Chicken Trophy on Podium at `z = 171.5m` (local `z = +15.5m`)
    const podiumZ = 15.5;
    const podiumBase = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(2.3, 2.6, 1.2, 16)),
      this.materials.podiumVelvet
    );
    podiumBase.position.set(0, 0.6, podiumZ);

    const podiumGoldRing = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.75, 1.95, 0.55, 16)),
      this.materials.goldTrophy
    );
    podiumGoldRing.position.set(0, 1.45, podiumZ);
    this.miracleGroup.add(podiumBase, podiumGoldRing);

    this.goldenChickenTrophy = this.buildGoldenChickenSculpture();
    this.goldenChickenTrophy.position.set(0, 2.05, podiumZ);
    this.miracleGroup.add(this.goldenChickenTrophy);

    // 5. 6 Cheering Low-Poly Stunt Crew Figures flanking the landing strip
    const crewCoords: Array<[number, number, boolean]> = [
      [-7.8, -6.0, true],
      [7.8, -6.0, false],
      [-7.8, 2.0, false],
      [7.8, 2.0, true],
      [-7.8, 9.5, true],
      [7.8, 9.5, false],
    ];
    for (let i = 0; i < crewCoords.length; i++) {
      const [cx, cz, isYellow] = crewCoords[i];
      const crew = this.createStuntCrewFigure(isYellow, i * 1.15);
      crew.group.position.set(cx, 0, cz);
      crew.group.rotation.y = cx < 0 ? Math.PI * 0.45 : -Math.PI * 0.45;
      this.miracleGroup.add(crew.group);
      this.stuntCrew.push(crew);
    }

    this.root.add(this.miracleGroup);
  }

  private buildGoldenChickenSculpture(): THREE.Group {
    const g = new THREE.Group();

    // Proud plump rooster body
    const body = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.95, 16, 14)),
      this.materials.goldTrophy
    );
    body.scale.set(0.9, 1.05, 1.2);
    body.position.y = 0.95;

    // Neck & Head facing -Z (toward the arriving hero car!)
    const head = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.55, 14, 12)),
      this.materials.goldTrophy
    );
    head.position.set(0, 1.88, -0.52);

    // Proud 3-crest rooster comb
    const comb = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.16, 0.48, 0.68)),
      this.materials.carBodyRed
    );
    comb.position.set(0, 2.42, -0.52);

    // Sharp beak
    const beak = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.22, 0.55, 8)),
      this.materials.goldTrophy
    );
    beak.rotation.x = -Math.PI / 2;
    beak.position.set(0, 1.85, -1.18);

    // Sweeping tail feathers
    const tail = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.65, 1.35, 8)),
      this.materials.goldTrophy
    );
    tail.rotation.x = 0.55;
    tail.position.set(0, 1.55, 0.95);

    // Wings raised in triumph
    const wingGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.72, 0.88));
    for (const sx of [-0.92, 0.92]) {
      const wing = new THREE.Mesh(wingGeo, this.materials.goldTrophy);
      wing.position.set(sx, 1.15, 0.0);
      wing.rotation.z = sx > 0 ? -0.38 : 0.38;
      g.add(wing);
    }

    g.add(body, head, comb, beak, tail);
    return g;
  }

  private createStuntCrewFigure(isYellow: boolean, phase: number): StuntCrewMember {
    const group = new THREE.Group();
    const suitMat = isYellow ? this.materials.crewYellow : this.materials.crewBlue;

    const legs = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.36, 0.65, 0.22)),
      this.materials.carDarkTrim
    );
    legs.position.y = 0.325;

    const torso = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.44, 0.62, 0.26)),
      suitMat
    );
    torso.position.y = 0.95;

    const head = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.21, 10, 8)),
      this.materials.driverHelmet
    );
    head.position.y = 1.48;

    const armGeo = this.trackGeo(new THREE.BoxGeometry(0.13, 0.54, 0.13));
    armGeo.translate(0, 0.24, 0);

    const leftArm = new THREE.Mesh(armGeo, suitMat);
    leftArm.position.set(0.28, 1.18, 0);
    leftArm.rotation.z = 2.2;

    const rightArm = new THREE.Mesh(armGeo, suitMat);
    rightArm.position.set(-0.28, 1.18, 0);
    rightArm.rotation.z = -2.2;

    group.add(legs, torso, head, leftArm, rightArm);
    return {
      group,
      leftArm,
      rightArm,
      baseY: 0,
      phase,
    };
  }
}
