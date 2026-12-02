import * as THREE from 'three';
import type { EventScriptResult } from '../../contracts';
import {
  applyCliffFailsafe,
  calcChasmArcVz,
  clamp,
  createAirbagCluster,
  createCurlingSweeper,
  createDominoChainProps,
  createGiantCrocodile,
  createGolfTeeAndClub,
  createTrapdoorAndSpring,
  createUfoSaucer,
  easeInOutCubic,
  easeInQuad,
  easeOutBack,
  easeOutCubic,
  isCarPlunged,
  lerp,
  type EventScriptHandler,
  type UfoRig,
} from '../EventPropsFactory';

const _p = new THREE.Vector3();

// E15: 確率機UFOのアーム抜け
function createE15Handler(): EventScriptHandler {
  let ufo: UfoRig | null = null;
  let startPos = new THREE.Vector3();
  let stage: 'arrive' | 'lift' | 'slip' | 'dropped' = 'arrive';

  return {
    start(ctx) {
      stage = 'arrive';
      startPos.copy(ctx.car.getPosition());
      ufo = createUfoSaucer();
      ufo.root.position.set(startPos.x, 18, startPos.z - 15);
      ctx.eventGroup.add(ufo.root);

      ctx.playSound('ufo_beam', 1.0, 0.95);
      ctx.showCallout('頭上に謎のUFOクレーン出現！', '1プレイ100円・景品キャッチ中', 'funny');
      ctx.setCamera({ mode: 'event_wide', fov: 60 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!ufo) return { finished: true };
      ufo.root.rotation.y += dt * 2.6;

      if (elapsed < 0.75) {
        const k = easeOutCubic(elapsed / 0.75);
        ufo.root.position.set(
          startPos.x,
          lerp(18, 9.2, k),
          lerp(startPos.z - 15, startPos.z, k)
        );
        ufo.prongs.forEach((p) => {
          p.children.forEach((c) => (c.rotation.z += 0));
          p.rotation.z = lerp(0.35, 0.0, k);
        });
      } else if (elapsed < 2.8) {
        if (stage === 'arrive') {
          stage = 'lift';
          ctx.car.setKinematicMode(true);
          ctx.car.setDriverPose('panic');
          ctx.playSound('metal_clang', 1.15, 0.85);
        }
        const k = easeInOutCubic((elapsed - 0.75) / 2.05);
        const cx = lerp(startPos.x, 0, k);
        const cy = lerp(0.0, 13.5, easeOutCubic(k));
        const cz = lerp(startPos.z, 108.0, k);
        const wobble = Math.sin(elapsed * 22) * 0.09 * k;
        ctx.car.setPosition(cx, cy, cz);
        ctx.car.setRotationEuler(wobble, 0, -wobble);
        ufo.root.position.set(cx, cy + 7.8, cz);
      } else if (elapsed < 3.25) {
        if (stage === 'lift') {
          stage = 'slip';
          ctx.playSound('power_down', 1.15, 0.95);
          ctx.showCallout('アームパワー不足！！', 'ゲーセン確率機の悲劇・ポロリ！', 'danger');
        }
        const openK = clamp((elapsed - 2.8) / 0.35, 0, 1);
        ufo.prongs.forEach((p) => {
          p.rotation.z = -0.48 * openK;
        });
        ctx.car.setPosition(0, 13.5 - openK * 0.6, 108.0);
      } else {
        if (stage !== 'dropped') {
          stage = 'dropped';
          ufo.beam.visible = false;
          ctx.car.setKinematicMode(false);
          ctx.car.setVelocity(0, -5.0, 2.5);
          ctx.car.setAngularVelocity(1.8, 1.1, -0.9);
          ctx.playSound('fall_whistle', 1.0, 0.95);
          ctx.setCamera({ mode: 'cliff_plunge', fov: 62 });
        }
        ufo.root.position.y += dt * 16;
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

// E16: 巨人ゴルファーの300ヤードショット
function createE16Handler(): EventScriptHandler {
  let props: ReturnType<typeof createGolfTeeAndClub> | null = null;
  let startPos = new THREE.Vector3();
  let swung = false;
  let plungeCam = false;

  return {
    start(ctx) {
      swung = false;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());
      props = createGolfTeeAndClub();
      props.tee.position.set(startPos.x, -2.6, startPos.z);
      props.clubPivot.position.set(startPos.x - 0.6, 17.0, startPos.z - 2.2);
      props.clubPivot.rotation.x = 0.25;
      ctx.eventGroup.add(props.tee, props.clubPivot);

      ctx.car.setKinematicMode(true);
      ctx.showCallout('車の下から巨大ゴルフティー！？', '1番ウッド・300ヤード狙い！', 'danger');
      ctx.setCamera({
        mode: 'event_wide',
        positionOffset: new THREE.Vector3(9.5, 5.5, -6.5),
        fov: 60,
      });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!props) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.6) {
        const k = easeOutBack(elapsed / 0.6);
        props.tee.position.y = lerp(-2.6, -0.35, k);
        ctx.car.setPosition(startPos.x, lerp(0.0, 2.2, k), startPos.z);
      } else if (elapsed < 1.4) {
        // Tense 0.8s backswing
        const k = easeInOutCubic((elapsed - 0.6) / 0.8);
        props.clubPivot.rotation.x = lerp(0.25, 1.55, k);
        ctx.car.setPosition(startPos.x, 2.2, startPos.z);
      } else if (!swung) {
        const downK = clamp((elapsed - 1.4) / 0.11, 0, 1);
        props.clubPivot.rotation.x = lerp(1.55, -0.15, easeInQuad(downK));
        if (downK >= 1) {
          swung = true;
          ctx.car.setKinematicMode(false);
          ctx.car.setDriverPose('panic');
          ctx.car.setPosition(startPos.x, 2.25, startPos.z + 0.2);
          ctx.car.setVelocity(0, 26.8, calcChasmArcVz(startPos.z, 26.8, 118.0));
          ctx.car.setAngularVelocity(-4.2, 0.8, 0.4);

          ctx.playSound('golf_swing_ping', 1.0, 1.0);
          ctx.addScreenShake(0.92);
          ctx.flashScreen('#ffffff', 110);
          ctx.world.emitBurst('sparks', new THREE.Vector3(startPos.x, 2.4, startPos.z), 28);
          ctx.showCallout('ナイスショットーー！！', 'カキィィン！飛距離120mオーバー！', 'funny');
        }
      } else {
        const followK = clamp((elapsed - 1.51) / 0.35, 0, 1);
        props.clubPivot.rotation.x = lerp(-0.15, -1.45, easeOutCubic(followK));
      }

      if (!plungeCam && carPos.z > 94) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.9);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.8) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E17: 過敏すぎる異常膨張エアバッグ
function createE17Handler(): EventScriptHandler {
  let props: ReturnType<typeof createAirbagCluster> | null = null;
  let startPos = new THREE.Vector3();
  let inflated = false;
  let popped = false;

  return {
    start(ctx) {
      inflated = false;
      popped = false;
      startPos.copy(ctx.car.getPosition());
      props = createAirbagCluster();
      props.pebble.position.set(startPos.x, 1.6, startPos.z + 5.5);
      props.bagsGroup.position.copy(startPos);
      props.bagsGroup.scale.setScalar(0.01);
      ctx.eventGroup.add(props.pebble, props.bagsGroup);

      ctx.setCamera({ mode: 'event_front_micro', fov: 50 });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!props) return { finished: true };

      if (elapsed < 0.45) {
        const k = elapsed / 0.45;
        props.pebble.position.set(
          startPos.x,
          0.35 + Math.abs(Math.sin(k * Math.PI * 2)) * 0.9,
          lerp(startPos.z + 5.5, startPos.z + 2.05, k)
        );
      } else if (elapsed < 2.95) {
        if (!inflated) {
          inflated = true;
          props.pebble.visible = false;
          ctx.car.setKinematicMode(true);
          ctx.car.setDriverPose('panic');
          ctx.car.setCarVisualEffect('airbag', 1);
          ctx.playSound('car_crash_light', 1.4, 0.65);
          ctx.playSound('balloon_inflate', 1.0, 1.0);
          ctx.showCallout('コツン…ボフゥゥゥ！！', '小石1個で超巨大エアバッグ膨張！', 'funny');
          ctx.setCamera({ mode: 'event_wide', fov: 60 });
        }
        const infK = easeOutBack(clamp((elapsed - 0.45) / 0.5, 0, 1));
        props.bagsGroup.scale.setScalar(lerp(0.05, 1.45, infK));

        const driftK = easeInOutCubic((elapsed - 0.45) / 2.5);
        const cx = lerp(startPos.x, 0, driftK);
        const cy = lerp(0.0, 12.8, easeOutCubic(driftK)) + Math.sin(elapsed * 5) * 0.35;
        const cz = lerp(startPos.z, 107.0, driftK);
        ctx.car.setPosition(cx, cy, cz);
        ctx.car.setRotationEuler(0.1 * Math.sin(elapsed * 3), 0, 0.12 * Math.cos(elapsed * 4));
        props.bagsGroup.position.set(cx, cy, cz);
      } else if (!popped) {
        popped = true;
        props.bagsGroup.visible = false;
        ctx.car.setCarVisualEffect('none', 0);
        ctx.car.setKinematicMode(false);
        ctx.car.setVelocity(0, -3.5, 4.0);
        ctx.car.setAngularVelocity(2.0, 0.7, 0.9);
        ctx.playSound('balloon_pop', 1.0, 1.0);
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.addScreenShake(0.6);
        ctx.world.emitBurst('confetti', new THREE.Vector3(0, 13.5, 107.0), 26);
        ctx.showCallout('パーン！！（破裂）', '崖の上空で浮力ゼロ！', 'danger');
        ctx.setCamera({ mode: 'cliff_plunge', fov: 62 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 5.0) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setCarVisualEffect('none', 0);
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E18: 伝統芸能・路面下の超巨大バネ
function createE18Handler(): EventScriptHandler {
  let props: ReturnType<typeof createTrapdoorAndSpring> | null = null;
  let startPos = new THREE.Vector3();
  let sprung = false;
  let plungeCam = false;

  return {
    start(ctx) {
      sprung = false;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());
      props = createTrapdoorAndSpring();
      props.root.position.set(startPos.x, 0, startPos.z);
      ctx.eventGroup.add(props.root);

      ctx.playSound('metal_clang', 0.9, 0.9);
      ctx.showCallout('足元にハッチの継ぎ目が…！？', '伝統芸能・路面下スプリング！', 'danger');
      ctx.setCamera({ mode: 'event_low_angle', fov: 58 });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!props) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.5) {
        const k = elapsed / 0.5;
        props.hatchL.rotation.z = k * 1.35;
        props.hatchL.position.x = -1.1 - k * 0.9;
        props.hatchR.rotation.z = -k * 1.35;
        props.hatchR.position.x = 1.1 + k * 0.9;
      } else if (!sprung) {
        sprung = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');

        const vy = 28.2;
        const vz = calcChasmArcVz(startPos.z, vy, 116.0);

        ctx.car.setPosition(startPos.x, 0.45, startPos.z + 0.15);
        ctx.car.setVelocity(0, vy, vz);
        ctx.car.setAngularVelocity(-3.4, 0.5, 0.6);

        ctx.playSound('spring_boing', 1.0, 1.0);
        ctx.addScreenShake(0.85);
        ctx.setCamera({ mode: 'event_wide', fov: 62 });
      } else {
        const t = elapsed - 0.5;
        const osc = 1 + Math.exp(-t * 4) * Math.sin(t * 24) * 0.35;
        props.springGroup.scale.y = osc;
      }

      if (!plungeCam && carPos.z > 94) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.9);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.8) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setDriverPose('normal');
    },
  };
}

// E19: 道路が実は巨大ワニの背中
function createE19Handler(): EventScriptHandler {
  let croc: ReturnType<typeof createGiantCrocodile> | null = null;
  let startPos = new THREE.Vector3();
  let bucked = false;
  let plungeCam = false;

  return {
    start(ctx) {
      bucked = false;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());
      croc = createGiantCrocodile();
      croc.root.position.set(0, -1.2, startPos.z + 1.5);
      ctx.eventGroup.add(croc.root);

      ctx.car.setKinematicMode(true);
      ctx.showCallout('舗装路に緑のウロコと黄色い目！？', '道路じゃなくて巨大ワニの背中！', 'danger');
      ctx.setCamera({ mode: 'event_wide', fov: 60 });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!croc) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.85) {
        const k = easeOutCubic(elapsed / 0.85);
        croc.root.position.y = lerp(-1.2, 0.35, k);
        croc.eyelids.forEach((lid) => {
          lid.scale.y = Math.max(0.05, 1 - k * 1.4);
        });
        ctx.car.setPosition(startPos.x, 0.0 + k * 0.95, startPos.z);
        if (elapsed > 0.35 && elapsed < 0.42) {
          ctx.playSound('croc_roar', 1.0, 1.0);
        }
      } else if (!bucked) {
        bucked = true;
        croc.upperJaw.rotation.x = -0.58;
        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');

        const vy = 26.5;
        const vz = calcChasmArcVz(startPos.z, vy, 116.0);

        ctx.car.setPosition(startPos.x, 1.05, startPos.z + 0.2);
        ctx.car.setVelocity(0, vy, vz);
        ctx.car.setAngularVelocity(2.8, 1.2, -0.7);

        ctx.playSound('croc_roar', 0.85, 1.0);
        ctx.addScreenShake(0.85);
        ctx.world.emitBurst('dust', new THREE.Vector3(0, 0.8, startPos.z), 26);
      } else {
        const snap = Math.sin((elapsed - 0.85) * 14) * 0.25;
        croc.upperJaw.rotation.x = -0.35 + snap;
      }

      if (!plungeCam && carPos.z > 94) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.9);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.8) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E20: 無駄に精巧なピタゴラ巨石ドミノ
