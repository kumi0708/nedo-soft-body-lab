# ベンチマーク

すべて実測値です。数値は GPU・ブラウザ・電源設定・ヘッドレスかどうかで大きく変わります。再計測は `npm run bench` で行い、生データは `test-results/benchmark.json` に出力されます。

## 計測環境（2026-12-11）

| 項目 | 値 |
| --- | --- |
| マシン | Apple M2、メモリ 16 GB |
| OS | macOS 27.0.1 |
| GPU アダプター | apple / metal-3（`shader-f16` 対応） |
| ブラウザ | Google Chrome 158（Playwright、ヘッドレス、`--enable-unsafe-webgpu`） |
| ライブラリ | nedo-web-sim 0.5.0、three 0.187.0 |
| 条件 | DROP（Sphere、Jelly）、dt = 1/300 s、反復 5、FP32、接触剛性 20000 |

生データ: [data/benchmark-2026-12-11-apple-m2.json](data/benchmark-2026-12-11-apple-m2.json)

## 描画なし 300 substep（アプリ内 BENCHMARK ボタンと同じ処理）

- NeDO: 5 substep ごとに `world.step(5)` で submit し、最後に `device.queue.onSubmittedWorkDone()` まで待った実時間です。
- XPBD: メインスレッドの JavaScript（Float64）で計測しました。

| 解像度 | 頂点 / 四面体 | NeDO WebGPU（ms/substep） | XPBD CPU（ms/substep） |
| --- | --- | --- | --- |
| LOW | 216 / 750 | **1.37** | 0.28 |
| MEDIUM | 729 / 3,072 | **1.74** | 0.85 |
| HIGH | 2,197 / 10,368 | **3.51** | 2.81 |

1 回目の計測では NeDO が 1.32 / 1.72 / 3.58 ms でした（差は ±5% 以内）。

### 読み方

- NeDO は 1 substep ごとに学習済みネットワークの推論と、複数パスの GPU ディスパッチ（反復 5 回、DAT、接触）を行います。そのため小さいメッシュではディスパッチのオーバーヘッドが支配的で、頂点数が 10 倍になっても時間は約 2.6 倍しか増えません。
- XPBD は頂点数にほぼ比例して増えます。両者は構成則・接触モデル・精度基準が異なるため、この表は**速度の参考値**です。同じ精度での性能比較ではありません。

## 描画込みのフレームレート（実際の画面）

ベンチマークの直前に、DROP 実行中の FPS（画面左上と同じ値、vsync 上限 60）を記録しました。

| 解像度 | FPS |
| --- | --- |
| LOW | 60 |
| MEDIUM | 60 |
| HIGH | 26〜38（2 回の計測） |

dt = 1/300 s を実時間で進めるには、60 FPS で 1 フレームあたり 5 substep が必要です。HIGH の NeDO は 3.5 ms × 5 = 約 17.5 ms で 16.7 ms の予算を超えるため、60 FPS を保てません。この場合は固定 dt を守り、1 フレームの substep を最大 15 回に制限します。追いつけない分は**破棄時間**として画面に表示します（物理時間を実時間より遅らせ、その事実を隠しません）。HIGH を実時間で動かしたい場合は、dt を 1/120 s にするか反復回数を減らしてください。

## 参考: 最小検証ページ（probe.html）

LOW 相当の球（215 頂点）で、`step(3)` のたびに `readPositions()` で**同期読み戻し**した場合は約 1.4 ms/substep でした。アプリ本体は非同期読み戻しリングを使うため、描画ループが読み戻しを待つことはありません。

## 未計測

- GPU タイムスタンプクエリによる GPU 時間（UI では「—」）
- FP16 の速度差（動作確認のみ）
- Windows / Linux / 単体 GPU、スマホ実機
