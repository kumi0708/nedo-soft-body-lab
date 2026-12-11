// 固定時間刻みのアキュムレーター（仕様書 10章）。
// フレームdeltaの上限・1フレームの最大ステップ数・破棄時間の記録を行う。

export interface ClockOptions {
  fixedDt: number;
  maxFrameDelta?: number; // 既定 0.05 s
  maxStepsPerFrame?: number; // 既定 15
}

export interface ClockTick {
  steps: number;
  /** 最大ステップ数を超えたため破棄したシミュレーション時間（s） */
  droppedTime: number;
}

export class FixedStepClock {
  fixedDt: number;
  maxFrameDelta: number;
  maxStepsPerFrame: number;
  speed = 1;
  paused = false;
  private accumulator = 0;
  totalDropped = 0;
  /** 直近のフレームで遅延（ステップ上限到達）が起きたか */
  lastOverloaded = false;

  constructor(opts: ClockOptions) {
    this.fixedDt = opts.fixedDt;
    this.maxFrameDelta = opts.maxFrameDelta ?? 0.05;
    this.maxStepsPerFrame = opts.maxStepsPerFrame ?? 15;
  }

  /** 実時間のフレームdelta（秒）を受け取り、実行すべき固定ステップ数を返す。 */
  tick(frameDeltaSeconds: number): ClockTick {
    if (this.paused || !Number.isFinite(frameDeltaSeconds) || frameDeltaSeconds <= 0) {
      this.lastOverloaded = false;
      return { steps: 0, droppedTime: 0 };
    }
    // バックグラウンド復帰時などの巨大deltaを上限でクランプ
    const dt = Math.min(frameDeltaSeconds, this.maxFrameDelta) * this.speed;
    this.accumulator += dt;
    let steps = Math.floor(this.accumulator / this.fixedDt + 1e-9);
    let dropped = 0;
    if (steps > this.maxStepsPerFrame) {
      dropped = (steps - this.maxStepsPerFrame) * this.fixedDt;
      steps = this.maxStepsPerFrame;
      this.totalDropped += dropped;
      this.accumulator -= dropped;
    }
    this.accumulator -= steps * this.fixedDt;
    if (this.accumulator < 0) this.accumulator = 0;
    this.lastOverloaded = dropped > 0;
    return { steps, droppedTime: dropped };
  }

  reset(): void {
    this.accumulator = 0;
    this.totalDropped = 0;
    this.lastOverloaded = false;
  }
}
