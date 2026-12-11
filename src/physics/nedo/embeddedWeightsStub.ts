// nedo-web-sim@0.5.0 の `dist/weights/index.js` の代替（Vite プラグインでライブラリ内部の参照だけを差し替える）。
// 元モジュールは全チェックポイント（変形体・剛体・局所変形体）を base64 で埋め込んだ約 5.4 MB の JS で、
// ライブラリ本体から静的 import されるため、未使用でも初回ロードで転送されてしまう。
// 本アプリは検証済みの .nedw を `createWorld({ weights })` へ常に明示的に渡し（src/physics/nedo/weights.ts）、
// 剛体機能（rigid）も使わないため、これらの関数は呼ばれない。万一呼ばれた場合は黙って別の重みを使わず、明示的に失敗させる。
const disabled = (name: string): Error =>
  new Error(`${name}() は本アプリのビルドでは無効化されています。検証済み重みを createWorld({ weights }) に明示的に渡してください。`);
export async function loadDefaultWeights(): Promise<never> { throw disabled('loadDefaultWeights'); }
export async function loadRigidWeights(): Promise<never> { throw disabled('loadRigidWeights'); }
export async function loadLocalDeformableWeights(): Promise<never> { throw disabled('loadLocalDeformableWeights'); }
