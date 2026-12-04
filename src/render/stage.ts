import * as THREE from 'three';
import type { Lighting } from '../data/types';

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  setLighting(lighting: Lighting): void;
  followView(distance: number): void;
}

interface LightingPreset {
  haze: number;
  sun: number;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  fogNear: number;
  fogFar: number;
  vignette: string;
}

const PRESETS: Record<Lighting, LightingPreset> = {
  morning: {
    haze: 0xdfe3df,
    sun: 0xffd9b0,
    sunIntensity: 2.9,
    sunPosition: [-22, 17, -4],
    hemiSky: 0xdfe8f5,
    hemiGround: 0x56603f,
    hemiIntensity: 1.4,
    exposure: 1.15,
    fogNear: 0.98,
    fogFar: 1.8,
    vignette: 'rgba(40,46,60,0.28)',
  },
  noon: {
    haze: 0xbfd2d6,
    sun: 0xfff0d6,
    sunIntensity: 3.2,
    sunPosition: [-20, 24, -6],
    hemiSky: 0xdfeaff,
    hemiGround: 0x3f4a2e,
    hemiIntensity: 1.25,
    exposure: 1.15,
    fogNear: 1.0,
    fogFar: 1.95,
    vignette: 'rgba(18,28,24,0.32)',
  },
  dusk: {
    haze: 0xe3b394,
    sun: 0xffb98a,
    sunIntensity: 2.7,
    sunPosition: [22, 18, -8],
    hemiSky: 0xb9bde6,
    hemiGround: 0x55474a,
    hemiIntensity: 1.5,
    exposure: 1.12,
    fogNear: 1.0,
    fogFar: 1.85,
    vignette: 'rgba(48,22,30,0.34)',
  },
};

const CAMERA_FOV = 32;
const PORTRAIT_MAX_FOV = 44;
const DESKTOP_MAX_PIXEL_RATIO = 2;
const MOBILE_MAX_PIXEL_RATIO = 1.5;
const SMALL_SCREEN = 600;
const SHADOW_HARD_CAP = 34;
const SUN_DISTANCE = 50;
const PROP_LIFT = 3;
const FRUSTUM_MARGIN = 2;
const HORIZON_GUARD = 120;
const NDC_CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

const ORIGIN = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const lightRotation = new THREE.Matrix4();
const lightRight = new THREE.Vector3();
const lightUp = new THREE.Vector3();
const lightBack = new THREE.Vector3();
const corner = new THREE.Vector3();
const lifted = new THREE.Vector3();
const focus = new THREE.Vector3();
const shadowCenter = new THREE.Vector3();
const bounds = { minU: 0, maxU: 0, minV: 0, maxV: 0 };

export const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches;

const maxPixelRatio = (): number =>
  isTouchDevice() || Math.min(window.screen.width, window.screen.height) < SMALL_SCREEN ? MOBILE_MAX_PIXEL_RATIO : DESKTOP_MAX_PIXEL_RATIO;

function fovForAspect(aspect: number): number {
  if (aspect >= 1) return CAMERA_FOV;
  const keepWidth = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2)) / aspect);
  return Math.min(PORTRAIT_MAX_FOV, THREE.MathUtils.radToDeg(keepWidth));
}

