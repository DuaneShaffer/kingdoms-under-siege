import * as THREE from 'three';
import type { Game } from '../sim/game';
import type { Stage } from '../render/stage';

export interface DebugHooks {
  game(): Game;
  unlockAll(): void;
  winBattle(): void;
  setSpeed(speed: number): void;
  stage(): Stage;
}

const TONE_MAPPINGS: Record<string, THREE.ToneMapping> = {
  aces: THREE.ACESFilmicToneMapping,
  neutral: THREE.NeutralToneMapping,
  agx: THREE.AgXToneMapping,
};

interface LightingSlider {
  key: string;
  label: string;
  min: number;
  max: number;
  get(stage: Stage): number;
  set(stage: Stage, value: number): void;
}

const SLIDERS: LightingSlider[] = [
  {
    key: 'exposure',
    label: 'Exposure',
    min: 0.6,
    max: 1.8,
    get: (s) => s.renderer.toneMappingExposure,
    set: (s, v) => (s.renderer.toneMappingExposure = v),
  },
  { key: 'sun', label: 'Sun', min: 0, max: 5, get: (s) => s.sun.intensity, set: (s, v) => (s.sun.intensity = v) },
  { key: 'hemi', label: 'Hemi', min: 0, max: 3, get: (s) => s.hemi.intensity, set: (s, v) => (s.hemi.intensity = v) },
];

const READOUT_INTERVAL_MS = 250;
const FRAME_EMA_ALPHA = 0.05;

