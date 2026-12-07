import * as THREE from 'three';
import { PITCH, YAW } from './cameraAngles';
import type { FlightPath } from './flyover';

const PAN_SPEED = 14;
export const CLICK_SLOP = 5;
export const TOUCH_SLOP = 10;
const TOUCH_DRAG_ID = -1;
const PAN_BUTTONS = 2 | 4;
const INPUT_SMOOTHING_RATE = 10;
const DRIFT_SMOOTHING_RATE = 1.5;
const TRAUMA_DECAY = 1.4;
const SHAKE_STRENGTH = 0.9;
const FLIGHT_SMOOTHING_RATE = 5;
const FLIGHT_ZOOM = 0.62;
const FLIGHT_HOLD = 0.35;
const SETTLE_RATE = 2.2;
const SKIP_SETTLE_RATE = 4;

const FORWARD = new THREE.Vector3(-Math.sin(YAW), 0, -Math.cos(YAW));
const RIGHT = new THREE.Vector3(Math.cos(YAW), 0, -Math.sin(YAW));
const VIEW_OFFSET = new THREE.Vector3(Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH));
const FIT_MARGIN = 3;
const PORTRAIT_FIT_MARGIN = -0.5;
const DESKTOP_FIT_MARGIN = 2;
const desktopView = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 721px) and (min-height: 541px)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

interface Drag {
  pointerId: number;
  anchor: THREE.Vector3;
  startX: number;
  startY: number;
  clientX: number;
  clientY: number;
  moved: boolean;
}

interface TouchPoint {
  x: number;
  y: number;
  startX: number;
  startY: number;
}

interface Pinch {
  startSpread: number;
  startDistance: number;
}

export class CameraRig {
  shakeEnabled = true;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly dom: HTMLElement;
  private readonly halfWidth: number;
  private readonly halfDepth: number;
  private readonly target = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private distance: number;
  private desiredDistance: number;
  private minDistance = 12;
  private maxDistance = 48;
  private readonly heldKeys = new Set<string>();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly raycaster = new THREE.Raycaster();
  private drag: Drag | null = null;
  private readonly touches = new Map<number, TouchPoint>();
  private pinch: Pinch | null = null;
  private touchGestureActive = false;
  private readonly move = new THREE.Vector3();
  private readonly ndc = new THREE.Vector2();
  private focusRate: number | null = null;
  private driftTime = 0;
  private trauma = 0;
  private shakeClock = 0;
  private readonly shakeOffset = new THREE.Vector3();
  private flight: { path: FlightPath; elapsed: number } | null = null;
  private readonly flightPoint = { x: 0, z: 0 };

  onRightClick: () => void = () => {};

  constructor(camera: THREE.PerspectiveCamera, dom: HTMLElement, halfWidth: number, halfDepth: number) {
    this.camera = camera;
    this.dom = dom;
    this.halfWidth = halfWidth;
    this.halfDepth = halfDepth;
    this.distance = this.desiredDistance = this.fitDistance();
    this.maxDistance = this.zoomOutLimit();
    this.bind();
    this.apply();
  }

  get focus(): THREE.Vector3 {
    return this.target;
  }

  get zoomDistance(): number {
    return this.distance;
  }

  get touchGesture(): boolean {
    return this.touchGestureActive;
  }

  get flying(): boolean {
    return this.flight !== null;
  }

  reset(): void {
    this.flight = null;
    this.drag = null;
    this.touches.clear();
    this.pinch = null;
    this.focusRate = null;
    this.trauma = 0;
    this.shakeOffset.set(0, 0, 0);
    this.target.set(0, 0, 0);
    this.desiredTarget.set(0, 0, 0);
    this.distance = this.desiredDistance = this.fitDistance();
    this.apply();
  }

  reveal(x: number, z: number, clientX: number, clientY: number): void {
    const there = this.groundPointAt(clientX, clientY);
    if (!there) return;
    this.desiredTarget.x = this.target.x + x - there.x;
    this.desiredTarget.z = this.target.z + z - there.z;
    this.clampTarget();
  }

