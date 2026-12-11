# Third-Party Notices / 第三者ソフトウェアの表示

本アプリの配布物（`dist/`）には、以下の第三者ソフトウェアと学習済み重みが含まれます。
各ライセンス条件は本リポジトリの Apache-2.0 によって上書きされません。

本プロジェクトは、NeDO 原著開発者、Newton 開発者、nedo-web-sim 作者のいずれによる公式製品でもありません。

## 改変の表示

- `public/assets/weights/nedo-2026-12-05.{fp32,fp16}.nedw` と `nedo-2026-12-05.manifest.json` は、npm パッケージ `nedo-web-sim@0.5.0` の `assets/weights/` から**無改変で**コピーしたものです（`npm run verify:assets` でバイト一致を確認できます）。
- `nedo-web-sim` のソースコードは改変していません。ただしビルド時に、ライブラリ本体が静的 import する埋め込み重みモジュール `dist/weights/index.js` を、本リポジトリの `src/physics/nedo/embeddedWeightsStub.ts` に差し替えています（docs/NEDO_INTEGRATION.md 参照）。

---

## nedo-web-sim 0.5.0 — Apache License 2.0

Source: https://github.com/scottstts/NeDO-Web-Sim
License text: 本リポジトリの [LICENSE](LICENSE) と同一（Apache License, Version 2.0）。

NOTICE（原文のまま）:

```
nedo-web-sim
Licensed under the Apache License, Version 2.0.

This product includes software algorithms and pretrained weights derived from:

1. Neural Deformable Optimizer (NeDO)
   Authors: Jingyu Zhou, Chenyang Zhou, Junjie Cao, Miles Macklin, Anka He Chen
   Source: https://github.com/zhojyu/nedo (commit df8f8945dabcc45cb35e5b664cddb71f00b40c61)
   Checkpoint: checkpoints/2026-12-05.pt (SHA-256: 2be06733c735120e89ad008b1a79e216290a3026db9b83d5cb6389e06b3c498f)
   License: Apache License, Version 2.0

2. Newton Physics Engine (Divide and Truncate / DAT, separating-plane collision utilities,
   and VBD rigid-body/joint penalty formulations)
   Copyright (c) 2025-2026 The Newton Developers
   Source: https://github.com/newton-physics/newton
   License: Apache License, Version 2.0

3. Newton Neural — SolverNeDO & NeDORigid / NeDODeformable Pretrained Weights
   Copyright (c) 2026 The Newton Developers
   Source: https://github.com/newton-physics/newton-neural/pull/8 (commit 64911417bcb9b3fcd5105087c52ba47da4ac3733)
   Checkpoints:
     - nedo_rigid.pt (SHA-256: 1fd90fe10844e9aa858500e9fa2243c9273fc727d7dcd8e10f8027f074fad4be)
     - nedo_deformable.pt (SHA-256: 11fa281bfa2ab8ab1f95cc37f8f547c54a741297f90e9ccb58b104c077806005)
   License: Apache License, Version 2.0
```

---

## three.js 0.187.0 — MIT

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## React 19.3.1 / React DOM 19.3.1 / scheduler 0.28.0 — MIT

```
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## zustand 5.1.0 — MIT

```
MIT License

Copyright (c) 2019 Paul Henschel

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
