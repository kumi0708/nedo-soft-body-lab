// 物体ごとの可視化オーバーレイ: ワイヤーフレーム、内部四面体（X-Ray・断面）、
// 変位／ひずみヒートマップ、コライダー近傍診断、ピッキング用CPUメッシュ。
// すべて非同期読み戻し済みの頂点位置（LaneBody.latestPositions）から更新する。
import * as THREE from 'three';
import type { LaneBody } from '../physics/core/lane.ts';
import type { ColliderSpec } from '../physics/core/types.ts';
import { allocPerVertexFields, computeShapeMetrics, createTetDiagnostics, type PerVertexFields, type TetDiagnosticsContext } from '../physics/diagnostics/tetMetrics.ts';
import { colliderSdf } from '../physics/diagnostics/sdf.ts';
import { extractUniqueTetEdges } from '../physics/mesh/topology.ts';
import { heatColor } from './colormap.ts';
import type { VisMode } from '../app/store.ts';

export const STRAIN_SCALE = 0.25; // ひずみ表示の上限（Green-Lagrange, 無次元）
export const DISP_SCALE = 0.03; // 変位表示の上限 (m)
export const CONTACT_THRESHOLD = 0.004; // コライダー近傍とみなす距離 (m)

export interface OverlayOptions {
  mode: VisMode;
  xray: boolean;
  section: boolean;
  sectionCut: number;
  baseColor: THREE.Color;
  colliders: ColliderSpec[];
}

export class BodyOverlay {
  readonly body: LaneBody;
  readonly group = new THREE.Group();
  readonly diag: TetDiagnosticsContext;
  readonly fields: PerVertexFields;
  readonly tetStrain: Float32Array;
  readonly pickMesh: THREE.Mesh;
  readonly edges: Uint32Array;
  private wire: THREE.Mesh;
  private tetLines: THREE.LineSegments;
  private section: THREE.Mesh;
  private contactPts: THREE.Points;
  private lastSeq = -1;
  private lastKey = '';
  contactCount = 0;

