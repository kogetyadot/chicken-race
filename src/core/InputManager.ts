export interface InputCallbacks {
  onBrakePress?: () => void;
  onBrakeRelease?: () => void;
  onHorn?: () => void;
  onUserGesture?: () => void; // Audio unlock hook
}

export class InputManager {
  private keyBrake = false;
  private rawKeyDown = false;
  private ignoreKeyUntilRelease = false;
  private uiBrake = false;
  private canvasPointerBrake = false;
  private activePointerId: number | null = null;
  private wasBraking = false;
  private callbacks: InputCallbacks;
  private allowCanvasBrake = false;
  private readonly abortController = new AbortController();

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks = {}) {
    this.callbacks = callbacks;
    this.bindEvents(canvas);
  }

  public dispose(): void {
    this.abortController.abort();
    this.resetAll();
  }

  public setCallbacks(callbacks: InputCallbacks): void {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  public setAllowCanvasBrake(allow: boolean): void {
    this.allowCanvasBrake = allow;
    if (allow) {
      // If Space/S/Down was already held when starting/retrying from Title/Result,
      // ignore it until released so starting a run via Space NEVER triggers an accidental brake!
      if (this.rawKeyDown) {
        this.ignoreKeyUntilRelease = true;
      }
      this.keyBrake = false;
    } else {
      this.keyBrake = false;
      this.canvasPointerBrake = false;
      this.activePointerId = null;
    }
    this.syncBrakeEdges();
  }

  /** Called by UIManager's physical Brake Pedal button */
  public setUiBrakeHeld(held: boolean): void {
    if (held) this.callbacks.onUserGesture?.();
    this.uiBrake = this.allowCanvasBrake ? held : false;
    this.syncBrakeEdges();
  }

  /** Programmatic override for deterministic bot / test hooks */
  public setSimulatedBrake(held: boolean): void {
    this.ignoreKeyUntilRelease = false;
    this.keyBrake = held;
    this.syncBrakeEdges();
  }

  public isBrakeHeld(): boolean {
    return this.keyBrake || this.uiBrake || this.canvasPointerBrake;
  }

  public resetAll(): void {
    this.keyBrake = false;
    this.uiBrake = false;
    this.canvasPointerBrake = false;
    this.activePointerId = null;
    this.wasBraking = false;
    if (this.rawKeyDown) {
      this.ignoreKeyUntilRelease = true;
    }
  }

  private syncBrakeEdges(): void {
    const now = this.isBrakeHeld();
    if (now && !this.wasBraking) {
      this.wasBraking = true;
      this.callbacks.onBrakePress?.();
    } else if (!now && this.wasBraking) {
      this.wasBraking = false;
      this.callbacks.onBrakeRelease?.();
    }
  }

  private bindEvents(canvas: HTMLCanvasElement): void {
    const { signal } = this.abortController;

    window.addEventListener(
      'keydown',
      (e) => {
        this.callbacks.onUserGesture?.();
        if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'KeyS') {
          this.rawKeyDown = true;
          if (!this.allowCanvasBrake || this.ignoreKeyUntilRelease) {
            return;
          }
          e.preventDefault();
          this.keyBrake = true;
          this.syncBrakeEdges();
        } else if (e.code === 'KeyH') {
          if (!e.repeat && this.allowCanvasBrake) {
            this.callbacks.onHorn?.();
          }
        }
      },
      { signal }
    );

    window.addEventListener(
      'keyup',
      (e) => {
        if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'KeyS') {
          this.rawKeyDown = false;
          this.ignoreKeyUntilRelease = false;
          this.keyBrake = false;
          this.syncBrakeEdges();
        }
      },
      { signal }
    );

    canvas.addEventListener(
      'pointerdown',
      (e) => {
        this.callbacks.onUserGesture?.();
        if (!this.allowCanvasBrake) return;
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        this.activePointerId = e.pointerId;
        this.canvasPointerBrake = true;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors on synthetic events
        }
        this.syncBrakeEdges();
      },
      { signal }
    );

    const releasePointer = (e: PointerEvent) => {
      if (this.activePointerId === null || e.pointerId === this.activePointerId) {
        this.activePointerId = null;
        this.canvasPointerBrake = false;
        this.syncBrakeEdges();
      }
    };

    canvas.addEventListener('pointerup', releasePointer, { signal });
    canvas.addEventListener('pointercancel', releasePointer, { signal });
    canvas.addEventListener('lostpointercapture', releasePointer, { signal });

    window.addEventListener(
      'blur',
      () => {
        this.rawKeyDown = false;
        this.ignoreKeyUntilRelease = false;
        this.resetAll();
        this.callbacks.onBrakeRelease?.();
      },
      { signal }
    );

    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          this.rawKeyDown = false;
          this.ignoreKeyUntilRelease = false;
          this.resetAll();
          this.callbacks.onBrakeRelease?.();
        }
      },
      { signal }
    );
  }
}
