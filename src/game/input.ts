import { clamp } from './core';

/** Safe-area insets for the bottom-right touch cluster (0 when unsupported). */
let safeProbe: HTMLElement | null = null;
function readSafeInsets(): { b: number; r: number } {
  if (typeof document === 'undefined' || !document.body) return { b: 0, r: 0 };
  try {
    if (!safeProbe) {
      safeProbe = document.createElement('div');
      safeProbe.setAttribute('aria-hidden', 'true');
      safeProbe.style.cssText =
        'position:fixed;visibility:hidden;pointer-events:none;left:0;bottom:0;' +
        'padding-bottom:env(safe-area-inset-bottom,0px);padding-right:env(safe-area-inset-right,0px)';
      document.body.appendChild(safeProbe);
    }
    const cs = getComputedStyle(safeProbe);
    return { b: parseFloat(cs.paddingBottom) || 0, r: parseFloat(cs.paddingRight) || 0 };
  } catch {
    return { b: 0, r: 0 };
  }
}

/**
 * Bottom-right touch-cluster geometry in CSS pixels. SHARED between the
 * canvas buttons (input.resize) and the DOM HUD (HudLayer anchors the
 * minimap above `topFromBottom`), so the two can never disagree and the
 * information HUD can never overlap the thumb zone. The caller supplies any
 * safe-area insets explicitly (input uses the measured probe, the HUD adds
 * env() in CSS) so nothing is ever double-counted.
 */
export function touchCluster(w: number, h: number, safeB = 0, safeR = 0) {
  const mx = clamp(w * 0.04, 14, 40) + safeR;
  const my = clamp(h * 0.07, 16, 44) + safeB;
  const r0 = clamp(Math.min(w, h) * 0.088, 40, 54); // blink (throw)
  const r1 = clamp(Math.min(w, h) * 0.072, 34, 46); // slash
  const r2 = clamp(Math.min(w, h) * 0.06, 26, 36); // portal
  const b0 = { x: w - mx - r0, y: h - my - r0, r: r0 };
  const d01 = r0 + r1 + 10;
  const b1 = { x: b0.x - d01 * 0.78, y: b0.y - d01 * 0.62, r: r1 };
  const d12 = r1 + r2 + 8;
  const b2 = { x: b1.x - d12 * 0.72, y: b1.y - d12 * 0.72, r: r2 };
  // distance from the viewport bottom to the topmost point of the cluster —
  // anything the DOM places below this line would collide with the buttons
  const topFromBottom = my + r0 + d01 * 0.62 + r1;
  return { b0, b1, b2, topFromBottom };
}

export type Stick = { active: boolean; id: number; ox: number; oy: number; x: number; y: number; dx: number; dy: number; mag: number };

const newStick = (): Stick => ({ active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0, dx: 0, dy: 0, mag: 0 });

export type TouchButton = { id: string; x: number; y: number; r: number; pressed: boolean; pid: number; visible: boolean };

export class Input {
  keys = new Set<string>();
  moveX = 0;
  moveY = 0;
  aimX = 1;
  aimY = 0;
  hasAim = false; // true when the player is actively aiming (mouse or right stick)
  mouseX = 0;
  mouseY = 0;
  usingMouse = false;
  isTouch = false;

  // edge-triggered actions
  primaryQueued = false;
  secondaryQueued = false;
  primaryHeld = false;
  secondaryHeld = false;

  move = newStick();
  aim = newStick();
  buttons: TouchButton[] = [
    { id: 'blink', x: 0, y: 0, r: 46, pressed: false, pid: -1, visible: true },
    { id: 'slash', x: 0, y: 0, r: 38, pressed: false, pid: -1, visible: true },
    // portal interaction — hidden until the player stands on an ready exit
    { id: 'portal', x: 0, y: 0, r: 34, pressed: false, pid: -1, visible: false },
  ];
  private portalQueued = false;

  consumePortal() {
    const v = this.portalQueued;
    this.portalQueued = false;
    return v;
  }

