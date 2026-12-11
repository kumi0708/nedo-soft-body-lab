// 表示言語（日本語既定・英語）。UI の固定文言はキー辞書、Lab や実験定義が生成する動的文字列は tr() で変換する。
// 選択はブラウザの localStorage に保存する（サーバーへは送らない）。
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Lang = 'ja' | 'en';

interface LangState { lang: Lang; setLang: (l: Lang) => void; toggle: () => void }

export const useLang = create<LangState>()(
  persist(
    (set, get) => ({
      lang: 'ja',
      setLang: (lang) => set({ lang }),
      toggle: () => set({ lang: get().lang === 'ja' ? 'en' : 'ja' }),
    }),
    { name: 'nedo-lab-lang' },
  ),
);

type Entry = { ja: string; en: string };

const D = {
  // ヘッダー
  'brand.sub': { ja: '軟体物理実験室', en: 'SOFT BODY LAB' },
  'hdr.compare': { ja: '比較', en: 'COMPARE' },
  'hdr.help': { ja: '操作説明', en: 'HELP' },
  'hdr.lang': { ja: '表示言語を英語に切り替え', en: 'Switch display language to Japanese' },
  'state.live': { ja: '実行中', en: 'RUNNING' },
  'state.paused': { ja: '停止中', en: 'PAUSED' },
  'state.halted': { ja: '異常停止', en: 'HALTED' },
  'state.loading': { ja: '起動中', en: 'STARTING' },
  'state.error': { ja: 'エラー', en: 'ERROR' },
  'state.nogpu': { ja: 'WebGPU 非対応', en: 'NO WEBGPU' },
  'state.rebuilding': { ja: '再構築中', en: 'REBUILDING' },
  'state.label': { ja: '状態', en: 'STATUS' },
  'state.phase': { ja: '局面', en: 'PHASE' },
  // ビューポート
  'view.orbit': { ja: '回転', en: 'ORBIT' },
  'view.pull': { ja: '掴む', en: 'PULL' },
  'view.camera': { ja: '視点を戻す', en: 'RESET VIEW' },
  'view.strainLegend': { ja: 'ひずみ ‖E‖_F（Green-Lagrange）', en: 'STRAIN ‖E‖_F (Green-Lagrange)' },
  'view.dispLegend': { ja: '形状変位（剛体成分を除去）', en: 'SHAPE DISPLACEMENT (rigid removed)' },
  'view.rebuilding': { ja: 'シーンを再構築しています', en: 'REBUILDING SCENE' },
  'load.title': { ja: '起動手順', en: 'INITIALIZING' },
  'load.desc': { ja: '実際の初期化状態を表示しています（WebGPU・重み・シェーダー）。完了後に自動で落下を開始します。', en: 'Showing the real initialization steps (WebGPU, weights, shaders). The drop starts automatically when done.' },
  'nogpu.title': { ja: 'WebGPU が利用できません', en: 'WebGPU is not available' },
  'nogpu.p1': { ja: 'NeDO（学習済みネットワークによる物理最適化）は WebGPU のコンピュートシェーダーで実行されるため、この環境では動作しません。WebGL 描画へ切り替えても NeDO の計算はできません。', en: 'NeDO (physics optimization by a pretrained network) runs on WebGPU compute shaders, so it cannot run here. Falling back to WebGL rendering does not make NeDO run.' },
  'nogpu.fix': { ja: '対策: デスクトップ版 Chrome / Edge 113 以降、または Safari 26 以降を使ってください。chrome://gpu で WebGPU が有効か、ハードウェアアクセラレーションが有効かを確認してください。', en: 'Fix: use desktop Chrome / Edge 113 or later, or Safari 26 or later. Check chrome://gpu that WebGPU and hardware acceleration are enabled.' },
  'nogpu.cpu': { ja: 'XPBD CPU モードで試す（NeDO ではありません）', en: 'Try XPBD CPU mode (this is not NeDO)' },
  'err.title': { ja: 'エラー', en: 'ERROR' },
  'err.p': { ja: 'NeDO の初期化や実行に失敗しても、XPBD に自動で切り替えて NeDO と表示することはしません。', en: 'If NeDO fails to start or run, the app never switches to XPBD automatically while labeling it NeDO.' },
  'err.reinit': { ja: '再初期化', en: 'Reinitialize' },
  'err.cpu': { ja: 'XPBD CPU モードで試す', en: 'Try XPBD CPU mode' },
  'halt.title': { ja: '異常停止', en: 'SIMULATION HALTED' },
  'halt.p': { ja: '非有限値または大規模な反転を検出したため停止しました。初期形状に差し替えて正常扱いにすることはしません。解像度・反復数・dt を見直すか、リセットしてください。カメラは引き続き操作できます。', en: 'Stopped because non-finite values or large-scale inversion were detected. The app does not swap in the rest shape and pretend all is well. Adjust resolution, iterations or dt, or reset. The camera still works.' },
  'halt.reset': { ja: 'リセット', en: 'RESET' },
  // 左パネル
  'sec.experiment': { ja: '実験', en: 'EXPERIMENT' },
  'sec.shape': { ja: '形状', en: 'SHAPE' },
  'sec.params': { ja: '実験条件', en: 'PARAMETERS' },
  'sec.material': { ja: '材質', en: 'MATERIAL' },
  'sec.solver': { ja: 'ソルバー', en: 'SOLVER' },
  'sec.vis': { ja: '表示', en: 'VISUALIZATION' },
  'sec.compare': { ja: '比較・計測', en: 'COMPARE / BENCH' },
  'sec.weights': { ja: '学習済み重み', en: 'NeDO WEIGHTS' },
  'shape.res': { ja: '解像度', en: 'Resolution' },
  'res.low': { ja: '低', en: 'LOW' },
  'res.medium': { ja: '中', en: 'MEDIUM' },
  'res.high': { ja: '高', en: 'HIGH' },
  'mesh.vertices': { ja: '頂点', en: 'Vertices' },
  'mesh.tets': { ja: '四面体', en: 'Tetrahedra' },
  'mesh.tris': { ja: '表面三角形', en: 'Surface tris' },
  'mesh.edges': { ja: '固有辺', en: 'Unique edges' },
  'shape.note': { ja: '形状と解像度を変えるとシーンを再構築します（リセットされます）。', en: 'Changing shape or resolution rebuilds the scene (resets it).' },
  'exp.multiOnlyNedo': { ja: 'XPBD 参照ソルバーは物体間衝突に未対応のため、複数物体は NeDO のみです', en: 'The XPBD reference solver has no body-to-body contact, so MULTI BODY is NeDO only' },
  'p.dropHeight': { ja: '落下高さ（中心）', en: 'Drop height (center)' },
  'p.pressRatio': { ja: '目標圧縮率', en: 'Target compression' },
  'p.pressSpeed': { ja: 'プレート速度', en: 'Plate speed' },
  'p.stretchRatio': { ja: '伸び（全長比）', en: 'Stretch (of length)' },
  'p.stretchSpeed': { ja: '固定具の速度', en: 'Clamp speed' },
  'p.twistAngle': { ja: 'ねじれ角', en: 'Twist angle' },
  'p.twistSpeed': { ja: '角速度', en: 'Angular speed' },
  'p.course': { ja: 'コース', en: 'Course' },
  'p.stairs': { ja: '階段', en: 'Stairs' },
  'p.pegs': { ja: 'ペグ', en: 'Pegs' },
  'p.ramp': { ja: '斜面', en: 'Ramp' },
  'p.squash': { ja: '初期の潰れ', en: 'Initial squash' },
  'p.bodies': { ja: '個数', en: 'Bodies' },
  'p.mixed': { ja: '材質を混在させる（5 種を順に割り当て）', en: 'Mix materials (assign the 5 presets in turn)' },
  'p.grabNote': { ja: '「掴む」モードで物体を左ドラッグします。Shift＋左ドラッグでも一時的に掴めます。Esc で解除します。', en: 'In PULL mode, left-drag the body. Shift + left-drag also pulls temporarily. Esc releases.' },
  'cpuOnly.note': { ja: 'XPBD CPU モード: NeDO は実行されていません。', en: 'XPBD CPU mode: NeDO is not running.' },
  // 右パネル
  'mat.custom': { ja: 'カスタム', en: 'CUSTOM' },
  'mat.young': { ja: 'ヤング率 E', en: "Young's modulus E" },
  'mat.poisson': { ja: 'ポアソン比 ν', en: 'Poisson ratio ν' },
  'mat.density': { ja: '密度', en: 'Density' },
  'mat.damping': { ja: '減衰率', en: 'Damping' },
  'mat.friction': { ja: '摩擦係数', en: 'Friction' },
  'mat.reset': { ja: '材質を初期値に戻す', en: 'Reset material' },
  'mat.note': { ja: '材質はシミュレーション中にすぐ反映されます（リセット不要）。値はデモ用の初期値で、実在材料の実測値ではありません。', en: 'Material changes apply immediately (no reset). The values are demo defaults, not measurements of real materials.' },
  'mat.mixedNote': { ja: '複数物体で材質を混在させている間は、各物体のプリセットが固定されます。', en: 'While MULTI BODY mixes materials, each body keeps its preset.' },
  'sol.iter': { ja: '反復数 / ステップ', en: 'Iterations / step' },
  'sol.dt': { ja: '固定時間刻み（変更時リセット）', en: 'Fixed dt (resets on change)' },
  'sol.speed': { ja: '再生速度', en: 'Playback speed' },
  'sol.gravity': { ja: '重力（−Y）', en: 'Gravity (−Y)' },
  'sol.precision': { ja: 'ネットワーク精度（変更時リセット）', en: 'GNN precision (resets on change)' },
  'sol.fp32': { ja: 'FP32（基準）', en: 'FP32 (reference)' },
  'sol.f16ok': { ja: 'shader-f16 対応', en: 'shader-f16 supported' },
  'sol.f16ng': { ja: 'shader-f16 非対応のため使用できません', en: 'Unavailable: no shader-f16' },
  'sol.note': { ja: 'FP16 はネットワーク推論だけを半精度にします（物理計算と DAT は FP32）。', en: 'FP16 halves only the network inference (physics and DAT stay FP32).' },
  'vis.surface': { ja: '表面', en: 'SURFACE' },
  'vis.wireframe': { ja: '線画', en: 'WIRE' },
  'vis.tet': { ja: '四面体', en: 'TET MESH' },
  'vis.displacement': { ja: '変位', en: 'DISPLACE' },
  'vis.strain': { ja: 'ひずみ', en: 'STRAIN' },
  'vis.contact': { ja: '接触', en: 'CONTACT' },
  'vis.xray': { ja: '表面を半透明にする（X 線）', en: 'X-ray (translucent surface)' },
  'vis.section': { ja: '断面を表示（Z 方向・ひずみ色）', en: 'Section (Z cut, strain colors)' },
  'vis.cut': { ja: '断面の位置', en: 'Cut position' },
  'vis.dispNote': { ja: '休止形状を剛体整列（重心の並進と、極分解で求めた回転を除去）した形状からの変位です。落下による並進は含みません。', en: 'Displacement from the rest shape after rigid alignment (centroid translation and polar-decomposition rotation removed). Falling motion is excluded.' },
  'vis.strainNote': { ja: '各四面体の F = Ds·Dm⁻¹ から求めた Green-Lagrange ひずみ E=(FᵀF−I)/2 の Frobenius ノルムです。頂点色は隣接四面体の体積重み付き平均で、応力ではありません。', en: 'Frobenius norm of the Green-Lagrange strain E=(FᵀF−I)/2 from F = Ds·Dm⁻¹ per tet. Vertex colors are volume-weighted averages of adjacent tets. This is not stress.' },
  'vis.contactNote': { ja: '赤い点は、コライダー表面から 4 mm 以内にある頂点の診断表示です（読み戻した位置からの推定）。ソルバー内部の接触点そのものではありません。実測の接触頂点数は計測表を見てください（NeDO のみ）。', en: 'Red dots mark vertices within 4 mm of a collider surface, estimated from read-back positions. They are not the solver’s internal contacts. See the telemetry for measured contact counts (NeDO only).' },
  'vis.shadows': { ja: '影', en: 'Shadows' },
  'vis.translucent': { ja: '半透明', en: 'Translucent' },
  'cmp.toggle': { ja: '左右に並べて比較（同じメッシュ・外力・dt・開始時刻）', en: 'Side-by-side (same mesh, forces, dt, start time)' },
  'cmp.unsupported': { ja: 'この実験は比較に対応していません（XPBD に物体間衝突がないため）。', en: 'This experiment cannot be compared (XPBD has no body-to-body contact).' },
  'cmp.bench': { ja: '計測を実行（描画なし・300 substep）', en: 'BENCHMARK (no render, 300 substeps)' },
  'cmp.running': { ja: '計測中…', en: 'RUNNING…' },
  'cmp.wall': { ja: '実時間', en: 'wall' },
  'cmp.precision': { ja: '精度', en: 'precision' },
  'cmp.note': { ja: '比較の制約: XPBD のコンプライアンスは E・ν からの近似で、構成則（NeDO は Stable Neo-Hookean）・接触モデル・精度が異なるため、厳密な性能比較ではありません。', en: 'Caveat: XPBD compliance approximates E and ν; the constitutive model (NeDO: Stable Neo-Hookean), contact model and accuracy differ, so this is not a strict performance comparison.' },
  'cmp.cond': { ja: '条件', en: 'Conditions' },
  'w.file': { ja: 'ファイル', en: 'File' },
  'w.checkpoint': { ja: 'チェックポイント', en: 'Checkpoint' },
  'w.params': { ja: 'パラメーター数', en: 'Params' },
  'w.precision': { ja: '精度', en: 'Precision' },
  'w.size': { ja: 'サイズ', en: 'Size' },
  'w.upstream': { ja: '出典', en: 'Upstream' },
  'w.none': { ja: '未読み込み', en: 'Not loaded' },
  'w.note': { ja: 'nedo-web-sim@0.5.0（Apache-2.0）が原著チェックポイントを変換した .nedw を静的ファイルとして同梱しています。実行時の外部通信はありません。', en: 'Bundles the .nedw converted from the original checkpoint by nedo-web-sim@0.5.0 (Apache-2.0) as a static file. No external requests at runtime.' },
  // 下部
  'tp.play': { ja: '再生', en: 'PLAY' },
  'tp.pause': { ja: '一時停止', en: 'PAUSE' },
  'tp.step': { ja: '1 ステップ', en: 'STEP' },
  'tp.stepTitle': { ja: '停止中に固定 dt を 1 回進める（N）', en: 'Advance one fixed dt while paused (N)' },
  'tp.reset': { ja: 'リセット', en: 'RESET' },
  'tp.drop': { ja: '再落下', en: 'DROP' },
  'tp.speed': { ja: '速度', en: 'Speed' },
  'tp.time': { ja: '経過', en: 'Time' },
  'tp.dropped': { ja: '破棄時間', en: 'dropped' },
  'tp.droppedTitle': { ja: '1 フレームの最大ステップ数を超えたため破棄したシミュレーション時間', en: 'Simulation time dropped because a frame exceeded the max substeps' },
  'tp.overload': { ja: '過負荷（実行速度低下）', en: 'OVERLOAD (running slow)' },
  'tp.graphs': { ja: 'グラフ', en: 'GRAPHS' },
  'tp.table': { ja: '計測表', en: 'TABLE' },
  'tel.title': { ja: '計測', en: 'TELEMETRY' },
  'tel.waiting': { ja: '計測中…（10 Hz で取得、直近 10 秒）', en: 'Measuring… (10 Hz sampling, last 10 s)' },
  'big.time': { ja: '経過時間', en: 'SIM TIME' },
  'big.volume': { ja: '体積比', en: 'VOLUME' },
  'big.height': { ja: '高さ比', en: 'HEIGHT' },
  'big.strain': { ja: '最大ひずみ', en: 'MAX STRAIN' },
  'big.inverted': { ja: '反転', en: 'INVERTED' },
  'row.simTime': { ja: '経過時間', en: 'Sim time' },
  'row.steps': { ja: 'ステップ数', en: 'Steps' },
  'row.mesh': { ja: '頂点 / 四面体', en: 'Vertices / Tets' },
  'row.tris': { ja: '表面三角形', en: 'Surface tris' },
  'row.iter': { ja: '反復数', en: 'Iterations' },
  'row.volume': { ja: '体積比 Σ|V|/V₀', en: 'Volume ratio (Σ|V|/V₀)' },
  'row.invCpu': { ja: '反転四面体（CPU 計算）', en: 'Inverted tets (CPU)' },
  'row.invSolver': { ja: '反転四面体（ソルバー報告）', en: 'Inverted tets (solver)' },
  'row.detF': { ja: 'det(F) の最小値', en: 'min det(F)' },
  'row.height': { ja: '高さ比', en: 'Height ratio' },
  'row.maxStrain': { ja: '最大ひずみ ‖E‖_F', en: 'Max strain ‖E‖_F' },
  'row.meanStrain': { ja: '平均ひずみ', en: 'Mean strain' },
  'row.disp': { ja: '最大形状変位', en: 'Max shape disp.' },
  'row.speed': { ja: '最大速度', en: 'Max speed' },
  'row.contactVerts': { ja: '接触頂点数（ソルバー）', en: 'Contact verts (solver)' },
  'row.contactLoad': { ja: '接触荷重の合計', en: 'Contact load Σ (all colliders)' },
  'row.grad': { ja: 'NeDO 勾配 RMS', en: 'NeDO grad RMS' },
  'row.cpu': { ja: 'CPU 処理時間 / ステップ', en: 'CPU encode/compute per step' },
  'row.gpu': { ja: 'GPU 時間', en: 'GPU time' },
  // ヘルプ
  'help.title': { ja: '操作説明', en: 'HELP' },
  'help.close': { ja: '閉じる', en: 'CLOSE' },
  'help.k1': { ja: '左ドラッグ（「掴む」モード）', en: 'Left drag (PULL mode)' },
  'help.v1': { ja: '物体を掴んで引く（物体の外ではカメラ回転）', en: 'Grab and pull the body (outside it: rotate camera)' },
  'help.k2': { ja: '右ドラッグ／「回転」モードの左ドラッグ', en: 'Right drag / left drag in ORBIT mode' },
  'help.v2': { ja: 'カメラ回転', en: 'Rotate camera' },
  'help.k3': { ja: 'ホイール／ピンチ', en: 'Wheel / pinch' },
  'help.v3': { ja: 'ズーム', en: 'Zoom' },
  'help.k4': { ja: 'Shift＋左ドラッグ', en: 'Shift + left drag' },
  'help.v4': { ja: '一時的に掴む', en: 'Pull temporarily' },
  'help.v5': { ja: '再生／一時停止', en: 'Play / pause' },
  'help.v6': { ja: 'リセット', en: 'Reset' },
  'help.v7': { ja: '1 ステップ進める（停止中）', en: 'Single step (while paused)' },
  'help.v8': { ja: '再落下（自由落下・障害物・複数物体）', en: 'Drop again (DROP / OBSTACLE / MULTI)' },
  'help.v9': { ja: '表面／線画の切り替え', en: 'Surface / wireframe' },
  'help.v10': { ja: '掴みを解除', en: 'Release grab' },
  'help.p1': { ja: '物理計算は nedo-web-sim@0.5.0（NeDO の WebGPU / WGSL 実装）が、同梱の学習済み重み（zhojyu/nedo チェックポイント 2026-12-05、113,574 パラメーター）を使ってブラウザ内の GPU 上で実行します。物体は四面体メッシュで、描画メッシュは物理頂点から GPU 上で直接コピーして更新します。頂点アニメーションや事前に作った動画は使っていません。', en: 'Physics runs on your GPU, in the browser, via nedo-web-sim@0.5.0 (a WebGPU / WGSL port of NeDO) with the bundled pretrained weights (zhojyu/nedo checkpoint 2026-12-05, 113,574 parameters). Bodies are tet meshes, and the render mesh is copied GPU→GPU from the physics vertices. No vertex animation or pre-rendered video is used.' },
  'help.p2': { ja: 'XPBD は比較用の CPU 参照ソルバーです。使用中のソルバーは常にヘッダーに表示します。NeDO が失敗しても XPBD に自動で切り替えることはしません。', en: 'XPBD is a CPU reference solver for comparison. The header always shows which solver is running. If NeDO fails, the app never switches to XPBD automatically.' },
  'help.p3': { ja: '本アプリは NeDO の原著開発者・nedo-web-sim 作者による公式製品ではありません。', en: 'This app is not an official product of the NeDO authors or the nedo-web-sim author.' },
} satisfies Record<string, Entry>;

