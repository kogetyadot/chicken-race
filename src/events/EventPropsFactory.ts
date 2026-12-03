import * as THREE from 'three';
import type { EventExecutionContext, EventScriptResult } from '../contracts';

export interface EventScriptHandler {
  start(ctx: EventExecutionContext): void;
  update(dt: number, elapsed: number, ctx: EventExecutionContext): EventScriptResult;
  dispose?(ctx: EventExecutionContext): void;
}

// ==================== MATH & FAILSAFE HELPERS ====================

export const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, v));

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const easeInQuad = (t: number): number => t * t;
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

const _posTmp = new THREE.Vector3();
const _velTmp = new THREE.Vector3();

/** Standard completion check for fall events E01..E35 (must be past cliff z > 100.2 or off-side) */
export function isCarPlunged(ctx: EventExecutionContext): boolean {
  const p = ctx.car.getPosition(_posTmp);
  return (
    (p.z > 94.0 && p.y < -18.0) ||
    (p.z > 100.2 && p.y < -14.5) ||
    (p.z > 103.5 && p.y < -12.0) ||
    (Math.abs(p.x) > 14.5 && p.y < -14.5)
  );
}

/** Exact ballistic forward speed under Rapier g = 18.0 + linearDamping = 0.14 so airborne launches clear z = 108m in one clean arc without touching the road */
export function calcChasmArcVz(startZ: number, vy: number, targetZ = 118.0): number {
  const g = 18.0;
  const damping = 0.14;
  // Account for linearDamping shortening vertical hangtime above y = 0 road deck
  const rawAboveRoad = (2 * vy) / g;
  const dampedAboveRoad = rawAboveRoad * Math.max(0.78, 1 - (damping * vy) / (1.8 * g));
  const effAbove = (1 - Math.exp(-damping * dampedAboveRoad)) / damping;
  const minClearRoadVz = (108.5 - startZ) / Math.max(0.5, effAbove);

  const rawFlight = ((vy + Math.sqrt(vy * vy + 2 * g * 14.5)) / g) * 0.88;
  const effFlight = (1 - Math.exp(-damping * rawFlight)) / damping;
  return Math.min(62.0, Math.max(18.0, minClearRoadVz, (targetZ - startZ) / Math.max(0.5, effFlight)));
}

/**
 * Guarantees 100% completion for every fall event (E01..E35) AND keeps fall trajectories
 * inside the main canyon chasm (z < 132m, well short of E36's hidden Miracle Mesa at z = 136..176m).
 */
export function applyCliffFailsafe(
  elapsed: number,
  ctx: EventExecutionContext,
  triggerSec = 4.6
): boolean {
  const p = ctx.car.getPosition(_posTmp);
  if (isCarPlunged(ctx)) {
    return true;
  }

  // Once over the cliff edge (z > 104m), curve horizontal velocity smoothly into the chasm (z < 130m)
  if (p.z > 104.0) {
    const v = ctx.car.getVelocity(_velTmp);
    const maxChasmVz = Math.max(6.0, (128.0 - p.z) * 1.15);
    if (v.z > maxChasmVz) {
      ctx.car.setVelocity(v.x, Math.min(v.y, -2.5), maxChasmVz);
    }
  }

  if (elapsed > triggerSec) {
    ctx.car.setKinematicMode(false);
    const v = ctx.car.getVelocity(_velTmp);
    if (p.z < 102.5) {
      const neededVz = Math.min(34, Math.max(v.z, 22 + (103 - p.z) * 0.45));
      const liftVy = p.y < 0.8 ? Math.max(v.y, 4.5) : v.y;
      ctx.car.setVelocity((0 - p.x) * 1.5, liftVy, neededVz);
      ctx.car.setAngularVelocity(1.8, 0.4, 0.3);
    } else if (v.y > -6) {
      ctx.car.setVelocity(v.x, -12, Math.min(v.z, 10));
    }
  }
  return false;
}

// ==================== SHARED MATERIALS ====================

const matCache = new Map<string, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>();

function stdMat(
  key: string,
  color: number,
  roughness = 0.45,
  metalness = 0.1,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  const cached = matCache.get(key);
  if (cached && cached instanceof THREE.MeshStandardMaterial) return cached;
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
  matCache.set(key, m);
  return m;
}

function addWheel(parent: THREE.Group, x: number, y: number, z: number, r = 0.38, w = 0.26): void {
  const tireMat = stdMat('tire_dark', 0x1e2024, 0.8, 0.1);
  const rimMat = stdMat('rim_silver', 0xd8dee9, 0.3, 0.7);
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.position.set(x, y, z);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 10), rimMat);
  rim.rotation.z = Math.PI / 2;
  rim.position.set(x, y, z);
  parent.add(tire, rim);
}

function addGooglyEye(parent: THREE.Object3D, x: number, y: number, z: number, r = 0.22): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const sclera = new THREE.Mesh(
    new THREE.SphereGeometry(r, 14, 12),
    stdMat('eye_white', 0xffffff, 0.2, 0.05)
  );
  const pupil = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.48, 10, 10),
    stdMat('eye_black', 0x111115, 0.15, 0.1)
  );
  pupil.position.z = r * 0.76;
  g.add(sclera, pupil);
  parent.add(g);
  return g;
}

// ==================== 3D PROP FACTORIES ====================

export type TrafficVariant = 'taxi' | 'dumptruck' | 'minibus' | 'sedan';

