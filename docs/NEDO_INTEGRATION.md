# NeDO 統合メモ

## 採用した実装

| 項目 | 内容 |
| --- | --- |
| ライブラリ | `nedo-web-sim@0.5.0`（npm、Apache-2.0、<https://github.com/scottstts/NeDO-Web-Sim>）。WGSL によるNeDO の WebGPU 実装 |
| 重み | `nedo-2026-12-05.fp32.nedw`（454,328 B、SHA-256 `3e6d141a…80df56`）と `fp16.nedw`（227,180 B、SHA-256 `4abacab7…ce48c2`） |
| 重みの出所 | zhojyu/nedo `checkpoints/2026-12-05.pt`（commit `df8f8945dabcc45cb35e5b664cddb71f00b40c61`、元ファイルの SHA-256 `2be06733…b3c498f`）。width 96、depth 1、113,574 パラメーター |
| 配置 | npm パッケージ同梱の `.nedw` とマニフェストを無改変のまま `public/assets/weights/` にコピー。`npm run verify:assets` でバイト一致を確認 |
| 実行バックエンド | ブラウザは `backend: 'webgpu'` だけを使います（`cpu-ref` に自動で切り替えることはしません）。単体テストでは `cpu-ref` を使います |

## 最初に行った最小動作検証（Phase 0）

アプリを作る前に、`probe.html` で次のことを確認しました。

- `createWorld({ backend: 'webgpu' })` が Apple M2 / Chrome で成功し、`world.backend === 'webgpu'` になる。
- 球（半径 0.12 m、216 頂点）を 0.75 m から落とすと床に接触し、高さが 0.235 m から 0.148 m まで潰れたあと復元する。反転 0、NaN なし。
- 同期読み戻し込みで約 1.4 ms/substep（LOW）。

この検証は E2E テスト（「最小検証ページ」）として残しており、静的ビルドのサブパス配信上でも毎回確認しています。

## 使用している API と確認した挙動

| API | 用途と注意点 |
| --- | --- |
| `createWorld({ device, weights, precision, fixedDt, solverIterations, gravity, contact })` | Three.js と同じ `GPUDevice` を渡します。`weights` には検証済みの `ArrayBuffer` を必ず渡します |
| `addSoftBody({ positions, tetrahedra, initialPositions, material, selfContact: false })` | 休止形状と初期位置を分けて渡せます（RECOVERY の潰れた初期形状、MULTI の配置に使用） |
| `addCollider({ type: 'plane' \| 'box' \| 'sphere' \| 'capsule' })` と `setTransform` | PRESS の上板は box コライダーを毎 substep 動かします |
| `encodeStep(encoder, n, { exportRender })` | 1 エンコーダーに substep を積みます。キネマティック更新が必要な実験では 1 substep ずつ積み、最後だけ `exportRender: true` にします |
| `grab(...)` | 掴み拘束（剛性 70·m、最大力 30·m、減衰 0.8·m。m は物体の質量） |
| `setPinTargets` / `unpinVertex` | STRETCH・TWIST の固定具 |
| `setMaterial` / `setSolverIterations` / `setGravity` | リセット不要のライブ変更 |
| `readTelemetry()` / `readDiagnostics()` | 接触荷重、`groupGradRms`、`invertedTetCount`、`nanDetected` |
| `createReadbackStream()` | 非同期読み戻し。**`scheduleReadback()` に外部のエンコーダーを渡してはいけません**（内部で submit 前に `mapAsync` を呼ぶため検証エラーになります）。submit 後に引数なしで呼びます |
| `nedo-web-sim/three` の `createThreeBinding` / `createGeometryFromTetMesh` | GPU→GPU の描画更新。ジオメトリの頂点順は物理頂点順と一致します |
| `world.on('nanDetected' \| 'deviceLost')` | 安全停止とエラー表示 |

### 対応状況（このアプリでの使用状況）