function createE20Handler(): EventScriptHandler {
  let sign: THREE.Group | null = null;
  let barrel: THREE.Mesh | null = null;
  let tire: THREE.Mesh | null = null;
  let monoliths: { group: THREE.Group; clacked: boolean }[] = [];
  let startPos = new THREE.Vector3();
  let smashed = false;
  let plungeCam = false;

  return {
    start(ctx) {
      monoliths = [];
      smashed = false;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());

      const kit = createDominoChainProps();
      sign = kit.sign;
      sign.position.set(startPos.x, 0, startPos.z - 21.0);
      barrel = kit.barrel;
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(startPos.x, 0.55, startPos.z - 18.8);
      tire = kit.tire;
      tire.position.set(startPos.x, 1.55, startPos.z - 15.8);
      ctx.eventGroup.add(sign, barrel, tire);

      for (let i = 0; i < 5; i++) {
        const m = kit.createMonolith(i);
        m.group.position.set(startPos.x, 0, startPos.z - 12.8 + i * 2.45);
        ctx.eventGroup.add(m.group);
        monoliths.push({ group: m.group, clacked: false });
      }

      ctx.playSound('domino_clack', 1.35, 0.9);
      ctx.showCallout('背後でピタゴラ装置が起動…！', '標識 → ドラム缶 → 巨石ドミノ5連！', 'funny');
      ctx.setCamera({
        mode: 'event_wide',
        positionOffset: new THREE.Vector3(10.5, 6.5, -12.0),
        fov: 60,
      });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!sign || !barrel || !tire) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      // 1. Sign tips (0..0.32s)
      sign.rotation.x = lerp(0, 1.35, clamp(elapsed / 0.32, 0, 1));

      // 2. Barrel rolls (0.3..0.62s)
      if (elapsed > 0.3 && elapsed < 0.65) {
        const k = (elapsed - 0.3) / 0.35;
        barrel.position.z = lerp(startPos.z - 18.8, startPos.z - 16.6, k);
        barrel.rotation.x += 0.25;
      }

      // 3. Giant tire rolls (0.62..0.95s)
      if (elapsed > 0.62 && elapsed < 0.98) {
        const k = (elapsed - 0.62) / 0.36;
        tire.position.z = lerp(startPos.z - 15.8, startPos.z - 13.4, k);
        tire.rotation.z -= 0.25;
      }

      // 4. 5 Escalating Stone Monoliths tip rhythmically (0.95..2.20s)
      monoliths.forEach((m, idx) => {
        const tStart = 0.95 + idx * 0.24;
        if (elapsed >= tStart) {
          if (!m.clacked) {
            m.clacked = true;
            ctx.playSound('domino_clack', 1.2 - idx * 0.12, 0.95);
            ctx.addScreenShake(0.18 + idx * 0.08);
          }
          const k = clamp((elapsed - tStart) / 0.28, 0, 1);
          m.group.rotation.x = lerp(0, idx === 4 ? 1.28 : 1.05, easeInQuad(k));
        }
      });

      // 5. Final monolith slams hero car at ~2.18s
      if (!smashed && elapsed >= 2.18) {
        smashed = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');
        ctx.car.triggerCarBreakapart(0.75);
        ctx.car.setPosition(startPos.x, 0.45, startPos.z + 0.15);
        ctx.car.setVelocity(0, 24.8, calcChasmArcVz(startPos.z, 24.8, 118.0));
        ctx.car.setAngularVelocity(2.2, 0.6, 0.5);

        ctx.playSound('car_crash_heavy', 0.85, 1.0);
        ctx.addScreenShake(0.9);
        ctx.world.emitBurst('dust', new THREE.Vector3(startPos.x, 1.2, startPos.z - 1.5), 28);
      }

      if (!plungeCam && carPos.z > 94) {
        plungeCam = true;
        ctx.playSound('fall_whistle', 1.0, 0.9);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 5.2) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setDriverPose('normal');
    },
  };
}