export type DictKey = keyof typeof D;

export function translate(lang: Lang, key: DictKey): string {
  return D[key][lang];
}

/** 現在の言語の t() を返すフック */
export function useT(): { lang: Lang; t: (key: DictKey) => string; tr: (s: string) => string } {
  const lang = useLang((s) => s.lang);
  return { lang, t: (key) => D[key][lang], tr: (s) => tr(lang, s) };
}

// ---------------------------------------------------------------- 実験のメタ情報

export const EXPERIMENT_TEXT: Record<string, { ja: string; en: string; test: string; hintJa: string; hintEn: string }> = {
  drop: { ja: '自由落下', en: 'DROP', test: 'FREE FALL TEST', hintJa: '床への自由落下。潰れ方・反発・減衰を観察します。D キーで再落下。', hintEn: 'Free fall onto the floor. Watch the squash, rebound and damping. Press D to drop again.' },
  grab: { ja: '掴む', en: 'GRAB', test: 'GRAB AND RELEASE', hintJa: '物体の表面を左ドラッグ（「掴む」モード）で掴んで引っ張ります。離すと自分で形が戻ります。', hintEn: 'Left-drag the surface in PULL mode to grab and pull. Let go and it recovers by itself.' },
  press: { ja: '圧縮', en: 'PRESS', test: 'COMPRESSION TEST', hintJa: '上下のプレートで圧縮します。横への膨らみと体積比を観察します。', hintEn: 'Compress between two plates. Watch the lateral bulge and the volume ratio.' },
  stretch: { ja: '引き伸ばし', en: 'STRETCH', test: 'TENSILE TEST', hintJa: '両端の頂点群を固定具で左右に引きます。', hintEn: 'Clamp both ends and pull them apart.' },
  twist: { ja: 'ねじり', en: 'TWIST', test: 'TORSION TEST', hintJa: '両端を固定して右端を回します。せん断変形と、解放後の戻りを観察します。', hintEn: 'Clamp both ends and rotate the right end. Watch the shear and the recovery after release.' },
  obstacle: { ja: '障害物', en: 'OBSTACLE', test: 'OBSTACLE COURSE', hintJa: '階段・ペグ・斜面への落下。複数の接触と摩擦を観察します。', hintEn: 'Drop onto stairs, pegs or a ramp. Multiple contacts and friction.' },
  recovery: { ja: '復元', en: 'RECOVERY', test: 'SHAPE RECOVERY', hintJa: '潰れた（反転のない）初期形状から、元の形へ戻る過程を観察します。', hintEn: 'Start from a squashed (non-inverted) shape and watch it recover.' },
  multi: { ja: '複数物体', en: 'MULTI BODY', test: 'BODY-TO-BODY CONTACT', hintJa: '複数の柔らかい物体を落とします。物体どうしの衝突は NeDO のみ。', hintEn: 'Drop several soft bodies. Body-to-body contact is NeDO only.' },
};

