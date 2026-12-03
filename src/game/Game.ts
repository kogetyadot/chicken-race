import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { EventExecutionContext } from '../contracts';
import { CameraController } from '../core/CameraController';
import { InputManager } from '../core/InputManager';
import {
  EVENTS_BY_ID,
  EVENTS_CATALOG,
  TOTAL_EVENTS_COUNT,
  getSecretMesaProgress,
  resolveStoppedEvent,
} from '../data/eventsCatalog';
import { HeroCar } from '../entities/HeroCar';
import { EventDirector } from '../events/EventDirector';
import { MaterialLibrary } from '../assets/MaterialLibrary';
import { ProceduralTextures } from '../assets/ProceduralTextures';
import { PhysicsSystem } from '../physics/PhysicsSystem';
import { SaveManager } from '../storage/SaveManager';
import { ParticleSystem } from '../systems/ParticleSystem';
import { SoundSystem } from '../audio/SoundSystem';
import type {
  CameraDirective,
  EventDefinition,
  GamePhase,
  ResultSummary,
  RunTelemetry,
  VehicleStateSnapshot,
} from '../types';
import { UIManager } from '../ui/UIManager';
import { createSeededRandom } from '../utils/random';
import { CanyonWorld } from '../world/CanyonWorld';

declare global {
  interface Window {
    __THREE_GAME_TEST_HOOKS__?: {
      seed: (n: number) => void;
      setPausedForScreenshot: (paused: boolean) => void;
      setReducedMotion: (enabled: boolean) => void;
      hideDebugUi: (hidden: boolean) => void;
      setState: (state: string) => Promise<{ state: string }>;
      previewEvent: (eventId: string, advanceSec?: number) => Promise<void>;
      seedDiscoveredIds: (ids: string[]) => void;
      simulateVisibilityChange: (hidden: boolean) => void;
      auditLiveEventContinuity: (
        eventId: string,
        brakeTriggerZ?: number
      ) => Promise<{
        eventId: string;
        stopZ: number;
        stopY: number;
        frame0DeltaZ: number;
        frame0DeltaY: number;
        maxTickDeltaZ: number;
        maxTickDeltaY: number;
        minZDuringEvent: number;
        minCarAheadOfBallZ: number | null;
        maxCarAheadOfBallZ: number | null;
        e13ContactSamples: number;
        finished: boolean;
        eventFrames: number;
      }>;
    };
    __THREE_GAME_DIAGNOSTICS__?: {
      phase: GamePhase;
      lastEventId: string | null;
      discoveredCount: number;
      secretMesaUnlocked: boolean;
      pausedByVisibility: boolean;
      vehicle: VehicleStateSnapshot;
      renderer: {
        calls: number;
        triangles: number;
        geometries: number;
        textures: number;
        programs: number;
      };
      signAtlas: {
        width: number;
        height: number;
        anisotropy: number;
      };
    };
  }
}

function createInitialTelemetry(): RunTelemetry {
  return {
    stopDistanceM: 0,
    remainingM: 100,
    peakSpeedKmh: 0,
    exitCliffSpeedKmh: 0,
    brakePressCount: 0,
    totalBrakeTimeSec: 0,
    hornCount: 0,
    maxTireHeat: 0,
    heldBrakeAtStart: false,
    triggeredReverseAfterStop: false,
    elapsedDriveSec: 0,
  };
}

export class Game {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraController: CameraController;
  private readonly textures: ProceduralTextures;
  private readonly materials: MaterialLibrary;
  private readonly particles: ParticleSystem;
  private readonly heroCar: HeroCar;
  private readonly world: CanyonWorld;
  private readonly physics: PhysicsSystem;
  private readonly eventDirector: EventDirector;
  private readonly eventGroup = new THREE.Group();
  private readonly saveManager: SaveManager;
  private readonly sound: SoundSystem;
  private readonly ui: UIManager;
  private readonly input: InputManager;

  private rng: () => number = createSeededRandom(42);
  private phase: GamePhase = 'title';
  private telemetry: RunTelemetry = createInitialTelemetry();
  private activeEvent: EventDefinition | null = null;
  private lastEventId: string | null = null;

  private countdownElapsed = 0;
  private countdownTotalSec = 1.65;
  private lastCountdownStepShown: string | number | null = null;

  private pauseElapsed = 0;
  private heartbeatPlayedInPause = false;
  private reverseBeepCooldown = 0;
  private goBannerTimer = 0;
  private brakeCamHoldSec = 0;
  private brakeCamReleaseSec = 0;

  private eventTimeScale = 1.0;
  private pausedForScreenshot = false;
  private pausedFramesRemaining = 0;
  private isTabHidden = false;
  private pausedByVisibility = false;
  private fixedAccumulator = 0;
  private rafId = 0;
  private lastFrameTimeMs = 0;
  private envTexture: THREE.Texture | null = null;
  private disposed = false;

