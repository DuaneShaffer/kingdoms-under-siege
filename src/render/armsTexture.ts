import * as THREE from 'three';
import type { Tincture } from '../data/types';
import { type Arms, TINCTURE_HEX } from '../heraldry/arms';
import { CHARGE_PATHS, INK } from '../heraldry/art';
import { BANNER, layoutArms } from '../heraldry/layout';

const WIDTH = 256;
const HEIGHT = 154;
const SCALE = WIDTH / BANNER.width;
const CHARGE_STROKE = 4.4;
const LINE_STROKE = 1.8;

const css = (t: Tincture) => `#${TINCTURE_HEX[t].toString(16).padStart(6, '0')}`;

export function bannerOfArmsTexture(arms: Arms): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const layout = layoutArms(arms, 'banner');
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;

  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  for (const region of layout.regions) {
    ctx.fillStyle = css(region.tincture);
    ctx.fill(new Path2D(region.d));
  }

  for (const charge of layout.charges) {
    const k = charge.size / 100;
    const angle = (charge.rotate * Math.PI) / 180;
    const cos = Math.cos(angle) * k * SCALE;
    const sin = Math.sin(angle) * k * SCALE;
    ctx.setTransform(cos, sin, -sin, cos, charge.cx * SCALE, charge.cy * SCALE);
    ctx.translate(-50, -50);
    const path = new Path2D(CHARGE_PATHS[charge.kind]);
    ctx.fillStyle = css(charge.tincture);
    ctx.fill(path, 'evenodd');
    ctx.lineWidth = CHARGE_STROKE;
    ctx.stroke(path);
  }

  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.lineWidth = LINE_STROKE;
  for (const d of [...layout.lines, ...(layout.chiefLine ? [layout.chiefLine] : [])]) ctx.stroke(new Path2D(d));

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
