# アーキテクチャ

## 全体像

サーバー・API・DB を持たない静的 SPA です。ビルド成果物（`dist/`）と同梱の重みファイルだけで動きます。

```
src/
├── app/            React ルート、zustand ストア（設定・状態・テレメトリ）、Lab インスタンス参照
├── ui/             左パネル（実験・形状）、右パネル（材質・ソルバー・可視化）、下部バー（再生・計測・グラフ）、ビューポート、ヘルプ
├── lab/Lab.ts      オーケストレーター: 初期化手順、シーン再構築、フレームループ、計測サンプリング、ベンチマーク、安全停止
├── physics/
│   ├── core/       型、材質プリセットと範囲、固定時間刻みクロック、PhysicsLane インターフェース
│   ├── nedo/       NedoLane（nedo-web-sim アダプター）、重みの読み込みと SHA-256 検証、埋め込み重みスタブ
│   ├── xpbd/       XpbdSolver（CPU 参照）と XpbdLane
│   ├── mesh/       形状生成（四面体化）、トポロジー（境界面・辺・隣接・検証）
│   └── diagnostics/ 体積・反転・det(F)・Green-Lagrange ひずみ・剛体除去変位、コライダー SDF
├── experiments/    各実験のシーン定義と実行時ロジック（キネマティック板、固定具、障害物など）
├── rendering/      Three.js シーン（WebGPURenderer）、ボディのオーバーレイ（ワイヤ・四面体・断面・接触点）、カラーマップ
├── input/          ポインター掴み（レイキャスト、ドラッグ平面、解除処理）
├── telemetry/      リングバッファ
└── probe/          最小検証ページ（probe.html）
```

## 初期化の流れ

`Lab.create()` は、画面のローディングカードに表示される実際の手順を順番に実行します。

1. **WebGPU**: `navigator.gpu` を確認し、アダプターとデバイスを取得します（`getWebGPUDevice`）。失敗すると `nogpu` 状態になり、理由を表示します。
2. **Renderer**: Three.js の `WebGPURenderer` を、NeDO と**同じ GPUDevice**で初期化します。これにより GPU→GPU コピーが可能になります。
3. **Weights**: `assets/weights/*.nedw` を取得し、SHA-256 とサイズをマニフェストと照合します。不一致なら例外を投げ、起動を中止します。
4. **World / Scene**: 実験シーンを作り、ソルバーごとに `PhysicsLane` を生成します。

デバイスロストと `uncapturederror` は監視しており、発生したらエラーカードに表示します。

## PhysicsLane

NeDO と XPBD は共通のインターフェース `PhysicsLane`（`src/physics/core/lane.ts`）を実装します。UI・実験・計測は、どちらのソルバーかを意識せずに使えます。

| メソッド | 役割 |
| --- | --- |
| `step(count, beforeEach?)` | substep を `count` 回進めます。`beforeEach` はキネマティック板などの姿勢を毎 substep 更新するために使います |
| `syncRender()` / `pollReadback()` | 描画メッシュの更新と、非同期読み戻し結果の取り込み |
| `beginGrab` / `updateGrab` / `endGrab` | 掴み拘束（剛性・最大力・減衰・半径） |
| `setPins` / `clearPins` | 固定具（STRETCH・TWIST） |
| `addKinematicCollider` | 動くコライダー（PRESS の上板） |
| `setMaterial` / `setGravity` / `setIterations` | リセット不要のライブ変更 |
| `readSolverMetrics` | ソルバーが直接報告する値（接触荷重、勾配 RMS、ソルバー側の反転数など）。報告できない値は `null`（UI では「—」） |

`capabilities` で、各ソルバーが報告できる値を明示します。XPBD は接触荷重・勾配 RMS・物体間接触を `false` としており、UI はそれらを無効化するか「—」にします。

## フレームループ

- `FixedStepClock` が、`requestAnimationFrame` の経過時間を固定 dt の substep 数に変換します。1 フレームの経過時間は最大 0.05 s に制限し、substep は最大 15 回までです。超過した分は**破棄時間**として記録し、下部バーに表示します（物理時間を引き延ばして実時間と偽らないため）。
- NeDO では、1 つのコマンドエンコーダーに substep 群・描画バインディングのコピー・テレメトリをまとめて 1 回で submit します。そのあと `scheduleReadback()` を呼びます。
- 読み戻しは非同期のリングで行います。CPU 側の診断（体積・ひずみ・反転）は、読み戻された最新の頂点位置から 10 Hz で計算します。
- 比較モードでは、2 つのレーンに同じクロックの同じ substep 数を与えます。物体は ±spacing/2 だけ横にずらして配置します。

## 診断（`src/physics/diagnostics/tetMetrics.ts`）

| 値 | 計算方法 |
| --- | --- |
| 体積比 | Σ\|V_tet\| / V₀。反転は絶対値に隠れるため、反転数を別に表示します |
| 反転四面体 | 符号付き体積 ≤ 0 の四面体の数 |
| min det(F) | F = Ds·Dm⁻¹ の行列式の最小値 |
| ひずみ | E = (FᵀF − I)/2 の Frobenius ノルム。頂点色は隣接四面体の体積重み付き平均 |
| 形状変位 | 重心と極分解（Higham 反復）で求めた回転を取り除いた、休止形状からの変位 |

単体テストで、休止形状・平行移動・剛体回転ではひずみ≈0、一様スケールでは解析値と一致、鏡映では全反転になることを確認しています。

## 安全停止

NaN を検出するか（ライブラリの `nanDetected` イベント、または読み戻し値の非有限）、反転率が 25% を超えると、シミュレーションを止めて理由を表示します。NeDO が失敗しても XPBD に自動で切り替えることはしません。

## 描画

- `createGeometryFromTetMesh` で作った境界面ジオメトリを `createThreeBinding` で物理バッファに結び付け、GPU→GPU コピーで更新します。現在のモードはヘッダーに表示します。
- 四面体メッシュ表示・断面・接触点は `BodyOverlay` が担当します。読み戻した頂点位置から、読み戻し番号が変わったときだけ更新します。
- XPBD レーンは CPU で頂点を更新し、法線を再計算します。