  constructor(body: LaneBody, laneColor: number) {
    this.body = body;
    const shape = body.shape;
    this.diag = createTetDiagnostics(shape.restPositions, shape.tetrahedra);
    this.fields = allocPerVertexFields(body.vertexCount);
    this.tetStrain = new Float32Array(body.tetCount);
    this.edges = extractUniqueTetEdges(shape.tetrahedra);

    // ワイヤーフレーム（物理が更新する描画ジオメトリを共有 → GPU直結のまま追従）
    this.wire = new THREE.Mesh(body.mesh.geometry, new THREE.MeshBasicMaterial({ color: laneColor, wireframe: true, transparent: true, opacity: 0.55 }));
    this.wire.frustumCulled = false;

    // 内部四面体の辺
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(body.latestPositions), 3));
    lg.setIndex(new THREE.BufferAttribute(new Uint32Array(this.edges), 1));
    this.tetLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: laneColor, transparent: true, opacity: 0.7 }));
    this.tetLines.frustumCulled = false;

    // 断面: 選択された四面体の面を描画
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(body.tetCount * 12 * 3), 3));
    sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(body.tetCount * 12 * 3), 3));
    this.section = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
    this.section.frustumCulled = false;

    // コライダー近傍の頂点
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(body.vertexCount * 3), 3));
    this.contactPts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xff3b6b, size: 0.012, sizeAttenuation: true }));
    this.contactPts.frustumCulled = false;

    this.group.add(this.wire, this.tetLines, this.section, this.contactPts);

    // ピッキング用（シーンには追加しない）
    const pickG = new THREE.BufferGeometry();
    pickG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(body.latestPositions), 3));
    pickG.setIndex(new THREE.BufferAttribute(shape.surfaceTriangles, 1));
    this.pickMesh = new THREE.Mesh(pickG, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    this.pickMesh.frustumCulled = false;
  }

  /** 読み戻しまたは表示設定が変わった場合のみ更新する */
  update(opts: OverlayOptions, force = false): void {
    const key = `${opts.mode}|${opts.xray}|${opts.section}|${opts.sectionCut.toFixed(3)}|${opts.baseColor.getHex()}`;
    const seqChanged = this.body.readbackSeq !== this.lastSeq;
    if (!force && !seqChanged && key === this.lastKey) return;
    this.lastSeq = this.body.readbackSeq;
    const modeChanged = key !== this.lastKey;
    this.lastKey = key;
    const pos = this.body.latestPositions;

    // ピッキングメッシュ
    const pa = this.pickMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    (pa.array as Float32Array).set(pos);
    pa.needsUpdate = true;
    this.pickMesh.geometry.computeBoundingSphere();
    this.pickMesh.geometry.computeBoundingBox();

    const mode = opts.mode;
    const showTet = mode === 'tet';
    this.wire.visible = mode === 'wireframe';
    this.tetLines.visible = showTet;
    this.section.visible = showTet && opts.section;
    this.contactPts.visible = mode === 'contact';

    const bodyMat = this.body.mesh.material as THREE.MeshPhysicalMaterial;
    const heat = mode === 'strain' || mode === 'displacement';
    if (modeChanged) {
      if (bodyMat.vertexColors !== heat) { bodyMat.vertexColors = heat; bodyMat.needsUpdate = true; }
      bodyMat.color.copy(heat ? new THREE.Color(0xffffff) : opts.baseColor);
      this.body.mesh.visible = !(showTet && opts.section);
      const ghost = (showTet && opts.xray) || mode === 'contact';
      bodyMat.transparent = true;
      bodyMat.opacity = ghost ? 0.14 : mode === 'wireframe' ? 0.35 : (bodyMat.userData.baseOpacity as number | undefined) ?? 0.92;
      bodyMat.depthWrite = !ghost && mode !== 'wireframe';
      bodyMat.needsUpdate = true;
    }

    if (heat) {
      computeShapeMetrics(this.diag, pos, this.fields, this.tetStrain);
      const colors = this.body.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      const arr = colors.array as Float32Array;
      const src = mode === 'strain' ? this.fields.strain : this.fields.displacement;
      const scale = mode === 'strain' ? STRAIN_SCALE : DISP_SCALE;
      for (let i = 0; i < this.body.vertexCount; i++) heatColor(src[i]! / scale, arr, i * 3);
      colors.needsUpdate = true;
    }

    if (showTet) {
      const la = this.tetLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      (la.array as Float32Array).set(pos);
      la.needsUpdate = true;
      if (opts.section) this.updateSection(opts);
      else if (modeChanged) this.tetLines.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(this.edges), 1));
    }

    if (mode === 'contact') this.updateContacts(opts.colliders);
  }

  private updateSection(opts: OverlayOptions): void {
    const pos = this.body.latestPositions;
    const tets = this.body.shape.tetrahedra;
    // 現在の重心とZ方向の範囲から断面位置を決める
    let cz = 0, minZ = Infinity, maxZ = -Infinity;
    const n = this.body.vertexCount;
    for (let i = 0; i < n; i++) { const z = pos[i * 3 + 2]!; cz += z; minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    cz /= n;
    const cut = cz + opts.sectionCut * (maxZ - minZ) * 0.5;
    computeShapeMetrics(this.diag, pos, undefined, this.tetStrain);
    const sp = this.section.geometry.getAttribute('position') as THREE.BufferAttribute;
    const sc = this.section.geometry.getAttribute('color') as THREE.BufferAttribute;
    const P = sp.array as Float32Array, C = sc.array as Float32Array;
    const faces = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]] as const;
    const lineIdx: number[] = [];
    const pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]] as const;
    let w = 0;
    const col = [0, 0, 0];
    for (let t = 0; t < tets.length / 4; t++) {
      const v = [tets[t * 4]!, tets[t * 4 + 1]!, tets[t * 4 + 2]!, tets[t * 4 + 3]!];
      const z = (pos[v[0]! * 3 + 2]! + pos[v[1]! * 3 + 2]! + pos[v[2]! * 3 + 2]! + pos[v[3]! * 3 + 2]!) / 4;
      if (z > cut) continue;
      heatColor(this.tetStrain[t]! / STRAIN_SCALE, col);
      for (const f of faces) {
        for (const k of f) {
          const vi = v[k]!;
          P[w * 3] = pos[vi * 3]!; P[w * 3 + 1] = pos[vi * 3 + 1]!; P[w * 3 + 2] = pos[vi * 3 + 2]!;
          C[w * 3] = col[0]! * 0.85; C[w * 3 + 1] = col[1]! * 0.85; C[w * 3 + 2] = col[2]! * 0.85;
          w++;
        }
      }
      for (const [a, b] of pairs) lineIdx.push(v[a]!, v[b]!);
    }
    sp.needsUpdate = true; sc.needsUpdate = true;
    this.section.geometry.setDrawRange(0, w);
    this.tetLines.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(lineIdx), 1));
  }

  private updateContacts(colliders: ColliderSpec[]): void {
    const pos = this.body.latestPositions;
    const pa = this.contactPts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const P = pa.array as Float32Array;
    let w = 0;
    for (let i = 0; i < this.body.vertexCount; i++) {
      const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!;
      let near = false;
      for (const c of colliders) if (colliderSdf(c, x, y, z) < CONTACT_THRESHOLD) { near = true; break; }
      if (near) { P[w * 3] = x; P[w * 3 + 1] = y; P[w * 3 + 2] = z; w++; }
    }
    pa.needsUpdate = true;
    this.contactPts.geometry.setDrawRange(0, w);
    this.contactCount = w;
  }

  dispose(): void {
    (this.wire.material as THREE.Material).dispose();
    this.tetLines.geometry.dispose(); (this.tetLines.material as THREE.Material).dispose();
    this.section.geometry.dispose(); (this.section.material as THREE.Material).dispose();
    this.contactPts.geometry.dispose(); (this.contactPts.material as THREE.Material).dispose();
    this.pickMesh.geometry.dispose(); (this.pickMesh.material as THREE.Material).dispose();
  }
}