export const SHAPE_TEXT: Record<string, Entry> = {
  sphere: { ja: '球', en: 'Sphere' },
  cube: { ja: '立方体', en: 'Cube' },
  capsule: { ja: 'カプセル', en: 'Capsule' },
  beam: { ja: '角柱', en: 'Beam' },
  roundedCube: { ja: '角丸立方体', en: 'Rounded Cube' },
};

export const MATERIAL_TEXT: Record<string, Entry> = {
  jelly: { ja: 'ゼリー', en: 'JELLY' },
  rubber: { ja: 'ゴム', en: 'RUBBER' },
  foam: { ja: 'フォーム', en: 'FOAM' },
  firmGel: { ja: '硬めのゲル', en: 'FIRM GEL' },
  silicone: { ja: 'シリコーン風', en: 'SILICONE-LIKE' },
};

/** 実験操作ボタンの表示名（実験定義の action id から） */
export function actionLabel(lang: Lang, id: string, experiment: string): string {
  const table: Record<string, Entry> = {
    press: { ja: '圧縮する', en: 'PRESS' },
    release: { ja: '解放する', en: 'RELEASE' },
    start: experiment === 'stretch' ? { ja: '引く', en: 'STRETCH' } : experiment === 'twist' ? { ja: 'ねじる', en: 'TWIST' } : { ja: '復元開始', en: 'START' },
    return: { ja: '戻す', en: 'RETURN' },
    reverse: { ja: '逆回転', en: 'REVERSE' },
    drop: { ja: '再落下', en: 'DROP AGAIN' },
  };
  return table[id]?.[lang] ?? id;
}

