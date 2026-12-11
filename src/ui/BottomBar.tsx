// 下部: 再生制御・主要値の帯・計測表・時系列グラフ（実測値のみ。未取得は「—」）。
import { useState } from 'react';
import { useLab } from '../app/store.ts';
import { labRef } from '../app/labRef.ts';
import { SPEED_OPTIONS } from '../physics/core/params.ts';
import type { LaneMetrics } from '../physics/core/types.ts';
import { useT, type DictKey } from '../i18n/i18n.ts';
import { fmt, Sparkline } from './controls.tsx';

type RowFn = (l: LaneMetrics) => [string, string?];

const ROWS: Array<[string, DictKey, RowFn]> = [
  ['sim-time', 'row.simTime', (l) => [fmt(l.simTime, 3, 's')]],
  ['steps', 'row.steps', (l) => [String(l.stepCount)]],
  ['mesh', 'row.mesh', (l) => [`${l.vertices} / ${l.tets}`]],
  ['tris', 'row.tris', (l) => [String(l.surfaceTriangles)]],
  ['iterations', 'row.iter', (l) => [String(l.iterations)]],
  ['volume', 'row.volume', (l) => {
    const v = l.shape?.volumeRatio;
    return [fmt(v === undefined ? null : v * 100, 2, '%'), (l.shape?.invertedTets ?? 0) > 0 ? 'warn' : ''];
  }],
  ['inverted-cpu', 'row.invCpu', (l) => [String(l.shape?.invertedTets ?? '—'), (l.shape?.invertedTets ?? 0) > 0 ? 'bad' : '']],
  ['inverted-solver', 'row.invSolver', (l) => [l.inverted === null ? '—' : String(l.inverted)]],
  ['min-detf', 'row.detF', (l) => [fmt(l.shape?.minDetF, 3), (l.shape?.minDetF ?? 1) <= 0 ? 'bad' : '']],
  ['height', 'row.height', (l) => [fmt(l.shape ? l.shape.heightRatio * 100 : null, 1, '%')]],
  ['max-strain', 'row.maxStrain', (l) => [fmt(l.shape?.maxStrain, 4)]],
  ['mean-strain', 'row.meanStrain', (l) => [fmt(l.shape?.meanStrain, 4)]],
  ['shape-disp', 'row.disp', (l) => [fmt(l.shape ? l.shape.maxShapeDisplacement * 1000 : null, 1, 'mm')]],
  ['max-speed', 'row.speed', (l) => [fmt(l.maxSpeed, 3, 'm/s')]],
  ['contact-verts', 'row.contactVerts', (l) => [l.contactVertexCount === null ? '—' : String(l.contactVertexCount)]],
  ['contact-load', 'row.contactLoad', (l) => [fmt(l.contactLoadN, 2, 'N')]],
  ['grad-rms', 'row.grad', (l) => [l.gradRms === null ? '—' : l.gradRms.toExponential(2)]],
  ['cpu-step', 'row.cpu', (l) => [fmt(l.cpuStepMs, 3, 'ms')]],
  ['gpu-time', 'row.gpu', () => ['—']],
];

/** 主要値の帯: 大きな数字で局面を一目で読む層 */
function BigReadouts({ lane }: { lane: LaneMetrics | undefined }) {
  const { t } = useT();
  const inv = lane?.shape?.invertedTets;
  const items: Array<{ k: DictKey; v: string; u: string; cls?: string }> = [
    { k: 'big.time', v: lane ? lane.simTime.toFixed(2) : '—', u: 's' },
    { k: 'big.volume', v: lane?.shape ? (lane.shape.volumeRatio * 100).toFixed(1) : '—', u: '%' },
    { k: 'big.height', v: lane?.shape ? (lane.shape.heightRatio * 100).toFixed(1) : '—', u: '%' },
    { k: 'big.strain', v: lane?.shape ? lane.shape.maxStrain.toFixed(3) : '—', u: '' },
    { k: 'big.inverted', v: inv === undefined ? '—' : String(inv), u: '', cls: inv ? 'bad' : 'ok' },
  ];
  return (
    <div className="big" data-testid="big-readouts">
      {items.map((it) => (
        <div key={it.k} className={`bigv ${it.cls ?? ''}`}>
          <span className="bk">{t(it.k)}</span>
          <span className="bn">{it.v}<small>{it.u}</small></span>
        </div>
      ))}
    </div>
  );
}

