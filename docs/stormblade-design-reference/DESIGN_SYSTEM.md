# Stormblade Visual Design System

## Purpose and evidence convention

This is a portable description of Stormblade's implemented visual identity for recreation in another engine or platform. It is derived from the game source, not a redesign. **Code-verified** means directly represented in a source asset, renderer, component, or style. **Translation guidance** is an implementation-neutral interpretation to help preserve the same read in a new renderer. Where the source has multiple selectable skins, the first/default entry is the baseline; alternate palettes are variations of the same design system.

Primary evidence: `src/game/render.ts` (Canvas2D game rendering), `src/game/skins.ts` (skin catalogs), `src/components/Ui.tsx` (HUD and screens), `src/components/Menu.tsx` (menu and guide), `src/index.css` (global styles), `src/App.tsx` (viewport composition), `public/icon.svg` (key art), and `README.md`.

## Identity in one sentence

A high-contrast, top-down **neon storm arena**: nearly black indigo void, subdued blue-violet tiled floor and rings, tiny graphic ninja silhouettes, bright cyan lightning-blade/player accents, magenta-red angular monsters, and a restrained set of gold, violet, green, and ice-blue signals.

The tone combines arcade action readability with sleek sci-fi/fantasy. It is not realistic, painterly, or a conventional detailed 3D environment. Shapes are crisp and icon-like, with selective emissive glow against broad dark negative space. The interface uses the same dark navy foundation but moves toward translucent glass panels, hairline borders, cyan text, and gold currency/action highlights.

## Visual invariants to preserve

1. **Darkness is structural.** Most of the frame is very dark navy/near-black; bright pixels are reserved for the hero, weapons, hazards, pickups, and essential status.
2. **Cyan is the player/storm signature.** The default Stormborn hero and starter Stormblade are icy cyan/white with cyan outlines and charge effects. Gold takes over during Overcharge.
3. **Enemy bodies remain dark and readable by silhouette.** Red/pink outlines and eyes differentiate threats from the hero; category-specific accents (orange, violet, ice, gold) further distinguish types.
4. **A flat arena is described by geometry, not scenery.** Fine regular grid, a few broken rune-like paths, three concentric center rings, a strong inset perimeter, radial floor falloff and vignette. The floor stays uncluttered.
5. **Use precise thin lines plus local bloom.** Edges are crisp and graphic; a radial halo or additive stroke gives energy, but broad neon bloom is deliberately restrained (the CSS comments explicitly caution against heavy bloom).
6. **Hierarchy is functional.** Score/health top-left, wallet and pause/sound/wave top-right, game action unobstructed in the center, temporary combo feedback center screen.
7. **The default camera is fixed overhead and orthographic in effect.** No perspective horizon or camera orbit is rendered. Entities rotate toward facing/attack direction; the board remains stable except brief screen shake.

## Composition, scale, and rendering

- **Code-verified:** The playfield is one full-viewport canvas beneath a separate DOM HUD (`src/App.tsx`). Renderer coordinates are scaled to the viewport; `Renderer.resize` derives logical game dimensions from CSS viewport dimensions and limits device-pixel ratio to the selected quality setting. Scale is `clamp(hypot(width,height)/1150, 0.62, 1.4)`. Canvas drawing uses Canvas2D transforms, and game updates run at a fixed 60 Hz step.
- **Code-verified:** The view uses a static centered floor texture, player/enemies/pickups drawn in arena coordinates, a border, and screen-space vignette/flash/scanline overlays. `shakeX/shakeY` shifts world rendering for impact. There is no separate camera object, parallax environment, or perspective projection in the source.
- **Translation guidance:** Use an orthographic camera looking straight down. Make the playable board fill the safe viewport, with the hero near visual center and enough dark margins/edge to communicate arena bounds. Pin HUD elements to safe-area corners rather than scaling the whole UI with world objects. Apply camera shake sparingly and only on impactful events.
- **Not established:** An authored target aspect ratio or a single canonical capture resolution. The code responds to arbitrary viewport sizes, including device orientation changes.

## Shape and material language

- Player and enemies are procedural polygon/curve drawings, mostly flat filled silhouettes, outlined in luminous color. Bodies have little or no texture. Eyes, center sigils, spikes, and weapon cores are high-contrast landmarks.
- Weapons use long angular blades, a bright white/cyan blade plane, a narrow colored energy core, defined crossguard and dark grip; shape may change by sword class (longsword, katana, greatblade, saber, dagger, shuriken/axe, spear).
- Arena elements are straight grid lines and rectangular boundaries with a few circular rings. Interface components are rounded rectangles/cards, while game-world shapes are primarily angular or circular.
- Materials can be adapted into 3D as matte/dark body surfaces, colored emissive edge/core strips, and soft local light. Do not turn every surface into a glossy neon object.

