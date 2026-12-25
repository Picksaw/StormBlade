# Stormblade Color Palette

Values below were read directly from `src/index.css`, `src/game/skins.ts`, `src/game/render.ts`, `src/components/Ui.tsx`, `src/components/Menu.tsx`, and `public/icon.svg`. `rgba()` values preserve their source alpha. HEX values are sRGB literals in source; do not infer colors by sampling screenshots.

## Core brand / default Storm Arena

| Token / role | Exact value | Use |
|---|---|---|
| Ink / page base | `#05060F` | Global page, arena void, game-over/pause dark backdrop; canonical brand dark |
| Deep menu navy | `#070B16` | Main menu base |
| Floor center | `#141C3F` | Storm Arena radial-gradient center |
| Floor mid | `#0C1130` | Storm Arena middle falloff |
| Floor edge | `#06081A` | Storm Arena outer floor falloff |
| Floor grid | `rgba(94,132,255,0.10)` | Fine regular grid |
| Hot grid (race) | `rgba(120,220,255,0.20)` | Scrolling race-mode grid lines |
| Cracks / runes | `rgba(120,200,255,0.10)` | Procedural broken floor lines |
| Arena rings | `rgba(130,180,255,0.09)` | Three centered concentric circles |
| Outer arena border | `rgba(121,242,255,0.55)` | 3px luminous perimeter line |
| Inner border | `rgba(169,123,255,0.22)` | 12px inset inner border band |
| Storm cyan | `#79F2FF` | Default player aura/outline, Storm charge, primary HUD accents, default storm hero/sword, buttons/icons |
| Violet | `#A97BFF` | Cooldown arc, wave/arcane accents, menu aurora, selected text hierarchy |
| Gold | `#FFD166` | Coin, Overcharge, reward, multiplier/combo highlights, starter blade core |
| Crimson | `#FF4D6D` | Default enemy accent, full heart, danger/low-health/game-over |
| Default enemy body | `#1A0B22` | Deep aubergine silhouette in Storm Arena |
| Default enemy eye | `#FF8A3D` | Default orange threat eye; some enemy classes override |
| Default enemy glow | `#C9A6FF` | Wisp/weaver/boss ambient halo in Storm Arena |
| Default impact ring | `#FF5C8A` | Arena impact/spawn ring |
| Default chunks | `#2A1030` | Enemy fragments |
| Default sparks | `#FF4D6D` | Enemy hit/death sparks |
| Shadow | `#02030C` | Ground/contact shadow |
| Scan texture | `#0A1030` at 5% overall alpha | One-pixel scanline texture pattern, repeated |

Floor gradient is radial, centered on the current viewport, with stops at 0, 0.55 and 1: center, mid, edge. Grid spacing is 60 logical world units; line width 1. The menu grid differs: 46px spacing at `rgba(148,163,184,0.055)` and masked toward the top center.

## Shared functional colors

| Role | Exact value(s) | Source use |
|---|---|---|
| Player default body / hood / cape | `#0F1838` / `#1B2A5E` / `#16224D` | Stormborn dark uniform |
| Player eyes / sigil | `#C9FBFF` / `#79F2FF` | Face slits and chest zigzag |
| Blade blade plane / core / guard / grip | `#DFF9FF` / `#57E6FF` / `#2A3F7A` / `#101A3A` | Stormblade Rush starter / app icon |
| White highlight | `#FFFFFF` | Blade edges, flash, hot highlights |
| Positive green | `#7DFFB2` | Health pickups, healthy/buff states, healing |
| Emerald | `#6DFFB0` | Verdant hero accent and Lexicon mode |
| Ice | `#BFE9FF`, `#7AF5FF` | Frost effect, gem pickup glow, shield, cyan jewel |
| Orange | `#FF8A3D` | Might/orb, enemy eyes, lower-health enemy bar |
| Pale gold | `#FFF0C0` | Overcharge player eyes |
| Low health / danger edge | `rgba(255,40,80,alpha)` | Radial damage vignette, alpha rises with danger |
| Panel | `rgba(15,23,42,0.72)` | Generic CSS glass panel |
| Panel border | `rgba(100,116,139,0.35)` | Generic panel hairline |
| Button primary | `linear-gradient(180deg,#67E8F9,#22A5CC)` | Primary action button; dark text `#04121F` |
| Button ghost | `rgba(121,242,255,0.08)` fill, `rgba(121,242,255,0.28)` border, `#BFE9FF` text | Secondary action |

