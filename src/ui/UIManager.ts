import type { ISoundSystem } from '../contracts';
import {
  EVENTS_CATALOG,
  TOTAL_EVENTS_COUNT,
  getSecretMesaProgress,
} from '../data/eventsCatalog';
import type { SaveManager } from '../storage/SaveManager';
import type {
  EventDefinition,
  GamePhase,
  ResultSummary,
  SaveData,
  VehicleStateSnapshot,
} from '../types';
import { getEventIconSvg, getUiIconSvg, renderTitleLogoSvg } from './IconsSvg';

export type EncyclopediaFilterId =
  | 'all'
  | 'zone_0_25'
  | 'zone_25_50'
  | 'zone_50_75'
  | 'zone_75_100'
  | 'special';

export interface UIManagerCallbacks {
  onStartRun?: () => void;
  onRetryRun?: () => void;
  onReturnToTitle?: () => void;
  onResumeFromPause?: () => void;
  onBrakeChange?: (pressed: boolean) => void;
  onHornTrigger?: () => void;
  onToggleMute?: (muted: boolean) => void;
  onToggleBgmMute?: (bgmMuted: boolean) => void;
  onEncyclopediaToggle?: (isOpen: boolean) => void;
  onSaveReset?: () => void;
}

export interface UIManagerOptions {
  root?: HTMLElement;
  saveManager: SaveManager;
  soundSystem?: ISoundSystem;
  callbacks?: UIManagerCallbacks;
}

interface FilterTabSpec {
  id: EncyclopediaFilterId;
  label: string;
  match: (ev: EventDefinition) => boolean;
}

const ENCYCLOPEDIA_TABS: FilterTabSpec[] = [
  { id: 'all', label: 'すべて', match: () => true },
  { id: 'zone_0_25', label: '0-25m', match: (ev) => ev.category === 'zone_a_mega' },
  { id: 'zone_25_50', label: '25-50m', match: (ev) => ev.category === 'zone_b_nature' },
  { id: 'zone_50_75', label: '50-75m', match: (ev) => ev.category === 'zone_c_surreal' },
  {
    id: 'zone_75_100',
    label: '75-100m',
    match: (ev) => ev.category === 'zone_d_irony' || ev.category === 'zone_e_micro',
  },
  {
    id: 'special',
    label: '特殊・極秘',
    match: (ev) => ev.category === 'secret_action' || ev.category === 'cliff_outcome',
  },
];

// The 28 contiguous highway distance segments (E01..E28) spanning 0m -> 100m
const RADAR_SEGMENTS: EventDefinition[] = EVENTS_CATALOG.filter(
  (ev) => ev.number >= 1 && ev.number <= 28
).sort((a, b) => a.number - b.number);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatZoneBadge(ev: EventDefinition, unlocked: boolean): string {
  if (ev.isSecretSpoiler && !unlocked) {
    return '？？？';
  }
  if (ev.minMeters !== undefined && ev.maxMeters !== undefined) {
    const minStr = ev.minMeters.toFixed(1);
    const maxStr = ev.maxMeters >= 100 ? '100.0' : ev.maxMeters.toFixed(1);
    return `${minStr}〜${maxStr}m`;
  }
  if (ev.category === 'secret_action') {
    return '特殊アクション';
  }
  if (ev.isTrueClear) {
    return 'TRUE CLEAR';
  }
  return '100m 断崖ライン';
}

export class UIManager {
  private readonly root: HTMLElement;
  private readonly saveManager: SaveManager;
  private readonly soundSystem?: ISoundSystem;
  private callbacks: UIManagerCallbacks;

  private phase: GamePhase = 'title';
  private encyclopediaOpen = false;
  private activeFilter: EncyclopediaFilterId = 'all';
  private selectedEventId: string | null = null;
  private confirmResetPending = false;

  // Interactive pointer state for Brake Pedal
  private brakePointerId: number | null = null;
  private brakePointerPressed = false;

  // Cached DOM references
  private flashEl!: HTMLElement;
  private titleScreenEl!: HTMLElement;
  private titleBestValEl!: HTMLElement;
  private titleDexCountEl!: HTMLElement;
  private titleBtnDexCountEl!: HTMLElement;
  private titleMuteBtn!: HTMLButtonElement;
  private titleBgmBtn!: HTMLButtonElement;

  private hudEl!: HTMLElement;
  private hudSpeedValEl!: HTMLElement;
  private hudGearValEl!: HTMLElement;
  private hudHeatFillEl!: HTMLElement;
  private hudLockBadgeEl!: HTMLElement;
  private hudDistValEl!: HTMLElement;
  private hudRemainPillEl!: HTMLElement;
  private hudRemainValEl!: HTMLElement;
  private hudDexBtnLabelEl!: HTMLElement;
  private hudMuteBtn!: HTMLButtonElement;
  private hudControlsRowEl!: HTMLElement;
  private hudBrakeBtn!: HTMLButtonElement;

  private countdownEl!: HTMLElement;
  private stopSuspenseEl!: HTMLElement;
  private stopSuspenseMainEl!: HTMLElement;
  private stopSuspenseSubEl!: HTMLElement;

  private calloutEl!: HTMLElement;
  private calloutMainEl!: HTMLElement;
  private calloutSubEl!: HTMLElement;

  private resultScreenEl!: HTMLElement;
  private pauseOverlayEl!: HTMLElement;
  private encyclopediaModalEl!: HTMLElement;
  private encyclopediaStatsEl!: HTMLElement;
  private encyclopediaTabsEl!: HTMLElement;
  private encyclopediaGridEl!: HTMLElement;
  private encyclopediaDetailEl!: HTMLElement;
  private encyclopediaFooterResetEl!: HTMLElement;
  private resetModalEl!: HTMLElement;
  private toastEl!: HTMLElement;

  private pauseVisible = false;
  private resetModalOpen = false;
  private resultOpenedAtMs = 0;
  private lastUiButtonAtMs = 0;

  private calloutTimer: number | null = null;
  private calloutRemainingSec = 0;
  private flashTimer: number | null = null;
  private countdownTimer: number | null = null;
  private toastTimer: number | null = null;

  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundForceReleaseBrake: () => void;
  private readonly boundVisibilityChange: () => void;

  constructor(options: UIManagerOptions);
  constructor(
    root: HTMLElement,
    saveManager: SaveManager,
    soundSystem?: ISoundSystem,
    callbacks?: UIManagerCallbacks
  );
  constructor(
    saveManager: SaveManager,
    soundSystem?: ISoundSystem,
    callbacks?: UIManagerCallbacks
  );
  constructor(
    arg1: HTMLElement | UIManagerOptions | SaveManager,
    arg2?: SaveManager | ISoundSystem,
    arg3?: ISoundSystem | UIManagerCallbacks,
    arg4?: UIManagerCallbacks
  ) {
    if (arg1 instanceof HTMLElement) {
      this.root = arg1;
      this.saveManager = arg2 as SaveManager;
      this.soundSystem = arg3 as ISoundSystem | undefined;
      this.callbacks = arg4 ?? {};
    } else if ('saveManager' in arg1) {
      this.root =
        arg1.root ??
        document.getElementById('ui-root') ??
        document.body;
      this.saveManager = arg1.saveManager;
      this.soundSystem = arg1.soundSystem;
      this.callbacks = arg1.callbacks ?? {};
    } else {
      this.root = document.getElementById('ui-root') ?? document.body;
      this.saveManager = arg1;
      this.soundSystem = arg2 as ISoundSystem | undefined;
      this.callbacks = (arg3 as UIManagerCallbacks | undefined) ?? {};
    }

    this.boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
    this.boundForceReleaseBrake = () => this.releaseBrakePedal();
    this.boundVisibilityChange = () => {
      if (document.hidden) {
        this.releaseBrakePedal();
      }
    };

    this.buildDom();
    this.bindGlobalListeners();
    this.refreshFromSave();
    this.setPhase('title');
  }

