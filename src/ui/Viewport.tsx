// 中央ビューポートのオーバーレイ。
// 構図: 上辺に「実験名（大）＋試験名＋試験番号」の見出し帯、左下に状態の判定枠、見出し下に操作モード。
// 状態語・色・枠は useSimState() の同じ値から描く。
import { useLab } from '../app/store.ts';
import { labRef } from '../app/labRef.ts';
import { useSimState } from '../app/simState.ts';
import { EXPERIMENTS } from '../experiments/experiments.ts';
import { heatGradientCss } from '../rendering/colormap.ts';
import { DISP_SCALE, STRAIN_SCALE } from '../rendering/BodyOverlay.ts';
import { EXPERIMENT_TEXT, useT, type DictKey } from '../i18n/i18n.ts';

const ICON: Record<string, string> = { done: '済', running: '中', error: '否', pending: '待', skipped: '略' };
const ICON_EN: Record<string, string> = { done: 'OK', running: '..', error: 'NG', pending: '--', skipped: 'NA' };

function Steps() {
  const status = useLab((s) => s.status);
  const { lang, tr } = useT();
  return (
    <ol className="steps">
      {status.steps.map((s, i) => (
        <li key={s.id} data-step={s.id} data-state={s.state}>
          <span className="no">{String(i + 1).padStart(2, '0')}</span>
          <span className={`mk st-${s.state}`}>{(lang === 'ja' ? ICON : ICON_EN)[s.state]}</span>
          <span>{tr(s.label)}</span>
          {s.detail && <span className="detail">{tr(s.detail)}</span>}
        </li>
      ))}
    </ol>
  );
}

export function LoadingCard() {
  const { t } = useT();
  return (
    <div className="card" data-testid="loading-card">
      <div className="card-band">NeDO / SYSTEM BOOT</div>
      <h2 className="jp-big">{t('load.title')}</h2>
      <p>{t('load.desc')}</p>
      <Steps />
    </div>
  );
}

function StatusPlate() {
  const sim = useSimState();
  const expStatus = useLab((s) => s.expStatus);
  const solvers = useLab((s) => s.status.activeSolvers);
  const { t, tr } = useT();
  const phase = expStatus[0]?.phase;
  return (
    <div className={`plate st-${sim}`} data-testid="status-plate" data-state={sim} role="status">
      <div className="plate-k">{t('state.label')}<small>SIMULATION</small></div>
      <div className="plate-v">{t(`state.${sim}` as DictKey)}</div>
      <div className="plate-m">
        <span>{t('state.phase')} : {phase ? tr(phase) : '—'}</span>
        <span>SOLVER : {solvers.length ? solvers.map((s) => s.toUpperCase()).join(' / ') : '—'}</span>
      </div>
    </div>
  );
}