  groundPointAt(clientX: number, clientY: number): THREE.Vector3 | null {
    return this.rayAt(clientX, clientY).ray.intersectPlane(this.groundPlane, new THREE.Vector3());
  }

  rayAt(clientX: number, clientY: number): THREE.Raycaster {
    const rect = this.dom.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.camera.position.sub(this.shakeOffset);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.ndc, this.camera);
    this.camera.position.add(this.shakeOffset);
    this.camera.updateMatrixWorld();
    return this.raycaster;
  }

  addTrauma(amount: number): void {
    if (!this.shakeEnabled || reducedMotion.matches) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  focusOn(x: number, z: number, zoomScale = 1, rate = 2.5): void {
    this.desiredTarget.set(x, 0, z);
    this.clampTarget();
    this.desiredDistance = THREE.MathUtils.clamp(this.fitDistance() * zoomScale, this.minDistance, this.maxDistance);
    this.focusRate = rate;
    if (reducedMotion.matches) {
      this.target.copy(this.desiredTarget);
      this.distance = this.desiredDistance;
    }
  }

  flyOver(path: FlightPath): void {
    if (reducedMotion.matches) return;
    this.reset();
    this.flight = { path, elapsed: 0 };
    this.desiredTarget.set(path.start.x, 0, path.start.z);
    this.clampTarget();
    this.target.copy(this.desiredTarget);
    this.distance = this.desiredDistance = this.flightDistance();
    this.apply();
  }

  skipFlight(): void {
    this.endFlight(SKIP_SETTLE_RATE);
  }

  private endFlight(rate: number): void {
    if (!this.flight) return;
    this.flight = null;
    this.focusOn(0, 0, 1, rate);
  }

  private fly(dt: number): void {
    const flight = this.flight!;
    flight.elapsed += dt;
    const p = flight.path.pointAt(flight.elapsed, this.flightPoint);
    this.desiredTarget.set(p.x, 0, p.z);
    this.clampTarget();
    const smoothing = 1 - Math.exp(-dt * FLIGHT_SMOOTHING_RATE);
    this.target.lerp(this.desiredTarget, smoothing);
    this.distance += (this.flightDistance() - this.distance) * smoothing;
    this.apply();
    if (flight.elapsed >= flight.path.duration + FLIGHT_HOLD) this.endFlight(SETTLE_RATE);
  }

  private flightDistance(): number {
    return Math.max(this.minDistance, this.fitDistance() * FLIGHT_ZOOM);
  }

  drift(dt: number): void {
    this.decayShake(dt);
    if (!reducedMotion.matches) this.driftTime += dt;
    this.desiredTarget.set(
      Math.sin(this.driftTime * 0.05) * this.halfWidth * 0.35,
      0,
      Math.cos(this.driftTime * 0.037) * this.halfDepth * 0.3,
    );
    this.desiredDistance = THREE.MathUtils.clamp(this.fitDistance(this.camera.aspect < 1 ? PORTRAIT_FIT_MARGIN : FIT_MARGIN) * 0.72, this.minDistance, this.maxDistance);
    const smoothing = reducedMotion.matches ? 1 : 1 - Math.exp(-dt * DRIFT_SMOOTHING_RATE);
    this.distance += (this.desiredDistance - this.distance) * smoothing;
    this.target.lerp(this.desiredTarget, smoothing);
    this.apply();
  }

  update(dt: number): void {
    this.decayShake(dt);
    if (this.flight) return this.fly(dt);
    const move = this.move.set(0, 0, 0);
    if (this.held('KeyW', 'ArrowUp')) move.add(FORWARD);
    if (this.held('KeyS', 'ArrowDown')) move.sub(FORWARD);
    if (this.held('KeyD', 'ArrowRight')) move.add(RIGHT);
    if (this.held('KeyA', 'ArrowLeft')) move.sub(RIGHT);
    if (move.lengthSq() > 0) {
      this.focusRate = null;
      const step = move.normalize().multiplyScalar(PAN_SPEED * dt * (this.desiredDistance / this.maxDistance));
      this.desiredTarget.add(step);
      this.drag?.anchor.add(step);
    }

    const smoothing = 1 - Math.exp(-dt * (this.focusRate ?? INPUT_SMOOTHING_RATE));
    this.distance += (this.desiredDistance - this.distance) * smoothing;
    if (this.drag) {
      this.followDrag();
      return;
    }
    this.clampTarget();
    this.target.lerp(this.desiredTarget, smoothing);
    this.apply();
  }

  private decayShake(dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * TRAUMA_DECAY);
    this.shakeClock += dt;
  }

  private startDrag(e: PointerEvent): void {
    const anchor = this.groundPointAt(e.clientX, e.clientY);
    if (!anchor) return;
    this.focusRate = null;
    this.desiredTarget.copy(this.target);
    this.drag = { pointerId: e.pointerId, anchor, startX: e.clientX, startY: e.clientY, clientX: e.clientX, clientY: e.clientY, moved: false };
    this.dom.setPointerCapture(e.pointerId);
  }

  private followDrag(): void {
    if (!this.drag) return;
    this.apply();
    const under = this.groundPointAt(this.drag.clientX, this.drag.clientY);
    if (!under) return;
    this.desiredTarget.copy(this.target).add(this.drag.anchor).sub(under);
    this.clampTarget();
    this.target.copy(this.desiredTarget);
    this.apply();
  }

  private endDrag(releasedButton: number): void {
    if (!this.drag) return;
    const wasClick = !this.drag.moved && releasedButton === 2;
    if (this.dom.hasPointerCapture(this.drag.pointerId)) this.dom.releasePointerCapture(this.drag.pointerId);
    this.drag = null;
    if (wasClick) this.onRightClick();
  }

  private touchDown(e: PointerEvent): void {
    if (this.touches.size === 0) this.touchGestureActive = false;
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
    if (this.touches.size > 1) this.regroupTouches();
  }

  private touchMove(e: PointerEvent): void {
    const touch = this.touches.get(e.pointerId);
    if (!touch) return;
    touch.x = e.clientX;
    touch.y = e.clientY;
    if (this.touches.size === 1) {
      if (!this.touchGestureActive && Math.hypot(touch.x - touch.startX, touch.y - touch.startY) > TOUCH_SLOP) {
        this.touchGestureActive = true;
        this.beginTouchDrag(touch.startX, touch.startY);
      }
      this.moveTouchDrag(touch.x, touch.y);
      return;
    }
    const [a, b] = this.touches.values();
    if (this.pinch) {
      const spread = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      this.desiredDistance = THREE.MathUtils.clamp((this.pinch.startDistance * this.pinch.startSpread) / spread, this.minDistance, this.maxDistance);
    }
    this.moveTouchDrag((a.x + b.x) / 2, (a.y + b.y) / 2);
  }

  private touchUp(e: PointerEvent): void {
    if (!this.touches.delete(e.pointerId)) return;
    this.regroupTouches();
  }

  private regroupTouches(): void {
    this.pinch = null;
    const [a, b] = this.touches.values();
    if (!a) {
      this.drag = null;
      return;
    }
    if (!b) {
      if (this.touchGestureActive) this.beginTouchDrag(a.x, a.y);
      return;
    }
    this.touchGestureActive = true;
    this.pinch = { startSpread: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), startDistance: this.desiredDistance };
    this.beginTouchDrag((a.x + b.x) / 2, (a.y + b.y) / 2);
  }

  private beginTouchDrag(clientX: number, clientY: number): void {
    const anchor = this.groundPointAt(clientX, clientY);
    if (!anchor) {
      this.drag = null;
      return;
    }
    this.focusRate = null;
    this.desiredTarget.copy(this.target);
    this.drag = { pointerId: TOUCH_DRAG_ID, anchor, startX: clientX, startY: clientY, clientX, clientY, moved: true };
  }

  private moveTouchDrag(clientX: number, clientY: number): void {
    if (this.drag?.pointerId !== TOUCH_DRAG_ID) return;
    this.drag.clientX = clientX;
    this.drag.clientY = clientY;
    this.followDrag();
  }

  private held(...codes: string[]): boolean {
    return codes.some((c) => this.heldKeys.has(c));
  }

  private fitDistance(margin = this.defaultMargin()): number {
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const byWidth = (this.halfWidth + margin) / Math.tan(hFov / 2);
    const byDepth = (this.halfDepth + margin) / Math.tan(vFov / 2);
    return THREE.MathUtils.clamp(Math.max(byWidth, byDepth), this.minDistance, 90);
  }

  private defaultMargin(): number {
    if (this.camera.aspect < 1) return PORTRAIT_FIT_MARGIN;
    return desktopView.matches ? DESKTOP_FIT_MARGIN : FIT_MARGIN;
  }

  private zoomOutLimit(): number {
    return Math.max(this.fitDistance() * 1.25, this.fitDistance(FIT_MARGIN));
  }

  private clampTarget(): void {
    this.desiredTarget.x = THREE.MathUtils.clamp(this.desiredTarget.x, -this.halfWidth, this.halfWidth);
    this.desiredTarget.z = THREE.MathUtils.clamp(this.desiredTarget.z, -this.halfDepth, this.halfDepth);
  }

  private apply(): void {
    this.camera.position.copy(this.target).addScaledVector(VIEW_OFFSET, this.distance);
    this.camera.lookAt(this.target);
    this.updateShakeOffset();
    this.camera.position.add(this.shakeOffset);
  }

  private updateShakeOffset(): void {
    const s = this.trauma * this.trauma * SHAKE_STRENGTH * (this.distance / 40);
    const c = this.shakeClock;
    this.shakeOffset.set(
      (s * (Math.sin(c * 41) + 0.5 * Math.sin(c * 73 + 1.3))) / 1.5,
      0.5 * s * Math.sin(c * 59 + 2.1),
      (s * (Math.sin(c * 47 + 0.7) + 0.5 * Math.sin(c * 67))) / 1.5,
    );
  }

  private bind(): void {
    window.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      this.heldKeys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.heldKeys.delete(e.code));
    window.addEventListener('blur', () => this.heldKeys.clear());

    this.dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.flight = null;
        this.focusRate = null;
        this.desiredDistance = THREE.MathUtils.clamp(this.desiredDistance * (1 + e.deltaY * 0.0012), this.minDistance, this.maxDistance);
      },
      { passive: false },
    );

    this.dom.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return this.touchDown(e);
      if (e.button === 1) e.preventDefault();
      if ((e.button === 1 || e.button === 2) && !this.drag) this.startDrag(e);
    });
    this.dom.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return this.touchMove(e);
      if (!this.drag && e.buttons & PAN_BUTTONS) this.startDrag(e);
      if (!this.drag || e.pointerId !== this.drag.pointerId) return;
      if (!(e.buttons & PAN_BUTTONS)) {
        this.endDrag(e.button);
        return;
      }
      this.drag.clientX = e.clientX;
      this.drag.clientY = e.clientY;
      if (Math.hypot(e.clientX - this.drag.startX, e.clientY - this.drag.startY) >= CLICK_SLOP) this.drag.moved = true;
      this.followDrag();
    });
    this.dom.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return this.touchUp(e);
      if (this.drag?.pointerId === e.pointerId && !(e.buttons & PAN_BUTTONS)) this.endDrag(e.button);
    });
    this.dom.addEventListener('pointercancel', (e) => {
      if (e.pointerType === 'touch') this.touchUp(e);
      else if (this.drag?.pointerId === e.pointerId) this.drag = null;
    });
    this.dom.addEventListener('lostpointercapture', (e) => {
      if (this.drag?.pointerId === e.pointerId) this.drag = null;
    });
    this.dom.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('resize', () => {
      this.maxDistance = this.zoomOutLimit();
      this.desiredDistance = Math.min(this.desiredDistance, this.maxDistance);
    });
  }
}

export function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}
