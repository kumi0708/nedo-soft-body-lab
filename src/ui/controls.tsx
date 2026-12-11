// 汎用UI部品: 区画見出し、スライダー、セグメントボタン、グラフ。
import { useEffect, useRef, type ReactNode } from 'react';

/** 区画見出し: 番号（数字書体）＋名称（表示言語）＋機器ラベル（欧文、補助） */
export function SecHead({ no, title, code }: { no: string; title: ReactNode; code: string }) {
  return (
    <h3 className="sec-h">
      <span className="no">{no}</span>
      <span className="ttl">{title}</span>
      <small>{code}</small>
    </h3>
  );
}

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
    // 補助格子（データより暗く）
    g.strokeStyle = '#173b27';
    g.lineWidth = 1;
    g.beginPath();
    for (let k = 1; k < 4; k++) { const y = Math.round((h * k) / 4) + 0.5; g.moveTo(0, y); g.lineTo(w, y); }
    for (let k = 1; k < 10; k++) { const x = Math.round((w * k) / 10) + 0.5; g.moveTo(x, 0); g.lineTo(x, h); }
    g.stroke();
    g.strokeStyle = '#2f6a43';
    g.beginPath(); g.moveTo(0, h - 0.5); g.lineTo(w, h - 0.5); g.moveTo(0.5, 0); g.lineTo(0.5, h); g.stroke();
    g.strokeStyle = props.color;
    g.lineWidth = 1.6;
    g.beginPath();
    let first = true;
    let prevT = -Infinity;
    for (const [t, v] of pts) {
      if (t < t0) continue;
      const x = ((t - t0) / Math.max(1e-6, t1 - t0)) * w;
      const y = h - ((v - lo) / (hi - lo)) * h;
      // 欠測（非有限値、または 0.5 s 以上の空白）は線を切る。ゼロで埋めない
      if (!Number.isFinite(v)) { first = true; continue; }
      if (first || t - prevT > 0.5) { g.moveTo(x, y); first = false; } else g.lineTo(x, y);
      prevT = t;
    }
    g.stroke();
    g.fillStyle = '#ff8a00';
    g.font = '600 10px "DIN Condensed", "Bahnschrift", "Arial Narrow", sans-serif';
    g.fillText(hi.toPrecision(4), 4, 11);
    g.fillText(lo.toPrecision(4), 4, h - 4);
  }, [props.points, props.color, props.fixedMin, props.fixedMax]);
  const last = props.points.length ? props.points[props.points.length - 1]![1] : null;
  return (
    <div className="graph">
      <div className="gt"><span>{props.label}</span></div>
      <div className="gv" style={{ color: props.color }}>{last === null || !Number.isFinite(last) ? '—' : last.toPrecision(4)}<small>{props.unit}</small></div>
      <canvas ref={ref} />
    </div>
  );
}

export const fmt = (v: number | null | undefined, digits = 2, unit = ''): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v.toFixed(digits)}${unit ? ' ' + unit : ''}`;
