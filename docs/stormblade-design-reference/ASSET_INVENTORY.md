# Asset Inventory (Visual Reference)

## Summary

The source contains **very little authored in-game art**. The rendered gameplay look is predominantly procedural geometry, CSS gradients, SVG UI glyphs and Canvas-generated glow/particles. No external gameplay sprite sheet, texture atlas, 3D model, character portrait, environment image, or gameplay screenshot was found in the repository file tree.

## Relevant source materials

| Location | Type | Design relevance |
|---|---|---|
| `src/game/render.ts` | Procedural Canvas2D renderer | Main source for player, enemies, weapons, floor, rings, grid, cracks, obstacles, pickups, particles, overlays, touch rendering, camera-like transforms. No raster character assets. |
| `src/game/skins.ts` | TypeScript color/shape metadata | 31 hero palette records, 41 sword palette records, 10 map palettes, Blade Rush variants; baseline defaults appear first in catalogs. |
| `src/game/axe-path.ts` | Procedural path geometry | Shuriken/axe silhouette used for relevant sword types and previews. |
| `src/game/engine.ts` | Runtime entity/effect data | Character radii, states, particle categories, ring/bolt data, obstacle/pickup/game-mode types. Not itself a picture asset. |
| `src/components/Ui.tsx` | React UI + inline SVG | HUD, hearts, shield, coin/gem, icons, previews, menus/popups, panel and button usage. |
| `src/components/Menu.tsx` | React UI + inline SVG | Start screen, 4 mode icons, guide, panels, hero/blade/map previews. |
| `src/index.css` | CSS and Google Font imports | Type system, brand tokens, panels/buttons/glows, menu aurora/grid, animations. |
| `public/icon.svg` | Authored source vector mark / key art | 512x512 rounded-square app icon: radial navy background, cyan/violet frames, diagonal Stormblade with gold lightning core, large gold bolt. Strong single-image identity reference but not gameplay composition. |
| `electron/icon.png` | Raster app icon | Existing app-icon render. A byte-for-byte copy is included in `screenshots/stormblade-app-icon.png` solely as a portable visual reference. It is not a screenshot. |
| `android/app/src/main/res/**/splash.png` | Android launch/splash resources at device densities/orientations | Platform launch imagery, not gameplay scene. Existing files are left untouched and are not copied here because they duplicate launch artwork and are not gameplay views. |
| `android/app/src/main/res/mipmap-*/ic_launcher*.png`, `public/manifest.json` | Android/PWA launcher variants and metadata | App identity assets, not in-game art. |
| `src/components/Ui.tsx` | SVG icon/previews | Mode symbols (crossed blades, chevrons, axe, letter tiles), hero/blade/map cards, heart/shield/currency. Inlined as code rather than separate files. |

## Screenshot folder

- `screenshots/stormblade-gameplay.png` is the user-provided 1878 × 950 gameplay screenshot. It is a visual reference for the live battle composition and visible HUD, not a repository-authored asset. Provenance and a factual description are recorded in `screenshots/README.md`.
- `screenshots/stormblade-app-icon.png` is a copy of the tracked `electron/icon.png`. It is a **brand/app icon reference**, not a gameplay screenshot.
- The gameplay capture is one observed state; the procedural `Renderer` remains the authority for exact behavior and the code-defined visual system.

## Asset portability and rights

For a separate project, these documents provide a visual recipe; they do not include or repackage the application source or all of its skin records. The repository is MIT licensed (`LICENSE`), but a port should still retain applicable attribution/license obligations when reusing existing source or icon art. For a clean-room recreation, recreate geometry and visual treatment from the specification rather than copying the original code/assets.

## No unsupported assumptions

Catalog names such as "Frost Citadel" or "Emerald Jungle" correspond to palette entries. The renderer still uses the same procedural flat floor and does not load biome-specific scene assets. No font files are bundled; web font names are imported from Google Fonts with system fallbacks. No audio assets exist for visual design purposes; audio is procedurally synthesized.