export function createTrafficVehicle(
  variant: TrafficVariant,
  colorHex = 0x3b82f6
): { root: THREE.Group; halfExtents: [number, number, number] } {
  const root = new THREE.Group();
  const glassMat = stdMat('veh_glass', 0x88d4ff, 0.15, 0.6, 0x1a4b6e, 0.2);
  const headMat = stdMat('veh_head', 0xfff6b3, 0.2, 0.1, 0xffea75, 1.4);
  const tailMat = stdMat('veh_tail', 0xff3333, 0.2, 0.1, 0xff2222, 1.2);
  const bumperMat = stdMat('veh_bumper', 0x2c3038, 0.6, 0.4);

  if (variant === 'dumptruck') {
    const cabMat = stdMat('truck_cab', 0xf59e0b, 0.4, 0.2);
    const bedMat = stdMat('truck_bed', 0x2563eb, 0.5, 0.3);
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.5, 5.2), bumperMat);
    chassis.position.y = 0.55;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 1.7), cabMat);
    cab.position.set(0, 1.55, 1.6);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.65, 0.15), glassMat);
    glass.position.set(0, 1.75, 2.42);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.5, 3.2), bedMat);
    bed.position.set(0, 1.55, -0.95);
    root.add(chassis, cab, glass, bed);
    addWheel(root, -1.15, 0.5, 1.65, 0.5, 0.34);
    addWheel(root, 1.15, 0.5, 1.65, 0.5, 0.34);
    addWheel(root, -1.15, 0.5, -0.6, 0.5, 0.34);
    addWheel(root, 1.15, 0.5, -0.6, 0.5, 0.34);
    addWheel(root, -1.15, 0.5, -1.85, 0.5, 0.34);
    addWheel(root, 1.15, 0.5, -1.85, 0.5, 0.34);
    return { root, halfExtents: [1.18, 1.15, 2.6] };
  }

  if (variant === 'minibus') {
    const bodyMat = stdMat('bus_body', 0x10b981, 0.4, 0.15);
    const stripeMat = stdMat('bus_stripe', 0xfef3c7, 0.4, 0.1);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.85, 4.6), bodyMat);
    body.position.y = 1.25;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.28, 4.64), stripeMat);
    stripe.position.y = 1.05;
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.58, 4.1), glassMat);
    winBand.position.set(0, 1.6, 0.1);
    root.add(body, stripe, winBand);
    addWheel(root, -1.05, 0.44, 1.45, 0.44, 0.3);
    addWheel(root, 1.05, 0.44, 1.45, 0.44, 0.3);
    addWheel(root, -1.05, 0.44, -1.45, 0.44, 0.3);
    addWheel(root, 1.05, 0.44, -1.45, 0.44, 0.3);
    return { root, halfExtents: [1.1, 1.1, 2.3] };
  }

  const paintColor = variant === 'taxi' ? 0xfacc15 : colorHex;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: paintColor,
    roughness: 0.32,
    metalness: 0.25,
  });
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.68, 3.9), bodyMat);
  lower.position.y = 0.66;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.62, 2.0), bodyMat);
  cabin.position.set(0, 1.26, -0.15);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.48, 2.08), glassMat);
  windshield.position.set(0, 1.24, -0.15);
  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.24, 0.25), bumperMat);
  fBumper.position.set(0, 0.42, 1.95);
  const rBumper = fBumper.clone();
  rBumper.position.z = -1.95;

  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.1), headMat);
  hlL.position.set(-0.62, 0.72, 1.96);
  const hlR = hlL.clone();
  hlR.position.x = 0.62;
  const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.1), tailMat);
  tlL.position.set(-0.62, 0.72, -1.96);
  const tlR = tlL.clone();
  tlR.position.x = 0.62;

  root.add(lower, cabin, windshield, fBumper, rBumper, hlL, hlR, tlL, tlR);

  if (variant === 'taxi') {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.24, 0.28),
      stdMat('taxi_sign', 0xffffff, 0.2, 0.1, 0xffe066, 0.9)
    );
    sign.position.set(0, 1.68, 0.05);
    const checker = new THREE.Mesh(
      new THREE.BoxGeometry(1.94, 0.14, 3.6),
      stdMat('taxi_chk', 0x18181b, 0.5, 0.1)
    );
    checker.position.set(0, 0.75, 0);
    root.add(sign, checker);
  }

  addWheel(root, -0.95, 0.38, 1.2);
  addWheel(root, 0.95, 0.38, 1.2);
  addWheel(root, -0.95, 0.38, -1.2);
  addWheel(root, 0.95, 0.38, -1.2);
  return { root, halfExtents: [0.98, 0.82, 1.98] };
}

export interface CondorRig {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
}

export function createGiantCondor(): CondorRig {
  const root = new THREE.Group();
  const plumageMat = stdMat('condor_dark', 0x3b2a22, 0.7, 0.05);
  const ruffMat = stdMat('condor_ruff', 0xf4f1ea, 0.8, 0.02);
  const headMat = stdMat('condor_head', 0xd9534f, 0.6, 0.05);
  const beakMat = stdMat('condor_beak', 0xfbbf24, 0.35, 0.15);

  const torso = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 14), plumageMat);
  torso.scale.set(1.0, 0.85, 1.9);
  const ruff = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.34, 10, 18), ruffMat);
  ruff.position.set(0, 0.35, 2.3);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 12), headMat);
  head.position.set(0, 0.65, 3.05);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.25, 10), beakMat);
  beak.rotation.x = Math.PI * 0.58;
  beak.position.set(0, 0.45, 3.95);
  addGooglyEye(head, -0.45, 0.22, 0.48, 0.2);
  addGooglyEye(head, 0.45, 0.22, 0.48, 0.2);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.2, 2.4), plumageMat);
  tail.position.set(0, 0.15, -3.1);
  tail.rotation.x = 0.12;

  const makeWing = (side: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.1, 0.35, 0.2);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 2.2), plumageMat);
    inner.position.set(side * 2.1, 0, 0);
    const outer = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.18, 1.6), plumageMat);
    outer.position.set(side * 5.6, 0.1, -0.25);
    outer.rotation.y = -side * 0.18;
    pivot.add(inner, outer);
    for (let i = 0; i < 4; i++) {
      const feather = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.38), ruffMat);
      feather.position.set(side * (7.2 + i * 0.22), 0.12, -0.7 + i * 0.42);
      pivot.add(feather);
    }
    return pivot;
  };

  const leftWing = makeWing(-1);
  const rightWing = makeWing(1);

  for (const sx of [-0.65, 0.65]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 1.4, 8), beakMat);
    leg.position.set(sx, -1.25, 0.3);
    const claw = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.1, 8, 12, Math.PI * 1.3), beakMat);
    claw.position.set(sx, -1.95, 0.35);
    claw.rotation.y = Math.PI / 2;
    root.add(leg, claw);
  }

  root.add(torso, ruff, head, beak, tail, leftWing, rightWing);
  return { root, leftWing, rightWing };
}

export function createShadowDisc(radius = 3.5): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x090a10,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 28), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.04;
  return mesh;
}

