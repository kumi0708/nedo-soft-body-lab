# NeDO Soft Body Lab

**ブラウザの GPU 上で、学習済み NeDO（Neural Deformable Optimizer）による本物の四面体ソフトボディ物理を動かす実験室。**
物体を落とす・掴む・圧縮する・引き伸ばす・ねじることができ、内部の四面体メッシュ、ひずみ、体積比、反転数をリアルタイムに計測・可視化します。

> 本プロジェクトは NeDO 原著開発者、Newton 開発者、`nedo-web-sim` 作者のいずれによる公式製品でもありません。

![PRESS 実験（ひずみ表示）](docs/images/press-strain.png)

| GRAB（四面体メッシュ表示） | DROP | NeDO vs XPBD 比較 |
| --- | --- | --- |
| ![](docs/images/grab-tet.png) | ![](docs/images/drop.png) | ![](docs/images/compare.png) |

デモ URL: 未公開（GitHub Pages 用ワークフローは用意済み。公開は所有者が手動で実行する）

---

## 何が「本物」なのか

- 物理演算は **`nedo-web-sim@0.5.0`**（NeDO の WebGPU / WGSL 実装）が行います。ネットワーク推論・エネルギー勾配・接触（DAT）・頂点更新はすべてブラウザ内の GPU 上で実行されます。
- 学習済み重みは **zhojyu/nedo の checkpoint `2026-12-05`**（113,574 パラメーター）の変換版です。起動時に SHA-256 をマニフェストと照合し、一致しなければ起動しません。
- 描画メッシュは物理頂点バッファから **GPU→GPU コピー**で更新されます（`webgpu-direct`）。頂点アニメーション・事前計算動画・見た目だけの変形は使っていません。
- WebGPU が使えない環境で NeDO を黙って XPBD に置き換えることはしません。CPU の XPBD は、ユーザーが明示的に選んだ場合だけ「XPBD · CPU」と表示して動かします。
- 取得できない値は推定値で埋めず、「—」と表示します（例: GPU 時間。タイムスタンプクエリを使っていないため）。

## 実装済み機能

| 区分 | 内容 |
| --- | --- |
| 実験（P0） | **DROP** 自由落下 / **GRAB** 掴んで引く / **PRESS** 上下プレートで圧縮 |
| 実験（P1/P2） | **STRETCH** 両端固定で引き伸ばし / **TWIST** ねじり（最大 ±180°）/ **OBSTACLE** 階段・ペグ・斜面 / **RECOVERY** 潰れた初期形状からの復元 / **MULTI BODY** 複数物体の物体間衝突（NeDO のみ） |
| 形状 | Sphere・Cube・Capsule・Beam・Rounded Cube。解像度は LOW（約 216 頂点）、MEDIUM（約 729 頂点）、HIGH（約 2,197 頂点）。全四面体の正体積をチェック済み |
| 材質 | Jelly・Rubber・Foam・Firm Gel・Silicone の 5 プリセット。Young 率・Poisson 比・密度・減衰・摩擦はスライダーで調整でき、リセット不要で反映（MULTI では物体ごとに異なる材質） |
| ソルバー | NeDO（WebGPU）/ XPBD（CPU 参照）/ 左右比較（同一メッシュ・外力・dt・開始時刻）。反復回数 5/10/20/30、dt 1/120・1/240・1/300 s、再生速度、重力、FP32/FP16 |
| 操作 | Pull モードでの掴み（カメラ平行面上でドラッグ。力に上限あり）、Orbit、ズーム、タッチ、キーボード（Space/R/N/D/W/Esc） |
| 可視化 | Surface・Wire・Tet Mesh（内部四面体の辺）・Displacement・Strain（Green-Lagrange）・Contact、X-Ray、Z 断面（断面四面体をひずみ色で表示）、影、半透明 |
| 計測 | 体積比 Σ\|V\|/V₀、反転四面体数（CPU 計算とソルバー報告の両方）、min det(F)、高さ比、最大／平均ひずみ、剛体成分を除いた形状変位、最大速度、接触頂点数、接触荷重、NeDO 勾配 RMS、CPU エンコード時間、フレーム時間。10 Hz で時系列グラフ化 |
| 安全装置 | NaN 検出、または反転率 25% 超で自動停止し理由を表示。WebGPU デバイスロスト時の通知、重みハッシュ不一致時の起動拒否 |
| ベンチマーク | 描画なしで 300 substep を計測（NeDO WebGPU と XPBD CPU） |
| レスポンシブ | 900 px 以下ではドロワー UI に切り替え（スマホ幅で横スクロールしないことを E2E で確認） |

## 操作方法

| 操作 | 内容 |
| --- | --- |
| 左ドラッグ（Pull モード） | 物体を掴んで引っ張る（物体の外ではカメラ回転） |
| 右ドラッグ／Orbit モードで左ドラッグ | カメラ回転 |
| ホイール／ピンチ | ズーム |
| Shift＋左ドラッグ | 一時的に Pull |
| Space / R / N | 再生・停止 / リセット / 1 ステップ実行（停止中） |
| D | 再落下（DROP・OBSTACLE・MULTI） |
| W | Surface ⇔ Wireframe |
| Esc | 掴みを解除 |

画面右上の **HELP** でも同じ内容を確認できます。

## 対応環境

