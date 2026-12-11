// 下部: 再生制御とテレメトリ（実測値のみ。未取得は「—」）。
import { useState } from 'react';
import { useLab } from '../app/store.ts';
import { labRef } from '../app/labRef.ts';
import { SPEED_OPTIONS } from '../physics/core/params.ts';
import type { LaneMetrics } from '../physics/core/types.ts';
import { fmt, Sparkline } from './controls.tsx';

function cell(v: string, cls = '') { return <td className={cls}>{v}</td>; }

function Rows({ lanes }: { lanes: LaneMetrics[] }) {
  const row = (label: string, f: (l: LaneMetrics) => [string, string?]) => (
    <tr key={label}>
      <td>{label}</td>
      {lanes.map((l, i) => { const [v, c] = f(l); return <td key={i} className={c}>{v}</td>; })}
    </tr>
  );
  return (
    <>
      {row('Sim time', (l) => [fmt(l.simTime, 3, 's')])}
      {row('Steps', (l) => [String(l.stepCount)])}
      {row('Vertices / Tets', (l) => [`${l.vertices} / ${l.tets}`])}
      {row('Surface tris', (l) => [String(l.surfaceTriangles)])}
      {row('Iterations', (l) => [String(l.iterations)])}
      {row('Volume ratio (Σ|V|/V₀)', (l) => {
        const v = l.shape?.volumeRatio;
        return [fmt(v === undefined ? null : v * 100, 2, '%'), (l.shape?.invertedTets ?? 0) > 0 ? 'warn' : ''];
      })}
      {row('Inverted tets (CPU)', (l) => [String(l.shape?.invertedTets ?? '—'), (l.shape?.invertedTets ?? 0) > 0 ? 'bad' : ''])}
      {row('Inverted tets (solver)', (l) => [l.inverted === null ? '—' : String(l.inverted)])}
      {row('min det(F)', (l) => [fmt(l.shape?.minDetF, 3), (l.shape?.minDetF ?? 1) <= 0 ? 'bad' : ''])}
      {row('Height ratio', (l) => [fmt(l.shape ? l.shape.heightRatio * 100 : null, 1, '%')])}
      {row('Max strain ‖E‖_F', (l) => [fmt(l.shape?.maxStrain, 4)])}
      {row('Mean strain', (l) => [fmt(l.shape?.meanStrain, 4)])}
      {row('Max shape disp.', (l) => [fmt(l.shape ? l.shape.maxShapeDisplacement * 1000 : null, 1, 'mm')])}
      {row('Max speed', (l) => [fmt(l.maxSpeed, 3, 'm/s')])}
      {row('Contact verts (solver)', (l) => [l.contactVertexCount === null ? '—' : String(l.contactVertexCount)])}
      {row('Contact load Σ (all colliders)', (l) => [fmt(l.contactLoadN, 2, 'N')])}
      {row('NeDO grad RMS', (l) => [l.gradRms === null ? '—' : l.gradRms.toExponential(2)])}
      {row('CPU encode/compute per step', (l) => [fmt(l.cpuStepMs, 3, 'ms')])}
      {row('GPU time', () => ['—'])}
    </>
  );
}

export function BottomBar() {
  const cfg = useLab((s) => s.config);
  const setConfig = useLab((s) => s.setConfig);
  const status = useLab((s) => s.status);
  const tel = useLab((s) => s.telemetry);
  const graphs = useLab((s) => s.graphs);
  const [showGraphs, setShowGraphs] = useState(false);
  const ready = status.phase === 'ready' && !status.rebuilding;
  const lab = () => labRef.current;
  const dropLike = ['drop', 'obstacle', 'multi'].includes(cfg.experiment);
  const simT = tel?.lanes[0]?.simTime ?? 0;

  return (
    <footer className="bottom" data-testid="bottom">
      <div className="transport">
        <button className="tbtn primary" disabled={!ready || Boolean(status.halted)} onClick={() => lab()?.play()} data-testid="play">{status.playing ? '❚❚ PAUSE' : '▶ PLAY'}</button>
        <button className="tbtn" disabled={!ready || status.playing} onClick={() => lab()?.stepOnce()} title="停止中に固定dtを1回進める (N)" data-testid="step">STEP</button>
        <button className="tbtn" disabled={!ready} onClick={() => lab()?.reset()} title="R" data-testid="reset">RESET</button>
        <button className="tbtn" disabled={!ready || !dropLike} onClick={() => lab()?.command('drop')} title="D" data-testid="drop">DROP</button>
        <div className="grp">Speed
          {SPEED_OPTIONS.map((s) => (
            <button key={s} className={`tbtn ${cfg.speed === s ? 'primary' : ''}`} style={{ minWidth: 0 }} onClick={() => setConfig({ speed: s })}>{s}×</button>
          ))}
        </div>
        <div className="grp">Time <span className="time" data-testid="sim-time">{simT.toFixed(2)} s</span></div>
        <div className="grp">dt <span className="mono">{(cfg.fixedDt * 1000).toFixed(2)} ms</span></div>
        {tel && tel.droppedTime > 0 && <div className="grp warnbar" title="1フレームの最大ステップ数を超えたため破棄したシミュレーション時間">dropped {tel.droppedTime.toFixed(2)} s{tel.overloaded ? ' · OVERLOAD（実行速度低下）' : ''}</div>}
        <div style={{ flex: 1 }} />
        <button className="tbtn mob-only" onClick={() => setShowGraphs((v) => !v)}>{showGraphs ? 'TABLE' : 'GRAPHS'}</button>
      </div>
      <div className={`telemetry ${showGraphs ? 'show-graphs' : ''}`}>
        <div className="ttable" data-testid="telemetry-table">
          <table>
            <thead>
              <tr>
                <th>TELEMETRY <span style={{ fontWeight: 400 }}>{tel ? `${tel.fps.toFixed(0)} FPS · ${tel.frameMs.toFixed(1)} ms` : ''}</span></th>
                {(tel?.lanes ?? []).map((l, i) => <th key={i} style={{ color: l.solver === 'nedo' ? 'var(--nedo)' : 'var(--xpbd)' }}>{l.solver === 'nedo' ? 'NeDO' : 'XPBD'}</th>)}
              </tr>
            </thead>
            <tbody>{tel ? <Rows lanes={tel.lanes} /> : <tr>{cell('—')}</tr>}</tbody>
          </table>
        </div>
        <div className="graphs" data-testid="graphs">
          {graphs.map((g) => <Sparkline key={g.key} points={g.points} color={g.color} label={g.label} unit={g.unit} />)}
          {graphs.length === 0 && <div className="note">計測中…（10 Hz サンプリング、直近10秒）</div>}
        </div>
      </div>
    </footer>
  );
}
