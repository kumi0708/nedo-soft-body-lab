# NeDO Soft Body Lab

[日本語](README.md) | **English**

**A laboratory that runs real tetrahedral soft-body physics on your GPU, in the browser, using the pretrained NeDO (Neural Deformable Optimizer).**
You can drop, grab, press, stretch and twist soft bodies. The lab shows the internal tet mesh, strain, volume ratio and inverted elements, and it measures them in real time.

> This project is not an official product of the NeDO authors, the Newton developers, or the author of `nedo-web-sim`.

### ▶ Demo: <https://kumi0708.github.io/nedo-soft-body-lab/>

Open it in a browser with WebGPU (Chrome / Edge 113 or later is recommended). Nothing needs to be installed.

![PRESS experiment (strain view, English UI)](docs/images/press-strain-en.png)

| GRAB (tet mesh view) | NeDO vs XPBD | English UI |
| --- | --- | --- |
| ![](docs/images/grab-tet.png) | ![](docs/images/compare.png) | ![](docs/images/press-strain-en.png) |

---

## What makes it "real"

- **`nedo-web-sim@0.5.0`** does the physics. It is a WebGPU / WGSL port of NeDO. Network inference, energy gradients, contact (DAT) and vertex updates all run on the GPU, in the browser.
- The pretrained weights are the converted **zhojyu/nedo checkpoint `2026-12-05`** (113,574 parameters). At startup the app checks their SHA-256 against the manifest. If the hash does not match, the app does not start.
- The render mesh is updated from the physics vertex buffer by a **GPU→GPU copy** (`webgpu-direct`). The app uses no vertex animation, no pre-baked video and no cosmetic deformation.
- If WebGPU is missing, NeDO is never silently replaced by XPBD. The CPU XPBD solver runs only when you choose it, and it is then labeled "XPBD · CPU".
- Values the app cannot obtain are shown as "—", never estimated. For example, GPU time shows "—" because the app does not use timestamp queries.

## Features

| Area | Details |
| --- | --- |
| Experiments (P0) | **DROP** (free fall), **GRAB** (pull with the pointer), **PRESS** (compress between two plates) |
| Experiments (P1/P2) | **STRETCH** with both ends clamped, **TWIST** up to ±180°, **OBSTACLE** (stairs, pegs, ramp), **RECOVERY** from a squashed initial shape, **MULTI BODY** body-to-body contact (NeDO only) |
| Shapes | Sphere, Cube, Capsule, Beam and Rounded Cube at LOW (about 216 vertices), MEDIUM (about 729) or HIGH (about 2,197). Every tetrahedron is checked for positive volume |
| Materials | Five presets: Jelly, Rubber, Foam, Firm Gel and Silicone. Sliders set Young's modulus, Poisson's ratio, density, damping and friction, and changes apply without a reset. In MULTI each body can have its own material |
| Solvers | NeDO (WebGPU), XPBD (CPU reference), or side by side with the same mesh, forces, dt and start time. Iterations 5/10/20/30, dt 1/120, 1/240 or 1/300 s, playback speed, gravity, FP32/FP16 |
| Interaction | Pull mode drags on a plane parallel to the camera, with a force cap. Also orbit, zoom, touch, and the keyboard (Space/R/N/D/W/Esc) |
| Visualization | Surface, Wire, Tet Mesh (internal edges), Displacement, Strain (Green-Lagrange) and Contact views. Also X-ray, a Z cross-section colored by strain, shadows and translucency |
| Measurements | Volume ratio Σ\|V\|/V₀, inverted tets (both CPU-computed and solver-reported), min det(F), height ratio, max and mean strain, shape displacement with rigid motion removed, max speed, contact vertices, contact load, NeDO gradient RMS, CPU encode time and frame time. Sampled at 10 Hz and plotted |
| Safety | Auto-halts with the reason on NaN or when more than 25% of tets are inverted. Reports a lost WebGPU device. Refuses to start if the weight hash does not match |
| Benchmark | Times 300 substeps without rendering, for NeDO on WebGPU and XPBD on the CPU |
| Responsive | Below 900 px the panels become drawers. An E2E test checks that the page does not scroll sideways at phone width |
| Language | Japanese (default) or English. Switch with the "日本語 \| EN" button at the far right of the header. The choice is saved in your browser |
| Design | A control-console layout: a large experiment name and test number across the top, a status plate at the bottom left (its color and fill change for running, paused and halted), and a band of key values at the bottom. Orange = machine labels, green = NeDO / nominal, blue = XPBD / comparison, yellow = paused / caution, red = abnormal |

## Controls