export function createGiantMole(): THREE.Group {
  const root = new THREE.Group();
  const furMat = stdMat('mole_fur', 0x5c3d2e, 0.85, 0.02);
  const dirtMat = stdMat('mole_dirt', 0x8b5a2b, 0.95, 0.0);
  const helmetMat = stdMat('mole_hat', 0xfacc15, 0.3, 0.15);
  const noseMat = stdMat('mole_nose', 0xf472b6, 0.4, 0.05);
  const clawMat = stdMat('mole_claw', 0xfef3c7, 0.5, 0.1);

  const mound = new THREE.Mesh(new THREE.ConeGeometry(3.8, 1.6, 18), dirtMat);
  mound.position.y = 0.7;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.4, 3.8, 18), furMat);
  body.position.y = 2.1;
  const head = new THREE.Mesh(new THREE.SphereGeometry(2.1, 18, 14), furMat);
  head.position.y = 3.9;

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(2.22, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    helmetMat
  );
  helmet.position.y = 4.15;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.55, 0.16, 20), helmetMat);
  brim.position.y = 4.18;
  const lamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 0.28, 12),
    stdMat('mole_lamp', 0xffffff, 0.1, 0.2, 0xfff3a1, 1.8)
  );
  lamp.rotation.x = Math.PI / 2;
  lamp.position.set(0, 4.65, 2.15);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 12), noseMat);
  nose.position.set(0, 3.65, 2.15);
  addGooglyEye(root, -0.78, 4.05, 1.85, 0.26);
  addGooglyEye(root, 0.78, 4.05, 1.85, 0.26);

  for (const sx of [-1, 1]) {
    for (let w = -1; w <= 1; w++) {
      const whisker = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.06), clawMat);
      whisker.position.set(sx * 1.25, 3.6 + w * 0.18, 1.95);
      whisker.rotation.z = sx * w * 0.18;
      root.add(whisker);
    }
    const paw = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 1.2), clawMat);
    paw.position.set(sx * 2.15, 2.6, 1.35);
    root.add(paw);
  }

  root.add(mound, body, head, helmet, brim, lamp, nose);
  return root;
}

export function createFlamingMeteor(): {
  meteor: THREE.Group;
  target: THREE.Group;
  shockwave: THREE.Mesh;
} {
  const meteor = new THREE.Group();
  const rockGeo = new THREE.IcosahedronGeometry(2.6, 1);
  const rockMat = stdMat('meteor_rock', 0x3f2318, 0.85, 0.15, 0xff4500, 0.55);
  const core = new THREE.Mesh(rockGeo, rockMat);
  const magma = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.38, 1),
    stdMat('meteor_magma', 0xff6b00, 0.3, 0.0, 0xff5500, 1.8)
  );
  magma.rotation.set(0.5, 0.8, 0.2);
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(2.3, 6.2, 12),
    new THREE.MeshBasicMaterial({ color: 0xff7b00, transparent: true, opacity: 0.78 })
  );
  flame.position.set(0, 3.8, -1.2);
  flame.rotation.x = -0.32;
  meteor.add(core, magma, flame);

  const target = new THREE.Group();
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, side: THREE.DoubleSide });
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const r1 = new THREE.Mesh(new THREE.RingGeometry(2.4, 3.2, 28), redMat);
  const r2 = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.2, 28), whiteMat);
  const r3 = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), redMat);
  r1.rotation.x = r2.rotation.x = r3.rotation.x = -Math.PI / 2;
  r1.position.y = 0.04;
  r2.position.y = 0.045;
  r3.position.y = 0.05;
  target.add(r1, r2, r3);

  const shockwave = new THREE.Mesh(
    new THREE.TorusGeometry(1.5, 0.35, 12, 32),
    new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.9 })
  );
  shockwave.rotation.x = Math.PI / 2;
  shockwave.visible = false;

  return { meteor, target, shockwave };
}

export interface MagnetHeliRig {
  root: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
  magnetAssembly: THREE.Group;
  batteryFill: THREE.Mesh;
}

export function createMagnetHelicopter(): MagnetHeliRig {
  const root = new THREE.Group();
  const bodyMat = stdMat('heli_body', 0x0ea5e9, 0.35, 0.3);
  const darkMat = stdMat('heli_dark', 0x1e293b, 0.5, 0.5);
  const glassMat = stdMat('heli_glass', 0xbae6fd, 0.15, 0.6);

  const hull = new THREE.Mesh(new THREE.SphereGeometry(1.85, 16, 14), bodyMat);
  hull.scale.set(0.95, 0.9, 1.55);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.45, 14, 12), glassMat);
  canopy.position.set(0, 0.15, 1.15);
  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 4.2, 10), bodyMat);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 0.25, -3.5);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.3, 0.9), bodyMat);
  fin.position.set(0, 0.7, -5.4);

  for (const sx of [-1.1, 1.1]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.6, 8), darkMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, -1.65, 0.1);
    root.add(skid);
  }

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.85, 0);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.08, 0.42), darkMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 8.6), darkMat);
  mainRotor.add(b1, b2);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.26, 0.7, -5.45);
  tailRotor.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.7, 0.22), darkMat));

  // Cable + U-shaped Red/Silver Electromagnet
  const magnetAssembly = new THREE.Group();
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 8), darkMat);
  cable.position.y = -1.7;
  const redMag = stdMat('mag_red', 0xef4444, 0.35, 0.35);
  const silMag = stdMat('mag_sil', 0xe2e8f0, 0.25, 0.8);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.34, 12, 20, Math.PI), redMag);
  arch.position.y = -3.4;
  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.95, 12), redMag);
  legL.position.set(-1.15, -3.85, 0);
  const legR = legL.clone();
  legR.position.x = 1.15;
  const tipL = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.42, 12), silMag);
  tipL.position.set(-1.15, -4.45, 0);
  const tipR = tipL.clone();
  tipR.position.x = 1.15;
  magnetAssembly.add(cable, arch, legL, legR, tipL, tipR);

  // Floating Battery Icon
  const batFrame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.72, 0.22), darkMat);
  batFrame.position.set(2.5, 0.8, 0.4);
  const batteryFill = new THREE.Mesh(
    new THREE.BoxGeometry(1.26, 0.5, 0.26),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  batteryFill.position.copy(batFrame.position);

  root.add(hull, canopy, tailBoom, fin, mainRotor, tailRotor, magnetAssembly, batFrame, batteryFill);
  return { root, mainRotor, tailRotor, magnetAssembly, batteryFill };
}

