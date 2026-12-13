# Environment and Arena Design

## Default map: Storm Arena / Tempest Void

The arena is an abstract flat overhead fighting space, not a natural landscape. The center is subdued blue-indigo, falling off to near-black at the perimeter, and surrounded by a darker void. There are no authored buildings, horizon, sky, props or scenic silhouettes in the standard arena. Contrast from the characters and FX defines the scene.

**Directly implemented in `src/game/render.ts`:**
1. Fill padded canvas with map void color `bg0` (default `#05060F`).
2. Fill play area with radial gradient centered at `(W/2,H/2)`: `floorCenter` at radius 10, `floorMid` at stop 0.55, `floorEdge` at stop 1; final radius `max(W,H)*0.72`.
3. Draw regular 60-logical-unit grid, 1px wide, in default `rgba(94,132,255,.10)`.
4. Add 14 procedural broken multi-segment cracks/runes with 2px stroke; each is four random line segments, low-opacity blue in Storm Arena. These are generated when background texture is built, so exact arrangement is not fixed.
5. Draw three centered concentric rings with radii `min(W,H)*0.14*i` for i=1..3 (thus ~14%, 28%, 42% of the shorter dimension); 2px low-opacity blue stroke.
6. Frame the play area: outer rectangle inset around 1.5 logical units, 3px outer colored stroke; second rectangle inset 6, 12px broad translucent violet/cyan band. A 60-unit pad lets the background extend under screen shake.

On top of this baked background, screen-space overlays add a strong radial black vignette, subtle scanline pattern (5% opacity), temporary flash tints, danger red at low health, and pulsing gold edge during Overcharge. Race mode additionally draws brighter cyan horizontal grid lines at the same 60-unit spacing, offset by scroll distance. The stable grid and center rings provide spatial reference but remain low contrast.

## Readability and geometry

- Keep center floor brighter than edge, but still dark enough that `#79F2FF` and enemy outlines pop.
- Grid is orthogonal and delicate; it is not a glowing wireframe. It should recede behind characters.
- Cracks are few, sparse, irregular, branching/angled line motifs; they read as faint rune/stone fissures rather than realistic textured rock.
- Rings are exact circles centered on arena. They should remain geometrically aligned, not perspective ellipses.
- The perimeter is an unbroken rectangle. Outer line is relatively crisp and bright; thick inner edge is much softer/translucent. The map border grounds the play space.
- Keep empty areas broad. Avoid decorative clutter behind combat or labels.

## Mode-specific environment elements

- **Battle:** static top-down square/rectangular bounded arena with centered circles and free movement.
- **Race / Blade Rush:** scrolling horizontal grid treatment, moving obstacles and edge-to-edge lane geometry. Obstacles are flat dark blocks in map enemy-body color with map-color outlines: wall with gap, timed laser gate, spike block, or crusher row. Closed laser = thick layered red beam (soft broad glow, saturated inner red, pale white-hot center) and gold chevrons. Open laser = dashed green corridor and green-lit emitters. Blade Rush objects may show a narrow HP bar.
- **Lexicon:** retains arena floor while drawing floating outlined letter tiles and word/time UI; completed/incorrect word state uses green/red tiles.
- **Lava pools:** under other gameplay elements; orange/red radial disk with yellow center, pulsing edge, low-opacity warm glow.

Mode-specific visual detail is an overlay on the same design system, not a different rendering style.

## Alternate map palettes

There are ten selectable maps in `src/game/skins.ts`; geometry remains the same while void/floor/grid/cracks/rings/borders/enemy palette changes. Catalogs: Storm Arena (blue-violet storm), Green Circuit (deep green matrix), Solar Temple (brown/amber), Magma Inferno (red volcanic), Astral Nebula (purple), Frost Citadel (blue ice), Shadow Abyss (purple-black), Neon Tokyo (magenta/cyan), Lunar Eclipse (navy ice), Emerald Jungle (deep green/gold). Exact values for every role are in [COLOR_PALETTE.md](COLOR_PALETTE.md). Some map names imply themes, but code does not render theme-specific plants, rocks, clouds, architecture or celestial props; do not infer those.

## 3D adaptation guidance

Build a single flat arena floor or a very shallow platform, viewed by a fixed orthographic camera. Use a dark radial gradient material/vertex tint under fine emissive grid decals. Draw irregular cracks as a small set of faint line decals, center circles as low-intensity circular decals, and two layered edge treatments for border. If translating to actual terrain, keep relief almost flat and low amplitude so overhead silhouettes and HUD contrast do not change. Avoid horizon, camera orbit, atmospheric scenery, high-frequency texture, or added structures; none are established in the reference game.

## Not established by the code

- Actual physical arena shape/dimensions, texture resolution or real-world units.
- Persistent crack layout; it is random every rebuild.
- A formal world-space lighting setup, shadow map, terrain height, or authored environmental asset. Canvas radial gradients and shadow ellipses are the only evidenced lighting/depth cues.
- Exact arena screenshot. Repository has no gameplay capture; see `screenshots/README.md`.