// Three.js WebGPURenderer によるシーン構築（床・照明・カメラ・コライダー表示）。
// GPUDevice は Three.js が所有し、NeDO World はそれを共有する（world.dispose() はデバイスを破棄しない）。
import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { ColliderSpec } from '../physics/core/types.ts';

export const NEDO_COLOR = 0x51e593; // 緑 = NeDO（主系統・正常）
export const XPBD_COLOR = 0x69c3e6; // 青 = XPBD（比較系列）

export interface LabSceneOptions {
  forceWebGL: boolean;
}

export class LabScene {
  readonly renderer: WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly container: HTMLElement;
  readonly isWebGPU: boolean;
  private keyLight: THREE.DirectionalLight;
  private resizeObs: ResizeObserver;
  readonly laneRoot = new THREE.Group();

  private constructor(container: HTMLElement, renderer: WebGPURenderer, isWebGPU: boolean) {
    this.container = container;
    this.renderer = renderer;
    this.isWebGPU = isWebGPU;
    this.scene.background = new THREE.Color(0x030504);
    this.scene.fog = new THREE.Fog(0x030504, 3.5, 9);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.01, 50);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 0.25;
    this.controls.maxDistance = 6;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.resetCamera(false);

    // 照明
    this.scene.add(new THREE.HemisphereLight(0xe8efe6, 0x050805, 0.9));
    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    this.keyLight.position.set(0.9, 2.2, 1.2);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    const sc = this.keyLight.shadow.camera;
    sc.left = -1.4; sc.right = 1.4; sc.top = 1.4; sc.bottom = -1.4; sc.near = 0.5; sc.far = 5;
    this.keyLight.shadow.bias = -0.0004;
    this.scene.add(this.keyLight);
    const rim = new THREE.DirectionalLight(0xffc488, 0.45);
    rim.position.set(-1.5, 0.8, -1.4);
    this.scene.add(rim);

    // 床（y = 0）
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: 0x080c09, roughness: 0.85, metalness: 0.1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const grid = new THREE.GridHelper(4, 40, 0x2f6a43, 0x12301d);
    grid.position.y = 0.0005;
    this.scene.add(grid);
    const axes = new THREE.AxesHelper(0.1);
    axes.position.set(-0.9, 0.001, 0.55);
    this.scene.add(axes);

    this.scene.add(this.laneRoot);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
  }

  static async create(container: HTMLElement, opts: LabSceneOptions): Promise<LabScene> {
    const renderer = new WebGPURenderer({ antialias: true, forceWebGL: opts.forceWebGL });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    await renderer.init();
    const backend = renderer.backend as unknown as { isWebGPUBackend?: boolean };
    const isWebGPU = Boolean(backend.isWebGPUBackend);
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.classList.add('viewport-canvas');
    container.appendChild(renderer.domElement);
    return new LabScene(container, renderer, isWebGPU);
  }

  resetCamera(animate = true): void {
    void animate;
    this.camera.position.set(0.62, 0.52, 0.95);
    this.controls.target.set(0, 0.16, 0);
    this.controls.update();
  }

  /** レーン幅に応じてカメラを引く */
  frameLanes(spacing: number, laneCount: number): void {
    const width = laneCount > 1 ? spacing * 2 : spacing;
    const dist = Math.max(1.1, width * 1.25);
    const dir = new THREE.Vector3(0.5, 0.42, 0.78).normalize();
    this.controls.target.set(0, 0.16, 0);
    this.camera.position.copy(this.controls.target).addScaledVector(dir, dist);
    this.controls.update();
  }

  setShadows(on: boolean): void {
    this.renderer.shadowMap.enabled = on;
    this.keyLight.castShadow = on;
  }

  resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.resizeObs.disconnect();
    this.controls.dispose();
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

const colliderMat = () => new THREE.MeshStandardMaterial({ color: 0x3a403a, metalness: 0.4, roughness: 0.5 });

/** 静的コライダーの表示用メッシュ（平面は床で表現済みのため省略） */
export function createColliderVisual(spec: ColliderSpec): THREE.Object3D | null {
  let mesh: THREE.Mesh | null = null;
  switch (spec.type) {
    case 'plane': return null;
    case 'box': {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(spec.halfExtents[0] * 2, spec.halfExtents[1] * 2, spec.halfExtents[2] * 2), colliderMat());
      mesh.position.set(...spec.center);
      if (spec.rotation) mesh.quaternion.set(...spec.rotation);
      break;
    }
    case 'sphere': {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(spec.radius, 32, 16), colliderMat());
      mesh.position.set(...spec.center);
      break;
    }
    case 'capsule': {
      const a = new THREE.Vector3(...spec.a), b = new THREE.Vector3(...spec.b);
      const len = a.distanceTo(b);
      mesh = new THREE.Mesh(new THREE.CapsuleGeometry(spec.radius, len, 6, 16), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 }));
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      break;
    }
  }
  if (mesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
  return mesh;
}

export function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose();
  });
}