// E21: 熱血カーリング・もぐもぐスイープ
function createE21Handler(): EventScriptHandler {
  let sweeperL: ReturnType<typeof createCurlingSweeper> | null = null;
  let sweeperR: ReturnType<typeof createCurlingSweeper> | null = null;
  let brushTimer = 0;
  let glideSpeed = 4.0;
  let carZ = 72;
  let carX = 0;
  let launched = false;

  return {
    start(ctx) {
      brushTimer = 0;
      glideSpeed = 4.5;
      launched = false;
      const p = ctx.car.getPosition(_p);
      carZ = p.z;
      carX = p.x;

      ctx.world.setIceRoadMode(true);
      ctx.car.setCarVisualEffect('frozen', 0.6);
      ctx.car.setKinematicMode(true);
      ctx.car.setDriverPose('panic');

      sweeperL = createCurlingSweeper(0xef4444);
      sweeperR = createCurlingSweeper(0x2563eb);
      ctx.eventGroup.add(sweeperL.root, sweeperR.root);

      ctx.playSound('ice_freeze', 1.0, 1.0);
      ctx.showCallout('路面が氷結リンクに！？', 'ヤァーッ！ヤァーッ！！（猛烈スイープ）', 'funny');
      ctx.setCamera({ mode: 'event_overhead', fov: 58 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!sweeperL || !sweeperR) return { finished: true };

      brushTimer += dt;
      if (brushTimer >= 0.28 && !launched) {
        brushTimer = 0;
        ctx.playSound('sweep_brush', 0.92 + ctx.rng() * 0.2, 0.9);
      }

      if (!launched) {
        glideSpeed = Math.min(34.0, glideSpeed + dt * 16.0);
        carZ += glideSpeed * dt;
        carX = lerp(carX, 0, dt * 2.5);
        ctx.car.setPosition(carX, 0.02, carZ);
        ctx.car.setRotationEuler(0, elapsed * 1.4, 0);

        // Sweepers furiously scrub just ahead of the car, stopping safely at z = 98.2m!
        const swZ = Math.min(98.2, carZ + 3.6);
        const scrub = Math.sin(elapsed * 32) * 0.65;
        sweeperL.root.position.set(carX - 1.15, 0, swZ);
        sweeperR.root.position.set(carX + 1.15, 0, swZ);
        sweeperL.broom.position.x = scrub;
        sweeperR.broom.position.x = -scrub;

        if (carZ >= 100.3) {
          launched = true;
          ctx.car.setKinematicMode(false);
          ctx.car.setVelocity(0, -1.5, glideSpeed);
          ctx.car.setAngularVelocity(0.8, 1.8, 0.3);
          ctx.playSound('fall_whistle', 1.0, 0.95);
          ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
        }
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.8) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.world.setIceRoadMode(false);
      ctx.car.setCarVisualEffect('none', 0);
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

export function createZoneCHandlers(): Record<string, EventScriptHandler> {
  return {
    E15: createE15Handler(),
    E16: createE16Handler(),
    E17: createE17Handler(),
    E18: createE18Handler(),
    E19: createE19Handler(),
    E20: createE20Handler(),
    E21: createE21Handler(),
  };
}
