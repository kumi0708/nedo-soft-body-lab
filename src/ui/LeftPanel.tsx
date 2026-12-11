// 左パネル: 実験選択・形状・解像度・実験条件・実験操作。
import { Fragment } from 'react';
import { useLab } from '../app/store.ts';
import { labRef } from '../app/labRef.ts';
import { EXPERIMENTS, type ExperimentId } from '../experiments/experiments.ts';
import { SHAPE_LABELS, type Resolution, type ShapeKind } from '../physics/mesh/shapes.ts';
import { PARAM_RANGES } from '../physics/core/params.ts';
import { actionLabel, EXPERIMENT_TEXT, SHAPE_TEXT, useT } from '../i18n/i18n.ts';
import { SecHead, Seg, Slider } from './controls.tsx';

export function LeftPanel({ open }: { open: boolean }) {
  const cfg = useLab((s) => s.config);
  const setConfig = useLab((s) => s.setConfig);
  const setExp = useLab((s) => s.setExpParams);
  const status = useLab((s) => s.status);
  const meshInfo = useLab((s) => s.meshInfo);
  const expStatus = useLab((s) => s.expStatus);
  const { lang, t, tr } = useT();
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
        <SecHead no="01" title={t('sec.experiment')} code="EXPERIMENT" />
        <div className="exp-list">
          {EXPERIMENTS.map((e, i) => {
            const xpbdMulti = e.id === 'multi' && cfg.solver === 'xpbd';
            const tx = EXPERIMENT_TEXT[e.id]!;
            return (
              <button
                key={e.id}
                className={`exp-btn ${cfg.experiment === e.id ? 'on' : ''}`}
                aria-pressed={cfg.experiment === e.id}
                onClick={() => selectExperiment(e.id)}
                disabled={busy || xpbdMulti}
                title={xpbdMulti ? t('exp.multiOnlyNedo') : lang === 'ja' ? tx.hintJa : tx.hintEn}
                data-testid={`exp-${e.id}`}
              >
                <span className="no">{String(i + 1).padStart(2, '0')}</span>
                <span className="nm">{lang === 'ja' ? tx.ja : tx.en}</span>
                <span className="code">{lang === 'ja' ? e.label : tx.test}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="sec">
        <SecHead no="02" title={t('sec.shape')} code="GEOMETRY" />
        <Seg<ShapeKind>
          testId="shape-seg"
          value={cfg.shape}
          onChange={(v) => setConfig({ shape: v })}
          options={(Object.keys(SHAPE_LABELS) as ShapeKind[]).map((k) => ({ value: k, label: SHAPE_TEXT[k]![lang], disabled: busy }))}
        />
        <div className="field">
          <div className="row"><label>{t('shape.res')}</label></div>
          <Seg<Resolution>
            testId="res-seg"
            value={cfg.resolution}
            onChange={(v) => setConfig({ resolution: v })}
            options={[
              { value: 'low', label: t('res.low'), disabled: busy },
              { value: 'medium', label: t('res.medium'), disabled: busy },
              { value: 'high', label: t('res.high'), disabled: busy },
            ]}
          />
        </div>
        {meshInfo && (
          <div className="kv" style={{ marginTop: 8 }} data-testid="mesh-info">
            <span>{t('mesh.vertices')}</span><span>{meshInfo.vertices.toLocaleString()}</span>
            <span>{t('mesh.tets')}</span><span>{meshInfo.tets.toLocaleString()}</span>
            <span>{t('mesh.tris')}</span><span>{meshInfo.surfaceTris.toLocaleString()}</span>
            <span>{t('mesh.edges')}</span><span>{meshInfo.edges.toLocaleString()}</span>
          </div>
        )}
        <div className="note">{t('shape.note')}</div>
      </div>

      <div className="sec">
        <SecHead no="03" title={t('sec.params')} code="PARAMETERS" />
        {cfg.experiment === 'drop' && (
          <Slider label={t('p.dropHeight')} value={p.dropHeight} min={PARAM_RANGES.dropHeight.min} max={PARAM_RANGES.dropHeight.max} step={0.05}
            display={`${p.dropHeight.toFixed(2)} m`} onChange={(v) => setExp({ dropHeight: v })} testId="drop-height" />
        )}
        {cfg.experiment === 'press' && (<>
          <Slider label={t('p.pressRatio')} value={p.pressRatio} min={0} max={0.5} step={0.01} display={`${(p.pressRatio * 100).toFixed(0)} %`} onChange={(v) => setExp({ pressRatio: v })} testId="press-ratio" />
          <Slider label={t('p.pressSpeed')} value={p.pressSpeed} min={0.01} max={0.1} step={0.005} display={`${p.pressSpeed.toFixed(3)} m/s`} onChange={(v) => setExp({ pressSpeed: v })} />
        </>)}
        {cfg.experiment === 'stretch' && (<>
          <Slider label={t('p.stretchRatio')} value={p.stretchRatio} min={0.05} max={0.6} step={0.01} display={`${(p.stretchRatio * 100).toFixed(0)} %`} onChange={(v) => setExp({ stretchRatio: v })} />
          <Slider label={t('p.stretchSpeed')} value={p.stretchSpeed} min={0.01} max={0.15} step={0.005} display={`${p.stretchSpeed.toFixed(3)} m/s`} onChange={(v) => setExp({ stretchSpeed: v })} />
        </>)}
        {cfg.experiment === 'twist' && (<>
          <Slider label={t('p.twistAngle')} value={p.twistAngleDeg} min={10} max={180} step={5} display={`${p.twistAngleDeg.toFixed(0)}°`} onChange={(v) => setExp({ twistAngleDeg: v })} />
          <Slider label={t('p.twistSpeed')} value={p.twistSpeedDeg} min={15} max={180} step={5} display={`${p.twistSpeedDeg.toFixed(0)}°/s`} onChange={(v) => setExp({ twistSpeedDeg: v })} />
        </>)}
        {cfg.experiment === 'obstacle' && (
          <div className="field">
            <div className="row"><label>{t('p.course')}</label></div>
            <Seg value={p.obstacleCourse} onChange={(v) => setExp({ obstacleCourse: v })}
              options={[{ value: 'stairs', label: t('p.stairs') }, { value: 'pegs', label: t('p.pegs') }, { value: 'ramp', label: t('p.ramp') }]} />
          </div>
        )}
        {cfg.experiment === 'recovery' && (
          <Slider label={t('p.squash')} value={p.recoverySquash} min={0.05} max={0.45} step={0.01} display={`${(p.recoverySquash * 100).toFixed(0)} %`} onChange={(v) => setExp({ recoverySquash: v })} />
        )}
        {cfg.experiment === 'multi' && (<>
          <Slider label={t('p.bodies')} value={p.multiCount} min={2} max={6} step={1} display={String(p.multiCount)} onChange={(v) => setExp({ multiCount: v })} />
          <label className="chk"><input type="checkbox" checked={p.multiMixed} onChange={(e) => setExp({ multiMixed: e.target.checked })} /> {t('p.mixed')}</label>
        </>)}
        {cfg.experiment === 'grab' && <div className="note">{t('p.grabNote')}</div>}
        {st && (
          <>
            <div className="kv" style={{ marginTop: 8 }} data-testid="exp-status">
              <span>{t('state.phase')}</span><span className="hl">{tr(st.phase)}</span>
              {st.readouts.map((r) => (<Fragment key={r.label}><span>{tr(r.label)}</span><span>{tr(r.value)}</span></Fragment>))}
            </div>
            {st.actions.length > 0 && (
              <div className="act-row">
                {st.actions.map((a) => (
                  <button key={a.id} className="act" disabled={a.disabled || busy || Boolean(status.halted)} onClick={() => labRef.current?.command(a.id)} data-testid={`act-${a.id}`}>{actionLabel(lang, a.id, cfg.experiment)}</button>
                ))}
              </div>
            )}
          </>
        )}
        {cpuOnly && <div className="note warn">{t('cpuOnly.note')}</div>}
      </div>
    </aside>
  );
}
