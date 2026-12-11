// 汎用UI部品: スライダー、セグメントボタン、グラフ。
import { useEffect, useRef, type ReactNode } from 'react';

export function Slider(props: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  display: string;
  onChange: (v: number) => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <div className="field">
      <div className="row">
        <label>{props.label}</label>
        <span className="val">{props.display}</span>
      </div>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? 0.001}
        value={props.value}
        disabled={props.disabled}
        data-testid={props.testId}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function Seg<T extends string | number>(props: {
  options: ReadonlyArray<{ value: T; label: ReactNode; disabled?: boolean; title?: string }>;
  value: T;
  onChange: (v: T) => void;
  className?: string;
  testId?: string;
}) {
  return (
    <div className={`seg ${props.className ?? ''}`} data-testid={props.testId}>
      {props.options.map((o) => (
        <button
          key={String(o.value)}
          className={o.value === props.value ? 'on' : ''}
          disabled={o.disabled}
          title={o.title}
          onClick={() => props.onChange(o.value)}
          data-value={String(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Canvas による軽量折れ線グラフ（リングバッファの直近10秒） */
export function Sparkline(props: { points: Array<[number, number]>; color: string; label: string; unit: string; fixedMin?: number; fixedMax?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) c.width = Math.round(w * dpr);
    if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const pts = props.points;
    if (pts.length < 2) return;
    const t1 = pts[pts.length - 1]![0];
    const t0 = Math.max(pts[0]![0], t1 - 10);
    let lo = props.fixedMin ?? Infinity, hi = props.fixedMax ?? -Infinity;
    if (props.fixedMin === undefined || props.fixedMax === undefined) {
      for (const [t, v] of pts) if (t >= t0 && Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return;
    if (hi - lo < 1e-9) { hi += 0.5; lo -= 0.5; }
    const pad = (hi - lo) * 0.1;
    lo -= pad; hi += pad;
    g.strokeStyle = '#1c2a44';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, h - 0.5); g.lineTo(w, h - 0.5); g.stroke();
    g.strokeStyle = props.color;
    g.lineWidth = 1.5;
    g.beginPath();
    let first = true;
    for (const [t, v] of pts) {
      if (t < t0) continue;
      const x = ((t - t0) / Math.max(1e-6, t1 - t0)) * w;
      const y = h - ((v - lo) / (hi - lo)) * h;
      if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y);
    }
    g.stroke();
    g.fillStyle = '#4a5a76';
    g.font = '9px ui-monospace, monospace';
    g.fillText(hi.toPrecision(4), 2, 9);
    g.fillText(lo.toPrecision(4), 2, h - 2);
  }, [props.points, props.color, props.fixedMin, props.fixedMax]);
  const last = props.points.length ? props.points[props.points.length - 1]![1] : null;
  return (
    <div className="graph">
      <div className="gt"><span>{props.label}</span><b style={{ color: props.color }}>{last === null ? '—' : `${last.toPrecision(4)} ${props.unit}`}</b></div>
      <canvas ref={ref} />
    </div>
  );
}

export const fmt = (v: number | null | undefined, digits = 2, unit = ''): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v.toFixed(digits)}${unit ? ' ' + unit : ''}`;