export function ViewportOverlay({ onCpuMode, onReinit }: { onCpuMode: () => void; onReinit: () => void }) {
  const cfg = useLab((s) => s.config);
  const setConfig = useLab((s) => s.setConfig);
  const status = useLab((s) => s.status);
  const gpu = useLab((s) => s.gpu);
  const { lang, t, tr } = useT();
  const idx = EXPERIMENTS.findIndex((e) => e.id === cfg.experiment);
  const meta = EXPERIMENTS[idx]!;
  const text = EXPERIMENT_TEXT[meta.id]!;
  const solvers = status.activeSolvers;

  return (
    <>
      <div className="ov ov-head">
        <div className="head-row">
          <div className="exp-title" data-testid="exp-title" data-exp={meta.id}>
            <span className={`ttl ${lang}`}>{lang === 'ja' ? text.ja : text.en}</span>
            <span className="sub">{lang === 'ja' ? `${meta.label} / ${text.test}` : `${text.test} / ${text.ja}`}</span>
          </div>
          <div className="exp-no" aria-hidden="true">{String(idx + 1).padStart(2, '0')}</div>
        </div>
        <div className="head-rule" />
        <div className="head-under">
          <p className="exp-hint">{lang === 'ja' ? text.hintJa : text.hintEn}</p>
          <div className="mode">
            <div className="seg">
              <button className={cfg.interaction === 'orbit' ? 'on' : ''} aria-pressed={cfg.interaction === 'orbit'} onClick={() => setConfig({ interaction: 'orbit' })} data-testid="mode-orbit">{t('view.orbit')}</button>
              <button className={cfg.interaction === 'pull' ? 'on' : ''} aria-pressed={cfg.interaction === 'pull'} onClick={() => setConfig({ interaction: 'pull' })} data-testid="mode-pull">{t('view.pull')}</button>
            </div>
            <button className="hbtn" onClick={() => labRef.current?.resetCamera()}>{t('view.camera')}</button>
          </div>
        </div>
        {status.warning && <div className="warnbar" data-testid="warning">{tr(status.warning)}</div>}
      </div>

      {status.phase === 'ready' && <div className="ov ov-bl"><StatusPlate /></div>}

      {(cfg.visMode === 'strain' || cfg.visMode === 'displacement') && (
        <div className="ov ov-br">
          <div className="legend">
            <div className="legend-k">{cfg.visMode === 'strain' ? t('view.strainLegend') : t('view.dispLegend')}</div>
            <div className="bar" style={{ background: heatGradientCss() }} />
            <div className="ticks"><span>0</span><span>{cfg.visMode === 'strain' ? `≥ ${STRAIN_SCALE}` : `≥ ${(DISP_SCALE * 1000).toFixed(0)} mm`}</span></div>
          </div>
        </div>
      )}

      {solvers.length > 1 && (
        <div className="lane-labels">
          <span className="lane-label nedo">◀ NeDO · GPU</span>
          <span className="lane-label xpbd">XPBD · CPU ▶</span>
        </div>
      )}

      {status.phase === 'loading' && <div className="overlay-full"><LoadingCard /></div>}

      {status.phase === 'nogpu' && (
        <div className="overlay-full">
          <div className="card caution" data-testid="nogpu-card">
            <div className="card-band">WEBGPU UNAVAILABLE</div>
            <h2 className="jp-big">{t('nogpu.title')}</h2>
            <p className="mono">{gpu?.reason ? tr(gpu.reason) : status.error ? tr(status.error) : ''}</p>
            <p>{t('nogpu.p1')}</p>
            <p>{t('nogpu.fix')}</p>
            <div className="act-row">
              <button className="act" onClick={onCpuMode} data-testid="cpu-mode-btn">{t('nogpu.cpu')}</button>
            </div>
          </div>
        </div>
      )}

      {status.phase === 'error' && (
        <div className="overlay-full">
          <div className="card critical" data-testid="error-card">
            <div className="card-band">SYSTEM ERROR</div>
            <h2 className="jp-big">{t('err.title')}</h2>
            <p className="mono" style={{ whiteSpace: 'pre-wrap' }}>{status.error ? tr(status.error) : ''}</p>
            <p>{t('err.p')}</p>
            <Steps />
            <div className="act-row">
              <button className="act" onClick={onReinit}>{t('err.reinit')}</button>
              <button className="act" onClick={onCpuMode}>{t('err.cpu')}</button>
            </div>
          </div>
        </div>
      )}

      {status.phase === 'ready' && status.halted && (
        <div className="overlay-full halt-bg">
          <div className="card critical" data-testid="halt-card">
            <div className="card-band">SIMULATION HALTED</div>
            <h2 className="jp-big">{t('halt.title')}</h2>
            <p className="mono">{tr(status.halted)}</p>
            <p>{t('halt.p')}</p>
            <div className="act-row"><button className="act" onClick={() => labRef.current?.reset()}>{t('halt.reset')}</button></div>
          </div>
        </div>
      )}

      {status.rebuilding && status.phase === 'ready' && (
        <div className="ov ov-tc"><div className="rebuild">{t('view.rebuilding')}…</div></div>
      )}
    </>
  );
}
