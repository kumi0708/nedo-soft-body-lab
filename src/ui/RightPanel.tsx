// 右パネル: 材質・ソルバー・表示・重み情報・比較ベンチマーク。
import { Fragment } from 'react';
import { useLab, type VisMode } from '../app/store.ts';
import { labRef } from '../app/labRef.ts';
import { EXPERIMENTS } from '../experiments/experiments.ts';
import { DT_OPTIONS, ITERATION_OPTIONS, logSliderToValue, MATERIAL_PRESETS, PARAM_RANGES, SPEED_OPTIONS, valueToLogSlider, type MaterialPresetId } from '../physics/core/params.ts';
import type { MaterialParams } from '../physics/core/types.ts';
import { fmt, Seg, Slider } from './controls.tsx';

export function RightPanel({ open }: { open: boolean }) {
  const cfg = useLab((s) => s.config);
  const setConfig = useLab((s) => s.setConfig);
  const status = useLab((s) => s.status);
  const weights = useLab((s) => s.weights);
  const gpu = useLab((s) => s.gpu);
  const bench = useLab((s) => s.bench);
  const benchRunning = useLab((s) => s.benchRunning);
  const m = cfg.material;
  const nedoAvailable = Boolean(gpu?.webgpu) && status.phase !== 'nogpu' && !(status.activeSolvers.length === 1 && status.activeSolvers[0] === 'xpbd' && !gpu?.webgpu);
  const mixed = cfg.experiment === 'multi' && cfg.expParams.multiMixed;
  const busy = status.rebuilding || status.phase !== 'ready';

  const setMat = (patch: Partial<MaterialParams>) => setConfig({ material: { ...m, ...patch }, presetId: 'custom' });
  const applyPreset = (id: MaterialPresetId) => setConfig({ material: { ...MATERIAL_PRESETS[id].params }, presetId: id });
  const expMeta = EXPERIMENTS.find((e) => e.id === cfg.experiment)!;

  const visModes: Array<{ value: VisMode; label: string }> = [
    { value: 'surface', label: 'SURFACE' },
    { value: 'wireframe', label: 'WIRE' },
    { value: 'tet', label: 'TET MESH' },
    { value: 'displacement', label: 'DISPLACE' },
    { value: 'strain', label: 'STRAIN' },
    { value: 'contact', label: 'CONTACT' },
  ];

  return (
    <aside className={`panel right ${open ? 'open' : ''}`} data-testid="right-panel">
      <div className="sec">
        <h3>MATERIAL <small>{cfg.presetId === 'custom' ? 'CUSTOM' : MATERIAL_PRESETS[cfg.presetId].label}</small></h3>
        <Seg<MaterialPresetId | 'custom'>
          testId="preset-seg"
          value={cfg.presetId}
          onChange={(v) => v !== 'custom' && applyPreset(v)}
          options={(Object.keys(MATERIAL_PRESETS) as MaterialPresetId[]).map((id) => ({
            value: id,
            label: <span><span style={{ color: `#${MATERIAL_PRESETS[id].color.toString(16).padStart(6, '0')}` }}>●</span> {MATERIAL_PRESETS[id].label}</span>,
            title: MATERIAL_PRESETS[id].labelJa,
            disabled: mixed,
          }))}
        />
        <Slider label={<>Young's modulus <span className="ja">E</span></>} value={valueToLogSlider(m.youngModulusPa, PARAM_RANGES.youngModulusPa)} min={0} max={1} step={0.001}
          display={`${(m.youngModulusPa / 1000).toFixed(1)} kPa`} onChange={(t) => setMat({ youngModulusPa: Math.round(logSliderToValue(t, PARAM_RANGES.youngModulusPa)) })} disabled={mixed} testId="young" />
        <Slider label={<>Poisson ratio <span className="ja">ν</span></>} value={m.poissonRatio} min={PARAM_RANGES.poissonRatio.min} max={PARAM_RANGES.poissonRatio.max} step={0.01}
          display={m.poissonRatio.toFixed(2)} onChange={(v) => setMat({ poissonRatio: v })} disabled={mixed} />
        <Slider label={<>Density <span className="ja">密度</span></>} value={m.density} min={PARAM_RANGES.density.min} max={PARAM_RANGES.density.max} step={10}
          display={`${m.density.toFixed(0)} kg/m³`} onChange={(v) => setMat({ density: v })} disabled={mixed} />
        <Slider label={<>Damping <span className="ja">減衰率</span></>} value={m.dampingRate} min={PARAM_RANGES.dampingRate.min} max={PARAM_RANGES.dampingRate.max} step={0.05}
          display={`${m.dampingRate.toFixed(2)} s⁻¹`} onChange={(v) => setMat({ dampingRate: v })} disabled={mixed} />
        <Slider label={<>Friction <span className="ja">摩擦係数</span></>} value={m.friction} min={0} max={1} step={0.01}
          display={m.friction.toFixed(2)} onChange={(v) => setMat({ friction: v })} disabled={mixed} />
        <div className="act-row">
          <button className="act" onClick={() => applyPreset(cfg.presetId === 'custom' ? 'jelly' : cfg.presetId)} disabled={mixed}>RESET 材質リセット</button>
        </div>
        <div className="note">材質はシミュレーション中に即時反映（リセット不要）。値はデモ用の初期値で、実在材料の実測値ではありません。{mixed && ' MULTI の材質混在中は各物体にプリセットを固定。'}</div>
      </div>

      <div className="sec">
        <h3>SOLVER <small>ソルバー</small></h3>
        <Seg
          testId="solver-seg"
          className={cfg.solver === 'xpbd' ? 'xpbd-on' : ''}
          value={cfg.solver}
          onChange={(v) => setConfig({ solver: v, compare: false })}
          options={[
            { value: 'nedo', label: 'NeDO (GPU)', disabled: !nedoAvailable || busy },
            { value: 'xpbd', label: 'XPBD (CPU)', disabled: busy || cfg.experiment === 'multi' },
          ]}
        />
        <div className="field">
          <div className="row"><label>Iterations <span className="ja">反復数/ステップ</span></label><span className="val">{cfg.iterations}</span></div>
          <Seg value={cfg.iterations} onChange={(v) => setConfig({ iterations: v })} options={ITERATION_OPTIONS.map((n) => ({ value: n, label: String(n) }))} testId="iter-seg" />
        </div>
        <div className="field">
          <div className="row"><label>Fixed dt <span className="ja">固定時間刻み（変更時リセット）</span></label></div>
          <Seg value={cfg.fixedDt} onChange={(v) => setConfig({ fixedDt: v })} options={DT_OPTIONS.map((d) => ({ value: d.value, label: d.label, disabled: busy }))} />
        </div>
        <div className="field">
          <div className="row"><label>Speed <span className="ja">再生速度</span></label></div>
          <Seg value={cfg.speed} onChange={(v) => setConfig({ speed: v })} options={SPEED_OPTIONS.map((s) => ({ value: s, label: `${s}×` }))} />
        </div>
        <Slider label={<>Gravity <span className="ja">重力 (−Y)</span></>} value={cfg.gravity} min={0} max={20} step={0.01} display={`${cfg.gravity.toFixed(2)} m/s²`} onChange={(v) => setConfig({ gravity: v })} />
        <div className="field">
          <div className="row"><label>GNN precision <span className="ja">精度（変更時リセット）</span></label></div>
          <Seg value={cfg.precision} onChange={(v) => setConfig({ precision: v })} options={[
            { value: 'fp32', label: 'FP32 (基準)', disabled: busy },
            { value: 'f16', label: 'FP16', disabled: busy || !gpu?.shaderF16, title: gpu?.shaderF16 ? 'shader-f16 対応' : 'shader-f16 非対応のため無効' },
          ]} testId="precision-seg" />
        </div>
        <div className="note">dt の選択肢は 1/120・1/240・1/300 s。FP16 は GNN のみ半精度（物理・DAT は FP32）。</div>
      </div>

      <div className="sec">
        <h3>VISUALIZATION <small>表示</small></h3>
        <Seg value={cfg.visMode} onChange={(v) => setConfig({ visMode: v })} options={visModes} testId="vis-seg" />
        {cfg.visMode === 'tet' && (<>
          <label className="chk"><input type="checkbox" checked={cfg.xray} onChange={(e) => setConfig({ xray: e.target.checked })} /> X-Ray（表面を半透明化）</label>
          <label className="chk"><input type="checkbox" checked={cfg.section} onChange={(e) => setConfig({ section: e.target.checked })} data-testid="section" /> Section 断面（Z方向・ひずみ色）</label>
          {cfg.section && <Slider label="Cut position" value={cfg.sectionCut} min={-1} max={1} step={0.01} display={cfg.sectionCut.toFixed(2)} onChange={(v) => setConfig({ sectionCut: v })} />}
        </>)}
        {cfg.visMode === 'displacement' && <div className="note">基準: 休止形状を剛体整列（重心並進＋極分解による回転を除去）した形状からの変位。落下の並進は含みません。</div>}
        {cfg.visMode === 'strain' && <div className="note">各四面体の F = Ds·Dm⁻¹ から Green-Lagrange ひずみ E=(FᵀF−I)/2 のFrobeniusノルム。頂点色は隣接四面体の体積重み付き平均。応力ではありません。</div>}
        {cfg.visMode === 'contact' && <div className="note">赤点は「コライダー表面から 4 mm 以内の頂点」の診断表示（読み戻し位置からの推定）。ソルバー内部の接触点そのものではありません。実測の接触頂点数はテレメトリ参照（NeDO のみ）。</div>}
        <label className="chk"><input type="checkbox" checked={cfg.shadows} onChange={(e) => setConfig({ shadows: e.target.checked })} /> Shadows 影</label>
        <label className="chk"><input type="checkbox" checked={cfg.translucent} onChange={(e) => setConfig({ translucent: e.target.checked })} /> Translucent 半透明</label>
        <div className="act-row"><button className="act" onClick={() => labRef.current?.resetCamera()}>CAMERA RESET</button></div>
      </div>

      <div className="sec" data-testid="compare-sec">
        <h3>COMPARE <small>NeDO vs XPBD</small></h3>
        <label className="chk">
          <input type="checkbox" checked={cfg.compare} disabled={!nedoAvailable || !expMeta.compare || busy} onChange={(e) => setConfig({ compare: e.target.checked })} data-testid="compare-toggle" />
          左右比較（同一メッシュ・外力・dt・開始時刻）
        </label>
        {!expMeta.compare && <div className="note">この実験は比較モード非対応（XPBD に物体間衝突がないため）。</div>}
        <div className="act-row">
          <button className="act" disabled={benchRunning || busy} onClick={() => void labRef.current?.runBenchmark()} data-testid="bench-btn">{benchRunning ? 'RUNNING…' : 'BENCHMARK 描画なし 300 substeps'}</button>
        </div>
        {bench && (
          <div className="kv" style={{ marginTop: 8 }} data-testid="bench-result">
            {bench.map((b) => (
              <Fragment key={b.solver}>
                <span style={{ color: b.solver === 'nedo' ? 'var(--nedo)' : 'var(--xpbd)' }}>{b.solver.toUpperCase()} ms/substep</span><span>{b.msPerSubstep.toFixed(3)}</span>
                <span>wall ({b.substeps} steps)</span><span>{fmt(b.wallMs, 1, 'ms')}</span>
                <span>precision</span><span>{b.precision}</span>
              </Fragment>
            ))}
          </div>
        )}
        <div className="note">比較の制約: XPBD のコンプライアンスは E・ν からの近似対応で、構成則（NeDO: Stable Neo-Hookean）・接触モデル・精度基準が異なるため厳密な性能比較ではありません。条件: {bench?.[0] ? `${bench[0].vertices} verts / ${bench[0].tets} tets / ${bench[0].iterations} iter / dt ${cfg.fixedDt.toFixed(5)} s` : '—'} · {gpu?.vendor}/{gpu?.architecture} · {navigator.userAgent.match(/(Chrome|Firefox|Safari)\/[\d.]+/)?.[0] ?? 'browser'}</div>
      </div>

      <div className="sec" data-testid="weights-sec">
        <h3>NeDO WEIGHTS <small>学習済み重み</small></h3>
        {weights ? (
          <div className="kv">
            <span>File</span><span title={weights.fileName}>{weights.fileName}</span>
            <span>Checkpoint</span><span>{weights.checkpoint}</span>
            <span>Params</span><span>{weights.paramCount.toLocaleString()}</span>
            <span>Precision</span><span>{weights.precision}</span>
            <span>Size</span><span>{(weights.byteLength / 1024).toFixed(1)} KiB</span>
            <span>SHA-256</span><span title={weights.sha256} data-testid="weights-sha">{weights.verified ? '✓ ' : '✗ '}{weights.sha256.slice(0, 16)}…</span>
            <span>Upstream</span><span title={weights.upstreamCommit}>zhojyu/nedo@{weights.upstreamCommit.slice(0, 8)}</span>
          </div>
        ) : <div className="note">未読み込み</div>}
        <div className="note">nedo-web-sim@0.5.0（Apache-2.0）が原著 checkpoint を変換した .nedw を静的アセットとして同梱。実行時の外部通信なし。</div>
      </div>
    </aside>
  );
}