export function createDebugPanel(hooks: DebugHooks): void {
  const panel = document.createElement('div');
  panel.className = 'debug panel';
  panel.hidden = true;
  panel.innerHTML = `
    <h3>Debug <small class="muted">(backtick to hide)</small></h3>
    <button type="button" data-debug="gold">Add 500 gold</button>
    <label>Jump to wave <input type="number" min="1" max="10" value="5" data-wave /> <button type="button" data-debug="skip">Go</button></label>
    <button type="button" data-debug="invulnerable" aria-pressed="false">Castle can’t lose lives</button>
    <button type="button" data-debug="clear">Kill every enemy</button>
    <button type="button" data-debug="cooldowns">Refresh abilities</button>
    <button type="button" data-debug="fast">Run at 6× speed</button>
    <button type="button" data-debug="win">Win this battle</button>
    <button type="button" data-debug="unlock">Unlock all towers and abilities (restarts battle)</button>
    <h3>Render</h3>
    <output data-readout style="font-variant-numeric: tabular-nums"></output>
    <label>Tone
      <select data-tone style="flex: 1; font: inherit">
        <option value="aces">ACES Filmic</option>
        <option value="neutral">Neutral</option>
        <option value="agx">AgX</option>
      </select>
    </label>
    ${SLIDERS.map(
      (s) => `<label>${s.label}
        <input type="range" data-slider="${s.key}" min="${s.min}" max="${s.max}" step="0.01" style="flex: 1; width: auto" />
        <output data-slider-value="${s.key}"></output>
      </label>`,
    ).join('')}
    <button type="button" data-debug="frustum" aria-pressed="false">Shadow frustum</button>
    <button type="button" data-debug="log-lighting">Log lighting</button>`;
  document.getElementById('app')!.appendChild(panel);

  let frustumHelper: THREE.CameraHelper | null = null;

  const toggleFrustum = (button: HTMLButtonElement) => {
    const stage = hooks.stage();
    if (frustumHelper) {
      stage.scene.remove(frustumHelper);
      frustumHelper.dispose();
      frustumHelper = null;
    } else {
      frustumHelper = new THREE.CameraHelper(stage.sun.shadow.camera);
      stage.scene.add(frustumHelper);
    }
    button.setAttribute('aria-pressed', String(!!frustumHelper));
    startLoop();
  };

  panel.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-debug]');
    if (!button) return;
    const game = hooks.game();
    switch (button.dataset.debug) {
      case 'gold':
        game.debugAddGold(500);
        break;
      case 'skip':
        game.debugSkipTo(Number(panel.querySelector<HTMLInputElement>('[data-wave]')!.value));
        break;
      case 'invulnerable':
        game.cheats.invulnerable = !game.cheats.invulnerable;
        button.setAttribute('aria-pressed', String(game.cheats.invulnerable));
        break;
      case 'clear':
        game.debugClearEnemies();
        break;
      case 'cooldowns':
        game.debugResetCooldowns();
        break;
      case 'fast':
        hooks.setSpeed(6);
        break;
      case 'win':
        hooks.winBattle();
        break;
      case 'unlock':
        hooks.unlockAll();
        break;
      case 'frustum':
        toggleFrustum(button);
        break;
      case 'log-lighting':
        console.log(describeLighting(hooks.stage()));
        break;
    }
  });

  const toneSelect = panel.querySelector<HTMLSelectElement>('[data-tone]')!;
  toneSelect.addEventListener('change', () => {
    hooks.stage().renderer.toneMapping = TONE_MAPPINGS[toneSelect.value];
  });

  panel.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement;
    const slider = SLIDERS.find((s) => s.key === input.dataset.slider);
    if (slider) slider.set(hooks.stage(), Number(input.value));
  });

  let frameMs = 16.7;
  let lastFrame = 0;
  let lastReadout = 0;
  let looping = false;
  const readout = panel.querySelector<HTMLOutputElement>('[data-readout]')!;
  const syncControls = (stage: Stage) => {
    const { calls, triangles } = stage.renderer.info.render;
    readout.textContent = `${calls} calls · ${(triangles / 1000).toFixed(1)}k tris · ${frameMs.toFixed(1)} ms · ${stage.renderer.getPixelRatio().toFixed(2)}x · shadow ${stage.sun.shadow.mapSize.x}`;
    const tone = Object.keys(TONE_MAPPINGS).find((k) => TONE_MAPPINGS[k] === stage.renderer.toneMapping);
    if (tone && document.activeElement !== toneSelect) toneSelect.value = tone;
    for (const s of SLIDERS) {
      const input = panel.querySelector<HTMLInputElement>(`[data-slider="${s.key}"]`)!;
      const value = s.get(stage);
      if (document.activeElement !== input) input.value = String(value);
      panel.querySelector(`[data-slider-value="${s.key}"]`)!.textContent = value.toFixed(2);
    }
  };

  const tick = (now: number) => {
    if (panel.hidden && !frustumHelper) {
      looping = false;
      return;
    }
    if (lastFrame) frameMs += (now - lastFrame - frameMs) * FRAME_EMA_ALPHA;
    lastFrame = now;
    frustumHelper?.update();
    if (!panel.hidden && now - lastReadout >= READOUT_INTERVAL_MS) {
      lastReadout = now;
      syncControls(hooks.stage());
    }
    requestAnimationFrame(tick);
  };
  const startLoop = () => {
    if (looping) return;
    looping = true;
    lastFrame = 0;
    requestAnimationFrame(tick);
  };

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Backquote') return;
    panel.hidden = !panel.hidden;
    if (!panel.hidden) startLoop();
  });
}

function describeLighting(stage: Stage): string {
  const { renderer, scene, camera, sun, hemi } = stage;
  const fog = scene.fog as THREE.Fog;
  const sunDirection = sun.position.clone().sub(sun.target.position).setLength(25);
  const viewDistance = camera.position.y / Math.max(0.05, -camera.getWorldDirection(new THREE.Vector3()).y);
  const round = (n: number, digits = 2) => Number(n.toFixed(digits));
  const hex = (c: THREE.Color) => `0x${c.getHexString()}`;
  const preset = {
    haze: hex(scene.background as THREE.Color),
    sun: hex(sun.color),
    sunIntensity: round(sun.intensity),
    sunPosition: sunDirection.toArray().map((n) => round(n, 1)),
    hemiSky: hex(hemi.color),
    hemiGround: hex(hemi.groundColor),
    hemiIntensity: round(hemi.intensity),
    exposure: round(renderer.toneMappingExposure),
    fogNear: round(fog.near / viewDistance),
    fogFar: round(fog.far / viewDistance),
    vignette: document.documentElement.style.getPropertyValue('--vignette'),
  };
  const toneMapping = Object.keys(TONE_MAPPINGS).find((k) => TONE_MAPPINGS[k] === renderer.toneMapping) ?? renderer.toneMapping;
  return `toneMapping: ${toneMapping}\n${JSON.stringify(preset, null, 2).replace(/"(0x[0-9a-f]+)"/g, '$1')}`;
}
