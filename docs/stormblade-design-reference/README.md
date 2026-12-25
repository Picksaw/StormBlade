# Stormblade Visual Design Bible

Portable visual reference for recreating the existing Stormblade look in a different rendering framework or game engine. It describes implementation-verified visual behavior and separates it from engine-specific details; it is not a gameplay or redesign brief.

## Read in this order

1. [Design system](DESIGN_SYSTEM.md) — identity, composition, preserve/adapt guidance.
2. [Color palette](COLOR_PALETTE.md) — core colors, functional colors, full map palette values.
3. [Character design](CHARACTER_DESIGN.md) — Stormborn, blade language, enemy silhouettes.
4. [Environment design](ENVIRONMENT_DESIGN.md) — arena geometry, map variants, mode-specific scenery.
5. [UI/HUD specification](UI_HUD_SPECIFICATION.md) — layout, typography, panels, screens and icons.
6. [Visual effects](VISUAL_EFFECTS.md) — glow, animation, particles and state feedback.
7. [Asset inventory](ASSET_INVENTORY.md) — source asset locations and what is / is not bundled.
8. [Screenshot references](screenshots/README.md) — provenance of the included icon reference and screenshot limitations.

## Evidence and scope

The specs were extracted by reading the existing renderer, skin data, React components, CSS, app composition and repository assets. They treat the first/default hero, blade and arena palette as the baseline, while noting selectable alternate map/skin families. Named source paths are included for traceability, but the recommendations and proportions here are written to stand alone.

`[Code-verified]` descriptions are visible in source definitions or source-rendered geometry. Translation guidance is a design-preserving recommendation, not a claim about the original implementation. Pixel and logical-unit values describe the web Canvas/DOM version and should not be interpreted as meters for 3D.

No gameplay source, UI component, or original asset was changed. The `screenshots/` folder contains a user-provided gameplay capture and a copy of the existing app icon; provenance is recorded in its README.