export function createRailroadCrossingAndTrain(): {
  crossing: THREE.Group;
  barPivot: THREE.Group;
  lampL: THREE.Mesh;
  lampR: THREE.Mesh;
  train: THREE.Group;
} {
  const crossing = new THREE.Group();
  const yellowMat = stdMat('rr_yellow', 0xfacc15, 0.4, 0.2);
  const blackMat = stdMat('rr_black', 0x18181b, 0.6, 0.2);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.2, 10), yellowMat);
  post.position.set(-4.7, 2.1, 0);
  const x1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 0.1), yellowMat);
  x1.position.set(-4.7, 3.6, 0.18);
  x1.rotation.z = 0.72;
  const x2 = x1.clone();
  x2.rotation.z = -0.72;

  const lampL = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xff2222 })
  );
  lampL.position.set(-5.05, 2.95, 0.2);
  const lampR = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x440000 })
  );
  lampR.position.set(-4.35, 2.95, 0.2);

  const barPivot = new THREE.Group();
  barPivot.position.set(-4.5, 1.4, 0);
  for (let i = 0; i < 8; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 1.15, 8),
      i % 2 === 0 ? yellowMat : blackMat
    );
    seg.rotation.z = Math.PI / 2;
    seg.position.set(0.6 + i * 1.15, 0, 0);
    barPivot.add(seg);
  }
  barPivot.rotation.z = 1.25;

  // Sleepers & rails across road
  const woodMat = stdMat('rr_wood', 0x5c3a21, 0.9, 0.05);
  const railMat = stdMat('rr_rail', 0x94a3b8, 0.35, 0.8);
  for (let x = -14; x <= 14; x += 1.2) {
    const sleeper = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 2.4), woodMat);
    sleeper.position.set(x, 0.03, 0);
    crossing.add(sleeper);
  }
  for (const rz of [-0.75, 0.75]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(30, 0.14, 0.14), railMat);
    rail.position.set(0, 0.1, rz);
    crossing.add(rail);
  }
  crossing.add(post, x1, x2, lampL, lampR, barPivot);

  // Stylized Western Steam Locomotive (runs along +X)
  const train = new THREE.Group();
  const ironMat = stdMat('loco_iron', 0x1e2028, 0.45, 0.65);
  const redTrim = stdMat('loco_red', 0xdc2626, 0.35, 0.3);
  const brassMat = stdMat('loco_brass', 0xfbbf24, 0.25, 0.8, 0xffd166, 0.35);

  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 6.5, 18), ironMat);
  boiler.rotation.z = Math.PI / 2;
  boiler.position.set(0, 2.15, 0);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.3, 3.0), redTrim);
  cab.position.set(-4.4, 2.65, 0);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 3.3), ironMat);
  roof.position.set(-4.4, 4.35, 0);
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.38, 1.8, 12), ironMat);
  stack.position.set(2.2, 3.9, 0);
  const cowcatcher = new THREE.Mesh(new THREE.ConeGeometry(1.7, 2.0, 4), redTrim);
  cowcatcher.rotation.z = -Math.PI / 2;
  cowcatcher.rotation.x = Math.PI / 4;
  cowcatcher.position.set(3.9, 0.95, 0);
  const headlamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 0.4, 14),
    brassMat
  );
  headlamp.rotation.z = Math.PI / 2;
  headlamp.position.set(3.4, 2.45, 0);

  for (const wx of [-4.6, -2.2, 0.4, 2.4]) {
    for (const wz of [-1.45, 1.45]) {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.24, 14), redTrim);
      wh.rotation.x = Math.PI / 2;
      wh.position.set(wx, 0.78, wz);
      train.add(wh);
    }
  }

  train.add(boiler, cab, roof, stack, cowcatcher, headlamp);
  return { crossing, barPivot, lampL, lampR, train };
}

export function createSeesawFulcrum(): THREE.Group {
  const root = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-4.6, -6.0);
  shape.lineTo(0, 0);
  shape.lineTo(4.6, -6.0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 9.4, bevelEnabled: false });
  geo.center();
  const wedge = new THREE.Mesh(geo, stdMat('seesaw_yel', 0xfacc15, 0.45, 0.2));
  wedge.rotation.y = Math.PI / 2;
  wedge.position.y = -3.0;
  const pin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 9.8, 16),
    stdMat('seesaw_pin', 0xef4444, 0.35, 0.5)
  );
  pin.rotation.z = Math.PI / 2;
  root.add(wedge, pin);
  return root;
}

export function createFluffySheep(): THREE.Group {
  const g = new THREE.Group();
  const woolMat = stdMat('sheep_wool', 0xfafaf9, 0.9, 0.0);
  const faceMat = stdMat('sheep_face', 0x27272a, 0.7, 0.05);
  const offsets: [number, number, number, number][] = [
    [0, 0.78, 0, 0.62],
    [0, 0.86, 0.42, 0.52],
    [0, 0.8, -0.44, 0.54],
    [-0.35, 0.76, 0.05, 0.46],
    [0.35, 0.76, 0.05, 0.46],
  ];
  for (const [ox, oy, oz, r] of offsets) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), woolMat);
    puff.position.set(ox, oy, oz);
    g.add(puff);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), faceMat);
  head.position.set(0, 0.88, 0.88);
  addGooglyEye(g, -0.15, 0.96, 1.15, 0.09);
  addGooglyEye(g, 0.15, 0.96, 1.15, 0.09);
  for (const [lx, lz] of [
    [-0.28, 0.38],
    [0.28, 0.38],
    [-0.28, -0.38],
    [0.28, -0.38],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.55, 7), faceMat);
    leg.position.set(lx, 0.28, lz);
    g.add(leg);
  }
  g.add(head);
  return g;
}

export function createGeyserProps(): {
  column: THREE.Mesh;
  rings: THREE.Mesh[];
  root: THREE.Group;
} {
  const root = new THREE.Group();
  const colMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.82,
    roughness: 0.15,
  });
  const column = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.3, 1.0, 20), colMat);
  column.position.y = 0.5;
  root.add(column);

  const rings: THREE.Mesh[] = [];
  const foamMat = stdMat('geyser_foam', 0xf0f9ff, 0.3, 0.0, 0xbae6fd, 0.5);
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1 + i * 0.3, 0.28, 10, 22), foamMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.2 + i * 0.5;
    root.add(ring);
    rings.push(ring);
  }
  return { root, column, rings };
}

