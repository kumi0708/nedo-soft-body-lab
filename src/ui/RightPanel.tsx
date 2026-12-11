// 右パネル: 材質・ソルバー・表示・比較ベンチマーク・重み情報。
import { Fragment } from 'react';
import { useLab, type VisMode } from '../app/store.ts';
import { labRef } from '../app/labRef.ts';
import { EXPERIMENTS } from '../experiments/experiments.ts';
import { DT_OPTIONS, ITERATION_OPTIONS, logSliderToValue, MATERIAL_PRESETS, PARAM_RANGES, SPEED_OPTIONS, valueToLogSlider, type MaterialPresetId } from '../physics/core/params.ts';
import type { MaterialParams } from '../physics/core/types.ts';
import { MATERIAL_TEXT, useT, type DictKey } from '../i18n/i18n.ts';
import { fmt, SecHead, Seg, Slider } from './controls.tsx';

const VIS_MODES: VisMode[] = ['surface', 'wireframe', 'tet', 'displacement', 'strain', 'contact'];

export function RightPanel({ open }: { open: boolean }) {
  const cfg = useLab((s) => s.config);
  const setConfig = useLab((s) => s.setConfig);
  const status = useLab((s) => s.status);
  const weights = useLab((s) => s.weights);
  const gpu = useLab((s) => s.gpu);
  const bench = useLab((s) => s.bench);
  const benchRunning = useLab((s) => s.benchRunning);
  const { lang, t } = useT();
  const m = cfg.material;
  const nedoAvailable = Boolean(gpu?.webgpu) && status.phase !== 'nogpu' && !(status.activeSolvers.length === 1 && status.activeSolvers[0] === 'xpbd' && !gpu?.webgpu);
  const mixed = cfg.experiment === 'multi' && cfg.expParams.multiMixed;
  const busy = status.rebuilding || status.phase !== 'ready';

  const setMat = (patch: Partial<MaterialParams>) => setConfig({ material: { ...m, ...patch }, presetId: 'custom' });
  const applyPreset = (id: MaterialPresetId) => setConfig({ material: { ...MATERIAL_PRESETS[id].params }, presetId: id });
  const expMeta = EXPERIMENTS.find((e) => e.id === cfg.experiment)!;
  const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

  return (
    <aside className={`panel right ${open ? 'open' : ''}`} data-testid="right-panel">
      <div className="sec">
        <SecHead no="04" title={t('sec.material')} code={cfg.presetId === 'custom' ? 'CUSTOM' : MATERIAL_PRESETS[cfg.presetId].label} />
        <Seg<MaterialPresetId | 'custom'>
          testId="preset-seg"
          className="presets"
          value={cfg.presetId}
          onChange={(v) => v !== 'custom' && applyPreset(v)}
          options={(Object.keys(MATERIAL_PRESETS) as MaterialPresetId[]).map((id) => ({
            value: id,
            label: <span><i className="sw" style={{ background: hex(MATERIAL_PRESETS[id].color) }} />{MATERIAL_TEXT[id]![lang]}</span>,
            title: MATERIAL_TEXT[id]![lang === 'ja' ? 'en' : 'ja'],
            disabled: mixed,
          }))}
        />
        <Slider label={t('mat.young')} value={valueToLogSlider(m.youngModulusPa, PARAM_RANGES.youngModulusPa)} min={0} max={1} step={0.001}
          display={`${(m.youngModulusPa / 1000).toFixed(1)} kPa`} onChange={(v) => setMat({ youngModulusPa: Math.round(logSliderToValue(v, PARAM_RANGES.youngModulusPa)) })} disabled={mixed} testId="young" />
        <Slider label={t('mat.poisson')} value={m.poissonRatio} min={PARAM_RANGES.poissonRatio.min} max={PARAM_RANGES.poissonRatio.max} step={0.01}
          display={m.poissonRatio.toFixed(2)} onChange={(v) => setMat({ poissonRatio: v })} disabled={mixed} />
        <Slider label={t('mat.density')} value={m.density} min={PARAM_RANGES.density.min} max={PARAM_RANGES.density.max} step={10}
          display={`${m.density.toFixed(0)} kg/m³`} onChange={(v) => setMat({ density: v })} disabled={mixed} />
        <Slider label={t('mat.damping')} value={m.dampingRate} min={PARAM_RANGES.dampingRate.min} max={PARAM_RANGES.dampingRate.max} step={0.05}
          display={`${m.dampingRate.toFixed(2)} s⁻¹`} onChange={(v) => setMat({ dampingRate: v })} disabled={mixed} />
        <Slider label={t('mat.friction')} value={m.friction} min={0} max={1} step={0.01}
          display={m.friction.toFixed(2)} onChange={(v) => setMat({ friction: v })} disabled={mixed} />
        <div className="act-row">
          <button className="act ghost" onClick={() => applyPreset(cfg.presetId === 'custom' ? 'jelly' : cfg.presetId)} disabled={mixed}>{t('mat.reset')}</button>
        </div>
        <div className="note">{t('mat.note')}{mixed && ` ${t('mat.mixedNote')}`}</div>
      </div>

      <div className="sec">
        <SecHead no="05" title={t('sec.solver')} code="SOLVER" />
        <Seg
          testId="solver-seg"
          className={cfg.solver === 'xpbd' ? 'xpbd-on' : 'nedo-on'}
          value={cfg.solver}
          onChange={(v) => setConfig({ solver: v, compare: false })}
          options={[
            { value: 'nedo', label: 'NeDO (GPU)', disabled: !nedoAvailable || busy },
            { value: 'xpbd', label: 'XPBD (CPU)', disabled: busy || cfg.experiment === 'multi' },
          ]}
        />
        <div className="field">
          <div className="row"><label>{t('sol.iter')}</label><span className="val">{cfg.iterations}</span></div>
          <Seg value={cfg.iterations} onChange={(v) => setConfig({ iterations: v })} options={ITERATION_OPTIONS.map((n) => ({ value: n, label: String(n) }))} testId="iter-seg" />
        </div>
        <div className="field">
          <div className="row"><label>{t('sol.dt')}</label></div>
          <Seg value={cfg.fixedDt} onChange={(v) => setConfig({ fixedDt: v })} options={DT_OPTIONS.map((d) => ({ value: d.value, label: d.label, disabled: busy }))} />
        </div>
        <div className="field">
          <div className="row"><label>{t('sol.speed')}</label></div>
          <Seg value={cfg.speed} onChange={(v) => setConfig({ speed: v })} options={SPEED_OPTIONS.map((s) => ({ value: s, label: `${s}×` }))} />
        </div>
        <Slider label={t('sol.gravity')} value={cfg.gravity} min={0} max={20} step={0.01} display={`${cfg.gravity.toFixed(2)} m/s²`} onChange={(v) => setConfig({ gravity: v })} />
        <div className="field">
          <div className="row"><label>{t('sol.precision')}</label></div>
          <Seg value={cfg.precision} onChange={(v) => setConfig({ precision: v })} options={[
            { value: 'fp32', label: t('sol.fp32'), disabled: busy },
            { value: 'f16', label: 'FP16', disabled: busy || !gpu?.shaderF16, title: gpu?.shaderF16 ? t('sol.f16ok') : t('sol.f16ng') },
          ]} testId="precision-seg" />
        </div>
        <div className="note">{t('sol.note')}</div>
      </div>

      <div className="sec">
        <SecHead no="06" title={t('sec.vis')} code="VISUALIZATION" />
        <Seg value={cfg.visMode} onChange={(v) => setConfig({ visMode: v })} options={VIS_MODES.map((v) => ({ value: v, label: t(`vis.${v}` as DictKey) }))} testId="vis-seg" />
        {cfg.visMode === 'tet' && (<>
          <label className="chk"><input type="checkbox" checked={cfg.xray} onChange={(e) => setConfig({ xray: e.target.checked })} /> {t('vis.xray')}</label>
          <label className="chk"><input type="checkbox" checked={cfg.section} onChange={(e) => setConfig({ section: e.target.checked })} data-testid="section" /> {t('vis.section')}</label>
          {cfg.section && <Slider label={t('vis.cut')} value={cfg.sectionCut} min={-1} max={1} step={0.01} display={cfg.sectionCut.toFixed(2)} onChange={(v) => setConfig({ sectionCut: v })} />}
        </>)}
        {cfg.visMode === 'displacement' && <div className="note">{t('vis.dispNote')}</div>}
        {cfg.visMode === 'strain' && <div className="note">{t('vis.strainNote')}</div>}
        {cfg.visMode === 'contact' && <div className="note">{t('vis.contactNote')}</div>}
        <label className="chk"><input type="checkbox" checked={cfg.shadows} onChange={(e) => setConfig({ shadows: e.target.checked })} /> {t('vis.shadows')}</label>
        <label className="chk"><input type="checkbox" checked={cfg.translucent} onChange={(e) => setConfig({ translucent: e.target.checked })} /> {t('vis.translucent')}</label>
        <div className="act-row"><button className="act ghost" onClick={() => labRef.current?.resetCamera()}>{t('view.camera')}</button></div>
      </div>

      <div className="sec" data-testid="compare-sec">
        <SecHead no="07" title={t('sec.compare')} code="NeDO vs XPBD" />
        <label className="chk">
          <input type="checkbox" checked={cfg.compare} disabled={!nedoAvailable || !expMeta.compare || busy} onChange={(e) => setConfig({ compare: e.target.checked })} data-testid="compare-toggle" />
          {t('cmp.toggle')}
        </label>
        {!expMeta.compare && <div className="note">{t('cmp.unsupported')}</div>}
        <div className="act-row">
          <button className="act" disabled={benchRunning || busy} onClick={() => void labRef.current?.runBenchmark()} data-testid="bench-btn">{benchRunning ? t('cmp.running') : t('cmp.bench')}</button>
        </div>
        {bench && (
          <div className="kv" style={{ marginTop: 8 }} data-testid="bench-result">
            {bench.map((b) => (
              <Fragment key={b.solver}>
                <span className={`lane-k ${b.solver}`}>{b.solver.toUpperCase()} ms/substep</span><span className="hl">{b.msPerSubstep.toFixed(3)}</span>
                <span>{t('cmp.wall')} ({b.substeps} steps)</span><span>{fmt(b.wallMs, 1, 'ms')}</span>
                <span>{t('cmp.precision')}</span><span>{b.precision}</span>
              </Fragment>
            ))}
          </div>
        )}
        <div className="note">{t('cmp.note')} {t('cmp.cond')}: {bench?.[0] ? `${bench[0].vertices} verts / ${bench[0].tets} tets / ${bench[0].iterations} iter / dt ${cfg.fixedDt.toFixed(5)} s` : '—'} · {gpu?.vendor}/{gpu?.architecture} · {navigator.userAgent.match(/(Chrome|Firefox|Safari)\/[\d.]+/)?.[0] ?? 'browser'}</div>
      </div>

      <div className="sec" data-testid="weights-sec">
        <SecHead no="08" title={t('sec.weights')} code="NeDO WEIGHTS" />
        {weights ? (
          <div className="kv">
            <span>{t('w.file')}</span><span title={weights.fileName}>{weights.fileName}</span>
            <span>{t('w.checkpoint')}</span><span>{weights.checkpoint}</span>
            <span>{t('w.params')}</span><span>{weights.paramCount.toLocaleString()}</span>
            <span>{t('w.precision')}</span><span>{weights.precision}</span>
            <span>{t('w.size')}</span><span>{(weights.byteLength / 1024).toFixed(1)} KiB</span>
            <span>SHA-256</span><span title={weights.sha256} data-testid="weights-sha" className={weights.verified ? 'ok' : 'bad'}>{weights.verified ? '✓ ' : '✗ '}{weights.sha256.slice(0, 16)}…</span>
            <span>{t('w.upstream')}</span><span title={weights.upstreamCommit}>zhojyu/nedo@{weights.upstreamCommit.slice(0, 8)}</span>
          </div>
        ) : <div className="note">{t('w.none')}</div>}
        <div className="note">{t('w.note')}</div>
      </div>
    </aside>
  );
}