- **WebGPU 対応ブラウザが必要**です（Chrome / Edge 113 以降を推奨）。
- 動作確認した環境: macOS 27.0.1、Apple M2（Metal 3、`shader-f16` 対応）、Google Chrome（Playwright 経由）、Node.js 24.21。
- Firefox・Safari の WebGPU、Windows・Linux の GPU、スマホ実機は**未検証**です。スマホは 390×844 のエミュレーション（タッチ有効）で表示と操作だけを確認しています。
- WebGPU がない場合はその旨と理由を表示します。代わりに「XPBD CPU モードで試す」を明示的に選ぶと、描画は WebGL2、物理は CPU の XPBD で動きます（NeDO ではないとはっきり表示します）。

## 起動とテスト

```bash
npm ci
```

```bash
npm run dev
```

```bash
npm run typecheck
```

```bash
npm run test
```

```bash
npm run build
```

```bash
npm run preview
```

その他のコマンド:

| コマンド | 内容 |
| --- | --- |
| `npm run test:e2e` | Playwright E2E。静的ビルドを `/nedo-soft-body-lab/` サブパスで配信して検証する。既定はインストール済み Chrome を使用（`PW_CHANNEL=` で同梱 Chromium） |
| `npm run bench` | 解像度別ベンチマーク。結果は `test-results/benchmark.json` に出力（[docs/BENCHMARKS.md](docs/BENCHMARKS.md)） |
| `npm run verify:assets` | 同梱重みのサイズ・SHA-256 をマニフェスト、npm パッケージ、`dist/` と照合 |
| `BASE_PATH=/repo-name/ npm run build` | GitHub Pages などのサブパス向けビルド（既定の base は `./`） |

- GPU を必要とする E2E は `CI=true` または `SKIP_GPU_TESTS=1` のときに **skipped** と報告されます。合格扱いにはしません。
- 単体テストには、実際の NeDO 重みをライブラリの `cpu-ref` バックエンド（Node 上の参照実装）で動かす統合テストが含まれ、GPU のない CI でも実行できます。
- `probe.html` は NeDO の最小動作検証ページです。描画せずに球を落とし、読み戻した頂点位置で接触・反転・NaN を確認します。

## NeDO の実装経路

```
UI（React + zustand） ─ 設定 ─▶ Lab（固定 dt アキュムレーター）
                                 │ 1 フレームにつき最大 15 substep
                                 ▼
             PhysicsLane ─┬─ NedoLane ─ nedo-web-sim World（WebGPU）
                          │     encodeStep → createThreeBinding（GPU→GPU コピー）→ Three.js WebGPURenderer
                          │     createReadbackStream（非同期読み戻し）→ 診断（体積・ひずみ・反転）
                          └─ XpbdLane ─ XpbdSolver（CPU, Float64）
```

詳しくは [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) と [docs/NEDO_INTEGRATION.md](docs/NEDO_INTEGRATION.md) を参照してください。仕様書の初期値から変えた点（接触剛性 1000→20000 など）とその根拠も記録しています。

## 制限・未対応

- **自己接触は無効**です（`selfContact: false`）。凸形状が中心のため。物体間の接触と、コライダーとの接触は有効です。
- PRESS でプレートを強く押し込むと、硬い材質で約 3 mm の接触貫通が残ります（バリア接触の性質。接触剛性の調整で 16 mm から改善）。
- XPBD は比較用の近似実装です。構成則（NeDO は Stable Neo-Hookean）、接触モデル、精度が異なるため、厳密な性能比較にはなりません。XPBD は物体間接触を実装していないので、MULTI と比較モードは無効にしています。XPBD の接触荷重と勾配 RMS は「—」です。
- 「ひずみ」は Green-Lagrange ひずみの Frobenius ノルムで、応力ではありません。
- GPU 時間はタイムスタンプクエリを使っていないため「—」です。ベンチマークは `onSubmittedWorkDone` までの実時間です。
- ライブラリには全重み（剛体用などを含む）を base64 で埋め込んだ約 5.4 MB のモジュールがあり、本体から静的に読み込まれます。本アプリは検証済みの `.nedw` を常に明示的に渡すため、ビルド時にこのモジュールをスタブに差し替えて JS を約 5.4 MB 削減しています（[詳細](docs/NEDO_INTEGRATION.md#埋め込み重みモジュールの除外)）。
- スマホ実機と WebGPU 以外のブラウザは未検証です。

## 出典・ライセンス

- 本リポジトリ独自のコード: [Apache License 2.0](LICENSE)
- NeDO（Jingyu Zhou, Chenyang Zhou, Junjie Cao, Miles Macklin, Anka He Chen）: <https://github.com/zhojyu/nedo>（Apache-2.0）
- nedo-web-sim（WebGPU 移植、重み変換）: <https://github.com/scottstts/NeDO-Web-Sim>（Apache-2.0）
- Newton Physics（DAT など）: <https://github.com/newton-physics/newton>（Apache-2.0）
- 第三者の著作権表示とライセンスは [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) にまとめています。

---

## English summary

**NeDO Soft Body Lab** is an interactive, browser-only soft-body physics laboratory. It runs the pretrained **Neural Deformable Optimizer (NeDO)** on the GPU through WebGPU, using `nedo-web-sim@0.5.0` and the SHA-256-verified checkpoint `2026-12-05`. You can drop, grab, press, stretch and twist tetrahedral soft bodies made of five materials. The lab shows the internal tet mesh, a cross-section, and Green-Lagrange strain, and it measures volume ratio, inverted tets, det(F), contact load and solver gradient RMS in real time. A CPU XPBD reference solver can run side by side for comparison. NeDO is never silently replaced by XPBD: without WebGPU the app explains why and runs XPBD only if you opt in, with a clear label. No server, API or database is needed: `npm ci && npm run dev`. This is not an official product of the NeDO authors.