// ---------------------------------------------------------------- 動的文字列の変換

/** 完全一致の英→日 */
const EXACT_EN_JA: Record<string, string> = {
  OPEN: '開放', PRESSING: '圧縮中', HOLDING: '保持', RELEASING: '解放中', HELD: '固定', ACTIVE: '動作中', RETURNING: '戻り中', RELEASED: '解放済み', READY: '準備完了',
  'Plate gap': 'プレート間隔', 'Compression (plate)': '圧縮率（プレート）', Target: '目標', 'Clamp travel (each)': '固定具の移動量（片側）', 'Nominal stretch': '公称伸び率',
  'Twist angle': 'ねじれ角', Direction: '回転方向', 'Pinned vertices': '固定頂点数', 'Initial squash (Y)': '初期の潰れ（Y）', 'Drop height (center)': '落下高さ（中心）',
  Bodies: '個数', Materials: '材質', 'mixed presets': '混在', shared: '共通',
  'WebGPU adapter / device': 'WebGPU アダプター／デバイス', 'Three.js WebGPURenderer': 'Three.js 描画エンジン', 'NeDO weights (.nedw, SHA-256)': 'NeDO 学習済み重み（SHA-256 検証）',
  'NeDO World + WGSL pipelines': 'NeDO ワールドとシェーダー', 'Tet mesh + scene': '四面体メッシュとシーン',
  'Frame time (render loop)': 'フレーム時間（描画ループ）', 'WebGPU backend': 'WebGPU 描画', 'WebGL2 backend': 'WebGL2 描画',
};