## Color hierarchy

The main token set is `#05060F` ink, `#79F2FF` storm cyan, `#A97BFF` violet, `#FFD166` gold, and `#FF4D6D` crimson. The canonical Storm Arena also uses `#141C3F` at floor center fading through `#0C1130` to `#06081A`. These are not interchangeable accents: cyan identifies player/system, gold currency/Overcharge, crimson damage/enemy threat, violet cooldown/wave/arcane status, and green positive pickup/success. See [COLOR_PALETTE.md](COLOR_PALETTE.md) for exact catalog colors and alpha values.

## Type and interface identity

The UI font is Chakra Petch (400/500/600/700), with Vazirmatn for Persian/Arabic coverage and platform sans fallbacks. Typography is squared/technical but legible. Short uppercase labels use generous tracking; numeric values use tabular numerals. Larger score and state labels carry the strongest weight and sometimes a subtle colored text shadow. Game canvas text uses the same family at 700/600/800 weights.

The DOM interface is dark glass: `rgba(15,23,42,.72)`, slate border, deep shadow and 8px blur for generic panels; cyan gradient primary buttons, cyan-tinted ghost buttons, rounded-xl controls, and compact outlined icon buttons. Across the game HUD, transparency and minimal ornament preserve view of the arena. See [UI_HUD_SPECIFICATION.md](UI_HUD_SPECIFICATION.md).

## Menus and supporting screens

The start screen uses a distinct but related layered background: `#070B16` base, low-opacity cyan light at upper-left, violet upper-right, blue-green lower glow, masked 46px slate grid, dark lower fade, and slow blurred cyan-violet aurora. Header lockup is a cyan bolt plus tracked STORMBLADE wordmark and small PICKSAW STUDIO byline. Responsive cards cover player identity/wallet, four modes, start action, score boards, daily challenges and customization access. The guide, armory, daily, authentication, pause, and game-over views are dark overlays/panels, not separate art styles.

Menu mode accents: Battle cyan `#79F2FF`, Race violet `#A97BFF`, Blade Rush gold `#FFD166`, Lexicon green `#6DFFB0`. SVG line icons are simple 24-unit stroke drawings. See [UI_HUD_SPECIFICATION.md](UI_HUD_SPECIFICATION.md).

## Element status for a 3D port

### Preserve (identity-defining)
- Overhead stable arena composition; dark navy/indigo void and edge vignette.
- Default storm palette, luminous cyan hero/sword identity, gold Overcharge, danger-red enemy treatment.
- Sharp simple hero/enemy silhouettes, luminous outlines/core marks, sparse geometric arena markings.
- Strong value separation and restraint in bloom; thin technical UI, compact readable numeric hierarchy.
- Distinct colors and shapes for threat, status, pickup, and mode categories.

### May change (implementation-specific)
- Canvas2D draw calls, DOM/Tailwind class names, CSS gradients, fixed 60Hz mechanics, device pixel ratio, file layout, shader/post-processing technique, and internal logical dimensions.
- Exact pixel sizing may be reflowed for Android safe areas, touch reach and resolution, provided relative hierarchy and corner placement remain.

### Adapt to 3D without changing identity
- Extrude existing flat polygons slightly or use low-poly faceted forms; preserve the top-down silhouette and frontal landmarks (eyes/sigil/spikes) visible from above.
- Replace Canvas radial blobs with small emissive materials plus a restrained bloom pass/local point light. Keep bloom radius/intensity visually comparable, not global.
- Build floor grid, cracks and rings as decals/emissive line meshes on a flat plane; use a dark radial material gradient and edge vignette rather than adding literal scenery.
- Use orthographic camera with minimal/no perspective distortion, soft grounding shadows, flat or very subtle ambient lighting. Avoid photorealistic PBR, naturalistic landscapes, detailed character faces, and camera tilt that hides the icon silhouettes.
- Recreate the HTML overlay as native UI using the same information hierarchy, transparent navy panels, thin borders and type scale relationships.

## Known uncertainty

Most in-game art is generated procedurally at runtime; there is no sprite/model library. A user-provided gameplay screenshot is included in `screenshots/stormblade-gameplay.png` as a visual reference, alongside the repository app icon. The screenshot is one captured state, not a specification for all modes or animation frames. There is no evidence for a canonical world-unit-to-meter ratio, physical 3D height, exact shader bloom in another engine, or the intended real-world proportions of an Android 3D character.