function hexString(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export function createStage(host: HTMLElement, maxShadowHalfExtent: number): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  const fog = new THREE.Fog(0xffffff, 38, 70);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.5, 200);

  const hemi = new THREE.HemisphereLight();
  scene.add(hemi);
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  const shadowMapSize = isTouchDevice() ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  const shadowCamera = sun.shadow.camera;
  Object.assign(shadowCamera, {
    left: -maxShadowHalfExtent,
    right: maxShadowHalfExtent,
    top: maxShadowHalfExtent,
    bottom: -maxShadowHalfExtent,
    near: 1,
    far: 110,
  });
  shadowCamera.updateProjectionMatrix();
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  const shadowHalfCap = Math.min(maxShadowHalfExtent + 18, SHADOW_HARD_CAP);
  const sunDir = new THREE.Vector3();
  let preset = PRESETS.noon;
  let halfU = 0;
  let halfV = 0;

  const setLighting = (lighting: Lighting) => {
    preset = PRESETS[lighting];
    sunDir.set(...preset.sunPosition).normalize();
    lightRotation.lookAt(sunDir, ORIGIN, UP).extractBasis(lightRight, lightUp, lightBack);
    sun.target.position.set(0, 0, 0);
    sun.position.copy(sunDir).multiplyScalar(SUN_DISTANCE);

    (scene.background as THREE.Color).setHex(preset.haze);
    fog.color.setHex(preset.haze);
    sun.color.setHex(preset.sun);
    sun.intensity = preset.sunIntensity;
    hemi.color.setHex(preset.hemiSky);
    hemi.groundColor.setHex(preset.hemiGround);
    hemi.intensity = preset.hemiIntensity;
    renderer.toneMappingExposure = preset.exposure;
    const root = document.documentElement.style;
    root.setProperty('--sky', hexString(preset.haze));
    root.setProperty('--vignette', preset.vignette);
  };
  setLighting('noon');

  const followView = (distance: number) => {
    camera.updateMatrixWorld();
    bounds.minU = bounds.minV = Infinity;
    bounds.maxU = bounds.maxV = -Infinity;
    let depthSum = 0;
    groundHit(camera, 0, 0, focus);
    for (const [nx, ny] of NDC_CORNERS) {
      groundHit(camera, nx, ny, corner);
      depthSum += corner.dot(lightBack);
      includeInLightBounds(corner);
      includeInLightBounds(lifted.copy(corner).setY(corner.y + PROP_LIFT));
    }
    const { minU, maxU, minV, maxV } = bounds;

    const nextHalfU = Math.min(shadowHalfCap, Math.ceil((maxU - minU) / 2 + FRUSTUM_MARGIN));
    const nextHalfV = Math.min(shadowHalfCap, Math.ceil((maxV - minV) / 2 + FRUSTUM_MARGIN));
    if (nextHalfU !== halfU || nextHalfV !== halfV) {
      halfU = nextHalfU;
      halfV = nextHalfV;
      shadowCamera.left = -halfU;
      shadowCamera.right = halfU;
      shadowCamera.bottom = -halfV;
      shadowCamera.top = halfV;
      shadowCamera.updateProjectionMatrix();
    }

    const texelU = (2 * halfU) / shadowMapSize;
    const texelV = (2 * halfV) / shadowMapSize;
    const centerU = Math.round(windowCenter(minU, maxU, halfU, focus.dot(lightRight)) / texelU) * texelU;
    const centerV = Math.round(windowCenter(minV, maxV, halfV, focus.dot(lightUp)) / texelV) * texelV;
    shadowCenter
      .copy(lightRight)
      .multiplyScalar(centerU)
      .addScaledVector(lightUp, centerV)
      .addScaledVector(lightBack, depthSum / NDC_CORNERS.length);
    sun.target.position.copy(shadowCenter);
    sun.position.copy(shadowCenter).addScaledVector(sunDir, SUN_DISTANCE);

    fog.near = distance * preset.fogNear;
    fog.far = distance * preset.fogFar;
  };

  const fitToHost = () => {
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.fov = fovForAspect(camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio()));
    renderer.setSize(host.clientWidth, host.clientHeight);
  };
  fitToHost();
  const watchPixelRatio = () => {
    window
      .matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      .addEventListener('change', () => (fitToHost(), watchPixelRatio()), { once: true });
  };
  window.addEventListener('resize', fitToHost);
  watchPixelRatio();

  return { renderer, scene, camera, sun, hemi, setLighting, followView };
}

function groundHit(camera: THREE.PerspectiveCamera, nx: number, ny: number, out: THREE.Vector3): THREE.Vector3 {
  out.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
  const t = out.y < -0.05 ? -camera.position.y / out.y : HORIZON_GUARD;
  return out.multiplyScalar(t).add(camera.position);
}

function windowCenter(min: number, max: number, half: number, focus: number): number {
  const fits = (max - min) / 2 + FRUSTUM_MARGIN <= half;
  return fits ? (min + max) / 2 : THREE.MathUtils.clamp(focus, min + half - FRUSTUM_MARGIN, max - half + FRUSTUM_MARGIN);
}

function includeInLightBounds(p: THREE.Vector3): void {
  const u = p.dot(lightRight);
  const v = p.dot(lightUp);
  bounds.minU = Math.min(bounds.minU, u);
  bounds.maxU = Math.max(bounds.maxU, u);
  bounds.minV = Math.min(bounds.minV, v);
  bounds.maxV = Math.max(bounds.maxV, v);
}