/** 日本語で生成される Lab メッセージの日→英（正規表現） */
const JA_EN_RULES: Array<[RegExp, string]> = [
  [/^(\w+): 非有限値（NaN\/Inf）を検出したためシミュレーションを停止しました。リセットしてください。$/, '$1: non-finite values (NaN/Inf) detected; the simulation was stopped. Please reset.'],
  [/^(\w+): 四面体の (\d+)% が反転したため停止しました（大変形による破綻）。$/, '$1: stopped because $2% of tets inverted (breakdown under large deformation).'],
  [/^(\w+): 反転四面体 (\d+) \/ (\d+)（体積比の値は反転を含む）$/, '$1: inverted tets $2 / $3 (the volume ratio includes inverted tets)'],
  [/^NeDO が NaN を検出しました（nanDetected イベント）。$/, 'NeDO detected NaN (nanDetected event).'],
  [/^WebGPU エラー: /, 'WebGPU error: '],
  [/^navigator\.gpu が存在しません（このブラウザ／設定では WebGPU が無効です）。$/, 'navigator.gpu does not exist (WebGPU is disabled in this browser or setting).'],
  [/^WebGPU アダプターを取得できませんでした（GPU が無効化・ブロックリスト入り、またはヘッドレス環境の可能性）。$/, 'Could not get a WebGPU adapter (the GPU may be disabled, blocklisted, or headless).'],
  [/^XPBD CPU モード（NeDO は無効）$/, 'XPBD CPU mode (NeDO disabled)'],
  [/^XPBD CPU モードでは不要$/, 'Not needed in XPBD CPU mode'],
  [/^XPBD \(CPU\) のみ$/, 'XPBD (CPU) only'],
  [/WebGPU backend（GPUDevice を NeDO と共有）/, 'WebGPU backend (GPUDevice shared with NeDO)'],
];

