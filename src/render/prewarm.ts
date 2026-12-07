import * as THREE from 'three';
import type { EnemyKind, ProjectileKind, TowerKind } from '../data/types';
import { armsFlagMaterial } from './castle';
import { craterTexture, decalMaterial } from './effects';
import { createEnemyModel, createProjectileModel, createTowerModel, towerLivery } from './models';
import { glowMaterial, lightRingMaterial } from './nightLights';

const ENEMY_KINDS: readonly EnemyKind[] = ['goblin', 'wolf', 'orc', 'shaman', 'harpy', 'knight'];
const TOWER_KINDS: readonly TowerKind[] = ['watchtower', 'bombard', 'frost', 'banner'];
const PROJECTILE_KINDS: readonly ProjectileKind[] = ['arrow', 'shell', 'frost'];
const SAMPLE_LIVERY = towerLivery({ colour: 'azure', metal: 'or', chief: null });
const TOWER_FORMS: readonly [number | null, number][] = [
  [null, 0],
  [0, 1],
  [0, 2],
  [1, 1],
  [1, 2],
];

function ghostCopy(kind: TowerKind): THREE.Object3D {
  const root = createTowerModel(kind, null, 0).root;
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const material = (o.material as THREE.Material).clone();
    material.transparent = true;
    material.forceSinglePass = true;
    material.depthWrite = false;
    o.material = material;
  });
  return root;
}

export function buildPrewarm(): THREE.Group {
  const group = new THREE.Group();
  for (const kind of ENEMY_KINDS) group.add(createEnemyModel(kind).root);
  for (const kind of TOWER_KINDS) {
    for (const [branch, tier] of TOWER_FORMS) group.add(createTowerModel(kind, branch, tier).root);
    group.add(ghostCopy(kind));
  }
  group.add(createTowerModel('watchtower', null, 0, SAMPLE_LIVERY).root, createTowerModel('banner', null, 0, SAMPLE_LIVERY).root);
  for (const kind of PROJECTILE_KINDS) group.add(createProjectileModel(kind).object);
  for (const material of [decalMaterial(craterTexture('pit')), glowMaterial(), lightRingMaterial()]) {
    const instanced = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, 1);
    instanced.setColorAt(0, new THREE.Color(0xffffff));
    group.add(instanced);
  }
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(), armsFlagMaterial()));
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })));
  return group;
}
