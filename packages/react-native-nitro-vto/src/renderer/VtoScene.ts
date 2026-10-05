import * as THREE from "three/webgpu";
import { texture as textureNode, uv, vec2 } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { FacePose, FaceTopology } from "./types";

// Placement / occlusion constants, from ios/OcclusionConstants.h.
const DEFAULT_FORWARD_OFFSET = 0.005; // m along face +Z
const FACE_MESH_X_SHRINK = 0.975;
const EAR_MARGIN = 1.7;
const HEIGHT_MARGIN = 1.1;
const MIN_HALF_WIDTH = 0.07;
const BACK_PLANE_Z_OFFSET = 0.03;
const TEMPLE_TIP_SCALE = 0.6;
const TEMPLE_OUTWARD_YAW = (2 * Math.PI) / 180;
const TEMPLE_DOWN_PITCH = (1.5 * Math.PI) / 180;

// Boundary loops of a face mesh, minus the outer outline: the eye and mouth
// holes (ADR 0007). Each gets a fan around an extra centroid vertex so glasses
// behind the face don't leak through them.
function findHoleLoops(triangles: ArrayLike<number>): number[][] {
  const edgeCount = new Map<number, number>();
  const key = (a: number, b: number) => (a < b ? a * 65536 + b : b * 65536 + a);
  for (let i = 0; i < triangles.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const e = key(triangles[i + k]!, triangles[i + ((k + 1) % 3)]!);
      edgeCount.set(e, (edgeCount.get(e) ?? 0) + 1);
    }
  }
  const next = new Map<number, number>();
  for (let i = 0; i < triangles.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = triangles[i + k]!;
      const b = triangles[i + ((k + 1) % 3)]!;
      if (edgeCount.get(key(a, b)) === 1) next.set(a, b);
    }
  }
  const seen = new Set<number>();
  const loops: number[][] = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop: number[] = [];
    let v: number | undefined = start;
    while (v !== undefined && !seen.has(v)) {
      seen.add(v);
      loop.push(v);
      v = next.get(v);
    }
    if (loop.length >= 3) loops.push(loop);
  }
  loops.sort((a, b) => b.length - a.length);
  return loops.slice(1);
}

interface Temple {
  hinge: THREE.Object3D;
  rest: THREE.Matrix4; // hinge local rest matrix
  restRoot: THREE.Matrix4; // hinge matrix relative to glasses root, at rest
  pivot: THREE.Vector3; // hinge position, root space
  tip: THREE.Vector3; // rear-most temple point, root space
  side: 1 | -1; // +1 = subject left (+x)
}

export interface VtoSceneOptions {
  width: number;
  height: number;
  focal: number; // px
  debugOccluder?: boolean;
}

