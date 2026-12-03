import * as THREE from 'three';
import { createSeededRandom, randRange } from '../utils/random';

export type BurstParticleType =
  | 'dust'
  | 'sparks'
  | 'water'
  | 'fire'
  | 'confetti'
  | 'smoke'
  | 'coins';

type MeshPoolKind = 'puff' | 'flake' | 'coin';

interface ParticleSlot {
  active: boolean;
  pool: MeshPoolKind;
  poolIndex: number;
  age: number;
  lifetime: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  startScale: number;
  endScale: number;
  gravity: number;
  drag: number;
  bounce: number;
  r: number;
  g: number;
  b: number;
}

const PUFF_CAPACITY = 320;
const FLAKE_CAPACITY = 220;
const COIN_CAPACITY = 140;

/**
 * Lightweight 3-draw-call pooled InstancedMesh particle system for tire smoke,
 * exhaust puffs, road dust, sparks, water geysers, rocket fire, confetti, and jackpot coins.
 * Deterministic when driven by a seeded RNG.
 */
export class ParticleSystem {
  public readonly root = new THREE.Group();

  private readonly puffMesh: THREE.InstancedMesh;
  private readonly flakeMesh: THREE.InstancedMesh;
  private readonly coinMesh: THREE.InstancedMesh;

  private readonly puffMat: THREE.MeshLambertMaterial;
  private readonly flakeMat: THREE.MeshBasicMaterial;
  private readonly coinMat: THREE.MeshStandardMaterial;

  private readonly puffSlots: ParticleSlot[] = [];
  private readonly flakeSlots: ParticleSlot[] = [];
  private readonly coinSlots: ParticleSlot[] = [];

  private puffCursor = 0;
  private flakeCursor = 0;
  private coinCursor = 0;

  private rng: () => number;

