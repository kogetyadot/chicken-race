import * as THREE from 'three';
import type { EventScriptResult } from '../../contracts';
import {
  applyCliffFailsafe,
  calcChasmArcVz,
  clamp,
  createFlamingMeteor,
  createGiantCondor,
  createGiantMole,
  createMagnetHelicopter,
  createRailroadCrossingAndTrain,
  createShadowDisc,
  createTrafficVehicle,
  easeInOutCubic,
  easeInQuad,
  easeOutBack,
  easeOutCubic,
  isCarPlunged,
  lerp,
  type CondorRig,
  type EventScriptHandler,
  type MagnetHeliRig,
  type TrafficVariant,
} from '../EventPropsFactory';

const _p = new THREE.Vector3();

// E01: 怒涛の12台玉突き大渋滞
function createE01Handler(): EventScriptHandler {
  let spawned = 0;
  let nextSpawnAt = 0.05;
  let brokeApart = false;
  let plungeCamSet = false;
  const variants: TrafficVariant[] = ['taxi', 'sedan', 'minibus', 'dumptruck'];
  const colors = [0xef4444, 0x3b82f6, 0xa855f7, 0xf97316, 0xec4899, 0x14b8a6];

  return {
    start(ctx) {
      spawned = 0;
      nextSpawnAt = 0.04;
      brokeApart = false;
      plungeCamSet = false;
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('panic');
      ctx.playSound('horn_honk', 0.92, 0.9);
      ctx.showCallout('後続車12台・ブレーキ故障！！', '玉突き強制押送スタート！', 'danger');
      ctx.setCamera({
        mode: 'event_wide',
        positionOffset: new THREE.Vector3(6.5, 4.5, -9.0),
        fov: 58,
      });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      const carPos = ctx.car.getPosition(_p);

      if (spawned < 12 && elapsed >= nextSpawnAt) {
        const variant = variants[spawned % variants.length];
        const col = colors[spawned % colors.length];
        const { root, halfExtents } = createTrafficVehicle(variant, col);
        const laneX = (ctx.rng() - 0.5) * 2.2;
        const spawnZ = Math.min(carPos.z - 5.2, carPos.z - 3.8 - (spawned % 2) * 2.2);
        ctx.eventGroup.add(root);
        ctx.car.spawnDynamicProp({
          mesh: root,
          shape: 'box',
          halfExtents,
          position: [laneX, halfExtents[1] + 0.12, spawnZ],
          velocity: [0, 0.5, 58 + spawned * 1.8],
          mass: variant === 'dumptruck' ? 2600 : 1500,
          restitution: 0.35,
          friction: 0.15,
        });

        ctx.playSound(
          spawned % 3 === 0 ? 'car_crash_heavy' : 'car_crash_light',
          0.9 + ctx.rng() * 0.22,
          0.85
        );
        ctx.addScreenShake(spawned === 0 ? 0.65 : 0.32);
        ctx.world.emitBurst('sparks', new THREE.Vector3(carPos.x, 0.7, carPos.z - 1.8), 14);

        if (spawned === 3 && !brokeApart) {
          brokeApart = true;
          ctx.car.triggerCarBreakapart(0.65);
        }

        spawned++;
        nextSpawnAt = elapsed + 0.21;
      }

      // Continuous pileup push ensuring steady acceleration past z = 102m
      if (carPos.z < 102.0 && elapsed > 0.14) {
        const targetVz = Math.min(46, 22 + elapsed * 14);
        ctx.car.setVelocity((0 - carPos.x) * 1.4, Math.max(-2, ctx.car.getVelocity().y), targetVz);
      }

      if (!plungeCamSet && carPos.z > 94.0) {
        plungeCamSet = true;
        ctx.playSound('fall_whistle', 1.0, 0.9);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 62, shakeTrauma: 0.35 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.6) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setDriverPose('normal');
    },
  };
}