export function createBulldozer(): { root: THREE.Group; bladePivot: THREE.Group } {
  const root = new THREE.Group();
  const yelMat = stdMat('dozer_yel', 0xeab308, 0.4, 0.25);
  const darkMat = stdMat('dozer_dark', 0x1f2937, 0.7, 0.3);
  const steelMat = stdMat('dozer_steel', 0x9ca3af, 0.35, 0.75);

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.4, 3.6), yelMat);
  body.position.y = 1.2;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.6, 1.9), darkMat);
  cab.position.set(0, 2.55, -0.35);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.2, 2.1), yelMat);
  roof.position.set(0, 3.4, -0.35);
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.24, 0.34, 12),
    stdMat('dozer_beacon', 0xff8800, 0.2, 0.1, 0xff7700, 1.8)
  );
  beacon.position.set(0, 3.66, -0.35);

  // Operator with hardhat inside cab
  const opHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 10, 10),
    stdMat('op_skin', 0xfde68a, 0.6, 0.0)
  );
  opHead.position.set(0, 2.55, -0.2);
  const opHat = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), yelMat);
  opHat.position.set(0, 2.74, -0.2);

  for (const sx of [-1.55, 1.55]) {
    const track = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 4.1), darkMat);
    track.position.set(sx, 0.52, 0);
    root.add(track);
  }

  const bladePivot = new THREE.Group();
  bladePivot.position.set(0, 0.85, 1.7);
  for (const sx of [-1.15, 1.15]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 1.7), yelMat);
    arm.position.set(sx, 0, 0.8);
    bladePivot.add(arm);
  }
  const blade = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.55, 0.36), steelMat);
  blade.position.set(0, 0.15, 1.7);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(3.84, 0.28, 0.55), yelMat);
  lip.position.set(0, -0.5, 1.85);
  bladePivot.add(blade, lip);

  root.add(body, cab, roof, beacon, opHead, opHat, bladePivot);
  return { root, bladePivot };
}

export function createCanyonTongueAndEyes(): {
  root: THREE.Group;
  segments: THREE.Mesh[];
  eyes: THREE.Group;
} {
  const root = new THREE.Group();
  const pinkMat = stdMat('tongue_pink', 0xf472b6, 0.35, 0.05, 0xbe185d, 0.18);
  const segments: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(7.2 - i * 0.22, 0.52, 3.2), pinkMat);
    seg.position.set(0, 0.08, i * 2.8);
    root.add(seg);
    segments.push(seg);
  }

  const eyes = new THREE.Group();
  addGooglyEye(eyes, -6.2, 2.4, 0, 1.55);
  addGooglyEye(eyes, 6.2, 2.4, 0, 1.55);
  root.add(eyes);
  return { root, segments, eyes };
}

let sharedBlobShadowMat: THREE.MeshBasicMaterial | null = null;

function getSharedBlobShadowMaterial(): THREE.MeshBasicMaterial {
  if (sharedBlobShadowMat) return sharedBlobShadowMat;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0.0, 'rgba(10, 8, 6, 0.78)');
    grad.addColorStop(0.55, 'rgba(12, 9, 7, 0.42)');
    grad.addColorStop(1.0, 'rgba(12, 9, 7, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedBlobShadowMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  return sharedBlobShadowMat;
}

export function createContactShadowBlob(diameter: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(diameter, diameter);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, getSharedBlobShadowMaterial());
  mesh.renderOrder = 1;
  return mesh;
}

export function createBowlingPin(): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.55, 0),
    new THREE.Vector2(0.82, 0.75),
    new THREE.Vector2(0.76, 1.55),
    new THREE.Vector2(0.36, 2.35),
    new THREE.Vector2(0.46, 3.05),
    new THREE.Vector2(0.32, 3.45),
    new THREE.Vector2(0, 3.55),
  ];
  const body = new THREE.Mesh(
    new THREE.LatheGeometry(pts, 16),
    stdMat('pin_white', 0xf8fafc, 0.22, 0.08)
  );
  body.position.y = -1.75;
  body.castShadow = true;
  const stripeMat = stdMat('pin_red', 0xef4444, 0.25, 0.1);
  const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.38, 0.16, 16), stripeMat);
  s1.position.y = 2.45 - 1.75;
  const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.39, 0.16, 16), stripeMat);
  s2.position.y = 2.72 - 1.75;

  const pinShadow = createContactShadowBlob(2.1);
  pinShadow.position.y = -1.72;
  g.add(body, s1, s2, pinShadow);
  return g;
}

export function createBowlingBall(radius = 2.5): THREE.Group {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 24, 20),
    stdMat('bowl_black', 0x111827, 0.12, 0.45)
  );
  ball.castShadow = true;
  const holeMat = stdMat('bowl_hole', 0x030712, 0.9, 0.0);
  for (const [hx, hy] of [
    [-0.35, 0.4],
    [0.35, 0.4],
    [0, -0.25],
  ]) {
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.3, 12), holeMat);
    hole.position.set(hx, hy, radius * 0.94);
    hole.rotation.x = Math.PI / 2;
    g.add(hole);
  }
  g.add(ball);
  return g;
}

export function createDustDevil(): THREE.Group {
  const root = new THREE.Group();
  const sandMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.9,
    transparent: true,
    opacity: 0.62,
  });
  for (let i = 0; i < 9; i++) {
    const r = 1.0 + i * 0.48;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.26 + i * 0.03, 8, 18), sandMat);
    ring.rotation.x = Math.PI / 2 + (i % 2 === 0 ? 0.12 : -0.12);
    ring.position.y = 0.5 + i * 1.15;
    root.add(ring);
  }
  return root;
}

export interface UfoRig {
  root: THREE.Group;
  beam: THREE.Mesh;
  clawGroup: THREE.Group;
  prongs: THREE.Group[];
}

