import * as THREE from 'three';
import { createSeededRandom } from '../utils/random';

export type DistanceSignId =
  | '10m'
  | '20m'
  | '30m'
  | '40m'
  | '50m'
  | '60m'
  | '70m'
  | '80m'
  | '90m'
  | 'DANGER! CLIFF 100m';

export const DISTANCE_SIGN_IDS: readonly DistanceSignId[] = [
  '10m',
  '20m',
  '30m',
  '40m',
  '50m',
  '60m',
  '70m',
  '80m',
  '90m',
  'DANGER! CLIFF 100m',
] as const;

export function getDistanceSignAtlasUvRect(id: DistanceSignId): {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
} {
  const idx = Math.max(0, DISTANCE_SIGN_IDS.indexOf(id));
  const cols = 2;
  const rows = 5;
  const col = idx % cols;
  const row = Math.floor(idx / cols);
  // Canvas row 0 is at top -> UV v = 1.0 in Three.js flipY=true textures
  const u0 = col / cols;
  const u1 = (col + 1) / cols;
  const v1 = 1 - row / rows;
  const v0 = 1 - (row + 1) / rows;
  return { u0, v0, u1, v1 };
}

/**
 * Loads the 3 stylized environment textures (`canyon_rock.jpg`, `desert_ground.jpg`,
 * `canyon_horizon.jpg`) with instant procedural Canvas fallbacks so meshes NEVER render
 * black while images decode, plus crisp procedural CanvasTextures for highway markings,
 * cliff hazard zones, scrolling conveyor chevrons, ice, decals, sign atlas, and Miracle Mesa art.
 */
export class ProceduralTextures {
  public readonly canyonRock: THREE.Texture;
  public readonly canyonRockCliff: THREE.Texture;
  public readonly desertGround: THREE.Texture;
  public readonly canyonHorizon: THREE.Texture;

  public readonly highwayAsphalt: THREE.CanvasTexture;
  public readonly highwayCliffZone: THREE.CanvasTexture;
  public readonly startCheckered: THREE.CanvasTexture;
  public readonly conveyorChevron: THREE.CanvasTexture;
  public readonly iceSurface: THREE.CanvasTexture;
  public readonly carNumberDecal: THREE.CanvasTexture;
  public readonly gantryBanner: THREE.CanvasTexture;
  public readonly miracleLandingPad: THREE.CanvasTexture;
  public readonly miracleBanner: THREE.CanvasTexture;
  public readonly distanceSignAtlas: THREE.CanvasTexture;

  private readonly readyPromise: Promise<void>;
  private readonly allTextures: THREE.Texture[] = [];

  constructor(maxAnisotropy = 8) {
    const aniso = Math.max(1, Math.min(8, maxAnisotropy));

    // 1. External textures initialized immediately with rich stylized fallbacks
    const rockFallback = this.buildFallbackCanyonRockCanvas();
    this.canyonRock = this.createUpgradableTexture(rockFallback, aniso, true, 4, 4);
    this.canyonRockCliff = this.createUpgradableTexture(rockFallback, aniso, true, 1, 1);

    const groundFallback = this.buildFallbackDesertGroundCanvas();
    this.desertGround = this.createUpgradableTexture(groundFallback, aniso, true, 18, 18);

    const horizonFallback = this.buildFallbackHorizonCanvas();
    this.canyonHorizon = this.createUpgradableTexture(horizonFallback, aniso, false, 1, 1);

    // Kick off non-blocking upgrades from ./assets/textures/*.jpg
    this.readyPromise = Promise.all([
      this.upgradeFromUrl('./assets/textures/canyon_rock.jpg', [
        this.canyonRock,
        this.canyonRockCliff,
      ]),
      this.upgradeFromUrl('./assets/textures/desert_ground.jpg', [this.desertGround]),
      this.upgradeFromUrl('./assets/textures/canyon_horizon.jpg', [this.canyonHorizon]),
    ]).then(() => undefined);

    // 2. Crisp procedural CanvasTextures
    this.highwayAsphalt = this.buildHighwayAsphaltTexture(aniso);
    this.highwayCliffZone = this.buildHighwayCliffZoneTexture(aniso);
    this.startCheckered = this.buildStartCheckeredTexture(aniso);
    this.conveyorChevron = this.buildConveyorChevronTexture(aniso);
    this.iceSurface = this.buildIceSurfaceTexture(aniso);
    this.carNumberDecal = this.buildCarNumberDecalTexture(aniso);
    this.gantryBanner = this.buildGantryBannerTexture(aniso);
    this.miracleLandingPad = this.buildMiracleLandingPadTexture(aniso);
    this.miracleBanner = this.buildMiracleBannerTexture(aniso);
    this.distanceSignAtlas = this.buildDistanceSignAtlasTexture(aniso);
  }

