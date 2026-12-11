// 中央ビューポートのオーバーレイ: 実験名・ヒント・ロード状態・エラー・停止診断・凡例・操作モード。
import { useLab } from '../app/store.ts';
import { labRef } from '../app/labRef.ts';
import { EXPERIMENTS } from '../experiments/experiments.ts';
import { heatGradientCss } from '../rendering/colormap.ts';
import { DISP_SCALE, STRAIN_SCALE } from '../rendering/BodyOverlay.ts';

const ICON: Record<string, string> = { done: '✓', running: '◌', error: '✗', pending: '·', skipped: '–' };

export function LoadingCard() {
  const status = useLab((s) => s.status);
  return (
    <div className="card" data-testid="loading-card">
      <h2>INITIALIZING <span style={{ color: 'var(--nedo)' }}>NeDO</span></h2>
      <p>実際の初期化状態を表示しています（WebGPU・重み・シェーダー）。初期化完了後に自動で落下を開始します。</p>
      <ul className="steps">
        {status.steps.map((s) => (
          <li key={s.id} data-step={s.id} data-state={s.state}>
            <span className={`st-${s.state}`}>{ICON[s.state]}</span>
            <span>{s.label}</span>
            {s.detail && <span className="detail">{s.detail}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ViewportOverlay({ onCpuMode, onReinit }: { onCpuMode: () => void; onReinit: () => void }) {
  const cfg = useLab((s) => s.config);
  const setConfig = useLab((s) => s.setConfig);
  const status = useLab((s) => s.status);
  const gpu = useLab((s) => s.gpu);
  const meta = EXPERIMENTS.find((e) => e.id === cfg.experiment)!;
  const solvers = status.activeSolvers;

  return (
    <>
      <div className="ov ov-tl">
        <div className="exp-title" data-testid="exp-title">{meta.label}<small>{meta.labelJa}</small></div>
        <div className="exp-hint">{meta.hint}</div>
        {status.warning && <div className="warnbar" style={{ marginTop: 4 }} data-testid="warning">⚠ {status.warning}</div>}
      </div>

      <div className="ov ov-tr">
        <div className="seg" style={{ width: 168 }}>
          <button className={cfg.interaction === 'orbit' ? 'on' : ''} onClick={() => setConfig({ interaction: 'orbit' })} data-testid="mode-orbit">ORBIT 回転</button>
          <button className={cfg.interaction === 'pull' ? 'on' : ''} onClick={() => setConfig({ interaction: 'pull' })} data-testid="mode-pull">PULL 掴む</button>
        </div>
        <button className="hbtn" onClick={() => labRef.current?.resetCamera()}>⌖ CAMERA</button>
      </div>

      {(cfg.visMode === 'strain' || cfg.visMode === 'displacement') && (
        <div className="ov ov-br">
          <div className="glass legend">
            <div className="mono" style={{ fontSize: 10.5 }}>{cfg.visMode === 'strain' ? 'STRAIN ‖E‖_F（Green-Lagrange）' : 'SHAPE DISPLACEMENT（剛体除去）'}</div>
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
          <div className="card" data-testid="nogpu-card">
            <h2 style={{ color: 'var(--warn)' }}>WebGPU が利用できません</h2>
            <p>{gpu?.reason ?? status.error}</p>
            <p>NeDO（学習済みGNNによる物理最適化）は WebGPU のコンピュートシェーダーで実行されるため、この環境では動作しません。WebGL 描画へのフォールバックでは NeDO 計算はできません。</p>
            <p><b>対策:</b> Chrome / Edge 113 以降（デスクトップ）、Safari 26 以降を使用する。chrome://gpu で WebGPU が有効か確認し、ハードウェアアクセラレーションを有効にする。</p>
            <div className="act-row">
              <button className="act" onClick={onCpuMode} data-testid="cpu-mode-btn">XPBD CPU モードで試す（NeDO ではありません）</button>
            </div>
          </div>
        </div>
      )}

      {status.phase === 'error' && (
        <div className="overlay-full">
          <div className="card halt" data-testid="error-card">
            <h2>ERROR</h2>
            <p className="mono" style={{ color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{status.error}</p>
            <p>NeDO の初期化・実行に失敗した場合でも、XPBD へ自動で切り替えて NeDO と表示することはありません。</p>
            <ul className="steps">{status.steps.map((s) => (<li key={s.id}><span className={`st-${s.state}`}>{ICON[s.state]}</span><span>{s.label}</span>{s.detail && <span className="detail">{s.detail}</span>}</li>))}</ul>
            <div className="act-row">
              <button className="act" onClick={onReinit}>再初期化</button>
              <button className="act" onClick={onCpuMode}>XPBD CPU モードで試す</button>
            </div>
          </div>
        </div>
      )}

      {status.phase === 'ready' && status.halted && (
        <div className="overlay-full" style={{ background: 'rgba(5,8,15,0.55)' }}>
          <div className="card halt" data-testid="halt-card">
            <h2>SIMULATION HALTED</h2>
            <p className="mono" style={{ color: 'var(--text)' }}>{status.halted}</p>
            <p>非有限値や大規模な反転を検出したため停止しました。初期形状に置き換えて正常扱いすることはしません。解像度・反復数・dt を見直すか、リセットしてください。カメラ操作は引き続き可能です。</p>
            <div className="act-row"><button className="act" onClick={() => labRef.current?.reset()}>RESET リセット</button></div>
          </div>
        </div>
      )}

      {status.rebuilding && status.phase === 'ready' && (
        <div className="ov ov-tc"><div className="glass mono" style={{ fontSize: 11 }}>REBUILDING SCENE…</div></div>
      )}
    </>
  );
}
