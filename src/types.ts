import type * as THREE from 'three';

export type GamePhase =
  | 'title'
  | 'countdown'
  | 'driving'
  | 'stopping_pause'
  | 'event_playing'
  | 'falling'
  | 'true_clear_flight'
  | 'true_clear_landed'
  | 'result';

export type EventCategory =
  | 'zone_a_mega'      // 0〜25m 大惨事・天変地異
  | 'zone_b_nature'    // 25〜50m 理不尽インフラ・大自然
  | 'zone_c_surreal'   // 50〜75m シュール遭遇・連鎖コント
  | 'zone_d_irony'     // 75〜95m ぬか喜び・安心直後の悲劇
  | 'zone_e_micro'     // 95〜100m 寸止め極限・些細すぎる原因
  | 'secret_action'    // 特殊操作・隠し条件
  | 'cliff_outcome';   // オーバーラン＆真の結末

export type ComedyPacing =
  | 'instant_shock'
  | 'creeping_dread'
  | 'relief_betrayal'
  | 'chain_reaction'
  | 'whisper_micro'
  | 'miracle_climax';

export interface EventDefinition {
  id: string;                 // 'E01' .. 'E36'
  number: number;             // 1 .. 36
  title: string;              // e.g. '玉突き大渋滞'
  subtitle: string;           // Short punchy cause label for Result card
  description: string;        // Full comedic archive text in Encyclopedia
  hint: string;               // Non-spoiler discovery hint shown before unlock
  category: EventCategory;
  pacing: ComedyPacing;
  minMeters?: number;         // Inclusive start of distance band (if distance-based)
  maxMeters?: number;         // Exclusive end of distance band (if distance-based)
  pauseDurationSec: number;   // Suspenseful "間" after stopping before catastrophe starts
  isTrueClear?: boolean;      // True ONLY for E36
  isSecretSpoiler?: boolean;  // Hide explicit mechanics in Encyclopedia until unlocked
  iconType:
    | 'cars' | 'bird' | 'conveyor' | 'mole' | 'meteor' | 'heli' | 'train'
    | 'seesaw' | 'sheep' | 'geyser' | 'bulldozer' | 'tongue' | 'bowling' | 'tornado'
    | 'ufo' | 'golf' | 'airbag' | 'spring' | 'croc' | 'domino' | 'curling'
    | 'crowd' | 'wind' | 'banana' | 'camera' | 'crumble'
    | 'seat' | 'butterfly'
    | 'reverse' | 'horn' | 'bounce' | 'fire' | 'gate' | 'slot' | 'skid' | 'crown';
}

export interface RunTelemetry {
  stopDistanceM: number;       // 0.00 .. 100.00+
  remainingM: number;          // max(0, 100 - stopDistanceM)
  peakSpeedKmh: number;
  exitCliffSpeedKmh: number;
  brakePressCount: number;     // 0 means NEVER touched brake!
  totalBrakeTimeSec: number;
  hornCount: number;
  maxTireHeat: number;         // 0 .. 1+
  heldBrakeAtStart: boolean;
  triggeredReverseAfterStop: boolean;
  elapsedDriveSec: number;
}

export interface VehicleStateSnapshot {
  z: number;                   // Position along road (0 = start line, 100 = cliff edge)
  x: number;
  y: number;
  speedMs: number;             // m/s
  speedKmh: number;            // km/h
  isBraking: boolean;
  isLockedUp: boolean;
  tireHeat: number;            // 0 .. 1
  pitchRad: number;
  rollRad: number;
  yawRad: number;
  gear: number;                // 1 .. 5
  rpmNormalized: number;       // 0 .. 1
  grounded: boolean;
}

export type CameraMode =
  | 'title_orbit'
  | 'countdown_hero'
  | 'drive_chase'
  | 'brake_closeup'
  | 'stop_suspense'
  | 'event_wide'
  | 'event_low_angle'
  | 'event_overhead'
  | 'event_front_micro'
  | 'cliff_plunge'
  | 'miracle_leap'
  | 'miracle_celebration';

export interface CameraDirective {
  mode: CameraMode;
  lookOffset?: THREE.Vector3;
  positionOffset?: THREE.Vector3;
  fov?: number;
  timeScale?: number;
  shakeTrauma?: number;
}

export type SoundCueId =
  | 'ui_click'
  | 'ui_open'
  | 'ui_back'
  | 'countdown_beep'
  | 'countdown_go'
  | 'horn_honk'
  | 'brake_squeal_hit'
  | 'stop_safe_chime'
  | 'suspense_heartbeat'
  | 'car_crash_heavy'
  | 'car_crash_light'
  | 'metal_clang'
  | 'bird_screech'
  | 'wing_flap'
  | 'conveyor_buzzer'
  | 'mole_dig'
  | 'spring_boing'
  | 'meteor_whistle'
  | 'explosion_boom'
  | 'heli_rotor'
  | 'magnet_hum'
  | 'power_down'
  | 'train_bell'
  | 'train_whistle'
  | 'wood_creak'
  | 'sheep_baa'
  | 'geyser_eruption'
  | 'whistle_blow'
  | 'tongue_slurp'
  | 'bowling_strike'
  | 'wind_howl'
  | 'ufo_beam'
  | 'golf_swing_ping'
  | 'balloon_inflate'
  | 'balloon_pop'
  | 'croc_roar'
  | 'domino_clack'
  | 'ice_freeze'
  | 'sweep_brush'
  | 'crowd_wasshoi'
  | 'banana_slip'
  | 'camera_shutter'
  | 'rock_crack'
  | 'seat_recline'
  | 'butterfly_sparkle'
  | 'reverse_beep'
  | 'slot_jackpot'
  | 'coin_shower'
  | 'rocket_ignite'
  | 'fall_whistle'
  | 'canyon_distant_boom'
  | 'new_discovery_fanfare'
  | 'result_fail_stinger'
  | 'true_clear_fanfare'
  | 'confetti_pop';

export interface SaveData {
  version: number;
  discoveredIds: string[];          // e.g. ['E01', 'E28']
  eventCounts: Record<string, number>;
  bestStopDistanceM: number | null; // Closest non-overshoot stop <= 100.00m
  totalRuns: number;
  trueClearCount: number;
  muted: boolean;
  bgmMuted: boolean;
}

export interface ResultSummary {
  event: EventDefinition;
  isNewDiscovery: boolean;
  stopDistanceM: number;
  remainingM: number;
  isBestRecord: boolean;
  telemetry: RunTelemetry;
  discoveredCount: number;
  totalEvents: number;
  justUnlockedSecretMesa?: boolean;
}
