# Visual Effects, Lighting, Particles, and Animation

All listed behaviors are directly represented in `src/game/render.ts` or its game data types in `src/game/engine.ts`. Values are Canvas logical units / seconds in source, not real-world 3D units.

## Bloom and glow model

- Renderer caches a 128x128 radial-gradient canvas for each color. Gradient color stops: solid input color at center, same RGB at alpha `.55` at radius fraction `.35`, transparent by radius 1. Drawn scaled to a requested diameter with chosen global alpha.
- Most glow effects use Canvas `globalCompositeOperation='lighter'` (additive blending) and then restore normal compositing. This produces small localized bloom, not a scene-wide post-process. Glow should stay controlled: CSS comment says heavy neon bloom reads as cheap.
- In 3D: emulate with emissive object/edge plus small local light and a restrained bloom threshold. Keep bright core sharp, halo soft and local; avoid uniformly glowing surfaces.

## Player effects

- **Base aura:** centered radial glow in hero main color, nominal radius `2.6r`, alpha `.30`; Overcharge radius `3.6r`, alpha `.50`. Might adds orange radius `3.2r` alpha `.28`; ghost pass magenta `#F0A0FF` radius `3.4r` alpha `.30`; magnet lime radius `3r` alpha `.24`.
- **Charge:** partial circular arc starts at top and fills clockwise in cyan, 3px stroke at radius `r+9`; Overcharge switches to gold. Blink recharge arc violet 2.5px at `r+16`; Might duration orange 3px at `r+22`.
- **Blink:** afterimages last `.34s`; fading additively blended halo and outline ring, alpha proportional to remaining time and ghost strength. Afterimage ring expands from ~`.7r` to `1.2r`. Invulnerability also blinks player opacity at a 22Hz phase.
- **Aim:** while holding throw, dashed guide in hero primary color, 2px line, dash `[7,10]`, offset moves at 45 logical units/sec; alpha `.32` mouse, `.5` touch.
- **Slash:** lasts `.24s`; broad partial radial sector. White-tinted transparent gradient, cyan (`rgba(121,242,255,.5)`) or gold (`rgba(255,209,102,.55)`) at 70%, fading transparent at outer radius. Leading edge is white and bright; overcharge reaches 1.3x longer. Preserve fast sweep and short duration.
- **Shield:** pulsing cyan glow and paired fine circular outlines at `2.1r`, inner bright white line; pulse driven at 8 radians/sec.
- **Magnet:** dashed lime ring at radius ~143 logical units, dash `[10,12]`, animated offset 60 units/sec, gently pulsing alpha.

## Enemy, hazard, and arena FX

- **Spawn marks:** colored glow and an expanding ring with three short rotating broken ring arcs; ring and opacity pulse rapidly (26 radians/sec), marks rotate at 3 radians/sec.
- **Hit/death:** brief white hit-flash body; sparks, triangular shards, motes; camera shake/whole-screen flash support impact. Particles have up to 480 active slots; particle types are line-sparks, glowing motes and triangular shards. Colors inherit current map / hero / attack.
- **Windup/dash:** bright expanded localized glow and ring on Brute/Goliath; basic beast glow orange (`#FF8A3D`) at wind/dash; Wisp/Weaver tendrils rotate/waver and glow; Boss silhouettes use enlarged colored halos. Signal should be brief and legible, not constant.
- **Frozen state:** pale ice halo radius `2.4r` at alpha `.4`, circular shell radius `1.35r`, 3 cross-cutting pale strokes. Frozen state must remain readable against all map colors.
- **Lava pool:** floor decal, orange broad halo, radial fill yellow `#FFD166` center to red `#FF5C38` to transparent dark red; opacity follows remaining lifetime. Outer ring radius gently oscillates at 5 rad/sec and fill pulse at 9 rad/sec.
- **Closed laser:** broad red glow, layered beam widths ~22px/11px/4px (red/pink/white core), pulsing at 16 rad/sec; gold arrow chevrons. Open state uses green dashed line and green-lit emitters. The red-vs-green status encoding is unambiguous.
- **Damage vignette:** black radial edge vignette always at approximately `.72` alpha, with small pulse; low-health/damage adds red outer radial fade (stronger at one HP). Overcharge adds an amber edge tint with alpha `.10 ± .03`, oscillating at 9 rad/sec.
- **Screen flash:** temporary full-screen additive tint at half the current flash intensity.
- **Scanline:** 4x4 texture canvas with top row filled `#0A1030`, repeated over screen at 5% opacity.
- **Ground shadows:** flat dark elliptical contact shadows at alpha `.35` enemy / `.4` player. No complex cast shadows or physical lighting are evidenced.

## Pickup visual language

- Common green heart pickup: bob 3px with a 5-rad/sec sine; green halo radius 24 at alpha `.5`, filled heart glyph `#7DFFB2` with dark-green outline.
- Rare cyan gem: vertical faceted diamond, bob 5px, rotates 1.8 rad/sec, pulse at 7 rad/sec. Layered cyan halo `#7AF5FF`, white inner halo, pale-blue diamond (`#BDF6FF`) with white outline/facet strokes.
- Orbs use bobbing, colored circular glows and type-specific simple icons; code-defined palette in `src/components/Menu.tsx` guide legend: Might orange, Thunder cyan, Surge gold, Tri cyan, Freeze ice, score x2 orange, blink cyan, speed green, slow violet, hyper-speed red, ghost pink, magnet lime, shield cyan. Exact visual icon forms are procedural `drawOrbs` in `render.ts`.

## UI animation and text glow

- Score has subtle 10px cyan text shadow at 25% opacity; gold/red equivalents use 28%; these are intentionally faint.
- `floaty`: 3.4s ease-in-out, vertical travel 6px.
- `flicker`: 5s linear, brief opacity dips to `.45` and `.6`.
- `popIn`: `.26s`, starts 92% size and 10px lower, overshoot curve `cubic-bezier(.2,1.3,.4,1)`.
- `slideDown`: `.3s` ease-out from 14px above.
- `pulseRing`: 1.4s ease-out, amber ring expands/fades to 18px.
- Menu aurora: 26s ease-in-out alternate drift up to 4% horizontally, 3% vertically, rotate 8°, scale 1.12. Reduced-motion disables aurora animation.
- Button active state is a subtle 1px depression and ~1.5% scale reduction.

## Motion translation for another engine

Retain the *visual timing relationships*: quick attack strokes; brief flashes; slow ambient menu movement; small repeated idle motions; smooth meters; telegraphed enemy windups. Use pooled particles and effects that support additive blending if available. If not, layer low-alpha soft sprites behind hard-edged bright cores. Do not convert effects into persistent fog, overexposed bloom, volumetric beams, realistic smoke or excessive camera shake: those effects are not the source's look.