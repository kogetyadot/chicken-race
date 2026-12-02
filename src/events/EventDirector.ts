import type * as THREE from 'three';
import type { EventExecutionContext, EventScriptResult } from '../contracts';
import type { EventDefinition } from '../types';
import type { EventScriptHandler } from './EventPropsFactory';
import { createSecretAndClearHandlers } from './zones/SecretAndClearEvents';
import { createZoneAHandlers } from './zones/ZoneAEvents';
import { createZoneBHandlers } from './zones/ZoneBEvents';
import { createZoneCHandlers } from './zones/ZoneCEvents';
import { createZoneDHandlers } from './zones/ZoneDEvents';

export class EventDirector {
  private readonly handlers: Record<string, EventScriptHandler>;
  private activeDef: EventDefinition | null = null;
  private activeHandler: EventScriptHandler | null = null;
  private elapsed = 0;
  private running = false;

  constructor() {
    this.handlers = {
      ...createZoneAHandlers(),
      ...createZoneBHandlers(),
      ...createZoneCHandlers(),
      ...createZoneDHandlers(),
      ...createSecretAndClearHandlers(),
    };
  }

  public startEvent(eventDef: EventDefinition, ctx: EventExecutionContext): void {
    if (this.activeHandler) {
      this.clear(ctx);
    }

    const handler = this.handlers[eventDef.id] ?? this.handlers['E35'];
    this.activeDef = eventDef;
    this.activeHandler = handler;
    this.elapsed = 0;
    this.running = true;

    handler.start(ctx);
  }

  public update(dt: number, ctx: EventExecutionContext): EventScriptResult {
    if (!this.running || !this.activeHandler) {
      return { finished: true };
    }

    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this.elapsed += clampedDt;

    const result = this.activeHandler.update(clampedDt, this.elapsed, ctx);
    if (result.finished) {
      this.running = false;
    }
    return result;
  }

  public clear(ctx: EventExecutionContext): void {
    if (this.activeHandler?.dispose) {
      this.activeHandler.dispose(ctx);
    }

    const disposedGeos = new Set<THREE.BufferGeometry>();
    ctx.eventGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry && !disposedGeos.has(mesh.geometry)) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
    });

    while (ctx.eventGroup.children.length > 0) {
      ctx.eventGroup.remove(ctx.eventGroup.children[0]);
    }

    ctx.world.resetWorldEffects();
    ctx.car.setCarVisualEffect('none', 0);
    ctx.car.setDriverPose('normal');

    this.activeDef = null;
    this.activeHandler = null;
    this.elapsed = 0;
    this.running = false;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getActiveEvent(): EventDefinition | null {
    return this.activeDef;
  }

  public getElapsed(): number {
    return this.elapsed;
  }

  public getRegisteredEventIds(): string[] {
    return Object.keys(this.handlers);
  }
}