  private readonly boundResize = () => this.updateViewportSize();
  private readonly boundVisibilityChange = () => this.handleVisibilityChange(document.hidden);
  private readonly boundWindowBlur = () => {
    if (this.phase === 'driving' || this.phase === 'countdown') {
      this.enterVisibilityPause();
    }
  };

  private readonly tmpCarPos = new THREE.Vector3();
  private readonly tmpLeft = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;

    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /swiftshader|llvmpipe|software|basic render/i.test(rendererStr);
    const isMobileDevice =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 ||
        (typeof window.matchMedia === 'function' &&
          window.matchMedia('(pointer: coarse)').matches));
    this.renderer.shadowMap.type =
      isSoftwareGl || isMobileDevice ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.eventGroup.name = 'ActiveEventProps';
    this.scene.add(this.eventGroup);

    // Studio IBL environment map so clearcoat paint, chrome bumpers & metallic props gleam!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.62;
    roomEnv.dispose();
    pmrem.dispose();

    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 720;
    this.cameraController = new CameraController(width / Math.max(1, height));
    this.updateViewportSize();

    const hwMaxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const maxAniso = isSoftwareGl
      ? 1
      : Math.max(1, Math.min(isMobileDevice ? 4 : 8, hwMaxAniso));
    this.textures = new ProceduralTextures(maxAniso);
    this.materials = new MaterialLibrary(this.textures);
    this.particles = new ParticleSystem(this.rng);
    this.scene.add(this.particles.root);

    this.heroCar = new HeroCar(this.materials);
    this.scene.add(this.heroCar.root);

    this.world = new CanyonWorld(this.scene, this.textures, this.materials, this.particles);
    if (isSoftwareGl || isMobileDevice) {
      this.world.configureShadowMapSize(512);
    }
    this.physics = new PhysicsSystem(this.scene, this.heroCar, this.particles);
    this.world.setColliderSyncHooks(this.physics.createWorldColliderSyncHooks());

    this.eventDirector = new EventDirector();

    const initialSave = new SaveManager();
    this.saveManager = initialSave;
    const savedState = this.saveManager.load();
    this.sound = new SoundSystem(savedState.muted, savedState.bgmMuted);

    this.input = new InputManager(this.canvas, {
      onUserGesture: () => {
        void this.sound.unlock().then(() => {
          if (this.phase === 'title') {
            this.sound.startBgm('title');
          }
        });
      },
      onBrakePress: () => this.handleBrakePressEdge(),
      onHorn: () => this.handleHornTrigger(),
    });

    this.ui = new UIManager(uiRoot, this.saveManager, this.sound, {
      onStartRun: () => this.startRun(false),
      onRetryRun: () => this.startRun(true),
      onReturnToTitle: () => this.enterTitle(),
      onResumeFromPause: () => this.resumeFromVisibilityPause(),
      onBrakeChange: (pressed) => this.input.setUiBrakeHeld(pressed),
      onHornTrigger: () => this.handleHornTrigger(),
      onToggleMute: (muted) => {
        this.saveManager.setMuted(muted);
        this.sound.setMuted(muted);
      },
      onToggleBgmMute: (bgmMuted) => {
        this.saveManager.setBgmMuted(bgmMuted);
        this.sound.setBgmMuted(bgmMuted);
      },
      onSaveReset: () => {
        this.world.setMiracleMesaVisible(false);
        this.publishDiagnostics();
      },
    });

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('blur', this.boundWindowBlur);
    document.addEventListener('visibilitychange', this.boundVisibilityChange);
  }

  public async init(): Promise<void> {
    await this.physics.init();
    this.registerTestHooks();
    this.enterTitle();
    this.lastFrameTimeMs = performance.now();
    this.loop(this.lastFrameTimeMs);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('blur', this.boundWindowBlur);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);
    const ctx = this.buildEventContext();
    this.eventDirector.clear(ctx);
    this.input.dispose();
    this.ui.dispose();
    this.sound.dispose();
    this.physics.dispose();
    this.heroCar.dispose();
    this.world.dispose();
    this.particles.dispose();
    this.materials.dispose();
    this.textures.dispose();
    if (this.envTexture) {
      this.envTexture.dispose();
      this.envTexture = null;
    }
    this.scene.environment = null;
    this.renderer.dispose();
  }

  private enterVisibilityPause(): void {
    if (this.pausedByVisibility) return;
    this.pausedByVisibility = true;
    this.fixedAccumulator = 0;
    this.input.resetAll();
    this.sound.updateVehicleAudio(null, false);
    this.ui.showPauseOverlay(true);
    this.publishDiagnostics();
  }

  private handleVisibilityChange(hidden: boolean): void {
    this.isTabHidden = hidden;
    if (hidden) {
      this.fixedAccumulator = 0;
      if (this.phase === 'driving' || this.phase === 'countdown') {
        this.enterVisibilityPause();
      }
    } else {
      this.lastFrameTimeMs = performance.now();
      this.fixedAccumulator = 0;
    }
    this.publishDiagnostics();
  }

  public resumeFromVisibilityPause(): void {
    if (!this.pausedByVisibility) return;
    this.pausedByVisibility = false;
    this.isTabHidden = false;
    this.lastFrameTimeMs = performance.now();
    this.fixedAccumulator = 0;
    this.ui.showPauseOverlay(false);
    this.publishDiagnostics();
  }

  private updateViewportSize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const isMobile = w < 768;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2.0));
    this.renderer.setSize(w, h, false);
    this.cameraController.setAspect(w / h);
    if (this.pausedByVisibility && !this.disposed && this.scene && this.cameraController) {
      this.renderer.render(this.scene, this.cameraController.camera);
    }
  }

  private buildEventContext(): EventExecutionContext {
    return {
      scene: this.scene,
      eventGroup: this.eventGroup,
      car: this.physics,
      world: this.world,
      playSound: (cue, pitch = 1, vol = 1) => this.sound.playCue(cue, pitch, vol),
      setCamera: (directive: CameraDirective) => {
        if (directive.timeScale !== undefined) {
          this.eventTimeScale = directive.timeScale;
        }
        this.cameraController.setDirective(directive);
      },
      addScreenShake: (trauma) => this.cameraController.addTrauma(trauma),
      flashScreen: (colorCss, durationMs) => this.ui.flashScreen(colorCss, durationMs),
      showCallout: (text, subtext, tone) => this.ui.showCallout(text, subtext, tone),
      rng: this.rng,
      telemetry: this.telemetry,
      stopDistanceM: this.telemetry.stopDistanceM,
    };
  }

  private resetArenaAndEntities(): void {
    const ctx = this.buildEventContext();
    this.eventDirector.clear(ctx);
    this.world.resetWorldEffects();
    this.world.clearSkidmarks();
    this.particles.reset();
    this.physics.reset();
    this.heroCar.reset();
    this.eventTimeScale = 1.0;
    this.activeEvent = null;
    this.goBannerTimer = 0;
    this.brakeCamHoldSec = 0;
    this.brakeCamReleaseSec = 0;
    this.pausedByVisibility = false;
    this.ui.showPauseOverlay(false);
    this.ui.hideStopSuspense();
    this.ui.clearCallout();
    this.ui.hideResult();
  }

  public enterTitle(): void {
    if (this.ui.isEncyclopediaOpen()) {
      this.ui.closeEncyclopedia();
    }
    this.resetArenaAndEntities();
    this.input.resetAll();
    this.input.setAllowCanvasBrake(false);

    // Park idling hero car at z = 6.8m (well ahead of z = 0 start gantry) for clean sky framing & frustum culling!
    this.physics.setKinematicMode(true);
    this.physics.setPosition(0, 0, 6.8);
    this.physics.setRotationEuler(0, 0, 0);

    this.phase = 'title';
    this.ui.setPhase('title');
    this.ui.showCountdown(null);
    this.sound.updateVehicleAudio(null, false);
    this.sound.startBgm('title');

    this.cameraController.setDirective({ mode: 'title_orbit', fov: 50 });
    this.physics.getPosition(this.tmpCarPos);
    this.cameraController.snapToTarget(this.tmpCarPos, 0, 0);
  }

  public startRun(quickRetry: boolean): void {
    if (this.ui.isEncyclopediaOpen()) {
      this.ui.closeEncyclopedia();
    }
    void this.sound.unlock();
    this.resetArenaAndEntities();
    this.input.setAllowCanvasBrake(true);

    this.telemetry = createInitialTelemetry();
    this.countdownElapsed = 0;
    this.countdownTotalSec = quickRetry ? 0.68 : 1.62;
    this.lastCountdownStepShown = null;

    this.phase = 'countdown';
    this.ui.setPhase('countdown');
    this.sound.startBgm('drive');

    const snap = this.physics.getVehicleStateSnapshot();
    this.ui.updateHud(snap, 100.0);
    this.sound.updateVehicleAudio(snap, true);

    this.cameraController.setDirective({ mode: 'countdown_hero', fov: 52 });
    this.physics.getPosition(this.tmpCarPos);
    this.cameraController.snapToTarget(this.tmpCarPos, 0, quickRetry ? 0.75 : 0);
  }

  private handleBrakePressEdge(): void {
    if (this.phase === 'driving') {
      this.telemetry.brakePressCount += 1;
      const snap = this.physics.getVehicleStateSnapshot();
      if (snap.speedKmh > 35) {
        this.sound.playCue('brake_squeal_hit', 0.96 + this.rng() * 0.1, 0.55);
      }
    } else if (this.phase === 'countdown') {
      this.telemetry.heldBrakeAtStart = true;
    }
  }

  private handleHornTrigger(): void {
    if (this.phase !== 'driving' && this.phase !== 'countdown' && this.phase !== 'stopping_pause') {
      return;
    }
    this.telemetry.hornCount += 1;
    this.sound.playCue('horn_honk', 0.96 + this.rng() * 0.08, 0.95);
    this.heroCar.triggerSuspensionImpulse(0.18, -0.02);
    if (this.telemetry.hornCount === 3) {
      this.ui.showCallout('クラクション鳴らしすぎ注意！', '渓谷の岩山がピリピリしている…', 'funny', 1400);
    }
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    if (this.isTabHidden || this.pausedByVisibility) {
      this.lastFrameTimeMs = nowMs;
      this.fixedAccumulator = 0;
      return;
    }

    const frameElapsed = Math.min(0.1, Math.max(0, (nowMs - this.lastFrameTimeMs) / 1000));
    this.lastFrameTimeMs = nowMs;

    if (this.pausedForScreenshot) {
      this.fixedAccumulator = 0;
      if (this.pausedFramesRemaining > 0) {
        this.pausedFramesRemaining -= 1;
        this.renderer.render(this.scene, this.cameraController.camera);
      }
      return;
    }

    const FIXED_STEP = 1 / 60;
    this.fixedAccumulator += frameElapsed;
    let subSteps = 0;
    while (this.fixedAccumulator >= FIXED_STEP && subSteps < 4) {
      this.stepSimulation(FIXED_STEP);
      this.fixedAccumulator -= FIXED_STEP;
      subSteps += 1;
    }
    if (subSteps >= 4) {
      this.fixedAccumulator = 0;
    }

    this.renderer.render(this.scene, this.cameraController.camera);
    this.publishDiagnostics();
  };

  private stepSimulation(dt: number): void {
    this.world.update(dt);
    this.world.updateShadowFocus(this.heroCar.root.position.z);
    this.world.setEventCameraClearance(
      this.phase === 'event_playing' || this.phase === 'stopping_pause'
    );
    this.particles.update(dt);
    this.ui.tick(dt);

    if (this.goBannerTimer > 0) {
      this.goBannerTimer -= dt;
      if (this.goBannerTimer <= 0) {
        this.goBannerTimer = 0;
        if (this.phase === 'driving') {
          this.ui.showCountdown(null);
        }
      }
    }

    const brakeHeld = this.input.isBrakeHeld() || this.ui.isBrakePedalPressed();

    switch (this.phase) {
      case 'title': {
        this.heroCar.updateVisuals(dt, {
          speedMs: 0,
          isBraking: false,
          isReversing: false,
          isLockedUp: false,
          steerAngleRad: 0,
          targetPitchRad: Math.sin(performance.now() * 0.012) * 0.004,
          targetRollRad: Math.cos(performance.now() * 0.016) * 0.004,
          rpmNormalized: 0.24,
        });
        if (this.rng() < dt * 7) {
          this.heroCar.getExhaustWorldPositions(this.tmpLeft, this.tmpRight);
          this.particles.emitExhaustPuff(this.tmpLeft, this.tmpRight, 0.3);
        }
        this.physics.getPosition(this.tmpCarPos);
        this.cameraController.update(dt, this.tmpCarPos, 0, 0);
        break;
      }

      case 'countdown': {
        this.countdownElapsed += dt;
        if (brakeHeld) {
          this.telemetry.heldBrakeAtStart = true;
        }
        const progress = Math.min(1, this.countdownElapsed / this.countdownTotalSec);

        this.heroCar.updateVisuals(dt, {
          speedMs: 0,
          isBraking: brakeHeld,
          isReversing: false,
          isLockedUp: false,
          steerAngleRad: 0,
          targetPitchRad: -0.02 * progress,
          targetRollRad: (this.rng() - 0.5) * 0.012,
          rpmNormalized: 0.32 + progress * 0.45,
        });
        if (this.rng() < dt * 14) {
          this.heroCar.getExhaustWorldPositions(this.tmpLeft, this.tmpRight);
          this.particles.emitExhaustPuff(this.tmpLeft, this.tmpRight, 0.55);
        }

        const stepLabel =
          this.countdownTotalSec < 1.0
            ? 'READY'
            : progress < 0.34
              ? 3
              : progress < 0.67
                ? 2
                : 1;

        if (stepLabel !== this.lastCountdownStepShown) {
          this.lastCountdownStepShown = stepLabel;
          this.ui.showCountdown(stepLabel);
          this.sound.playCue('countdown_beep', stepLabel === 1 ? 1.18 : 1.0);
        }

        this.physics.getPosition(this.tmpCarPos);
        this.cameraController.update(dt, this.tmpCarPos, 0, progress);

        if (this.countdownElapsed >= this.countdownTotalSec) {
          if (brakeHeld && this.telemetry.brakePressCount === 0) {
            this.telemetry.brakePressCount = 1;
          }
          this.lastCountdownStepShown = 'GO!!';
          this.ui.showCountdown('GO!!');
          this.sound.playCue('countdown_go');
          this.goBannerTimer = 0.42;

          this.physics.startDrivingRun();
          this.phase = 'driving';
          this.ui.setPhase('driving');
          this.cameraController.setDirective({ mode: 'drive_chase' });
        }
        break;
      }

      case 'driving': {
        this.telemetry.elapsedDriveSec += dt;
        if (brakeHeld) {
          this.telemetry.totalBrakeTimeSec += dt;
          if (this.telemetry.brakePressCount === 0) {
            this.telemetry.brakePressCount = 1;
          }
        }

        const stepRes = this.physics.updateDriving(dt, brakeHeld, (l, r, intensity) => {
          this.world.addSkidmarkPair(l, r, intensity);
        });
        const snap = stepRes.snapshot;

        this.telemetry.peakSpeedKmh = Math.max(this.telemetry.peakSpeedKmh, snap.speedKmh);
        this.telemetry.maxTireHeat = Math.max(this.telemetry.maxTireHeat, snap.tireHeat);

        if (stepRes.justLockedUp) {
          this.sound.playCue('brake_squeal_hit', 1.05, 0.85);
          this.cameraController.addTrauma(0.16);
        }

        const remainingM = Math.max(0, 100.0 - snap.z);
        this.ui.updateHud(snap, remainingM);
        this.sound.updateVehicleAudio(snap, true);

        // Camera hysteresis: require >= 0.18s continuous braking to enter brake_closeup,
        // and hold for 0.22s after release to prevent pumping-brake camera jitter!
        const brakingFast = brakeHeld && snap.speedMs > 5;
        if (brakingFast) {
          this.brakeCamHoldSec += dt;
          this.brakeCamReleaseSec = 0;
        } else {
          this.brakeCamHoldSec = 0;
          this.brakeCamReleaseSec += dt;
        }

        const curCamMode = this.cameraController.getMode();
        if (curCamMode !== 'brake_closeup' && this.brakeCamHoldSec >= 0.18) {
          this.cameraController.setDirective({ mode: 'brake_closeup' });
        } else if (curCamMode === 'brake_closeup' && this.brakeCamReleaseSec >= 0.22) {
          this.cameraController.setDirective({ mode: 'drive_chase' });
        }
        this.physics.getPosition(this.tmpCarPos);
        this.cameraController.update(dt, this.tmpCarPos, snap.speedMs, 1);

        if (stepRes.crossedCliff) {
          this.world.stopSkidmarkStreak();
          this.input.setAllowCanvasBrake(false);
          this.telemetry.stopDistanceM = snap.z;
          this.telemetry.remainingM = 0;
          this.telemetry.exitCliffSpeedKmh = snap.speedKmh;

          const mesaProgress = getSecretMesaProgress(this.saveManager.getDiscoveredSet());
          if (this.telemetry.brakePressCount === 0 && mesaProgress.unlocked) {
            // SECRET TRUE CLEAR: Valley landing pad completed via 4-zone + 7-fall exploration AND never touched brake!
            this.triggerActiveEvent(EVENTS_BY_ID['E36'], true);
          } else {
            // Either braked too late OR secret valley construction is not completed yet -> plunge into chasm!
            this.physics.launchLateBrakeOvershoot(snap.speedMs);
            this.triggerActiveEvent(EVENTS_BY_ID['E35'], false);
          }
        } else if (stepRes.justStopped) {
          this.world.stopSkidmarkStreak();
          this.telemetry.stopDistanceM = Math.max(0, Math.min(99.99, snap.z));
          this.telemetry.remainingM = Math.max(0.01, 100.0 - this.telemetry.stopDistanceM);

          this.activeEvent = resolveStoppedEvent(
            this.telemetry,
            this.saveManager.getDiscoveredSet()
          );
          this.pauseElapsed = 0;
          this.heartbeatPlayedInPause = false;
          this.reverseBeepCooldown = 0;

          this.phase = 'stopping_pause';
          this.ui.setPhase('stopping_pause');
          this.ui.showCountdown(null);
          this.ui.showStopSuspense(this.telemetry.stopDistanceM, this.telemetry.remainingM);

          this.sound.updateVehicleAudio(snap, false);
          this.sound.startBgm('stop');
          this.sound.playCue('stop_safe_chime', this.telemetry.remainingM < 5 ? 1.2 : 1.0, 0.9);
          this.cameraController.setDirective({ mode: 'stop_suspense' });
        }
        break;
      }

      case 'stopping_pause': {
        this.pauseElapsed += dt;
        const revState = this.physics.updatePostStopReverse(dt, brakeHeld);

        if (revState.reverseHoldSec > 0.2) {
          this.reverseBeepCooldown -= dt;
          if (this.reverseBeepCooldown <= 0) {
            this.reverseBeepCooldown = 0.34;
            this.sound.playCue('reverse_beep', 1.0, 0.7);
          }
        }

        if (revState.triggeredReverse) {
          this.telemetry.triggeredReverseAfterStop = true;
          this.input.setAllowCanvasBrake(false);
          this.ui.hideStopSuspense();
          this.triggerActiveEvent(EVENTS_BY_ID['E29'], false);
          break;
        }

        const targetEvent = this.activeEvent ?? EVENTS_BY_ID['E01'];
        if (
          !this.heartbeatPlayedInPause &&
          this.telemetry.remainingM <= 12.0 &&
          this.pauseElapsed >= targetEvent.pauseDurationSec * 0.45
        ) {
          this.heartbeatPlayedInPause = true;
          this.sound.playCue('suspense_heartbeat', 1.0, 0.85);
        }

        this.physics.getPosition(this.tmpCarPos);
        this.cameraController.update(dt, this.tmpCarPos, 0, 1);

        if (this.pauseElapsed >= targetEvent.pauseDurationSec) {
          this.input.setAllowCanvasBrake(false);
          this.ui.hideStopSuspense();
          this.triggerActiveEvent(targetEvent, false);
        }
        break;
      }

      case 'event_playing':
      case 'true_clear_flight': {
        const scaledDt = dt * this.eventTimeScale;
        const snap = this.physics.stepPhysics(scaledDt);
        const ctx = this.buildEventContext();
        const res = this.eventDirector.update(scaledDt, ctx);

        this.physics.getPosition(this.tmpCarPos);
        this.cameraController.update(dt, this.tmpCarPos, snap.speedMs, 1);

        if (res.finished && this.activeEvent) {
          this.finishEventAndShowResult(this.activeEvent);
        }
        break;
      }

      case 'falling':
      case 'true_clear_landed':
      case 'result': {
        const snap = this.physics.stepPhysics(dt);
        this.physics.getPosition(this.tmpCarPos);
        if (this.activeEvent?.isTrueClear) {
          this.world.setMiracleLandingCelebration(true, performance.now() * 0.001);
        } else if (this.phase === 'result') {
          this.tmpCarPos.y = Math.max(-24.0, this.tmpCarPos.y);
          this.tmpCarPos.z = Math.min(124.0, this.tmpCarPos.z);
        }
        this.cameraController.update(dt, this.tmpCarPos, snap.speedMs, 1);
        break;
      }
    }
  }

  private triggerActiveEvent(eventDef: EventDefinition, isMiracleClear: boolean): void {
    this.activeEvent = eventDef;
    this.lastEventId = eventDef.id;
    this.eventTimeScale = 1.0;

    // Reveal the hidden Lower Miracle Mesa ONLY when E36 True Clear triggers!
    this.world.setMiracleMesaVisible(isMiracleClear);

    this.phase = isMiracleClear ? 'true_clear_flight' : 'event_playing';
    this.ui.setPhase(this.phase);
    this.sound.updateVehicleAudio(null, false);
    if (isMiracleClear) {
      this.sound.startBgm('miracle');
    } else {
      this.sound.startBgm('stop');
    }

    const ctx = this.buildEventContext();
    this.eventDirector.startEvent(eventDef, ctx);
  }

  private finishEventAndShowResult(eventDef: EventDefinition): void {
    this.eventTimeScale = 1.0;
    this.phase = 'result';
    this.ui.setPhase('result');
    this.ui.clearCallout();

    if (!eventDef.isTrueClear) {
      this.sound.playCue('canyon_distant_boom', 1.0, 0.95);
      this.cameraController.addTrauma(0.45);
    }

    const outcome = this.saveManager.recordOutcome(eventDef, this.telemetry);
    if (eventDef.isTrueClear || outcome.justUnlockedSecretMesa) {
      this.sound.playCue('true_clear_fanfare', 1.0, outcome.justUnlockedSecretMesa ? 0.85 : 1.0);
    } else if (outcome.isNewDiscovery) {
      this.sound.playCue('new_discovery_fanfare', 1.0, 0.9);
    } else {
      this.sound.playCue('result_fail_stinger', 1.0, 0.8);
    }

    const summary: ResultSummary = {
      event: eventDef,
      isNewDiscovery: outcome.isNewDiscovery,
      stopDistanceM: this.telemetry.stopDistanceM,
      remainingM: this.telemetry.remainingM,
      isBestRecord: outcome.isBestRecord,
      telemetry: { ...this.telemetry },
      discoveredCount: outcome.save.discoveredIds.length,
      totalEvents: TOTAL_EVENTS_COUNT,
      justUnlockedSecretMesa: outcome.justUnlockedSecretMesa,
    };

    this.ui.showResult(summary);
  }

  private publishDiagnostics(): void {
    const info = this.renderer.info;
    const mesaProgress = getSecretMesaProgress(this.saveManager.getDiscoveredSet());
    const signImg = this.textures.distanceSignAtlas.image as HTMLCanvasElement | undefined;
    window.__THREE_GAME_DIAGNOSTICS__ = {
      phase: this.phase,
      lastEventId: this.lastEventId,
      discoveredCount: this.saveManager.getDiscoveredCount(),
      secretMesaUnlocked: mesaProgress.unlocked,
      pausedByVisibility: this.pausedByVisibility,
      vehicle: this.physics.getVehicleStateSnapshot(),
      renderer: {
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs ? info.programs.length : 0,
      },
      signAtlas: {
        width: signImg ? signImg.width : 0,
        height: signImg ? signImg.height : 0,
        anisotropy: this.textures.distanceSignAtlas.anisotropy,
      },
    };
  }

  private registerTestHooks(): void {
    const advanceFixed = (seconds: number) => {
      const steps = Math.max(1, Math.round(seconds * 60));
      for (let i = 0; i < steps; i++) {
        this.stepSimulation(1 / 60);
      }
    };

    const setupEventPreview = async (eventId: string, advanceSec = 1.25) => {
      await this.textures.whenReady();
      this.resetArenaAndEntities();
      this.input.resetAll();
      this.ui.showCountdown(null);

      const ev = EVENTS_BY_ID[eventId] ?? EVENTS_CATALOG[0];
      const canonicalZ =
        ev.id === 'E36' || ev.id === 'E35'
          ? 100.1
          : ev.minMeters !== undefined && ev.maxMeters !== undefined
            ? (ev.minMeters + ev.maxMeters) * 0.5
            : 52.0;

      this.telemetry = createInitialTelemetry();
      this.telemetry.stopDistanceM = canonicalZ;
      this.telemetry.remainingM = Math.max(0, 100.0 - canonicalZ);
      this.telemetry.brakePressCount = ev.id === 'E36' ? 0 : 1;

      this.physics.setKinematicMode(true);
      this.physics.setPosition(0, 0, canonicalZ);
      this.physics.setRotationEuler(0, 0, 0);

      if (ev.id === 'E35') {
        this.physics.launchLateBrakeOvershoot(12.0);
      }
      this.triggerActiveEvent(ev, Boolean(ev.isTrueClear));
      advanceFixed(advanceSec);
      this.physics.getPosition(this.tmpCarPos);
      this.cameraController.snapToTarget(this.tmpCarPos, 0, 1);
      this.renderer.render(this.scene, this.cameraController.camera);
      this.publishDiagnostics();
    };

    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: (n: number) => {
        this.rng = createSeededRandom(n);
        this.physics.setRng(this.rng);
        this.particles.setRng(this.rng);
      },
      setPausedForScreenshot: (paused: boolean) => {
        this.pausedForScreenshot = paused;
        if (paused) {
          this.pausedFramesRemaining = 3;
          this.renderer.render(this.scene, this.cameraController.camera);
          this.publishDiagnostics();
        }
      },
      setReducedMotion: (enabled: boolean) => {
        this.cameraController.setReducedMotion(enabled);
      },
      hideDebugUi: (_hidden: boolean) => {},
      previewEvent: setupEventPreview,
      seedDiscoveredIds: (ids: string[]) => {
        this.saveManager.seedDiscoveredIds(ids);
        this.ui.refreshFromSave();
        this.publishDiagnostics();
      },
      simulateVisibilityChange: (hidden: boolean) => {
        this.handleVisibilityChange(hidden);
      },
      auditLiveEventContinuity: async (eventId: string, brakeTriggerZ?: number) => {
        await this.textures.whenReady();
        const ev = EVENTS_BY_ID[eventId];
        if (!ev) throw new Error(`Unknown eventId: ${eventId}`);

        if (eventId === 'E36') {
          this.saveManager.seedDiscoveredIds([
            'E01',
            'E04',
            'E08',
            'E11',
            'E16',
            'E18',
            'E23',
          ]);
        }

        this.startRun(true);
        const holdAtStart = eventId === 'E33';
        this.input.setSimulatedBrake(holdAtStart);

        const desiredStopZ =
          eventId === 'E34'
            ? 77.7
            : ev.minMeters !== undefined && ev.maxMeters !== undefined
              ? Math.min(98.2, (ev.minMeters + ev.maxMeters) * 0.5)
              : 62.0;

        // Step countdown + driving until stopping_pause or event_playing/true_clear_flight
        let guard = 0;
        let brakedInDrive = holdAtStart;
        while (
          (this.phase === 'countdown' || this.phase === 'driving') &&
          guard < 900
        ) {
          if (this.phase === 'driving' && !brakedInDrive && eventId !== 'E36') {
            const snap = this.physics.getVehicleStateSnapshot();
            const shouldBrake =
              brakeTriggerZ !== undefined
                ? snap.z >= brakeTriggerZ
                : eventId === 'E35'
                  ? snap.z >= 88.0
                  : snap.z + (snap.speedMs * snap.speedMs) / 51.5 >= desiredStopZ;
            if (shouldBrake) {
              brakedInDrive = true;
              this.telemetry.brakePressCount += 1;
              this.input.setSimulatedBrake(true);
            }
          }
          this.stepSimulation(1 / 60);
          guard++;
        }

        // Release brake once in stopping_pause (unless E29 which tests reverse trigger)
        if (this.phase === 'stopping_pause') {
          this.activeEvent = ev;
          this.input.setSimulatedBrake(eventId === 'E29');
          while (this.phase === 'stopping_pause' && guard < 1300) {
            this.stepSimulation(1 / 60);
            guard++;
          }
        }
        this.input.setSimulatedBrake(false);

        // Record exact pose right as the event started (frame 0 of event)
        const preSnap = this.physics.getVehicleStateSnapshot();
        const stopZ = this.telemetry.stopDistanceM;
        const stopY = 0.0;
        const frame0DeltaZ = Math.abs(preSnap.z - stopZ);
        const frame0DeltaY = Math.abs(preSnap.y - stopY);

        let prevZ = preSnap.z;
        let prevY = preSnap.y;
        let maxTickDeltaZ = frame0DeltaZ;
        let maxTickDeltaY = frame0DeltaY;
        let minZDuringEvent = preSnap.z;
        let eventFrames = 0;

        let minCarAheadOfBallZ: number | null = null;
        let maxCarAheadOfBallZ: number | null = null;
        let e13ContactSamples = 0;

        while (
          (this.phase === 'event_playing' || this.phase === 'true_clear_flight') &&
          eventFrames < 600
        ) {
          this.stepSimulation(1 / 60);
          const cur = this.physics.getVehicleStateSnapshot();
          maxTickDeltaZ = Math.max(maxTickDeltaZ, Math.abs(cur.z - prevZ));
          maxTickDeltaY = Math.max(maxTickDeltaY, Math.abs(cur.y - prevY));
          minZDuringEvent = Math.min(minZDuringEvent, cur.z);
          if (eventId === 'E13' && cur.z > stopZ + 0.5 && cur.z <= 100.5) {
            const ballObj = this.eventGroup.getObjectByName('E13_BowlingBall');
            if (ballObj) {
              const ahead = cur.z - ballObj.position.z;
              minCarAheadOfBallZ =
                minCarAheadOfBallZ === null ? ahead : Math.min(minCarAheadOfBallZ, ahead);
              maxCarAheadOfBallZ =
                maxCarAheadOfBallZ === null ? ahead : Math.max(maxCarAheadOfBallZ, ahead);
              e13ContactSamples += 1;
            }
          }
          prevZ = cur.z;
          prevY = cur.y;
          eventFrames++;
        }

        this.renderer.render(this.scene, this.cameraController.camera);
        this.publishDiagnostics();

        return {
          eventId,
          stopZ: Number(stopZ.toFixed(3)),
          stopY,
          frame0DeltaZ: Number(frame0DeltaZ.toFixed(3)),
          frame0DeltaY: Number(frame0DeltaY.toFixed(3)),
          maxTickDeltaZ: Number(maxTickDeltaZ.toFixed(3)),
          maxTickDeltaY: Number(maxTickDeltaY.toFixed(3)),
          minZDuringEvent: Number(minZDuringEvent.toFixed(3)),
          minCarAheadOfBallZ:
            minCarAheadOfBallZ !== null ? Number(minCarAheadOfBallZ.toFixed(3)) : null,
          maxCarAheadOfBallZ:
            maxCarAheadOfBallZ !== null ? Number(maxCarAheadOfBallZ.toFixed(3)) : null,
          e13ContactSamples,
          finished: this.phase === 'result',
          eventFrames,
        };
      },
      setState: async (state: string) => {
        await this.textures.whenReady();
        switch (state) {
          case 'title': {
            this.enterTitle();
            advanceFixed(0.4);
            break;
          }
          case 'active-braking': {
            this.startRun(true);
            this.input.setSimulatedBrake(false);
            advanceFixed(2.95);
            this.input.setSimulatedBrake(true);
            advanceFixed(0.92);
            this.physics.getPosition(this.tmpCarPos);
            this.cameraController.snapToTarget(
              this.tmpCarPos,
              this.physics.getVehicleStateSnapshot().speedMs,
              1
            );
            break;
          }
          case 'event-climax': {
            // Showcase E13 Bowling Strike cleanly post-impact & post-flash as ball, pins, and #77 coupe surge together!
            await setupEventPreview('E13', 1.12);
            break;
          }
          case 'edge-butterfly': {
            // Showcase E28 razor-edge overhang right after glowing Blue Morpho Butterfly lands atop hood!
            await setupEventPreview('E28', 1.85);
            break;
          }
          case 'miracle-clear': {
            // Showcase E36 True Clear post-touchdown celebration on hidden lower Miracle Mesa!
            await setupEventPreview('E36', 3.15);
            break;
          }
          case 'result-screen': {
            await setupEventPreview('E26', 3.9);
            if (this.phase !== 'result') {
              this.finishEventAndShowResult(EVENTS_BY_ID['E26']);
            }
            break;
          }
          case 'encyclopedia': {
            this.enterTitle();
            this.ui.openEncyclopedia('all');
            break;
          }
          default:
            throw new Error(`Unknown test state: ${state}`);
        }
        this.renderer.render(this.scene, this.cameraController.camera);
        this.publishDiagnostics();
        return { state };
      },
    };
  }
}
