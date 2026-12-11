// アプリのルート: レイアウトと Lab のライフサイクル管理。
import { useEffect, useRef, useState } from 'react';
import { Lab } from '../lab/Lab.ts';
import { labRef } from './labRef.ts';
import { initialConfig, useLab } from './store.ts';
import { LeftPanel } from '../ui/LeftPanel.tsx';
import { RightPanel } from '../ui/RightPanel.tsx';
import { BottomBar } from '../ui/BottomBar.tsx';
import { ViewportOverlay } from '../ui/Viewport.tsx';
import { HelpDialog } from '../ui/Help.tsx';

const REPO_URL = import.meta.env.VITE_REPO_URL as string | undefined;

function Header() {
  const status = useLab((s) => s.status);
  const tel = useLab((s) => s.telemetry);
  const gpu = useLab((s) => s.gpu);
  const cfg = useLab((s) => s.config);
  const setConfig = useLab((s) => s.setConfig);
  const live = status.phase === 'ready' && !status.halted;
  const nedoOk = Boolean(gpu?.webgpu) && status.phase !== 'nogpu';
  return (
    <header className="hdr">
      <div className="brand"><b>NeDO</b> SOFT BODY LAB</div>
      <span className={`pill ${live ? 'live' : status.phase === 'error' || status.halted ? 'err' : ''}`} data-testid="live-pill">
        <span className="dot" />{status.phase === 'ready' ? (status.halted ? 'HALTED' : status.playing ? 'LIVE' : 'PAUSED') : status.phase.toUpperCase()} / {gpu?.rendererBackend ?? '—'}
      </span>
      {status.activeSolvers.map((s) => (
        <span key={s} className={`pill ${s}`} data-testid={`solver-pill-${s}`}>{s === 'nedo' ? `NeDO · WebGPU · ${cfg.precision.toUpperCase()}` : 'XPBD · CPU'}</span>
      ))}
      <span className="pill hide-sm mono">{gpu ? `${gpu.vendor} ${gpu.architecture}` : 'GPU —'}</span>
      <div className="spacer" />
      <span className="pill mono fps-pill" data-testid="fps">{tel ? `${tel.fps.toFixed(0)} FPS` : '— FPS'}</span>
      <button className={`hbtn ${cfg.compare ? 'on' : ''}`} disabled={!nedoOk || status.rebuilding || cfg.experiment === 'multi'} onClick={() => setConfig({ compare: !cfg.compare })} data-testid="hdr-compare">COMPARE</button>
      <button className="hbtn" onClick={() => useLab.setState({ helpOpen: true })} data-testid="hdr-help">HELP</button>
      {REPO_URL && <a className="hbtn hide-sm" href={REPO_URL} target="_blank" rel="noreferrer">GitHub</a>}
    </header>
  );
}

export function App() {
  const viewRef = useRef<HTMLDivElement>(null);
  const [cpuOnly, setCpuOnly] = useState(false);
  const [instance, setInstance] = useState(0);
  const [drawer, setDrawer] = useState<'none' | 'left' | 'right'>('none');
  const helpOpen = useLab((s) => s.helpOpen);

  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    let cancelled = false;
    let lab: Lab | null = null;
    // 状態をロード中に戻す
    useLab.setState((s) => ({
      status: { ...s.status, phase: 'loading', error: null, halted: null, warning: null, steps: s.status.steps.map((st) => ({ ...st, state: 'pending', detail: undefined })) },
      telemetry: null,
      graphs: [],
      config: cpuOnly ? { ...s.config, solver: 'xpbd', compare: false } : s.config,
    }));
    Lab.create(el, cpuOnly).then((l) => {
      if (cancelled) { l?.dispose(); return; }
      lab = l;
      labRef.current = l;
      (window as unknown as { __nedoLab?: Lab | null }).__nedoLab = l;
    }).catch((e) => {
      console.error(e);
      useLab.getState().setStatus({ phase: 'error', error: e instanceof Error ? e.message : String(e) });
    });
    return () => {
      cancelled = true;
      lab?.dispose();
      labRef.current = null;
    };
  }, [cpuOnly, instance]);

  return (
    <div className="app">
      <Header />
      <LeftPanel open={drawer === 'left'} />
      <main className="view" data-testid="viewport" onPointerDown={() => drawer !== 'none' && setDrawer('none')}>
        <div className="viewport" ref={viewRef} />
        <ViewportOverlay
          onCpuMode={() => { setCpuOnly(true); setInstance((i) => i + 1); }}
          onReinit={() => { setCpuOnly(false); useLab.setState({ config: { ...initialConfig, interaction: useLab.getState().config.interaction } }); setInstance((i) => i + 1); }}
        />
      </main>
      <RightPanel open={drawer === 'right'} />
      <nav className="mob-tabs">
        <button data-testid="mob-left" className={`hbtn ${drawer === 'left' ? 'on' : ''}`} onClick={() => setDrawer(drawer === 'left' ? 'none' : 'left')}>EXPERIMENTS</button>
        <button data-testid="mob-right" className={`hbtn ${drawer === 'right' ? 'on' : ''}`} onClick={() => setDrawer(drawer === 'right' ? 'none' : 'right')}>MATERIAL / SOLVER</button>
      </nav>
      <BottomBar />
      {helpOpen && <HelpDialog />}
    </div>
  );
}
