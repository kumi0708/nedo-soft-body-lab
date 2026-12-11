// 状態モデル: ヘッダーの状態チップとビューポートの判定枠は、この同じ値から描く。
import { useLab } from './store.ts';

export type SimState = 'live' | 'paused' | 'halted' | 'loading' | 'error' | 'nogpu' | 'rebuilding';

export function useSimState(): SimState {
  const status = useLab((s) => s.status);
  if (status.phase !== 'ready') return status.phase;
  if (status.halted) return 'halted';
  if (status.rebuilding) return 'rebuilding';
  return status.playing ? 'live' : 'paused';
}