  public setCallbacks(callbacks: Partial<UIManagerCallbacks>): void {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public isBrakePedalPressed(): boolean {
    return this.brakePointerPressed;
  }

  public isEncyclopediaOpen(): boolean {
    return this.encyclopediaOpen;
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="cr-ui-layer">
        <!-- Screen Flash Overlay -->
        <div class="cr-flash-overlay" id="cr-flash-overlay" aria-hidden="true"></div>

        <!-- Subtle Edge-Only Warm Canyon Vignette (center 100% clear for live 3D car & highway!) -->
        <div class="cr-edge-vignette" id="cr-edge-vignette" aria-hidden="true"></div>

        <!-- ==================== TITLE SCREEN ==================== -->
        <section class="cr-title-screen" id="cr-title-screen" aria-label="タイトル画面">
          <header class="cr-title-top">
            <div class="cr-title-logo-wrap">
              ${renderTitleLogoSvg()}
            </div>
            <div class="cr-title-hook-badge">
              <span class="cr-hook-icon">${getUiIconSvg('warningIcon')}</span>
              <span class="cr-hook-text">100m先の断崖ギリギリでピタッと止まれ！</span>
            </div>
          </header>

          <!-- Center viewport intentionally kept open so the live 3D Canyon Highway & idling red V8 stunt coupe shine! -->
          <div class="cr-title-stage-spacer" aria-hidden="true"></div>

          <footer class="cr-title-bottom">
            <div class="cr-title-records-row">
              <div class="cr-stat-chip">
                <span class="cr-chip-icon">${getUiIconSvg('flagIcon')}</span>
                <span class="cr-chip-label">最高寸止め記録</span>
                <strong class="cr-chip-val cr-num" id="cr-title-best-val">--.--m</strong>
              </div>
              <div class="cr-stat-chip cr-stat-chip--accent">
                <span class="cr-chip-icon">${getUiIconSvg('bookIcon')}</span>
                <span class="cr-chip-label">転落図鑑</span>
                <strong class="cr-chip-val cr-num" id="cr-title-dex-val">0 / ${TOTAL_EVENTS_COUNT}</strong>
              </div>
            </div>

            <div class="cr-title-cta-row">
              <button type="button" class="cr-btn cr-btn--primary cr-btn--hero" id="cr-btn-start">
                <span class="cr-btn-main-label">レース開始！</span>
                <span class="cr-btn-sub-key">SPACE</span>
                <span class="cr-touch-only cr-btn-touch-tag">タップでスタート</span>
              </button>
            </div>

            <div class="cr-title-util-row">
              <button type="button" class="cr-btn cr-btn--secondary" id="cr-title-btn-dex">
                <span class="cr-btn-svg">${getUiIconSvg('bookIcon')}</span>
                <span>転落図鑑</span>
                <span class="cr-pill-counter cr-num" id="cr-title-btn-dex-count">0/${TOTAL_EVENTS_COUNT}</span>
              </button>
              <button type="button" class="cr-btn cr-btn--icon" id="cr-title-btn-bgm" aria-label="BGM切替" title="BGM ON/OFF">
                ${getUiIconSvg('musicIcon')}
              </button>
              <button type="button" class="cr-btn cr-btn--icon" id="cr-title-btn-mute" aria-label="サウンド切替" title="サウンド ON/OFF">
                ${getUiIconSvg('volumeOn')}
              </button>
              <button type="button" class="cr-btn cr-btn--reset-title" id="cr-title-btn-reset" aria-label="進捗リセット" title="セーブ進捗をリセット">
                ${getUiIconSvg('resetIcon')}
                <span>進捗リセット</span>
              </button>
            </div>
          </footer>
        </section>

        <!-- ==================== ACTIVE GAMEPLAY HUD ==================== -->
        <section class="cr-hud is-hidden" id="cr-hud" aria-label="プレイ中HUD">
          <div class="cr-hud-top-bar">
            <!-- Top-Left: Tachometer / Speed / Tire Heat Cluster -->
            <div class="cr-hud-speed-plate">
              <div class="cr-speed-main-row">
                <span class="cr-speed-num cr-num" id="cr-hud-speed">000</span>
                <div class="cr-speed-meta">
                  <span class="cr-gear-badge cr-num" id="cr-hud-gear">G1</span>
                  <span class="cr-speed-unit">km/h</span>
                </div>
              </div>
              <div class="cr-heat-row">
                <div class="cr-heat-header">
                  <span class="cr-heat-label">TIRE HEAT</span>
                  <span class="cr-lock-badge is-hidden" id="cr-hud-lock-badge">LOCK!</span>
                </div>
                <div class="cr-heat-track" id="cr-hud-heat-track">
                  <div class="cr-heat-fill" id="cr-hud-heat-fill"></div>
                </div>
              </div>
            </div>

            <!-- Top-Center: Bold Highway Distance Odometer -->
            <div class="cr-hud-odometer-plate">
              <div class="cr-odo-dist-row">
                <span class="cr-odo-val cr-num" id="cr-hud-dist">00.00</span>
                <span class="cr-odo-unit">m</span>
              </div>
              <div class="cr-odo-remain-pill" id="cr-hud-remain-pill">
                <span class="cr-remain-prefix">残り</span>
                <strong class="cr-remain-val cr-num" id="cr-hud-remain-val">100.00 m</strong>
              </div>
            </div>

            <!-- Top-Right: Horn, Encyclopedia, Mute -->
            <div class="cr-hud-actions">
              <button type="button" class="cr-btn cr-btn--hud-action cr-btn--horn" id="cr-hud-btn-horn" aria-label="クラクション (H)" title="クラクション (H)">
                <span class="cr-btn-svg">${getUiIconSvg('hornIcon')}</span>
                <span class="cr-hud-key-tag">H</span>
              </button>
              <button type="button" class="cr-btn cr-btn--hud-action" id="cr-hud-btn-dex" aria-label="転落図鑑を開く" title="転落図鑑">
                <span class="cr-btn-svg">${getUiIconSvg('bookIcon')}</span>
                <span class="cr-hud-dex-count cr-num" id="cr-hud-dex-count">0/${TOTAL_EVENTS_COUNT}</span>
              </button>
              <button type="button" class="cr-btn cr-btn--hud-icon" id="cr-hud-btn-mute" aria-label="サウンド切替" title="サウンド ON/OFF">
                ${getUiIconSvg('volumeOn')}
              </button>
            </div>
          </div>

          <!-- Bottom-Right: Tactile Ribbed Metallic BRAKE PEDAL -->
          <div class="cr-hud-bottom-controls" id="cr-hud-bottom-controls">
            <button
              type="button"
              class="cr-brake-pedal"
              id="cr-hud-brake-btn"
              aria-label="ブレーキペダル（長押し）"
            >
              <span class="cr-pedal-svg-wrap">${getUiIconSvg('brakePedal')}</span>
              <span class="cr-pedal-copy">
                <strong class="cr-pedal-title">BRAKE</strong>
                <small class="cr-pedal-hint">
                  <span class="cr-pc-only">SPACE / 長押し：ブレーキ</span>
                  <span class="cr-touch-only">長押しでブレーキ</span>
                </small>
              </span>
            </button>
          </div>
        </section>

        <!-- ==================== COUNTDOWN / SUSPENSE / CALLOUT BANNERS ==================== -->
        <div class="cr-countdown-stamp is-hidden" id="cr-countdown-stamp" aria-live="assertive"></div>

        <div class="cr-stop-suspense is-hidden" id="cr-stop-suspense" aria-live="polite">
          <div class="cr-stop-suspense-plate">
            <div class="cr-stop-suspense-main cr-num" id="cr-stop-suspense-main">STOP! 00.00m</div>
            <div class="cr-stop-suspense-sub cr-num" id="cr-stop-suspense-sub">崖まで残り 100.00m</div>
          </div>
        </div>

        <div class="cr-callout-banner is-hidden" id="cr-callout-banner" aria-live="polite">
          <div class="cr-callout-plate">
            <div class="cr-callout-main" id="cr-callout-main"></div>
            <div class="cr-callout-sub" id="cr-callout-sub"></div>
          </div>
        </div>

        <!-- ==================== VISIBILITY PAUSE OVERLAY ==================== -->
        <section class="cr-pause-overlay is-hidden" id="cr-pause-overlay" role="dialog" aria-modal="true" aria-label="一時停止中">
          <div class="cr-pause-card">
            <h2 class="cr-pause-title">一時停止中</h2>
            <p class="cr-pause-sub">
              <span class="cr-pc-only">タップ または SPACEキーで再開</span>
              <span class="cr-touch-only">画面をタップして再開</span>
            </p>
            <button type="button" class="cr-btn cr-btn--primary" id="cr-pause-resume-btn">
              <span>再開する</span>
            </button>
          </div>
        </section>

        <!-- ==================== RESULT SCREEN ==================== -->
        <section class="cr-result-screen is-hidden" id="cr-result-screen" aria-label="リザルト画面"></section>

        <!-- ==================== FALL ENCYCLOPEDIA MODAL (転落図鑑) ==================== -->
        <section class="cr-modal-backdrop is-hidden" id="cr-dex-modal" role="dialog" aria-modal="true" aria-label="転落図鑑">
          <div class="cr-dex-panel">
            <header class="cr-dex-header">
              <div class="cr-dex-title-group">
                <span class="cr-dex-title-icon">${getUiIconSvg('bookIcon')}</span>
                <div>
                  <h2 class="cr-dex-title">転落図鑑 <span class="cr-dex-sub">FALL ENCYCLOPEDIA</span></h2>
                </div>
              </div>
              <button type="button" class="cr-btn cr-btn--close" id="cr-dex-close-btn" aria-label="閉じる">
                ${getUiIconSvg('closeIcon')}
              </button>
            </header>

            <div class="cr-dex-stats-bar" id="cr-dex-stats-bar"></div>
            <nav class="cr-dex-tabs" id="cr-dex-tabs" aria-label="図鑑カテゴリ"></nav>
            <div class="cr-dex-scroll-body" id="cr-dex-scroll-body">
              <div class="cr-dex-detail-drawer is-hidden" id="cr-dex-detail"></div>
              <div class="cr-dex-grid" id="cr-dex-grid"></div>
            </div>

            <footer class="cr-dex-footer">
              <div class="cr-dex-reset-area" id="cr-dex-reset-area"></div>
              <button type="button" class="cr-btn cr-btn--secondary cr-btn--sm" id="cr-dex-footer-close">
                とじる <span class="cr-pc-only">(ESC)</span>
              </button>
            </footer>
          </div>
        </section>

        <!-- ==================== 2-STEP PROGRESS RESET CONFIRMATION MODAL ==================== -->
        <section class="cr-reset-modal is-hidden" id="cr-reset-modal" role="dialog" aria-modal="true" aria-label="進捗リセット確認">
          <div class="cr-reset-card">
            <div class="cr-reset-header">
              ${getUiIconSvg('warningIcon')}
              <h2 class="cr-reset-title">進捗リセットの確認</h2>
            </div>
            <p class="cr-reset-desc">
              発見済みの転落図鑑・最高寸止め記録・谷底極秘工事の進捗をすべて初期化しますか？
            </p>
            <p class="cr-reset-note">※音量・ミュート設定はそのまま保持されます</p>
            <div class="cr-reset-actions">
              <button type="button" class="cr-btn cr-btn--reset-cancel" id="cr-reset-cancel-btn">
                キャンセル
              </button>
              <button type="button" class="cr-btn cr-btn--danger-confirm" id="cr-reset-confirm-btn">
                初期化する
              </button>
            </div>
          </div>
        </section>

        <!-- ==================== TOAST NOTIFICATION ==================== -->
        <div class="cr-toast is-hidden" id="cr-toast" role="status" aria-live="polite"></div>
      </div>
    `;

    this.flashEl = this.root.querySelector('#cr-flash-overlay')!;
    this.titleScreenEl = this.root.querySelector('#cr-title-screen')!;
    this.titleBestValEl = this.root.querySelector('#cr-title-best-val')!;
    this.titleDexCountEl = this.root.querySelector('#cr-title-dex-val')!;
    this.titleBtnDexCountEl = this.root.querySelector('#cr-title-btn-dex-count')!;
    this.titleMuteBtn = this.root.querySelector('#cr-title-btn-mute')!;
    this.titleBgmBtn = this.root.querySelector('#cr-title-btn-bgm')!;

    this.hudEl = this.root.querySelector('#cr-hud')!;
    this.hudSpeedValEl = this.root.querySelector('#cr-hud-speed')!;
    this.hudGearValEl = this.root.querySelector('#cr-hud-gear')!;
    this.hudHeatFillEl = this.root.querySelector('#cr-hud-heat-fill')!;
    this.hudLockBadgeEl = this.root.querySelector('#cr-hud-lock-badge')!;
    this.hudDistValEl = this.root.querySelector('#cr-hud-dist')!;
    this.hudRemainPillEl = this.root.querySelector('#cr-hud-remain-pill')!;
    this.hudRemainValEl = this.root.querySelector('#cr-hud-remain-val')!;
    this.hudDexBtnLabelEl = this.root.querySelector('#cr-hud-dex-count')!;
    this.hudMuteBtn = this.root.querySelector('#cr-hud-btn-mute')!;
    this.hudControlsRowEl = this.root.querySelector('#cr-hud-bottom-controls')!;
    this.hudBrakeBtn = this.root.querySelector('#cr-hud-brake-btn')!;

    this.countdownEl = this.root.querySelector('#cr-countdown-stamp')!;
    this.stopSuspenseEl = this.root.querySelector('#cr-stop-suspense')!;
    this.stopSuspenseMainEl = this.root.querySelector('#cr-stop-suspense-main')!;
    this.stopSuspenseSubEl = this.root.querySelector('#cr-stop-suspense-sub')!;

    this.calloutEl = this.root.querySelector('#cr-callout-banner')!;
    this.calloutMainEl = this.root.querySelector('#cr-callout-main')!;
    this.calloutSubEl = this.root.querySelector('#cr-callout-sub')!;

    this.pauseOverlayEl = this.root.querySelector('#cr-pause-overlay')!;
    this.resultScreenEl = this.root.querySelector('#cr-result-screen')!;
    this.encyclopediaModalEl = this.root.querySelector('#cr-dex-modal')!;
    this.encyclopediaStatsEl = this.root.querySelector('#cr-dex-stats-bar')!;
    this.encyclopediaTabsEl = this.root.querySelector('#cr-dex-tabs')!;
    this.encyclopediaGridEl = this.root.querySelector('#cr-dex-grid')!;
    this.encyclopediaDetailEl = this.root.querySelector('#cr-dex-detail')!;
    this.encyclopediaFooterResetEl = this.root.querySelector('#cr-dex-reset-area')!;
    this.resetModalEl = this.root.querySelector('#cr-reset-modal')!;
    this.toastEl = this.root.querySelector('#cr-toast')!;

    this.bindButtonEvents();
  }

  public showPauseOverlay(visible: boolean): void {
    this.pauseVisible = visible;
    this.pauseOverlayEl.classList.toggle('is-hidden', !visible);
    if (visible) {
      this.releaseBrakePedal();
    }
  }

  public openResetConfirmModal(): void {
    this.resetModalOpen = true;
    this.resetModalEl.classList.remove('is-hidden');
    this.soundSystem?.playCue('ui_click');
  }

  public closeResetConfirmModal(): void {
    if (!this.resetModalOpen) return;
    this.resetModalOpen = false;
    this.resetModalEl.classList.add('is-hidden');
  }

  public showToast(message: string, durationMs = 2400): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('is-hidden');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('is-hidden');
      this.toastTimer = null;
    }, durationMs);
  }

  private executeProgressReset(): void {
    this.saveManager.resetSave();
    this.confirmResetPending = false;
    this.selectedEventId = null;
    this.closeResetConfirmModal();
    this.soundSystem?.playCue('ui_back');
    this.refreshFromSave();
    this.callbacks.onSaveReset?.();
    this.showToast('進捗をリセットしました');
  }

  private runDebouncedUiButton(e: Event | undefined, fn: () => void): void {
    e?.stopPropagation();
    const now = performance.now();
    if (now - this.lastUiButtonAtMs < 150) return;
    this.lastUiButtonAtMs = now;
    fn();
  }

  private bindButtonEvents(): void {
    // Pause overlay tap/click resume
    this.pauseOverlayEl.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => {
        void this.soundSystem?.unlock();
        this.soundSystem?.playCue('ui_click');
        this.callbacks.onResumeFromPause?.();
      });
    });

    // Title CTA
    const startBtn = this.root.querySelector('#cr-btn-start')!;
    startBtn.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => {
        void this.soundSystem?.unlock();
        this.soundSystem?.playCue('ui_click');
        this.callbacks.onStartRun?.();
      });
    });

    // Encyclopedia open buttons
    const titleDexBtn = this.root.querySelector('#cr-title-btn-dex')!;
    titleDexBtn.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => {
        void this.soundSystem?.unlock();
        this.openEncyclopedia('all');
      });
    });

    const hudDexBtn = this.root.querySelector('#cr-hud-btn-dex')!;
    hudDexBtn.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => {
        void this.soundSystem?.unlock();
        this.releaseBrakePedal();
        this.openEncyclopedia('all');
      });
    });

    // Encyclopedia close buttons & backdrop click
    this.root.querySelector('#cr-dex-close-btn')!.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => this.closeEncyclopedia());
    });
    this.root.querySelector('#cr-dex-footer-close')!.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => this.closeEncyclopedia());
    });
    this.encyclopediaModalEl.addEventListener('click', (e) => {
      if (e.target === this.encyclopediaModalEl) {
        this.runDebouncedUiButton(e, () => this.closeEncyclopedia());
      }
    });

    // Title Progress Reset button & shared 2-step confirmation modal buttons
    this.root.querySelector('#cr-title-btn-reset')!.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => {
        void this.soundSystem?.unlock();
        this.openResetConfirmModal();
      });
    });
    this.root.querySelector('#cr-reset-cancel-btn')!.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => {
        this.soundSystem?.playCue('ui_click');
        this.closeResetConfirmModal();
      });
    });
    this.root.querySelector('#cr-reset-confirm-btn')!.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => this.executeProgressReset());
    });
    this.resetModalEl.addEventListener('click', (e) => {
      if (e.target === this.resetModalEl) {
        this.runDebouncedUiButton(e, () => {
          this.soundSystem?.playCue('ui_click');
          this.closeResetConfirmModal();
        });
      }
    });

    // Audio toggles
    this.titleMuteBtn.addEventListener('click', (e) =>
      this.runDebouncedUiButton(e, () => this.toggleMute())
    );
    this.hudMuteBtn.addEventListener('click', (e) =>
      this.runDebouncedUiButton(e, () => this.toggleMute())
    );
    this.titleBgmBtn.addEventListener('click', (e) =>
      this.runDebouncedUiButton(e, () => this.toggleBgmMute())
    );

    // Horn button
    const hornBtn = this.root.querySelector('#cr-hud-btn-horn')!;
    hornBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      void this.soundSystem?.unlock();
      this.callbacks.onHornTrigger?.();
    });

    // Tactile Brake Pedal pointer lifecycle (anti-stuck guarantee!)
    this.hudBrakeBtn.addEventListener('contextmenu', (e) => e.preventDefault());

    this.hudBrakeBtn.addEventListener('pointerdown', (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      void this.soundSystem?.unlock();
      this.brakePointerId = e.pointerId;
      try {
        this.hudBrakeBtn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic event capture errors
      }
      this.setBrakePedalPointerState(true);
    });

    const onPointerEnd = (e: PointerEvent) => {
      if (this.brakePointerId !== null && e.pointerId !== this.brakePointerId) {
        return;
      }
      this.releaseBrakePedal();
    };

    this.hudBrakeBtn.addEventListener('pointerup', onPointerEnd);
    this.hudBrakeBtn.addEventListener('pointercancel', onPointerEnd);
    this.hudBrakeBtn.addEventListener('lostpointercapture', onPointerEnd);
  }

  private bindGlobalListeners(): void {
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('blur', this.boundForceReleaseBrake);
    document.addEventListener('visibilitychange', this.boundVisibilityChange);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;

    if (this.pauseVisible) {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        this.runDebouncedUiButton(e, () => {
          void this.soundSystem?.unlock();
          this.soundSystem?.playCue('ui_click');
          this.callbacks.onResumeFromPause?.();
        });
      }
      return;
    }

    if (this.resetModalOpen) {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.closeResetConfirmModal();
      }
      return;
    }

    if (this.encyclopediaOpen) {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.closeEncyclopedia();
      }
      return;
    }

    if (this.phase === 'title' && (e.code === 'Space' || e.code === 'Enter')) {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'BUTTON' && document.activeElement?.id !== 'cr-btn-start') {
        return;
      }
      e.preventDefault();
      this.runDebouncedUiButton(e, () => {
        void this.soundSystem?.unlock();
        this.soundSystem?.playCue('ui_click');
        this.callbacks.onStartRun?.();
      });
      return;
    }

    if (this.phase === 'result' && (e.code === 'Space' || e.code === 'Enter')) {
      if (performance.now() - this.resultOpenedAtMs < 400) {
        e.preventDefault();
        return;
      }
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'BUTTON' && !document.activeElement?.classList.contains('cr-result-retry-btn')) {
        return;
      }
      e.preventDefault();
      this.runDebouncedUiButton(e, () => {
        void this.soundSystem?.unlock();
        this.soundSystem?.playCue('ui_click');
        this.callbacks.onRetryRun?.();
      });
    }
  }

  private setBrakePedalPointerState(pressed: boolean): void {
    if (this.brakePointerPressed === pressed) return;
    this.brakePointerPressed = pressed;
    this.hudBrakeBtn.classList.toggle('is-pressed', pressed);
    this.callbacks.onBrakeChange?.(pressed);
  }

  private releaseBrakePedal(): void {
    if (this.brakePointerId !== null) {
      try {
        if (this.hudBrakeBtn.hasPointerCapture(this.brakePointerId)) {
          this.hudBrakeBtn.releasePointerCapture(this.brakePointerId);
        }
      } catch {
        // Safe ignore
      }
      this.brakePointerId = null;
    }
    this.setBrakePedalPointerState(false);
  }

  private toggleMute(): void {
    void this.soundSystem?.unlock();
    const current = this.soundSystem ? this.soundSystem.isMuted() : this.saveManager.getSave().muted;
    const next = !current;
    this.soundSystem?.setMuted(next);
    this.saveManager.setMuted(next);
    if (!next) {
      this.soundSystem?.playCue('ui_click');
    }
    this.refreshAudioButtons();
    this.callbacks.onToggleMute?.(next);
  }

  private toggleBgmMute(): void {
    void this.soundSystem?.unlock();
    const current = this.soundSystem
      ? this.soundSystem.isBgmMuted()
      : this.saveManager.getSave().bgmMuted;
    const next = !current;
    this.soundSystem?.setBgmMuted(next);
    this.saveManager.setBgmMuted(next);
    this.soundSystem?.playCue('ui_click');
    this.refreshAudioButtons();
    this.callbacks.onToggleBgmMute?.(next);
  }

  private refreshAudioButtons(): void {
    const save = this.saveManager.getSave();
    const muted = this.soundSystem ? this.soundSystem.isMuted() : save.muted;
    const bgmMuted = this.soundSystem ? this.soundSystem.isBgmMuted() : save.bgmMuted;

    this.titleMuteBtn.innerHTML = getUiIconSvg(muted ? 'volumeOff' : 'volumeOn');
    this.titleMuteBtn.classList.toggle('is-muted', muted);

    this.hudMuteBtn.innerHTML = getUiIconSvg(muted ? 'volumeOff' : 'volumeOn');
    this.hudMuteBtn.classList.toggle('is-muted', muted);

    this.titleBgmBtn.innerHTML = getUiIconSvg(bgmMuted ? 'musicOff' : 'musicIcon');
    this.titleBgmBtn.classList.toggle('is-muted', bgmMuted);
  }

  public refreshFromSave(): void {
    const save = this.saveManager.getSave();
    const foundCount = save.discoveredIds.length;

    this.titleBestValEl.textContent =
      save.bestStopDistanceM !== null ? `${save.bestStopDistanceM.toFixed(2)}m` : '--.--m';
    this.titleDexCountEl.textContent = `${foundCount} / ${TOTAL_EVENTS_COUNT}`;
    this.titleBtnDexCountEl.textContent = `${foundCount}/${TOTAL_EVENTS_COUNT}`;
    this.hudDexBtnLabelEl.textContent = `${foundCount}/${TOTAL_EVENTS_COUNT}`;

    this.refreshAudioButtons();

    if (this.encyclopediaOpen) {
      this.renderEncyclopediaContent(save);
    }
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;

    if (phase !== 'driving' && phase !== 'countdown' && phase !== 'stopping_pause') {
      this.releaseBrakePedal();
    }

    const showTitle = phase === 'title';
    const showHud =
      phase === 'countdown' ||
      phase === 'driving' ||
      phase === 'stopping_pause';
    const showPedal = phase === 'countdown' || phase === 'driving' || phase === 'stopping_pause';
    const showResult = phase === 'result';

    this.titleScreenEl.classList.toggle('is-hidden', !showTitle);
    this.hudEl.classList.toggle('is-hidden', !showHud);
    this.hudControlsRowEl.classList.toggle('is-hidden', !showPedal);
    this.resultScreenEl.classList.toggle('is-hidden', !showResult);

    if (phase !== 'stopping_pause') {
      this.hideStopSuspense();
    }
    if (phase === 'title' || phase === 'countdown') {
      this.clearCallout();
    }
    if (phase !== 'countdown' && phase !== 'driving') {
      this.countdownEl.classList.add('is-hidden');
    }

    if (showTitle) {
      this.refreshFromSave();
    }
  }

  public tick(dt: number): void {
    if (this.calloutRemainingSec > 0) {
      this.calloutRemainingSec -= dt;
      if (this.calloutRemainingSec <= 0) {
        this.calloutRemainingSec = 0;
        this.calloutEl.classList.add('is-hidden');
      }
    }
  }

  public updateHud(snapshot: VehicleStateSnapshot, remainingOverride?: number): void {
    const speedInt = Math.max(0, Math.round(Math.abs(snapshot.speedKmh)));
    this.hudSpeedValEl.textContent = String(speedInt).padStart(3, '0');
    this.hudGearValEl.textContent = `G${Math.max(1, Math.min(5, snapshot.gear))}`;

    const heatPct = snapshot.isLockedUp
      ? 100
      : Math.max(0, Math.min(100, (snapshot.tireHeat / 0.72) * 100));
    this.hudHeatFillEl.style.width = `${heatPct.toFixed(1)}%`;
    this.hudHeatFillEl.classList.toggle('is-hot', heatPct >= 62);
    this.hudHeatFillEl.classList.toggle('is-critical', heatPct >= 86 || snapshot.isLockedUp);
    this.hudHeatFillEl.parentElement?.classList.toggle('is-locked', snapshot.isLockedUp);
    this.hudLockBadgeEl.classList.toggle('is-hidden', !snapshot.isLockedUp);

    const clampedZ = Math.max(0, snapshot.z);
    const displayDist = Math.min(999.99, clampedZ);
    this.hudDistValEl.textContent = displayDist.toFixed(2).padStart(5, '0');

    const rem =
      remainingOverride !== undefined ? remainingOverride : Math.max(0, 100 - clampedZ);

    this.hudRemainPillEl.classList.remove('is-caution', 'is-danger');
    if (clampedZ > 100.05) {
      this.hudRemainPillEl.classList.add('is-danger');
      this.hudRemainValEl.textContent = 'CLIFF OVER!';
    } else {
      this.hudRemainValEl.textContent = `${rem.toFixed(2)} m`;
      if (rem < 8) {
        this.hudRemainPillEl.classList.add('is-danger');
      } else if (rem < 25) {
        this.hudRemainPillEl.classList.add('is-caution');
      }
    }

    // Reflect keyboard or pointer braking visually on the metallic pedal!
    this.hudBrakeBtn.classList.toggle('is-pressed', snapshot.isBraking || this.brakePointerPressed);
  }

  public showCountdown(step: number | string | null): void {
    if (this.countdownTimer !== null) {
      window.clearTimeout(this.countdownTimer);
      this.countdownTimer = null;
    }

    if (step === null || step === '') {
      this.countdownEl.classList.add('is-hidden');
      return;
    }

    const label = typeof step === 'number' ? String(step) : step;
    const isGo = label.toUpperCase().includes('GO');

    this.countdownEl.innerHTML = `<span class="cr-countdown-glyph ${
      isGo ? 'is-go' : ''
    }">${escapeHtml(isGo ? 'GO!!' : label)}</span>`;
    this.countdownEl.classList.remove('is-hidden');

    // Retrigger pop animation cleanly
    this.countdownEl.classList.remove('is-pop');
    void this.countdownEl.offsetWidth;
    this.countdownEl.classList.add('is-pop');

    if (isGo) {
      this.countdownTimer = window.setTimeout(() => {
        this.countdownEl.classList.add('is-hidden');
      }, 650);
    }
  }

