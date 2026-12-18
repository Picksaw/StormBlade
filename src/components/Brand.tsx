import { useEffect, useRef } from 'react';

/* ═══════════════════════════════════════════════════════════════════
   STORMBLADE brand assets — original geometric insignia and the
   living neon-storm backdrop for the menu. Pure presentation; no
   gameplay, no external assets, deterministic and lightweight.
   ═══════════════════════════════════════════════════════════════════ */

/**
 * The Stormblade mark: a hand-jagged bolt struck through a diamond
 * blade frame. Reads at 20px, works in a single colour (currentColor
 * fallback via `mono`), cyan gradient by default.
 */
export function StormInsignia({
  className = 'h-8 w-8',
  mono = false,
  glow = true,
}: {
  className?: string;
  mono?: boolean;
  glow?: boolean;
}) {
  const id = mono ? undefined : 'sb2 insignia';
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden focusable="false">
      {!mono && (
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#b8fbff" />
            <stop offset="0.45" stopColor="#79f2ff" />
            <stop offset="1" stopColor="#3aa9d6" />
          </linearGradient>
        </defs>
      )}
      {/* diamond blade frame — thin, geometric */}
      <path
        d="M32 2 60 32 32 62 4 32Z"
        fill="none"
        stroke={mono ? 'currentColor' : `url(#${id})`}
        strokeWidth="2.4"
        strokeLinejoin="miter"
        opacity={glow ? 0.9 : 0.65}
      />
      {/* inner frame echo — depth without clutter */}
      <path
        d="M32 9 53 32 32 55 11 32Z"
        fill="none"
        stroke={mono ? 'currentColor' : `url(#${id})`}
        strokeWidth="1"
        opacity="0.28"
      />
      {/* the bolt — deliberately irregular, drawn not stamped */}
      <path
        d="M36.5 11.5 24.8 29.9l7.4.6-4.2 6.8 3.4-.4-4.6 7.6 11.9-15.4-7.2-.7 5.1-7.9z"
        fill={mono ? 'currentColor' : `url(#${id})`}
        stroke={mono ? 'currentColor' : '#d9fdff'}
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
      {/* graffiti slash ticks — urban energy, not stock icon */}
      <path
        d="M14 16.5l4.6 2.2M49.4 45l4.4 2.4M47.6 15.4l-3.9 3.1"
        stroke={mono ? 'currentColor' : '#79f2ff'}
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.75"
      />
    </svg>
  );
}

/** Jagged neon stroke used as a divider — electricity drawn across the panel. */
export function BoltDivider({ className = '', color = '#79f2ff' }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 240 8" preserveAspectRatio="none" className={className} aria-hidden focusable="false">
      <path
        d="M0 4h84l5-3.4 4 6.6 5-4.6 4 2.4h133"
        fill="none"
        stroke={color}
        strokeWidth="1.4"
        strokeLinejoin="round"
        opacity="0.55"
      />
      <path
        d="M0 4h84l5-3.4 4 6.6 5-4.6 4 2.4h133"
        fill="none"
        stroke={color}
        strokeWidth="3"
        strokeLinejoin="round"
        opacity="0.14"
        filter="blur(1.5px)"
      />
    </svg>
  );
}

/* ── deterministic RNG so the backdrop is stable per mount ─────────── */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Spark = { x: number; y: number; r: number; vx: number; vy: number; hue: 0 | 1 };
type Foe = { x: number; y: number; s: number; vx: number; sides: number; rot: number; rv: number };
type Crystal = { x: number; y: number; s: number; hue: 0 | 1 };
type Bolt = { pts: number[][]; branches: number[][][]; life: number; max: number; color: string };

