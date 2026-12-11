// ヒートマップ用カラーマップ（暗背景で見やすい turbo 近似）。

const STOPS: Array<[number, number, number, number]> = [
  [0.0, 0.12, 0.2, 0.55],
  [0.2, 0.1, 0.55, 0.9],
  [0.4, 0.15, 0.85, 0.75],
  [0.6, 0.65, 0.92, 0.25],
  [0.8, 0.98, 0.65, 0.12],
  [1.0, 0.92, 0.18, 0.15],
];

export function heatColor(t: number, out: Float32Array | number[], offset = 0): void {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  for (let i = 1; i < STOPS.length; i++) {
    const a = STOPS[i - 1]!, b = STOPS[i]!;
    if (x <= b[0]) {
      const f = (x - a[0]) / (b[0] - a[0]);
      out[offset] = a[1] + (b[1] - a[1]) * f;
      out[offset + 1] = a[2] + (b[2] - a[2]) * f;
      out[offset + 2] = a[3] + (b[3] - a[3]) * f;
      return;
    }
  }
  const l = STOPS[STOPS.length - 1]!;
  out[offset] = l[1]; out[offset + 1] = l[2]; out[offset + 2] = l[3];
}

export function heatCss(t: number): string {
  const c = [0, 0, 0];
  heatColor(t, c);
  return `rgb(${Math.round(c[0]! * 255)},${Math.round(c[1]! * 255)},${Math.round(c[2]! * 255)})`;
}

/** 凡例用のCSSグラデーション */
export function heatGradientCss(): string {
  return `linear-gradient(90deg, ${STOPS.map((s) => `rgb(${Math.round(s[1] * 255)},${Math.round(s[2] * 255)},${Math.round(s[3] * 255)}) ${s[0] * 100}%`).join(', ')})`;
}