  private readonly dummyObj = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(rng: () => number = createSeededRandom(777)) {
    this.rng = rng;
    this.root.name = 'ParticleSystem';

    // 1. Soft translucent puff geometry (smoke, dust, water, fire) — 1 draw call InstancedMesh
    const puffGeo = new THREE.SphereGeometry(0.42, 12, 10);
    this.puffMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.puffMesh = new THREE.InstancedMesh(puffGeo, this.puffMat, PUFF_CAPACITY);
    this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffMesh.frustumCulled = false;

    // 2. Crisp flat double-sided plate geometry (confetti & bright sparks)
    const flakeGeo = new THREE.BoxGeometry(0.28, 0.03, 0.16);
    this.flakeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.flakeMesh = new THREE.InstancedMesh(flakeGeo, this.flakeMat, FLAKE_CAPACITY);
    this.flakeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flakeMesh.frustumCulled = false;

    // 3. Shiny gold coin disc geometry (E34 slot jackpot & Miracle celebration)
    const coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.06, 12);
    this.coinMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x92400e,
      emissiveIntensity: 0.35,
      metalness: 0.88,
      roughness: 0.18,
    });
    this.coinMesh = new THREE.InstancedMesh(coinGeo, this.coinMat, COIN_CAPACITY);
    this.coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.coinMesh.frustumCulled = false;

    this.initPool(this.puffSlots, this.puffMesh, 'puff', PUFF_CAPACITY);
    this.initPool(this.flakeSlots, this.flakeMesh, 'flake', FLAKE_CAPACITY);
    this.initPool(this.coinSlots, this.coinMesh, 'coin', COIN_CAPACITY);

    this.root.add(this.puffMesh, this.flakeMesh, this.coinMesh);
  }

  public setRng(rng: () => number): void {
    this.rng = rng;
  }

  public clear(): void {
    this.clearPool(this.puffSlots, this.puffMesh);
    this.clearPool(this.flakeSlots, this.flakeMesh);
    this.clearPool(this.coinSlots, this.coinMesh);
    this.puffCursor = 0;
    this.flakeCursor = 0;
    this.coinCursor = 0;
  }

  public reset(): void {
    this.clear();
  }

  public emitBurst(
    type: BurstParticleType,
    position: THREE.Vector3,
    count?: number
  ): void {
    const defaultCounts: Record<BurstParticleType, number> = {
      dust: 20,
      smoke: 22,
      sparks: 28,
      water: 32,
      fire: 26,
      confetti: 48,
      coins: 36,
    };
    const total = Math.max(1, Math.min(120, count ?? defaultCounts[type]));

    for (let i = 0; i < total; i++) {
      const angle = this.rng() * Math.PI * 2;
      const radial = Math.sqrt(this.rng());

      switch (type) {
        case 'dust': {
          const speed = randRange(this.rng, 1.5, 8.5);
          const shade = randRange(this.rng, 0.82, 1.05);
          this.spawnSlot('puff', {
            px: position.x + Math.cos(angle) * radial * 0.7,
            py: position.y + randRange(this.rng, 0.05, 0.45),
            pz: position.z + Math.sin(angle) * radial * 0.7,
            vx: Math.cos(angle) * speed,
            vy: randRange(this.rng, 1.4, 5.2),
            vz: Math.sin(angle) * speed,
            startScale: randRange(this.rng, 0.35, 0.7),
            endScale: randRange(this.rng, 1.25, 2.3),
            lifetime: randRange(this.rng, 0.5, 1.05),
            gravity: -3.2,
            drag: 2.6,
            bounce: 0.0,
            r: 0.88 * shade,
            g: 0.62 * shade,
            b: 0.42 * shade,
          });
          break;
        }
        case 'smoke': {
          const speed = randRange(this.rng, 1.0, 5.5);
          const gray = randRange(this.rng, 0.78, 0.98);
          this.spawnSlot('puff', {
            px: position.x + Math.cos(angle) * radial * 0.5,
            py: position.y + randRange(this.rng, 0.1, 0.4),
            pz: position.z + Math.sin(angle) * radial * 0.5,
            vx: Math.cos(angle) * speed,
            vy: randRange(this.rng, 1.8, 4.8),
            vz: Math.sin(angle) * speed,
            startScale: randRange(this.rng, 0.38, 0.72),
            endScale: randRange(this.rng, 1.5, 2.7),
            lifetime: randRange(this.rng, 0.55, 1.2),
            gravity: 1.4,
            drag: 2.2,
            bounce: 0.0,
            r: gray,
            g: gray,
            b: gray * 1.02,
          });
          break;
        }
        case 'water': {
          const speed = randRange(this.rng, 1.8, 6.8);
          const bright = this.rng() > 0.35;
          this.spawnSlot('puff', {
            px: position.x + Math.cos(angle) * radial * 0.55,
            py: position.y + randRange(this.rng, 0.1, 0.7),
            pz: position.z + Math.sin(angle) * radial * 0.55,
            vx: Math.cos(angle) * speed * 0.75,
            vy: randRange(this.rng, 6.5, 15.5),
            vz: Math.sin(angle) * speed * 0.75,
            startScale: randRange(this.rng, 0.28, 0.62),
            endScale: randRange(this.rng, 0.7, 1.35),
            lifetime: randRange(this.rng, 0.65, 1.25),
            gravity: -18.0,
            drag: 0.7,
            bounce: 0.25,
            r: bright ? 0.85 : 0.38,
            g: bright ? 0.97 : 0.86,
            b: 1.0,
          });
          break;
        }
        case 'fire': {
          const speed = randRange(this.rng, 2.0, 9.0);
          const hot = this.rng();
          this.spawnSlot('puff', {
            px: position.x + Math.cos(angle) * radial * 0.45,
            py: position.y + randRange(this.rng, 0.05, 0.4),
            pz: position.z + Math.sin(angle) * radial * 0.45,
            vx: Math.cos(angle) * speed,
            vy: randRange(this.rng, 2.5, 8.5),
            vz: Math.sin(angle) * speed,
            startScale: randRange(this.rng, 0.35, 0.78),
            endScale: 0.06,
            lifetime: randRange(this.rng, 0.3, 0.72),
            gravity: 3.5,
            drag: 2.0,
            bounce: 0.0,
            r: 1.0,
            g: hot > 0.5 ? 0.78 : 0.34,
            b: hot > 0.78 ? 0.28 : 0.05,
          });
          break;
        }
        case 'sparks': {
          const speed = randRange(this.rng, 5.0, 16.0);
          const warm = this.rng() > 0.3;
          this.spawnSlot('flake', {
            px: position.x + (this.rng() - 0.5) * 0.35,
            py: position.y + randRange(this.rng, 0.05, 0.35),
            pz: position.z + (this.rng() - 0.5) * 0.35,
            vx: Math.cos(angle) * speed,
            vy: randRange(this.rng, 3.0, 11.5),
            vz: Math.sin(angle) * speed,
            vrx: randRange(this.rng, -14, 14),
            vry: randRange(this.rng, -14, 14),
            vrz: randRange(this.rng, -14, 14),
            startScale: randRange(this.rng, 0.55, 1.05),
            endScale: 0.05,
            lifetime: randRange(this.rng, 0.28, 0.68),
            gravity: -20.0,
            drag: 0.9,
            bounce: 0.45,
            r: 1.0,
            g: warm ? 0.88 : 0.55,
            b: warm ? 0.32 : 0.1,
          });
          break;
        }
        case 'confetti': {
          const palette: Array<[number, number, number]> = [
            [0.98, 0.2, 0.32],
            [0.98, 0.82, 0.12],
            [0.18, 0.82, 0.98],
            [0.24, 0.92, 0.48],
            [0.98, 0.98, 0.98],
            [0.86, 0.42, 0.98],
          ];
          const [cr, cg, cb] = palette[Math.floor(this.rng() * palette.length)];
          const speed = randRange(this.rng, 2.5, 12.5);
          this.spawnSlot('flake', {
            px: position.x + (this.rng() - 0.5) * 0.9,
            py: position.y + randRange(this.rng, 0.2, 1.2),
            pz: position.z + (this.rng() - 0.5) * 0.9,
            vx: Math.cos(angle) * speed,
            vy: randRange(this.rng, 5.5, 14.5),
            vz: Math.sin(angle) * speed,
            vrx: randRange(this.rng, -11, 11),
            vry: randRange(this.rng, -11, 11),
            vrz: randRange(this.rng, -11, 11),
            startScale: randRange(this.rng, 0.9, 1.45),
            endScale: randRange(this.rng, 0.6, 1.1),
            lifetime: randRange(this.rng, 1.4, 2.6),
            gravity: -6.2,
            drag: 1.6,
            bounce: 0.2,
            r: cr,
            g: cg,
            b: cb,
          });
          break;
        }
        case 'coins': {
          const speed = randRange(this.rng, 2.2, 10.5);
          this.spawnSlot('coin', {
            px: position.x + (this.rng() - 0.5) * 0.8,
            py: position.y + randRange(this.rng, 0.2, 0.9),
            pz: position.z + (this.rng() - 0.5) * 0.8,
            vx: Math.cos(angle) * speed,
            vy: randRange(this.rng, 6.0, 15.0),
            vz: Math.sin(angle) * speed,
            vrx: randRange(this.rng, -15, 15),
            vry: randRange(this.rng, -15, 15),
            vrz: randRange(this.rng, -15, 15),
            startScale: randRange(this.rng, 0.85, 1.25),
            endScale: randRange(this.rng, 0.8, 1.15),
            lifetime: randRange(this.rng, 1.2, 2.2),
            gravity: -22.0,
            drag: 0.35,
            bounce: 0.58,
            r: 1.0,
            g: 0.84,
            b: 0.16,
          });
          break;
        }
      }
    }
  }

  /** Continuous thick white tire-lockup smoke at rear tires */
  public emitTireSmoke(
    leftWheelWorld: THREE.Vector3,
    rightWheelWorld: THREE.Vector3,
    intensity: number
  ): void {
    const clamped = Math.max(0, Math.min(1, intensity));
    if (clamped <= 0.05) return;

    const wheels = [leftWheelWorld, rightWheelWorld];
    for (const wp of wheels) {
      const gray = randRange(this.rng, 0.9, 1.0);
      const sideSign = wp.x >= 0 ? 1 : -1;
      this.spawnSlot('puff', {
        px: wp.x + sideSign * 0.14 + (this.rng() - 0.5) * 0.18,
        py: wp.y + 0.12,
        pz: wp.z - 0.48,
        vx: sideSign * randRange(this.rng, 0.35, 1.25) + (this.rng() - 0.5) * 0.7,
        vy: randRange(this.rng, 0.75, 1.9),
        vz: randRange(this.rng, -4.6, -1.6),
        startScale: 0.2 + clamped * 0.16,
        endScale: 0.68 + clamped * 0.62,
        lifetime: randRange(this.rng, 0.34, 0.62),
        gravity: 1.0,
        drag: 2.8,
        bounce: 0,
        r: gray,
        g: gray,
        b: gray,
      });
    }
  }

  /** Subtle V8 exhaust puffs from dual rear tailpipes */
  public emitExhaustPuff(
    leftPipeWorld: THREE.Vector3,
    rightPipeWorld: THREE.Vector3,
    intensity = 0.6
  ): void {
    const pipes = [leftPipeWorld, rightPipeWorld];
    for (const pp of pipes) {
      this.spawnSlot('puff', {
        px: pp.x,
        py: pp.y,
        pz: pp.z - 0.12,
        vx: (this.rng() - 0.5) * 0.6,
        vy: randRange(this.rng, 0.3, 1.1),
        vz: randRange(this.rng, -6.0, -2.5) * Math.max(0.4, intensity),
        startScale: 0.14 + intensity * 0.12,
        endScale: 0.52 + intensity * 0.4,
        lifetime: randRange(this.rng, 0.22, 0.42),
        gravity: 0.8,
        drag: 3.0,
        bounce: 0,
        r: 0.78,
        g: 0.8,
        b: 0.84,
      });
    }
  }

  /** Warm canyon sand dust kicked up at high speed */
  public emitRoadDust(rearCenterWorld: THREE.Vector3, speedRatio: number): void {
    if (speedRatio <= 0.2) return;
    this.spawnSlot('puff', {
      px: rearCenterWorld.x + (this.rng() - 0.5) * 1.5,
      py: rearCenterWorld.y + 0.12,
      pz: rearCenterWorld.z - 1.6,
      vx: (this.rng() - 0.5) * 2.2,
      vy: randRange(this.rng, 0.5, 1.8),
      vz: randRange(this.rng, -4.5, -1.2),
      startScale: 0.22 * speedRatio,
      endScale: 0.95 * speedRatio,
      lifetime: randRange(this.rng, 0.32, 0.58),
      gravity: -1.5,
      drag: 2.4,
      bounce: 0,
      r: 0.9,
      g: 0.64,
      b: 0.42,
    });
  }

  public update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    if (safeDt <= 0) return;

    this.updatePool(this.puffSlots, this.puffMesh, safeDt);
    this.updatePool(this.flakeSlots, this.flakeMesh, safeDt);
    this.updatePool(this.coinSlots, this.coinMesh, safeDt);
  }

  public dispose(): void {
    this.puffMesh.geometry.dispose();
    this.flakeMesh.geometry.dispose();
    this.coinMesh.geometry.dispose();
    this.puffMat.dispose();
    this.flakeMat.dispose();
    this.coinMat.dispose();
  }

  private initPool(
    slots: ParticleSlot[],
    mesh: THREE.InstancedMesh,
    pool: MeshPoolKind,
    capacity: number
  ): void {
    this.tmpColor.setRGB(1, 1, 1);
    for (let i = 0; i < capacity; i++) {
      slots.push({
        active: false,
        pool,
        poolIndex: i,
        age: 0,
        lifetime: 1,
        px: 0,
        py: -999,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        startScale: 0,
        endScale: 0,
        gravity: 0,
        drag: 0,
        bounce: 0,
        r: 1,
        g: 1,
        b: 1,
      });
      mesh.setMatrixAt(i, this.zeroMatrix);
      mesh.setColorAt(i, this.tmpColor);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private clearPool(slots: ParticleSlot[], mesh: THREE.InstancedMesh): void {
    for (let i = 0; i < slots.length; i++) {
      slots[i].active = false;
      mesh.setMatrixAt(i, this.zeroMatrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private spawnSlot(
    pool: MeshPoolKind,
    params: {
      px: number;
      py: number;
      pz: number;
      vx: number;
      vy: number;
      vz: number;
      vrx?: number;
      vry?: number;
      vrz?: number;
      startScale: number;
      endScale: number;
      lifetime: number;
      gravity: number;
      drag: number;
      bounce: number;
      r: number;
      g: number;
      b: number;
    }
  ): void {
    let slots: ParticleSlot[];
    let mesh: THREE.InstancedMesh;
    let index: number;

    if (pool === 'puff') {
      slots = this.puffSlots;
      mesh = this.puffMesh;
      index = this.puffCursor;
      this.puffCursor = (this.puffCursor + 1) % slots.length;
    } else if (pool === 'flake') {
      slots = this.flakeSlots;
      mesh = this.flakeMesh;
      index = this.flakeCursor;
      this.flakeCursor = (this.flakeCursor + 1) % slots.length;
    } else {
      slots = this.coinSlots;
      mesh = this.coinMesh;
      index = this.coinCursor;
      this.coinCursor = (this.coinCursor + 1) % slots.length;
    }

    const s = slots[index];
    s.active = true;
    s.age = 0;
    s.lifetime = Math.max(0.08, params.lifetime);
    s.px = params.px;
    s.py = params.py;
    s.pz = params.pz;
    s.vx = params.vx;
    s.vy = params.vy;
    s.vz = params.vz;
    s.rx = this.rng() * Math.PI * 2;
    s.ry = this.rng() * Math.PI * 2;
    s.rz = this.rng() * Math.PI * 2;
    s.vrx = params.vrx ?? randRange(this.rng, -2.5, 2.5);
    s.vry = params.vry ?? randRange(this.rng, -2.5, 2.5);
    s.vrz = params.vrz ?? randRange(this.rng, -2.5, 2.5);
    s.startScale = params.startScale;
    s.endScale = params.endScale;
    s.gravity = params.gravity;
    s.drag = params.drag;
    s.bounce = params.bounce;
    s.r = params.r;
    s.g = params.g;
    s.b = params.b;

    this.tmpColor.setRGB(s.r, s.g, s.b);
    mesh.setColorAt(index, this.tmpColor);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    this.dummyObj.position.set(s.px, s.py, s.pz);
    this.dummyObj.rotation.set(s.rx, s.ry, s.rz);
    this.dummyObj.scale.setScalar(s.startScale);
    this.dummyObj.updateMatrix();
    mesh.setMatrixAt(index, this.dummyObj.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  private updatePool(
    slots: ParticleSlot[],
    mesh: THREE.InstancedMesh,
    dt: number
  ): void {
    let dirty = false;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (!s.active) continue;
      dirty = true;

      s.age += dt;
      if (s.age >= s.lifetime) {
        s.active = false;
        mesh.setMatrixAt(i, this.zeroMatrix);
        continue;
      }

      const damping = Math.max(0, 1 - s.drag * dt);
      s.vx *= damping;
      s.vz *= damping;
      s.vy = s.vy * damping + s.gravity * dt;

      s.px += s.vx * dt;
      s.py += s.vy * dt;
      s.pz += s.vz * dt;

      // Ground bounce on main road (z <= 100.3, |x| <= 8) or Miracle Mesa (136..176, y = -22)
      if (s.bounce > 0) {
        let floorY: number | null = null;
        if (s.pz <= 100.3 && Math.abs(s.px) <= 8.5 && s.py > -3.0) {
          floorY = 0.06;
        } else if (s.pz >= 136.0 && s.pz <= 176.0 && Math.abs(s.px) <= 11.0 && s.py > -25.0) {
          floorY = -21.94;
        }
        if (floorY !== null && s.py < floorY && s.vy < 0) {
          s.py = floorY;
          s.vy = -s.vy * s.bounce;
          s.vx *= 0.78;
          s.vz *= 0.78;
        }
      }

      s.rx += s.vrx * dt;
      s.ry += s.vry * dt;
      s.rz += s.vrz * dt;

      const t = s.age / s.lifetime;
      // Smooth scale curve with soft pop-out at end of life
      const fadeOut = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
      const scale = (s.startScale + (s.endScale - s.startScale) * t) * fadeOut;

      this.dummyObj.position.set(s.px, s.py, s.pz);
      this.dummyObj.rotation.set(s.rx, s.ry, s.rz);
      this.dummyObj.scale.setScalar(Math.max(0.001, scale));
      this.dummyObj.updateMatrix();
      mesh.setMatrixAt(i, this.dummyObj.matrix);
    }

    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