/** Generate a jagged lightning polyline by midpoint displacement. */
function strikeBolt(rand: () => number, x0: number, y0: number, x1: number, y1: number): number[][] {
  let pts: number[][] = [[x0, y0], [x1, y1]];
  for (let pass = 0; pass < 5; pass++) {
    const next: number[][] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      next.push(pts[i]);
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const off = (rand() - 0.5) * len * 0.42;
      next.push([mx + (-dy / len) * off, my + (dx / len) * off]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

/**
 * Living arena backdrop: slow grid, drifting sparks, distant polygon
 * foes, emerald/cyan crystals, and an occasional neon graffiti strike.
 * Animates only when motion is allowed and the tab is visible.
 */
export function StormBackdrop({ seed = 7, className = '' }: { seed?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce =
      document.documentElement.classList.contains('sb-reduce') ||
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const rand = mulberry32(seed);
    let w = 0;
    let h = 0;
    let raf = 0;
    let running = true;

    const sparks: Spark[] = [];
    const foes: Foe[] = [];
    const crystals: Crystal[] = [];
    const bolts: Bolt[] = [];
    const edgeBolts: { pts: number[]; forks: number[][]; hue: string }[] = [];
    // pointer parallax
    let pmx = 0;
    let pmy = 0;
    let tmx = 0;
    let tmy = 0;
    let nextStrike = 1.2 + rand() * 2.5;

    const layout = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      sparks.length = 0;
      const nSpark = Math.round(Math.min(46, Math.max(22, (w * h) / 34000)));
      for (let i = 0; i < nSpark; i++) {
        sparks.push({
          x: rand() * w,
          y: rand() * h,
          r: 0.6 + rand() * 1.7,
          vx: (rand() - 0.5) * 5,
          vy: -3 - rand() * 7,
          hue: rand() < 0.24 ? 1 : 0,
        });
      }

      foes.length = 0;
      for (let i = 0; i < 4; i++) {
        foes.push({
          x: rand() * w,
          y: h * (0.28 + rand() * 0.5),
          s: 14 + rand() * 26,
          vx: (rand() < 0.5 ? -1 : 1) * (4 + rand() * 8),
          sides: 3 + Math.floor(rand() * 3),
          rot: rand() * Math.PI * 2,
          rv: (rand() - 0.5) * 0.5,
        });
      }

      // persistent FORKED corner lightning — graffiti-energy frame
      edgeBolts.length = 0;
      const makeEdge = (fx: number, fy: number, dx: number, dy: number, hue: string) => {
        const pts = [fx, fy];
        let x = fx;
        let y = fy;
        for (let i = 0; i < 7; i++) {
          x += dx * (w * 0.05) + (rand() - 0.5) * 40;
          y += dy * (h * 0.09) + (rand() - 0.5) * 30;
          pts.push(x, y);
        }
        const forks: number[][] = [];
        for (let f = 0; f < 2; f++) {
          const at = (2 + Math.floor(rand() * 3)) * 2;
          if (at + 1 >= pts.length) continue;
          let fx2 = pts[at];
          let fy2 = pts[at + 1];
          const fp = [fx2, fy2];
          for (let i = 0; i < 4; i++) {
            fx2 += (rand() - 0.5) * 56;
            fy2 += dy * 26 + (rand() - 0.5) * 34;
            fp.push(fx2, fy2);
          }
          forks.push(fp);
        }
        edgeBolts.push({ pts, forks, hue });
      };
      makeEdge(w * 0.06, -24, 1, 1, '121,242,255');
      makeEdge(w * 0.94, h + 24, -1, -1, '169,123,255');

      crystals.length = 0;
      const nC = 7;
      for (let i = 0; i < nC; i++) {
        crystals.push({
          x: (i + 0.5) * (w / nC) + (rand() - 0.5) * 60,
          y: h - 18 - rand() * 70,
          s: 7 + rand() * 14,
          hue: rand() < 0.3 ? 1 : 0,
        });
      }
    };

    const drawGrid = () => {
      ctx.save();
      ctx.strokeStyle = 'rgba(120, 170, 220, 0.055)';
      ctx.lineWidth = 1;
      const step = 52;
      ctx.beginPath();
      for (let x = 0; x <= w; x += step) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
      }
      for (let y = 0; y <= h; y += step) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
      }
      ctx.stroke();
      ctx.restore();
    };

    // synthwave perspective floor under the flat grid — scrolling toward viewer
    const drawFloor = (t: number) => {
      const hy = h * 0.66;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-40, hy, w + 80, h - hy + 40);
      ctx.clip();
      const vpX = w / 2;
      const scroll = reduce ? 0 : (t * 0.35) % 1;
      for (let i = 0; i < 15; i++) {
        const k = (i + scroll) / 15;
        const y = hy + Math.pow(k, 2.3) * (h - hy);
        const a = 0.045 + k * 0.11;
        ctx.strokeStyle = `rgba(121,242,255,${a})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-40, y);
        ctx.lineTo(w + 40, y);
        ctx.stroke();
      }
      for (let i = -12; i <= 12; i++) {
        const bx = w / 2 + i * (w / 8);
        ctx.strokeStyle = 'rgba(169,123,255,0.075)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(vpX, hy);
        ctx.lineTo(bx, h + 10);
        ctx.stroke();
      }
      const g = ctx.createLinearGradient(0, hy - 26, 0, hy + 30);
      g.addColorStop(0, 'rgba(121,242,255,0)');
      g.addColorStop(0.5, 'rgba(121,242,255,0.10)');
      g.addColorStop(1, 'rgba(169,123,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-40, hy - 26, w + 80, 56);
      ctx.restore();
    };

    const drawCrystal = (c: Crystal, t: number) => {
      const col = c.hue ? '169,123,255' : '121,242,255';
      const pulse = 0.55 + 0.2 * Math.sin(t * 1.6 + c.x);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.globalAlpha = 0.5;
      ctx.shadowColor = `rgba(${col},0.9)`;
      ctx.shadowBlur = 12 * pulse;
      ctx.fillStyle = `rgba(${col},0.85)`;
      ctx.beginPath();
      ctx.moveTo(0, -c.s);
      ctx.lineTo(c.s * 0.5, -c.s * 0.15);
      ctx.lineTo(0, c.s);
      ctx.lineTo(-c.s * 0.5, -c.s * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const drawFoe = (f: Foe) => {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.16)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= f.sides; i++) {
        const a = (i / f.sides) * Math.PI * 2;
        const px = Math.cos(a) * f.s;
        const py = Math.sin(a) * f.s;
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    };

    const drawBolts = (dt: number) => {
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life += dt;
        const grow = Math.min(1, b.life / 0.22);
        const fade = b.life > 0.45 ? Math.max(0, 1 - (b.life - 0.45) / (b.max - 0.45)) : 1;
        if (b.life >= b.max) {
          bolts.splice(i, 1);
          continue;
        }
        const n = Math.max(2, Math.floor(b.pts.length * grow));
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = b.color;
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 16;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(b.pts[0][0], b.pts[0][1]);
        for (let k = 1; k < n; k++) ctx.lineTo(b.pts[k][0], b.pts[k][1]);
        ctx.save();
        ctx.globalAlpha = fade * 0.3;
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.restore();
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        // branches
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1.5;
        for (const br of b.branches) {
          const bn = Math.max(2, Math.floor(br.length * grow));
          ctx.beginPath();
          ctx.moveTo(br[0][0], br[0][1]);
          for (let k = 1; k < bn; k++) ctx.lineTo(br[k][0], br[k][1]);
          ctx.stroke();
        }
        ctx.restore();
      }
    };

    const spawnBolt = () => {
      const x0 = w * (0.12 + rand() * 0.76);
      const x1 = x0 + (rand() - 0.5) * w * 0.3;
      const pts = strikeBolt(rand, x0, -10, x1, h * (0.35 + rand() * 0.4));
      const branches: number[][][] = [];
      const nb = 1 + Math.floor(rand() * 2);
      for (let i = 0; i < nb; i++) {
        const anchor = pts[4 + Math.floor(rand() * (pts.length - 8))];
        if (!anchor) continue;
        branches.push(
          strikeBolt(rand, anchor[0], anchor[1], anchor[0] + (rand() - 0.5) * 160, anchor[1] + 40 + rand() * 80),
        );
      }
      const color = rand() < 0.3 ? 'rgba(169,123,255,0.95)' : 'rgba(121,242,255,0.95)';
      bolts.push({ pts, branches, life: 0, max: 1.15, color });
    };

    // film grain — realism layer
    const grainCanvas = document.createElement('canvas');
    grainCanvas.width = 96;
    grainCanvas.height = 96;
    const gctx = grainCanvas.getContext('2d');
    if (gctx) {
      const img = gctx.createImageData(96, 96);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = 140 + Math.random() * 115;
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = Math.random() * 26;
      }
      gctx.putImageData(img, 0, 0);
    }
    const grainPat = ctx.createPattern(grainCanvas, 'repeat');

    let last = performance.now();
    const strokePts = (pts: number[]) => {
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    };
    const drawEdgeBolts = (t: number) => {
      for (let b = 0; b < edgeBolts.length; b++) {
        const bolt = edgeBolts[b];
        const { pts, forks, hue } = bolt;
        if (pts.length < 4) continue;
        let pulse = reduce ? 0.2 : 0.15 + 0.06 * Math.sin(t * 1.6 + b * 2.4);
        if (!reduce && Math.sin(t * 13 + b * 7.3) > 0.982) pulse *= 0.35;
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        strokePts(pts);
        ctx.strokeStyle = `rgba(${hue},${pulse * 0.3})`;
        ctx.lineWidth = 16;
        ctx.stroke();
        ctx.strokeStyle = `rgba(${hue},${pulse * 0.7})`;
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.strokeStyle = `rgba(${hue},${Math.min(0.85, pulse * 2.4)})`;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        for (const f of forks) {
          if (f.length < 4) continue;
          strokePts(f);
          ctx.strokeStyle = `rgba(${hue},${pulse * 0.85})`;
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.strokeStyle = `rgba(${hue},${Math.min(0.7, pulse * 1.8)})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();
      }
    };

    const frame = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;

      ctx.clearRect(0, 0, w, h);
      drawGrid();
      if (!reduce) {
        pmx += (tmx - pmx) * 0.045;
        pmy += (tmy - pmy) * 0.045;
      }
      ctx.save();
      ctx.translate(pmx * 16, pmy * 10);
      drawFloor(t);
      drawEdgeBolts(t);
      ctx.restore();

      for (const c of crystals) drawCrystal(c, t);
      for (const f of foes) {
        if (!reduce) {
          f.x += f.vx * dt;
          f.rot += f.rv * dt;
          if (f.x < -60) f.x = w + 60;
          if (f.x > w + 60) f.x = -60;
        }
        drawFoe(f);
      }

      for (const s of sparks) {
        if (!reduce) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          if (s.y < -8) {
            s.y = h + 8;
            s.x = rand() * w;
          }
          if (s.x < -8) s.x = w + 8;
          if (s.x > w + 8) s.x = -8;
        }
        const col = s.hue ? '169,123,255' : '121,242,255';
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.shadowColor = `rgba(${col},0.9)`;
        ctx.shadowBlur = 8;
        ctx.fillStyle = `rgba(${col},0.95)`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (!reduce) {
        nextStrike -= dt;
        if (nextStrike <= 0) {
          spawnBolt();
          nextStrike = 2.0 + rand() * 3.0;
        }
        drawBolts(dt);
      }

      if (!reduce && grainPat) {
        ctx.save();
        ctx.globalAlpha = 0.05;
        ctx.fillStyle = grainPat;
        ctx.translate(-((Math.random() * 96) | 0), -((Math.random() * 96) | 0));
        ctx.fillRect(0, 0, w + 96, h + 96);
        ctx.restore();
      }

      raf = requestAnimationFrame(frame);
    };

    const onVis = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (running && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };

    layout();
    if (reduce) {
      // single static frame
      ctx.clearRect(0, 0, w, h);
      drawGrid();
      drawFloor(0);
      drawEdgeBolts(0);
      for (const c of crystals) drawCrystal(c, 0);
      for (const f of foes) drawFoe(f);
    } else {
      raf = requestAnimationFrame(frame);
    }

    const onResize = () => layout();
    const onPointer = (e: PointerEvent) => {
      if (reduce) return;
      tmx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      tmy = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer);
    };
  }, [seed]);

  return <canvas ref={ref} aria-hidden className={`pointer-events-none ${className}`} />;
}
