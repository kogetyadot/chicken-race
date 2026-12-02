import { getSecretMesaProgress } from '../data/eventsCatalog';
import type { EventDefinition, RunTelemetry, SaveData } from '../types';

export const SAVE_STORAGE_KEY = 'chicken_race_cliff_save_v1';
const CURRENT_SAVE_VERSION = 1;

function createDefaultSaveData(): SaveData {
  return {
    version: CURRENT_SAVE_VERSION,
    discoveredIds: [],
    eventCounts: {},
    bestStopDistanceM: null,
    totalRuns: 0,
    trueClearCount: 0,
    muted: false,
    bgmMuted: false,
  };
}

function sanitizeSaveData(raw: unknown): SaveData {
  const fallback = createDefaultSaveData();
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }

  const obj = raw as Partial<SaveData>;

  const discoveredIds = Array.isArray(obj.discoveredIds)
    ? Array.from(
        new Set(
          obj.discoveredIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
        )
      )
    : [];

  const eventCounts: Record<string, number> = {};
  if (obj.eventCounts && typeof obj.eventCounts === 'object') {
    for (const [key, val] of Object.entries(obj.eventCounts)) {
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        eventCounts[key] = Math.floor(val);
      }
    }
  }

  const bestStopDistanceM =
    typeof obj.bestStopDistanceM === 'number' &&
    Number.isFinite(obj.bestStopDistanceM) &&
    obj.bestStopDistanceM >= 0 &&
    obj.bestStopDistanceM <= 100
      ? obj.bestStopDistanceM
      : null;

  const totalRuns =
    typeof obj.totalRuns === 'number' && Number.isFinite(obj.totalRuns) && obj.totalRuns >= 0
      ? Math.floor(obj.totalRuns)
      : 0;

  const trueClearCount =
    typeof obj.trueClearCount === 'number' &&
    Number.isFinite(obj.trueClearCount) &&
    obj.trueClearCount >= 0
      ? Math.floor(obj.trueClearCount)
      : 0;

  return {
    version: CURRENT_SAVE_VERSION,
    discoveredIds,
    eventCounts,
    bestStopDistanceM,
    totalRuns,
    trueClearCount,
    muted: Boolean(obj.muted),
    bgmMuted: Boolean(obj.bgmMuted),
  };
}

export class SaveManager {
  private readonly storageKey: string;
  private data: SaveData;

  constructor(storageKey: string = SAVE_STORAGE_KEY) {
    this.storageKey = storageKey;
    this.data = this.load();
  }

  public load(): SaveData {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const serialized = window.localStorage.getItem(this.storageKey);
        if (serialized) {
          const parsed: unknown = JSON.parse(serialized);
          this.data = sanitizeSaveData(parsed);
          return this.getSave();
        }
      }
    } catch {
      // Private browsing / quota / disabled storage fallback
    }
    this.data = createDefaultSaveData();
    return this.getSave();
  }

  public getSave(): SaveData {
    return {
      ...this.data,
      discoveredIds: [...this.data.discoveredIds],
      eventCounts: { ...this.data.eventCounts },
    };
  }

  public save(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(this.storageKey, JSON.stringify(this.data));
      }
    } catch {
      // Ignore storage quota / private mode failures gracefully
    }
  }

  public recordOutcome(
    event: EventDefinition,
    telemetry: RunTelemetry
  ): {
    isNewDiscovery: boolean;
    isBestRecord: boolean;
    justUnlockedSecretMesa: boolean;
    save: SaveData;
  } {
    const wasMesaUnlocked = getSecretMesaProgress(this.data.discoveredIds).unlocked;

    this.data.totalRuns += 1;
    this.data.eventCounts[event.id] = (this.data.eventCounts[event.id] ?? 0) + 1;

    let isNewDiscovery = false;
    if (!this.data.discoveredIds.includes(event.id)) {
      this.data.discoveredIds.push(event.id);
      this.data.discoveredIds.sort();
      isNewDiscovery = true;
    }

    if (event.isTrueClear) {
      this.data.trueClearCount += 1;
    }

    let isBestRecord = false;
    const stoppedOnHighway =
      !event.isTrueClear &&
      event.id !== 'E35' &&
      Number.isFinite(telemetry.stopDistanceM) &&
      telemetry.stopDistanceM >= 0 &&
      telemetry.stopDistanceM <= 100;

    if (stoppedOnHighway) {
      const clampedStop = Math.min(100, Math.max(0, telemetry.stopDistanceM));
      if (
        this.data.bestStopDistanceM === null ||
        clampedStop > this.data.bestStopDistanceM
      ) {
        this.data.bestStopDistanceM = clampedStop;
        isBestRecord = true;
      }
    }

    const nowMesaUnlocked = getSecretMesaProgress(this.data.discoveredIds).unlocked;
    const justUnlockedSecretMesa = !wasMesaUnlocked && nowMesaUnlocked && !event.isTrueClear;

    this.save();

    return {
      isNewDiscovery,
      isBestRecord,
      justUnlockedSecretMesa,
      save: this.getSave(),
    };
  }

  public setMuted(muted: boolean): SaveData {
    this.data.muted = muted;
    this.save();
    return this.getSave();
  }

  public setBgmMuted(bgmMuted: boolean): SaveData {
    this.data.bgmMuted = bgmMuted;
    this.save();
    return this.getSave();
  }

  public isDiscovered(id: string): boolean {
    return this.data.discoveredIds.includes(id);
  }

  public getDiscoveredSet(): Set<string> {
    return new Set(this.data.discoveredIds);
  }

  public getDiscoveredCount(): number {
    return this.data.discoveredIds.length;
  }

  public seedDiscoveredIds(ids: string[]): SaveData {
    const merged = new Set([...this.data.discoveredIds, ...ids]);
    this.data.discoveredIds = Array.from(merged).sort();
    for (const id of ids) {
      this.data.eventCounts[id] = Math.max(1, this.data.eventCounts[id] ?? 0);
    }
    this.save();
    return this.getSave();
  }

  public resetSave(): SaveData {
    const keepMuted = this.data.muted;
    const keepBgmMuted = this.data.bgmMuted;
    this.data = {
      ...createDefaultSaveData(),
      muted: keepMuted,
      bgmMuted: keepBgmMuted,
    };
    this.save();
    return this.getSave();
  }
}
