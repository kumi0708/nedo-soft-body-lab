// ヘルプ: 操作方法と実装の説明。
import { useLab } from '../app/store.ts';

export function HelpDialog() {
  const close = () => useLab.setState({ helpOpen: false });
  return (
    <div className="overlay-full" style={{ zIndex: 50 }} onClick={close} data-testid="help-dialog">
      <div className="card" style={{ width: 'min(640px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <h2>HELP <span className="ja">操作方法</span></h2>
        <table className="mono" style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
          <tbody>
            {[
              ['左ドラッグ（Pullモード）', '物体を掴んで引っ張る（物体外なら回転）'],
              ['右ドラッグ / Orbitモードの左ドラッグ', 'カメラ回転'],
              ['ホイール / ピンチ', 'ズーム'],
              ['Shift＋左ドラッグ', '一時的にPull'],
              ['Space', 'Play / Pause'],
              ['R', 'Reset'],
              ['N', 'Single step（停止中、固定dtを1回）'],
              ['D', 'Drop again（DROP / OBSTACLE / MULTI）'],
              ['W', 'Surface / Wireframe 切替'],
              ['Esc', '掴み拘束を解除'],
            ].map(([k, v]) => (
              <tr key={k} style={{ borderBottom: '1px dashed var(--line)' }}><td style={{ padding: '4px 8px 4px 0', color: 'var(--nedo)' }}>{k}</td><td>{v}</td></tr>
            ))}
          </tbody>
        </table>
        <p style={{ marginTop: 12 }}>
          物理演算は <b>nedo-web-sim@0.5.0</b>（NeDO の WebGPU/WGSL 実装）が、同梱の学習済み重み（zhojyu/nedo checkpoint 2026-12-05、113,574 params）で
          ブラウザ内の GPU 上で実行します。物体は四面体メッシュで構成され、描画メッシュは物理頂点から GPU→GPU コピーで更新されます。
          頂点アニメーションや事前生成動画は使用していません。
        </p>
        <p>XPBD は比較用の CPU 参照ソルバーで、ヘッダーに使用中のソルバーが常に表示されます。NeDO が失敗しても XPBD に自動で切り替えることはありません。</p>
        <p style={{ fontSize: 11 }}>本アプリは NeDO 原著開発者・nedo-web-sim 作者による公式製品ではありません。</p>
        <div className="act-row"><button className="act" onClick={close}>CLOSE</button></div>
      </div>
    </div>
  );
}
