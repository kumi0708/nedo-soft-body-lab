// 左パネル: 実験選択・形状・解像度・実験パラメーター・実験操作。
import { Fragment } from 'react';
import { useLab } from '../app/store.ts';
import { labRef } from '../app/labRef.ts';
import { EXPERIMENTS, type ExperimentId } from '../experiments/experiments.ts';
import { SHAPE_LABELS, type Resolution, type ShapeKind } from '../physics/mesh/shapes.ts';
import { PARAM_RANGES } from '../physics/core/params.ts';
import { Seg, Slider } from './controls.tsx';

export function LeftPanel({ open }: { open: boolean }) {
  const cfg = useLab((s) => s.config);
  const setConfig = useLab((s) => s.setConfig);
  const setExp = useLab((s) => s.setExpParams);
  const status = useLab((s) => s.status);
  const meshInfo = useLab((s) => s.meshInfo);
  const expStatus = useLab((s) => s.expStatus);
  const cpuOnly = status.activeSolvers.length === 1 && status.activeSolvers[0] === 'xpbd' && cfg.solver === 'xpbd';
  const p = cfg.expParams;
  const busy = status.rebuilding || status.phase !== 'ready';

  const selectExperiment = (id: ExperimentId) => {
    labRef.current?.releaseGrab();
    const patch: Partial<typeof cfg> = { experiment: id };
    // 引き伸ばし・ねじりは細長い形状が見やすいため Beam を初期選択（変更可）
    if ((id === 'stretch' || id === 'twist') && (cfg.shape === 'sphere' || cfg.shape === 'cube')) patch.shape = 'beam';
    if (id === 'multi' && cfg.compare) patch.compare = false;
    setConfig(patch);
  };

  const st = expStatus[0];

  return (
    <aside className={`panel left ${open ? 'open' : ''}`} data-testid="left-panel">
      <div className="sec">
        <h3>EXPERIMENTS <small>実験</small></h3>
        <div className="exp-list">
          {EXPERIMENTS.map((e) => {
            const xpbdMulti = e.id === 'multi' && cfg.solver === 'xpbd';
            return (
              <button
                key={e.id}
                className={`exp-btn ${cfg.experiment === e.id ? 'on' : ''}`}
                onClick={() => selectExperiment(e.id)}
                disabled={busy || xpbdMulti}
                title={xpbdMulti ? 'XPBD 参照ソルバーは物体間衝突に未対応のため MULTI BODY は NeDO のみ' : e.hint}
                data-testid={`exp-${e.id}`}
              >
                <span><span className="nm">{e.label}</span><span className="ja">{e.labelJa}</span></span>
                <span className="tag">{e.priority}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="sec">
        <h3>SHAPE <small>形状</small></h3>
        <Seg<ShapeKind>
          testId="shape-seg"
          value={cfg.shape}
          onChange={(v) => setConfig({ shape: v })}
          options={(Object.keys(SHAPE_LABELS) as ShapeKind[]).map((k) => ({ value: k, label: SHAPE_LABELS[k], disabled: busy }))}
        />
        <div className="field">
          <div className="row"><label>Resolution <span className="ja">解像度</span></label></div>
          <Seg<Resolution>
            testId="res-seg"
            value={cfg.resolution}
            onChange={(v) => setConfig({ resolution: v })}
            options={[
              { value: 'low', label: 'LOW', disabled: busy },
              { value: 'medium', label: 'MEDIUM', disabled: busy },
              { value: 'high', label: 'HIGH', disabled: busy },
            ]}
          />
        </div>
        {meshInfo && (
          <div className="kv" style={{ marginTop: 8 }} data-testid="mesh-info">
            <span>Vertices</span><span>{meshInfo.vertices.toLocaleString()}</span>
            <span>Tetrahedra</span><span>{meshInfo.tets.toLocaleString()}</span>
            <span>Surface tris</span><span>{meshInfo.surfaceTris.toLocaleString()}</span>
            <span>Unique edges</span><span>{meshInfo.edges.toLocaleString()}</span>
          </div>
        )}
        <div className="note">形状・解像度の変更はシーンを再構築します（変更時リセット）。</div>
      </div>

      <div className="sec">
        <h3>EXPERIMENT <small>{EXPERIMENTS.find((e) => e.id === cfg.experiment)?.label}</small></h3>
        {cfg.experiment === 'drop' && (
          <Slider label={<>Drop height <span className="ja">落下高さ（中心）</span></>} value={p.dropHeight} min={PARAM_RANGES.dropHeight.min} max={PARAM_RANGES.dropHeight.max} step={0.05}
            display={`${p.dropHeight.toFixed(2)} m`} onChange={(v) => setExp({ dropHeight: v })} testId="drop-height" />
        )}
        {cfg.experiment === 'press' && (<>
          <Slider label={<>Compression <span className="ja">目標圧縮率</span></>} value={p.pressRatio} min={0} max={0.5} step={0.01} display={`${(p.pressRatio * 100).toFixed(0)} %`} onChange={(v) => setExp({ pressRatio: v })} testId="press-ratio" />
          <Slider label={<>Plate speed <span className="ja">プレート速度</span></>} value={p.pressSpeed} min={0.01} max={0.1} step={0.005} display={`${p.pressSpeed.toFixed(3)} m/s`} onChange={(v) => setExp({ pressSpeed: v })} />
        </>)}
        {cfg.experiment === 'stretch' && (<>
          <Slider label={<>Stretch <span className="ja">伸び（全長比）</span></>} value={p.stretchRatio} min={0.05} max={0.6} step={0.01} display={`${(p.stretchRatio * 100).toFixed(0)} %`} onChange={(v) => setExp({ stretchRatio: v })} />
          <Slider label={<>Clamp speed <span className="ja">固定具速度</span></>} value={p.stretchSpeed} min={0.01} max={0.15} step={0.005} display={`${p.stretchSpeed.toFixed(3)} m/s`} onChange={(v) => setExp({ stretchSpeed: v })} />
        </>)}
        {cfg.experiment === 'twist' && (<>
          <Slider label={<>Twist angle <span className="ja">ねじれ角</span></>} value={p.twistAngleDeg} min={10} max={180} step={5} display={`${p.twistAngleDeg.toFixed(0)}°`} onChange={(v) => setExp({ twistAngleDeg: v })} />
          <Slider label={<>Angular speed <span className="ja">角速度</span></>} value={p.twistSpeedDeg} min={15} max={180} step={5} display={`${p.twistSpeedDeg.toFixed(0)}°/s`} onChange={(v) => setExp({ twistSpeedDeg: v })} />
        </>)}
        {cfg.experiment === 'obstacle' && (
          <div className="field">
            <div className="row"><label>Course <span className="ja">コース</span></label></div>
            <Seg value={p.obstacleCourse} onChange={(v) => setExp({ obstacleCourse: v })}
              options={[{ value: 'stairs', label: 'Stairs 階段' }, { value: 'pegs', label: 'Pegs ペグ' }, { value: 'ramp', label: 'Ramp 斜面' }]} />
          </div>
        )}
        {cfg.experiment === 'recovery' && (
          <Slider label={<>Initial squash <span className="ja">初期の潰れ</span></>} value={p.recoverySquash} min={0.05} max={0.45} step={0.01} display={`${(p.recoverySquash * 100).toFixed(0)} %`} onChange={(v) => setExp({ recoverySquash: v })} />
        )}
        {cfg.experiment === 'multi' && (<>
          <Slider label={<>Bodies <span className="ja">個数</span></>} value={p.multiCount} min={2} max={6} step={1} display={String(p.multiCount)} onChange={(v) => setExp({ multiCount: v })} />
          <label className="chk"><input type="checkbox" checked={p.multiMixed} onChange={(e) => setExp({ multiMixed: e.target.checked })} /> 材質を混在（5プリセットを順に割当）</label>
        </>)}
        {cfg.experiment === 'grab' && <div className="note">Pullモードで物体を左ドラッグ。Shift＋左ドラッグでも一時的にPull。Escで拘束解除。</div>}
        {st && (
          <>
            <div className="kv" style={{ marginTop: 8 }} data-testid="exp-status">
              <span>Phase</span><span>{st.phase}</span>
              {st.readouts.map((r) => (<Fragment key={r.label}><span>{r.label}</span><span>{r.value}</span></Fragment>))}
            </div>
            {st.actions.length > 0 && (
              <div className="act-row">
                {st.actions.map((a) => (
                  <button key={a.id} className="act" disabled={a.disabled || busy || Boolean(status.halted)} onClick={() => labRef.current?.command(a.id)} data-testid={`act-${a.id}`}>{a.label}</button>
                ))}
              </div>
            )}
          </>
        )}
        {cpuOnly && <div className="note warn">XPBD CPU モード: NeDO は実行されていません。</div>}
      </div>
    </aside>
  );
}
