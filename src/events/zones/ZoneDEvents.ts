import * as THREE from 'three';
import type { EventScriptResult } from '../../contracts';
import {
  applyCliffFailsafe,
  clamp,
  createBananaScooterHydrant,
  createBlueButterfly,
  createCheeringFan,
  createCliffCrackLines,
  createReliefBubble,
  createSelfieTourist,
  createTumbleweed,
  easeInQuad,
  easeOutCubic,
  isCarPlunged,
  lerp,
  type EventScriptHandler,
} from '../EventPropsFactory';

const _p = new THREE.Vector3();

// E22: フライング歓喜の車ごと胴上げ
function createE22Handler(): EventScriptHandler {
  let fans: THREE.Group[] = [];
  let startPos = new THREE.Vector3();
  let tossIndex = -1;
  let thrownOff = false;

  return {
    start(ctx) {
      fans = [];
      tossIndex = -1;
      thrownOff = false;
      startPos.copy(ctx.car.getPosition());

      const palette = [0xef4444, 0x3b82f6, 0xfacc15, 0x10b981, 0xa855f7, 0xf97316];
      for (let i = 0; i < 10; i++) {
        const fan = createCheeringFan(palette[i % palette.length]);
        ctx.eventGroup.add(fan);
        fans.push(fan);
      }

      ctx.car.setKinematicMode(true);
      ctx.car.setDriverPose('cheer');
      ctx.playSound('confetti_pop', 1.0, 0.95);
      ctx.world.emitBurst('confetti', new THREE.Vector3(startPos.x, 2.2, startPos.z), 30);
      ctx.showCallout('「ナイス寸止め！！」観客乱入！', '歓喜の車ごと胴上げスタート！', 'funny');
      ctx.setCamera({ mode: 'event_wide', fov: 58 });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      // 3 rhythmic Wasshoi! tosses (each 0.85s), advancing toward 100m, throwing off on 3rd!
      const tossDur = 0.85;
      const idx = Math.floor(elapsed / tossDur);

      if (idx < 3) {
        if (idx !== tossIndex) {
          tossIndex = idx;
          ctx.playSound('crowd_wasshoi', 0.95 + idx * 0.08, 1.0);
          ctx.world.emitBurst(
            'confetti',
            new THREE.Vector3(0, 2.5, lerp(startPos.z, 97, idx / 3)),
            18
          );
        }
        const localT = (elapsed - idx * tossDur) / tossDur;
        const z0 = lerp(startPos.z, 98.5, idx / 3);
        const z1 = lerp(startPos.z, 98.5, (idx + 1) / 3);
        const cz = lerp(z0, z1, localT);
        const cx = lerp(startPos.x, 0, clamp(elapsed / 1.8, 0, 1));
        const liftBase = Math.min(1.1, elapsed * 3.5);
        const arcY = liftBase + Math.sin(localT * Math.PI) * (2.6 + idx * 0.8);

        ctx.car.setPosition(cx, arcY, cz);
        ctx.car.setRotationEuler(-0.12 * Math.sin(localT * Math.PI), 0, 0.08 * Math.cos(elapsed * 8));

        fans.forEach((fan, i) => {
          const a = (i / fans.length) * Math.PI * 2 + elapsed * 1.2;
          fan.position.set(
            cx + Math.cos(a) * 2.35,
            Math.abs(Math.sin(elapsed * 12 + i)) * 0.45,
            Math.min(98.5, cz + Math.sin(a) * 2.35)
          );
          fan.lookAt(cx, 1.0, cz);
        });
      } else if (!thrownOff) {
        thrownOff = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');
        ctx.car.setPosition(0, 1.15, 98.6);
        ctx.car.setVelocity(0, 13.5, 19.5);
        ctx.car.setAngularVelocity(2.2, 0.6, 0.4);
        ctx.playSound('crowd_wasshoi', 1.22, 1.0);
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.showCallout('ワッショーーイ！！…あっ。', '勢い余って断崖へ投下！！', 'danger');
        ctx.setCamera({ mode: 'cliff_plunge', fov: 62 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 5.1) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E23: 無情すぎる渓谷の追い風
function createE23Handler(): EventScriptHandler {
  let weeds: THREE.Group[] = [];
  let startPos = new THREE.Vector3();
  let carZ = 83;
  let windStarted = false;
  let fell = false;

  return {
    start(ctx) {
      weeds = [];
      windStarted = false;
      fell = false;
      startPos.copy(ctx.car.getPosition());
      carZ = startPos.z;

      for (let i = 0; i < 5; i++) {
        const w = createTumbleweed();
        w.position.set((ctx.rng() - 0.5) * 6.5, 0.55, startPos.z - 14 - i * 4.5);
        ctx.eventGroup.add(w);
        weeds.push(w);
      }

      ctx.car.setKinematicMode(true);
      ctx.car.setDriverPose('relief_recline');
      ctx.setCamera({ mode: 'stop_suspense', fov: 50 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (elapsed > 0.65 && !windStarted) {
        windStarted = true;
        ctx.playSound('wind_howl', 0.95, 1.0);
        ctx.showCallout('ヒューーーーッ…', '背後から無情な渓谷の追い風…', 'danger');
        ctx.setCamera({ mode: 'event_low_angle', fov: 54 });
      }

      weeds.forEach((w, i) => {
        if (elapsed > 0.55) {
          w.position.z += (14 + i * 2.5) * dt;
          w.position.y = 0.55 + Math.abs(Math.sin(elapsed * 7 + i)) * 0.85;
          w.rotation.x += dt * 8;
        }
      });

      if (!fell && elapsed > 0.8) {
        const windT = elapsed - 0.8;
        // Creeps at 0.25 m/s -> 1.4 m/s -> accelerates off 100m!
        const speed =
          windT < 0.85
            ? 0.35
            : windT < 1.5
              ? 1.8
              : Math.min(26.0, 1.8 + Math.pow(windT - 1.5, 2) * 18.0);
        if (speed > 2.5) {
          ctx.car.setDriverPose('panic');
        }
        carZ += speed * dt;
        ctx.car.setPosition(startPos.x, 0.0, carZ);
        if (Math.floor(elapsed * 12) % 3 === 0) {
          ctx.world.emitBurst('dust', new THREE.Vector3(startPos.x, 0.3, carZ - 2.0), 3);
        }

        if (carZ >= 100.3) {
          fell = true;
          ctx.car.setKinematicMode(false);
          ctx.car.setVelocity(0, -1.5, Math.max(14, speed));
          ctx.car.setAngularVelocity(1.4, 0.2, 0.1);
          ctx.playSound('fall_whistle', 1.0, 0.95);
          ctx.setCamera({ mode: 'cliff_plunge', fov: 62 });
        }
      }

      const done = applyCliffFailsafe(elapsed, ctx, 5.2) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E24: バナナの皮・大惨事ピタゴラ
function createE24Handler(): EventScriptHandler {
  let props: ReturnType<typeof createBananaScooterHydrant> | null = null;
  let startPos = new THREE.Vector3();
  let slipped = false;
  let burstHydrant = false;
  let plungeCam = false;

  return {
    start(ctx) {
      slipped = false;
      burstHydrant = false;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());

      props = createBananaScooterHydrant();
      props.banana.position.set(2.4, 0, startPos.z - 3.5);
      props.scooter.position.set(2.4, 0, startPos.z - 16.0);
      props.hydrant.position.set(0.4, 0, startPos.z - 5.2);
      ctx.eventGroup.add(props.banana, props.scooter, props.hydrant, props.waterJet);

      ctx.showCallout('路肩にバナナの皮が1枚…', '嫌な予感しかしない連鎖反応', 'funny');
      ctx.setCamera({
        mode: 'event_wide',
        positionOffset: new THREE.Vector3(7.5, 4.2, -9.5),
        fov: 58,
      });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!props) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.65) {
        const k = elapsed / 0.65;
        props.scooter.position.z = lerp(startPos.z - 16.0, startPos.z - 3.5, k);
      } else if (elapsed < 1.15) {
        if (!slipped) {
          slipped = true;
          ctx.playSound('banana_slip', 1.0, 1.0);
        }
        const k = (elapsed - 0.65) / 0.5;
        props.banana.position.set(2.4 + k * 4, k * 3, startPos.z - 3.5 + k * 2);
        props.scooter.position.set(
          lerp(2.4, 0.4, k),
          0.2,
          lerp(startPos.z - 3.5, startPos.z - 5.2, k)
        );
        props.scooter.rotation.y = k * Math.PI * 3;
      } else if (!burstHydrant) {
        burstHydrant = true;
        props.hydrant.rotation.z = 0.85;
        props.waterJet.visible = true;

        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');
        ctx.playSound('metal_clang', 1.1, 0.9);
        ctx.playSound('geyser_eruption', 1.1, 1.0);
        ctx.addScreenShake(0.65);
        ctx.showCallout('消火栓破裂・超高圧放水！！', 'バナナ → バイク → 水圧押し出し！', 'danger');
      }

      if (burstHydrant) {
        const len = Math.max(2.0, carPos.z - (startPos.z - 5.2));
        props.waterJet.scale.set(1, len, 1);
        props.waterJet.rotation.x = Math.PI / 2;
        props.waterJet.position.set(
          lerp(0.4, carPos.x, 0.5),
          0.85,
          startPos.z - 5.2 + len * 0.5
        );
        ctx.world.emitBurst('water', new THREE.Vector3(carPos.x, 0.9, carPos.z - 1.6), 8);

        if (carPos.z < 101.5) {
          ctx.car.setVelocity((0 - carPos.x) * 1.5, 0.6, 26.0);
        }
      }

      if (!plungeCam && carPos.z > 96) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 62 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.9) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setDriverPose('normal');
    },
  };
}

// E25: 記念写真の「ちょっと寄りかかりすぎ」
function createE25Handler(): EventScriptHandler {
  let tourist: ReturnType<typeof createSelfieTourist> | null = null;
  let startPos = new THREE.Vector3();
  let snapped = false;
  let carZ = 90;
  let rollSpeed = 0;
  let fell = false;

  return {
    start(ctx) {
      snapped = false;
      rollSpeed = 0;
      fell = false;
      startPos.copy(ctx.car.getPosition());
      carZ = startPos.z;

      tourist = createSelfieTourist();
      tourist.root.position.set(startPos.x + 3.8, 0, startPos.z - 4.0);
      ctx.eventGroup.add(tourist.root);

      ctx.car.setKinematicMode(true);
      ctx.car.setDriverPose('cheer');
      ctx.showCallout('「すげぇ記録！写真いいすか！」', '観光客がトランクに接近中', 'funny');
      ctx.setCamera({
        mode: 'event_wide',
        positionOffset: new THREE.Vector3(5.2, 2.6, -5.8),
        fov: 54,
      });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!tourist) return { finished: true };

      if (elapsed < 0.85) {
        const k = easeOutCubic(elapsed / 0.85);
        tourist.root.position.set(
          lerp(startPos.x + 3.8, startPos.x, k),
          Math.abs(Math.sin(elapsed * 16)) * 0.18,
          lerp(startPos.z - 4.0, startPos.z - 2.25, k)
        );
        tourist.root.rotation.y = Math.PI;
      } else if (elapsed < 1.45) {
        const leanK = easeInQuad((elapsed - 0.85) / 0.6);
        tourist.root.position.set(startPos.x, 0, startPos.z - 2.25 + leanK * 0.25);
        tourist.root.rotation.x = leanK * 0.28;
      } else if (!snapped) {
        snapped = true;
        (tourist.flashQuad.material as THREE.MeshBasicMaterial).opacity = 1.0;
        ctx.playSound('camera_shutter', 1.0, 1.0);
        ctx.playSound('car_crash_light', 1.35, 0.6);
        ctx.flashScreen('#ffffff', 120);
        ctx.car.setDriverPose('panic');
        ctx.showCallout('パシャッ…ゴロッ。', 'ちょっと寄りかかりすぎた！！', 'danger');
      } else {
        const fMat = tourist.flashQuad.material as THREE.MeshBasicMaterial;
        fMat.opacity = Math.max(0, fMat.opacity - dt * 4);
        tourist.root.rotation.x = -0.35; // Tourist stumbles as car rolls away!

        if (!fell) {
          rollSpeed = Math.min(24.0, 3.2 + (elapsed - 1.45) * 14.5);
          carZ += rollSpeed * dt;
          ctx.car.setPosition(startPos.x, 0.0, carZ);
          if (carZ >= 100.3) {
            fell = true;
            ctx.car.setKinematicMode(false);
            ctx.car.setVelocity(0, -1.5, rollSpeed);
            ctx.car.setAngularVelocity(1.5, 0.2, 0.1);
            ctx.playSound('fall_whistle', 1.0, 0.95);
            ctx.setCamera({ mode: 'cliff_plunge', fov: 62 });
          }
        }
      }

      const done = applyCliffFailsafe(elapsed, ctx, 5.0) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E26: ワンテンポ遅れて崩れる断崖
function createE26Handler(): EventScriptHandler {
  let crack: THREE.Group | null = null;
  let splitZ = 90.0;
  let startPos = new THREE.Vector3();
  let cracked = false;
  let releasedDynamic = false;

  return {
    start(ctx) {
      cracked = false;
      releasedDynamic = false;
      startPos.copy(ctx.car.getPosition());
      splitZ = Math.min(90.5, startPos.z - 2.0);

      crack = createCliffCrackLines();
      crack.position.set(0, 0, splitZ);
      crack.visible = false;
      ctx.eventGroup.add(crack);

      ctx.car.setKinematicMode(true);
      ctx.car.setDriverPose('relief_recline');
      ctx.playSound('suspense_heartbeat', 1.0, 0.85);
      ctx.setCamera({ mode: 'stop_suspense', fov: 50 });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!crack) return { finished: true };

      // 1.2s dead silence before the crack!
      if (elapsed >= 1.2 && !cracked) {
        cracked = true;
        crack.visible = true;
        ctx.car.setDriverPose('panic');
        ctx.playSound('rock_crack', 1.0, 1.0);
        ctx.addScreenShake(0.55);
        ctx.world.emitBurst('dust', new THREE.Vector3(0, 0.2, splitZ), 24);
        ctx.showCallout('……ピキッ。', '足元の断崖ごと崩落開始！！', 'danger');
        ctx.setCamera({ mode: 'event_wide', fov: 60 });
      }

      if (elapsed >= 1.75) {
        const p = easeInQuad(clamp((elapsed - 1.75) / 1.4, 0, 1));
        ctx.world.collapseCliffSlab(splitZ, p);

        if (p < 0.55) {
          // Ride smoothly atop the tilting/dropping cliff slab right from exact startPos (0.0m jump at p=0)!
          const hingeZ = Math.min(90.0, startPos.z - 1.5);
          const fallT = Math.max(0, (p - 0.16) / 0.84);
          const slabDropY = p < 0.16 ? -(p / 0.16) * 0.38 : -0.38 - fallT * fallT * 42.0;
          const slabForwardOffset = p < 0.16 ? (p / 0.16) * 0.18 : 0.18 + fallT * 5.2;
          const slabPitch = p < 0.16 ? (p / 0.16) * 0.09 : 0.09 + fallT * 1.05;
          const localZ = (startPos.z - hingeZ) + fallT * 6.5;
          const carY = slabDropY - Math.sin(slabPitch) * localZ * (p < 0.16 ? p / 0.16 : 1.0);
          const carZ = hingeZ + slabForwardOffset + Math.cos(slabPitch) * localZ;
          ctx.car.setPosition(startPos.x, carY, carZ);
          ctx.car.setRotationEuler(slabPitch, 0, fallT * 0.14);
        } else if (!releasedDynamic) {
          releasedDynamic = true;
          ctx.car.setKinematicMode(false);
          ctx.car.setVelocity(0, -18.0, 11.5);
          ctx.car.setAngularVelocity(2.1, 0.3, 0.4);
          ctx.playSound('rock_crack', 0.75, 1.0);
          ctx.playSound('fall_whistle', 1.0, 0.95);
          ctx.addScreenShake(0.75);
          ctx.setCamera({ mode: 'cliff_plunge', fov: 62 });
        }
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.9) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.world.resetWorldEffects();
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E27: 安堵のシートリクライニング
function createE27Handler(): EventScriptHandler {
  let bubble: ReturnType<typeof createReliefBubble> | null = null;
  let startPos = new THREE.Vector3();
  let reclined = false;
  let tipped = false;

  return {
    start(ctx) {
      reclined = false;
      tipped = false;
      startPos.copy(ctx.car.getPosition());

      bubble = createReliefBubble();
      bubble.root.position.set(startPos.x, 0.0, startPos.z);
      ctx.eventGroup.add(bubble.root);

      // Keep car at its EXACT stopped position (95.0..98.5m) — zero snap!
      ctx.car.setKinematicMode(true);
      ctx.car.setPosition(startPos.x, 0.0, startPos.z);
      ctx.setCamera({ mode: 'event_front_micro', fov: 46 });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!bubble) return { finished: true };

      bubble.puffs.forEach((p, idx) => {
        p.position.y = 1.45 + idx * 0.34 + ((elapsed * 0.7 + idx * 0.3) % 0.8);
      });

      if (elapsed > 0.55 && !reclined) {
        reclined = true;
        ctx.car.setDriverPose('relief_recline');
        ctx.playSound('seat_recline', 1.0, 1.0);
        ctx.showCallout('「ふぅ〜…助かったぁ…」', 'シートを倒した反動でサイドブレーキ解除！？', 'funny');
      }

      if (elapsed >= 0.65 && elapsed < 2.25) {
        const t = (elapsed - 0.65) / 1.6;
        // Brief backward rock from seat recline, then smooth forward roll from exact startPos.z to cliff lip 100.15m!
        const rockBack = Math.sin(Math.min(1, t * 4) * Math.PI) * -0.18;
        const rollFwd = easeInQuad(t);
        const cz = lerp(startPos.z, 100.15, rollFwd) + rockBack * (1 - rollFwd);
        const brinkT = clamp((cz - 99.1) / 1.05, 0, 1);
        const pitch = -Math.sin(Math.min(1, t * 3.5) * Math.PI) * 0.06 + brinkT * 0.28;
        ctx.car.setPosition(startPos.x, 0.0, cz);
        ctx.car.setRotationEuler(pitch, 0, 0);
        bubble.root.position.set(startPos.x, 0.0, cz);
      } else if (elapsed >= 2.25 && !tipped) {
        tipped = true;
        bubble.root.visible = false;
        ctx.car.setDriverPose('panic');
        ctx.car.setKinematicMode(false);
        ctx.car.setPosition(startPos.x, -0.02, 100.20);
        ctx.car.setVelocity(0, -5.0, 9.0);
        ctx.car.setAngularVelocity(2.4, 0.1, 0.1);
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 60 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 5.2) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E28: 運命の青い蝶々（0.1グラムの悲劇）
function createE28Handler(): EventScriptHandler {
  let butterfly: ReturnType<typeof createBlueButterfly> | null = null;
  let startPos = new THREE.Vector3();
  let brinkZ = 99.35;
  let landed = false;
  let plunged = false;

  return {
    start(ctx) {
      landed = false;
      plunged = false;
      startPos.copy(ctx.car.getPosition());
      brinkZ = Math.max(99.35, startPos.z);

      // Start at EXACT stopped position (no instant snap!) and creep smoothly to brinkZ over 0.45s
      ctx.car.setKinematicMode(true);
      ctx.car.setPosition(startPos.x, 0.0, startPos.z);

      butterfly = createBlueButterfly();
      butterfly.root.scale.setScalar(0.85);
      butterfly.root.position.set(startPos.x + 0.3, 2.2, brinkZ + 1.93);
      ctx.eventGroup.add(butterfly.root);

      ctx.setCamera({
        mode: 'event_front_micro',
        positionOffset: new THREE.Vector3(4.1, 1.45, 3.4),
        lookOffset: new THREE.Vector3(0, 0.55, 0.95),
        fov: 46,
      });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!butterfly) return { finished: true };

      const settleK = easeOutCubic(clamp(elapsed / 0.45, 0, 1));
      const curCarZ = lerp(startPos.z, brinkZ, settleK);
      const hoodTipZ = brinkZ + 1.93;

      const flapSpeed = elapsed >= 1.55 && elapsed < 2.25 ? 3.2 : 18.0;
      const flap = Math.sin(elapsed * flapSpeed) * 0.68;
      butterfly.leftWing.rotation.z = -flap;
      butterfly.rightWing.rotation.z = flap;

      if (elapsed < 1.55) {
        ctx.car.setPosition(startPos.x, 0.0, curCarZ);
        ctx.car.setRotationEuler(0.035 * settleK, 0, 0);

        const k = easeOutCubic(elapsed / 1.55);
        butterfly.root.position.set(
          lerp(startPos.x + 0.3, startPos.x, k) + Math.sin(elapsed * 5.0) * (1 - k) * 0.45,
          lerp(2.2, 0.80, k) + Math.sin(elapsed * 7.0) * (1 - k) * 0.16,
          lerp(hoodTipZ + 0.05, hoodTipZ, k)
        );
      } else if (elapsed < 2.25) {
        if (!landed) {
          landed = true;
          ctx.playSound('butterfly_sparkle', 1.0, 1.0);
          ctx.showCallout('あっ……青い蝶々がボンネットに……', '0.1グラムの悲劇', 'funny');
        }
        ctx.car.setPosition(startPos.x, 0.0, brinkZ);
        ctx.car.setRotationEuler(0.035, 0, 0);
        butterfly.root.position.set(startPos.x, 0.80, hoodTipZ);
      } else if (elapsed < 3.2) {
        ctx.car.setDriverPose('panic');
        const k = easeInQuad((elapsed - 2.25) / 0.95);
        const pitch = lerp(0.035, Math.PI * 0.48, k);
        const cz = lerp(brinkZ, 100.95, k);
        const cy = lerp(0.0, -1.2, k);
        ctx.car.setPosition(startPos.x, cy, cz);
        ctx.car.setRotationEuler(pitch, 0, 0);

        butterfly.root.position.y += dt * 1.8;
        butterfly.root.position.z += dt * 0.7;
      } else if (!plunged) {
        plunged = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setVelocity(0, -9.5, 4.5);
        ctx.car.setAngularVelocity(1.2, 0.1, 0.1);
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 60 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 5.5) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

export function createZoneDHandlers(): Record<string, EventScriptHandler> {
  return {
    E22: createE22Handler(),
    E23: createE23Handler(),
    E24: createE24Handler(),
    E25: createE25Handler(),
    E26: createE26Handler(),
    E27: createE27Handler(),
    E28: createE28Handler(),
  };
}
