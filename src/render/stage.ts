import * as THREE from 'three';
import type { Lighting } from '../data/types';
import { type DeviceLimits, type QualitySettings, resolveTier, TOP_TIER } from './quality';

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  gpu: string;
  readonly settings: QualitySettings;
  readonly revision: number;
  setLighting(lighting: Lighting): void;
  followView(distance: number): void;
  setTier(tier: number): void;
  render(): void;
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

export const deviceLimits = (): DeviceLimits => ({
  devicePixelRatio: window.devicePixelRatio,
  maxPixelRatio: maxPixelRatio(),
  maxShadowMapSize: isTouchDevice() ? 1024 : 2048,
  touch: isTouchDevice(),
});

function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const masked = String(gl.getParameter(gl.RENDERER) ?? '');
  if (!masked.startsWith('WebKit')) return masked;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? masked) : masked;
}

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
  renderer.shadowMap.autoUpdate = false;
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.toneMapping = THREE.NeutralToneMapping;
  let revision = 0;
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
  let tier = TOP_TIER;
  let settings = resolveTier(tier, deviceLimits());
  sun.shadow.mapSize.setScalar(settings.shadowMapSize);
  let shadowDirty = true;
  renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    revision++;
    shadowDirty = true;
  });
  let frameIndex = 0;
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
    shadowDirty = true;
    revision++;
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

    const texelU = (2 * halfU) / sun.shadow.mapSize.x;
    const texelV = (2 * halfV) / sun.shadow.mapSize.y;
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
    settings = resolveTier(tier, deviceLimits());
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.fov = fovForAspect(camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(settings.pixelRatio);
    renderer.setSize(host.clientWidth, host.clientHeight);
    revision++;
  };
  fitToHost();

  const applyTier = () => {
    fitToHost();
    shadowDirty = true;
    const shadow = sun.shadow;
    if (shadow.mapSize.x === settings.shadowMapSize) return;
    shadow.mapSize.setScalar(settings.shadowMapSize);
    // three only reallocates a missing map; the new one must render this same frame or the lights bind a stale or null texture.
    if (shadow.map) {
      shadow.map.depthTexture?.dispose();
      shadow.map.dispose();
      shadow.map = null;
    }
  };
  const setTier = (next: number) => {
    tier = next;
    applyTier();
  };

  const render = () => {
    const due = frameIndex++ % settings.shadowEvery === 0;
    renderer.shadowMap.needsUpdate = shadowDirty || due;
    shadowDirty = false;
    renderer.render(scene, camera);
  };

  const watchPixelRatio = () => {
    window
      .matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      .addEventListener('change', () => (applyTier(), watchPixelRatio()), { once: true });
  };
  window.addEventListener('resize', applyTier);
  watchPixelRatio();

  return {
    renderer,
    scene,
    camera,
    sun,
    hemi,
    gpu: gpuName(renderer.getContext()),
    get settings() {
      return settings;
    },
    get revision() {
      return revision;
    },
    setLighting,
    followView,
    setTier,
    render,
  };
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
