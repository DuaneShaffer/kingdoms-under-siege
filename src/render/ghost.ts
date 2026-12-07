import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TowerKind } from '../data/types';
import { NO_DRIFT } from '../sim/game';
import type { Vec2 } from '../sim/math';
import type { Route } from '../sim/route';
import { createTowerModel, disposeMaterials, type TowerLivery } from './models';
import * as C from './palette';

type AreaStyle = 'plain' | 'ability';

const RETICLE_SPIN = 0.5;
const TICK_LENGTH = 0.35;
const SURVEY_STEP = 0.1;
const SURVEY_LIFT = 0.06;
const SHARED_ROAD_DISTANCE = 0.3;
const DASHES = 24;
export const DASHED_OPACITY = 0.35;

export interface Survey {
  routes: readonly Route[];
  roadWidth: number;
}

export class PlacementGhost {
  private readonly root = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private kind: TowerKind | null = null;
  private livery: TowerLivery | null = null;
  private readonly rangeFill: THREE.Mesh;
  private readonly rangeFillMaterial: THREE.MeshBasicMaterial;
  private readonly reticle = new THREE.Group();
  private readonly rangeEdge: THREE.Mesh;
  private readonly rangeEdgeMaterial: THREE.MeshBasicMaterial;
  private readonly fullEdge: THREE.Mesh;
  private readonly fullEdgeMaterial: THREE.MeshBasicMaterial;
  private readonly ticks: THREE.Mesh[];
  private readonly footprint: THREE.Mesh;
  private readonly footprintMaterial: THREE.MeshBasicMaterial;
  private readonly modelMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly surveyMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private surveyKey = '';
  private surveyed = 0;