  public showStopSuspense(stopDistanceM: number, remainingM?: number): void {
    const rem = remainingM ?? Math.max(0, 100 - stopDistanceM);
    this.stopSuspenseMainEl.textContent = `STOP! ${stopDistanceM.toFixed(2)}m`;
    this.stopSuspenseSubEl.textContent = `残り ${rem.toFixed(2)}m`;
    this.stopSuspenseEl.classList.remove('is-hidden');
    this.stopSuspenseEl.classList.remove('is-pop');
    void this.stopSuspenseEl.offsetWidth;
    this.stopSuspenseEl.classList.add('is-pop');
  }

  public hideStopSuspense(): void {
    this.stopSuspenseEl.classList.add('is-hidden');
  }

  public showCallout(
    text: string,
    subtext?: string,
    tone: 'danger' | 'funny' | 'miracle' = 'funny',
    durationMs = 2800
  ): void {
    if (this.calloutTimer !== null) {
      window.clearTimeout(this.calloutTimer);
      this.calloutTimer = null;
    }

    this.calloutMainEl.textContent = text;
    this.calloutSubEl.textContent = subtext ?? '';
    this.calloutSubEl.classList.toggle('is-hidden', !subtext);

    this.calloutEl.classList.remove('is-hidden', 'tone-danger', 'tone-funny', 'tone-miracle', 'is-pop');
    this.calloutEl.classList.add(`tone-${tone}`);
    void this.calloutEl.offsetWidth;
    this.calloutEl.classList.add('is-pop');

    this.calloutRemainingSec = durationMs > 0 ? durationMs / 1000 : 0;
  }