/** 英語で生成される局面・読み値の英→日（正規表現） */
const EN_JA_RULES: Array<[RegExp, string]> = [
  [/^COURSE STAIRS$/, 'コース: 階段'], [/^COURSE PEGS$/, 'コース: ペグ'], [/^COURSE RAMP$/, 'コース: 斜面'],
  [/^DROP h=([\d.]+) m$/, '落下 h=$1 m'],
  [/^SQUASHED (\d+)%$/, '潰れ $1%'],
  [/^(\d+) BODIES$/, '$1 個'],
  [/^Volume ratio · (\w+)$/, '体積比 · $1'], [/^Height ratio · (\w+)$/, '高さ比 · $1'], [/^Max strain ‖E‖ · (\w+)$/, '最大ひずみ · $1'],
  [/^CPU encode\/compute per frame · (\w+)$/, 'CPU 処理時間 / フレーム · $1'],
  [/^GPU device lost/, 'GPU デバイス喪失'],
];

export function tr(lang: Lang, s: string): string {
  if (!s) return s;
  if (lang === 'ja') {
    if (EXACT_EN_JA[s]) return EXACT_EN_JA[s]!;
    for (const [re, rep] of EN_JA_RULES) if (re.test(s)) return s.replace(re, rep);
    return s;
  }
  for (const [re, rep] of JA_EN_RULES) if (re.test(s)) return s.replace(re, rep);
  return s;
}