| 機能 | 状況 |
| --- | --- |
| 四面体弾性（Stable Neo-Hookean エネルギー、NeDO 学習済み最適化） | 使用 |
| コライダー接触（plane / box / sphere / capsule） | 使用 |
| 物体間接触 | 使用（MULTI） |
| DAT（Divide and Truncate） | 使用（`contact.dat: true`） |
| 反転防止（tet inversion guard） | 使用 |
| 解析的サーフェス接触（`analyticSurfaceContact`） | OBSTACLE（ペグ）で使用 |
| 自己接触 | 不使用（凸形状が中心のため `selfContact: false`） |
| FP16 GNN | `shader-f16` 対応時に選択可能（物理と DAT は FP32 のまま） |
| 剛体・関節（NeDORigid） | 不使用 |

## 仕様からの調整（技術的根拠）

### 接触バリア剛性: 1000 → 20000

ライブラリの既定値 `contact.bodyContactStiffness = 1000` では、次の貫通を実測しました。

| ケース | 既定 1000 | 20000 |
| --- | --- | --- |
| DROP（LOW、0.75 m）床の最小 y | −6.7 mm | +0.01 mm |
| DROP（HIGH）床の最小 y | — | +0.8 mm |
| PRESS（Firm Gel、35%）プレート貫通 | 約 16 mm | 約 3 mm |
| 反転・NaN | なし | なし |
| DROP の最大つぶれ高さ | — | 0.146 m（既定とほぼ同じ挙動） |

剛性を上げても反転・NaN は出ず、落下時のダイナミクス（つぶれ方・復元）もほぼ変わらなかったため、`NEDO_CONTACT_STIFFNESS = 20000` としました。この値は全実験とベンチマーク用ワールドで共通です（`src/physics/nedo/NedoLane.ts`）。

### PRESS のプレート厚

初期実装では 2 cm の薄いプレートで、柔らかい材質が横に押し出されて下板をすり抜けることがありました。プレートの半厚を 4 cm にし、下板を床の下まで延ばして解決しました。

### 掴み力の上限

ドラッグで急激に引いたときに反転しないよう、掴みの最大力を物体質量に比例させています（30·m N）。

## 埋め込み重みモジュールの除外

`nedo-web-sim@0.5.0` の `dist/index.js` は `./weights/index.js` を**静的に** import しています。このモジュールは全チェックポイント（変形体・剛体・局所変形体の FP32/FP16）を base64 で埋め込んだ約 5.4 MB の JS で、ライブラリ本体は `loadDefaultWeights`（`weights` 未指定時）と `loadRigidWeights`（剛体有効時）だけを使います。

本アプリは検証済みの `.nedw` を常に明示的に渡し、剛体機能も使いません。そこで `vite.config.ts` のプラグイン `strip-embedded-nedo-weights` で、**ライブラリ本体からのこの参照だけ**を `src/physics/nedo/embeddedWeightsStub.ts` に差し替えています。スタブの関数は、万一呼ばれても別の重みを黙って使うことはせず、明示的に例外を投げます。

- 効果: ライブラリのチャンクが 6.2 MB から 746 KB（gzip 179 KB）に減少。
- 確認: E2E 全件（NeDO 起動、probe、全実験、FP16）がスタブ適用後のビルドで合格。
- 開発サーバー（`npm run dev`）では依存の事前バンドルのため、差し替えが効かない場合があります（動作には影響しません）。

## ライブラリを更新するときの確認項目

1. `npm run verify:assets`: 同梱重みのハッシュがマニフェストと一致するか（重みが更新されたら `public/assets/weights/` とマニフェストを差し替える）
2. `dist/index.js` が今も `./weights/index.js` を import しているか（スタブのエクスポート名が一致するか）
3. `scheduleReadback` と `createThreeBinding` の仕様変更
4. `npm run test`（cpu-ref 統合テスト）と `npm run test:e2e`