export function BottomBar() {
  const cfg = useLab((s) => s.config);
  const setConfig = useLab((s) => s.setConfig);
  const status = useLab((s) => s.status);
  const tel = useLab((s) => s.telemetry);
  const graphs = useLab((s) => s.graphs);
  const { t, tr } = useT();
  const [showGraphs, setShowGraphs] = useState(false);
  const ready = status.phase === 'ready' && !status.rebuilding;
  const lab = () => labRef.current;
  const dropLike = ['drop', 'obstacle', 'multi'].includes(cfg.experiment);
  const simT = tel?.lanes[0]?.simTime ?? 0;
  const lanes = tel?.lanes ?? [];

  return (
    <footer className="bottom" data-testid="bottom">
      <div className="transport">
        <button className="tbtn primary" disabled={!ready || Boolean(status.halted)} onClick={() => lab()?.play()} data-testid="play" data-playing={status.playing}>
          {status.playing ? `❚❚ ${t('tp.pause')}` : `▶ ${t('tp.play')}`}
        </button>
        <button className="tbtn" disabled={!ready || status.playing} onClick={() => lab()?.stepOnce()} title={t('tp.stepTitle')} data-testid="step">{t('tp.step')}</button>
        <button className="tbtn" disabled={!ready} onClick={() => lab()?.reset()} title="R" data-testid="reset">{t('tp.reset')}</button>
        <button className="tbtn" disabled={!ready || !dropLike} onClick={() => lab()?.command('drop')} title="D" data-testid="drop">{t('tp.drop')}</button>
        <div className="grp"><span className="gk">{t('tp.speed')}</span>
          {SPEED_OPTIONS.map((s) => (
            <button key={s} className={`tbtn sm ${cfg.speed === s ? 'on' : ''}`} aria-pressed={cfg.speed === s} onClick={() => setConfig({ speed: s })}>{s}×</button>
          ))}
        </div>
        <div className="grp"><span className="gk">{t('tp.time')}</span><span className="time" data-testid="sim-time">{simT.toFixed(2)} s</span></div>
        <div className="grp"><span className="gk">dt</span><span className="mono">{(cfg.fixedDt * 1000).toFixed(2)} ms</span></div>
        {tel && tel.droppedTime > 0 && <div className="grp warnbar" title={t('tp.droppedTitle')}>{t('tp.dropped')} {tel.droppedTime.toFixed(2)} s{tel.overloaded ? ` · ${t('tp.overload')}` : ''}</div>}
        <div style={{ flex: 1 }} />
        <button className="tbtn mob-only" onClick={() => setShowGraphs((v) => !v)}>{showGraphs ? t('tp.table') : t('tp.graphs')}</button>
      </div>
      <div className={`telemetry ${showGraphs ? 'show-graphs' : ''}`}>
        <BigReadouts lane={lanes[0]} />
        <div className="ttable" data-testid="telemetry-table">
          <table>
            <thead>
              <tr>
                <th>{t('tel.title')} <span className="th-sub">{tel ? `${tel.fps.toFixed(0)} FPS · ${tel.frameMs.toFixed(1)} ms` : ''}</span></th>
                {lanes.map((l, i) => <th key={i} className={l.solver}>{l.solver === 'nedo' ? 'NeDO' : 'XPBD'}</th>)}
              </tr>
            </thead>
            <tbody>
              {tel ? ROWS.map(([key, label, f]) => (
                <tr key={key} data-key={key}>
                  <td>{t(label)}</td>
                  {lanes.map((l, i) => { const [v, c] = f(l); return <td key={i} className={c} data-v={v}>{v}</td>; })}
                </tr>
              )) : <tr><td>—</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="graphs" data-testid="graphs">
          {graphs.map((g) => <Sparkline key={g.key} points={g.points} color={g.color} label={tr(g.label)} unit={g.unit} />)}
          {graphs.length === 0 && <div className="note">{t('tel.waiting')}</div>}
        </div>
      </div>
    </footer>
  );
}
