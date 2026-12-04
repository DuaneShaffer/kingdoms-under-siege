import * as THREE from 'three';
import type { TowerKind } from '../data/types';
import { createTowerModel, disposeMaterials } from './models';
import * as C from './palette';

type AreaStyle = 'plain' | 'ability';

const RETICLE_SPIN = 0.5;
const TICK_LENGTH = 0.35;

export class PlacementGhost {
  private readonly root = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private kind: TowerKind | null = null;
  private readonly rangeFill: THREE.Mesh;
  private readonly rangeFillMaterial: THREE.MeshBasicMaterial;
  private readonly reticle = new THREE.Group();
  private readonly rangeEdge: THREE.Mesh;
  private readonly rangeEdgeMaterial: THREE.MeshBasicMaterial;
  private readonly ticks: THREE.Mesh[];
  private readonly footprint: THREE.Mesh;
  private readonly footprintMaterial: THREE.MeshBasicMaterial;
  private readonly modelMaterials: THREE.MeshStandardMaterial[] = [];

  constructor(scene: THREE.Scene) {
    this.rangeFillMaterial = new THREE.MeshBasicMaterial({ color: C.VALID, transparent: true, opacity: 0.2, depthWrite: false });
    this.rangeFill = new THREE.Mesh(new THREE.CircleGeometry(1, 64), this.rangeFillMaterial);
    this.rangeEdgeMaterial = new THREE.MeshBasicMaterial({ color: C.VALID, transparent: true, opacity: 0.95, depthWrite: false });
    this.rangeEdge = new THREE.Mesh(new THREE.RingGeometry(0.975, 1, 96), this.rangeEdgeMaterial);
    const tickGeometry = new THREE.PlaneGeometry(0.04, TICK_LENGTH);
    this.ticks = [0, 1, 2, 3].map((i) => {
      const tick = new THREE.Mesh(tickGeometry, this.rangeEdgeMaterial);
      tick.rotation.z = (i * Math.PI) / 2;
      return tick;
    });
    this.footprintMaterial = new THREE.MeshBasicMaterial({ color: C.VALID, transparent: true, opacity: 0.55, depthWrite: false });
    this.footprint = new THREE.Mesh(new THREE.CircleGeometry(0.48, 32), this.footprintMaterial);
    for (const m of [this.rangeFill, this.footprint]) m.rotation.x = -Math.PI / 2;
    this.reticle.rotation.x = -Math.PI / 2;
    this.reticle.add(this.rangeEdge, ...this.ticks);
    this.rangeFill.position.y = 0.035;
    this.reticle.position.y = 0.04;
    this.footprint.position.y = 0.045;
    this.root.add(this.rangeFill, this.reticle, this.footprint);
    this.root.visible = false;
    scene.add(this.root);
  }

  show(kind: TowerKind, x: number, z: number, valid: boolean, range: number): void {
    if (kind !== this.kind) this.setKind(kind);
    this.setStyle('plain', range);
    this.root.visible = true;
    this.root.position.set(x, 0, z);
    const color = valid ? C.VALID : C.INVALID;
    this.rangeFillMaterial.color.setHex(color);
    this.rangeEdgeMaterial.color.setHex(color);
    this.footprintMaterial.color.setHex(color);
    for (const m of this.modelMaterials) m.opacity = valid ? 0.75 : 0.4;
  }

  showArea(x: number, z: number, radius: number, color: number, style: AreaStyle = 'plain'): void {
    this.kind = null;
    if (this.model) this.model.visible = false;
    this.footprint.visible = false;
    this.root.visible = true;
    this.root.position.set(x, 0, z);
    this.setStyle(style, radius);
    this.rangeFillMaterial.color.setHex(color);
    this.rangeEdgeMaterial.color.setHex(color);
  }

  hide(): void {
    this.root.visible = false;
  }

  private setStyle(style: AreaStyle, radius: number): void {
    const ability = style === 'ability';
    this.rangeFill.scale.setScalar(radius);
    this.rangeEdge.scale.setScalar(radius);
    this.rangeFillMaterial.opacity = ability ? 0.16 : 0.2;
    this.rangeEdgeMaterial.opacity = ability ? 0.9 : 0.95;
    this.reticle.rotation.z = ability ? (performance.now() / 1000) * RETICLE_SPIN : 0;
    const gap = radius * 0.12 + TICK_LENGTH / 2;
    this.ticks.forEach((tick, i) => {
      tick.visible = ability;
      const a = (i * Math.PI) / 2;
      tick.position.set(Math.sin(a) * gap, Math.cos(a) * gap, 0);
    });
  }

  private setKind(kind: TowerKind): void {
    if (this.model) {
      this.root.remove(this.model);
      disposeMaterials(this.model);
    }
    this.kind = kind;
    this.modelMaterials.length = 0;
    const model = createTowerModel(kind, null, 0).root;
    model.traverse((o) => {
      if (o.name === 'glow') o.visible = false;
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        const m = o.material as THREE.MeshStandardMaterial;
        m.transparent = true;
        m.depthWrite = false;
        this.modelMaterials.push(m);
      }
    });
    this.model = model;
    this.footprint.visible = true;
    this.root.add(model);
  }
}
