// ポインターによる GRAB 操作。
// - 変形後の形状に対応するCPUピッキングメッシュ（非同期読み戻し）でレイキャスト
// - 当たった三角形の最近傍頂点を掴み、カメラに平行なドラッグ平面上でターゲットを更新
// - pointerup / pointercancel / blur / Esc / 実験切替で必ず拘束を解除
import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Vec3 } from '../physics/core/types.ts';

export interface PickTarget {
  laneIndex: number;
  bodyIndex: number;
  pickMesh: THREE.Mesh;
  /** レーンのワールド変換（X方向オフセット） */
  laneGroup: THREE.Object3D;
}

export interface GrabEvent {
  laneIndex: number;
  bodyIndex: number;
  vertex: number;
  /** レーンローカル座標のターゲット */
  localTarget: Vec3;
}

export interface PointerGrabCallbacks {
  getTargets(): PickTarget[];
  isPullMode(): boolean;
  canGrab(): boolean;
  onBegin(e: GrabEvent): void;
  onMove(localTarget: Vec3, laneIndex: number): void;
  onEnd(): void;
}

export class PointerGrab {
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private plane = new THREE.Plane();
  private active: { pointerId: number; laneIndex: number; laneGroup: THREE.Object3D } | null = null;
  private tmp = new THREE.Vector3();
  /** 掴み中のワールド座標ターゲット（表示用） */
  readonly worldTarget = new THREE.Vector3();
  grabbing = false;
  private el: HTMLElement;
  private cb: PointerGrabCallbacks;
  private camera: THREE.Camera;
  private controls: OrbitControls;

  constructor(el: HTMLElement, camera: THREE.Camera, controls: OrbitControls, cb: PointerGrabCallbacks) {
    this.el = el;
    this.camera = camera;
    this.controls = controls;
    this.cb = cb;
    // OrbitControls より先に処理するため、親要素でキャプチャフェーズ登録
    el.addEventListener('pointerdown', this.onDown, { capture: true });
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('blur', this.release);
    el.addEventListener('contextmenu', this.onContext);
  }

  private onContext = (e: Event) => e.preventDefault();

  private setNdc(e: PointerEvent): void {
    const r = this.el.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private onDown = (e: PointerEvent) => {
    if (!this.cb.canGrab()) return;
    const isMouse = e.pointerType === 'mouse';
    const wantPull = isMouse ? e.button === 0 && (this.cb.isPullMode() || e.shiftKey) : this.cb.isPullMode() && e.isPrimary;
    if (!wantPull || this.active) return;
    this.setNdc(e);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    let best: { t: PickTarget; hit: THREE.Intersection } | null = null;
    for (const t of this.cb.getTargets()) {
      t.pickMesh.matrixWorld.copy(t.laneGroup.matrixWorld);
      const hits = this.raycaster.intersectObject(t.pickMesh, false);
      const h = hits[0];
      if (h && (!best || h.distance < best.hit.distance)) best = { t, hit: h };
    }
    if (!best || !best.hit.face) return; // 物体に当たらない場合はカメラ操作へ
    e.preventDefault();
    e.stopPropagation();
    this.controls.enabled = false;
    const { t, hit } = best;
    const face = hit.face!;
    const pos = t.pickMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const local = t.laneGroup.worldToLocal(hit.point.clone());
    let vertex = face.a, bestD = Infinity;
    for (const v of [face.a, face.b, face.c]) {
      const d = this.tmp.fromBufferAttribute(pos, v).distanceToSquared(local);
      if (d < bestD) { bestD = d; vertex = v; }
    }
    // カメラに平行なドラッグ平面
    const normal = new THREE.Vector3();
    this.camera.getWorldDirection(normal);
    this.plane.setFromNormalAndCoplanarPoint(normal, hit.point);
    this.active = { pointerId: e.pointerId, laneIndex: t.laneIndex, laneGroup: t.laneGroup };
    this.grabbing = true;
    this.worldTarget.copy(hit.point);
    try { this.el.setPointerCapture?.(e.pointerId); } catch { /* 無視 */ }
    this.cb.onBegin({ laneIndex: t.laneIndex, bodyIndex: t.bodyIndex, vertex, localTarget: [local.x, local.y, local.z] });
  };

  private onMove = (e: PointerEvent) => {
    if (!this.active || e.pointerId !== this.active.pointerId) return;
    this.setNdc(e);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const p = this.raycaster.ray.intersectPlane(this.plane, this.tmp);
    if (!p) return;
    // 床下へ引き込まない
    p.y = Math.max(0.005, p.y);
    this.worldTarget.copy(p);
    const local = this.active.laneGroup.worldToLocal(p.clone());
    this.cb.onMove([local.x, local.y, local.z], this.active.laneIndex);
  };

  private onUp = (e: PointerEvent) => {
    if (!this.active || e.pointerId !== this.active.pointerId) return;
    this.release();
  };

  /** 拘束を必ず解除する（実験切替・Esc・フォーカス喪失からも呼ばれる） */
  release = () => {
    if (!this.active && !this.grabbing) return;
    try { if (this.active) this.el.releasePointerCapture?.(this.active.pointerId); } catch { /* 無視 */ }
    this.active = null;
    this.grabbing = false;
    this.controls.enabled = true;
    this.cb.onEnd();
  };

  dispose(): void {
    this.release();
    this.el.removeEventListener('pointerdown', this.onDown, { capture: true });
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('blur', this.release);
    this.el.removeEventListener('contextmenu', this.onContext);
  }
}