## Map-skin catalog

`src/game/skins.ts` includes ten maps. Map colors are independently selectable; map-specific enemy body/accent/eye/glow and impact colors replace the default Storm mapping. Listed in source order. RGBA alpha is part of the value and should be retained.

| Map (id) | bg0 | Center / mid / edge | Grid / hot grid | Cracks / rings | Border outer / inner | Enemy accent / body / eye / glow | Ring / chunks / sparks |
|---|---|---|---|---|---|---|---|
| Storm Arena (`storm`) | `#05060F` | `#141C3F` / `#0C1130` / `#06081A` | `rgba(94,132,255,.10)` / `rgba(120,220,255,.20)` | `rgba(120,200,255,.10)` / `rgba(130,180,255,.09)` | `rgba(121,242,255,.55)` / `rgba(169,123,255,.22)` | `#FF4D6D` / `#1A0B22` / `#FF8A3D` / `#C9A6FF` | `#FF5C8A` / `#2A1030` / `#FF4D6D` |
| Green Circuit (`circuit`) | `#030A06` | `#0B301A` / `#061C0F` / `#030D07` | `rgba(64,255,130,.14)` / `rgba(110,255,180,.28)` | `rgba(80,255,150,.15)` / `rgba(60,240,120,.12)` | `rgba(80,255,150,.65)` / `rgba(30,180,90,.28)` | `#FF4070` / `#0F2415` / `#5EFF95` / `#00E699` | `#00FFCC` / `#0C3321` / `#66FFC2` |
| Solar Temple (`sun`) | `#0F0B03` | `#3B2C0F` / `#241A08` / `#120D04` | `rgba(255,209,102,.13)` / `rgba(255,230,150,.25)` | `rgba(255,210,110,.14)` / `rgba(255,190,80,.11)` | `rgba(255,210,100,.60)` / `rgba(230,150,50,.25)` | `#FF385C` / `#261807` / `#FFDD6B` / `#FFB834` | `#FFAA2B` / `#42280D` / `#FFD166` |
| Magma Inferno (`volcano`) | `#0C0203` | `#360C0B` / `#210605` / `#120303` | `rgba(255,80,60,.13)` / `rgba(255,140,100,.26)` | `rgba(255,110,80,.16)` / `rgba(255,70,50,.11)` | `rgba(255,90,70,.65)` / `rgba(220,50,40,.30)` | `#FF9933` / `#260807` / `#FF4824` / `#FF5E38` | `#FF5030` / `#3D110D` / `#FF7859` |
| Astral Nebula (`astral`) | `#080312` | `#28114A` / `#16082D` / `#0A0317` | `rgba(190,102,255,.14)` / `rgba(220,160,255,.28)` | `rgba(200,120,255,.15)` / `rgba(180,90,255,.12)` | `rgba(210,130,255,.65)` / `rgba(150,70,230,.30)` | `#7AF5FF` / `#1A0B30` / `#E6B8FF` / `#A97BFF` | `#8C5EFF` / `#2A1252` / `#BDF6FF` |
| Frost Citadel (`ice`) | `#030814` | `#10305A` / `#0A1D38` / `#050F21` | `rgba(160,230,255,.14)` / `rgba(200,245,255,.28)` | `rgba(150,225,255,.16)` / `rgba(140,215,255,.12)` | `rgba(160,235,255,.65)` / `rgba(80,180,240,.30)` | `#66E8FF` / `#0B1D36` / `#FFFFFF` / `#7AF5FF` | `#4DCFFF` / `#122C4D` / `#CCECFF` |
| Shadow Abyss (`shadow`) | `#07030A` | `#2A1136` / `#16081F` / `#0B0412` | `rgba(200,110,255,.13)` / `rgba(235,165,255,.26)` | `rgba(210,120,255,.15)` / `rgba(180,95,240,.11)` | `rgba(215,125,255,.60)` / `rgba(140,55,200,.28)` | `#D280FF` / `#160B24` / `#FF66C4` / `#B86BFF` | `#AB5CFF` / `#281140` / `#EAC4FF` |
| Neon Tokyo (`cyber_pink`) | `#0A030E` | `#3B0E36` / `#220820` / `#100311` | `rgba(255,100,200,.15)` / `rgba(255,160,225,.30)` | `rgba(0,255,213,.16)` / `rgba(255,90,190,.13)` | `rgba(255,110,210,.70)` / `rgba(0,255,213,.32)` | `#00FFD5` / `#1C0A24` / `#FF66D9` / `#FF3D9A` | `#FF48A6` / `#3D1240` / `#A8FFEA` |
| Lunar Eclipse (`blood_moon`) | `#030614` | `#16284D` / `#0D1730` / `#060B1C` | `rgba(180,210,255,.16)` / `rgba(220,240,255,.32)` | `rgba(170,220,255,.18)` / `rgba(150,205,255,.14)` | `rgba(180,225,255,.70)` / `rgba(120,180,255,.35)` | `#9CD9FF` / `#0C142B` / `#FFFFFF` / `#70BAFF` | `#78D0FF` / `#152847` / `#E6F5FF` |
| Emerald Jungle (`emerald`) | `#020D08` | `#133D26` / `#0A2416` / `#04120A` | `rgba(90,255,160,.14)` / `rgba(150,255,200,.28)` | `rgba(255,210,90,.15)` / `rgba(80,240,150,.12)` | `rgba(100,255,170,.65)` / `rgba(255,195,60,.28)` | `#FFD166` / `#0D2417` / `#5EFFB3` / `#3DDC84` | `#39C77D` / `#103320` / `#ABFFE0` |