  constructor(scene: THREE.Scene) {
    this.surveyMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: C.OR, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }),
    );
    this.surveyMesh.renderOrder = 1;
    this.surveyMesh.visible = false;
    scene.add(this.surveyMesh);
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
    this.fullEdgeMaterial = new THREE.MeshBasicMaterial({ color: C.VALID, transparent: true, opacity: DASHED_OPACITY, depthWrite: false });
    this.fullEdge = new THREE.Mesh(dashedRing(0.975, 1), this.fullEdgeMaterial);
    this.fullEdge.rotation.x = -Math.PI / 2;
    this.fullEdge.position.y = 0.04;
    this.fullEdge.visible = false;
    this.footprintMaterial = new THREE.MeshBasicMaterial({ color: C.VALID, transparent: true, opacity: 0.55, depthWrite: false });
    this.footprint = new THREE.Mesh(new THREE.CircleGeometry(0.48, 32), this.footprintMaterial);
    for (const m of [this.rangeFill, this.footprint]) m.rotation.x = -Math.PI / 2;
    this.reticle.rotation.x = -Math.PI / 2;
    this.reticle.add(this.rangeEdge, ...this.ticks);
    this.rangeFill.position.y = 0.035;
    this.reticle.position.y = 0.04;
    this.footprint.position.y = 0.045;
    this.root.add(this.rangeFill, this.reticle, this.fullEdge, this.footprint);
    this.root.visible = false;
    scene.add(this.root);
  }

  show(
    kind: TowerKind,
    x: number,
    z: number,
    valid: boolean,
    range: number,
    survey: Survey | null = null,
    drift: Vec2 = NO_DRIFT,
    fullRange = range,
  ): number | null {
    this.showModel(kind, x, z, valid, range, drift, fullRange);
    if (!survey) {
      this.surveyMesh.visible = false;
      return null;
    }
    this.survey(survey, x + drift.x, z + drift.z, range);
    return this.surveyed;
  }

  private showModel(kind: TowerKind, x: number, z: number, valid: boolean, range: number, drift: Vec2, fullRange: number): void {
    if (kind !== this.kind) this.setKind(kind);
    this.setStyle('plain', range);
    this.root.visible = true;
    this.root.position.set(x, 0, z);
    this.offsetArea(drift.x, drift.z);
    const color = valid ? C.VALID : C.INVALID;
    this.rangeFillMaterial.color.setHex(color);
    this.rangeEdgeMaterial.color.setHex(color);
    this.fullEdgeMaterial.color.setHex(color);
    this.footprintMaterial.color.setHex(color);
    for (const m of this.modelMaterials) m.opacity = valid ? 0.75 : 0.4;
    this.fullEdge.visible = range < fullRange;
    if (!this.fullEdge.visible) return;
    const grow = fullRange / range;
    this.fullEdge.scale.setScalar(fullRange);
    this.fullEdge.position.x = drift.x * grow;
    this.fullEdge.position.z = drift.z * grow;
  }

  private offsetArea(x: number, z: number): void {
    this.rangeFill.position.x = this.reticle.position.x = x;
    this.rangeFill.position.z = this.reticle.position.z = z;
  }

  showArea(x: number, z: number, radius: number, color: number, style: AreaStyle = 'plain'): void {
    this.kind = null;
    this.surveyMesh.visible = false;
    if (this.model) this.model.visible = false;
    this.footprint.visible = false;
    this.fullEdge.visible = false;
    this.root.visible = true;
    this.root.position.set(x, 0, z);
    this.offsetArea(0, 0);
    this.setStyle(style, radius);
    this.rangeFillMaterial.color.setHex(color);
    this.rangeEdgeMaterial.color.setHex(color);
  }

  setLivery(livery: TowerLivery | null): void {
    if (livery?.colour === this.livery?.colour && livery?.metal === this.livery?.metal) return;
    this.livery = livery;
    this.kind = null;
  }

  hide(): void {
    this.root.visible = false;
    this.surveyMesh.visible = false;
    this.surveyKey = '';
  }

  private survey({ routes, roadWidth }: Survey, x: number, z: number, range: number): void {
    this.surveyMesh.visible = true;
    const key = `${x}:${z}:${range}:${routes.length}`;
    if (key === this.surveyKey) return;
    this.surveyKey = key;
    const positions: number[] = [];
    const indices: number[] = [];
    const half = roadWidth / 2;
    let covered = 0;
    routes.forEach((route, r) => {
      let open = false;
      for (let d = 0; d <= route.length; d += SURVEY_STEP) {
        const p = route.pointAt(d);
        const inside = Math.hypot(p.x - x, p.z - z) <= range && !routes.slice(0, r).some((earlier) => earlier.distanceTo(p) < SHARED_ROAD_DISTANCE);
        if (!inside) {
          open = false;
          continue;
        }
        if (open) covered += SURVEY_STEP;
        const left = route.offsetPointAt(d, -half);
        const right = route.offsetPointAt(d, half);
        const base = positions.length / 3;
        positions.push(left.x, SURVEY_LIFT, left.z, right.x, SURVEY_LIFT, right.z);
        if (open) indices.push(base - 2, base - 1, base, base - 1, base + 1, base);
        open = true;
      }
    });
    this.surveyed = Math.round(covered * 2) / 2;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    this.surveyMesh.geometry.dispose();
    this.surveyMesh.geometry = geometry;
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
    const model = createTowerModel(kind, null, 0, this.livery).root;
    model.traverse((o) => {
      if (o.name === 'glow') o.visible = false;
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        const m = o.material as THREE.MeshStandardMaterial;
        m.transparent = true;
        m.forceSinglePass = true;
        m.depthWrite = false;
        this.modelMaterials.push(m);
      }
    });
    this.model = model;
    this.footprint.visible = true;
    this.root.add(model);
  }
}

export function dashedRing(inner: number, outer: number): THREE.BufferGeometry {
  const step = (Math.PI * 2) / DASHES;
  const arcs = Array.from({ length: DASHES }, (_, k) => new THREE.RingGeometry(inner, outer, 6, 1, k * step, step * 0.55));
  const merged = mergeGeometries(arcs);
  for (const arc of arcs) arc.dispose();
  return merged;
}
