// 固定長リングバッファ（グラフ用に直近 ~10 秒を保持）。

export class RingBuffer {
  private data: Float64Array;
  private times: Float64Array;
  private head = 0;
  private count = 0;
  readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.data = new Float64Array(capacity);
    this.times = new Float64Array(capacity);
  }

  push(time: number, value: number): void {
    this.times[this.head] = time;
    this.data[this.head] = value;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  get length(): number { return this.count; }

  clear(): void { this.head = 0; this.count = 0; }

  /** 古い順に [time, value] を返す */
  toArray(): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    const start = (this.head - this.count + this.capacity) % this.capacity;
    for (let i = 0; i < this.count; i++) {
      const k = (start + i) % this.capacity;
      out.push([this.times[k]!, this.data[k]!]);
    }
    return out;
  }

  last(): number | null {
    if (this.count === 0) return null;
    return this.data[(this.head - 1 + this.capacity) % this.capacity]!;
  }
}