  public clearCallout(): void {
    if (this.calloutTimer !== null) {
      window.clearTimeout(this.calloutTimer);
      this.calloutTimer = null;
    }
    this.calloutRemainingSec = 0;
    this.calloutEl.classList.add('is-hidden');
  }

  public flashScreen(colorCss = 'rgba(255, 251, 235, 0.85)', durationMs = 260): void {
    if (this.flashTimer !== null) {
      window.clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }

    this.flashEl.style.background = colorCss;
    this.flashEl.style.transition = 'none';
    this.flashEl.style.opacity = '1';
    void this.flashEl.offsetWidth;

    const dur = Math.max(80, durationMs);
    this.flashEl.style.transition = `opacity ${dur}ms cubic-bezier(0.16, 1, 0.3, 1)`;
    this.flashEl.style.opacity = '0';

    this.flashTimer = window.setTimeout(() => {
      this.flashEl.style.opacity = '0';
    }, dur + 30);
  }

  public showResult(summary: ResultSummary): void {
    this.resultOpenedAtMs = performance.now();
    this.refreshFromSave();
    this.setPhase('result');

    const ev = summary.event;
    const isMiracle = Boolean(ev.isTrueClear);
    const discoveredSet = this.saveManager.getDiscoveredSet();
    const mesaProg = getSecretMesaProgress(discoveredSet);
    const numLabel = `#${String(ev.number).padStart(2, '0')}`;

    let distanceMetricHtml = '';
    if (isMiracle) {
      distanceMetricHtml = `
        <div class="cr-res-metric cr-res-metric--miracle">
          <span class="cr-res-metric-kicker">MIRACLE JUMP</span>
          <strong class="cr-res-metric-val">ノーブレーキ最高速突破！</strong>
          <span class="cr-res-metric-sub cr-num">最高速度 ${Math.round(summary.telemetry.peakSpeedKmh)} km/h</span>
        </div>
      `;
    } else if (ev.id === 'E35') {
      const wasNoBrake = summary.telemetry.brakePressCount === 0;
      distanceMetricHtml = `
        <div class="cr-res-metric">
          <span class="cr-res-metric-kicker">OVERRUN</span>
          <strong class="cr-res-metric-val cr-num">${
            wasNoBrake ? '100.00m 突破（ノーブレーキ転落）' : '100.00m 突破（減速不足）'
          }</strong>
          <span class="cr-res-metric-sub cr-num">崖突入速度 ${Math.round(summary.telemetry.exitCliffSpeedKmh)} km/h</span>
        </div>
      `;
    } else {
      distanceMetricHtml = `
        <div class="cr-res-metric">
          <span class="cr-res-metric-kicker">停止位置</span>
          <strong class="cr-res-metric-val cr-num">${summary.stopDistanceM.toFixed(2)}m</strong>
          <span class="cr-res-metric-sub cr-num">崖まで残り ${summary.remainingM.toFixed(2)}m</span>
          ${
            summary.isBestRecord
              ? `<span class="cr-badge-burst cr-badge-burst--record">${getUiIconSvg('trophyIcon')} NEW RECORD!</span>`
              : ''
          }
        </div>
      `;
    }

    // Highway Discovery Radar Strip (28 distance segments across 0m .. 100m, ZERO E36 spoiler!)
    const radarCellsHtml = RADAR_SEGMENTS.map((seg) => {
      const found = discoveredSet.has(seg.id);
      const isCurrent = seg.id === ev.id;
      const minM = seg.minMeters ?? 0;
      const maxM = seg.maxMeters ?? 100;
      const rangeText = `${minM.toFixed(1)}m〜${maxM.toFixed(1)}m`;
      const infoText = found
        ? `#${String(seg.number).padStart(2, '0')} (${rangeText}): ${seg.title}`
        : `${rangeText} 付近: 未発見の転落イベント [？]`;

      return `
        <button
          type="button"
          class="cr-radar-seg ${found ? 'is-found' : 'is-locked'} ${isCurrent ? 'is-current' : ''}"
          data-radar-info="${escapeHtml(infoText)}"
          aria-label="${escapeHtml(infoText)}"
        >
          <span class="cr-radar-seg-mark">${found ? '' : '?'}</span>
        </button>
      `;
    }).join('');

    const showPin = !isMiracle && ev.id !== 'E35' && summary.stopDistanceM >= 0 && summary.stopDistanceM <= 100;
    const pinLeftPct = Math.max(1, Math.min(99, summary.stopDistanceM));

    const defaultRadarCaption =
      !isMiracle && ev.minMeters !== undefined && ev.maxMeters !== undefined
        ? `今回: ${summary.stopDistanceM.toFixed(2)}m 地点 — 未発見「？」の距離帯を狙おう！`
        : '未発見「？」の距離帯で止まると新たな転落イベントが発動！';

    const earlyNoBrakeForeshadow =
      ev.id === 'E35' && summary.telemetry.brakePressCount === 0 && !mesaProg.unlocked;

    let mesaStatusHtml = '';
    if (summary.justUnlockedSecretMesa) {
      mesaStatusHtml = `
        <div class="cr-mesa-unlock-banner" id="cr-mesa-unlock-banner">
          <div class="cr-mesa-unlock-icon">${getUiIconSvg('sparkIcon')}</div>
          <div class="cr-mesa-unlock-body">
            <p class="cr-mesa-unlock-title">【渓谷極秘ニュース】谷底で謎の極秘工事が完了したらしい…！</p>
            <p class="cr-mesa-unlock-sub">全距離帯で転落を経験した今なら、「止まる」という常識を捨てて全力疾走してみると…？</p>
          </div>
        </div>
      `;
    } else if (!mesaProg.unlocked) {
      const progressNums = `エリア ${mesaProg.zonesCleared}/${mesaProg.totalZones}・発見 ${Math.min(
        mesaProg.fallEventsCount,
        mesaProg.requiredFallEvents
      )}/${mesaProg.requiredFallEvents}`;
      mesaStatusHtml = earlyNoBrakeForeshadow
        ? `
          <div class="cr-mesa-progress-pill cr-mesa-progress-pill--foreshadow" id="cr-mesa-progress-pill">
            <span>谷底の着地場はまだ工事中…！各エリアの転落データを集めよう</span>
            <strong class="cr-num">${progressNums}</strong>
          </div>
        `
        : `
          <div class="cr-mesa-progress-pill" id="cr-mesa-progress-pill">
            <span>谷底極秘工事</span>
            <strong class="cr-num">${progressNums}</strong>
          </div>
        `;
    }

    this.resultScreenEl.innerHTML = `
      <div class="cr-result-card ${isMiracle ? 'is-miracle' : 'is-fall'}">
        <!-- Top Outcome Banner -->
        <div class="cr-result-header-row">
          <div class="cr-outcome-stamp ${isMiracle ? 'is-miracle' : 'is-fall'}">
            ${isMiracle ? '奇跡の生還！！ TRUE CLEAR!' : '転落！！'}
          </div>
          ${
            summary.isNewDiscovery
              ? `<div class="cr-new-discovery-stamp">
                   <span class="cr-stamp-icon">${getUiIconSvg('sparkIcon')}</span>
                   <span>NEW DISCOVERY! 新発見</span>
                 </div>`
              : ''
          }
        </div>

        <!-- Event Showcase Row (concise 1-line punchline; full archive description stays in Encyclopedia!) -->
        <div class="cr-result-event-box">
          <div class="cr-result-icon-frame ${isMiracle ? 'is-miracle' : ''}">
            ${getEventIconSvg(ev.iconType)}
            <span class="cr-result-ev-no cr-num">${numLabel}</span>
          </div>
          <div class="cr-result-ev-body">
            <div class="cr-result-ev-zone">${escapeHtml(formatZoneBadge(ev, true))}</div>
            <h2 class="cr-result-ev-title">${escapeHtml(ev.title)}</h2>
            <p class="cr-result-ev-subtitle">${escapeHtml(ev.subtitle)}</p>
          </div>
        </div>

        <!-- Distance Telemetry & Secret Valley Construction Progress -->
        ${distanceMetricHtml}
        ${mesaStatusHtml}

        <!-- Highway Discovery Radar Strip (0m ─────── 100m) -->
        <div class="cr-radar-panel">
          <div class="cr-radar-top-row">
            <span class="cr-radar-title">ハイウェイ転落レーダー（0m〜100m）</span>
            <span class="cr-radar-progress cr-num">図鑑発見 ${summary.discoveredCount} / ${summary.totalEvents}</span>
          </div>

          <div class="cr-radar-track-wrap">
            ${
              showPin
                ? `<div class="cr-radar-pin cr-num" style="left: ${pinLeftPct.toFixed(2)}%;">
                     <span class="cr-radar-pin-label">${summary.stopDistanceM.toFixed(1)}m</span>
                   </div>`
                : ''
            }
            <div class="cr-radar-strip" role="group" aria-label="距離別イベント発見レーダー">
              ${radarCellsHtml}
            </div>
            <div class="cr-radar-ticks cr-num">
              <span>0m</span>
              <span>25m</span>
              <span>50m</span>
              <span>75m</span>
              <span class="cr-radar-cliff-tick">100m 断崖</span>
            </div>
          </div>

          <div class="cr-radar-readout" id="cr-radar-readout">${escapeHtml(defaultRadarCaption)}</div>
        </div>

        <!-- Action Buttons -->
        <div class="cr-result-actions">
          <button type="button" class="cr-btn cr-btn--primary cr-result-retry-btn" id="cr-res-btn-retry">
            <span class="cr-btn-svg">${getUiIconSvg('retryIcon')}</span>
            <span class="cr-btn-main-label">もう一回走る！</span>
            <span class="cr-btn-sub-key">SPACE</span>
          </button>
          <div class="cr-result-sub-actions">
            <button type="button" class="cr-btn cr-btn--secondary" id="cr-res-btn-dex">
              <span class="cr-btn-svg">${getUiIconSvg('bookIcon')}</span>
              <span class="cr-num">転落図鑑 (${summary.discoveredCount}/${summary.totalEvents})</span>
            </button>
            <button type="button" class="cr-btn cr-btn--ghost" id="cr-res-btn-title">
              <span class="cr-btn-svg">${getUiIconSvg('homeIcon')}</span>
              <span>タイトルへ</span>
            </button>
          </div>
        </div>
      </div>
    `;

    // Wire radar hover/click readout
    const readoutEl = this.resultScreenEl.querySelector('#cr-radar-readout')!;
    this.resultScreenEl.querySelectorAll<HTMLButtonElement>('.cr-radar-seg').forEach((segBtn) => {
      const showInfo = () => {
        const info = segBtn.getAttribute('data-radar-info');
        if (info) readoutEl.textContent = info;
      };
      segBtn.addEventListener('mouseenter', showInfo);
      segBtn.addEventListener('focus', showInfo);
      segBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.soundSystem?.playCue('ui_click', 1.15, 0.5);
        showInfo();
      });
    });

    // Wire Result CTAs (400ms mis-tap guard on Retry + 150ms shared debounce + stopPropagation)
    this.resultScreenEl.querySelector('#cr-res-btn-retry')!.addEventListener('click', (e) => {
      if (performance.now() - this.resultOpenedAtMs < 400) {
        e.stopPropagation();
        return;
      }
      this.runDebouncedUiButton(e, () => {
        void this.soundSystem?.unlock();
        this.soundSystem?.playCue('ui_click');
        this.callbacks.onRetryRun?.();
      });
    });

    this.resultScreenEl.querySelector('#cr-res-btn-dex')!.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => {
        void this.soundSystem?.unlock();
        this.openEncyclopedia('all');
      });
    });

    this.resultScreenEl.querySelector('#cr-res-btn-title')!.addEventListener('click', (e) => {
      this.runDebouncedUiButton(e, () => {
        void this.soundSystem?.unlock();
        this.soundSystem?.playCue('ui_back');
        this.callbacks.onReturnToTitle?.();
      });
    });
  }

  public hideResult(): void {
    this.resultScreenEl.classList.add('is-hidden');
  }

  // ==================== FALL ENCYCLOPEDIA MODAL (転落図鑑) ====================

  public openEncyclopedia(initialFilter?: EncyclopediaFilterId): void {
    if (initialFilter) {
      this.activeFilter = initialFilter;
    }
    this.confirmResetPending = false;
    this.encyclopediaOpen = true;
    this.soundSystem?.playCue('ui_open');

    this.renderEncyclopediaContent(this.saveManager.getSave());
    this.encyclopediaModalEl.classList.remove('is-hidden');
    this.callbacks.onEncyclopediaToggle?.(true);
  }

  public closeEncyclopedia(): void {
    if (!this.encyclopediaOpen) return;
    this.encyclopediaOpen = false;
    this.selectedEventId = null;
    this.confirmResetPending = false;
    this.soundSystem?.playCue('ui_back');
    this.encyclopediaModalEl.classList.add('is-hidden');
    this.callbacks.onEncyclopediaToggle?.(false);
  }

  private renderEncyclopediaContent(save: SaveData): void {
    const discoveredSet = new Set(save.discoveredIds);
    const mesaProg = getSecretMesaProgress(discoveredSet);
    const foundCount = discoveredSet.size;
    const pct = Math.round((foundCount / TOTAL_EVENTS_COUNT) * 100);
    const bestText =
      save.bestStopDistanceM !== null ? `${save.bestStopDistanceM.toFixed(2)}m` : '--.--m';

    // Stats + Completion Meter + Non-Spoiler Valley Construction Progress
    this.encyclopediaStatsEl.innerHTML = `
      <div class="cr-dex-progress-block">
        <div class="cr-dex-progress-labels">
          <span class="cr-dex-prog-title">コンプリート率</span>
          <strong class="cr-dex-prog-nums cr-num">${foundCount} / ${TOTAL_EVENTS_COUNT} (${pct}%)</strong>
        </div>
        <div class="cr-dex-progress-track">
          <div class="cr-dex-progress-fill" style="width: ${pct}%;"></div>
        </div>
      </div>
      <div class="cr-dex-kpi-row">
        <div class="cr-dex-kpi">
          <span>総挑戦回数</span>
          <strong class="cr-num">${save.totalRuns}回</strong>
        </div>
        <div class="cr-dex-kpi">
          <span>最高寸止め記録</span>
          <strong class="cr-num">${bestText}</strong>
        </div>
        <div class="cr-dex-kpi">
          <span>${save.trueClearCount > 0 ? '生還回数' : mesaProg.unlocked ? '極秘工事' : '谷底工事'}</span>
          <strong class="cr-num">${
            save.trueClearCount > 0
              ? `${save.trueClearCount}回`
              : mesaProg.unlocked
                ? '完了！'
                : `${mesaProg.zonesCleared}/4・${Math.min(mesaProg.fallEventsCount, mesaProg.requiredFallEvents)}/${mesaProg.requiredFallEvents}`
          }</strong>
        </div>
      </div>
    `;

    // Category Filter Tabs
    this.encyclopediaTabsEl.innerHTML = ENCYCLOPEDIA_TABS.map((tab) => {
      const items = EVENTS_CATALOG.filter(tab.match);
      const unlockedInTab = items.filter((ev) => discoveredSet.has(ev.id)).length;
      const isActive = tab.id === this.activeFilter;
      return `
        <button
          type="button"
          class="cr-dex-tab ${isActive ? 'is-active' : ''}"
          data-tab-id="${tab.id}"
        >
          <span>${escapeHtml(tab.label)}</span>
          <span class="cr-dex-tab-count cr-num">${unlockedInTab}/${items.length}</span>
        </button>
      `;
    }).join('');

    const scrollBodyEl = this.root.querySelector<HTMLElement>('#cr-dex-scroll-body');

    this.encyclopediaTabsEl.querySelectorAll<HTMLButtonElement>('.cr-dex-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.getAttribute('data-tab-id') as EncyclopediaFilterId;
        if (nextTab && nextTab !== this.activeFilter) {
          this.activeFilter = nextTab;
          this.selectedEventId = null;
          this.soundSystem?.playCue('ui_click');
          this.renderEncyclopediaContent(this.saveManager.getSave());
          if (scrollBodyEl) scrollBodyEl.scrollTop = 0;
        }
      });
    });

    // Selected Unlocked Detail Spotlight (if any)
    const selectedEv = this.selectedEventId
      ? EVENTS_CATALOG.find((e) => e.id === this.selectedEventId)
      : undefined;

    if (selectedEv && discoveredSet.has(selectedEv.id)) {
      const seenCount = save.eventCounts[selectedEv.id] ?? 1;
      this.encyclopediaDetailEl.classList.remove('is-hidden');
      this.encyclopediaDetailEl.innerHTML = `
        <div class="cr-dex-spotlight ${selectedEv.isTrueClear ? 'is-miracle' : ''}">
          <div class="cr-dex-spotlight-icon">${getEventIconSvg(selectedEv.iconType)}</div>
          <div class="cr-dex-spotlight-body">
            <div class="cr-dex-spotlight-meta">
              <span class="cr-dex-card-no cr-num">#${String(selectedEv.number).padStart(2, '0')}</span>
              <span class="cr-dex-card-zone">${escapeHtml(formatZoneBadge(selectedEv, true))}</span>
              <span class="cr-dex-card-seen cr-num">遭遇 ${seenCount}回</span>
            </div>
            <h3 class="cr-dex-spotlight-title">${escapeHtml(selectedEv.title)}</h3>
            <p class="cr-dex-spotlight-sub">${escapeHtml(selectedEv.subtitle)}</p>
            <p class="cr-dex-spotlight-desc">${escapeHtml(selectedEv.description)}</p>
          </div>
          <button type="button" class="cr-btn cr-btn--close cr-btn--sm" id="cr-dex-spotlight-close" aria-label="詳細を閉じる">
            ${getUiIconSvg('closeIcon')}
          </button>
        </div>
      `;
      this.encyclopediaDetailEl
        .querySelector('#cr-dex-spotlight-close')!
        .addEventListener('click', () => {
          this.selectedEventId = null;
          this.soundSystem?.playCue('ui_back');
          this.renderEncyclopediaContent(this.saveManager.getSave());
        });
    } else {
      this.encyclopediaDetailEl.classList.add('is-hidden');
      this.encyclopediaDetailEl.innerHTML = '';
    }

    // Filtered Cards Grid
    const currentSpec =
      ENCYCLOPEDIA_TABS.find((t) => t.id === this.activeFilter) ?? ENCYCLOPEDIA_TABS[0];
    const filteredEvents = EVENTS_CATALOG.filter(currentSpec.match);

    this.encyclopediaGridEl.innerHTML = filteredEvents
      .map((ev) => {
        const unlocked = discoveredSet.has(ev.id);
        const noStr = `#${String(ev.number).padStart(2, '0')}`;
        const zoneStr = formatZoneBadge(ev, unlocked);
        const isSelected = this.selectedEventId === ev.id;

        if (unlocked) {
          const count = save.eventCounts[ev.id] ?? 1;
          return `
            <article
              class="cr-dex-card is-unlocked ${ev.isTrueClear ? 'is-miracle' : ''} ${
                isSelected ? 'is-selected' : ''
              }"
              data-ev-id="${ev.id}"
              tabindex="0"
              role="button"
              aria-label="${escapeHtml(`${noStr} ${ev.title}`)}"
            >
              <div class="cr-dex-card-top">
                <div class="cr-dex-card-icon">${getEventIconSvg(ev.iconType)}</div>
                <div class="cr-dex-card-head">
                  <div class="cr-dex-card-badges">
                    <span class="cr-dex-card-no cr-num">${noStr}</span>
                    <span class="cr-dex-card-zone">${escapeHtml(zoneStr)}</span>
                    <span class="cr-dex-card-seen cr-num">×${count}</span>
                  </div>
                  <h3 class="cr-dex-card-title">${escapeHtml(ev.title)}</h3>
                </div>
              </div>
              <p class="cr-dex-card-desc">${escapeHtml(ev.description)}</p>
            </article>
          `;
        }

        // Locked card — STRICT E36 non-spoiler compliance with 2-stage exploration progress!
        const mesaProg = getSecretMesaProgress(discoveredSet);
        const safeHint = ev.isSecretSpoiler
          ? mesaProg.unlocked
            ? '？？？【谷底で謎の極秘工事が完了したらしい…「止まる」という常識を捨てて駆け抜けたら…？】'
            : `？？？【4つの距離帯すべてで様々な転落を経験しよう（エリア ${mesaProg.zonesCleared}/4・発見 ${Math.min(
                mesaProg.fallEventsCount,
                mesaProg.requiredFallEvents
              )}/${mesaProg.requiredFallEvents}）】`
          : ev.hint;
        return `
          <article class="cr-dex-card is-locked" aria-label="${noStr} 未発見">
            <div class="cr-dex-card-top">
              <div class="cr-dex-card-icon is-locked-icon">${getUiIconSvg('lockIcon')}</div>
              <div class="cr-dex-card-head">
                <div class="cr-dex-card-badges">
                  <span class="cr-dex-card-no cr-num">${noStr}</span>
                  <span class="cr-dex-card-zone">${escapeHtml(zoneStr)}</span>
                </div>
                <h3 class="cr-dex-card-title is-mystery">？？？？？？</h3>
              </div>
            </div>
            <p class="cr-dex-card-hint">
              <span class="cr-hint-tag">ヒント</span>
              <span>${escapeHtml(safeHint)}</span>
            </p>
          </article>
        `;
      })
      .join('');

    this.encyclopediaGridEl
      .querySelectorAll<HTMLElement>('.cr-dex-card.is-unlocked')
      .forEach((card) => {
        const activate = () => {
          const id = card.getAttribute('data-ev-id');
          if (!id) return;
          const opening = this.selectedEventId !== id;
          this.selectedEventId = opening ? id : null;
          this.soundSystem?.playCue('ui_click');
          this.renderEncyclopediaContent(this.saveManager.getSave());
          if (opening && scrollBodyEl) {
            scrollBodyEl.scrollTo({ top: 0, behavior: 'smooth' });
          }
        };
        card.addEventListener('click', activate);
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            activate();
          }
        });
      });

    // Prominent Progress Reset trigger opening the shared 2-step comic confirmation modal
    this.encyclopediaFooterResetEl.innerHTML = `
      <button type="button" class="cr-btn cr-btn--dex-reset" id="cr-dex-reset-trigger">
        ${getUiIconSvg('resetIcon')}
        <span>進捗リセット</span>
      </button>
    `;
    this.encyclopediaFooterResetEl
      .querySelector('#cr-dex-reset-trigger')!
      .addEventListener('click', (e) => {
        this.runDebouncedUiButton(e, () => {
          this.openResetConfirmModal();
        });
      });
  }

  public dispose(): void {
    this.releaseBrakePedal();
    if (this.calloutTimer !== null) window.clearTimeout(this.calloutTimer);
    if (this.flashTimer !== null) window.clearTimeout(this.flashTimer);
    if (this.countdownTimer !== null) window.clearTimeout(this.countdownTimer);
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('blur', this.boundForceReleaseBrake);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);
  }
}