## Menu and game-state colors

- Menu glow pools: upper-left `rgba(34,165,204,.18)` (CSS class version `.16`), upper-right `rgba(139,92,246,.15)` (class version `.14`), lower pool `rgba(20,60,90,.38)` (class version `.34`), lower dark fade `rgba(4,6,14,.96)`.
- Menu grid: `rgba(148,163,184,.055)` with 46px spacing, radially masked; aurora uses `rgba(34,211,238,.10)` and `rgba(168,85,247,.09)`, blurred 90px and opacity .75.
- Battle modes: cyan default; Race grid uses pale cyan; Overcharge swaps player charge glow/ring to gold and puts a pulsing gold-brown edge tint (`rgba(255,180,60,.10 ± .03)`).
- Damage/low health: pink-red radial screen edge; loss/game-over text `#FF4D6D`/rose; full heart `#FF4D6D` with `#FFB3C4` highlight. Empty heart uses `#2A3350` fill and `#3D4870` stroke.
- UI labels predominantly Tailwind slate/cyan/amber/emerald/violet/rose shades; class-defined opacity matters. Where Tailwind utility output is not a literal authored hex, palette tokens above take precedence.

## Reading the palette correctly

The canonical Storm Arena is the baseline visual identity. Additional map skins are intentional full-scene palette variants, not evidence that all hues should be mixed into one map. Alternate hero and blade skins are customizable options (31 hero and 41 sword entries in `skins.ts`) and can use much brighter multi-color combinations; these should not override the starter cyan identity when reproducing the default Stormblade look. See [CHARACTER_DESIGN.md](CHARACTER_DESIGN.md) for the starting hero colors.