  /** Resolves once external JPG textures have finished loading (or gracefully fallen back). */
  public whenReady(): Promise<void> {
    return this.readyPromise;
  }

  public dispose(): void {
    for (const tex of this.allTextures) {
      tex.dispose();
    }
    this.allTextures.length = 0;
  }

  private createUpgradableTexture(
    fallbackCanvas: HTMLCanvasElement,
    anisotropy: number,
    repeat: boolean,
    repeatX: number,
    repeatY: number
  ): THREE.Texture {
    const tex = new THREE.Texture(fallbackCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    } else {
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    tex.needsUpdate = true;
    this.allTextures.push(tex);
    return tex;
  }

  private upgradeFromUrl(url: string, targets: THREE.Texture[]): Promise<void> {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const loader = new THREE.ImageLoader();
      loader.load(
        url,
        (image) => {
          for (const tex of targets) {
            tex.image = image;
            tex.needsUpdate = true;
          }
          resolve();
        },
        undefined,
        () => {
          // Keep stylized procedural canvas fallback seamlessly if offline or missing
          resolve();
        }
      );
    });
  }

  private registerCanvasTexture(
    canvas: HTMLCanvasElement,
    anisotropy: number,
    wrapS: THREE.Wrapping = THREE.ClampToEdgeWrapping,
    wrapT: THREE.Wrapping = THREE.ClampToEdgeWrapping
  ): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.wrapS = wrapS;
    tex.wrapT = wrapT;
    tex.needsUpdate = true;
    this.allTextures.push(tex);
    return tex;
  }

  private createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable');
    }
    return [canvas, ctx];
  }

  private buildFallbackCanyonRockCanvas(): HTMLCanvasElement {
    const [canvas, ctx] = this.createCanvas(512, 512);
    const rng = createSeededRandom(101);

    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#D96B38');
    grad.addColorStop(0.28, '#B84A27');
    grad.addColorStop(0.52, '#E58A4B');
    grad.addColorStop(0.76, '#A63E22');
    grad.addColorStop(1.0, '#D96B38');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Horizontal sandstone strata bands
    const bandPalette = ['#F2A663', '#C9562B', '#9E381D', '#E07C42', '#B54726'];
    let y = 0;
    while (y < 512) {
      const h = 16 + Math.floor(rng() * 32);
      ctx.fillStyle = bandPalette[Math.floor(rng() * bandPalette.length)];
      ctx.globalAlpha = 0.45;
      ctx.fillRect(0, y, 512, h);
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = '#5C1E0E';
      ctx.fillRect(0, y + h - 2, 512, 2);
      y += h;
    }
    ctx.globalAlpha = 1.0;

    // Vertical rock fractures
    ctx.strokeStyle = '#5A1E0F';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 26; i++) {
      let cx = rng() * 512;
      let cy = rng() * 512;
      const len = 35 + rng() * 85;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 4; s++) {
        cx += (rng() - 0.5) * 18;
        cy += len * 0.25;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
    return canvas;
  }

  private buildFallbackDesertGroundCanvas(): HTMLCanvasElement {
    const [canvas, ctx] = this.createCanvas(512, 512);
    const rng = createSeededRandom(202);

    ctx.fillStyle = '#D47A42';
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 220; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const r = 6 + rng() * 28;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(232, 152, 90, 0.22)' : 'rgba(168, 82, 38, 0.2)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Stylized pebbles
    for (let i = 0; i < 160; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const rx = 2 + rng() * 5;
      const ry = 1.5 + rng() * 4;
      ctx.fillStyle = rng() > 0.4 ? '#F3B372' : '#8F3D1E';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  }

  private buildFallbackHorizonCanvas(): HTMLCanvasElement {
    const [canvas, ctx] = this.createCanvas(1024, 512);
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 320);
    skyGrad.addColorStop(0, '#22A7F0');
    skyGrad.addColorStop(0.7, '#7AD7F7');
    skyGrad.addColorStop(1, '#FED7AA');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, 1024, 330);

    const groundGrad = ctx.createLinearGradient(0, 320, 0, 512);
    groundGrad.addColorStop(0, '#E38B52');
    groundGrad.addColorStop(1, '#B85428');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, 320, 1024, 192);

    // Softly hazed distant stratified canyon ridges (blends seamlessly with 3D mesas)
    const ridges = [
      [20, 225, 190, 105],
      [240, 255, 150, 75],
      [430, 268, 165, 62],
      [645, 248, 175, 82],
      [840, 215, 185, 115],
    ];
    for (const [mx, my, mw, mh] of ridges) {
      const mGrad = ctx.createLinearGradient(0, my, 0, my + mh);
      mGrad.addColorStop(0.0, '#E69F70');
      mGrad.addColorStop(0.32, '#CF764A');
      mGrad.addColorStop(0.65, '#DE8F60');
      mGrad.addColorStop(1.0, '#E8A87A');
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.moveTo(mx - 34, my + mh);
      ctx.lineTo(mx - 6, my + mh * 0.35);
      ctx.lineTo(mx + 12, my);
      ctx.lineTo(mx + mw - 14, my);
      ctx.lineTo(mx + mw + 8, my + mh * 0.38);
      ctx.lineTo(mx + mw + 36, my + mh);
      ctx.closePath();
      ctx.fill();

      // Subtle horizontal strata bands
      ctx.fillStyle = 'rgba(255, 224, 188, 0.22)';
      ctx.fillRect(mx + 4, my + mh * 0.22, mw - 8, 5);
      ctx.fillStyle = 'rgba(138, 56, 28, 0.2)';
      ctx.fillRect(mx - 8, my + mh * 0.55, mw + 16, 7);
    }
    return canvas;
  }

  private buildHighwayAsphaltTexture(anisotropy: number): THREE.CanvasTexture {
    const [canvas, ctx] = this.createCanvas(512, 1024);
    const rng = createSeededRandom(303);

    // Base sun-baked charcoal asphalt
    ctx.fillStyle = '#2F3238';
    ctx.fillRect(0, 0, 512, 1024);

    // Subtle aggregate grain
    for (let i = 0; i < 4200; i++) {
      const x = rng() * 512;
      const y = rng() * 1024;
      const shade = rng() > 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(10,12,16,0.14)';
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, 2, 2);
    }

    // Subtle polished dual-lane tire tracks
    const trackCenters = [122, 194, 318, 390];
    for (const tx of trackCenters) {
      const trackGrad = ctx.createLinearGradient(tx - 24, 0, tx + 24, 0);
      trackGrad.addColorStop(0, 'rgba(18,20,24,0)');
      trackGrad.addColorStop(0.5, 'rgba(18,20,24,0.22)');
      trackGrad.addColorStop(1, 'rgba(18,20,24,0)');
      ctx.fillStyle = trackGrad;
      ctx.fillRect(tx - 24, 0, 48, 1024);
    }

    // Sandy shoulder dust edge bleed
    const leftEdge = ctx.createLinearGradient(0, 0, 32, 0);
    leftEdge.addColorStop(0, 'rgba(212, 122, 66, 0.72)');
    leftEdge.addColorStop(1, 'rgba(212, 122, 66, 0)');
    ctx.fillStyle = leftEdge;
    ctx.fillRect(0, 0, 32, 1024);

    const rightEdge = ctx.createLinearGradient(480, 0, 512, 0);
    rightEdge.addColorStop(0, 'rgba(212, 122, 66, 0)');
    rightEdge.addColorStop(1, 'rgba(212, 122, 66, 0.72)');
    ctx.fillStyle = rightEdge;
    ctx.fillRect(480, 0, 32, 1024);

    // Crisp solid white shoulder lines
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(36, 0, 11, 1024);
    ctx.fillRect(465, 0, 11, 1024);

    // Crisp highway dashed yellow center line (4 dashes per tile)
    ctx.fillStyle = '#FACC15';
    const dashCount = 4;
    const period = 1024 / dashCount;
    for (let i = 0; i < dashCount; i++) {
      const dy = i * period + 36;
      ctx.fillRect(249, dy, 14, period * 0.56);
    }

    const tex = this.registerCanvasTexture(
      canvas,
      anisotropy,
      THREE.ClampToEdgeWrapping,
      THREE.RepeatWrapping
    );
    return tex;
  }

  private buildHighwayCliffZoneTexture(anisotropy: number): THREE.CanvasTexture {
    // Mapped onto z = 90m .. 100m (v = 0 at z = 100m or v = 1 at z = 100m depending on PlaneGeometry UV)
    // Standard PlaneGeometry(W, L) rotated -PI/2 around X has:
    //   local +Y -> world -Z, so v=1 is z_min (90m) and v=0 is z_max (100m)!
    //   In Canvas2D, y=0 is top (v=1 = 90m) and y=height is bottom (v=0 = 100m cliff edge)!
    const [canvas, ctx] = this.createCanvas(512, 512);
    const rng = createSeededRandom(404);

    ctx.fillStyle = '#2F3238';
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(10,12,16,0.14)';
      ctx.fillRect(rng() * 512, rng() * 512, 2, 2);
    }

    // White shoulder lines
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(36, 0, 11, 470);
    ctx.fillRect(465, 0, 11, 470);

    // Double solid yellow center line for no-passing danger zone
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(243, 0, 9, 468);
    ctx.fillRect(260, 0, 9, 468);

    // Red/yellow hazard stripes on outer edges
    for (let y = 0; y < 512; y += 32) {
      ctx.fillStyle = (y / 32) % 2 === 0 ? '#EF4444' : '#FACC15';
      ctx.fillRect(8, y, 22, 32);
      ctx.fillRect(482, y, 22, 32);
    }

    // Bold cliff-brink yellow/black hazard bar right at z = 100m (bottom of canvas, y = 468..512)
    ctx.fillStyle = '#18181B';
    ctx.fillRect(0, 468, 512, 44);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 468, 512, 44);
    ctx.clip();
    ctx.fillStyle = '#FACC15';
    for (let x = -64; x < 576; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 468);
      ctx.lineTo(x + 24, 468);
      ctx.lineTo(x + 4, 512);
      ctx.lineTo(x - 20, 512);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Road stencil "CLIFF 100m" readable from approaching chase camera (+Z is downward in canvas)
    ctx.save();
    ctx.translate(256, 235);
    ctx.rotate(Math.PI); // Flip so approaching driver looking +Z reads upright!
    ctx.fillStyle = 'rgba(254, 240, 138, 0.86)';
    ctx.font = '900 54px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DANGER 100m', 0, -34);
    ctx.fillStyle = 'rgba(248, 113, 113, 0.9)';
    ctx.font = '900 40px Impact, "Arial Black", sans-serif';
    ctx.fillText('▼ CLIFF EDGE ▼', 0, 28);
    ctx.restore();

    return this.registerCanvasTexture(canvas, anisotropy);
  }

  private buildStartCheckeredTexture(anisotropy: number): THREE.CanvasTexture {
    const [canvas, ctx] = this.createCanvas(512, 128);
    const cols = 16;
    const rows = 4;
    const cw = 512 / cols;
    const ch = 128 / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#F8FAFC' : '#18181B';
        ctx.fillRect(c * cw, r * ch, cw, ch);
      }
    }
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(0, 0, 512, 8);
    ctx.fillRect(0, 120, 512, 8);
    return this.registerCanvasTexture(canvas, anisotropy);
  }

  private buildConveyorChevronTexture(anisotropy: number): THREE.CanvasTexture {
    const [canvas, ctx] = this.createCanvas(512, 512);
    ctx.fillStyle = '#18181B';
    ctx.fillRect(0, 0, 512, 512);

    // Metallic industrial side tracks
    ctx.fillStyle = '#52525B';
    ctx.fillRect(0, 0, 38, 512);
    ctx.fillRect(474, 0, 38, 512);
    ctx.fillStyle = '#A1A1AA';
    for (let y = 8; y < 512; y += 32) {
      ctx.fillRect(8, y, 22, 12);
      ctx.fillRect(482, y, 22, 12);
    }

    // Bold high-vis yellow chevrons pointing toward +Z (bottom of canvas)
    ctx.fillStyle = '#FACC15';
    const spacing = 128;
    for (let y = -128; y < 640; y += spacing) {
      ctx.beginPath();
      ctx.moveTo(48, y);
      ctx.lineTo(256, y + 78);
      ctx.lineTo(464, y);
      ctx.lineTo(464, y + 52);
      ctx.lineTo(256, y + 130);
      ctx.lineTo(48, y + 52);
      ctx.closePath();
      ctx.fill();
    }

    return this.registerCanvasTexture(
      canvas,
      anisotropy,
      THREE.ClampToEdgeWrapping,
      THREE.RepeatWrapping
    );
  }

  private buildIceSurfaceTexture(anisotropy: number): THREE.CanvasTexture {
    const [canvas, ctx] = this.createCanvas(512, 512);
    const rng = createSeededRandom(505);

    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#A5F3FC');
    grad.addColorStop(0.5, '#67E8F9');
    grad.addColorStop(1, '#CFFAFE');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Curling sheet rings hint + frost fractures
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 36; i++) {
      let x = rng() * 512;
      let y = rng() * 512;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 3; s++) {
        x += (rng() - 0.5) * 90;
        y += (rng() - 0.5) * 90;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Glossy diagonal sheen bands
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0, 120);
    ctx.lineTo(512, 40);
    ctx.lineTo(512, 110);
    ctx.lineTo(0, 190);
    ctx.closePath();
    ctx.fill();

    return this.registerCanvasTexture(
      canvas,
      anisotropy,
      THREE.RepeatWrapping,
      THREE.RepeatWrapping
    );
  }

  private buildCarNumberDecalTexture(anisotropy: number): THREE.CanvasTexture {
    const [canvas, ctx] = this.createCanvas(256, 256);
    ctx.clearRect(0, 0, 256, 256);

    // Cream racing roundel with crisp black & gold border
    ctx.beginPath();
    ctx.arc(128, 128, 114, 0, Math.PI * 2);
    ctx.fillStyle = '#FFF8E7';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#18181B';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(128, 128, 100, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#EF233C';
    ctx.stroke();

    ctx.fillStyle = '#18181B';
    ctx.font = 'italic 900 118px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('77', 124, 136);

    ctx.fillStyle = '#EF233C';
    ctx.font = '800 20px "Arial Black", sans-serif';
    ctx.fillText('STUNT', 128, 54);

    return this.registerCanvasTexture(canvas, anisotropy);
  }

  private buildGantryBannerTexture(anisotropy: number): THREE.CanvasTexture {
    const [canvas, ctx] = this.createCanvas(1024, 192);

    ctx.fillStyle = '#18181B';
    ctx.fillRect(0, 0, 1024, 192);

    // Top & bottom yellow racing trim
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(0, 0, 1024, 14);
    ctx.fillRect(0, 178, 1024, 14);

    // Left & right checkered blocks
    const sq = 24;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 5; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#FFFFFF' : '#18181B';
        ctx.fillRect(16 + c * sq, 24 + r * sq, sq, sq);
        ctx.fillRect(1024 - 16 - (c + 1) * sq, 24 + r * sq, sq, sq);
      }
    }

    ctx.fillStyle = '#EF233C';
    ctx.fillRect(156, 24, 712, 144);
    ctx.strokeStyle = '#FFF8E7';
    ctx.lineWidth = 5;
    ctx.strokeRect(162, 30, 700, 132);

    ctx.fillStyle = '#FFF8E7';
    ctx.font = '900 64px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CLIFF EDGE 100m', 512, 82);

    ctx.fillStyle = '#FACC15';
    ctx.font = '900 30px "Arial Black", sans-serif';
    ctx.fillText('★  CHICKEN RACE START  ★', 512, 138);

    return this.registerCanvasTexture(canvas, anisotropy);
  }

  private buildMiracleLandingPadTexture(anisotropy: number): THREE.CanvasTexture {
    const [canvas, ctx] = this.createCanvas(512, 1024);

    // Warm celebratory stunt tarmac
    ctx.fillStyle = '#272930';
    ctx.fillRect(0, 0, 512, 1024);

    // Gold/white checkered side borders
    for (let y = 0; y < 1024; y += 32) {
      ctx.fillStyle = (y / 32) % 2 === 0 ? '#FACC15' : '#FFFFFF';
      ctx.fillRect(12, y, 24, 32);
      ctx.fillRect(476, y, 24, 32);
    }

    // Giant stunt bullseye centered at (256, 512)
    const rings: Array<[number, string]> = [
      [205, '#FFFFFF'],
      [165, '#EF233C'],
      [122, '#FFF8E7'],
      [82, '#FACC15'],
      [40, '#EF233C'],
    ];
    for (const [radius, color] of rings) {
      ctx.beginPath();
      ctx.arc(256, 512, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }

    // Star in center
    ctx.fillStyle = '#FFF8E7';
    ctx.font = '900 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 256, 514);

    // Stenciled text oriented for landing direction
    ctx.save();
    ctx.translate(256, 200);
    ctx.rotate(Math.PI);
    ctx.fillStyle = '#FACC15';
    ctx.font = '900 48px Impact, "Arial Black", sans-serif';
    ctx.fillText('MIRACLE PAD', 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(256, 825);
    ctx.rotate(Math.PI);
    ctx.fillStyle = '#FFF8E7';
    ctx.font = '900 44px Impact, "Arial Black", sans-serif';
    ctx.fillText('TRUE CLEAR ZONE', 0, 0);
    ctx.restore();

    return this.registerCanvasTexture(canvas, anisotropy);
  }

  private buildMiracleBannerTexture(anisotropy: number): THREE.CanvasTexture {
    const [canvas, ctx] = this.createCanvas(1024, 192);

    const grad = ctx.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, '#B45309');
    grad.addColorStop(0.5, '#FACC15');
    grad.addColorStop(1, '#B45309');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 192);

    ctx.fillStyle = '#18181B';
    ctx.fillRect(16, 16, 992, 160);

    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 6;
    ctx.strokeRect(26, 26, 972, 140);

    ctx.fillStyle = '#FDE047';
    ctx.font = '900 62px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★ MIRACLE FINISH ★', 512, 78);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 32px "Arial Black", sans-serif';
    ctx.fillText('FULL-THROTTLE TRUE CLEAR!', 512, 136);

    return this.registerCanvasTexture(canvas, anisotropy);
  }

  private buildDistanceSignAtlasTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const cols = 2;
    const rows = 5;
    const cellW = 1024;
    const cellH = 320;
    const [canvas, ctx] = this.createCanvas(cols * cellW, rows * cellH);

    DISTANCE_SIGN_IDS.forEach((id, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const ox = col * cellW;
      const oy = row * cellH;
      const w = cellW;
      const h = cellH;

      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, w, h);
      ctx.clip();
      ctx.translate(ox, oy);

      const isDangerCliff = id === 'DANGER! CLIFF 100m';
      const meters = parseInt(id, 10);

      if (isDangerCliff) {
        ctx.fillStyle = '#18181B';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FACC15';
        for (let x = -80; x < w + 80; x += 72) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + 36, 0);
          ctx.lineTo(x - 20, h);
          ctx.lineTo(x - 56, h);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(34, 32, w - 68, h - 64);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 10;
        ctx.strokeRect(42, 40, w - 84, h - 80);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';

        ctx.font = '900 96px "Arial Black", Impact, sans-serif';
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 12;
        ctx.strokeText('! DANGER !', w / 2, 114);
        ctx.fillStyle = '#FDE047';
        ctx.fillText('! DANGER !', w / 2, 114);

        ctx.font = '900 112px "Arial Black", Impact, sans-serif';
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 14;
        ctx.strokeText('CLIFF 100m', w / 2, 224);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText('CLIFF 100m', w / 2, 224);
      } else {
        let bg = '#15803D';
        let fg = '#FFFFFF';
        let strokeCol = '#052E16';
        let border = '#FFFFFF';
        let subLabel = 'REMAIN ' + (100 - meters) + 'm';
        if (meters >= 90) {
          bg = '#DC2626';
          fg = '#FEF08A';
          strokeCol = '#450A0A';
          border = '#FACC15';
          subLabel = 'BRAKE NOW!!';
        } else if (meters >= 60) {
          bg = '#F59E0B';
          fg = '#18181B';
          strokeCol = '#FEF3C7';
          border = '#18181B';
          subLabel = 'CLIFF ' + (100 - meters) + 'm';
        }

        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = border;
        ctx.lineWidth = 20;
        ctx.strokeRect(18, 18, w - 36, h - 36);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';

        // Main distance readout (~52% cell height)
        ctx.font = '900 168px "Arial Black", Impact, sans-serif';
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = meters >= 60 && meters < 90 ? 8 : 14;
        ctx.strokeText(id, w / 2, 126);
        ctx.fillStyle = fg;
        ctx.fillText(id, w / 2, 126);

        // Bold subtitle (~25% cell height)
        ctx.font = '900 82px "Arial Black", sans-serif';
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = meters >= 60 && meters < 90 ? 5 : 10;
        ctx.strokeText(subLabel, w / 2, 250);
        ctx.fillStyle = fg;
        ctx.fillText(subLabel, w / 2, 250);
      }

      ctx.restore();
    });

    const isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 ||
        (typeof window.matchMedia === 'function' &&
          window.matchMedia('(pointer: coarse)').matches));
    const signAniso = Math.max(1, Math.min(isMobile ? 4 : 8, maxAnisotropy));

    const tex = this.registerCanvasTexture(canvas, signAniso);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = signAniso;
    tex.needsUpdate = true;
    return tex;
  }
}