  setPortalVisible(v: boolean) {
    const b = this.buttons[2];
    if (b && b.visible !== v) {
      b.visible = v;
      if (!v) {
        b.pid = -1;
        b.pressed = false;
      }
    }
  }

  onPause?: () => void;
  onAnyInput?: () => void;

  private el: HTMLElement | null = null;
  private w = 0;
  scale = 1;

  attach(el: HTMLElement) {
    this.el = el;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('contextmenu', this.onContext);
  }

  detach() {
    const el = this.el;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    if (el) {
      el.removeEventListener('pointerdown', this.onPointerDown);
      el.removeEventListener('contextmenu', this.onContext);
    }
  }

  resize(w: number, h: number, scale = 1) {
    this.w = w;
    this.scale = scale;
    // shared layout (see touchCluster) — responsive margins instead of the
    // old fixed 96px pad, and radii that scale with the SHORT side so short
    // landscape phones no longer get desktop-sized buttons
    const ins = readSafeInsets();
    const c = touchCluster(w, h, ins.b, ins.r);
    const b0 = this.buttons[0];
    const b1 = this.buttons[1];
    const b2 = this.buttons[2];
    b0.x = c.b0.x;
    b0.y = c.b0.y;
    b0.r = c.b0.r;
    b1.x = c.b1.x;
    b1.y = c.b1.y;
    b1.r = c.b1.r;
    b2.x = c.b2.x;
    b2.y = c.b2.y;
    b2.r = c.b2.r;
  }

  private onContext = (e: Event) => e.preventDefault();

  private onKeyDown = (e: KeyboardEvent) => {
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    if (this.keys.has(k)) return;
    this.keys.add(k);
    this.onAnyInput?.();
    if (k === 'k') {
      this.primaryQueued = true;
      this.primaryHeld = true;
    }
    if (k === 'j' || k === 'shift' || k === 'f') {
      this.secondaryQueued = true;
      this.secondaryHeld = true;
    }
    if (k === 'escape' || k === 'p') this.onPause?.();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    this.keys.delete(k);
    if (k === 'k') this.primaryHeld = false;
    if (k === 'j' || k === 'shift' || k === 'f') this.secondaryHeld = false;
  };