| Input | Action |
| --- | --- |
| Left drag (Pull mode) | Grab and pull the body (outside the body: rotate the camera) |
| Right drag, or left drag in Orbit mode | Rotate the camera |
| Wheel / pinch | Zoom |
| Shift + left drag | Pull temporarily |
| Space / R / N | Play or pause / reset / single step while paused |
| D | Drop again (DROP, OBSTACLE, MULTI) |
| W | Switch between surface and wireframe |
| Esc | Release the grab |

The **HELP** button at the top right shows the same list. The app opens in Japanese; click **日本語 | EN** at the far right of the header to switch to English.

## Browser support

- **A browser with WebGPU is required.** Chrome / Edge 113 or later is recommended.
- Tested on: macOS 27.0.1, Apple M2 (Metal 3, `shader-f16`), Google Chrome (driven by Playwright), Node.js 24.21.
- **Not tested**: WebGPU in Firefox or Safari, GPUs on Windows or Linux, and real phones. On phones, only layout and controls were checked, in a 390×844 emulation with touch.
- Without WebGPU, the app explains why. You can then choose "Try XPBD CPU mode": rendering uses WebGL2, physics uses CPU XPBD, and the app clearly says it is not NeDO.

## Run and test locally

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

| Command | Purpose |
| --- | --- |
| `npm run test:e2e` | Playwright E2E tests. They serve the static build under the `/nedo-soft-body-lab/` subpath. By default they use your installed Chrome; set `PW_CHANNEL=` to use the bundled Chromium |
| `npm run bench` | Benchmark at each resolution. Writes `test-results/benchmark.json` (see [docs/BENCHMARKS.md](docs/BENCHMARKS.md)) |
| `npm run verify:assets` | Checks the bundled weights' size and SHA-256 against the manifest, the npm package and `dist/` |
| `BASE_PATH=/repo-name/ npm run build` | Builds for a subpath such as GitHub Pages (the default base is `./`) |

- E2E tests that need a GPU are reported as **skipped** when `CI=true` or `SKIP_GPU_TESTS=1`. A skip is never counted as a pass.
- The unit tests include an integration test that runs the real NeDO weights on the library's `cpu-ref` backend (a reference implementation in Node). It also runs in CI, which has no GPU.
- `probe.html` is a minimal NeDO check page. It drops a sphere without rendering and checks contact, inversions and NaN from the read-back vertex positions.

## Deployment (GitHub Pages)

Every push to `main` runs `.github/workflows/pages.yml`. It runs the type check, unit tests, build and asset verification, then publishes to GitHub Pages. You can also run it by hand from the Actions tab.

## How NeDO is wired in

```
UI (React + zustand) ─ config ─▶ Lab (fixed-dt accumulator)
                                 │ up to 15 substeps per frame
                                 ▼
             PhysicsLane ─┬─ NedoLane ─ nedo-web-sim World (WebGPU)
                          │     encodeStep → createThreeBinding (GPU→GPU copy) → Three.js WebGPURenderer
                          │     createReadbackStream (async readback) → diagnostics (volume, strain, inversion)
                          └─ XpbdLane ─ XpbdSolver (CPU, Float64)
```

For details, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/NEDO_INTEGRATION.md](docs/NEDO_INTEGRATION.md) (both in Japanese). They also record where the app departs from the spec's defaults, such as contact stiffness 1000 → 20000, and why.

## Limitations

- **Self-contact is disabled** (`selfContact: false`) because the shapes are mostly convex. Contact between bodies and with colliders is enabled.
- Pressing a stiff material hard in PRESS leaves about 3 mm of contact penetration. This comes from the barrier contact model. Tuning the contact stiffness reduced it from 16 mm.
- XPBD is an approximate comparison solver. Its constitutive model, contact model and accuracy differ from NeDO's (Stable Neo-Hookean), so the comparison is not a strict benchmark. XPBD has no body-to-body contact, so MULTI and its compare mode are disabled for it. XPBD shows "—" for contact load and gradient RMS.
- "Strain" is the Frobenius norm of the Green-Lagrange strain. It is not stress.
- GPU time shows "—" because the app does not use timestamp queries. Benchmarks report wall time until `onSubmittedWorkDone`.
- The library statically imports a module of about 5.4 MB that embeds every weight set as base64, including the rigid-body weights. This app always passes its verified `.nedw` file explicitly, so the build replaces that module with a stub and saves about 5.4 MB of JavaScript.
- Real phones and browsers other than Chrome have not been tested.

## Credits and licenses

- Code in this repository: [Apache License 2.0](LICENSE)
- NeDO (Jingyu Zhou, Chenyang Zhou, Junjie Cao, Miles Macklin, Anka He Chen): <https://github.com/zhojyu/nedo> (Apache-2.0)
- nedo-web-sim (WebGPU port and weight conversion): <https://github.com/scottstts/NeDO-Web-Sim> (Apache-2.0)
- Newton Physics (DAT and more): <https://github.com/newton-physics/newton> (Apache-2.0)
- Third-party copyright notices and licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