export function createUfoSaucer(): UfoRig {
  const root = new THREE.Group();
  const chrome = stdMat('ufo_chrome', 0xcbd5e1, 0.2, 0.85);
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.7,
    transparent: true,
    opacity: 0.78,
    roughness: 0.1,
  });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.4, 0.85, 24), chrome);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.32, 10, 28), chrome);
  rim.rotation.x = Math.PI / 2;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2.1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    domeMat
  );
  dome.position.y = 0.35;

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 10, 10),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x22d3ee : 0xf43f5e })
    );
    bulb.position.set(Math.cos(a) * 4.15, 0, Math.sin(a) * 4.15);
    root.add(bulb);
  }

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.2, 3.6, 11.0, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.position.y = -5.8;

  const clawGroup = new THREE.Group();
  const cable = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 6.0, 8),
    stdMat('ufo_cable', 0x334155, 0.5, 0.6)
  );
  cable.position.y = 3.0;
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), chrome);
  clawGroup.add(cable, hub);

  const prongs: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Group();
    p.rotation.y = (i / 3) * Math.PI * 2;
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.5, 8), chrome);
    upper.position.set(0.55, -0.55, 0);
    upper.rotation.z = 0.55;
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 1.4, 8), chrome);
    lower.position.set(0.85, -1.65, 0);
    lower.rotation.z = -0.35;
    p.add(upper, lower);
    clawGroup.add(p);
    prongs.push(p);
  }
  clawGroup.position.y = -6.0;

  root.add(disc, rim, dome, beam, clawGroup);
  return { root, beam, clawGroup, prongs };
}

export function createGolfTeeAndClub(): { tee: THREE.Group; clubPivot: THREE.Group } {
  const tee = new THREE.Group();
  const whiteMat = stdMat('golf_white', 0xf8fafc, 0.3, 0.1);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.22, 2.2, 14), whiteMat);
  stem.position.y = 1.1;
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 0.45, 0.55, 18), whiteMat);
  cup.position.y = 2.3;
  tee.add(stem, cup);

  const clubPivot = new THREE.Group();
  const chrome = stdMat('golf_chrome', 0xe2e8f0, 0.15, 0.9);
  const headMat = stdMat('golf_head', 0x1e293b, 0.2, 0.85);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 15.0, 12), chrome);
  shaft.position.y = -7.5;
  const driverHead = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.7, 3.2), headMat);
  driverHead.position.set(0.6, -15.0, 0.6);
  const face = new THREE.Mesh(
    new THREE.BoxGeometry(2.44, 1.5, 0.18),
    stdMat('golf_face', 0xfacc15, 0.3, 0.7)
  );
  face.position.set(0.6, -15.0, 2.22);
  clubPivot.add(shaft, driverHead, face);
  return { tee, clubPivot };
}

export function createAirbagCluster(): { pebble: THREE.Mesh; bagsGroup: THREE.Group; bags: THREE.Mesh[] } {
  const pebble = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.24, 0),
    stdMat('pebble_gray', 0x78716c, 0.9, 0.05)
  );
  const bagsGroup = new THREE.Group();
  const bags: THREE.Mesh[] = [];
  const colors = [0xffffff, 0xfecdd3, 0xbfdbfe, 0xfef08a, 0xffffff];
  const offsets: [number, number, number][] = [
    [0, 1.6, 0],
    [-1.2, 1.3, 0.5],
    [1.2, 1.3, 0.5],
    [-0.9, 1.4, -0.8],
    [0.9, 1.4, -0.8],
  ];
  offsets.forEach(([ox, oy, oz], idx) => {
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(1.35, 16, 14),
      new THREE.MeshStandardMaterial({ color: colors[idx], roughness: 0.45, metalness: 0.02 })
    );
    b.position.set(ox, oy, oz);
    bagsGroup.add(b);
    bags.push(b);
  });
  return { pebble, bagsGroup, bags };
}

export function createTrapdoorAndSpring(): {
  root: THREE.Group;
  hatchL: THREE.Mesh;
  hatchR: THREE.Mesh;
  springGroup: THREE.Group;
} {
  const root = new THREE.Group();
  const frameMat = stdMat('trap_frame', 0x334155, 0.5, 0.6);
  const redMat = stdMat('spring_red', 0xef4444, 0.3, 0.45);

  const hatchL = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 4.4), frameMat);
  hatchL.position.set(-1.1, 0.06, 0);
  const hatchR = hatchL.clone();
  hatchR.position.x = 1.1;

  const springGroup = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.22, 10, 22), redMat);
    coil.rotation.x = Math.PI / 2 + 0.1;
    coil.position.y = i * 0.48;
    springGroup.add(coil);
  }
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 1.9, 0.32, 20),
    stdMat('spring_pad', 0xfacc15, 0.35, 0.2)
  );
  pad.position.y = 3.45;
  springGroup.add(pad);
  springGroup.scale.y = 0.05;

  root.add(hatchL, hatchR, springGroup);
  return { root, hatchL, hatchR, springGroup };
}

export function createGiantCrocodile(): {
  root: THREE.Group;
  upperJaw: THREE.Group;
  eyelids: THREE.Mesh[];
} {
  const root = new THREE.Group();
  const scaleMat = stdMat('croc_green', 0x15803d, 0.65, 0.08);
  const bellyMat = stdMat('croc_belly', 0xa3e635, 0.75, 0.02);
  const toothMat = stdMat('croc_tooth', 0xfefce8, 0.3, 0.05);
  const eyeMat = stdMat('croc_eye', 0xfacc15, 0.2, 0.1, 0xeab308, 0.8);

  const back = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.8, 15.0), scaleMat);
  back.position.y = -0.8;
  for (let r = -6; r <= 6; r += 2.0) {
    for (const sx of [-2.6, 0, 2.6]) {
      const scute = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.85, 4), bellyMat);
      scute.position.set(sx, 0.35, r);
      scute.rotation.y = Math.PI / 4;
      root.add(scute);
    }
  }

  const upperJaw = new THREE.Group();
  upperJaw.position.set(0, 0.1, 7.2);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.1, 6.8), scaleMat);
  snout.position.set(0, 0.3, 3.2);
  upperJaw.add(snout);
  for (let z = 0.8; z <= 6.0; z += 1.3) {
    for (const sx of [-3.3, 3.3]) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 6), toothMat);
      tooth.rotation.x = Math.PI;
      tooth.position.set(sx, -0.45, z);
      upperJaw.add(tooth);
    }
  }

  const eyelids: THREE.Mesh[] = [];
  for (const sx of [-2.4, 2.4]) {
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), scaleMat);
    mound.position.set(sx, 0.9, 0.8);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 10), eyeMat);
    eye.position.set(sx, 1.0, 1.1);
    const slit = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.95, 0.2),
      stdMat('croc_slit', 0x09090b, 0.2, 0.1)
    );
    slit.position.set(sx, 1.05, 1.72);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 8), scaleMat);
    lid.position.copy(eye.position);
    eyelids.push(lid);
    upperJaw.add(mound, eye, slit, lid);
  }

  root.add(back, upperJaw);
  return { root, upperJaw, eyelids };
}