  private local(e: PointerEvent) {
    const r = this.el!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onPointerDown = (e: PointerEvent) => {
    if (!this.el) return;
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')) return;
    // UI overlays (menu, armory, guide, daily, auth) handle their own presses.
    // Anything inside one must never reach the game.
    if (tgt && tgt.closest('[data-uiblock]')) return;
    const p = this.local(e);
    this.onAnyInput?.();
    if (e.pointerType === 'mouse') {
      this.usingMouse = true;
      this.isTouch = false;
      this.mouseX = p.x / this.scale;
      this.mouseY = p.y / this.scale;
      this.hasAim = true;
      if (e.button === 0) {
        this.primaryQueued = true;
        this.primaryHeld = true;
      } else if (e.button === 2) {
        this.secondaryQueued = true;
        this.secondaryHeld = true;
      }
      e.preventDefault();
      return;
    }

    this.isTouch = true;
    // touch buttons first
    for (const b of this.buttons) {
      if (!b.visible) continue;
      if (b.pid === -1 && Math.hypot(p.x - b.x, p.y - b.y) < b.r * 1.35) {
        b.pid = e.pointerId;
        b.pressed = true;
        if (b.id === 'blink') {
          this.primaryQueued = true;
          this.primaryHeld = true;
        } else if (b.id === 'portal') {
          this.portalQueued = true;
        } else {
          this.secondaryQueued = true;
          this.secondaryHeld = true;
        }
        return;
      }
    }
    const leftSide = p.x < this.w * 0.46;
    const stick = leftSide ? this.move : this.aim;
    if (stick.active) return;
    stick.active = true;
    stick.id = e.pointerId;
    stick.ox = p.x;
    stick.oy = p.y;
    stick.x = p.x;
    stick.y = p.y;
    stick.dx = 0;
    stick.dy = 0;
    stick.mag = 0;
    if (!leftSide) {
      // tapping the right side also fires primary on release; mark start time
      (stick as Stick & { t0?: number; moved?: boolean }).t0 = performance.now();
      (stick as Stick & { t0?: number; moved?: boolean }).moved = false;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.el) return;
    const p = this.local(e);
    if (e.pointerType === 'mouse') {
      this.usingMouse = true;
      this.mouseX = p.x / this.scale;
      this.mouseY = p.y / this.scale;
      this.hasAim = true;
      return;
    }
    for (const stick of [this.move, this.aim]) {
      if (stick.active && stick.id === e.pointerId) {
        stick.x = p.x;
        stick.y = p.y;
        let dx = stick.x - stick.ox;
        let dy = stick.y - stick.oy;
        const max = 62;
        const m = Math.hypot(dx, dy);
        if (m > max) {
          // drag the origin along for a floating stick feel
          stick.ox += (dx / m) * (m - max);
          stick.oy += (dy / m) * (m - max);
          dx = stick.x - stick.ox;
          dy = stick.y - stick.oy;
        }
        const mag = Math.min(1, Math.hypot(dx, dy) / max);
        stick.dx = m > 0.001 ? dx / (Math.hypot(dx, dy) || 1) : 0;
        stick.dy = m > 0.001 ? dy / (Math.hypot(dx, dy) || 1) : 0;
        stick.mag = mag;
        const s = stick as Stick & { moved?: boolean };
        if (mag > 0.22) s.moved = true;
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) this.primaryHeld = false;
      if (e.button === 2) this.secondaryHeld = false;
      return;
    }
    for (const b of this.buttons) {
      if (b.pid === e.pointerId) {
        b.pid = -1;
        b.pressed = false;
        if (b.id === 'blink') this.primaryHeld = false;
        else if (b.id !== 'portal') this.secondaryHeld = false;
      }
    }
    for (const stick of [this.move, this.aim]) {
      if (stick.active && stick.id === e.pointerId) {
        if (stick === this.aim) {
          // aim-and-release: lifting the aim thumb always fires the primary action
          const s = stick as Stick & { t0?: number };
          if (performance.now() - (s.t0 ?? 0) < 3000) this.primaryQueued = true;
          this.primaryHeld = false;
        }
        stick.active = false;
        stick.id = -1;
        stick.mag = 0;
        stick.dx = 0;
        stick.dy = 0;
      }
    }
  };

  /** Called each frame before the update. */
  sample() {
    let mx = 0;
    let my = 0;
    const k = this.keys;
    if (k.has('a') || k.has('arrowleft') || k.has('q')) mx -= 1;
    if (k.has('d') || k.has('arrowright')) mx += 1;
    if (k.has('w') || k.has('arrowup') || k.has('z')) my -= 1;
    if (k.has('s') || k.has('arrowdown')) my += 1;
    const m = Math.hypot(mx, my);
    if (m > 0) {
      mx /= m;
      my /= m;
    }
    if (this.move.active && this.move.mag > 0.08) {
      mx = this.move.dx * this.move.mag;
      my = this.move.dy * this.move.mag;
    }
    this.moveX = mx;
    this.moveY = my;

    if (this.aim.active && this.aim.mag > 0.25) {
      this.aimX = this.aim.dx;
      this.aimY = this.aim.dy;
      this.hasAim = true;
      this.usingMouse = false;
    }
  }

  consumePrimary() {
    const v = this.primaryQueued;
    this.primaryQueued = false;
    return v;
  }

  consumeSecondary() {
    const v = this.secondaryQueued;
    this.secondaryQueued = false;
    return v;
  }

  clear() {
    this.keys.clear();
    this.primaryQueued = this.secondaryQueued = false;
    this.primaryHeld = this.secondaryHeld = false;
    this.move.active = false;
    this.aim.active = false;
    this.move.mag = this.aim.mag = 0;
    for (const b of this.buttons) {
      b.pressed = false;
      b.pid = -1;
    }
  }
}
