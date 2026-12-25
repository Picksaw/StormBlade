import { clamp, lerp, TAU } from './core';
import { drawShuriken } from './axe-path';
import { isBoss, isElite, type Enemy, type Game, type PropKind } from './engine';
import type { Input } from './input';
import { STR, type Lang } from './i18n';
import { HERO_SKINS, MAP_SKINS, rushBladeById, SWORD_SKINS, type HeroSkin, type MapSkin, type SwordSkin } from './skins';

const FONT = "700 16px 'Chakra Petch','Vazirmatn','Segoe UI',Tahoma,system-ui,sans-serif";
const CANVAS_FONT = "'Chakra Petch','Vazirmatn','Segoe UI',Tahoma,system-ui,sans-serif";

export class Renderer {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  scale = 1;
  dpr = 1;
  cssW = 0;
  cssH = 0;
  heroSkin: HeroSkin = HERO_SKINS[0];
  swordSkin: SwordSkin = SWORD_SKINS[0];
  /** Outlands worlds stretch the bg — bake without grid, draw it crisp in-world. */
  private bgNoGrid = false;
  mapSkin: MapSkin = MAP_SKINS[0];
  lang: Lang = 'en';

  private t() {
    return STR[this.lang];
  }
  private glowCache = new Map<string, HTMLCanvasElement>();
  private bg: HTMLCanvasElement | null = null;
  private bgPad = 60;
  private scan: CanvasPattern | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    const sc = document.createElement('canvas');
    sc.width = 4;
    sc.height = 4;
    const g = sc.getContext('2d')!;
    g.fillStyle = '#0a1030';
    g.fillRect(0, 0, 4, 1);
    this.scan = this.ctx.createPattern(sc, 'repeat');
  }

  resize(cssW: number, cssH: number, scale: number, dpr: number) {
    this.cssW = cssW;
    this.cssH = cssH;
    this.scale = scale;
    this.dpr = dpr;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.buildBg(cssW / scale, cssH / scale);
  }

  private glow(color: string) {
    let c = this.glowCache.get(color);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, color);
      grad.addColorStop(0.35, this.fade(color, 0.55));
      grad.addColorStop(1, this.fade(color, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      this.glowCache.set(color, c);
    }
    return c;
  }

  private _fire: HTMLCanvasElement | null = null;
  /** Cached amber→ember radial sprite (lava pools + danger-zone fields). */
  private fireSprite(): HTMLCanvasElement {
    if (!this._fire) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const g = c.getContext('2d')!;
      const fg = g.createRadialGradient(64, 64, 19, 64, 64, 64);
      fg.addColorStop(0, '#ffd166');
      fg.addColorStop(0.55, '#ff5c38');
      fg.addColorStop(1, 'rgba(120,20,10,0)');
      g.fillStyle = fg;
      g.fillRect(0, 0, 128, 128);
      this._fire = c;
    }
    return this._fire;
  }

  private puffCache: Record<string, HTMLCanvasElement> = {};
  /** Cached cloud puff sprites — one drawImage instead of two live gradients. */
  private puffSprite(kind: 'top' | 'shade'): HTMLCanvasElement {
    let c = this.puffCache[kind];
    if (!c) {
      c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const g = c.getContext('2d')!;
      if (kind === 'top') {
        const g1 = g.createRadialGradient(64, 48, 19, 64, 64, 64);
        g1.addColorStop(0, 'rgba(255,255,255,1)');
        g1.addColorStop(0.55, 'rgba(226,232,255,0.8)');
        g1.addColorStop(1, 'rgba(140,150,200,0)');
        g.fillStyle = g1;
      } else {
        const g2 = g.createRadialGradient(64, 93, 6, 64, 64, 51);
        g2.addColorStop(0, 'rgba(88,98,150,1)');
        g2.addColorStop(1, 'rgba(88,98,150,0)');
        g.fillStyle = g2;
      }
      g.fillRect(0, 0, 128, 128);
      this.puffCache[kind] = c;
    }
    return c;
  }

  private _vig: { w: number; h: number; g: CanvasGradient } | null = null;
  /** Cached full-screen vignette (pulse applied via globalAlpha). */
  private vignette(): CanvasGradient {
    if (!this._vig || this._vig.w !== this.cssW || this._vig.h !== this.cssH) {
      const g = this.ctx.createRadialGradient(
        this.cssW / 2,
        this.cssH / 2,
        Math.min(this.cssW, this.cssH) * 0.28,
        this.cssW / 2,
        this.cssH / 2,
        Math.max(this.cssW, this.cssH) * 0.75,
      );
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(2,2,10,1)');
      this._vig = { w: this.cssW, h: this.cssH, g };
    }
    return this._vig.g;
  }

  /** color → "r,g,b" (or the NUL sentinel for inputs the old regex left
   *  untouched). Parsing is pure per color string, so it is done once and
   *  reused; the alpha string is still built per call — alphas are
   *  continuous, so caching whole rgba() strings would grow unbounded. */
  private _fadeRgb = new Map<string, string>();

  private fade(color: string, a: number) {
    let rgb = this._fadeRgb.get(color);
    if (rgb === undefined) {
      if (this._fadeRgb.size >= 512) this._fadeRgb.clear();
      if (color.startsWith('#')) {
        const h = color.slice(1);
        const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
        const n = parseInt(f, 16);
        rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
      } else {
        const m = color.match(/rgba?\(([^)]+)\)/);
        if (m) {
          const parts = String(m[1]).split(',');
          rgb = `${parts[0]},${parts[1]},${parts[2]}`;
        } else {
          rgb = '\u0000'; // non-color input — old code returned it unchanged
        }
      }
      this._fadeRgb.set(color, rgb);
    }
    return rgb === '\u0000' ? color : `rgba(${rgb},${a})`;
  }

  /** Cheap camera-rect test — off-screen entities cost nothing to skip. */
  private vis(game: Game, x: number, y: number, pad = 70): boolean {
    const vw = game.viewW > 0 ? game.viewW : game.W;
    const vh = game.viewH > 0 ? game.viewH : game.H;
    return x >= game.camX - pad && x <= game.camX + vw + pad && y >= game.camY - pad && y <= game.camY + vh + pad;
  }

  /** Camera-rect test for world-space rectangles (edge bands, etc.). */
  private bandVis(game: Game, gx: number, gy: number, gw: number, gh: number): boolean {
    const vw = game.viewW > 0 ? game.viewW : game.W;
    const vh = game.viewH > 0 ? game.viewH : game.H;
    return gx < game.camX + vw && gx + gw > game.camX && gy < game.camY + vh && gy + gh > game.camY;
  }

  blob(x: number, y: number, r: number, color: string, alpha = 1) {
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.glow(color), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  setMap(ms: MapSkin) {
    this.mapSkin = ms;
    if (this.cssW > 0 && this.scale > 0) {
      this.buildBg(this.cssW / this.scale, this.cssH / this.scale);
    }
  }

  private buildBg(w: number, h: number) {
    const pad = this.bgPad;
    const c = document.createElement('canvas');
    const dpr = this.dpr;
    const s = this.scale;
    c.width = Math.max(1, Math.round((w + pad * 2) * s * dpr));
    c.height = Math.max(1, Math.round((h + pad * 2) * s * dpr));
    const g = c.getContext('2d')!;
    g.setTransform(s * dpr, 0, 0, s * dpr, pad * s * dpr, pad * s * dpr);

    const ms = this.mapSkin;
    if (ms.id === 'clouds') {
      // a whole other place: storm-blue heights, warm horizon, sun glow
      const sky = g.createLinearGradient(0, -pad, 0, h + pad);
      sky.addColorStop(0, '#0a1230');
      sky.addColorStop(0.45, '#1b2b5e');
      sky.addColorStop(0.78, '#43407c');
      sky.addColorStop(1, '#7a5f92');
      g.fillStyle = sky;
      g.fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
      const sun = g.createRadialGradient(w * 0.7, h * 0.16, 10, w * 0.7, h * 0.16, Math.max(w, h) * 0.55);
      sun.addColorStop(0, 'rgba(255,236,200,0.55)');
      sun.addColorStop(0.25, 'rgba(255,214,170,0.18)');
      sun.addColorStop(1, 'rgba(255,214,170,0)');
      g.fillStyle = sun;
      g.fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
      // far cloud banks sitting on the horizon
      for (let i = 0; i < 12; i++) {
        const cx = ((i * 0.6180339887) % 1) * (w + 200) - 100;
        const cy = h * (0.72 + ((i * 0.37) % 1) * 0.24);
        const r = 70 + ((i * 53) % 90);
        const bank = g.createRadialGradient(cx, cy - r * 0.2, r * 0.2, cx, cy, r);
        bank.addColorStop(0, 'rgba(232,238,255,0.5)');
        bank.addColorStop(0.6, 'rgba(178,190,235,0.24)');
        bank.addColorStop(1, 'rgba(140,152,205,0)');
        g.fillStyle = bank;
        g.beginPath();
        g.arc(cx, cy, r, 0, TAU);
        g.fill();
      }
      this.bg = c;
      return;
    }
    // void
    g.fillStyle = ms.bg0;
    g.fillRect(-pad, -pad, w + pad * 2, h + pad * 2);

    // arena floor
    const grad = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.72);
    grad.addColorStop(0, ms.floorCenter);
    grad.addColorStop(0.55, ms.floorMid);
    grad.addColorStop(1, ms.floorEdge);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    // grid (skipped for Outlands — drawn crisp in world space instead)
    if (!this.bgNoGrid) {
      const step = 60;
      g.lineWidth = 1;
      g.strokeStyle = ms.grid;
      g.beginPath();
      for (let x = step; x < w; x += step) {
        g.moveTo(x, 0);
        g.lineTo(x, h);
      }
      for (let y = step; y < h; y += step) {
        g.moveTo(0, y);
        g.lineTo(w, y);
      }
      g.stroke();
    }

    // cracks / runes
    g.strokeStyle = ms.cracks;
    g.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      g.beginPath();
      let x = Math.random() * w;
      let y = Math.random() * h;
      g.moveTo(x, y);
      for (let j = 0; j < 4; j++) {
        x += (Math.random() - 0.5) * 150;
        y += (Math.random() - 0.5) * 150;
        g.lineTo(x, y);
      }
      g.stroke();
    }

    // concentric arena rings
    g.strokeStyle = ms.rings;
    g.lineWidth = 2;
    for (let i = 1; i <= 3; i++) {
      g.beginPath();
      g.arc(w / 2, h / 2, Math.min(w, h) * 0.14 * i, 0, TAU);
      g.stroke();
    }

    // border
    g.strokeStyle = ms.borderOuter;
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, w - 3, h - 3);
    g.strokeStyle = ms.borderInner;
    g.lineWidth = 12;
    g.strokeRect(6, 6, w - 12, h - 12);

    this.bg = c;
  }

  // ------------------------------------------------------------------ draw
  /** Graphics panel: glow halos off → flat sprites (refreshed each frame). */
  glowFx = true;
  /** Graphics panel: enemy hit-flashes off (refreshed each frame). */
  flashFx = true;

  draw(game: Game, input: Input, uiAlpha: number) {
    this.glowFx = game.glowFx !== false;
    this.flashFx = game.flashFx !== false;
    const wantNoGrid = game.mode === 'outlands';
    if (game.mapSkin.id !== this.mapSkin.id || wantNoGrid !== this.bgNoGrid) {
      this.bgNoGrid = wantNoGrid;
      this.setMap(game.mapSkin);
    }
    // Outlands chest blades override the equipped skin for this run
    if (game.bladeId && game.bladeId !== this.swordSkin.id) {
      const picked = SWORD_SKINS.find((x) => x.id === game.bladeId);
      if (picked) this.swordSkin = picked;
    }
    const ctx = this.ctx;
    const s = this.scale;
    const dpr = this.dpr;
    const W = game.W;
    const H = game.H;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.mapSkin.bg0;
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    ctx.setTransform(s * dpr, 0, 0, s * dpr, game.shakeX * s * dpr, game.shakeY * s * dpr);
    // world camera — zero offset in screen-sized modes
    ctx.save();
    ctx.translate(-game.camX, -game.camY);
    if (this.bg) {
      if (game.mode === 'outlands') {
        // the world is larger than the viewport — stretch the map skin over it
        ctx.drawImage(this.bg, -this.bgPad, -this.bgPad, game.W + this.bgPad * 2, game.H + this.bgPad * 2);
      } else {
        ctx.drawImage(this.bg, -this.bgPad, -this.bgPad, this.bg.width / (s * dpr), this.bg.height / (s * dpr));
      }
    }

    if (game.mode === 'race') {
      ctx.save();
      const step = 60;
      const off = game.scrollOffset % step;
      ctx.strokeStyle = this.mapSkin.gridHot;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let y = off; y < H; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    this.drawWorldProps(game);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // ground rings
    ctx.globalCompositeOperation = 'lighter';
    for (const r of game.rings) {
      const t = r.life / r.max;
      ctx.globalAlpha = t * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * t + 0.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // lava pools sit on the floor, under everything else
    for (const p of game.lavaPools) {
      const k = clamp(p.life / p.max, 0, 1);
      const pulse = 0.75 + Math.sin(game.time * 9) * 0.25;
      ctx.globalCompositeOperation = 'lighter';
      this.blob(p.x, p.y, p.r * 1.25, '#ff5c38', 0.3 * k * pulse);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.55 * k;
      ctx.drawImage(this.fireSprite(), p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      ctx.globalAlpha = 0.8 * k;
      ctx.strokeStyle = '#ff8a3d';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.92 + Math.sin(game.time * 5) * 0.05), 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (game.mode === 'word') this.drawLexicon(game);

    // gems — rare premium pickup (shrunk by ~35% for elegance)
    for (const g of game.gems) {
      const bob = Math.sin(g.t * 3) * 5;
      const y = g.y + bob;
      const spin = g.t * 1.8;
      const pulse = 0.75 + Math.sin(g.t * 7) * 0.25;
      ctx.globalCompositeOperation = 'lighter';
      this.blob(g.x, y, 34 * pulse, '#7af5ff', 0.5);
      this.blob(g.x, y, 17, '#ffffff', 0.35);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.translate(g.x, y);
      ctx.rotate(spin);
      // faceted diamond
      ctx.fillStyle = '#bdf6ff';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(10, -2.6);
      ctx.lineTo(0, 13);
      ctx.lineTo(-10, -2.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-10, -2.6);
      ctx.lineTo(10, -2.6);
      ctx.moveTo(0, -13);
      ctx.lineTo(0, 13);
      ctx.stroke();
      ctx.restore();
      // orbiting sparkle ring
      ctx.strokeStyle = `rgba(122,245,255,${0.3 + pulse * 0.25})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 8]);
      ctx.lineDashOffset = -g.t * 45;
      ctx.beginPath();
      ctx.arc(g.x, y, 22, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    this.drawMarks(game);
    this.drawShards(game);
    this.drawPickups(game);
    this.drawOrbs(game);
    if (game.scrolling) this.drawObstacles(game);
    if (game.mode === 'rush') this.drawBladeDrops(game);
    this.drawTether(game);
    this.drawMechTelegraphs(game);
    for (const e of game.enemies) if (e.hp > 0 && this.vis(game, e.x, e.y, e.r * 3 + 60)) this.drawEnemy(ctx, e, game.time);
    this.drawProjectiles(game);
    this.drawPlayer(game, input);
    this.drawSword(game);
    this.drawSideSwords(game);

    // bolts + particles (additive)
    ctx.globalCompositeOperation = 'lighter';
    for (const b of game.bolts) {
      const t = b.life / b.max;
      ctx.globalAlpha = t;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * t;
      ctx.beginPath();
      ctx.moveTo(b.pts[0], b.pts[1]);
      for (let i = 2; i < b.pts.length; i += 2) ctx.lineTo(b.pts[i], b.pts[i + 1]);
      ctx.stroke();
      if (!game.lowFx) {
        ctx.globalAlpha = t * 0.5;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(0.6, b.width * t * 0.35);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    for (const p of game.particles) {
      if (!this.vis(game, p.x, p.y, 50)) continue;
      const t = clamp(p.life / p.max, 0, 1);
      if (p.kind === 1) {
        if (game.glowFx !== false && !game.lowFx) {
          this.blob(p.x, p.y, p.size * (0.5 + t) * 2.2, p.color, t * 0.75);
        } else {
          // flat dot — the cheap path when FX are cut
          ctx.globalAlpha = t * 0.8;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.5 + t), 0, TAU);
          ctx.fill();
        }
      } else if (p.kind === 0) {
        ctx.globalAlpha = t;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * t;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    for (const p of game.particles) {
      if (p.kind !== 2 || !this.vis(game, p.x, p.y, 50)) continue;
      const t = clamp(p.life / p.max, 0, 1);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(0, -p.size);
      ctx.lineTo(p.size * 0.86, p.size * 0.5);
      ctx.lineTo(-p.size * 0.86, p.size * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(180,220,255,0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // floating text
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of game.texts) {
      const k = clamp(t.life / t.max, 0, 1);
      const pop = 1 + (1 - k) * 0.2;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.font = `800 ${t.size * pop}px 'Chakra Petch','Segoe UI',system-ui,sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(4,6,18,0.85)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;

    // wave banner
    if (game.waveBanner > 0 && game.state === 'playing') {
      const k = clamp(game.waveBanner / 2, 0, 1);
      const a = Math.min(1, k * 2.4) * Math.min(1, (2 - game.waveBanner) * 4);
      ctx.globalAlpha = a;
      ctx.font = `800 44px ${CANVAS_FONT}`;
      ctx.fillStyle = '#79f2ff';
      ctx.strokeStyle = 'rgba(4,6,18,0.9)';
      ctx.lineWidth = 8;
      const vw = game.viewW > 0 ? game.viewW : W;
      const vh = game.viewH > 0 ? game.viewH : H;
      const bx = game.camX + vw / 2;
      const y = game.camY + vh * 0.28;
      ctx.strokeText(game.waveBannerText, bx, y);
      ctx.fillText(game.waveBannerText, bx, y);
      ctx.globalAlpha = a * 0.8;
      ctx.font = `600 15px ${CANVAS_FONT}`;
      ctx.fillStyle = '#a97bff';
      ctx.fillText(this.t().stormRises, bx, y + 34);
      ctx.globalAlpha = 1;
    }

    this.drawChests(game);
    this.drawHints(game, input);
    this.drawBossBar(game);
    ctx.restore();

    // ---- screen-space overlays
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (game.flash > 0.01 && !game.reducedFx && game.flashFx !== false) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp(game.flash, 0, 1) * 0.5;
      ctx.fillStyle = game.flashColor;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // vignette + danger
    const lowHp = game.state === 'playing' && game.hp <= 2 ? (game.hp <= 1 ? 0.55 : 0.3) : 0;
    // reduced motion: static low-HP warning, no pulsing, no hurt flash
    const dangerPulse = lowHp * (game.reducedFx ? 0.6 : 0.65 + Math.sin(game.time * 6) * 0.35);
    const hurt = game.reducedFx ? 0 : game.hurtFlash;
    ctx.globalAlpha = 0.72 + game.vignettePulse * 0.15;
    ctx.fillStyle = this.vignette();
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    ctx.globalAlpha = 1;

    if (dangerPulse > 0 || hurt > 0) {
      const a = Math.max(dangerPulse * 0.5, hurt * 0.5);
      const dv = ctx.createRadialGradient(
        this.cssW / 2,
        this.cssH / 2,
        Math.min(this.cssW, this.cssH) * 0.2,
        this.cssW / 2,
        this.cssH / 2,
        Math.max(this.cssW, this.cssH) * 0.62,
      );
      dv.addColorStop(0, 'rgba(255,40,80,0)');
      dv.addColorStop(1, `rgba(255,40,80,${a})`);
      ctx.fillStyle = dv;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
    }

    if (game.overcharge > 0) {
      const a = 0.10 + Math.sin(game.time * 9) * 0.03;
      const ov = ctx.createRadialGradient(
        this.cssW / 2,
        this.cssH / 2,
        Math.min(this.cssW, this.cssH) * 0.25,
        this.cssW / 2,
        this.cssH / 2,
        Math.max(this.cssW, this.cssH) * 0.7,
      );
      ov.addColorStop(0, 'rgba(255,209,102,0)');
      ov.addColorStop(1, `rgba(255,180,60,${a})`);
      ctx.fillStyle = ov;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
    }

    // scanlines for texture
    if (this.scan) {
      ctx.globalAlpha = 0.05;
      ctx.fillStyle = this.scan;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
      ctx.globalAlpha = 1;
    }

    if (input.isTouch && uiAlpha > 0.01) this.drawTouchUI(game, input, uiAlpha);
  }

  private drawMarks(game: Game) {
    const ctx = this.ctx;
    const ms = this.mapSkin;
    for (const m of game.marks) {
      const t = m.t / m.dur;
      const pulse = 0.5 + Math.sin(m.t * 26) * 0.5;
      ctx.globalCompositeOperation = 'lighter';
      this.blob(m.x, m.y, 30 + t * 22, ms.enemyAccent, 0.22 + pulse * 0.25);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = this.fade(ms.ringColor, 0.35 + pulse * 0.5);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 10 + (1 - t) * 30, 0, TAU);
      ctx.stroke();
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.t * 3);
      ctx.strokeStyle = this.fade(ms.ringColor, 0.5 + pulse * 0.4);
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, 18, (i * TAU) / 3, (i * TAU) / 3 + 1);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawShards(game: Game) {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    for (const s of game.shards) {
      if (!this.vis(game, s.x, s.y, 40)) continue;
      const p = 0.7 + Math.sin(s.t * 12) * 0.3;
      this.blob(s.x, s.y, 11 * p, '#79f2ff', 0.55);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.t * 5);
      ctx.fillStyle = '#dffaff';
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(3, 0);
      ctx.lineTo(0, 5);
      ctx.lineTo(-3, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawPickups(game: Game) {
    const ctx = this.ctx;
    for (const p of game.pickups) {
      if (!this.vis(game, p.x, p.y, 70)) continue;
      const bob = Math.sin(p.t * 5) * 3;
      const fade = p.life < 3 ? 0.4 + Math.sin(p.t * 20) * 0.4 : 1;
      ctx.globalAlpha = fade;
      ctx.globalCompositeOperation = 'lighter';
      this.blob(p.x, p.y + bob, 24, '#7dffb2', 0.5);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.fillStyle = '#7dffb2';
      ctx.strokeStyle = '#0a2a1c';
      ctx.lineWidth = 2;
      const r = 8;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.75);
      ctx.bezierCurveTo(-r * 1.5, -r * 0.2, -r * 0.6, -r * 1.2, 0, -r * 0.4);
      ctx.bezierCurveTo(r * 0.6, -r * 1.2, r * 1.5, -r * 0.2, 0, r * 0.75);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  private drawOrbs(game: Game) {
    const ctx = this.ctx;
    for (const o of game.orbs) {
      if (!this.vis(game, o.x, o.y, 60)) continue;
      const bob = Math.sin(o.t * 4 + o.x * 0.01) * 4;
      const y = o.y + bob;
      const fadeK = o.life < 2 ? 0.45 + Math.sin(o.t * 18) * 0.35 : 1;
      const col =
        o.kind === 'might'
          ? '#ff8a3d'
          : o.kind === 'zap' || o.kind === 'blink_free'
            ? '#79f2ff'
            : o.kind === 'speed_boost'
              ? '#6dffb0'
              : o.kind === 'slow_mo'
                ? '#c9a6ff'
                : o.kind === 'hyper_speed'
                  ? '#ff4d6d'
                  : o.kind === 'ghost_pass'
                    ? '#f0a0ff'
                    : o.kind === 'magnet'
                      ? '#b6ff5c'
                      : o.kind === 'shield_orb'
                        ? '#7af5ff'
                        : o.kind === 'tri'
                          ? '#52e3ff'
                          : o.kind === 'freeze'
                            ? '#a0f0ff'
                            : o.kind === 'score2x'
                              ? '#ffae52'
                              : '#ffd166';
      ctx.globalAlpha = fadeK;
      // ground marker
      ctx.strokeStyle = this.fade(col, 0.45);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(o.x, o.y + 17, 17, 6, 0, 0, TAU);
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      this.blob(o.x, y, 32 + Math.sin(o.t * 6) * 4, col, 0.55);
      ctx.globalCompositeOperation = 'source-over';
      // core + shell
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(o.x, y, 9, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(o.x, y, 13.5, 0, TAU);
      ctx.stroke();
      // icon
      ctx.save();
      ctx.translate(o.x, y);
      if (o.kind === 'might') {
        ctx.rotate(o.t * 1.5);
        ctx.strokeStyle = '#8a4a12';
        ctx.lineWidth = 2.2;
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 4);
          ctx.beginPath();
          ctx.moveTo(0, -6.5);
          ctx.lineTo(0, 6.5);
          ctx.stroke();
        }
      } else if (o.kind === 'zap') {
        ctx.fillStyle = '#0d4a5c';
        ctx.beginPath();
        ctx.moveTo(2.4, -7);
        ctx.lineTo(-3.4, 0.6);
        ctx.lineTo(-0.4, 0.6);
        ctx.lineTo(-2.4, 7);
        ctx.lineTo(3.4, -0.6);
        ctx.lineTo(0.4, -0.6);
        ctx.closePath();
        ctx.fill();
      } else if (o.kind === 'surge') {
        ctx.strokeStyle = '#6b520a';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-5, -1);
        ctx.lineTo(0, -6.5);
        ctx.lineTo(5, -1);
        ctx.moveTo(-5, 4.5);
        ctx.lineTo(0, -1);
        ctx.lineTo(5, 4.5);
        ctx.stroke();
      } else if (o.kind === 'tri') {
        ctx.strokeStyle = '#0e3a4a';
        ctx.lineWidth = 2.0;
        for (const ang of [-0.65, 0, 0.65]) {
          ctx.save();
          ctx.rotate(ang - Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, -2);
          ctx.lineTo(0, -7.5);
          ctx.stroke();
          ctx.restore();
        }
      } else if (o.kind === 'freeze') {
        ctx.rotate(o.t * 0.8);
        ctx.strokeStyle = '#124254';
        ctx.lineWidth = 1.8;
        for (let i = 0; i < 3; i++) {
          ctx.rotate(Math.PI / 3);
          ctx.beginPath();
          ctx.moveTo(-6.5, 0);
          ctx.lineTo(6.5, 0);
          ctx.stroke();
        }
      } else if (o.kind === 'score2x') {
        ctx.font = `900 10px ${CANVAS_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#61350a';
        ctx.fillText('2X', 0, 0.8);
      } else if (o.kind === 'blink_free') {
        ctx.strokeStyle = '#08485e';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#08485e';
        ctx.font = `800 9px ${CANVAS_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('0', 0, 0.5);
      } else if (o.kind === 'speed_boost') {
        ctx.strokeStyle = '#0e522e';
        ctx.lineWidth = 2.2;
        for (const dx of [-3, 3]) {
          ctx.beginPath();
          ctx.moveTo(dx - 3, -4);
          ctx.lineTo(dx + 2, 0);
          ctx.lineTo(dx - 3, 4);
          ctx.stroke();
        }
      } else if (o.kind === 'slow_mo') {
        ctx.strokeStyle = '#391a61';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-4.5, -5);
        ctx.lineTo(4.5, -5);
        ctx.moveTo(-4.5, 5);
        ctx.lineTo(4.5, 5);
        ctx.moveTo(-3.5, -5);
        ctx.lineTo(3.5, 5);
        ctx.moveTo(3.5, -5);
        ctx.lineTo(-3.5, 5);
        ctx.stroke();
      } else if (o.kind === 'hyper_speed') {
        ctx.strokeStyle = '#5e0b1c';
        ctx.lineWidth = 2.2;
        for (const dx of [-4, 0, 4]) {
          ctx.beginPath();
          ctx.moveTo(dx - 2.5, -4);
          ctx.lineTo(dx + 2.5, 0);
          ctx.lineTo(dx - 2.5, 4);
          ctx.stroke();
        }
      } else if (o.kind === 'ghost_pass') {
        // little ghost silhouette
        ctx.fillStyle = '#6b1e78';
        ctx.beginPath();
        ctx.arc(0, -1.5, 5, Math.PI, 0);
        ctx.lineTo(5, 5);
        ctx.lineTo(2.5, 2.8);
        ctx.lineTo(0, 5);
        ctx.lineTo(-2.5, 2.8);
        ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.fill();
      } else if (o.kind === 'magnet') {
        // horseshoe magnet
        ctx.strokeStyle = '#2c5c0d';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0.5, 4.6, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-4.6, 0.5);
        ctx.lineTo(-4.6, 5);
        ctx.moveTo(4.6, 0.5);
        ctx.lineTo(4.6, 5);
        ctx.stroke();
      } else if (o.kind === 'shield_orb') {
        ctx.fillStyle = '#0c4a56';
        ctx.beginPath();
        ctx.moveTo(0, -6.5);
        ctx.lineTo(5.5, -3.5);
        ctx.lineTo(5.5, 1.5);
        ctx.quadraticCurveTo(5.5, 5.5, 0, 7);
        ctx.quadraticCurveTo(-5.5, 5.5, -5.5, 1.5);
        ctx.lineTo(-5.5, -3.5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  /** Lexicon: centre word, scattered letter runes, and the eraser rune. */
  private drawLexicon(game: Game) {
    const ctx = this.ctx;
    const ms = this.mapSkin;
    const t = this.t();
    const cx = game.W / 2;
    // lift the word above the HUD's reach on short screens
    const cy = game.H * 0.44;

    /* ---- the target word in the middle of the arena ---- */
    if (game.wordTarget) {
      const chars = game.wordTarget.split('');
      // Persian reads right-to-left, so slot 0 must sit on the RIGHT
      const rtl = this.lang === 'fa';
      const size = 46;
      const gap = size * 1.35;
      const totalW = chars.length * gap;
      const startX = cx - totalW / 2 + gap / 2;
      const slotX = (i: number) => (rtl ? startX + (chars.length - 1 - i) * gap : startX + i * gap);

      // backing card — the word never sits naked under the interface
      const cardW = totalW + 44;
      const cardTop = cy - size * 1.06;
      const cardH = size * 1.06 + size * 0.78 + 62;
      const cardR = 16;
      const cardL = cx - cardW / 2;
      ctx.fillStyle = 'rgba(5,8,20,0.82)';
      ctx.strokeStyle = this.fade(ms.borderOuter, 0.55);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cardL + cardR, cardTop);
      ctx.lineTo(cardL + cardW - cardR, cardTop);
      ctx.quadraticCurveTo(cardL + cardW, cardTop, cardL + cardW, cardTop + cardR);
      ctx.lineTo(cardL + cardW, cardTop + cardH - cardR);
      ctx.quadraticCurveTo(cardL + cardW, cardTop + cardH, cardL + cardW - cardR, cardTop + cardH);
      ctx.lineTo(cardL + cardR, cardTop + cardH);
      ctx.quadraticCurveTo(cardL, cardTop + cardH, cardL, cardTop + cardH - cardR);
      ctx.lineTo(cardL, cardTop + cardR);
      ctx.quadraticCurveTo(cardL, cardTop, cardL + cardR, cardTop);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.globalCompositeOperation = 'lighter';
      this.blob(cx, cy, totalW * 0.75, ms.borderOuter, 0.14);
      ctx.globalCompositeOperation = 'source-over';

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      chars.forEach((ch, i) => {
        const solved = i < game.wordTyped.length;
        const correct = solved && game.wordTyped[i] === ch;
        const x = slotX(i);
        // slot plate
        ctx.fillStyle = solved ? (correct ? 'rgba(20,60,40,0.75)' : 'rgba(70,18,24,0.8)') : 'rgba(8,12,26,0.7)';
        ctx.strokeStyle = solved ? (correct ? '#7dffb2' : '#ff4d6d') : this.fade(ms.borderOuter, 0.5);
        ctx.lineWidth = 2.5;
        const w = size * 0.95;
        const h = size * 1.24;
        const rx = x - w / 2;
        const ry = cy - size * 0.62;
        const rr = 8;
        // manual rounded rect (ctx.roundRect isn't available everywhere)
        ctx.beginPath();
        ctx.moveTo(rx + rr, ry);
        ctx.lineTo(rx + w - rr, ry);
        ctx.quadraticCurveTo(rx + w, ry, rx + w, ry + rr);
        ctx.lineTo(rx + w, ry + h - rr);
        ctx.quadraticCurveTo(rx + w, ry + h, rx + w - rr, ry + h);
        ctx.lineTo(rx + rr, ry + h);
        ctx.quadraticCurveTo(rx, ry + h, rx, ry + h - rr);
        ctx.lineTo(rx, ry + rr);
        ctx.quadraticCurveTo(rx, ry, rx + rr, ry);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // letter: revealed once solved, otherwise the requested glyph in outline
        ctx.font = `800 ${size * 0.72}px ${CANVAS_FONT}`;
        if (solved) {
          ctx.fillStyle = correct ? '#bfffe0' : '#ffc0cb';
          ctx.fillText(game.wordTyped[i], x, cy);
        } else {
          ctx.fillStyle = this.fade(ms.borderOuter, 0.9);
          ctx.fillText(ch, x, cy);
        }
      });

      // progress underline
      const k = clamp(game.wordTyped.length / chars.length, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(cx - totalW / 2, cy + size * 0.78, totalW, 4);
      ctx.fillStyle = '#7dffb2';
      ctx.fillRect(cx - totalW / 2, cy + size * 0.78, totalW * k, 4);

      // countdown bar right under the word, so you never look away
      const limit = game.wordLimit();
      const left = Math.max(0, limit - game.wordTimer);
      const tk = clamp(left / limit, 0, 1);
      const low = left <= 4;
      const barW = totalW;
      const barY = cy + size * 0.78 + 12;
      ctx.fillStyle = 'rgba(6,10,22,0.8)';
      ctx.fillRect(cx - barW / 2 - 1, barY - 1, barW + 2, 8);
      ctx.fillStyle = low ? '#ff4d6d' : tk < 0.5 ? '#ffd166' : '#7dffb2';
      ctx.globalAlpha = low ? 0.6 + Math.sin(game.time * 14) * 0.4 : 1;
      ctx.fillRect(cx - barW / 2, barY, barW * tk, 6);
      ctx.globalAlpha = 1;
      // seconds readout
      ctx.textAlign = 'center';
      ctx.font = `800 15px ${CANVAS_FONT}`;
      ctx.strokeStyle = 'rgba(4,6,18,0.9)';
      ctx.lineWidth = 5;
      ctx.strokeText(`${left.toFixed(1)}s`, cx, barY + 24);
      ctx.fillStyle = low ? '#ff8fa3' : '#bfffe0';
      ctx.fillText(`${left.toFixed(1)}s`, cx, barY + 24);

      // solved / failed tally above the word
      ctx.font = `800 13px ${CANVAS_FONT}`;
      const tally = `✓ ${game.wordsDone}    ✕ ${game.wordsFailed}`;
      ctx.strokeStyle = 'rgba(4,6,18,0.9)';
      ctx.lineWidth = 5;
      ctx.strokeText(tally, cx, cy - size * 1.15);
      ctx.fillStyle = '#9fd8ff';
      ctx.fillText(tally, cx, cy - size * 1.15);

      // persistent sudden-death badge once timers are halved
      if (game.wordHalved) {
        ctx.font = `800 11px ${CANVAS_FONT}`;
        const tag = `⚡ ${t.halvedTag} ⚡`;
        ctx.globalAlpha = 0.75 + Math.sin(game.time * 6) * 0.25;
        ctx.strokeStyle = 'rgba(4,6,18,0.9)';
        ctx.lineWidth = 4;
        ctx.strokeText(tag, cx, cy - size * 1.5);
        ctx.fillStyle = '#ff4d6d';
        ctx.fillText(tag, cx, cy - size * 1.5);
        ctx.globalAlpha = 1;
      }
    }

    /* ---- scattered letter runes ---- */
    for (const l of game.letters) {
      if (l.taken) continue;
      const bad = !!l.imposter;
      const bob = Math.sin(l.t * (bad ? 5.2 : 3.4) + l.x * 0.02) * (bad ? 7 : 5);
      const y = l.y + bob;
      const col = bad ? '#ff4d6d' : ms.borderOuter;
      ctx.globalCompositeOperation = 'lighter';
      this.blob(l.x, y, (bad ? 44 : 38) + Math.sin(l.t * 6) * 4, col, bad ? 0.6 : 0.45);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.translate(l.x, y);
      ctx.rotate(bad ? l.t * 1.4 : Math.sin(l.t * 1.2) * 0.12);
      ctx.fillStyle = bad ? 'rgba(40,6,14,0.92)' : 'rgba(6,10,22,0.88)';
      ctx.strokeStyle = col;
      ctx.lineWidth = bad ? 3.5 : 3;
      ctx.beginPath();
      if (bad) {
        // jagged 8-point spike plate — instantly reads as "do not touch"
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU - Math.PI / 2;
          const rr = i % 2 === 0 ? 30 : 19;
          const px = Math.cos(a) * rr;
          const py = Math.sin(a) * rr;
          i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
        }
      } else {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU - Math.PI / 2;
          const px = Math.cos(a) * 27;
          const py = Math.sin(a) * 27;
          i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
        }
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // glyph
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 28px ${CANVAS_FONT}`;
      ctx.strokeStyle = 'rgba(4,6,18,0.9)';
      ctx.lineWidth = 5;
      ctx.strokeText(l.ch, l.x, y + 1);
      ctx.fillStyle = bad ? '#ffc0cb' : '#ffffff';
      ctx.fillText(l.ch, l.x, y + 1);
      // ground marker
      ctx.strokeStyle = this.fade(col, bad ? 0.5 : 0.3);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(l.x, l.y + 30, 18, 6, 0, 0, TAU);
      ctx.stroke();
    }

    /* ---- eraser rune (slash it) ---- */
    const er = game.eraser;
    const pulse = 0.7 + Math.sin(er.t * 4) * 0.3;
    const hot = er.flash > 0.05;
    ctx.globalCompositeOperation = 'lighter';
    this.blob(er.x, er.y, er.r * (hot ? 3.4 : 2.3), '#ff4d6d', (hot ? 0.7 : 0.32) * pulse);
    ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.translate(er.x, er.y);
    ctx.rotate(er.t * 0.7);
    ctx.fillStyle = 'rgba(38,8,16,0.9)';
    ctx.strokeStyle = hot ? '#ffffff' : '#ff4d6d';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const rr = er.r * (i % 2 === 0 ? 1 : 0.72);
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // X glyph
    ctx.strokeStyle = hot ? '#ffffff' : '#ff9ec4';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(er.x - 12, er.y - 12);
    ctx.lineTo(er.x + 12, er.y + 12);
    ctx.moveTo(er.x + 12, er.y - 12);
    ctx.lineTo(er.x - 12, er.y + 12);
    ctx.stroke();
    // label
    ctx.textAlign = 'center';
    ctx.font = `800 10px ${CANVAS_FONT}`;
    ctx.strokeStyle = 'rgba(4,6,18,0.9)';
    ctx.lineWidth = 4;
    ctx.strokeText(t.eraserLabel, er.x, er.y + er.r + 16);
    ctx.fillStyle = '#ff9ec4';
    ctx.fillText(t.eraserLabel, er.x, er.y + er.r + 16);

    /* ---- phase / solved banner ---- */
    if (game.wordBanner > 0) {
      const a = Math.min(1, game.wordBanner * 1.6);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.font = `800 34px ${CANVAS_FONT}`;
      ctx.strokeStyle = 'rgba(4,6,18,0.92)';
      ctx.lineWidth = 8;
      ctx.strokeText(game.wordBannerText, cx, game.H * 0.2);
      ctx.fillStyle = game.wordBannerColor;
      ctx.fillText(game.wordBannerText, cx, game.H * 0.2);
      ctx.globalAlpha = 1;
    }
  }

  private drawBladeDrops(game: Game) {
    const ctx = this.ctx;
    for (const d of game.bladeDrops) {
      const b = rushBladeById(d.id);
      const bob = Math.sin(d.t * 4) * 3;
      const y = d.y + bob;
      ctx.globalCompositeOperation = 'lighter';
      this.blob(d.x, y, 40 + Math.sin(d.t * 7) * 5, b.glow, 0.55);
      ctx.globalCompositeOperation = 'source-over';
      // pickup halo
      ctx.strokeStyle = this.fade(b.glow, 0.75);
      ctx.lineWidth = 2.5;
      ctx.setLineDash([9, 8]);
      ctx.lineDashOffset = -d.t * 40;
      ctx.beginPath();
      ctx.arc(d.x, y, 24, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // the blade itself, slowly spinning — draws the correct shape per type
      ctx.save();
      ctx.translate(d.x, y);
      ctx.rotate(d.t * 1.6);
      ctx.fillStyle = b.blade;
      ctx.strokeStyle = b.glow;
      ctx.lineWidth = 2;
      if (b.type === 'axe') {
        // shuriken
        drawShuriken(ctx, 0.55);
        ctx.lineJoin = 'miter';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = b.guard;
        ctx.beginPath();
        ctx.arc(0, 0, 2.2, 0, TAU);
        ctx.fill();
      } else if (b.type === 'katana') {
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.quadraticCurveTo(11, -4, -8, -2);
        ctx.lineTo(-8, 2);
        ctx.quadraticCurveTo(11, 3, 22, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'dagger') {
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(5, -3.5);
        ctx.lineTo(-8, -2.5);
        ctx.lineTo(-8, 2.5);
        ctx.lineTo(5, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'spear') {
        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(14, -4);
        ctx.lineTo(8, -2.5);
        ctx.lineTo(8, 2.5);
        ctx.lineTo(14, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = b.grip;
        ctx.fillRect(-16, -1.5, 24, 3);
      } else if (b.type === 'great') {
        ctx.beginPath();
        ctx.moveTo(18, -5);
        ctx.lineTo(16, 0);
        ctx.lineTo(18, 5);
        ctx.lineTo(-8, 6.5);
        ctx.lineTo(-8, -6.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'saber') {
        ctx.beginPath();
        ctx.moveTo(20, -0.5);
        ctx.quadraticCurveTo(8, -6, -8, -3);
        ctx.lineTo(-8, 2);
        ctx.quadraticCurveTo(8, 3, 20, -0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // longsword fallback
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.lineTo(9, -4.5);
        ctx.lineTo(-11, -3);
        ctx.lineTo(-11, 3);
        ctx.lineTo(9, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      // reach tag
      ctx.font = `800 9px ${CANVAS_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const t = this.t();
      const tag = b.reach >= 1.4 ? t.reachLong : b.reach <= 0.75 ? t.reachShort : t.reachMid;
      ctx.strokeStyle = 'rgba(4,6,18,0.9)';
      ctx.lineWidth = 4;
      ctx.strokeText(tag, d.x, y + 38);
      ctx.fillStyle = b.glow;
      ctx.fillText(tag, d.x, y + 38);
    }
  }

  private drawObstacles(game: Game) {
    const ctx = this.ctx;
    const ms = this.mapSkin;
    for (const o of game.obstacles) {
      if (o.dead) continue;
      if (o.kind === 'wall_gap') {
        const h = o.h;
        ctx.fillStyle = ms.floorCenter;
        ctx.strokeStyle = ms.borderOuter;
        ctx.lineWidth = 3;
        if (o.gapX > 0) {
          ctx.fillRect(0, o.y, o.gapX, h);
          ctx.strokeRect(0, o.y, o.gapX, h);
        }
        const rightX = o.gapX + o.gapW;
        if (rightX < game.W) {
          ctx.fillRect(rightX, o.y, game.W - rightX, h);
          ctx.strokeRect(rightX, o.y, game.W - rightX, h);
        }
        ctx.globalCompositeOperation = 'lighter';
        this.blob(o.gapX, o.y + h / 2, 28, ms.enemyAccent, 0.4);
        this.blob(rightX, o.y + h / 2, 28, ms.enemyAccent, 0.4);
        ctx.globalCompositeOperation = 'source-over';
      } else if (o.kind === 'laser_gate') {
        const cy = o.y + o.h / 2;
        const pulse = 0.75 + Math.sin(game.time * 16) * 0.25;
        // emitter pylons
        ctx.fillStyle = ms.enemyBody;
        ctx.strokeStyle = o.gateOpen ? 'rgba(140,255,190,0.85)' : '#ff2e55';
        ctx.lineWidth = 3;
        ctx.fillRect(0, o.y - 8, 30, o.h + 16);
        ctx.strokeRect(0, o.y - 8, 30, o.h + 16);
        ctx.fillRect(game.W - 30, o.y - 8, 30, o.h + 16);
        ctx.strokeRect(game.W - 30, o.y - 8, 30, o.h + 16);

        if (!o.gateOpen) {
          // DANGER: thick, layered, unmistakably red beam
          ctx.globalCompositeOperation = 'lighter';
          this.blob((game.W) / 2, cy, game.W * 0.55, '#ff2e55', 0.22 * pulse);
          ctx.strokeStyle = '#ff2e55';
          ctx.lineWidth = 22 * pulse;
          ctx.globalAlpha = 0.35;
          ctx.beginPath();
          ctx.moveTo(30, cy);
          ctx.lineTo(game.W - 30, cy);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = '#ff5c7a';
          ctx.lineWidth = 11;
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
          // hazard chevrons so it reads instantly
          ctx.fillStyle = '#ffd166';
          for (let hx = 46; hx < game.W - 46; hx += 90) {
            ctx.beginPath();
            ctx.moveTo(hx, cy - 13);
            ctx.lineTo(hx + 11, cy);
            ctx.lineTo(hx, cy + 13);
            ctx.closePath();
            ctx.fill();
          }
          // emitter cores
          ctx.globalCompositeOperation = 'lighter';
          this.blob(30, cy, 34, '#ff2e55', 0.75);
          this.blob(game.W - 30, cy, 34, '#ff2e55', 0.75);
          ctx.globalCompositeOperation = 'source-over';
        } else {
          // SAFE: clearly green dashed "pass now" corridor
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = '#4dff9e';
          ctx.lineWidth = 6;
          ctx.globalAlpha = 0.5;
          ctx.setLineDash([18, 14]);
          ctx.lineDashOffset = -game.time * 90;
          ctx.beginPath();
          ctx.moveTo(30, cy);
          ctx.lineTo(game.W - 30, cy);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
          this.blob(30, cy, 26, '#4dff9e', 0.55);
          this.blob(game.W - 30, cy, 26, '#4dff9e', 0.55);
          ctx.globalCompositeOperation = 'source-over';
        }
        // countdown pip showing when the beam flips
        if (o.gatePeriod) {
          const k = clamp((o.gateT || 0) / o.gatePeriod, 0, 1);
          ctx.strokeStyle = o.gateOpen ? 'rgba(120,255,180,0.9)' : 'rgba(255,180,190,0.9)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(game.W / 2, cy, 15, -Math.PI / 2, -Math.PI / 2 + TAU * k);
          ctx.stroke();
        }
      } else if (o.kind === 'spike_block') {
        ctx.fillStyle = ms.enemyBody;
        ctx.strokeStyle = ms.enemyAccent;
        ctx.lineWidth = 3;
        ctx.fillRect(o.x, o.y, o.w, o.h);
        ctx.strokeRect(o.x, o.y, o.w, o.h);
        ctx.fillStyle = ms.enemyAccent;
        const count = Math.floor(o.w / 20);
        for (let i = 0; i < count; i++) {
          const sx = o.x + 10 + i * 20;
          ctx.beginPath();
          ctx.moveTo(sx - 6, o.y);
          ctx.lineTo(sx, o.y - 8);
          ctx.lineTo(sx + 6, o.y);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = ms.enemyBody;
        ctx.strokeStyle = ms.enemyAccent;
        ctx.lineWidth = 4;
        if (o.gapX > 0) {
          ctx.fillRect(0, o.y, o.gapX, o.h);
          ctx.strokeRect(0, o.y, o.gapX, o.h);
        }
        const rightX = o.gapX + o.gapW;
        if (rightX < game.W) {
          ctx.fillRect(rightX, o.y, game.W - rightX, o.h);
          ctx.strokeRect(rightX, o.y, game.W - rightX, o.h);
        }
      }

      // Blade Rush: white impact flash + a slim HP bar so you can read durability
      if (game.mode === 'rush' && o.maxHp) {
        if (o.flash && o.flash > 0.05) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = o.flash * 0.5;
          ctx.fillStyle = '#ffffff';
          if (o.kind === 'spike_block') ctx.fillRect(o.x, o.y, o.w, o.h);
          else ctx.fillRect(0, o.y, game.W, o.h);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        }
        const k = clamp((o.hp ?? 0) / o.maxHp, 0, 1);
        const bw = o.kind === 'spike_block' ? o.w * 0.7 : 150;
        const bx = (o.kind === 'spike_block' ? o.x + o.w / 2 : game.W / 2) - bw / 2;
        const by = o.y - 11;
        ctx.fillStyle = 'rgba(6,8,20,0.8)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
        ctx.fillStyle = k > 0.5 ? '#7dffb2' : k > 0.25 ? '#ffd166' : '#ff4d6d';
        ctx.fillRect(bx, by, bw * k, 4);
      }
    }
  }

  private drawTether(game: Game) {
    const s = game.sw;
    if (s.state === 'held') return;
    const ctx = this.ctx;
    const d = Math.hypot(s.x - game.px, s.y - game.py);
    const segs = clamp(Math.floor(d / 30) + 2, 3, 18);
    ctx.globalCompositeOperation = 'lighter';
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      ctx.moveTo(game.px, game.py);
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        const nx = -(s.y - game.py) / (d || 1);
        const ny = (s.x - game.px) / (d || 1);
        const j = i === segs ? 0 : Math.sin(t * 9 + game.time * 22 + pass * 2) * 9 * Math.sin(t * Math.PI);
        ctx.lineTo(lerp(game.px, s.x, t) + nx * j, lerp(game.py, s.y, t) + ny * j);
      }
      ctx.strokeStyle = pass === 0 ? this.fade(this.swordSkin.glow, 0.35) : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = pass === 0 ? 3 : 1.2;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawProjectiles(game: Game) {
    const ctx = this.ctx;
    for (const p of game.projs) {
      if (!this.vis(game, p.x, p.y, p.r * 2 + 40)) continue;
      if (game.glowFx !== false && !game.lowFx) {
        ctx.globalCompositeOperation = 'lighter';
        this.blob(p.x, p.y, p.r * 2.1 + Math.sin(p.t * 14) * 2, '#a97bff', 0.7);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.fillStyle = '#e6d9ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.55, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(169,123,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.stroke();
    }
  }

  // ------------------------------------------------------------ characters
  /** Boss mechanic telegraphs: ground danger zones + strike lanes. */
  private drawMechTelegraphs(game: Game) {
    const ctx = this.ctx;
    const time = game.time;
    // ground danger zones — styled per kind
    for (const z of game.zones) {
      const k = clamp(z.t / z.dur, 0, 1);
      const pulse = 0.7 + Math.sin(time * 12) * 0.3;
      ctx.save();
      if (z.kind === 'field') {
        // persistent burning field
        const fade = z.t > z.dur - 1 ? clamp((z.dur - z.t), 0, 1) : 1;
        ctx.globalAlpha = 0.3 * fade;
        ctx.drawImage(this.fireSprite(), z.x - z.r, z.y - z.r, z.r * 2, z.r * 2);
        ctx.globalAlpha = 0.75 * fade;
        ctx.strokeStyle = '#ff8a3d';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 7]);
        ctx.lineDashOffset = -time * 40;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (z.kind === 'trap') {
        const armed = z.t >= (z.arm ?? 0.45);
        if (!armed) {
          // faint arming glyph — readable if you look, easy to miss if you don't
          ctx.globalAlpha = 0.3;
          ctx.strokeStyle = '#a97bff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(z.x, z.y - z.r * 0.5);
          ctx.lineTo(z.x + z.r * 0.5, z.y);
          ctx.lineTo(z.x, z.y + z.r * 0.5);
          ctx.lineTo(z.x - z.r * 0.5, z.y);
          ctx.closePath();
          ctx.stroke();
        } else {
          // armed — blinking danger
          ctx.globalAlpha = 0.45 + Math.sin(time * 16) * 0.35;
          ctx.strokeStyle = '#ff4d6d';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(z.x, z.y, z.r, 0, TAU);
          ctx.stroke();
          ctx.globalAlpha = 0.2;
          ctx.fillStyle = '#ff2e55';
          ctx.beginPath();
          ctx.arc(z.x, z.y, z.r, 0, TAU);
          ctx.fill();
        }
      } else {
        // slam / burst: countdown markers
        const burst = z.kind === 'burst';
        ctx.globalAlpha = 0.18 + k * 0.28;
        ctx.fillStyle = burst ? '#ff7a2e' : '#ff2e55';
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r * (0.75 + k * 0.25), 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.6 + pulse * 0.4;
        ctx.strokeStyle = burst ? '#ff8a3d' : '#ff4d6d';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 8]);
        ctx.lineDashOffset = -time * 60;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        // countdown ring — shrinks onto the impact point
        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r * (1 - k) * 0.9 + 8, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
    // arena confinement circle (walls breathing in)
    for (const e of game.enemies) {
      if (e.hp > 0 && e.mech === 'arena_confinement' && (e.mechPhase ?? 0) === 0 && (e.mechA ?? 0) > 0) {
        const r = e.mechA;
        ctx.save();
        ctx.globalAlpha = 0.7 + Math.sin(time * 6) * 0.2;
        ctx.strokeStyle = '#ff4d6d';
        ctx.lineWidth = 4;
        ctx.setLineDash([16, 12]);
        ctx.lineDashOffset = -time * 50;
        ctx.beginPath();
        ctx.arc(game.W / 2, game.H / 2, r, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.08;
        ctx.fillStyle = '#ff2e55';
        ctx.beginPath();
        ctx.arc(game.W / 2, game.H / 2, r, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
    // double_slash blade paths — telegraphed lanes that sweep and re-aim
    for (const e of game.enemies) {
      if (e.hp <= 0 || !e.mechLanes || e.hidden) continue;
      for (const ln of e.mechLanes) {
        if (ln.pass >= 2) continue;
        const x2 = ln.ox + ln.dx * ln.len;
        const y2 = ln.oy + ln.dy * ln.len;
        ctx.save();
        const warnPhase = ln.t < ln.warn;
        if (warnPhase) {
          // dashed danger lane pulsing before the sweep
          const k = ln.t / Math.max(0.01, ln.warn);
          ctx.globalAlpha = 0.3 + k * 0.3 + Math.sin(time * 16) * 0.15;
          ctx.strokeStyle = '#ff4d6d';
          ctx.lineWidth = 64;
          ctx.setLineDash([18, 14]);
          ctx.lineDashOffset = -time * 90;
          ctx.beginPath();
          ctx.moveTo(ln.ox, ln.oy);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          // blade front races down the lane
          const k = Math.min(1, (ln.t - ln.warn) / Math.max(0.01, ln.sweep));
          const fx = ln.ox + ln.dx * ln.len * k;
          const fy = ln.oy + ln.dy * ln.len * k;
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = '#ff2e55';
          ctx.lineWidth = 60;
          ctx.beginPath();
          ctx.moveTo(ln.ox, ln.oy);
          ctx.lineTo(fx, fy);
          ctx.stroke();
          ctx.globalAlpha = 0.9;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 9;
          ctx.beginPath();
          ctx.moveTo(ln.ox, ln.oy);
          ctx.lineTo(fx, fy);
          ctx.stroke();
          const bg = ctx.createRadialGradient(fx, fy, 4, fx, fy, 46);
          bg.addColorStop(0, '#ffffff');
          bg.addColorStop(0.5, '#ff9a9a');
          bg.addColorStop(1, 'rgba(255,60,80,0)');
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.arc(fx, fy, 46, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    // strike lanes for locked-direction telegraphs
    for (const e of game.enemies) {
      if (e.hp <= 0 || (e.laneT ?? 0) <= 0 || e.hidden) continue;
      const len = Math.max(game.W, game.H);
      const x2 = e.x + e.aimX * len;
      const y2 = e.y + e.aimY * len;
      ctx.save();
      const grad = ctx.createLinearGradient(e.x, e.y, x2, y2);
      grad.addColorStop(0, 'rgba(255,46,85,0.5)');
      grad.addColorStop(1, 'rgba(255,46,85,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 64;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      // origin ring — pulsing warning at the boss
      ctx.globalAlpha = 0.55 + Math.sin(time * 14) * 0.4;
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 14, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, time: number) {
    const spawnK = e.state === 'spawn' ? clamp(e.t / 0.45, 0, 1) : 1;
    const sq = 1 + e.squash * 0.35;
    const st = 1 - e.squash * 0.25;
    ctx.save();
    ctx.translate(e.x, e.y);

    // shadow
    ctx.globalAlpha = 0.35 * spawnK;
    ctx.fillStyle = '#02030c';
    ctx.beginPath();
    ctx.ellipse(0, e.r * 0.55, e.r * 0.95, e.r * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.rotate(e.angle + Math.PI / 2);
    ctx.scale(spawnK * st, spawnK * sq);

    const flash = this.flashFx ? e.hitFlash : 0;
    const ms = this.mapSkin;
    const accent = isElite(e.kind)
      ? e.kind === 'stormfather'
        ? '#ffe27a'
        : e.kind === 'skyhunter'
          ? '#7af5ff'
          : e.kind === 'aegis'
            ? '#ff9e64'
            : e.kind === 'gorgon'
              ? '#c77dff'
              : '#ff5c8a'
      : isBoss(e.kind) && e.app
      ? e.app.accent
      : ms.id !== 'storm'
        ? ms.enemyAccent
        : e.kind === 'hound'
          ? '#ff8a3d'
          : e.kind === 'wisp' || e.kind === 'weaver' || e.kind === 'boss_serpent'
            ? '#c9a6ff'
            : e.kind === 'brute' || e.kind === 'goliath' || e.kind === 'boss_colossus'
              ? '#ff2e63'
              : e.kind === 'phantom' || e.kind === 'boss_gargoyle'
                ? '#ad87ff'
                : e.kind === 'apex' || e.kind === 'boss_warden'
                  ? '#7af5ff'
                  : e.kind === 'boss_sovereign'
                    ? '#ffd166'
                    : '#ff4d6d';

    if (isElite(e.kind)) {
      // ── storm gods: towering luminous figures, crown of bolts, distinct
      //    silhouettes — they never look like the regular roster ──
      const f = e.godForm ?? 1;
      const grow = 1 + 0.32 * (e.godGrow ?? (f >= 2 ? 1 : 0));
      const rageCol = e.godRage ? '#ff2e55' : null;
      const line = rageCol ?? accent;
      const godFill = flash > 0.1 ? '#ffffff' : ms.enemyBody;
      ctx.save();
      ctx.scale(grow, grow);
      ctx.globalCompositeOperation = 'lighter';
      if (this.glowFx) {
        this.blob(0, -e.r * 0.2, e.r * (e.godRage ? 3.1 : 2.4), rageCol ?? accent, e.godRage ? 0.5 : 0.3);
      }
      ctx.globalCompositeOperation = 'source-over';
      if (e.kind === 'skyhunter') {
        // winged hunter — swept wings around a pointed core
        ctx.fillStyle = godFill;
        ctx.strokeStyle = line;
        ctx.lineWidth = 2.6;
        for (const sx of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, -e.r * 1.25);
          ctx.quadraticCurveTo(sx * e.r * 1.7, -e.r * 0.4, sx * e.r * 1.15, e.r * 0.9);
          ctx.quadraticCurveTo(sx * e.r * 0.5, e.r * 0.35, 0, e.r * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(0, -e.r * 1.4);
        ctx.lineTo(e.r * 0.5, e.r * 0.7);
        ctx.lineTo(0, e.r * 1.05);
        ctx.lineTo(-e.r * 0.5, e.r * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (e.kind === 'aegis') {
        // shield champion — round hoplon, rim studs, horsehair crest
        ctx.fillStyle = godFill;
        ctx.strokeStyle = line;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.arc(0, 0, e.r, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 0.62, 0, TAU);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * e.r * 0.81, Math.sin(a) * e.r * 0.81, e.r * 0.08, 0, TAU);
          ctx.fillStyle = line;
          ctx.fill();
        }
        ctx.strokeStyle = line;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -e.r);
        ctx.quadraticCurveTo(e.r * 0.35, -e.r * 1.7, -e.r * 0.1, -e.r * 1.9);
        ctx.stroke();
      } else if (e.kind === 'gorgon') {
        // serpent coils with a crowned head
        ctx.strokeStyle = line;
        ctx.lineWidth = Math.max(4, e.r * 0.3);
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(0, e.r * 0.25, e.r * (0.85 - i * 0.22), Math.PI * 0.15, Math.PI * 0.85);
          ctx.stroke();
        }
        ctx.fillStyle = godFill;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(0, -e.r * 0.55, e.r * 0.55, e.r * 0.62, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + (i - 2) * 0.5;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * e.r * 0.4, -e.r * 0.95 + Math.sin(a) * 0.2 * e.r);
          ctx.lineTo(Math.cos(a) * e.r * 0.85, -e.r * 1.45 + Math.sin(a) * 0.3 * e.r);
          ctx.stroke();
        }
      } else if (e.kind === 'typhon') {
        // horned titan — massive shoulders + curling horns
        ctx.fillStyle = godFill;
        ctx.strokeStyle = line;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(-e.r * 1.05, e.r * 0.9);
        ctx.quadraticCurveTo(-e.r * 1.2, -e.r * 0.5, -e.r * 0.45, -e.r * 0.95);
        ctx.quadraticCurveTo(0, -e.r * 1.25, e.r * 0.45, -e.r * 0.95);
        ctx.quadraticCurveTo(e.r * 1.2, -e.r * 0.5, e.r * 1.05, e.r * 0.9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        for (const sx of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(sx * e.r * 0.5, -e.r * 0.9);
          ctx.quadraticCurveTo(sx * e.r * 1.3, -e.r * 1.5, sx * e.r * 0.95, -e.r * 2.1);
          ctx.quadraticCurveTo(sx * e.r * 0.8, -e.r * 1.5, sx * e.r * 0.2, -e.r * 1.25);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else {
        // stormfather — tall robes, staff of lightning, crown of bolts
        ctx.fillStyle = godFill;
        ctx.strokeStyle = line;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -e.r * 1.35);
        ctx.quadraticCurveTo(e.r * 0.95, -e.r * 0.1, e.r * 0.6, e.r * 1.15);
        ctx.lineTo(-e.r * 0.6, e.r * 1.15);
        ctx.quadraticCurveTo(-e.r * 0.95, -e.r * 0.1, 0, -e.r * 1.35);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(e.r * 0.75, e.r * 1.0);
        ctx.lineTo(e.r * 0.95, -e.r * 1.5);
        ctx.stroke();
        ctx.fillStyle = line;
        ctx.beginPath();
        ctx.arc(e.r * 0.97, -e.r * 1.62, e.r * 0.2, 0, TAU);
        ctx.fill();
        for (let i = 0; i < 3; i++) {
          const x = (i - 1) * e.r * 0.4;
          ctx.beginPath();
          ctx.moveTo(x, -e.r * 1.1);
          ctx.lineTo(x + (i - 1) * 4, -e.r * 1.75);
          ctx.stroke();
        }
      }
      // eyes — burn red through the rage
      ctx.fillStyle = rageCol ?? '#ffffff';
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(sx * e.r * 0.24, -e.r * 0.5, e.r * 0.13, e.r * 0.085, 0, 0, TAU);
        ctx.fill();
      }
      // transformed gods orbit bolts — four through the rage
      if (f >= 2) {
        const n = f >= 3 ? 4 : 2;
        ctx.strokeStyle = line;
        ctx.lineWidth = 2.2;
        for (let i = 0; i < n; i++) {
          const a = time * 2.6 + (i * TAU) / n;
          const ox = Math.cos(a) * e.r * 1.55;
          const oy = Math.sin(a) * e.r * 0.75 - e.r * 0.2;
          ctx.beginPath();
          ctx.moveTo(ox - 7, oy - 7);
          ctx.lineTo(ox + 1, oy - 2);
          ctx.lineTo(ox - 4, oy + 2);
          ctx.lineTo(ox + 5, oy + 8);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (e.kind === 'wisp' || e.kind === 'weaver') {
      ctx.globalCompositeOperation = 'lighter';
      this.blob(0, 0, e.r * 2.4, ms.enemyGlow, 0.45 + (e.state === 'wind' ? 0.3 : 0));
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = this.fade(ms.enemyGlow, 0.75);
      ctx.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + time * 1.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * e.r * 0.5, Math.sin(a) * e.r * 0.5);
        ctx.quadraticCurveTo(
          Math.cos(a) * e.r * 1.5,
          Math.sin(a) * e.r * 1.5,
          Math.cos(a + Math.sin(time * 3 + i) * 0.6) * e.r * 2.1,
          Math.sin(a + Math.sin(time * 3 + i) * 0.6) * e.r * 2.1,
        );
        ctx.stroke();
      }
      ctx.fillStyle = flash > 0.1 ? '#ffffff' : ms.enemyBody;
      ctx.beginPath();
      ctx.arc(0, 0, e.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = e.state === 'wind' ? '#fff' : ms.enemyEye;
      ctx.beginPath();
      ctx.arc(0, -e.r * 0.15, e.r * 0.34, 0, TAU);
      ctx.fill();
    } else if (e.kind === 'brute' || e.kind === 'goliath') {
      if (e.state === 'wind') {
        const k = clamp(e.t / 0.85, 0, 1);
        ctx.globalCompositeOperation = 'lighter';
        this.blob(0, 0, 175 * k, ms.enemyGlow, 0.18 + k * 0.2);
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = this.fade(ms.enemyAccent, 0.35 + k * 0.5);
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 175 * k, 0, TAU);
        ctx.stroke();
      }
      const bodyFill = flash > 0.1 ? '#ffffff' : ms.enemyBody;
      ctx.fillStyle = bodyFill;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      const spikes = 9;
      for (let i = 0; i <= spikes; i++) {
        const a = (i / spikes) * TAU;
        const rr = e.r * (i % 2 === 0 ? 1.12 : 0.78) * (1 + Math.sin(time * 4 + i) * 0.03);
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr * 1.05;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // plates
      ctx.strokeStyle = 'rgba(255,90,120,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 0.6, 0, TAU);
      ctx.stroke();
      // eyes
      ctx.fillStyle = e.state === 'wind' ? '#fff' : '#ff2e63';
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(sx * e.r * 0.3, -e.r * 0.42, e.r * 0.16, e.r * 0.1, sx * 0.4, 0, TAU);
        ctx.fill();
      }
    } else if (e.kind === 'phantom') {
      ctx.globalCompositeOperation = 'lighter';
      this.blob(0, 0, e.r * 2.2, ms.enemyGlow, 0.4);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = flash > 0.1 ? '#ffffff' : ms.enemyBody;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -e.r * 1.6);
      ctx.lineTo(e.r * 0.75, e.r * 0.9);
      ctx.lineTo(0, e.r * 0.4);
      ctx.lineTo(-e.r * 0.75, e.r * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = flash > 0.1 ? '#000' : ms.enemyEye;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sx * e.r * 0.26, -e.r * 0.35, e.r * 0.14, 0, TAU);
        ctx.fill();
      }
    } else if (e.kind === 'apex') {
      if (e.state === 'wind') {
        ctx.globalCompositeOperation = 'lighter';
        this.blob(0, -e.r, e.r * 2.6, ms.enemyGlow, 0.45);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.fillStyle = flash > 0.1 ? '#ffffff' : ms.enemyBody;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -e.r * 1.8);
      ctx.lineTo(e.r * 0.9, -e.r * 0.3);
      ctx.lineTo(e.r * 0.6, e.r * 0.95);
      ctx.lineTo(0, e.r * 0.6);
      ctx.lineTo(-e.r * 0.6, e.r * 0.95);
      ctx.lineTo(-e.r * 0.9, -e.r * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(122,245,255,0.7)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, e.r * 0.5);
      ctx.lineTo(0, -e.r * 1.2);
      ctx.stroke();
      ctx.fillStyle = flash > 0.1 ? '#000' : '#ffffff';
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(sx * e.r * 0.32, -e.r * 0.65, e.r * 0.16, e.r * 0.1, sx * 0.5, 0, TAU);
        ctx.fill();
      }
    } else if (isBoss(e.kind)) {
      this.drawBoss(ctx, e, ms, flash, time);
    } else {
      // snapper / hound: angular beast
      const long = e.kind === 'hound' ? 1.5 : 1.15;
      const legSwing = Math.sin(e.legPhase) * e.r * 0.42;
      ctx.strokeStyle = 'rgba(20,8,24,1)';
      ctx.lineWidth = 5;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sx * e.r * 0.5, -e.r * 0.1);
        ctx.lineTo(sx * e.r * 0.95, -e.r * 0.1 + legSwing * sx);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx * e.r * 0.45, e.r * 0.45);
        ctx.lineTo(sx * e.r * 0.9, e.r * 0.45 - legSwing * sx);
        ctx.stroke();
      }
      if (e.state === 'wind' || e.state === 'dash') {
        ctx.globalCompositeOperation = 'lighter';
        this.blob(0, -e.r, e.r * (e.state === 'dash' ? 2.4 : 1.8), '#ff8a3d', 0.4);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.fillStyle = flash > 0.1 ? '#ffffff' : ms.enemyBody;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -e.r * long);
      ctx.lineTo(e.r * 0.82, -e.r * 0.15);
      ctx.lineTo(e.r * 0.5, e.r * 0.85);
      ctx.lineTo(0, e.r * 0.55);
      ctx.lineTo(-e.r * 0.5, e.r * 0.85);
      ctx.lineTo(-e.r * 0.82, -e.r * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // dorsal spikes
      ctx.strokeStyle = 'rgba(255,120,150,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, e.r * 0.4);
      ctx.lineTo(0, -e.r * 0.9);
      ctx.stroke();
      // eyes
      ctx.fillStyle = flash > 0.1 ? '#000' : e.state === 'wind' ? '#fff8b0' : accent;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(sx * e.r * 0.28, -e.r * 0.55, e.r * 0.13, e.r * 0.09, sx * 0.5, 0, TAU);
        ctx.fill();
      }
    }

    ctx.restore();

    // frozen shell — clear visual that a frost blade locked this beast
    if ((e.frozenT ?? 0) > 0) {
      ctx.globalCompositeOperation = 'lighter';
      this.blob(e.x, e.y, e.r * 2.4, '#bfe9ff', 0.4);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(210,240,255,0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r * 1.35, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI + e.wob * 0.2;
        ctx.beginPath();
        ctx.moveTo(e.x - Math.cos(a) * e.r * 1.3, e.y - Math.sin(a) * e.r * 1.3);
        ctx.lineTo(e.x + Math.cos(a) * e.r * 1.3, e.y + Math.sin(a) * e.r * 1.3);
        ctx.stroke();
      }
    }

    // health pips
    if (e.hp < e.maxHp && e.maxHp > 3) {
      const w = e.r * 1.8;
      const k = clamp(e.hp / e.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(e.x - w / 2, e.y - e.r - 12, w, 4);
      ctx.fillStyle = k > 0.5 ? '#ff8a3d' : '#ff2e63';
      ctx.fillRect(e.x - w / 2, e.y - e.r - 12, w * k, 4);
    }
  }

  private drawPlayer(game: Game, input: Input) {
    const ctx = this.ctx;
    const oc = game.overcharge > 0;
    const hero = this.heroSkin;
    const main = oc ? '#ffd166' : hero.main;

    // blink afterimages
    for (const g of game.blinkGhosts) {
      const t = clamp(g.life / 0.34, 0, 1);
      ctx.globalCompositeOperation = 'lighter';
      this.blob(g.x, g.y, 26 * t, main, t * 0.28 * g.a);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = t * 0.5 * g.a;
      ctx.strokeStyle = main;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(g.x, g.y, game.pr * (0.7 + (1 - t) * 0.5), 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (game.state === 'over') return;

    const x = game.px;
    const y = game.py;
    const r = game.pr;
    const f = game.facing;
    const blinking = game.iframes > 0 && Math.floor(game.time * 22) % 2 === 0;

    // aim indicator
    const showAim = game.sw.state === 'held';
    if (showAim && game.state === 'playing') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = input.isTouch ? 0.5 : 0.32;
      ctx.strokeStyle = main;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 10]);
      ctx.lineDashOffset = -game.time * 45;
      ctx.beginPath();
      ctx.moveTo(x + game.aimX * (r + 12), y + game.aimY * (r + 12));
      ctx.lineTo(x + game.aimX * game.sw.maxDist, y + game.aimY * game.sw.maxDist);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // shadow
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = '#02030c';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.6, r * 0.9, r * 0.4, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;

    // charge ring
    if (game.state === 'playing') {
      const k = oc ? clamp(game.overcharge / 8, 0, 1) : game.charge / 100;
      if (k > 0.01) {
        ctx.strokeStyle = oc ? 'rgba(255,209,102,0.9)' : 'rgba(121,242,255,0.75)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, r + 9, -Math.PI / 2, -Math.PI / 2 + TAU * k);
        ctx.stroke();
      }
      // blink cooldown arc (fills as the teleport recharges)
      if (game.blinkCd > 0) {
        const bk = clamp(1 - game.blinkCd / game.blinkCdMax, 0, 1);
        ctx.strokeStyle = 'rgba(169,123,255,0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y, r + 16, -Math.PI / 2, -Math.PI / 2 + TAU * bk);
        ctx.stroke();
      }
      // MIGHT buff timer arc
      if (game.mightT > 0) {
        const mk = clamp(game.mightT / 4, 0, 1);
        ctx.strokeStyle = 'rgba(255,138,61,0.95)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, r + 22, -Math.PI / 2, -Math.PI / 2 + TAU * mk);
        ctx.stroke();
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    this.blob(x, y, r * (oc ? 3.6 : 2.6), main, oc ? 0.5 : 0.3);
    if (game.mightT > 0) this.blob(x, y, r * 3.2, '#ff8a3d', 0.28);
    if (game.ghostPassT > 0) this.blob(x, y, r * 3.4, '#f0a0ff', 0.3);
    if (game.magnetT > 0) this.blob(x, y, r * 3.0, '#b6ff5c', 0.24);
    ctx.globalCompositeOperation = 'source-over';

    // MAGNET AURA ring
    if (game.magnetT > 0) {
      ctx.strokeStyle = `rgba(182,255,92,${0.25 + Math.sin(game.time * 6) * 0.12})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 12]);
      ctx.lineDashOffset = -game.time * 60;
      ctx.beginPath();
      ctx.arc(x, y, 340 * 0.42, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // CHRONO SHIELD bubble
    if (game.shieldOrbT > 0) {
      const pulse = 0.7 + Math.sin(game.time * 8) * 0.3;
      ctx.globalCompositeOperation = 'lighter';
      this.blob(x, y, r * 3.6, '#7af5ff', 0.22 * pulse);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = `rgba(122,245,255,${0.55 + pulse * 0.35})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.1, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.1 - 5, 0, TAU);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(f + Math.PI / 2);
    if (game.ghostPassT > 0) ctx.globalAlpha = 0.5;
    if (blinking) ctx.globalAlpha = 0.45;

    // cape
    const sway = Math.sin(game.legPhase) * 0.25;
    ctx.fillStyle = oc ? '#4a3410' : hero.cape;
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, -r * 0.1);
    ctx.quadraticCurveTo(-r * 1.1 + sway * 8, r * 1.1, 0, r * 1.5);
    ctx.quadraticCurveTo(r * 1.1 + sway * 8, r * 1.1, r * 0.7, -r * 0.1);
    ctx.closePath();
    ctx.fill();

    // legs
    const ls = Math.sin(game.legPhase) * r * 0.4;
    ctx.strokeStyle = '#0d1330';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, r * 0.3);
    ctx.lineTo(-r * 0.35, r * 0.75 + ls);
    ctx.moveTo(r * 0.3, r * 0.3);
    ctx.lineTo(r * 0.35, r * 0.75 - ls);
    ctx.stroke();

    // body
    ctx.fillStyle = oc ? '#241a06' : hero.body;
    ctx.strokeStyle = main;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.15);
    ctx.lineTo(r * 0.78, -r * 0.1);
    ctx.lineTo(r * 0.5, r * 0.62);
    ctx.lineTo(-r * 0.5, r * 0.62);
    ctx.lineTo(-r * 0.78, -r * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // chest sigil
    ctx.strokeStyle = oc ? 'rgba(255,220,140,0.95)' : this.fade(hero.sigil, 0.85);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.16, -r * 0.42);
    ctx.lineTo(r * 0.1, -r * 0.05);
    ctx.lineTo(-r * 0.06, -r * 0.02);
    ctx.lineTo(r * 0.16, r * 0.36);
    ctx.stroke();

    // hood
    ctx.fillStyle = oc ? '#3a2a08' : hero.hood;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.3);
    ctx.lineTo(r * 0.55, -r * 0.35);
    ctx.lineTo(-r * 0.55, -r * 0.35);
    ctx.closePath();
    ctx.fill();
    // eyes
    ctx.fillStyle = oc ? '#fff0c0' : hero.eyes;
    ctx.fillRect(-r * 0.3, -r * 0.72, r * 0.2, r * 0.12);
    ctx.fillRect(r * 0.1, -r * 0.72, r * 0.2, r * 0.12);

    ctx.restore();
    ctx.globalAlpha = 1;

    // slash arc
    if (game.slashT > 0) {
      const k = 1 - game.slashT / 0.24;
      const spread = 1.25;
      const a0 = game.slashDir - spread;
      const a1 = game.slashDir + spread;
      const cur = lerp(a0, a1, clamp(k * 1.25, 0, 1));
      const inner = r + 6;
      const outer = (r + 78) * (game.overcharge > 0 ? 1.3 : 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - k * 0.7;
      const grad = ctx.createRadialGradient(x, y, inner, x, y, outer);
      grad.addColorStop(0, 'rgba(255,255,255,0.05)');
      grad.addColorStop(0.7, oc ? 'rgba(255,209,102,0.55)' : 'rgba(121,242,255,0.5)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, outer, Math.max(a0, cur - 1.1), cur);
      ctx.arc(x, y, inner, cur, Math.max(a0, cur - 1.1), true);
      ctx.closePath();
      ctx.fill();
      // leading edge
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(cur) * inner, y + Math.sin(cur) * inner);
      ctx.lineTo(x + Math.cos(cur) * outer, y + Math.sin(cur) * outer);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  private drawSword(game: Game) {
    const ctx = this.ctx;
    const s = game.sw;
    const oc = game.overcharge > 0;
    // Blade Rush uses its own picked-up blade instead of the purchased skin
    const rb = game.mode === 'rush' ? game.rushBlade : null;
    const sk = rb ? ({ ...this.swordSkin, ...rb } as SwordSkin) : this.swordSkin;
    const main = oc ? '#ffd166' : sk.glow;
    const core = oc ? '#fff3cd' : sk.core;
    const guard = oc ? '#8a6a1c' : sk.guard;
    const grip = oc ? '#3a2c08' : sk.grip;

    if (s.state !== 'held' && s.trail.length > 1) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i < s.trail.length; i++) {
        const t = i / s.trail.length;
        ctx.globalAlpha = t * 0.5;
        ctx.strokeStyle = main;
        ctx.lineWidth = 14 * t;
        ctx.beginPath();
        ctx.moveTo(s.trail[i - 1].x, s.trail[i - 1].y);
        ctx.lineTo(s.trail[i].x, s.trail[i].y);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4 * t;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    let x: number;
    let y: number;
    let ang: number;
    let len = 34;
    if (s.state === 'held') {
      if (game.state === 'over') return;
      const hand = game.facing + 0.55;
      x = game.px + Math.cos(hand) * game.pr * 0.9;
      y = game.py + Math.sin(hand) * game.pr * 0.9;
      ang = game.facing - (game.slashT > 0 ? 0 : 0.35);
      if (game.slashT > 0) {
        const k = 1 - game.slashT / 0.24;
        ang = lerp(game.slashDir - 1.25, game.slashDir + 1.25, clamp(k * 1.25, 0, 1));
        x = game.px + Math.cos(ang) * (game.pr + 26);
        y = game.py + Math.sin(ang) * (game.pr + 26);
      }
    } else {
      x = s.x;
      y = s.y;
      ang = s.state === 'stuck' ? Math.atan2(s.vy, s.vx) : Math.atan2(s.vy, s.vx) + s.spin;
      if (s.state === 'returning') ang = Math.atan2(game.py - s.y, game.px - s.x) + s.spin;
      len = 38;
    }

    ctx.globalCompositeOperation = 'lighter';
    this.blob(x, y, s.state === 'held' ? 12 : 18, main, s.state === 'held' ? 0.18 : 0.32);
    ctx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    if (s.state === 'stuck') {
      const bob = Math.sin(game.time * 8) * 0.06;
      ctx.rotate(bob);
    }
    // blade — shape depends on the equipped skin
    ctx.fillStyle = sk.blade;
    ctx.strokeStyle = main;
    ctx.lineWidth = 2;
    if (sk.type === 'katana') {
      const L = len * 1.18;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.quadraticCurveTo(L * 0.5, -4.6, -len * 0.3, -2.4);
      ctx.lineTo(-len * 0.3, 2);
      ctx.quadraticCurveTo(L * 0.5, 3.2, L, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      this.coreZig(len, L * 0.86, core, game.time, 1.4);
      // round tsuba + wrapped grip
      ctx.fillStyle = guard;
      ctx.beginPath();
      ctx.arc(-len * 0.3, 0, 6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = grip;
      ctx.fillRect(-len * 0.74, -2.6, len * 0.42, 5.2);
      ctx.strokeStyle = this.fade(main, 0.5);
      ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        const gx = -len * 0.7 + i * len * 0.12;
        ctx.beginPath();
        ctx.moveTo(gx, -2.6);
        ctx.lineTo(gx + len * 0.06, 2.6);
        ctx.stroke();
      }
    } else if (sk.type === 'great') {
      const L = len * 0.98;
      ctx.beginPath();
      ctx.moveTo(L, -6.2);
      ctx.lineTo(L * 0.9, 0);
      ctx.lineTo(L, 6.2);
      ctx.lineTo(-len * 0.28, 8);
      ctx.lineTo(-len * 0.28, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      this.coreZig(len, L * 0.8, core, game.time, 2);
      // wide crossguard + square pommel
      ctx.fillStyle = guard;
      ctx.fillRect(-len * 0.34, -12, 6, 24);
      ctx.fillStyle = grip;
      ctx.fillRect(-len * 0.64, -3.4, len * 0.28, 6.8);
      ctx.fillStyle = guard;
      ctx.fillRect(-len * 0.72, -4.6, 6, 9.2);
    } else if (sk.type === 'saber') {
      const L = len * 1.08;
      ctx.beginPath();
      ctx.moveTo(L, -0.5);
      ctx.quadraticCurveTo(L * 0.45, -7.6, -len * 0.3, -3.2);
      ctx.lineTo(-len * 0.3, 2.4);
      ctx.quadraticCurveTo(L * 0.5, 3.4, L, -0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      this.coreZig(len, L * 0.82, core, game.time, 1.5);
      // knuckle bow + grip
      ctx.strokeStyle = guard;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(-len * 0.34, 0, 7, -1.4, 1.4);
      ctx.stroke();
      ctx.fillStyle = grip;
      ctx.fillRect(-len * 0.7, -2.8, len * 0.38, 5.6);
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.arc(-len * 0.7, 0, 3, 0, TAU);
      ctx.fill();
    } else if (sk.type === 'dagger') {
      const L = len * 0.85;
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.lineTo(L * 0.4, -4);
      ctx.lineTo(-len * 0.25, -3);
      ctx.lineTo(-len * 0.25, 3);
      ctx.lineTo(L * 0.4, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      this.coreZig(len * 0.8, L * 0.75, core, game.time, 1.3);
      ctx.fillStyle = guard;
      ctx.fillRect(-len * 0.3, -7, 4, 14);
      ctx.fillStyle = grip;
      ctx.fillRect(-len * 0.58, -2.4, len * 0.28, 4.8);
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.arc(-len * 0.62, 0, 2.8, 0, TAU);
      ctx.fill();
    } else if (sk.type === 'axe') {
      // SHURIKEN — uses drawShuriken() from axe-path.ts.
      // Same vertices as the Armory SVG (SHURIKEN_PATH).
      const s = len / 32;
      // the star
      drawShuriken(ctx, s);
      ctx.lineJoin = 'miter';
      ctx.fill();
      ctx.stroke();
      // centre disc
      ctx.fillStyle = guard;
      ctx.strokeStyle = main;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, 4 * s, 0, TAU);
      ctx.fill();
      ctx.stroke();
      // rounded pommel
      ctx.fillStyle = guard;
      ctx.beginPath();
      ctx.arc(-len * 0.7, 0, 3.2, 0, TAU);
      ctx.fill();
    } else if (sk.type === 'spear') {
      const L = len * 1.25;
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.lineTo(L * 0.75, -4.8);
      ctx.lineTo(len * 0.2, -3.2);
      ctx.lineTo(len * 0.2, 3.2);
      ctx.lineTo(L * 0.75, 4.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      this.coreZig(len, L * 0.85, core, game.time, 1.3);
      ctx.fillStyle = grip;
      ctx.fillRect(-len * 0.8, -2.5, len * 1.0, 5);
      ctx.fillStyle = guard;
      ctx.beginPath();
      ctx.arc(len * 0.2, 0, 5, 0, TAU);
      ctx.fill();
    } else {
      // longsword
      ctx.beginPath();
      ctx.moveTo(len, 0);
      ctx.lineTo(len * 0.55, -5.5);
      ctx.lineTo(-len * 0.34, -4);
      ctx.lineTo(-len * 0.34, 4);
      ctx.lineTo(len * 0.55, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      this.coreZig(len, len * 0.9, core, game.time, 1.6);
      ctx.fillStyle = guard;
      ctx.fillRect(-len * 0.38, -9, 5, 18);
      ctx.fillStyle = grip;
      ctx.fillRect(-len * 0.62, -3, len * 0.26, 6);
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.arc(-len * 0.66, 0, 3.4, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSideSwords(game: Game) {
    const ctx = this.ctx;
    const oc = game.overcharge > 0;
    const sk = this.swordSkin;
    const main = oc ? '#ffd166' : sk.glow;
    for (const s of game.sideSwords) {
      if (s.trail.length > 1) {
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 1; i < s.trail.length; i++) {
          const t = i / s.trail.length;
          ctx.globalAlpha = t * 0.45;
          ctx.strokeStyle = main;
          ctx.lineWidth = 11 * t;
          ctx.beginPath();
          ctx.moveTo(s.trail[i - 1].x, s.trail[i - 1].y);
          ctx.lineTo(s.trail[i].x, s.trail[i].y);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3 * t;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalCompositeOperation = 'lighter';
      this.blob(s.x, s.y, 32, main, 0.6);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = sk.blade;
      ctx.strokeStyle = main;
      ctx.lineWidth = 1.8;
      if (sk.type === 'axe') {
        // shuriken — spinning star for tri-blade
        drawShuriken(ctx, 0.5);
        ctx.lineJoin = 'miter';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = sk.guard;
        ctx.beginPath();
        ctx.arc(0, 0, 2, 0, TAU);
        ctx.fill();
      } else {
        // default sword shape for other types
        ctx.beginPath();
        ctx.moveTo(28, 0);
        ctx.lineTo(15, -4.5);
        ctx.lineTo(-8, -3);
        ctx.lineTo(-8, 3);
        ctx.lineTo(15, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** Electric zigzag running down the blade. */
  private coreZig(len: number, endX: number, color: string, time: number, width: number) {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(-len * 0.26, 0);
    for (let i = 1; i <= 5; i++) {
      const t = i / 5;
      ctx.lineTo(lerp(-len * 0.26, endX, t), Math.sin(time * 30 + i * 2) * 2 * (1 - t));
    }
    ctx.stroke();
  }

  /**
   * Bosses are appearance-driven: silhouette, palette, ornament and chest
   * glyph come from e.app (randomized per run, fixed for the encounter).
   * Cosmetic only — no effect on combat. Falls back to the legacy
   * chassis look when no appearance was assigned.
   */
  private drawBoss(ctx: CanvasRenderingContext2D, e: Enemy, ms: MapSkin, flash: number, time: number) {
    const app = e.app;
    const fallbackBody =
      e.kind === 'boss_warden' ? 0 : e.kind === 'boss_gargoyle' ? 1 : e.kind === 'boss_serpent' ? 2 : e.kind === 'boss_colossus' ? 3 : 4;
    const fallbackAccent =
      e.kind === 'boss_warden' ? '#7af5ff' : e.kind === 'boss_gargoyle' ? '#ad87ff' : e.kind === 'boss_serpent' ? '#c9a6ff' : e.kind === 'boss_colossus' ? '#ff5e3a' : '#ffd166';
    const fallbackEye =
      e.kind === 'boss_warden' ? '#ffffff' : e.kind === 'boss_gargoyle' ? '#ff385c' : e.kind === 'boss_serpent' ? '#c9a6ff' : e.kind === 'boss_colossus' ? '#ffd166' : '#ffffff';
    const body = app ? app.body : fallbackBody;
    const accent = app ? app.accent : fallbackAccent;
    const glow = app ? app.glow : ms.enemyGlow;
    const eye = app ? app.eye : fallbackEye;
    const trim = app ? app.trim : accent;
    const glyphColor = app ? app.glyphColor : trim;

    // aura
    const glowR = [2.5, 2.6, 2.8, 2.8, 3.2][body] ?? 2.7;
    ctx.globalCompositeOperation = 'lighter';
    this.blob(0, 0, e.r * glowR, glow, 0.55);
    ctx.globalCompositeOperation = 'source-over';

    // body silhouette
    ctx.fillStyle = flash > 0.1 ? '#ffffff' : ms.enemyBody;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    if (body === 0) {
      // jagged crown top — broken-gem silhouette reads as a war helm
      ctx.moveTo(-e.r * 0.6, -e.r * 1.35);
      ctx.lineTo(-e.r * 0.3, -e.r * 1.95);
      ctx.lineTo(0, -e.r * 1.55);
      ctx.lineTo(e.r * 0.3, -e.r * 1.95);
      ctx.lineTo(e.r * 0.6, -e.r * 1.35);
      ctx.lineTo(e.r * 0.9, -e.r * 0.4);
      ctx.lineTo(e.r * 0.7, e.r * 0.95);
      ctx.lineTo(-e.r * 0.7, e.r * 0.95);
      ctx.lineTo(-e.r * 0.9, -e.r * 0.4);
      ctx.closePath();
    } else if (body === 1) {
      // asymmetric spike crest
      ctx.moveTo(-e.r * 0.7, -e.r * 1.3);
      ctx.lineTo(-e.r * 0.45, -e.r * 2.0);
      ctx.lineTo(-e.r * 0.1, -e.r * 1.5);
      ctx.lineTo(e.r * 0.25, -e.r * 2.05);
      ctx.lineTo(e.r * 0.65, -e.r * 1.35);
      ctx.lineTo(e.r * 1.1, -e.r * 0.2);
      ctx.lineTo(e.r * 0.6, e.r * 0.9);
      ctx.lineTo(-e.r * 0.6, e.r * 0.9);
      ctx.lineTo(-e.r * 1.1, -e.r * 0.2);
      ctx.closePath();
    } else if (body === 2) {
      ctx.moveTo(0, -e.r * 2.1);
      ctx.quadraticCurveTo(e.r * 1.2, -e.r * 0.8, e.r * 0.8, e.r * 0.95);
      ctx.lineTo(-e.r * 0.8, e.r * 0.95);
      ctx.quadraticCurveTo(-e.r * 1.2, -e.r * 0.8, 0, -e.r * 2.1);
      ctx.closePath();
    } else if (body === 3) {
      const spikes = 11;
      for (let i = 0; i <= spikes; i++) {
        const a = (i / spikes) * TAU;
        const rr = e.r * (i % 2 === 0 ? 1.15 : 0.85);
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr * 1.05;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else {
      // tall demon crest — twin spires
      ctx.moveTo(-e.r * 0.65, -e.r * 1.5);
      ctx.lineTo(-e.r * 0.35, -e.r * 2.25);
      ctx.lineTo(0, -e.r * 1.75);
      ctx.lineTo(e.r * 0.35, -e.r * 2.25);
      ctx.lineTo(e.r * 0.65, -e.r * 1.5);
      ctx.lineTo(e.r * 1.1, -e.r * 0.5);
      ctx.lineTo(e.r * 0.8, e.r * 0.95);
      ctx.lineTo(-e.r * 0.8, e.r * 0.95);
      ctx.lineTo(-e.r * 1.1, -e.r * 0.5);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();

    // head ornament — cosmetic identity
    const orn = app ? app.ornament : 0;
    if (orn === 1) {
      ctx.strokeStyle = trim;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-e.r * 0.5, -e.r * 1.8);
      ctx.lineTo(-e.r * 0.3, -e.r * 2.2);
      ctx.lineTo(0, -e.r * 1.9);
      ctx.lineTo(e.r * 0.3, -e.r * 2.2);
      ctx.lineTo(e.r * 0.5, -e.r * 1.8);
      ctx.stroke();
    } else if (orn === 2) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-e.r * 0.5, -e.r * 1.5);
      ctx.lineTo(-e.r * 0.9, -e.r * 2.3);
      ctx.moveTo(e.r * 0.5, -e.r * 1.5);
      ctx.lineTo(e.r * 0.9, -e.r * 2.3);
      ctx.stroke();
    } else if (orn === 3) {
      // thorn ring (replaces the halo) — spiked halo, menace not benediction
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -e.r * 0.4, e.r * 1.3, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const cx = Math.cos(a) * e.r * 1.3;
        const cy = -e.r * 0.4 + Math.sin(a) * e.r * 1.3;
        const px2 = -Math.sin(a) * e.r * 0.17;
        const py2 = Math.cos(a) * e.r * 0.17;
        ctx.moveTo(cx + px2, cy + py2);
        ctx.lineTo(Math.cos(a) * e.r * 1.78, -e.r * 0.4 + Math.sin(a) * e.r * 1.78);
        ctx.lineTo(cx - px2, cy - py2);
      }
      ctx.stroke();
    }

    // chest glyph — weapon/shield emblem (procedural, cosmetic only)
    const glyph = app ? app.glyph : 0;
    if (glyph > 0) {
      ctx.save();
      ctx.translate(0, e.r * 0.3);
      const s = e.r * 0.42;
      ctx.strokeStyle = glyphColor;
      ctx.fillStyle = glyphColor;
      ctx.lineWidth = Math.max(2, e.r * 0.08);
      ctx.globalAlpha = flash > 0.1 ? 0.4 : 0.85;
      if (glyph === 1) {
        // fangs — two heavy downward canines (cross-like emblems removed)
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(side * s * 0.12, -s * 0.7);
          ctx.lineTo(side * s * 0.62, -s * 0.5);
          ctx.lineTo(side * s * 0.3, s * 0.85);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        // claw gashes — three ripped slashes across the chest
        for (const off of [-0.5, 0, 0.5]) {
          ctx.beginPath();
          ctx.moveTo(s * (off - 0.16), -s * 1.0);
          ctx.quadraticCurveTo(s * (off + 0.26), 0, s * (off - 0.04), s * 1.05);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // eyes — narrow, steeply slanted slits (hostile by default)
    ctx.fillStyle = flash > 0.1 ? '#000000' : eye;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(sx * e.r * 0.33, -e.r * 0.6, e.r * 0.19, e.r * 0.07, sx * 0.7, 0, TAU);
      ctx.fill();
    }
    // jagged maw — permanent menace line under the eyes
    ctx.strokeStyle = flash > 0.1 ? '#000000' : trim;
    ctx.lineWidth = Math.max(2, e.r * 0.06);
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    const mw = e.r * 0.55;
    ctx.moveTo(-mw, -e.r * 0.36);
    for (let i = 1; i <= 6; i++) {
      const mx = -mw + (2 * mw * i) / 6;
      ctx.lineTo(mx, i % 2 === 1 ? -e.r * 0.2 : -e.r * 0.36);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    // mechanic readability cues
    const mphase = e.mechPhase ?? 0;
    const guarding =
      !e.rage &&
      ((e.mech === 'counter_stance' && mphase === 0) ||
        (e.mech === 'parry_duel' && mphase === 1) ||
        (e.mech === 'projectile_deflection' && mphase === 1));
    if (guarding) {
      // rotating dashed ward — attacks here are rejected + answered
      ctx.save();
      ctx.strokeStyle = '#9be9ff';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 9]);
      ctx.lineDashOffset = -time * 55;
      ctx.globalAlpha = 0.7 + Math.sin(time * 6) * 0.3;
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 1.5, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    if ((e.counterT ?? 0) > 0) {
      // counter window: throw your sword through this ring for bonus damage
      ctx.save();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.6 + Math.sin(time * 10) * 0.4;
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 1.7, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (e.mech === 'armor_break' && mphase === 0 && !e.rage) {
      // steel plating — attacks are heavily reduced until it cracks
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#5b6478';
      ctx.strokeStyle = '#9be9ff';
      ctx.lineWidth = 2;
      for (const oy of [-0.5, -0.08, 0.34]) {
        ctx.fillRect(-e.r * 0.78, e.r * oy, e.r * 1.56, e.r * 0.3);
        ctx.strokeRect(-e.r * 0.78, e.r * oy, e.r * 1.56, e.r * 0.3);
      }
      ctx.restore();
    }
    if (e.mech === 'weak_point_rotation' || e.mech === 'moving_weak_points') {
      // orbiting damage cores — hit through them for bonus damage
      ctx.save();
      ctx.rotate(-(e.angle + Math.PI / 2)); // world-aligned with bossReceiveMult
      const or = e.r * 1.55;
      const drawOrb = (a: number) => {
        const ox = Math.cos(a) * or;
        const oy = Math.sin(a) * or;
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = '#7dffb2';
        ctx.beginPath();
        ctx.arc(ox, oy, 13, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.95;
        ctx.beginPath();
        ctx.arc(ox, oy, 6.5, 0, TAU);
        ctx.fill();
      };
      drawOrb(e.mechA ?? 0);
      if (e.mech === 'moving_weak_points') drawOrb(e.mechB ?? 0);
      ctx.restore();
    }
    if (e.mech === 'healing_phase' && mphase === 2) {
      // healing channel — burst it to cancel
      ctx.save();
      ctx.strokeStyle = '#7dffb2';
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.55 + Math.sin(time * 8) * 0.35;
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 1.9, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (e.mech === 'overdrive' && mphase === 2) {
      // glass-cannon fury aura — takes 125% damage
      ctx.save();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.5 + Math.sin(time * 12) * 0.3;
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 1.6, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 2.1, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (e.mech === 'stance_switching' && (mphase === 1 || mphase === 2) && !e.rage) {
      // stance tell — blue turtle / red snap
      ctx.save();
      ctx.strokeStyle = mphase === 1 ? '#9be9ff' : '#ff4d6d';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + Math.sin(time * 7) * 0.3;
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 1.6, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (e.mech === 'false_vulnerability' && !e.rage) {
      if (mphase === 1) {
        // FAKE opening: loud erratic crackle — attacking it is answered
        ctx.save();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.35 + Math.abs(Math.sin(time * 21) * Math.sin(time * 7)) * 0.65;
        ctx.setLineDash([6, 10]);
        ctx.lineDashOffset = time * 90;
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 1.7, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else if (mphase === 2) {
        // REAL opening: quiet, steady, dim — hit it now
        ctx.save();
        ctx.globalAlpha = 0.3;
        ctx.strokeStyle = '#9be9ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 1.5, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  /* boss bar damage feedback — decays each frame, spikes on HP loss */
  private bossHpPrev = -1;
  private bossFlash = 0;

  private drawBossBar(game: Game) {
    const boss = game.enemies.find((e) => isBoss(e.kind));
    if (!boss || game.state !== 'playing') {
      this.bossHpPrev = -1;
      this.bossFlash = 0;
      return;
    }
    const ctx = this.ctx;
    const vw = game.viewW > 0 ? game.viewW : game.W;
    const barW = Math.min(640, vw * 0.7);
    const barH = 16;
    const x = game.camX + (vw - barW) / 2;
    const y = game.camY + 34;

    const hpK = clamp(boss.hp / boss.maxHp, 0, 1);
    if (this.bossHpPrev < 0) this.bossHpPrev = boss.hp;
    if (boss.hp < this.bossHpPrev - 0.001) this.bossFlash = 1;
    this.bossHpPrev = boss.hp;
    this.bossFlash = Math.max(0, this.bossFlash - 0.07);

    ctx.save();
    const t = this.t();
    if (this.bossFlash > 0.01) {
      ctx.translate((Math.random() - 0.5) * 7 * this.bossFlash, (Math.random() - 0.5) * 4 * this.bossFlash);
    }

    const chassis =
      boss.kind === 'boss_warden'
        ? t.boss_warden
        : boss.kind === 'boss_gargoyle'
          ? t.boss_gargoyle
          : boss.kind === 'boss_serpent'
            ? t.boss_serpent
            : boss.kind === 'boss_colossus'
              ? t.boss_colossus
              : t.boss_sovereign;
    // mechanic-specific name leads; chassis identity stays secondary
    const name = boss.mech ? t.bossMech[boss.mech] : chassis;

    // ── name plate: big, gradient, flashes white on damage
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = `800 17px ${CANVAS_FONT}`;
    ctx.strokeStyle = 'rgba(4,6,18,0.95)';
    ctx.lineWidth = 5;
    ctx.strokeText(name, x + barW / 2, y - 6);
    if (this.bossFlash > 0.02) {
      ctx.fillStyle = `rgba(255,255,255,${0.55 + 0.45 * this.bossFlash})`;
    } else {
      const ng = ctx.createLinearGradient(x, y - 20, x + barW, y - 4);
      ng.addColorStop(0, '#ff7a8c');
      ng.addColorStop(0.5, '#ff4d6d');
      ng.addColorStop(1, '#ffb347');
      ctx.fillStyle = ng;
    }
    ctx.fillText(name, x + barW / 2, y - 6);

    // ── chassis identity — small, dim, under the bar
    ctx.textBaseline = 'top';
    ctx.font = `700 9px ${CANVAS_FONT}`;
    ctx.lineWidth = 4;
    ctx.strokeText(chassis, x + barW / 2, y + barH + 7);
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.fillText(chassis, x + barW / 2, y + barH + 7);

    // ── chassis frame with red bloom
    ctx.shadowColor = 'rgba(255,77,109,0.55)';
    ctx.shadowBlur = 16 + 10 * this.bossFlash;
    ctx.fillStyle = 'rgba(8,4,14,0.88)';
    ctx.fillRect(x - 3, y - 3, barW + 6, barH + 6);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = this.bossFlash > 0.3 ? '#ffffff' : '#ff4d6d';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 3, y - 3, barW + 6, barH + 6);

    // ── segment ticks at 25 / 50 / 75 %
    ctx.fillStyle = 'rgba(255,255,255,0.26)';
    for (const f of [0.25, 0.5, 0.75]) {
      ctx.fillRect(Math.round(x + barW * f) - 1, y, 2, barH);
    }

    // ── fill: gradient + travelling sheen + top highlight
    const fw = barW * hpK;
    if (fw > 0.5) {
      const grad = ctx.createLinearGradient(x, y, x + fw, y);
      grad.addColorStop(0, '#ff2e55');
      grad.addColorStop(1, '#ff8a3d');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, fw, barH);

      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, fw, barH);
      ctx.clip();
      const sh = ((game.time * 0.4) % 1) * (fw + 140) - 70;
      const shg = ctx.createLinearGradient(x + sh - 55, y, x + sh + 55, y);
      shg.addColorStop(0, 'rgba(255,255,255,0)');
      shg.addColorStop(0.5, 'rgba(255,255,255,0.32)');
      shg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shg;
      ctx.fillRect(x, y, fw, barH);
      ctx.restore();

      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x + 2, y + 2, fw - 4, 2);

      if (this.bossFlash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${0.4 * this.bossFlash})`;
        ctx.fillRect(x, y, fw, barH);
      }
    }

    // ── live percentage, right-aligned inside the bar
    ctx.font = `800 11px ${CANVAS_FONT}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(4,6,18,0.9)';
    const pct = `${Math.ceil(hpK * 100)}%`;
    ctx.strokeText(pct, x + barW - 6, y + barH / 2 + 0.5);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(pct, x + barW - 6, y + barH / 2 + 0.5);

    ctx.restore();
  }

  /** Outlands world dressing: edge cliffs, worn paths, structures, portal. */
  private drawWorldProps(game: Game) {
    if (game.mode !== 'outlands') return;
    const ctx = this.ctx;
    const ms = this.mapSkin;
    const W = game.W;
    const H = game.H;
    const t = game.time;
    const hash = (i: number) => {
      const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };

    if (ms.id === 'clouds') {
      // ── majestic cloud arena: a floating cloud platform, god rays, drifting
      //    wisps — realistic shading, nothing neon about it ──
      const lowFx = game.lowFx;
      const puff = (cx: number, cy: number, r: number, alpha: number) => {
        ctx.globalAlpha = alpha;
        ctx.drawImage(this.puffSprite('top'), cx - r, cy - r, r * 2, r * 2);
        ctx.globalAlpha = alpha * 0.34;
        ctx.drawImage(this.puffSprite('shade'), cx - r * 0.8, cy - r * 0.35, r * 1.6, r * 1.6);
        ctx.globalAlpha = 1;
      };

      // god rays falling from the storm ceiling
      const rayN = lowFx ? 2 : 5;
      const vwC = game.viewW > 0 ? game.viewW : W;
      for (let i = 0; i < rayN; i++) {
        const rx0 = (W / (rayN + 1)) * (i + 1) + Math.sin(t * 0.3 + i) * 30;
        const rw = 60 + hash(i + 90) * 90;
        const sway = Math.sin(t * 0.22 + i * 1.7) * 0.12;
        // rotated full-height column: horizontal reach = half-width plus the
        // bottom-edge swing (H·sin(sway) ≤ H·0.12); y always crosses the view
        if (rx0 - rw / 2 - H * 0.12 > game.camX + vwC || rx0 + rw / 2 + H * 0.12 < game.camX) continue;
        ctx.save();
        ctx.translate(rx0, 0);
        ctx.rotate(sway);
        const rg = ctx.createLinearGradient(0, 0, 0, H);
        rg.addColorStop(0, 'rgba(255,244,214,0.14)');
        rg.addColorStop(1, 'rgba(255,244,214,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(-rw / 2, 0, rw, H);
        ctx.restore();
      }

      // the platform: a piled mass of shaded cloud filling the arena
      const rx = W * 0.475;
      const ry = H * 0.46;
      const cx0 = W / 2;
      const cy0 = H / 2;
      const inside = (px: number, py: number, k: number) =>
        ((px - cx0) / (rx * k)) ** 2 + ((py - cy0) / (ry * k)) ** 2 <= 1;
      // soft base so the sky never shows through the playfield
      const base = ctx.createRadialGradient(cx0, cy0, Math.min(rx, ry) * 0.2, cx0, cy0, rx);
      base.addColorStop(0, 'rgba(214,222,248,0.55)');
      base.addColorStop(0.7, 'rgba(178,190,235,0.4)');
      base.addColorStop(1, 'rgba(150,163,215,0)');
      ctx.fillStyle = base;
      ctx.beginPath();
      ctx.ellipse(cx0, cy0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      const puffs = lowFx ? 16 : 34;
      for (let i = 0; i < puffs; i++) {
        const a = hash(i * 5 + 2) * TAU;
        const rad = Math.sqrt(hash(i * 5 + 3)) * 0.92;
        const px = cx0 + Math.cos(a) * rx * rad;
        const py = cy0 + Math.sin(a) * ry * rad;
        if (!inside(px, py, 1)) continue;
        const drift = Math.sin(t * 0.35 + i) * 5;
        const pr = 70 + hash(i * 5 + 4) * 90;
        if (!this.vis(game, px + drift, py, pr + 30)) continue;
        puff(px + drift, py, pr, 0.5 + hash(i * 5 + 5) * 0.32);
      }
      // bright fluffy rim along the platform edge
      const rim = lowFx ? 10 : 22;
      for (let i = 0; i < rim; i++) {
        const a = (i / rim) * TAU + Math.sin(t * 0.15 + i) * 0.04;
        const px = cx0 + Math.cos(a) * rx * 0.97;
        const py = cy0 + Math.sin(a) * ry * 0.97;
        const rr = 55 + hash(i + 60) * 55;
        if (!this.vis(game, px, py, rr + 30)) continue;
        puff(px, py, rr, 0.75);
      }
      // drifting wisps above the platform
      if (!lowFx) {
        for (let i = 0; i < 6; i++) {
          const wx = ((hash(i + 70) * W + t * (12 + i * 4)) % (W + 240)) - 120;
          const wy = H * (0.15 + hash(i + 80) * 0.7);
          const wr = 34 + hash(i + 85) * 40;
          if (!this.vis(game, wx, wy, wr + 30)) continue;
          puff(wx, wy, wr, 0.22);
        }
      }
      // a rare soft flash deep in the storm ceiling
      const flash = Math.pow(Math.max(0, Math.sin(t * 0.55 + 1.3)), 40);
      // fill spans (0,0,W,0.7H) in world space — invisible once the camera
      // sits below that band
      if (flash > 0.02 && game.camY < H * 0.7) {
        const fg = ctx.createRadialGradient(W * 0.3, -40, 10, W * 0.3, -40, H * 0.7);
        fg.addColorStop(0, `rgba(235,240,255,${(0.5 * flash).toFixed(3)})`);
        fg.addColorStop(1, 'rgba(235,240,255,0)');
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, W, H * 0.7);
      }
    } else {
      // ---- crisp world grid (the stretched bg carries no grid)
      //      only the visible slice is stroked — same lines, 1/8th the path
      ctx.strokeStyle = ms.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const gvw = game.viewW > 0 ? game.viewW : W;
      const gvh = game.viewH > 0 ? game.viewH : H;
      const gx0 = Math.max(0, Math.floor(game.camX / 60) * 60);
      const gx1 = Math.min(W, game.camX + gvw + 60);
      const gy0 = Math.max(0, Math.floor(game.camY / 60) * 60);
      const gy1 = Math.min(H, game.camY + gvh + 60);
      for (let x = gx0; x <= gx1; x += 60) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
      }
      for (let y = gy0; y <= gy1; y += 60) {
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
      }
      ctx.stroke();
    }

    // ---- Flame Ground pools (blessing): ember rings that fade out
    for (const sc of game.scorches) {
      const k = 1 - sc.t / sc.life;
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, 64, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,120,40,${0.14 * k})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255,170,80,${0.55 * k})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + sc.t * (i % 2 ? 1.6 : -1.2);
        const rr = 18 + ((i * 37) % 40);
        ctx.beginPath();
        ctx.arc(sc.x + Math.cos(a) * rr, sc.y + Math.sin(a) * rr, 2.5 + (i % 3), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,190,90,${0.7 * k})`;
        ctx.fill();
      }
    }

    // ---- Storm Aura ring (blessing)
    if ((game.buffs.aura ?? 0) > 0) {
      ctx.beginPath();
      ctx.arc(game.px, game.py, 110, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(155,233,255,0.28)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(game.px, game.py, 104, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(155,233,255,0.12)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // ---- edge cliffs: frame the arena so it never reads as a bare rectangle
    //      (each band is a world-edge rect — culled once the camera leaves it)
    const band = 96;
    if (this.bandVis(game, 0, 0, W, band)) {
      const g = ctx.createLinearGradient(0, 0, 0, band);
      g.addColorStop(0, 'rgba(2,4,12,0.8)');
      g.addColorStop(1, 'rgba(2,4,12,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, band);
    }
    if (this.bandVis(game, 0, H - band, W, band)) {
      const g = ctx.createLinearGradient(0, H, 0, H - band);
      g.addColorStop(0, 'rgba(2,4,12,0.8)');
      g.addColorStop(1, 'rgba(2,4,12,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, H - band, W, band);
    }
    if (this.bandVis(game, 0, 0, band, H)) {
      const g = ctx.createLinearGradient(0, 0, band, 0);
      g.addColorStop(0, 'rgba(2,4,12,0.8)');
      g.addColorStop(1, 'rgba(2,4,12,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, band, H);
    }
    if (this.bandVis(game, W - band, 0, band, H)) {
      const g = ctx.createLinearGradient(W, 0, W - band, 0);
      g.addColorStop(0, 'rgba(2,4,12,0.8)');
      g.addColorStop(1, 'rgba(2,4,12,0)');
      ctx.fillStyle = g;
      ctx.fillRect(W - band, 0, band, H);
    }
    // rock humps hugging the border, rim-lit toward the arena
    for (let i = 0; i < 40; i++) {
      const side = i % 4;
      const u = hash(i * 3 + side * 17);
      const j = hash(i * 7 + 5);
      const size = 15 + j * 26;
      let x = 0;
      let y = 0;
      let rot = 0;
      if (side === 0) {
        x = u * W;
        y = band * 0.3 + j * 12;
        rot = Math.PI;
      } else if (side === 1) {
        x = u * W;
        y = H - band * 0.3 - j * 12;
        rot = 0;
      } else if (side === 2) {
        x = band * 0.3 + j * 12;
        y = u * H;
        rot = Math.PI / 2;
      } else {
        x = W - band * 0.3 - j * 12;
        y = u * H;
        rot = -Math.PI / 2;
      }
      if (!this.vis(game, x, y, size + 30)) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot + (hash(i * 11) - 0.5) * 0.5);
      ctx.fillStyle = 'rgba(3,5,13,0.92)';
      ctx.beginPath();
      ctx.moveTo(-size, 0);
      ctx.quadraticCurveTo(-size * 0.45, -size * 0.95, 0, -size * 0.5);
      ctx.quadraticCurveTo(size * 0.5, -size, size, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ms.gridHot;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // ---- props, ground decals first so structures sit on top of them
    const order: PropKind[] = ['crater', 'debris', 'obelisk', 'arch', 'column', 'spire', 'crystal', 'antenna', 'sign'];
    const body2 = '#141b3d';
    const hot = ms.gridHot;
    for (const kind of order) {
      for (const p of game.mapProps) {
        if (p.k !== kind) continue;
        // visual reach ≤ ~150 world px (antenna glow at sc 1.3) + margin —
        // collisions/interactions are untouched; this skips drawing only
        if (!this.vis(game, p.x, p.y, 170)) continue;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.a);
        const sc = p.s;
        if (kind === 'crater') {
          const r = 36 * sc;
          const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
          g.addColorStop(0, 'rgba(0,0,0,0.55)');
          g.addColorStop(0.7, 'rgba(0,0,0,0.26)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(0, 0, r, r * 0.72, 0, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = hot;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 0.8, r * 0.56, 0, 0, TAU);
          ctx.stroke();
          for (let i = 0; i < 5; i++) {
            const a = p.v * 6.28 + (i / 5) * TAU;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 0.35, Math.sin(a) * r * 0.25);
            ctx.lineTo(Math.cos(a + 0.2) * r * 1.1, Math.sin(a + 0.2) * r * 0.8);
            ctx.strokeStyle = ms.cracks;
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        } else if (kind === 'debris') {
          ctx.fillStyle = 'rgba(10,14,30,0.92)';
          ctx.strokeStyle = hot;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(-11 * sc, 6 * sc);
          ctx.lineTo(4 * sc, -9 * sc);
          ctx.lineTo(15 * sc, -2 * sc);
          ctx.lineTo(1 * sc, 11 * sc);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-15 * sc, -6 * sc);
          ctx.lineTo(-4 * sc, -11 * sc);
          ctx.lineTo(-2 * sc, -4 * sc);
          ctx.closePath();
          ctx.fillStyle = 'rgba(22,28,54,0.95)';
          ctx.fill();
        } else if (kind === 'obelisk') {
          const h = 94 * sc;
          const w = 26 * sc;
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.beginPath();
          ctx.ellipse(7, 9, w * 1.5, w * 0.55, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = body2;
          ctx.fillRect(-w * 1.4, -11, w * 2.8, 21);
          ctx.strokeStyle = hot;
          ctx.lineWidth = 1.3;
          ctx.strokeRect(-w * 1.4, -11, w * 2.8, 21);
          ctx.beginPath();
          ctx.moveTo(-w * 0.6, -11);
          ctx.lineTo(-w * 0.36, -h);
          ctx.lineTo(w * 0.36, -h);
          ctx.lineTo(w * 0.6, -11);
          ctx.closePath();
          const g = ctx.createLinearGradient(-w, 0, w, 0);
          g.addColorStop(0, '#0a0f26');
          g.addColorStop(0.5, body2);
          g.addColorStop(1, '#0a0f26');
          ctx.fillStyle = g;
          ctx.fill();
          ctx.strokeStyle = hot;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-w * 0.5, -h);
          ctx.lineTo(0, -h - 17 * sc);
          ctx.lineTo(w * 0.5, -h);
          ctx.closePath();
          ctx.fillStyle = body2;
          ctx.fill();
          ctx.stroke();
          // glowing rune slot
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.5 + Math.sin(t * 2 + p.v * 6) * 0.28;
          ctx.fillStyle = ms.borderOuter;
          ctx.fillRect(-3.5 * sc, -h * 0.74, 7 * sc, h * 0.36);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        } else if (kind === 'arch') {
          const span = 76 * sc;
          const ph = 80 * sc;
          const pw = 16 * sc;
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.beginPath();
          ctx.ellipse(6, 8, span * 0.72, 16, 0, 0, TAU);
          ctx.fill();
          for (const side of [-1, 1]) {
            ctx.fillStyle = body2;
            ctx.fillRect((side * span) / 2 - pw / 2, -ph, pw, ph);
            ctx.strokeStyle = hot;
            ctx.lineWidth = 1.3;
            ctx.strokeRect((side * span) / 2 - pw / 2, -ph, pw, ph);
            ctx.strokeStyle = 'rgba(0,0,0,0.5)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo((side * span) / 2 - pw * 0.18, -ph + 6);
            ctx.lineTo((side * span) / 2 - pw * 0.18, -8);
            ctx.moveTo((side * span) / 2 + pw * 0.18, -ph + 6);
            ctx.lineTo((side * span) / 2 + pw * 0.18, -8);
            ctx.stroke();
            ctx.fillStyle = '#0a0f26';
            ctx.fillRect((side * span) / 2 - pw * 0.85, -9, pw * 1.7, 11);
          }
          // lintel with a jagged break
          ctx.fillStyle = body2;
          ctx.beginPath();
          ctx.moveTo(-span / 2 - 9, -ph);
          ctx.lineTo(span / 2 + 9, -ph);
          ctx.lineTo(span / 2 + 9, -ph + 15);
          ctx.lineTo(8, -ph + 11);
          ctx.lineTo(-2, -ph + 22);
          ctx.lineTo(-12, -ph + 9);
          ctx.lineTo(-span / 2 - 9, -ph + 15);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = hot;
          ctx.lineWidth = 1.4;
          ctx.stroke();
          // rune dots on the lintel
          ctx.fillStyle = ms.borderOuter;
          for (let i = -2; i <= 2; i++) {
            if (i === 0) continue;
            ctx.beginPath();
            ctx.arc(i * 15 * sc, -ph + 7, 2.2, 0, TAU);
            ctx.fill();
          }
        } else if (kind === 'column') {
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.beginPath();
          ctx.ellipse(6, 8, 34 * sc, 12, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#0a0f26';
          ctx.fillRect(-27 * sc, -11, 54 * sc, 15);
          ctx.strokeStyle = hot;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(-27 * sc, -11, 54 * sc, 15);
          for (let i = 0; i < 3; i++) {
            const dy = -14 - i * 19 * sc;
            const wob = i === 2 ? 5 * sc : 0;
            ctx.fillStyle = body2;
            ctx.fillRect(-14 * sc + wob, dy, 28 * sc, 17);
            ctx.strokeStyle = hot;
            ctx.lineWidth = 1.2;
            ctx.strokeRect(-14 * sc + wob, dy, 28 * sc, 17);
            ctx.strokeStyle = 'rgba(0,0,0,0.5)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-14 * sc + wob + 9, dy + 3);
            ctx.lineTo(-14 * sc + wob + 9, dy + 14);
            ctx.stroke();
          }
          // jagged broken top
          ctx.fillStyle = body2;
          ctx.beginPath();
          ctx.moveTo(-9 * sc + 5 * sc, -14 - 2 * 19 * sc);
          ctx.lineTo(2 * sc + 5 * sc, -20 - 2 * 19 * sc);
          ctx.lineTo(11 * sc + 5 * sc, -14 - 2 * 19 * sc);
          ctx.closePath();
          ctx.fill();
          // fallen drum beside
          ctx.save();
          ctx.translate(30 * sc, 7);
          ctx.rotate(1.25);
          ctx.fillStyle = body2;
          ctx.fillRect(-13 * sc, -8 * sc, 26 * sc, 15 * sc);
          ctx.strokeStyle = hot;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(-13 * sc, -8 * sc, 26 * sc, 15 * sc);
          ctx.restore();
        } else if (kind === 'spire') {
          const h = 76 * sc;
          ctx.fillStyle = 'rgba(0,0,0,0.42)';
          ctx.beginPath();
          ctx.ellipse(6, 7, 24 * sc, 9, 0, 0, TAU);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-18 * sc, 0);
          ctx.lineTo(-8 * sc, -h * 0.7);
          ctx.lineTo(0, -h);
          ctx.lineTo(9 * sc, -h * 0.6);
          ctx.lineTo(17 * sc, 0);
          ctx.closePath();
          ctx.fillStyle = ms.chunkColor;
          ctx.fill();
          // shaded right facet
          ctx.beginPath();
          ctx.moveTo(0, -h);
          ctx.lineTo(9 * sc, -h * 0.6);
          ctx.lineTo(17 * sc, 0);
          ctx.lineTo(2 * sc, 0);
          ctx.closePath();
          ctx.fillStyle = 'rgba(0,0,0,0.38)';
          ctx.fill();
          // rim light
          ctx.strokeStyle = hot;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-18 * sc, 0);
          ctx.lineTo(-8 * sc, -h * 0.7);
          ctx.lineTo(0, -h);
          ctx.stroke();
          // base pebbles
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.beginPath();
          ctx.ellipse(-20 * sc, 4, 7 * sc, 4, 0, 0, TAU);
          ctx.ellipse(20 * sc, 6, 5 * sc, 3, 0, 0, TAU);
          ctx.fill();
        } else if (kind === 'crystal') {
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(0, -8, 2, 0, -8, 40 * sc);
          g.addColorStop(0, 'rgba(140,240,255,0.34)');
          g.addColorStop(1, 'rgba(140,240,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, -8, 40 * sc, 0, TAU);
          ctx.fill();
          for (let i = 0; i < 4; i++) {
            const ang = -0.5 + i * 0.34 + (p.v - 0.5) * 0.4;
            const len = (30 + ((p.v * 7 + i * 3) % 1) * 26) * sc;
            ctx.save();
            ctx.rotate(ang);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(-6 * sc, -len * 0.55);
            ctx.lineTo(0, -len);
            ctx.lineTo(6 * sc, -len * 0.5);
            ctx.closePath();
            ctx.fillStyle = 'rgba(120,230,255,0.16)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(190,250,255,0.75)';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.85)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, -len * 0.15);
            ctx.lineTo(0, -len * 0.85);
            ctx.stroke();
            ctx.restore();
          }
          ctx.globalCompositeOperation = 'source-over';
        } else if (kind === 'antenna') {
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.beginPath();
          ctx.ellipse(5, 7, 20 * sc, 7, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = body2;
          ctx.fillRect(-14 * sc, -9, 28 * sc, 15);
          ctx.strokeStyle = hot;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(-14 * sc, -9, 28 * sc, 15);
          ctx.strokeStyle = '#1a2348';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(0, -8);
          ctx.lineTo(0, -98 * sc);
          ctx.stroke();
          ctx.strokeStyle = hot;
          ctx.lineWidth = 1.4;
          for (let i = 1; i <= 3; i++) {
            const ry = -20 * sc - i * 20 * sc;
            ctx.beginPath();
            ctx.moveTo(-8 - i, ry);
            ctx.lineTo(8 + i, ry);
            ctx.stroke();
          }
          // dish
          ctx.strokeStyle = '#22305e';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(12 * sc, -74 * sc, 13 * sc, -1.1, 1.1);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, -74 * sc);
          ctx.lineTo(12 * sc, -74 * sc);
          ctx.stroke();
          // guy wires
          ctx.strokeStyle = 'rgba(150,180,255,0.28)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, -84 * sc);
          ctx.lineTo(-34 * sc, 0);
          ctx.moveTo(0, -84 * sc);
          ctx.lineTo(34 * sc, 0);
          ctx.stroke();
          // blinking beacon
          const blink = Math.sin(t * 3 + p.v * 9) > 0.35;
          if (blink) {
            ctx.globalCompositeOperation = 'lighter';
            const bg = ctx.createRadialGradient(0, -102 * sc, 1, 0, -102 * sc, 14);
            bg.addColorStop(0, 'rgba(255,77,109,0.9)');
            bg.addColorStop(1, 'rgba(255,77,109,0)');
            ctx.fillStyle = bg;
            ctx.beginPath();
            ctx.arc(0, -102 * sc, 14, 0, TAU);
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
          }
          ctx.fillStyle = blink ? '#ff8fa3' : 'rgba(140,40,56,0.9)';
          ctx.beginPath();
          ctx.arc(0, -102 * sc, 3.6, 0, TAU);
          ctx.fill();
        } else if (kind === 'sign') {
          ctx.strokeStyle = '#1a2348';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -46 * sc);
          ctx.stroke();
          const glitch = Math.sin(t * 13 + p.v * 20) > 0.965 ? 3 : 0;
          ctx.save();
          ctx.translate(glitch, -58 * sc);
          ctx.rotate(-0.07 + Math.sin(t * 0.7 + p.v * 5) * 0.02);
          ctx.fillStyle = 'rgba(8,12,28,0.94)';
          ctx.fillRect(-27, -16, 54, 32);
          ctx.strokeStyle = hot;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(-27, -16, 54, 32);
          // scanline
          const sy = -14 + ((t * 26 + p.v * 40) % 28);
          ctx.fillStyle = 'rgba(140,240,255,0.22)';
          ctx.fillRect(-24, sy, 48, 2);
          // glyph bars
          ctx.fillStyle = 'rgba(160,240,255,0.85)';
          ctx.fillRect(-20, -9, 22, 4);
          ctx.fillRect(-20, -1, 13, 4);
          ctx.fillRect(-20, 7, 28, 4);
          ctx.fillStyle = 'rgba(255,120,160,0.9)';
          ctx.fillRect(14, -9, 7, 4);
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // ---- portal to the next map
    if (game.portal) {
      const { x, y } = game.portal;
      // beam rises 180 world px, glow radius 80 — pad 200 keeps every pixel
      // of it on screen before it is drawn
      if (this.vis(game, x, y, 200)) {
      ctx.save();
      ctx.translate(x, y);
      const open = game.portalOpen;
      const guarded = !open && game.portalGuardId > 0;
      const gc = open ? '125,255,178' : guarded ? '255,77,109' : '255,209,102';
      const pc = open ? '#7dffb2' : guarded ? '#ff4d6d' : '#ffd166';
      const pulse = 0.75 + Math.sin(t * 3) * 0.25;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = pulse;
      const g = ctx.createRadialGradient(0, 0, 6, 0, 0, 80);
      g.addColorStop(0, `rgba(${gc},0.5)`);
      g.addColorStop(0.5, `rgba(${gc},0.16)`);
      g.addColorStop(1, `rgba(${gc},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 80, 0, TAU);
      ctx.fill();
      // vertical beam
      const beam = ctx.createLinearGradient(0, -180, 0, 12);
      beam.addColorStop(0, `rgba(${gc},0)`);
      beam.addColorStop(1, `rgba(${gc},0.32)`);
      ctx.fillStyle = beam;
      ctx.fillRect(-17, -180, 34, 192);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      // stone ring base
      ctx.strokeStyle = 'rgba(6,10,24,0.95)';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, TAU);
      ctx.stroke();
      // rotating segmented arcs (red while the guardian lives)
      ctx.strokeStyle = pc;
      ctx.lineWidth = 5;
      for (let i = 0; i < 6; i++) {
        const a0 = t * (open ? 0.9 : 0.4) + (i / 6) * TAU;
        ctx.beginPath();
        ctx.arc(0, 0, 42, a0, a0 + 0.55);
        ctx.stroke();
      }
      // inner swirl
      ctx.globalCompositeOperation = 'lighter';
      const ig = ctx.createRadialGradient(0, 0, 2, 0, 0, 35);
      if (guarded) {
        ig.addColorStop(0, 'rgba(255,190,200,0.55)');
        ig.addColorStop(0.45, 'rgba(255,77,109,0.3)');
        ig.addColorStop(1, 'rgba(255,77,109,0.05)');
      } else if (!open) {
        ig.addColorStop(0, 'rgba(255,236,190,0.6)');
        ig.addColorStop(0.45, 'rgba(255,209,102,0.32)');
        ig.addColorStop(1, 'rgba(255,209,102,0.06)');
      } else {
        ig.addColorStop(0, 'rgba(225,255,238,0.9)');
        ig.addColorStop(0.45, 'rgba(125,255,178,0.42)');
        ig.addColorStop(1, 'rgba(125,255,178,0.06)');
      }
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.arc(0, 0, 35, 0, TAU);
      ctx.fill();
      // orbiting motes
      for (let i = 0; i < 6; i++) {
        const a = -t * (open ? 1.6 : 0.8) + (i / 6) * TAU;
        const mr = 26 + Math.sin(t * 2 + i) * 6;
        ctx.fillStyle = open ? 'rgba(235,255,244,0.95)' : guarded ? 'rgba(255,200,210,0.9)' : 'rgba(255,233,176,0.95)';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * mr, Math.sin(a) * mr * 0.6, 2.4, 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      // kill bar — how many more beasts must fall before the exit opens
      if (!open) {
        const need = Math.max(1, game.portalKillsNeed());
        const k = Math.min(1, game.portalKills / need);
        const bw = 96;
        ctx.fillStyle = 'rgba(6,10,24,0.88)';
        ctx.fillRect(-bw / 2 - 4, -112, bw + 8, 18);
        ctx.fillStyle = 'rgba(255,209,102,0.22)';
        ctx.fillRect(-bw / 2, -107, bw, 8);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(-bw / 2, -107, bw * k, 8);
        ctx.font = 'bold 12px "Chakra Petch", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffe9b0';
        ctx.fillText(`${game.portalKills} / ${need}`, 0, -116);
      }
      // marker chevron above (only when open)
      if (open) {
        ctx.globalAlpha = 0.55 + Math.sin(t * 4) * 0.3;
        ctx.fillStyle = '#7dffb2';
        ctx.beginPath();
        ctx.moveTo(-8, -104);
        ctx.lineTo(8, -104);
        ctx.lineTo(0, -90);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      }
    }
  }

  /** Outlands chests — bobbing, glowing, with their credit cost floating above. */
  private drawChests(game: Game) {
    if (game.mode !== 'outlands' || !game.chests.length) return;
    const ctx = this.ctx;
    for (const c of game.chests) {
      // glow r≤48, cost text to −40, bob ±4 — 70 px pad covers every pixel
      if (!this.vis(game, c.x, c.y, 70)) continue;
      const bob = Math.sin(game.time * 3 + c.x * 0.05) * 4;
      // tiers read at a glance: bronze I, gold II, mythic III — blades stay cyan
      const col = c.kind === 'buff' ? ['#e8a94d', '#ffd166', '#c77dff'][Math.min(2, c.tier - 1)] : '#79f2ff';
      const glowR = c.kind === 'buff' ? [32, 40, 48][Math.min(2, c.tier - 1)] : 34;
      ctx.save();
      ctx.translate(c.x, c.y + bob);
      if (c.kind === 'buff' && c.tier >= 3) ctx.scale(1.08, 1.08);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.3 + Math.sin(game.time * 4) * 0.1 + (c.kind === 'buff' && c.tier === 3 ? 0.12 : 0);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(10,14,32,0.92)';
      ctx.strokeStyle = col;
      ctx.lineWidth = c.kind === 'buff' && c.tier >= 2 ? 3.2 : 2.5;
      ctx.beginPath();
      ctx.roundRect(-20, -14, 40, 28, 6);
      ctx.fill();
      ctx.stroke();
      // tier II+ get a second outline; tier III gets orbiting mythic sparks
      if (c.kind === 'buff' && c.tier >= 2) {
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-24, -18, 48, 36, 8);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (c.kind === 'buff' && c.tier === 3) {
        for (let i = 0; i < 3; i++) {
          const a = game.time * 2.4 + (i / 3) * TAU;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 34, Math.sin(a) * 24, 2.6, 0, TAU);
          ctx.fillStyle = '#e2c6ff';
          ctx.fill();
        }
      }
      ctx.beginPath();
      ctx.moveTo(-20, -2);
      ctx.lineTo(20, -2);
      ctx.stroke();
      if (c.kind === 'sword') {
        // sword glyph across the lid
        ctx.save();
        ctx.rotate(-0.32);
        ctx.fillStyle = '#eaf9ff';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-9, -3.4);
        ctx.lineTo(12, -2.2);
        ctx.lineTo(17, 0);
        ctx.lineTo(12, 2.2);
        ctx.lineTo(-9, 3.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.fillRect(-12.5, -6.5, 3.5, 13);
        ctx.fillStyle = '#2a3f7a';
        ctx.fillRect(-18, -2, 6, 4);
        ctx.beginPath();
        ctx.arc(-19.5, 0, 2.4, 0, TAU);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = col;
        ctx.fillRect(-3, -6, 6, 9);
      }
      const afford = game.credits >= c.cost;
      const roman = c.tier > 0 ? ['I', 'II', 'III'][c.tier - 1] + ' ' : '';
      ctx.font = `800 14px ${CANVAS_FONT}`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(4,6,18,0.9)';
      ctx.lineWidth = 4;
      ctx.fillStyle = afford ? '#ffe9a8' : 'rgba(255,170,170,0.95)';
      ctx.strokeText(`${roman}${c.cost}`, 0, -26);
      ctx.fillText(`${roman}${c.cost}`, 0, -26);
      ctx.restore();
    }
  }

  private drawHints(game: Game, input: Input) {
    if (game.state !== 'playing' || game.hintStage > 2 || game.time > 26) return;
    const ctx = this.ctx;
    const t = this.t();
    let msg = '';
    if (game.hintStage === 0) msg = input.isTouch ? t.h1t : t.h1k;
    else if (game.hintStage === 1) msg = input.isTouch ? t.h2t : t.h2k;
    else msg = input.isTouch ? t.h3t : t.h3k;
    const life = game.hintStage === 2 ? clamp(4 - game.hintT, 0, 1) : 1;
    if (life <= 0) return;
    ctx.globalAlpha = 0.55 + Math.sin(game.time * 4) * 0.15;
    ctx.font = `700 15px ${CANVAS_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fd8ff';
    ctx.strokeStyle = 'rgba(4,6,18,0.8)';
    ctx.lineWidth = 5;
    const y = clamp(game.py - 62, 30, game.H - 30);
    ctx.strokeText(msg, clamp(game.px, 130, game.W - 130), y);
    ctx.fillText(msg, clamp(game.px, 130, game.W - 130), y);
    ctx.globalAlpha = 1;
  }

  private drawTouchUI(game: Game, input: Input, alpha: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const stick of [input.move, input.aim]) {
      if (!stick.active) continue;
      const isMove = stick === input.move;
      const col = isMove ? '#79f2ff' : '#a97bff';
      ctx.strokeStyle = this.fade(col, 0.35);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(stick.ox, stick.oy, 58, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = this.fade(col, 0.12);
      ctx.fill();
      const kx = stick.ox + stick.dx * stick.mag * 46;
      const ky = stick.oy + stick.dy * stick.mag * 46;
      ctx.globalCompositeOperation = 'lighter';
      this.blob(kx, ky, 34, col, 0.5);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = this.fade(col, 0.85);
      ctx.beginPath();
      ctx.arc(kx, ky, 21, 0, TAU);
      ctx.fill();
    }

    const swordOut = game.sw.state !== 'held';
    for (const b of input.buttons) {
      if (!b.visible) continue;
      const isBlink = b.id === 'blink';
      const col = b.id === 'portal' ? '#7dffb2' : isBlink ? (swordOut ? '#ffd166' : '#79f2ff') : '#a97bff';
      const press = b.pressed ? 1 : 0;
      ctx.globalCompositeOperation = 'lighter';
      this.blob(b.x, b.y, b.r * (1.6 + press * 0.4), col, 0.22 + press * 0.28);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = this.fade(col, 0.16 + press * 0.2);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = this.fade(col, 0.85);
      ctx.lineWidth = 2.5;
      ctx.stroke();
      if (isBlink && game.blinkCd > 0) {
        const bk = clamp(1 - game.blinkCd / game.blinkCdMax, 0, 1);
        ctx.globalAlpha = alpha * 0.55;
        ctx.strokeStyle = '#a97bff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.72, -Math.PI / 2, -Math.PI / 2 + TAU * bk);
        ctx.stroke();
        ctx.globalAlpha = alpha;
      }
      ctx.fillStyle = this.fade(col, 1);
      if (b.id === 'portal') {
        // teleport glyph: orbit ring with an in-ward arrow
        ctx.strokeStyle = this.fade(col, 1);
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.34, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.6, -Math.PI * 0.35, Math.PI * 1.15);
        ctx.stroke();
        const ea = Math.PI * 1.15;
        const ex = b.x + Math.cos(ea) * b.r * 0.6;
        const ey = b.y + Math.sin(ea) * b.r * 0.6;
        ctx.beginPath();
        ctx.moveTo(ex + 5, ey + 4);
        ctx.lineTo(ex - 5, ey - 1);
        ctx.lineTo(ex + 1, ey - 7);
        ctx.closePath();
        ctx.fill();
      } else {
        const t = this.t();
        ctx.font = `800 ${isBlink ? 13 : 11}px ${CANVAS_FONT}`;
        ctx.fillText(
          isBlink ? (swordOut ? t.btnBlink : t.btnThrow) : swordOut ? t.btnRecall : t.btnSlash,
          b.x,
          b.y + b.r * 0.02,
        );
      }
    }
    ctx.restore();
  }
}
