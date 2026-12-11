# Character and Weapon Design

## Rendering basis

There are no character sprite sheets or 3D models. Player and enemies are drawn as compact procedural vector-like shapes in `src/game/render.ts` with `CanvasRenderingContext2D`. Default character scale is set by runtime logical radii, not a human height. When porting, reproduce the silhouette and graphic landmarks rather than treating source radii as meters.

## Player: Stormborn (default)

**Silhouette:** a tiny hooded, faceless storm-ninja / swordsman seen from directly above. It is vertically oriented toward facing direction: triangular pointed hood, narrow pair of glowing eye slits, tapered pentagonal torso, slim legs, and a broad split/curved cape trailing behind. A short angular lightning zigzag is centered on the chest. The pose reads as an arrowhead/hood first, robe/cape second; do not give it a visible human face or bulky realistic anatomy.

**Relative shape ratios from draw paths** (`r` is the runtime player radius):
- hood apex at `-1.3r`, base half-width `0.55r`, base around `-0.35r`;
- body top at `-1.15r`, shoulder half-width `0.78r`, lower torso half-width `0.5r`, bottom at `+0.62r`;
- cape begins around `±0.7r, -0.1r`, widens/curves down to a point at `+1.5r`;
- eyes are two horizontal bars at `y=-0.72r`, each `0.2r` wide and `0.12r` high, separated by a `0.2r` center gap;
- two thin dark legs animate from roughly `0.3r` to `0.75r` below body;
- chest sigil is a four-segment lightning-like stroke, roughly `0.3r` wide by `0.8r` high.

**Default palette (Stormborn entry in `src/game/skins.ts`):** aura/outline/ring/sigil `#79F2FF`; body `#0F1838`; hood `#1B2A5E`; cape `#16224D`; eyes `#C9FBFF`; dust/trail particles `#5B7BFF`. Main is cyan rim, not a solid cyan body. Render a dark silhouette, narrow cyan outline, blue hood/cape separation, and pale luminous eye slits.

**Scale and motion:** player renderer uses a shadow ellipse (about `.9r` by `.4r`) and cyan radial aura with radius `2.6r` at 0.3 opacity. Normal locomotion animates leg swing and cape sway. Facing rotation aims the hood/body. Invulnerability blinks alpha; ghost-pass lowers opacity. Charge arc is cyan around radius `r+9`; blink cooldown violet at `r+16`; Might buff orange at `r+22`. Active shield adds cyan double ring around `2.1r` and halo; Overcharge changes main edge/aura to gold and darkens outfit to warm brown.

**Translation guidance:** preserve faceless hood, eye slits, lightning chest glyph, trailing cape, slim compact form, and cyan outline. A shallow 3D body can have simplified robe planes and emissive seams, but overhead viewing must retain the same pointed silhouette. The protagonist is not explicitly gendered in code.

## Weapon: Stormblade / default blade

The starter Storm Rush blade uses long straight blade geometry. In the SVG key art (`public/icon.svg`), weapon is a diagonal (-45°) long faceted blade with tapered wedge body, bright icy fill `#DFF9FF`, cyan outline `#79F2FF`, thin gold electric core `#FFD166`, dark blue crossguard `#2A3F7A`, nearly black navy grip `#101A3A`, gold pommel with crimson trim. The separate in-game long-blade renderer uses a colored blade, outline glow, narrower core line, crossguard and grip; the selected `SwordSkin` catalog supplies these values. Distinct blade classes include longsword, katana, greatblade, saber, dagger, axe/shuriken and spear. In a 3D port use narrow luminous core inlays, not a broad solid neon blade.

## Enemy visual system

Common enemies are dark, simple, mostly symmetric silhouettes aimed at the player. Accent outline and bright eyes are the key identifier. Hit flash briefly fills bodies white. Wisp/weaver have a local glow; heavier types gain spikes, plates, longer silhouettes or crown/horns. Spawn scaling, squash, leg phase and attack windup provide motion. Storm Arena base body is `#1A0B22`, but default accent is selected per kind (see below). Alternate maps apply one map enemy accent/body/eye/glow across classes, while bosses with hard-coded special colors can keep unique accents.

