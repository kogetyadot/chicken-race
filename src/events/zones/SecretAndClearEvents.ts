import * as THREE from 'three';
import type { EventScriptResult } from '../../contracts';
import {
  applyCliffFailsafe,
  calcChasmArcVz,
  clamp,
  createAngryBoulder,
  createSlotMachineAndCoin,
  createStartSpringBumper,
  easeInQuad,
  easeOutBack,
  easeOutCubic,
  isCarPlunged,
  lerp,
  type EventScriptHandler,
} from '../EventPropsFactory';

const _p = new THREE.Vector3();
const _v = new THREE.Vector3();

// E29: パニック・バックギア大射出
function createE29Handler(): EventScriptHandler {
  let bumper: ReturnType<typeof createStartSpringBumper> | null = null;
  let startPos = new THREE.Vector3();
  let beepTimer = 0;
  let catapulted = false;
  let plungeCam = false;

  return {
    start(ctx) {
      beepTimer = 0;
      catapulted = false;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());

      bumper = createStartSpringBumper();
      bumper.root.position.set(0, 0, -2.2);
      ctx.eventGroup.add(bumper.root);

      ctx.car.setKinematicMode(true);
      ctx.car.setDriverPose('panic');
      ctx.playSound('reverse_beep', 1.0, 1.0);
      ctx.showCallout('バックギア暴走でスタート地点へ逆走！？', 'ピーッ！ピーッ！ピーッ！', 'danger');
      ctx.setCamera({ mode: 'event_wide', fov: 60 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!bumper) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      beepTimer += dt;
      if (!catapulted && beepTimer >= 0.28) {
        beepTimer = 0;
        ctx.playSound('reverse_beep', 1.05, 0.9);
      }

      if (elapsed < 1.15) {
        const k = easeInQuad(elapsed / 1.15);
        const cz = lerp(startPos.z, 0.6, k);
        const cx = lerp(startPos.x, 0, Math.min(1, elapsed / 0.45));
        ctx.car.setPosition(cx, 0.0, cz);
        ctx.car.setRotationEuler(-0.02, 0, 0);
        ctx.world.emitBurst('smoke', new THREE.Vector3(cx, 0.3, cz + 1.5), 3);
      } else if (elapsed < 1.32) {
        const comp = (elapsed - 1.15) / 0.17;
        bumper.coils.scale.z = lerp(1.0, 0.28, comp);
        ctx.car.setPosition(0, 0.0, lerp(0.6, -0.4, comp));
        ctx.car.setRotationEuler(-0.03 * comp, 0, 0);
      } else if (!catapulted) {
        catapulted = true;
        bumper.coils.scale.z = 1.45;
        ctx.car.setRotationEuler(0, 0, 0);
        ctx.car.setKinematicMode(false);
        ctx.car.setPosition(0, 0.45, 0.0);
        ctx.car.setVelocity(0, 30.5, calcChasmArcVz(0.0, 30.5, 120.0));
        ctx.car.setAngularVelocity(-2.8, 0, 0);

        ctx.playSound('spring_boing', 0.9, 1.0);
        ctx.addScreenShake(0.92);
        ctx.flashScreen('#fef08a', 110);
        ctx.showCallout('スタート台の巨大バネで大射出！！', '100mを一気に飛び越え谷底へ！', 'funny');
      } else {
        const t = elapsed - 1.32;
        bumper.coils.scale.z = 1 + Math.exp(-t * 5) * Math.sin(t * 25) * 0.4;
      }

      if (!plungeCam && carPos.z > 94) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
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

// E30: 騒音厳禁！お怒り大落石
function createE30Handler(): EventScriptHandler {
  let boulder: THREE.Group | null = null;
  let startPos = new THREE.Vector3();
  let smashed = false;
  let plungeCam = false;

  return {
    start(ctx) {
      smashed = false;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());

      boulder = createAngryBoulder();
      boulder.position.set(startPos.x, 34.0, startPos.z - 2.2);
      ctx.eventGroup.add(boulder);

      ctx.playSound('rock_crack', 0.85, 1.0);
      ctx.showCallout('クラクション騒音に渓谷のヌシが激怒！！', '頭上から眉毛つき大岩が落下！', 'danger');
      ctx.setCamera({ mode: 'event_low_angle', fov: 60 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!boulder) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.65) {
        const k = easeInQuad(elapsed / 0.65);
        boulder.position.y = lerp(34.0, 3.0, k);
      } else if (!smashed) {
        smashed = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');
        ctx.car.triggerCarBreakapart(0.85);

        const vy = 27.2;
        const vz = calcChasmArcVz(startPos.z, vy, 118.0);

        ctx.car.setPosition(startPos.x, 0.45, startPos.z + 0.2);
        ctx.car.setVelocity(0, vy, vz);
        ctx.car.setAngularVelocity(3.4, 0.9, 0.7);

        ctx.playSound('car_crash_heavy', 0.85, 1.0);
        ctx.playSound('explosion_boom', 1.1, 0.85);
        ctx.addScreenShake(0.95);
        ctx.flashScreen('#ffffff', 110);
        ctx.world.emitBurst('dust', new THREE.Vector3(startPos.x, 1.0, startPos.z - 1.5), 32);
        ctx.setCamera({ mode: 'event_wide', fov: 62 });
      } else {
        boulder.position.z += dt * 18;
        boulder.rotation.x += dt * 5.5;
      }

      if (!plungeCam && carPos.z > 94) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.9) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setDriverPose('normal');
    },
  };
}

// E31: ポンピングブレーキ大共振ホッピング
function createE31Handler(): EventScriptHandler {
  let startPos = new THREE.Vector3();
  let hopIdx = -1;
  let released = false;
  const heights = [1.4, 3.6, 7.2, 13.5];
  const hopDur = 0.68;

  return {
    start(ctx) {
      hopIdx = -1;
      released = false;
      startPos.copy(ctx.car.getPosition());
      ctx.car.setKinematicMode(true);
      ctx.car.setDriverPose('panic');
      ctx.showCallout('サスペンション固有振動数に突入！？', 'ボヨン・ボヨン・大共振ホッピング！', 'funny');
      ctx.setCamera({ mode: 'event_wide', fov: 60 });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      const idx = Math.floor(elapsed / hopDur);

      if (idx < 4) {
        if (idx !== hopIdx) {
          hopIdx = idx;
          ctx.playSound('spring_boing', 0.85 + idx * 0.16, 0.95);
          ctx.addScreenShake(0.22 + idx * 0.12);
          const curZ = lerp(startPos.z, 104.0, idx / 4);
          ctx.world.emitBurst('sparks', new THREE.Vector3(0, 0.2, Math.min(99.5, curZ)), 12);
        }
        const localT = (elapsed - idx * hopDur) / hopDur;
        const z0 = lerp(startPos.z, 105.0, idx / 4);
        const z1 = lerp(startPos.z, 105.0, (idx + 1) / 4);
        const cz = lerp(z0, z1, localT);
        const cx = lerp(startPos.x, 0, clamp(elapsed / 1.5, 0, 1));
        const cy = Math.sin(localT * Math.PI) * heights[idx];
        const pitch = -Math.cos(localT * Math.PI) * (0.18 + idx * 0.08);

        ctx.car.setPosition(cx, cy, cz);
        ctx.car.setRotationEuler(pitch, 0, 0);
      } else if (!released) {
        released = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setPosition(0, 0.05, 105.05);
        ctx.car.setVelocity(0, -6.0, 22.0);
        ctx.car.setAngularVelocity(2.4, 0.4, 0.2);
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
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

// E32: 摩擦熱限界・タイヤ発火ロケット
function createE32Handler(): EventScriptHandler {
  let ignited = false;
  let plungeCam = false;
  let fxTimer = 0;

  return {
    start(ctx) {
      ignited = false;
      plungeCam = false;
      fxTimer = 0;
      ctx.car.setKinematicMode(false);
      ctx.car.setCarVisualEffect('tire_fire', 1.0);
      ctx.car.setDriverPose('panic');
      ctx.showCallout('タイヤ温度 999℃ 突破！！', 'リアタイヤがロケット着火寸前！', 'danger');
      ctx.setCamera({
        mode: 'event_low_angle',
        positionOffset: new THREE.Vector3(3.4, 1.35, -4.6),
        lookOffset: new THREE.Vector3(0, 0.65, 0.8),
        fov: 54,
      });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      const carPos = ctx.car.getPosition(_p);
      fxTimer += dt;

      if (elapsed < 0.65) {
        if (fxTimer > 0.1) {
          fxTimer = 0;
          ctx.world.emitBurst('smoke', new THREE.Vector3(carPos.x, 0.4, carPos.z - 1.5), 6);
        }
      } else {
        if (!ignited) {
          ignited = true;
          ctx.playSound('rocket_ignite', 1.0, 1.0);
          ctx.playSound('explosion_boom', 1.2, 0.85);
          ctx.addScreenShake(0.9);
          ctx.flashScreen('#ffedd5', 110);
          ctx.showCallout('点火！！マッハ暴走ロケット！！', 'サイドブレーキごと音速突破！', 'danger');
          ctx.setCamera({ mode: 'drive_chase', fov: 68 });
        }

        if (carPos.z < 103.0) {
          ctx.car.setVelocity((0 - carPos.x) * 2.0, 1.2, 65.0);
        }
        if (fxTimer > 0.06) {
          fxTimer = 0;
          ctx.world.emitBurst('fire', new THREE.Vector3(carPos.x, 0.5, carPos.z - 1.8), 10);
        }
      }

      if (!plungeCam && carPos.z > 98.0) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 66 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.6) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setCarVisualEffect('none', 0);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E33: スタート拒否への鉄槌アーチ
function createE33Handler(): EventScriptHandler {
  let batted = false;
  let plungeCam = false;

  return {
    start(ctx) {
      batted = false;
      plungeCam = false;
      ctx.playSound('wood_creak', 0.85, 1.0);
      ctx.showCallout('「1mも走らんのかーーい！！」', 'スタートゲートが怒りの転倒！', 'funny');
      ctx.setCamera({
        mode: 'event_wide',
        positionOffset: new THREE.Vector3(9.5, 5.5, -7.5),
        fov: 60,
      });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.55) {
        // Slight wind-up creak
        const back = Math.sin((elapsed / 0.55) * Math.PI) * -0.08;
        ctx.world.setStartArchTip(back);
      } else if (elapsed < 0.88) {
        const k = easeInQuad((elapsed - 0.55) / 0.33);
        ctx.world.setStartArchTip(lerp(0, Math.PI * 0.49, k));
        if (k >= 0.82 && !batted) {
          batted = true;
          ctx.car.setKinematicMode(false);
          ctx.car.setDriverPose('panic');
          ctx.car.triggerCarBreakapart(0.75);
          ctx.car.setPosition(carPos.x, 0.45, carPos.z + 0.2);
          // Bat 110m+ forward right over the z = 100m cliff!
          ctx.car.setVelocity(0, 23.5, 57.5);
          ctx.car.setAngularVelocity(-3.5, 0.7, 0.5);

          ctx.playSound('metal_clang', 0.8, 1.0);
          ctx.playSound('car_crash_heavy', 0.9, 1.0);
          ctx.addScreenShake(0.95);
          ctx.flashScreen('#ffffff', 120);
          ctx.world.emitBurst('sparks', new THREE.Vector3(0, 1.5, 1.0), 32);
        }
      } else {
        ctx.world.setStartArchTip(Math.PI * 0.5);
      }

      if (!plungeCam && carPos.z > 94) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.9) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.world.setStartArchTip(0);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E34: 奇跡の77.7m大当たりコイン津波
function createE34Handler(): EventScriptHandler {
  let slot: ReturnType<typeof createSlotMachineAndCoin> | null = null;
  let coins: { mesh: THREE.Mesh; vx: number; vz: number; z: number; x: number; y: number }[] = [];
  let startPos = new THREE.Vector3();
  let jackpotPlayed = false;
  let spawnedCoins = 0;
  let plungeCam = false;

  return {
    start(ctx) {
      coins = [];
      jackpotPlayed = false;
      spawnedCoins = 0;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());

      slot = createSlotMachineAndCoin();
      slot.machine.position.set(startPos.x, -6.5, startPos.z - 5.2);
      ctx.eventGroup.add(slot.machine);

      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('cheer');
      ctx.showCallout('77.7m ピタリ賞！！', '砂漠から巨大スロットマシン出現！', 'miracle');
      ctx.setCamera({ mode: 'event_wide', fov: 58 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!slot) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.65) {
        slot.machine.position.y = lerp(-6.5, 0, easeOutBack(elapsed / 0.65));
        slot.reels.forEach((r, i) => {
          r.rotation.x += dt * (22 + i * 5);
        });
      } else {
        if (!jackpotPlayed) {
          jackpotPlayed = true;
          ctx.playSound('slot_jackpot', 1.0, 1.0);
          ctx.playSound('coin_shower', 1.0, 1.0);
          ctx.flashScreen('#fef08a', 110);
          ctx.car.setDriverPose('panic');
          ctx.showCallout('7・7・7 大当たり！！', '金貨の津波で崖まで押し流される！', 'funny');
        }

        // Flood 60 shiny gold coins (visual river + physics coins)
        while (spawnedCoins < 60 && spawnedCoins < Math.floor((elapsed - 0.65) * 48)) {
          const c = slot.makeCoin();
          const cx = startPos.x + (ctx.rng() - 0.5) * 3.8;
          const cy = 2.6 + ctx.rng() * 1.4;
          const cz = startPos.z - 3.6;
          c.position.set(cx, cy, cz);
          ctx.eventGroup.add(c);

          if (spawnedCoins % 5 === 0) {
            ctx.car.spawnDynamicProp({
              mesh: c,
              shape: 'sphere',
              radius: 0.7,
              position: [cx, cy, cz],
              velocity: [0, 2.0, 36],
              mass: 350,
              restitution: 0.5,
            });
          } else {
            coins.push({
              mesh: c,
              x: cx,
              y: cy,
              z: cz,
              vx: (ctx.rng() - 0.5) * 2.5,
              vz: 30 + ctx.rng() * 10,
            });
          }
          spawnedCoins++;
        }

        for (const c of coins) {
          c.z += c.vz * dt;
          c.x += c.vx * dt;
          c.y = c.z > 100.5 ? c.y - dt * 16 : Math.max(0.75, c.y - dt * 4.5);
          c.mesh.position.set(c.x, c.y, c.z);
          c.mesh.rotation.y += dt * 10;
        }

        if (Math.floor(elapsed * 16) % 3 === 0) {
          ctx.world.emitBurst('coins', new THREE.Vector3(carPos.x, 1.5, carPos.z - 1.2), 6);
        }

        if (carPos.z < 101.8) {
          ctx.car.setVelocity((0 - carPos.x) * 1.5, 0.4, 28.0);
        }
      }

      if (!plungeCam && carPos.z > 95) {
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

// E35: 普通にブレーキ間に合わず転落 (Late-brake cliff skid)
function createE35Handler(): EventScriptHandler {
  let restoredSpeed = false;

  return {
    start(ctx) {
      restoredSpeed = false;
      const carPos = ctx.car.getPosition(_p);
      const curVel = ctx.car.getVelocity(_v);

      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('panic');
      ctx.car.triggerCarBreakapart(0.45);
      ctx.car.setVelocity(curVel.x * 0.4, Math.min(curVel.y, -1.5), Math.max(curVel.z, 15.0));
      ctx.car.setAngularVelocity(1.9, 0.35, 0.25);

      const noBrakeDive = ctx.telemetry.brakePressCount === 0;
      if (noBrakeDive) {
        ctx.playSound('wind_howl', 1.05, 0.9);
      } else {
        ctx.playSound('brake_squeal_hit', 0.95, 0.9);
      }
      ctx.playSound('fall_whistle', 1.0, 1.0);
      ctx.addScreenShake(0.55);
      if (!noBrakeDive) {
        ctx.world.emitBurst('smoke', new THREE.Vector3(carPos.x, 0.2, 100.0), 22);
      }
      ctx.world.emitBurst('sparks', new THREE.Vector3(carPos.x, 0.2, 100.0), 18);
      ctx.showCallout(
        noBrakeDive ? 'ノーブレーキで100m突破！！' : 'ブレーキ間に合わず！！',
        noBrakeDive ? '当然そのまま70mの断崖絶壁へダイブ！' : '100mライン突破・断崖ダイブ！',
        'danger'
      );
      ctx.setCamera({ mode: 'cliff_plunge', timeScale: 0.62, fov: 62, shakeTrauma: 0.4 });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!restoredSpeed && elapsed > 0.65) {
        restoredSpeed = true;
        ctx.setCamera({ mode: 'cliff_plunge', timeScale: 1.0, fov: 64 });
      }
      const done = applyCliffFailsafe(elapsed, ctx, 3.8) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.setCamera({ mode: 'cliff_plunge', timeScale: 1.0 });
      ctx.car.setDriverPose('normal');
    },
  };
}

// E36: 【真の結末】ノーブレーキ・奇跡の生還 (TRUE CLEAR)
function createE36Handler(): EventScriptHandler {
  let startPos = new THREE.Vector3();
  let landed = false;
  let landedAt = 0;
  let slowMoCleared = false;
  let confettiTimer = 0;
  const flightDuration = 1.95;

  return {
    start(ctx) {
      landed = false;
      landedAt = 0;
      slowMoCleared = false;
      confettiTimer = 0;
      startPos.copy(ctx.car.getPosition());

      // Smooth guided ballistic arc from cliff edge (z=100, y=0.5) to Miracle Mesa (z=150, y=-22.0)
      ctx.car.setKinematicMode(true);
      ctx.car.setDriverPose('panic');
      ctx.playSound('wind_howl', 1.15, 0.85);
      ctx.addScreenShake(0.4);
      ctx.world.emitBurst('sparks', new THREE.Vector3(startPos.x, 0.3, 100.0), 24);
      ctx.showCallout('ノーブレーキ最高速で大空へ！！', '……えっ、谷底に秘密の滑走路！？', 'miracle');
      ctx.setCamera({ mode: 'miracle_leap', timeScale: 0.55, fov: 64 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!slowMoCleared && elapsed >= 0.65 && !landed) {
        slowMoCleared = true;
        ctx.setCamera({ mode: 'miracle_leap', timeScale: 1.0, fov: 62 });
      }

      if (!landed) {
        const k = clamp(elapsed / flightDuration, 0, 1);
        const cx = lerp(startPos.x, 0, easeOutCubic(k));
        const cz = lerp(Math.max(100.0, startPos.z), 150.0, k);
        // Parabolic leap peaking around y = +4.2m before dropping onto Miracle Mesa y = -22.0m
        const linearY = lerp(startPos.y, -22.0, k);
        const arcBoost = Math.sin(k * Math.PI) * 9.5;
        const cy = linearY + arcBoost;
        const pitch = lerp(-0.14, 0.16, k) * (1 - Math.pow(k, 4));

        ctx.car.setPosition(cx, cy, cz);
        ctx.car.setRotationEuler(pitch, 0, 0);

        if (k >= 1.0) {
          landed = true;
          landedAt = elapsed;
          ctx.car.setDriverPose('cheer');
          ctx.playSound('car_crash_light', 1.1, 0.75);
          ctx.playSound('true_clear_fanfare', 1.0, 1.0);
          ctx.playSound('confetti_pop', 1.0, 1.0);
          ctx.addScreenShake(0.6);
          ctx.flashScreen('#fffbeb', 150);

          const tdPos = new THREE.Vector3(0, -21.8, 150.0);
          ctx.world.emitBurst('confetti', tdPos, 50);
          ctx.world.emitBurst('sparks', tdPos, 24);
          ctx.world.setMiracleLandingCelebration(true, 0);
          ctx.showCallout('MIRACLE TOUCHDOWN!! ', '【真の結末】ノーブレーキ奇跡の生還！', 'miracle');
          ctx.setCamera({ mode: 'miracle_celebration', timeScale: 1.0, fov: 54 });
        }
        return { finished: false };
      }

      // Post-touchdown heroic rollout & 2.6s celebration on Miracle Mesa (z = 150 -> 158, y = -22.0)
      const celebElapsed = elapsed - landedAt;
      const rollK = easeOutCubic(clamp(celebElapsed / 1.1, 0, 1));
      const rollZ = lerp(150.0, 158.0, rollK);
      ctx.car.setPosition(0, -22.0, rollZ);
      ctx.car.setRotationEuler(0, lerp(0, 0.32, rollK), 0);

      ctx.world.setMiracleLandingCelebration(true, celebElapsed);

      confettiTimer += dt;
      if (confettiTimer >= 0.45) {
        confettiTimer = 0;
        ctx.playSound('confetti_pop', 0.95 + ctx.rng() * 0.2, 0.75);
        ctx.world.emitBurst('confetti', new THREE.Vector3(0, -19.5, rollZ), 28);
      }

      return { finished: celebElapsed >= 2.6 };
    },
    dispose(ctx) {
      ctx.car.setKinematicMode(false);
    },
  };
}

export function createSecretAndClearHandlers(): Record<string, EventScriptHandler> {
  return {
    E29: createE29Handler(),
    E30: createE30Handler(),
    E31: createE31Handler(),
    E32: createE32Handler(),
    E33: createE33Handler(),
    E34: createE34Handler(),
    E35: createE35Handler(),
    E36: createE36Handler(),
  };
}
