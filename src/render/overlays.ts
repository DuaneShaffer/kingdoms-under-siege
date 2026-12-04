import * as THREE from 'three';
import * as C from './palette';

const CAPACITY = 192;
const BAR_HEIGHT = 0.085;
const BACK = new THREE.Color(0x141a2c);
const CHIP = new THREE.Color(0xfff4dc);
const HEALTHY = new THREE.Color(0x9ee37d);
const WOUNDED = new THREE.Color(0xf2c14e);
const CRITICAL = new THREE.Color(0xe0574a);
const FROST = new THREE.Color(C.FROST_GLOW);

const FRAMES = [
  { minArmor: 3, pad: 0.045, color: new THREE.Color(0xb8c2cf) },
  { minArmor: 1, pad: 0.03, color: new THREE.Color(0x7d8694) },
  { minArmor: -Infinity, pad: 0.03, color: new THREE.Color(0x0b0f1c) },
];

const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const scale = new THREE.Vector3();
const color = new THREE.Color();
const ringRotation = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, renderOrder: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  mesh.count = 0;
  return mesh;
}

function barMaterial(opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
}

export class EnemyOverlays {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly barGeometry = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  private readonly ringGeometry = new THREE.RingGeometry(0.7, 1, 24).rotateX(-Math.PI / 2);
  private readonly frame: THREE.InstancedMesh;
  private readonly back: THREE.InstancedMesh;
  private readonly chip: THREE.InstancedMesh;
  private readonly fill: THREE.InstancedMesh;
  private readonly rings: THREE.InstancedMesh;
  private readonly camRight = new THREE.Vector3();
  private readonly camQuaternion = new THREE.Quaternion();
  private bars = 0;
  private frosts = 0;

  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    this.scene = scene;
    this.camera = camera;
    this.frame = instanced(this.barGeometry, barMaterial(0.9), 10);
    this.back = instanced(this.barGeometry, barMaterial(0.85), 11);
    this.chip = instanced(this.barGeometry, barMaterial(0.95), 12);
    this.fill = instanced(this.barGeometry, barMaterial(1), 13);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.rings = instanced(this.ringGeometry, ringMaterial, 2);
    scene.add(this.frame, this.back, this.chip, this.fill, this.rings);
  }

  begin(): void {
    this.bars = 0;
    this.frosts = 0;
    this.camera.matrixWorld.decompose(position, this.camQuaternion, scale);
    this.camRight.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
  }

  bar(anchor: THREE.Vector3, width: number, fraction: number, chip: number, armor: number): void {
    if (this.bars >= CAPACITY) return;
    const i = this.bars++;
    const left = position.copy(anchor).addScaledVector(this.camRight, -width / 2);
    this.write(this.back, i, left, width, BAR_HEIGHT, BACK);
    this.write(this.chip, i, left, width * chip, BAR_HEIGHT, CHIP);
    this.write(this.fill, i, left, width * fraction, BAR_HEIGHT, fraction > 0.5 ? HEALTHY : fraction > 0.25 ? WOUNDED : CRITICAL);
    const frame = FRAMES.find((f) => armor >= f.minArmor)!;
    left.addScaledVector(this.camRight, -frame.pad);
    this.write(this.frame, i, left, width + 2 * frame.pad, BAR_HEIGHT + 2 * frame.pad, frame.color);
  }

  frost(x: number, z: number, radius: number, strength: number, spin: number): void {
    if (this.frosts >= CAPACITY) return;
    const i = this.frosts++;
    matrix.compose(position.set(x, 0.04, z), ringRotation.setFromAxisAngle(UP, spin), scale.set(radius, 1, radius));
    this.rings.setMatrixAt(i, matrix);
    this.rings.setColorAt(i, color.copy(FROST).multiplyScalar(0.35 + 0.5 * strength));
  }

  end(): void {
    for (const mesh of [this.frame, this.back, this.chip, this.fill]) this.commit(mesh, this.bars);
    this.commit(this.rings, this.frosts);
  }

  dispose(): void {
    for (const mesh of [this.frame, this.back, this.chip, this.fill, this.rings]) {
      this.scene.remove(mesh);
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    this.barGeometry.dispose();
    this.ringGeometry.dispose();
  }

  private write(mesh: THREE.InstancedMesh, i: number, at: THREE.Vector3, width: number, height: number, tint: THREE.Color): void {
    matrix.compose(at, this.camQuaternion, scale.set(Math.max(width, 1e-4), height, 1));
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, tint);
  }

  private commit(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }
}