// E02: 怪鳥コンドルの即日配達
function createE02Handler(): EventScriptHandler {
  let condor: CondorRig | null = null;
  let shadow: THREE.Mesh | null = null;
  let startPos = new THREE.Vector3();
  let phase: 'shadow' | 'carry' | 'hover' | 'drop' = 'shadow';

  return {
    start(ctx) {
      phase = 'shadow';
      startPos.copy(ctx.car.getPosition());
      condor = createGiantCondor();
      condor.root.position.set(0, 26, startPos.z - 22);
      shadow = createShadowDisc(3.8);
      shadow.position.set(startPos.x, 0.05, startPos.z);
      shadow.scale.setScalar(0.2);
      ctx.eventGroup.add(condor.root, shadow);

      ctx.playSound('bird_screech', 1.0, 0.95);
      ctx.showCallout('上空から巨大な影…！？', '怪鳥コンドル急降下！', 'danger');
      ctx.setCamera({ mode: 'event_low_angle', fov: 56 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!condor || !shadow) return { finished: true };

      // Articulated wing flapping
      const flap = Math.sin(elapsed * (phase === 'hover' ? 18 : 12)) * 0.52;
      condor.leftWing.rotation.z = -flap;
      condor.rightWing.rotation.z = flap;

      if (elapsed < 0.85) {
        const k = easeInQuad(elapsed / 0.85);
        shadow.scale.setScalar(lerp(0.2, 1.35, k));
        condor.root.position.set(
          lerp(-6, startPos.x, k),
          lerp(24, 3.1, k),
          lerp(startPos.z - 20, startPos.z, k)
        );
      } else if (elapsed < 2.85) {
        if (phase === 'shadow') {
          phase = 'carry';
          shadow.visible = false;
          ctx.car.setKinematicMode(true);
          ctx.car.setDriverPose('panic');
          ctx.playSound('metal_clang', 1.1, 0.8);
          ctx.playSound('wing_flap', 0.95, 0.9);
          ctx.addScreenShake(0.5);
          ctx.setCamera({ mode: 'event_wide', fov: 58 });
        }
        const k = easeInOutCubic((elapsed - 0.85) / 2.0);
        const cx = lerp(startPos.x, 0, k);
        const cy = lerp(0.0, 14.5, easeOutCubic(k));
        const cz = lerp(startPos.z, 108.5, k);
        ctx.car.setPosition(cx, cy, cz);
        ctx.car.setRotationEuler(Math.sin(elapsed * 5) * 0.08, 0, Math.cos(elapsed * 4) * 0.09);
        condor.root.position.set(cx, cy + 2.45, cz);
      } else if (elapsed < 3.35) {
        if (phase === 'carry') {
          phase = 'hover';
          ctx.playSound('bird_screech', 1.18, 0.85);
          ctx.showCallout('即日配達・完了！', '※崖の上空でお届けします', 'funny');
        }
        const bob = Math.sin(elapsed * 14) * 0.25;
        ctx.car.setPosition(0, 14.5 + bob, 108.5);
        condor.root.position.set(0, 16.95 + bob, 108.5);
      } else {
        if (phase !== 'drop') {
          phase = 'drop';
          ctx.car.setKinematicMode(false);
          ctx.car.setVelocity(0, -4.5, 3.5);
          ctx.car.setAngularVelocity(1.9, 0.5, 0.8);
          ctx.playSound('fall_whistle', 1.0, 0.95);
          ctx.setCamera({ mode: 'cliff_plunge', fov: 62 });
        }
        condor.root.position.y += dt * 14;
        condor.root.position.z += dt * 18;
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

// E03: 動く歩道ハイウェイ
function createE03Handler(): EventScriptHandler {
  let beltSpeed = 0;
  let launched = false;
  let sparkTimer = 0;

  return {
    start(ctx) {
      beltSpeed = 0;
      launched = false;
      sparkTimer = 0;
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('panic');
      ctx.playSound('conveyor_buzzer', 1.0, 0.95);
      ctx.world.setConveyorMode(true, 4);
      ctx.showCallout('ベルトコンベア起動！！', '強制出荷モードに移行します', 'danger');
      ctx.setCamera({ mode: 'event_low_angle', fov: 56 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      const carPos = ctx.car.getPosition(_p);
      beltSpeed = clamp(elapsed * 32, 6, 48);
      ctx.world.setConveyorMode(true, beltSpeed);

      sparkTimer += dt;
      if (carPos.z < 100.2) {
        ctx.car.setVelocity((0 - carPos.x) * 2.0, ctx.car.getVelocity().y, beltSpeed);
        if (sparkTimer > 0.14) {
          sparkTimer = 0;
          ctx.world.emitBurst('sparks', new THREE.Vector3(carPos.x, 0.15, carPos.z - 1.2), 8);
        }
      } else if (!launched) {
        launched = true;
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.6) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.world.setConveyorMode(false, 0);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E04: 巨大モグラのアッパーカット
function createE04Handler(): EventScriptHandler {
  let mole: THREE.Group | null = null;
  let startPos = new THREE.Vector3();
  let erupted = false;
  let cliffCam = false;

  return {
    start(ctx) {
      erupted = false;
      cliffCam = false;
      startPos.copy(ctx.car.getPosition());
      mole = createGiantMole();
      mole.position.set(startPos.x, -6.2, startPos.z);
      ctx.eventGroup.add(mole);

      ctx.playSound('mole_dig', 1.0, 0.95);
      ctx.addScreenShake(0.35);
      ctx.showCallout('足元の地面が隆起…！？', '地中から超巨大モグラ接近！', 'danger');
      ctx.setCamera({ mode: 'event_low_angle', fov: 58 });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!mole) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.65) {
        ctx.world.emitBurst('dust', new THREE.Vector3(startPos.x, 0.1, startPos.z), 4);
        mole.position.y = lerp(-6.2, -3.8, elapsed / 0.65);
      } else if (!erupted) {
        erupted = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');
        // Exact g = 18.0 ballistic arc to soar cleanly past z = 106m from startPos.z (~12m)
        const vy = 29.8;
        const vz = calcChasmArcVz(startPos.z, vy, 118.0);
        ctx.car.setPosition(startPos.x, 0.45, startPos.z + 0.15);
        ctx.car.setVelocity(0, vy, vz);
        ctx.car.setAngularVelocity(-2.6, 0.6, 0.4);

        ctx.playSound('spring_boing', 0.85, 1.0);
        ctx.playSound('car_crash_heavy', 1.05, 0.85);
        ctx.addScreenShake(0.88);
        ctx.flashScreen('#fff3b0', 110);
        ctx.world.emitBurst('dust', new THREE.Vector3(startPos.x, 0.8, startPos.z), 28);
        ctx.setCamera({ mode: 'event_wide', fov: 62 });
      }

      if (erupted) {
        const popT = clamp((elapsed - 0.65) / 0.35, 0, 1);
        mole.position.y = lerp(-3.8, 0.0, easeOutBack(popT));
      }

      if (!cliffCam && carPos.z > 92) {
        cliffCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.9);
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

// E05: ピンポイント後方隕石
function createE05Handler(): EventScriptHandler {
  let props: ReturnType<typeof createFlamingMeteor> | null = null;
  let impactZ = 10;
  let impacted = false;
  let plungeCam = false;

  return {
    start(ctx) {
      impacted = false;
      plungeCam = false;
      const carPos = ctx.car.getPosition(_p);
      impactZ = carPos.z - 6.5;

      props = createFlamingMeteor();
      props.target.position.set(carPos.x, 0.03, impactZ);
      props.meteor.position.set(carPos.x - 4, 46, impactZ - 28);
      props.shockwave.position.set(carPos.x, 0.6, impactZ);
      ctx.eventGroup.add(props.target, props.meteor, props.shockwave);

      ctx.playSound('meteor_whistle', 1.0, 0.95);
      ctx.showCallout('背後に落下予測サークル！？', 'ピンポイント小惑星接近中！', 'danger');
      ctx.setCamera({
        mode: 'event_wide',
        positionOffset: new THREE.Vector3(8, 5, -10),
        fov: 60,
      });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!props) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.92) {
        const k = easeInQuad(elapsed / 0.92);
        props.target.scale.setScalar(1 + Math.sin(elapsed * 28) * 0.12);
        props.meteor.position.set(
          lerp(carPos.x - 4, carPos.x, k),
          lerp(46, 1.2, k),
          lerp(impactZ - 28, impactZ, k)
        );
        props.meteor.rotation.x += 0.12;
        props.meteor.rotation.y += 0.09;
      } else if (!impacted) {
        impacted = true;
        props.meteor.visible = false;
        props.target.visible = false;
        props.shockwave.visible = true;

        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');
        ctx.car.triggerCarBreakapart(0.85);
        ctx.car.setPosition(carPos.x, 0.45, carPos.z + 0.15);
        ctx.car.setVelocity(0, 28.2, calcChasmArcVz(carPos.z, 28.2, 118.0));
        ctx.car.setAngularVelocity(3.2, 0.8, 1.1);

        ctx.playSound('explosion_boom', 0.95, 1.0);
        ctx.addScreenShake(0.95);
        ctx.flashScreen('#ffdd99', 140);
        ctx.world.emitBurst('fire', new THREE.Vector3(carPos.x, 1.0, impactZ), 32);
        ctx.world.emitBurst('smoke', new THREE.Vector3(carPos.x, 1.8, impactZ), 24);
      } else {
        const st = clamp((elapsed - 0.92) / 0.75, 0, 1);
        props.shockwave.scale.setScalar(1 + st * 14);
        const mat = props.shockwave.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.9 * (1 - st);
      }

      if (!plungeCam && carPos.z > 94) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.9);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.7) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setDriverPose('normal');
    },
  };
}

// E06: 電磁石ヘリのバッテリー切れ
function createE06Handler(): EventScriptHandler {
  let heli: MagnetHeliRig | null = null;
  let startPos = new THREE.Vector3();
  let stage: 'descend' | 'carry' | 'low_bat' | 'dropped' = 'descend';

  return {
    start(ctx) {
      stage = 'descend';
      startPos.copy(ctx.car.getPosition());
      heli = createMagnetHelicopter();
      heli.root.position.set(startPos.x, 22, startPos.z - 12);
      ctx.eventGroup.add(heli.root);

      ctx.playSound('heli_rotor', 1.0, 0.9);
      ctx.showCallout('電磁石ヘリ飛来！', '違法車両を回収しまーす', 'funny');
      ctx.setCamera({ mode: 'event_wide', fov: 58 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!heli) return { finished: true };

      heli.mainRotor.rotation.y += dt * 28;
      heli.tailRotor.rotation.x += dt * 34;

      if (elapsed < 0.85) {
        const k = easeOutCubic(elapsed / 0.85);
        heli.root.position.set(
          startPos.x,
          lerp(22, 6.0, k),
          lerp(startPos.z - 12, startPos.z, k)
        );
      } else if (elapsed < 2.8) {
        if (stage === 'descend') {
          stage = 'carry';
          ctx.car.setKinematicMode(true);
          ctx.car.setDriverPose('panic');
          ctx.playSound('metal_clang', 0.95, 0.95);
          ctx.playSound('magnet_hum', 1.0, 0.85);
          ctx.addScreenShake(0.42);
        }
        const k = easeInOutCubic((elapsed - 0.85) / 1.95);
        const cx = lerp(startPos.x, 0, k);
        const cy = lerp(0.0, 13.5, easeOutCubic(k));
        const cz = lerp(startPos.z, 107.5, k);
        ctx.car.setPosition(cx, cy, cz);
        ctx.car.setRotationEuler(0.06 * Math.sin(elapsed * 6), 0, 0.05 * Math.cos(elapsed * 5));
        heli.root.position.set(cx, cy + 5.35, cz);

        // Drain battery bar
        const rem = clamp(1 - k * 0.85, 0.12, 1);
        heli.batteryFill.scale.x = rem;
        const bMat = heli.batteryFill.material as THREE.MeshBasicMaterial;
        bMat.color.setHex(rem < 0.35 ? 0xef4444 : 0xfacc15);
      } else if (elapsed < 3.35) {
        if (stage === 'carry') {
          stage = 'low_bat';
          ctx.playSound('power_down', 1.0, 1.0);
          ctx.showCallout('あっ、充電切れ…（0%）', '磁力オフ！さようなら〜', 'danger');
        }
        heli.batteryFill.visible = Math.floor(elapsed * 16) % 2 === 0;
        ctx.car.setPosition(0, 13.5, 107.5);
        heli.root.position.set(0, 18.85, 107.5);
      } else {
        if (stage !== 'dropped') {
          stage = 'dropped';
          heli.batteryFill.visible = false;
          ctx.car.setKinematicMode(false);
          ctx.car.setVelocity(0, -4.0, 2.5);
          ctx.car.setAngularVelocity(1.5, 0.9, -0.7);
          ctx.playSound('fall_whistle', 1.0, 0.95);
          ctx.setCamera({ mode: 'cliff_plunge', fov: 62 });
        }
        heli.root.position.y += dt * 8;
        heli.root.position.x += dt * 10;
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

// E07: 幻の渓谷暴走機関車
function createE07Handler(): EventScriptHandler {
  let props: ReturnType<typeof createRailroadCrossingAndTrain> | null = null;
  let startPos = new THREE.Vector3();
  let whistlePlayed = false;
  let hitCar = false;
  let plungeCam = false;

  return {
    start(ctx) {
      whistlePlayed = false;
      hitCar = false;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());
      props = createRailroadCrossingAndTrain();
      props.crossing.position.set(0, 0, startPos.z);
      props.train.position.set(-42, 0, startPos.z);
      ctx.eventGroup.add(props.crossing, props.train);

      ctx.playSound('train_bell', 1.0, 0.95);
      ctx.showCallout('砂漠の真ん中に踏切出現！？', 'カンカンカンカン！！', 'danger');
      ctx.setCamera({
        mode: 'event_wide',
        positionOffset: new THREE.Vector3(7, 4.5, -9),
        fov: 60,
      });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!props) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      // Alternating crossing red lamps & lowering gate bar
      const blink = Math.floor(elapsed * 8) % 2 === 0;
      (props.lampL.material as THREE.MeshBasicMaterial).color.setHex(blink ? 0xff2222 : 0x3b0000);
      (props.lampR.material as THREE.MeshBasicMaterial).color.setHex(!blink ? 0xff2222 : 0x3b0000);
      props.barPivot.rotation.z = lerp(1.25, 0.0, clamp(elapsed / 0.65, 0, 1));

      if (elapsed > 0.45 && !whistlePlayed) {
        whistlePlayed = true;
        ctx.playSound('train_whistle', 1.0, 1.0);
      }

      if (elapsed > 0.5) {
        props.train.position.x += dt * 64;
        if (Math.floor(elapsed * 20) % 2 === 0) {
          ctx.world.emitBurst(
            'smoke',
            new THREE.Vector3(props.train.position.x + 2.2, 5.8, startPos.z),
            4
          );
        }
      }

      if (!hitCar && props.train.position.x + 4.2 >= startPos.x - 0.8) {
        hitCar = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');
        ctx.car.triggerCarBreakapart(0.9);
        ctx.car.setPosition(startPos.x, 0.45, startPos.z + 0.2);
        ctx.car.setVelocity(1.8, 28.2, calcChasmArcVz(startPos.z, 28.2, 118.0));
        ctx.car.setAngularVelocity(3.0, 2.4, -1.8);

        ctx.playSound('car_crash_heavy', 0.9, 1.0);
        ctx.playSound('metal_clang', 0.85, 0.95);
        ctx.addScreenShake(0.92);
        ctx.flashScreen('#ffffff', 110);
        ctx.world.emitBurst('sparks', new THREE.Vector3(startPos.x, 1.2, startPos.z), 30);
      }

      if (!plungeCam && carPos.z > 93) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.9);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.7) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setDriverPose('normal');
    },
  };
}

export function createZoneAHandlers(): Record<string, EventScriptHandler> {
  return {
    E01: createE01Handler(),
    E02: createE02Handler(),
    E03: createE03Handler(),
    E04: createE04Handler(),
    E05: createE05Handler(),
    E06: createE06Handler(),
    E07: createE07Handler(),
  };
}