// The try-on scene, shared by every platform and tracking backend: camera
// background, glasses (GLB, ADR 0006 node names), depth-only face occluder
// with closed holes + back plane (ADR 0007), refractive lenses (ADR 0009).
export class VtoScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera();
  private face = new THREE.Group();
  private glassesAnchor = new THREE.Group();
  private glasses: THREE.Object3D | null = null;
  private temples: Temple[] = [];
  private occluder: THREE.Mesh | null = null;
  private topology: (FaceTopology & { holes: number[][] }) | null = null;
  private backPlane: THREE.Mesh;
  private occluderMaterial: THREE.MeshBasicMaterial;
  private lensVerticalOffset = 0;
  private glassesVisible = true;
  forwardOffset = DEFAULT_FORWARD_OFFSET;
  faceVisible = false;

  constructor(private renderer: THREE.WebGPURenderer, opts: VtoSceneOptions) {
    // WebGPURenderer applies tone mapping in its output pass over the whole
    // frame (material.toneMapped is ignored), which would also tone map the
    // camera feed. Keep the feed faithful: no global tone mapping.
    renderer.toneMapping = THREE.NoToneMapping;
    this.setCamera(opts.width, opts.height, opts.focal);
    this.scene.add(this.camera);

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.9;
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(0.3, 1, 1);
    this.scene.add(key);

    this.face.matrixAutoUpdate = false;
    this.face.visible = false;
    this.scene.add(this.face);

    this.occluderMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.setDebugOccluder(!!opts.debugOccluder);
    this.backPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.occluderMaterial);
    this.backPlane.renderOrder = 1;
    this.face.add(this.backPlane);
    this.face.add(this.glassesAnchor);
  }

  // Face mesh topology of the tracking backend (ARKit, ARCore / MediaPipe).
  setFaceTopology(topology: FaceTopology) {
    this.occluder?.removeFromParent();
    this.occluder?.geometry.dispose();
    const holes = findHoleLoops(topology.triangles);
    const n = topology.vertexCount;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array((n + holes.length) * 3), 3));
    const index: number[] = Array.from(topology.triangles);
    holes.forEach((loop, h) => {
      for (let i = 0; i < loop.length; i++) index.push(loop[i]!, loop[(i + 1) % loop.length]!, n + h);
    });
    geometry.setIndex(index);
    this.occluder = new THREE.Mesh(geometry, this.occluderMaterial);
    this.occluder.renderOrder = 1;
    this.occluder.frustumCulled = false;
    this.occluder.scale.set(FACE_MESH_X_SHRINK, 1, 1);
    this.face.add(this.occluder);
    this.topology = { ...topology, holes };
  }

  setDebugOccluder(debug: boolean) {
    const m = this.occluderMaterial;
    m.colorWrite = debug;
    m.wireframe = debug;
    m.color.set(0x00ff88);
    m.needsUpdate = true;
  }

  setGlassesVisible(visible: boolean) {
    this.glassesVisible = visible;
    this.glassesAnchor.visible = visible;
  }

  setCamera(width: number, height: number, focal: number) {
    this.camera.fov = (2 * Math.atan(height / 2 / focal) * 180) / Math.PI;
    this.camera.aspect = width / height;
    this.camera.near = 0.01;
    this.camera.far = 10;
    this.camera.updateProjectionMatrix();
    this.fitBackground();
  }

  // Replaces the projection (e.g. ARKit / ARCore's), given in GL clip space.
  setProjectionGL(projection: THREE.Matrix4) {
    this.camera.projectionMatrix.multiplyMatrices(GL_TO_WEBGPU, projection);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }

  // The camera image is drawn on a camera-attached quad rather than as
  // scene.background so it can opt out of tone mapping (it is already
  // display-referred) while still being visible to the lens transmission pass.
  private backgroundQuad: THREE.Mesh | null = null;
  // `srgbEncodedStorage`: the texture holds sRGB-encoded bytes in a non-sRGB
  // format with a top-left origin (a GPUTexture rendered by the platform layer
  // and wrapped as THREE.ExternalTexture), which three won't decode by itself.
  setBackground(texture: THREE.Texture | null, { srgbEncodedStorage = false } = {}) {
    if (texture && srgbEncodedStorage) {
      this.backgroundQuad?.removeFromParent();
      const material = new THREE.MeshBasicNodeMaterial({ depthWrite: false, depthTest: false });
      const flipped = vec2(uv().x, uv().y.oneMinus());
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      material.colorNode = textureNode(texture, flipped).colorSpaceToWorking(THREE.SRGBColorSpace) as any;
      this.backgroundQuad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
      this.backgroundQuad.renderOrder = -1;
      this.backgroundQuad.frustumCulled = false;
      this.camera.add(this.backgroundQuad);
      this.fitBackground();
      return;
    }
    if (!this.backgroundQuad) {
      const material = new THREE.MeshBasicMaterial({ toneMapped: false, depthWrite: false, depthTest: false });
      this.backgroundQuad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
      this.backgroundQuad.renderOrder = -1;
      this.backgroundQuad.frustumCulled = false;
      this.camera.add(this.backgroundQuad);
      this.fitBackground();
    }
    const material = this.backgroundQuad.material as THREE.MeshBasicMaterial;
    material.map = texture;
    material.needsUpdate = true;
    this.backgroundQuad.visible = !!texture;
  }

  private fitBackground() {
    if (!this.backgroundQuad) return;
    const d = this.camera.far * 0.9;
    const h = 2 * d * Math.tan((this.camera.fov * Math.PI) / 360);
    this.backgroundQuad.position.set(0, 0, -d);
    this.backgroundQuad.scale.set(h * this.camera.aspect, h, 1);
  }

  // `configureLoader` lets a platform register GLTFLoader plugins (e.g. image
  // decoding on React Native, where Blob URLs / <img> don't exist).
  async loadGlasses(data: ArrayBuffer, configureLoader?: (loader: GLTFLoader) => void) {
    const loader = new GLTFLoader();
    configureLoader?.(loader);
    const gltf = await loader.parseAsync(data, "");
    if (this.glasses) this.glassesAnchor.remove(this.glasses);
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    // Models are authored in metres; guard against centimetre exports.
    const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
    if (size.x > 1) root.scale.setScalar(0.01);
    root.updateMatrixWorld(true);

    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.renderOrder = 4;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        // Thin single-sided lenses must render from both sides.
        mat.side = THREE.DoubleSide;
      }
    });

    // Lens centre (not the model origin) sits on the bridge.
    const rootInv = root.matrixWorld.clone().invert();
    const centers: number[] = [];
    for (const name of ["LensL_geometry", "LensR_geometry"]) {
      const lens = root.getObjectByName(name);
      if (!lens) continue;
      const box = new THREE.Box3().setFromObject(lens).applyMatrix4(rootInv);
      centers.push(box.getCenter(new THREE.Vector3()).y * root.scale.y);
    }
    this.lensVerticalOffset = centers.length ? centers.reduce((a, b) => a + b) / centers.length : 0;

    this.temples = [];
    for (const [hingeName, templeName, side] of [
      ["HingeL_temple", "TempleL_geometry", 1],
      ["HingeR_temple", "TempleR_geometry", -1],
    ] as const) {
      const hinge = root.getObjectByName(hingeName);
      const temple = root.getObjectByName(templeName);
      if (!hinge || !temple) {
        this.temples = [];
        break;
      }
      const restRoot = rootInv.clone().multiply(hinge.matrixWorld);
      const pivot = new THREE.Vector3().setFromMatrixPosition(restRoot);
      const box = new THREE.Box3().setFromObject(temple).applyMatrix4(rootInv);
      const tip = new THREE.Vector3(side > 0 ? box.max.x : box.min.x, 0, box.min.z);
      this.temples.push({ hinge, rest: hinge.matrix.clone(), restRoot, pivot, tip, side });
    }
    // Left/right labels may be swapped relative to +x in some exports.
    for (const t of this.temples) t.side = t.pivot.x >= 0 ? 1 : -1;

    this.glasses = root;
    this.glassesAnchor.add(root);
    this.glassesAnchor.visible = this.glassesVisible;
  }

  // Swings the temples so their tips land at the ear half-width.
  private articulateTemples(earHalfWidth: number) {
    if (this.temples.length !== 2 || !this.glasses) return;
    const s = this.glasses.scale.x;
    const targetX = earHalfWidth * TEMPLE_TIP_SCALE;
    // Mirror-averaged lever (root-local XZ, scaled to metres).
    let pivotX = 0;
    let lever = 0;
    let beta = 0;
    for (const t of this.temples) {
      const dx = (t.tip.x - t.pivot.x) * t.side;
      const dz = t.tip.z - t.pivot.z;
      pivotX += Math.abs(t.pivot.x) * s;
      lever += Math.hypot(dx, dz) * s;
      beta += Math.atan2(dx, -dz);
    }
    pivotX /= 2;
    lever /= 2;
    beta /= 2;
    const c = Math.max(-1, Math.min(1, (targetX - pivotX) / lever));
    // Current tip x-offset = lever*sin(beta); target = lever*sin(beta+phi).
    const phi = Math.asin(c) - beta;
    for (const t of this.temples) {
      // RotY(a) moves a +x temple tip inward for a > 0, so swing by -side.
      const yaw = -(phi + TEMPLE_OUTWARD_YAW) * t.side;
      const M = new THREE.Matrix4()
        .makeTranslation(t.pivot.x, t.pivot.y, t.pivot.z)
        .multiply(new THREE.Matrix4().makeRotationY(yaw))
        .multiply(new THREE.Matrix4().makeRotationX(-TEMPLE_DOWN_PITCH))
        .multiply(new THREE.Matrix4().makeTranslation(-t.pivot.x, -t.pivot.y, -t.pivot.z));
      // newLocal = rest * inv(restRoot) * M * restRoot
      const local = t.rest.clone().multiply(t.restRoot.clone().invert()).multiply(M).multiply(t.restRoot);
      local.decompose(t.hinge.position, t.hinge.quaternion, t.hinge.scale);
    }
  }

  update(pose: FacePose | null) {
    const topo = this.topology;
    const visible = !!pose && !!topo && !!this.occluder;
    this.faceVisible = visible;
    this.face.visible = visible;
    if (!visible) return;
    this.face.matrix.fromArray(pose.matrix);
    this.face.matrixWorldNeedsUpdate = true;

    const n = topo.vertexCount;
    const pos = this.occluder!.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    arr.set(pose.vertices.subarray(0, n * 3));
    let minZ = Infinity;
    let halfW = 0;
    let halfH = 0;
    for (let i = 0; i < n; i++) {
      halfW = Math.max(halfW, Math.abs(arr[i * 3]!));
      halfH = Math.max(halfH, Math.abs(arr[i * 3 + 1]!));
      minZ = Math.min(minZ, arr[i * 3 + 2]!);
    }
    topo.holes.forEach((loop, h) => {
      let x = 0;
      let y = 0;
      let z = 0;
      for (const v of loop) {
        x += arr[v * 3]!;
        y += arr[v * 3 + 1]!;
        z += arr[v * 3 + 2]!;
      }
      const c = (n + h) * 3;
      arr[c] = x / loop.length;
      arr[c + 1] = y / loop.length;
      arr[c + 2] = z / loop.length;
    });
    pos.needsUpdate = true;

    const earHalfWidth = halfW * EAR_MARGIN;
    this.backPlane.scale.set(2 * Math.max(earHalfWidth, MIN_HALF_WIDTH), 2 * halfH * HEIGHT_MARGIN, 1);
    this.backPlane.position.set(0, 0, minZ - BACK_PLANE_Z_OFFSET);

    // Nose bridge: Y/Z from the backend's bridge vertices, X on the face's
    // symmetry axis (ADR 0016).
    const [a, b] = topo.bridgeVertices;
    const by = (arr[a * 3 + 1]! + arr[b * 3 + 1]!) / 2;
    const bz = (arr[a * 3 + 2]! + arr[b * 3 + 2]!) / 2;
    this.glassesAnchor.position.set(0, by - this.lensVerticalOffset, bz + this.forwardOffset);
    this.articulateTemples(earHalfWidth);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

// GL clip depth [-1, 1] -> WebGPU [0, 1].
const GL_TO_WEBGPU = new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