| Code kind | Code-verified appearance / distinction |
|---|---|
| Snapper | Small basic angular six-point beast, compact pointed head and tapered base, dark body, bright accent outline and paired eyes. Body long ratio 1.15. Runtime radius 17. |
| Hound | Similar basic angular beast but distinctly longer/narrower forward-pointing silhouette, ratio 1.5; four animated dark leg strokes. Runtime radius 21. Storm accent orange `#FF8A3D`. |
| Wisp | Small dark circular core with one large luminous eye and five rotating, wavering curved tendril strokes; broad local glow. Runtime radius 16. Storm glow violet `#C9A6FF`. |
| Weaver | Shares wisp/tendril silhouette and glow treatment; larger durability than basic enemies; violet class accent in Storm Arena. Runtime radius 20. |
| Brute | Large 9-point spiky round mass, inner circular plate ring, two red eyes; windup gets large expanding halo/ring. Runtime radius 34, slow/heavy. |
| Goliath | Brute family silhouette but substantially larger and tougher (radius 38); palette still dark body/red accent. |
| Phantom | Floating inverted/diamond-like four-point form with long top spike and side eyes; violet outline and broad glow. Runtime radius 18. |
| Apex | Mid-large angular armored hexagonal/diamond body with tall top point, center vertical seam, paired pale eyes; blue/cyan accent. Runtime radius 32. |
| Boss Warden | Larger pentagonal armored body, bright outline/glow, two white eye points and gold crown-like zigzag above head. Radius 44. Storm accent cyan. |
| Boss Gargoyle | Broad angular body with two long upward horns, paired crimson eyes, strong outline/halo. Radius 48. Storm accent violet. |
| Boss Serpent | Tall tapered, curved-sided triangular/serpent-mask silhouette, paired violet eyes, wide outline and halo. Radius 52. |
| Boss Colossus | Largest spiked circular/asterisk-like mass with orange-red glow and gold eyes; 11 alternating radial tips. Radius 58. |
| Boss Sovereign | Crown/monarch-like pentagonal body, large gold glow, gold outline, white orbit ring and white eyes. Radius 64. |

Default Storm accent assignments in renderer: Hound orange `#FF8A3D`; Wisp/Weaver/Serpent violet `#C9A6FF`; Brute/Goliath/Colossus crimson `#FF2E63`; Phantom/Gargoyle `#AD87FF`; Apex/Warden cyan `#7AF5FF`; Sovereign gold `#FFD166`; remaining basic Snapper crimson `#FF4D6D`. Brute-family body plate stroke is translucent red; bosses add localized specialty colors (`#FF5E3A`, `#FFD166`, white) as their silhouette description states.

**Damage/health readability:** partially damaged enemies with max HP above 3 receive a 4px bar above the head, width `1.8r`; dark track `rgba(0,0,0,.55)`, orange fill `#FF8A3D` above 50% and red `#FF2E63` at/below 50%. Frozen enemies gain pale-blue outer halo/ring and three crossing ice strokes. Enemy types have distinct radii and mechanical values, but balance stats are deliberately omitted from this visual reference.

## Hero and blade cosmetic variants

`src/game/skins.ts` stores 31 hero skins and 41 sword skins. Skins keep the same core player silhouette but swap aura/main, body, hood, cape, eye, sigil, and dust colors. Some high-tier heroes use multicolor combinations; these are unlockable variations. Default baseline remains `Stormborn` (first `HERO_SKINS` item). The sword skin catalog changes silhouette family and glow/blade/core/guard/grip colors; there is no need to port every variant to reproduce the original default identity, but their schema is a verified extensibility pattern. Consult source catalog for exhaustive per-item values; this document focuses on visual classes, not shop metadata.

## Animation cues that matter to silhouette

- Player: continuous orientation to facing, alternating short leg strokes, cape sway; weapon slash is a bright broad partial radial sweep with white leading edge.
- Blink: fading cyan/gold afterimage echoes and shrinking/fading ring. Aim: dashed directional guide line with moving dash offset.
- Enemy: rotate toward player; quick spawn scale-up, slight squash/stretch, leg swing for basic beasts, wobble on wisps. Windups are visibly telegraphed with expanding glow/ring or brighter eyes; rush state leaves stronger orange bloom.
- These motion traits are a key part of style but can use a different 3D rig, particles, or animation system. Keep shapes readable from overhead and avoid realistic facial/limb detail.