export function createDominoChainProps(): {
  sign: THREE.Group;
  barrel: THREE.Mesh;
  tire: THREE.Mesh;
  createMonolith: (index: number) => { group: THREE.Group; height: number; thickness: number };
} {
  const sign = new THREE.Group();
  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 2.6, 8),
    stdMat('sign_post', 0x94a3b8, 0.4, 0.7)
  );
  post.position.y = 1.3;
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.1, 0.1),
    stdMat('sign_yel', 0xfacc15, 0.35, 0.2)
  );
  board.position.y = 2.4;
  board.rotation.z = Math.PI / 4;
  sign.add(post, board);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 1.5, 14),
    stdMat('dom_barrel', 0xef4444, 0.4, 0.35)
  );
  const tire = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.42, 12, 20),
    stdMat('dom_tire', 0x1e2024, 0.85, 0.1)
  );
  tire.rotation.y = Math.PI / 2;

  const createMonolith = (index: number) => {
    const height = 2.6 + index * 1.15;
    const width = 1.8 + index * 0.55;
    const thickness = 0.5 + index * 0.14;
    const group = new THREE.Group();
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, thickness),
      stdMat('dom_stone', 0x64748b, 0.75, 0.15)
    );
    slab.position.y = height * 0.5;
    const pip = new THREE.Mesh(
      new THREE.SphereGeometry(0.22 + index * 0.05, 10, 10),
      stdMat('dom_pip', 0xfef08a, 0.3, 0.2, 0xfacc15, 0.6)
    );
    pip.position.set(0, height * 0.68, thickness * 0.52);
    group.add(slab, pip);
    return { group, height, thickness };
  };

  return { sign, barrel, tire, createMonolith };
}

export function createCurlingSweeper(jerseyHex: number): { root: THREE.Group; broom: THREE.Group } {
  const root = new THREE.Group();
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.36, 0.95, 10),
    new THREE.MeshStandardMaterial({ color: jerseyHex, roughness: 0.5 })
  );
  torso.position.y = 0.95;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 10),
    stdMat('sw_skin', 0xfde68a, 0.6, 0.0)
  );
  head.position.y = 1.65;
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.29, 0.29, 0.1, 12),
    stdMat('sw_band', 0xef4444, 0.5, 0.1)
  );
  band.position.y = 1.72;

  const broom = new THREE.Group();
  broom.position.set(0, 1.1, 0.3);
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.65, 8),
    stdMat('sw_stick', 0xf8fafc, 0.3, 0.5)
  );
  stick.rotation.x = 0.55;
  stick.position.set(0, -0.45, 0.45);
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.12, 0.24),
    stdMat('sw_pad', 0xfacc15, 0.4, 0.1)
  );
  pad.position.set(0, -1.06, 0.9);
  broom.add(stick, pad);

  root.add(torso, head, band, broom);
  return { root, broom };
}

export function createCheeringFan(colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.34, 0.9, 10),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.5 })
  );
  body.position.y = 0.65;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 10, 10),
    stdMat('fan_skin', 0xfde68a, 0.6, 0.0)
  );
  head.position.y = 1.32;
  const pomMat = stdMat('fan_pom', 0xfacc15, 0.4, 0.1, 0xf59e0b, 0.3);
  const pomL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), pomMat);
  pomL.position.set(-0.42, 1.48, 0.15);
  const pomR = pomL.clone();
  pomR.position.x = 0.42;
  g.add(body, head, pomL, pomR);
  return g;
}

export function createTumbleweed(): THREE.Group {
  const g = new THREE.Group();
  const twigMat = stdMat('tumble_tan', 0xb45309, 0.9, 0.0);
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.04, 6, 12), twigMat);
    ring.rotation.set(i * 0.8, i * 1.1, i * 0.5);
    g.add(ring);
  }
  return g;
}

export function createBananaScooterHydrant(): {
  banana: THREE.Group;
  scooter: THREE.Group;
  hydrant: THREE.Group;
  waterJet: THREE.Mesh;
} {
  const banana = new THREE.Group();
  const yel = stdMat('ban_yel', 0xfacc15, 0.35, 0.05);
  for (let i = 0; i < 3; i++) {
    const peel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.07, 8, 12, Math.PI * 0.8), yel);
    peel.rotation.y = (i / 3) * Math.PI * 2;
    peel.rotation.x = 0.9;
    peel.position.y = 0.12;
    banana.add(peel);
  }

  const scooter = new THREE.Group();
  const red = stdMat('scoot_red', 0xef4444, 0.35, 0.25);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 1.55), red);
  deck.position.y = 0.35;
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.85, 0.2), red);
  shield.position.set(0, 0.72, 0.62);
  const pizzaBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.28, 0.68),
    stdMat('pizza_box', 0xfef3c7, 0.7, 0.0)
  );
  pizzaBox.position.set(0, 0.72, -0.55);
  addWheel(scooter, 0, 0.26, 0.62, 0.26, 0.16);
  addWheel(scooter, 0, 0.26, -0.62, 0.26, 0.16);
  scooter.add(deck, shield, pizzaBox);

  const hydrant = new THREE.Group();
  const hBody = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.95, 12), red);
  hBody.position.y = 0.48;
  const hCap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), red);
  hCap.position.y = 0.96;
  const hNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.78, 10), red);
  hNozzle.rotation.z = Math.PI / 2;
  hNozzle.position.y = 0.66;
  hydrant.add(hBody, hCap, hNozzle);

  const waterJet = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.85, 1.0, 14),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.82,
    })
  );
  waterJet.visible = false;

  return { banana, scooter, hydrant, waterJet };
}

