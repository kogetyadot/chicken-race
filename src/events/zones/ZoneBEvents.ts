import * as THREE from 'three';
import type { EventScriptResult } from '../../contracts';
import {
  applyCliffFailsafe,
  calcChasmArcVz,
  clamp,
  createBowlingBall,
  createBowlingPin,
  createContactShadowBlob,
  createBulldozer,
  createCanyonTongueAndEyes,
  createDustDevil,
  createFluffySheep,
  createGeyserProps,
  createSeesawFulcrum,
  createTumbleweed,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  isCarPlunged,
  lerp,
  type EventScriptHandler,
} from '../EventPropsFactory';

const _p = new THREE.Vector3();

// E08: 絶壁シーソーハイウェイ
function createE08Handler(): EventScriptHandler {
  let fulcrum: THREE.Group | null = null;
  const pivotZ = 22.0;
  let slideSpeed = 0;
  let carZ = 26;
  let carX = 0;
  let launched = false;

  return {
    start(ctx) {
      slideSpeed = 0;
      launched = false;
      const p = ctx.car.getPosition(_p);
      carZ = p.z;
      carX = p.x;

      fulcrum = createSeesawFulcrum();
      fulcrum.position.set(0, -5.0, pivotZ);
      ctx.eventGroup.add(fulcrum);

      ctx.car.setKinematicMode(true);
      ctx.car.setDriverPose('panic');
      ctx.playSound('wood_creak', 0.95, 1.0);
      ctx.showCallout('道路の下から巨大支点！？', '100mハイウェイ・シーソー化！', 'danger');
      ctx.setCamera({ mode: 'event_wide', fov: 60 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!fulcrum) return { finished: true };

      const riseT = clamp(elapsed / 0.55, 0, 1);
      fulcrum.position.y = lerp(-5.0, -0.2, easeOutBack(riseT));

      const tiltT = clamp((elapsed - 0.35) / 1.4, 0, 1);
      const angle = lerp(0, 0.14, easeInOutCubic(tiltT));
      ctx.world.setRoadTilt(pivotZ, angle);

      if (!launched) {
        if (elapsed > 0.45) {
          slideSpeed += dt * 36;
          carZ += slideSpeed * dt;
        }
        const dz = carZ - pivotZ;
        const roadY = -Math.sin(angle) * dz + 0.02;
        ctx.car.setPosition(carX * 0.96, roadY, carZ);
        ctx.car.setRotationEuler(angle, 0, 0);

        if (carZ >= 100.2) {
          launched = true;
          ctx.car.setKinematicMode(false);
          ctx.car.setVelocity(0, -Math.sin(angle) * slideSpeed - 2.0, Math.cos(angle) * slideSpeed);
          ctx.car.setAngularVelocity(1.4, 0.2, 0.2);
          ctx.playSound('fall_whistle', 1.0, 0.95);
          ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
        }
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.8) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.world.setRoadTilt(pivotZ, 0);
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

// E09: モフモフ羊の大移動
function createE09Handler(): EventScriptHandler {
  interface SheepAgent {
    mesh: THREE.Group;
    x: number;
    z: number;
    speed: number;
    phase: number;
  }
  let flock: SheepAgent[] = [];
  let nextBaa = 0.3;
  let plungeCam = false;

  return {
    start(ctx) {
      flock = [];
      nextBaa = 0.25;
      plungeCam = false;
      const carPos = ctx.car.getPosition(_p);

      for (let i = 0; i < 38; i++) {
        const mesh = createFluffySheep();
        const sx = (ctx.rng() - 0.5) * 7.6;
        const sz = carPos.z - 8 - i * 1.35 - ctx.rng() * 1.5;
        mesh.position.set(sx, 0, sz);
        ctx.eventGroup.add(mesh);
        flock.push({
          mesh,
          x: sx,
          z: sz,
          speed: 36 + ctx.rng() * 8,
          phase: ctx.rng() * Math.PI * 2,
        });
      }

      // Also spawn 6 physics sheep colliders for juicy jostling
      for (let i = 0; i < 6; i++) {
        const dynSheep = createFluffySheep();
        ctx.eventGroup.add(dynSheep);
        ctx.car.spawnDynamicProp({
          mesh: dynSheep,
          shape: 'sphere',
          radius: 0.75,
          position: [(ctx.rng() - 0.5) * 3.0, 0.85, carPos.z - 5 - i * 2.4],
          velocity: [0, 2.5, 42],
          mass: 420,
          restitution: 0.6,
        });
      }

      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('panic');
      ctx.playSound('sheep_baa', 1.0, 1.0);
      ctx.showCallout('メェェェェェ大合唱！！', 'モフモフ羊38頭の怒涛ラッシュ！', 'funny');
      ctx.setCamera({ mode: 'event_overhead', fov: 60 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      const carPos = ctx.car.getPosition(_p);

      if (elapsed > nextBaa && elapsed < 3.4) {
        nextBaa = elapsed + 0.42;
        ctx.playSound('sheep_baa', 0.85 + ctx.rng() * 0.35, 0.85);
      }

      for (const s of flock) {
        s.z += s.speed * dt;
        const hop = Math.abs(Math.sin(elapsed * 12 + s.phase)) * 0.65;
        const dropY = s.z > 100.5 ? -Math.pow((s.z - 100.5) * 0.32, 2) : 0;
        s.mesh.position.set(s.x, hop + dropY, s.z);
        s.mesh.rotation.x = dropY < -0.5 ? 0.5 : Math.sin(elapsed * 12 + s.phase) * 0.18;
      }

      // Stampede carries car smoothly forward to the cliff
      if (elapsed > 0.22 && carPos.z < 101.5) {
        const pushVz = Math.min(40, 18 + elapsed * 14);
        ctx.car.setVelocity((0 - carPos.x) * 1.5, Math.max(-1.5, ctx.car.getVelocity().y), pushVz);
        if (Math.floor(elapsed * 15) % 3 === 0) {
          ctx.world.emitBurst('dust', new THREE.Vector3(carPos.x, 0.2, carPos.z - 1.5), 5);
        }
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

// E10: 超高圧・間欠泉ウォッシュ
function createE10Handler(): EventScriptHandler {
  let geyser: ReturnType<typeof createGeyserProps> | null = null;
  let startPos = new THREE.Vector3();
  let erupted = false;
  let plungeCam = false;

  return {
    start(ctx) {
      erupted = false;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());
      geyser = createGeyserProps();
      geyser.root.position.set(startPos.x, 0, startPos.z);
      geyser.column.scale.set(0.4, 0.05, 0.4);
      ctx.eventGroup.add(geyser.root);

      ctx.addScreenShake(0.28);
      ctx.showCallout('足元から高温スチーム噴出！？', '間欠泉・下回り超洗浄コース！', 'danger');
      ctx.setCamera({ mode: 'event_low_angle', fov: 58 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!geyser) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.7) {
        ctx.world.emitBurst('water', new THREE.Vector3(startPos.x, 0.2, startPos.z), 5);
        geyser.column.scale.set(0.6, 0.3 + elapsed * 0.8, 0.6);
      } else if (!erupted) {
        erupted = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');

        const vy = 29.2;
        const vz = calcChasmArcVz(startPos.z, vy, 118.0);

        ctx.car.setPosition(startPos.x, 0.45, startPos.z + 0.15);
        ctx.car.setVelocity(0, vy, vz);
        ctx.car.setAngularVelocity(2.2, 1.5, -0.8);

        ctx.playSound('geyser_eruption', 1.0, 1.0);
        ctx.addScreenShake(0.85);
        ctx.flashScreen('#bae6fd', 110);
        ctx.world.emitBurst('water', new THREE.Vector3(startPos.x, 1.2, startPos.z), 36);
        ctx.setCamera({ mode: 'event_wide', fov: 62 });
      } else {
        const h = lerp(2.0, 24.0, easeOutCubic(clamp((elapsed - 0.7) / 0.45, 0, 1)));
        geyser.column.scale.set(1.15, h, 1.15);
        geyser.column.position.y = h * 0.5;
        geyser.rings.forEach((ring, idx) => {
          ring.position.y = ((elapsed * 14 + idx * 4.5) % h);
          ring.scale.setScalar(1 + (ring.position.y / h) * 0.65);
        });
      }

      if (!plungeCam && carPos.z > 94) {
        plungeCam = true;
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

// E11: 無慈悲な違法駐車撤去班
function createE11Handler(): EventScriptHandler {
  let dozer: ReturnType<typeof createBulldozer> | null = null;
  let dozerZ = 0;
  let carX = 0;
  let scooped = false;
  let dumped = false;

  return {
    start(ctx) {
      scooped = false;
      dumped = false;
      const carPos = ctx.car.getPosition(_p);
      carX = carPos.x;
      dozerZ = carPos.z - 15.0;

      dozer = createBulldozer();
      dozer.root.position.set(carX, 0, dozerZ);
      ctx.eventGroup.add(dozer.root);

      ctx.car.setKinematicMode(true);
      ctx.car.setDriverPose('panic');
      ctx.playSound('whistle_blow', 1.0, 0.95);
      ctx.showCallout('ピピーーッ！駐停車禁止！！', '道路公団ブルドーザー撤去班', 'funny');
      ctx.setCamera({ mode: 'event_wide', fov: 58 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!dozer) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      if (!dumped) {
        const speed = scooped ? 38.0 : 32.0;
        dozerZ = Math.min(96.8, dozerZ + speed * dt);
        dozer.root.position.set(lerp(carX, 0, clamp(elapsed * 0.5, 0, 1)), 0, dozerZ);

        const frontBladeZ = dozerZ + 4.1;
        if (!scooped && frontBladeZ + 1.55 >= carPos.z) {
          scooped = true;
          ctx.playSound('metal_clang', 0.9, 0.95);
          ctx.addScreenShake(0.5);
          ctx.world.emitBurst('sparks', new THREE.Vector3(carPos.x, 0.6, carPos.z - 1.5), 18);
        }

        if (scooped) {
          ctx.car.setPosition(dozer.root.position.x, 0.32, frontBladeZ + 1.55);
          ctx.car.setRotationEuler(-0.12, 0, 0);
          dozer.bladePivot.rotation.x = -0.18;
        }

        if (dozerZ >= 96.7) {
          dumped = true;
          dozer.bladePivot.rotation.x = -0.68;
          ctx.car.setKinematicMode(false);
          ctx.car.setPosition(dozer.root.position.x, 0.42, frontBladeZ + 1.55);
          ctx.car.setVelocity(0, 5.5, 22.0);
          ctx.car.setAngularVelocity(2.6, 0.3, 0.2);
          ctx.playSound('whistle_blow', 1.2, 0.9);
          ctx.playSound('fall_whistle', 1.0, 0.95);
          ctx.showCallout('撤去完了・ヨシ！！', '崖の向こうへポイ捨て', 'funny');
          ctx.setCamera({ mode: 'cliff_plunge', fov: 62 });
        }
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

// E12: 大地が巨大なベロだった件
function createE12Handler(): EventScriptHandler {
  let props: ReturnType<typeof createCanyonTongueAndEyes> | null = null;
  let baseZ = 40;
  let flicked = false;
  let plungeCam = false;

  return {
    start(ctx) {
      flicked = false;
      plungeCam = false;
      const carPos = ctx.car.getPosition(_p);
      baseZ = carPos.z - 6.0;

      props = createCanyonTongueAndEyes();
      props.root.position.set(0, 0, baseZ);
      props.eyes.position.set(0, 0, 16);
      props.eyes.scale.setScalar(0.05);
      ctx.eventGroup.add(props.root);

      ctx.playSound('tongue_slurp', 0.95, 1.0);
      ctx.showCallout('アスファルトがピンク色に！？', '渓谷そのものが巨大生物だった！', 'danger');
      ctx.setCamera({ mode: 'event_wide', fov: 60 });
    },
    update(_dt, elapsed, ctx): EventScriptResult {
      if (!props) return { finished: true };
      const carPos = ctx.car.getPosition(_p);

      const eyeT = clamp(elapsed / 0.45, 0, 1);
      props.eyes.scale.setScalar(easeOutBack(eyeT));

      if (elapsed < 0.85) {
        props.segments.forEach((seg, i) => {
          seg.position.y = 0.12 + Math.sin(elapsed * 10 - i * 0.6) * 0.45;
        });
      } else if (!flicked) {
        flicked = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');

        const vy = 27.5;
        const vz = calcChasmArcVz(carPos.z, vy, 118.0);

        ctx.car.setPosition(carPos.x, 0.45, carPos.z + 0.15);
        ctx.car.setVelocity(0, vy, vz);
        ctx.car.setAngularVelocity(-2.8, 0.9, 0.5);

        ctx.playSound('tongue_slurp', 1.25, 1.0);
        ctx.playSound('spring_boing', 1.05, 0.9);
        ctx.addScreenShake(0.8);
      } else {
        const curl = clamp((elapsed - 0.85) / 0.4, 0, 1);
        props.segments.forEach((seg, i) => {
          seg.position.y = 0.2 + Math.pow(i / 7, 1.7) * curl * 9.5;
          seg.rotation.x = -curl * (i * 0.14);
        });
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

// E13: 断崖ボウリング・ストライク
function createE13Handler(): EventScriptHandler {
  interface PinState {
    mesh: THREE.Group;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    ry: number;
    rz: number;
    hit: boolean;
  }

  let ball: THREE.Group | null = null;
  let ballShadow: THREE.Mesh | null = null;
  let ballX = 0;
  let ballY = 2.6;
  let ballZ = 0;
  let ballVy = 0;
  let ballSpeed = 48.0;
  let pins: PinState[] = [];
  let startPos = new THREE.Vector3();
  let ballLaunched = false;
  let strikePlayed = false;
  let plungeCam = false;

  return {
    start(ctx) {
      pins = [];
      ball = null;
      ballShadow = null;
      ballLaunched = false;
      strikePlayed = false;
      plungeCam = false;
      startPos.copy(ctx.car.getPosition());
      ballX = startPos.x;
      ballY = 2.6;
      ballZ = startPos.z - 22.0;
      ballVy = 0;
      ballSpeed = 48.0;

      // Arrange 9 giant pins ahead/beside the hero car (car is pin #1!)
      // Each pin is 3.55m tall centered at local y = 0, so center y = 1.75 puts flat bottom at world y = 0.0!
      const rows = [
        [-1.3, 2.6],
        [1.3, 2.6],
        [-2.5, 5.1],
        [0, 5.1],
        [2.5, 5.1],
        [-3.5, 7.6],
        [-1.15, 7.6],
        [1.15, 7.6],
        [3.5, 7.6],
      ];
      rows.forEach(([ox, oz], idx) => {
        const mesh = createBowlingPin();
        const px = clamp(startPos.x + ox, -4.1, 4.1);
        const pz = startPos.z + oz;
        mesh.position.set(px, 14 + idx * 1.4, pz);
        ctx.eventGroup.add(mesh);
        pins.push({
          mesh,
          x: px,
          y: 1.75,
          z: pz,
          vx: ox * 1.45 + (ctx.rng() - 0.5) * 2.5,
          vy: 9.5 + ctx.rng() * 5.5,
          vz: 44.0 + ctx.rng() * 9.0,
          rx: 5.5 + ctx.rng() * 6.0,
          ry: (ctx.rng() - 0.5) * 8.0,
          rz: (ctx.rng() - 0.5) * 7.0,
          hit: false,
        });
      });

      ctx.showCallout('周囲に巨大ボウリングピン整列！？', 'あなたが1番ピンです', 'funny');
      ctx.setCamera({
        mode: 'event_wide',
        positionOffset: new THREE.Vector3(9.2, 5.2, -12.5),
        lookOffset: new THREE.Vector3(0, 1.3, 4.2),
        fov: 56,
      });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      const carPos = ctx.car.getPosition(_p);

      if (elapsed < 0.62) {
        const k = easeOutCubic(elapsed / 0.62);
        for (const p of pins) {
          p.mesh.position.y = lerp(14, 1.75, k);
        }
      } else if (!ballLaunched) {
        ballLaunched = true;
        for (const p of pins) {
          p.mesh.position.y = 1.75;
        }

        ball = createBowlingBall(2.6);
        ball.name = 'E13_BowlingBall';
        ballX = startPos.x;
        ballY = 2.6;
        ballZ = startPos.z - 22.0;
        ball.position.set(ballX, ballY, ballZ);
        ctx.eventGroup.add(ball);

        ballShadow = createContactShadowBlob(6.2);
        ballShadow.position.set(ballX, 0.025, ballZ);
        ctx.eventGroup.add(ballShadow);

        ctx.setCamera({
          mode: 'event_wide',
          positionOffset: new THREE.Vector3(9.2, 5.2, -12.5),
          lookOffset: new THREE.Vector3(0, 1.3, 4.2),
          fov: 56,
        });
      }

      if (ballLaunched && ball) {
        // Advance bowling ball smoothly; once struck, never overtake the hero car so they surge together!
        const nextBallZ = ballZ + ballSpeed * dt;
        if (strikePlayed && carPos.z < 102.0) {
          ballZ = Math.min(nextBallZ, carPos.z - 3.65);
        } else {
          ballZ = nextBallZ;
        }

        if (ballZ > 100.3) {
          ballVy -= 26.0 * dt;
          ballY += ballVy * dt;
        } else {
          ballY = 2.6;
        }

        ballX = lerp(ballX, 0, Math.min(1, dt * 1.4));
        ball.position.set(ballX, ballY, ballZ);
        ball.rotation.x += (ballSpeed / 2.6) * dt;

        if (ballShadow) {
          const onRoad = ballZ <= 100.5 && ballY < 5.5;
          ballShadow.visible = onRoad;
          if (onRoad) {
            ballShadow.position.set(ballX, 0.025, ballZ);
          }
        }
      }

      // Trigger STRIKE!! strictly on actual physical contact between giant ball and car rear bumper
      const ballContact =
        ballLaunched && !strikePlayed && ball !== null && ballZ + 2.6 >= startPos.z - 1.9;

      if (ballContact) {
        strikePlayed = true;
        ballSpeed = 36.0;
        ctx.car.setKinematicMode(false);
        ctx.car.setDriverPose('panic');
        ctx.car.setPosition(startPos.x, 0.55, Math.max(startPos.z + 0.35, ballZ + 3.8));
        ctx.car.setVelocity(0, 11.5, 42.0);
        ctx.car.setAngularVelocity(2.2, 2.8, 1.3);
        ctx.playSound('bowling_strike', 1.0, 1.0);
        ctx.addScreenShake(0.85);
        ctx.flashScreen('#ffffff', 55);
        ctx.world.emitBurst('sparks', new THREE.Vector3(startPos.x, 0.9, startPos.z - 1.2), 20);
        ctx.showCallout('STRIKE!!', '10本まとめてガター（谷底）へ！', 'funny');
      }

      // Keep car & ball synchronized at highway surge pace all the way to the cliff (zero left-behind!)
      if (strikePlayed) {
        const curCarPos = ctx.car.getPosition(_p);
        if (curCarPos.z < 101.8) {
          const curVel = ctx.car.getVelocity();
          const minPushVz = Math.max(39.0, ballSpeed + 3.0);
          if (curCarPos.z < ballZ + 3.65) {
            ctx.car.setPosition(
              clamp(curCarPos.x, -3.6, 3.6),
              Math.max(curCarPos.y, 0.48),
              ballZ + 3.65
            );
          }
          if (curVel.z < minPushVz) {
            ctx.car.setVelocity(
              (0 - curCarPos.x) * 1.4,
              Math.max(curVel.y, 3.2),
              minPushVz
            );
          }
        }

        // Scatter pins explosively right ahead of the surging car & bowling ball
        for (const p of pins) {
          if (!p.hit && (ballZ + 3.4 >= p.z - 1.5 || curCarPos.z + 2.2 >= p.z)) {
            p.hit = true;
          }
          if (p.hit) {
            p.vy -= 22.0 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
            if (p.z <= 100.4 && p.y < 1.35) {
              p.y = 1.35;
              p.vy = Math.abs(p.vy) * 0.42;
            }
            p.mesh.position.set(p.x, p.y, p.z);
            p.mesh.rotation.x += p.rx * dt;
            p.mesh.rotation.y += p.ry * dt;
            p.mesh.rotation.z += p.rz * dt;
          }
        }
      }

      const latestCarPos = ctx.car.getPosition(_p);
      if (!plungeCam && latestCarPos.z > 94) {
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

// E14: 気まぐれ砂漠ツイスター
function createE14Handler(): EventScriptHandler {
  let vortex: THREE.Group | null = null;
  let weeds: THREE.Group[] = [];
  let startPos = new THREE.Vector3();
  let flung = false;

  return {
    start(ctx) {
      flung = false;
      weeds = [];
      startPos.copy(ctx.car.getPosition());

      vortex = createDustDevil();
      vortex.position.set(startPos.x - 10, 0, startPos.z - 12);
      ctx.eventGroup.add(vortex);

      for (let i = 0; i < 6; i++) {
        const w = createTumbleweed();
        vortex.add(w);
        weeds.push(w);
      }

      ctx.playSound('wind_howl', 1.0, 1.0);
      ctx.showCallout('超局地的・砂漠ツイスター発生！', 'ピンポイントで巻き上げ中！', 'danger');
      ctx.setCamera({ mode: 'event_wide', fov: 60 });
    },
    update(dt, elapsed, ctx): EventScriptResult {
      if (!vortex) return { finished: true };

      vortex.rotation.y += dt * 14;
      weeds.forEach((w, i) => {
        const a = elapsed * 8 + i * 1.05;
        const r = 1.6 + i * 0.55;
        w.position.set(Math.cos(a) * r, 1.2 + i * 1.3, Math.sin(a) * r);
        w.rotation.x += dt * 9;
      });

      if (elapsed < 0.75) {
        const k = easeOutCubic(elapsed / 0.75);
        vortex.position.set(
          lerp(startPos.x - 10, startPos.x, k),
          0,
          lerp(startPos.z - 12, startPos.z, k)
        );
      } else if (elapsed < 2.95) {
        ctx.car.setKinematicMode(true);
        ctx.car.setDriverPose('panic');
        const k = easeInOutCubic((elapsed - 0.75) / 2.2);
        const vx = lerp(startPos.x, 0, k);
        const vz = lerp(startPos.z, 105.0, k);
        vortex.position.set(vx, 0, vz);

        const orbitR = k * 2.2;
        const spin = elapsed * 13;
        const cy = lerp(0.0, 12.5, easeOutCubic(k));
        ctx.car.setPosition(vx + Math.cos(spin) * orbitR, cy, vz + Math.sin(spin) * orbitR);
        ctx.car.setRotationEuler(0.25 * Math.sin(spin), spin, 0.3 * Math.cos(spin));
        ctx.world.emitBurst('dust', new THREE.Vector3(vx, 0.5, vz), 3);
      } else if (!flung) {
        flung = true;
        ctx.car.setKinematicMode(false);
        ctx.car.setVelocity(0, 8.0, 20.0);
        ctx.car.setAngularVelocity(2.2, 6.5, 1.4);
        ctx.playSound('fall_whistle', 1.0, 0.95);
        ctx.setCamera({ mode: 'cliff_plunge', fov: 64 });
      }

      const done = applyCliffFailsafe(elapsed, ctx, 4.9) || isCarPlunged(ctx);
      return { finished: done };
    },
    dispose(ctx) {
      ctx.car.setKinematicMode(false);
      ctx.car.setDriverPose('normal');
    },
  };
}

export function createZoneBHandlers(): Record<string, EventScriptHandler> {
  return {
    E08: createE08Handler(),
    E09: createE09Handler(),
    E10: createE10Handler(),
    E11: createE11Handler(),
    E12: createE12Handler(),
    E13: createE13Handler(),
    E14: createE14Handler(),
  };
}