export function createSelfieTourist(): { root: THREE.Group; flashQuad: THREE.Mesh } {
  const root = new THREE.Group();
  const shirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.35, 0.95, 10),
    stdMat('tour_shirt', 0xf97316, 0.5, 0.05)
  );
  shirt.position.y = 0.85;
  const pack = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.58, 0.32),
    stdMat('tour_pack', 0x2563eb, 0.6, 0.1)
  );
  pack.position.set(0, 0.9, -0.3);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 10),
    stdMat('tour_skin', 0xfde68a, 0.6, 0.0)
  );
  head.position.y = 1.55;
  const hat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 0.08, 14),
    stdMat('tour_hat', 0xfef08a, 0.7, 0.0)
  );
  hat.position.y = 1.78;
  const arm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.95, 8),
    stdMat('tour_stick', 0xe2e8f0, 0.3, 0.8)
  );
  arm.rotation.x = Math.PI / 3;
  arm.position.set(0.25, 1.52, 0.55);
  const cam = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.18, 0.1),
    stdMat('tour_cam', 0x18181b, 0.3, 0.5)
  );
  cam.position.set(0.25, 1.78, 0.98);

  const flashQuad = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })
  );
  flashQuad.position.copy(cam.position);

  root.add(shirt, pack, head, hat, arm, cam, flashQuad);
  return { root, flashQuad };
}

export function createCliffCrackLines(): THREE.Group {
  const g = new THREE.Group();
  const crackMat = new THREE.MeshBasicMaterial({ color: 0xff6b00 });
  const segs: [number, number, number, number][] = [
    [-3.4, 0.15, 2.2, 0.22],
    [-1.4, -0.25, 2.1, -0.18],
    [0.6, 0.18, 2.1, 0.24],
    [2.7, -0.15, 2.2, -0.16],
  ];
  for (const [x, z, len, rot] of segs) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.18), crackMat);
    bar.position.set(x, 0.04, z);
    bar.rotation.y = rot;
    g.add(bar);
  }
  return g;
}

export function createBlueButterfly(): {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
} {
  const root = new THREE.Group();
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.95,
    side: THREE.DoubleSide,
    roughness: 0.2,
  });
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.02, 0.32, 8),
    stdMat('bf_body', 0x0f172a, 0.5, 0.2)
  );
  body.rotation.x = Math.PI / 2;

  const makeWing = (side: number): THREE.Group => {
    const p = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.CircleGeometry(0.24, 12), wingMat);
    upper.rotation.x = -Math.PI / 2;
    upper.position.set(side * 0.2, 0, 0.06);
    const lower = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), wingMat);
    lower.rotation.x = -Math.PI / 2;
    lower.position.set(side * 0.15, 0, -0.14);
    p.add(upper, lower);
    return p;
  };
  const leftWing = makeWing(-1);
  const rightWing = makeWing(1);
  root.add(body, leftWing, rightWing);
  return { root, leftWing, rightWing };
}

export function createStartSpringBumper(): { root: THREE.Group; coils: THREE.Group } {
  const root = new THREE.Group();
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(8.2, 2.6, 0.8),
    stdMat('sb_wall', 0x334155, 0.6, 0.5)
  );
  wall.position.set(0, 1.3, -1.2);

  const coils = new THREE.Group();
  const redMat = stdMat('sb_red', 0xef4444, 0.3, 0.45);
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.2, 10, 20), redMat);
    c.position.z = i * 0.42;
    coils.add(c);
  }
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 2.2, 0.38),
    stdMat('sb_pad', 0xfacc15, 0.35, 0.25)
  );
  pad.position.z = 2.6;
  coils.add(pad);
  coils.position.set(0, 1.25, -0.7);
  root.add(wall, coils);
  return { root, coils };
}

export function createAngryBoulder(): THREE.Group {
  const g = new THREE.Group();
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(3.1, 1),
    stdMat('boulder_rock', 0x78716c, 0.88, 0.08)
  );
  addGooglyEye(g, -1.05, 0.55, 2.65, 0.58);
  addGooglyEye(g, 1.05, 0.55, 2.65, 0.58);
  const browMat = stdMat('boulder_brow', 0x18181b, 0.6, 0.1);
  const browL = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.36, 0.45), browMat);
  browL.position.set(-1.05, 1.35, 2.85);
  browL.rotation.z = -0.42;
  const browR = browL.clone();
  browR.position.x = 1.05;
  browR.rotation.z = 0.42;
  g.add(rock, browL, browR);
  return g;
}

export function createSlotMachineAndCoin(): {
  machine: THREE.Group;
  reels: THREE.Mesh[];
  makeCoin: () => THREE.Mesh;
} {
  const machine = new THREE.Group();
  const red = stdMat('slot_red', 0xdc2626, 0.3, 0.35);
  const gold = stdMat('slot_gold', 0xfacc15, 0.22, 0.85, 0xf59e0b, 0.35);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6.2, 2.6), red);
  cab.position.y = 3.1;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.55, 2.8), gold);
  trim.position.y = 6.35;
  const windowBack = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 1.9, 0.2),
    stdMat('slot_win', 0xfefce8, 0.3, 0.05, 0xfef08a, 0.5)
  );
  windowBack.position.set(0, 3.8, 1.32);

  const reels: THREE.Mesh[] = [];
  for (let i = -1; i <= 1; i++) {
    const r = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.68, 1.0, 16),
      stdMat('slot_seven', 0xef4444, 0.25, 0.2, 0xff2222, 0.7)
    );
    r.rotation.z = Math.PI / 2;
    r.position.set(i * 1.18, 3.8, 1.15);
    machine.add(r);
    reels.push(r);
  }
  const leverArm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 8), gold);
  leverArm.position.set(2.65, 3.8, 0.4);
  leverArm.rotation.x = 0.35;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), red);
  knob.position.set(2.65, 4.9, 0.8);

  machine.add(cab, trim, windowBack, leverArm, knob);

  const coinGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.2, 16);
  const makeCoin = (): THREE.Mesh => {
    const c = new THREE.Mesh(coinGeo, gold);
    c.rotation.x = Math.PI / 2;
    return c;
  };
  return { machine, reels, makeCoin };
}

export function createReliefBubble(): { root: THREE.Group; puffs: THREE.Mesh[] } {
  const root = new THREE.Group();
  const puffMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x7dd3fc,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.85,
    roughness: 0.3,
  });
  const puffs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.16 + i * 0.08, 12, 10), puffMat);
    m.position.set(0.25 + i * 0.22, 1.55 + i * 0.34, 0);
    root.add(m);
    puffs.push(m);
  }
  return { root, puffs };
}

