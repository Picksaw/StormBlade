# UI and HUD Specification

## Screen model

The game uses two rendering layers during play: full-window Canvas2D for world and game-specific canvas labels/effects, plus a DOM/React overlay for high-level HUD and modal screens (`src/App.tsx`). UI is responsive and safe to touch. The HUD container is absolute full-inset, `z-10`, non-interactive except its own controls, with padding 12px (`p-3`) and 20px at the `sm` breakpoint (`p-5`). Gameplay remains visible beneath it.

## In-game HUD layout

### Upper-left stack

1. **Score:** large cyan-white tabular number, bold, left aligned. Tailwind size 30px on compact screens (`text-3xl`) and 48px at `sm` (`text-5xl`), line-height 1. Subtle cyan shadow `0 0 10px rgba(121,242,255,.25)`. Optional multiplier sits beside score in small amber translucent rounded badge, text 12px / 14px responsive.
2. **Health:** one heart icon per max HP, 20px (24px at `sm`), close horizontal spacing. Full heart crimson `#FF4D6D` with pale-pink outline `#FFB3C4`; empty heart dark blue-gray `#2A3350` with `#3D4870` stroke at 25% opacity. Armor, if present, is a small sky-blue shield plus value in a tinted compact badge.
3. **Charge / Overcharge:** horizontal rounded meter (128px width, 176px at `sm`, 6px high) over white 10%-opacity track. Normal cyan-to-violet fill; Overcharge amber-to-orange gradient. Small 9px uppercase/tracked caption directly below, cyan at low opacity normally, gold when overcharged.
4. **Mode-only additions:** Lexicon shows countdown label/value (9px bold tracking), full-width responsive progress bar (144/192px, 8px high), remaining time one decimal and s suffix; color green above half, amber under half, rose/red at 4 seconds or less with pulse. Solved/failed tallies appear as green check and red cross pills.
5. **Active buffs:** vertical rows under health/charge, only for active timers. Label and remaining seconds in 9px uppercase bold; matching color progress bar 6px tall, width 144px or 176px. Colors correspond to Might orange/rose, Tri cyan/blue, Freeze ice-blue, score multiplier gold, blink teal/cyan, speed green, slow violet, hyper-speed red, ghost fuchsia, magnet lime, shield cyan/indigo.

### Upper-right stack

Right aligned: gem wallet when nonzero, coin wallet, then separate sound and pause square icon buttons, then wave/phase plus secondary kills/word count. Wallets use small (12px bold) content in rounded translucent pills; coins gold border/fill/text, gems cyan. Icon button is 36px square (40px at `sm`), round 8px corner, cyan tinted fill/border, line icon at 16px. Sound icon toggles speaker with sound arcs/cross; pause icon is twin filled bars. Wave label is 20px bold (24px at `sm`), tracking ~.14em, violet; secondary kill label is 10px subdued cyan with tracking. Lexicon phase substitutes green.

### Center alerts and meters

- Combo chain appears horizontally centered around top 96px (112px at `sm`), amber `#FFD166`, 24px/30px bold, with pop animation.
- Streak meter around top 160px (176px at `sm`): five short 24x10px rounded capsules; filled amber with 10px amber glow, empty white 12% opacity; small 10px tracked countdown text.
- Combo total around top 224px (240px at `sm`), amber 24px/30px bold pop animation.
- These are temporary, centered, and do not become permanent panels over the playfield.

### Touch controls

Canvas renderer adds touch-only controls when active, while DOM HUD remains in corners. The input code maps touch movement and actions; the design should maintain generous low-opacity touch affordances while minimizing obstruction. Exact touch-control visual shapes are not a required element in this specification; renderer's `drawTouchUI` is the source. Do not confuse Android OS navigation controls with in-game UI.

## Typography

- Source import: Google Fonts Chakra Petch weights 400, 500, 600, 700; Vazirmatn 400,700,900 for Persian/Arabic. Fallback chain `Segoe UI`, `Tahoma`, `system-ui`, sans-serif. CSS body is Chakra Petch first with antialiasing.
- Canvas render uses `700 16px` default font; additional labels use explicit 600/700/800 weights. Typography uses numerals for high-visibility score, wave, time, currency; tabular numeral CSS class avoids width jitter.
- Strong hierarchy: large values 30–48px, modal/section heading about 20–48px by screen, wave 20–24px; labels 9–12px uppercase, usually letter-spaced `.14em` to `.3em`.
- Do not letter-space Persian/Arabic text; CSS disables tracking under `[dir='rtl']` to preserve joining. Preserve RTL layout support.

## Buttons, icons, cards

### Buttons
- Primary: vertical cyan gradient `#67E8F9` to `#22A5CC`, dark ink text `#04121F`, subtle inset white top edge, rounded-xl, 12px/14px padding, 14px bold uppercase with .18em tracking. Active state translate down 1px and scale `.985`.
- Ghost: 8%-opacity cyan field, 28%-opacity cyan border, pale-blue text `#BFE9FF`, same shape/type and press transform.
- Icon button: outlined cyan-tinted 36/40px square, radius 8px, 16px simple SVG, active scale `.95`.
- Other contextual actions use tinted outlined variants (rose for destructive/loss, green for revive/success, amber for rewards).

### Panels / overlays
- Generic CSS panel: `rgba(15,23,42,.72)`, 1px `rgba(100,116,139,.35)` border, shadow `0 18px 50px rgba(0,0,0,.55)`, backdrop blur 8px. UI-specific cards often use `bg-slate-900/60`, slate border, rounded-lg or rounded-2xl on prominent modals.
- Pause overlay: `#05060F` at 75%, backdrop blur, centered max-width ~320px panel, headline cyan 30px and five vertically stacked actions.
- Game-over overlay: red-black vertical gradient, prominent rose title 36px/48px, centered score and gold earned currency inside dark panel; three compact stats; retry/menu actions.
- Modal scroll backgrounds are near-black navy, with substantial blur. Borders are thin slate/cyan; avoid bright full opaque white surfaces.

### Main menu (code-verified responsive design)
- Full-screen dark backdrop base `#070B16`, fixed light pools in cyan upper-left, violet upper-right and muted blue-green lower area, masked 46px grid, dark fade and slow blurred aurora ribbon. The class-based CSS has similar but slightly reduced glow alphas; Menu component inline background is actual active composition.
- Header: cyan lightning bolt, spaced uppercase STORMBLADE (18–20px semibold, `.2em` tracking), small publisher wordmark beneath.
- Layout max width 1152px, horizontal padding 16/24px, columns rearrange responsively. Sections include a player/account/wallet card, daily challenge card, four mode buttons, score table, primary start, armory/guide/auth/language access. Panels are dark semi-transparent slate with hairline borders.
- Mode icons are minimalist SVG strokes (24x24 viewBox) with 1.7px round caps: crossed swords, racing chevrons, axe splitting block, paired letter tiles. Mode accents are cyan Battle, violet Race, gold Blade Rush, green Lexicon.
- Mode selector is a two-column grid at narrow size and four columns on larger screens. Selected mode gets its accent-color border/text and darker slate fill; inactive mode is muted slate.
- Score board uses tiny uppercase spaced headers, thin row separators, selected/first-place cyan or gold highlight, compact score numerals. Guide uses thin section title with hairline rule, compact paragraphs and bordered keyboard keycaps.

## Other screens and iconography

- **Guide:** max-width 672px, centered scrollable dark overlay; 20px title, muted 12px subtitle, compact dark panels. Displays controls, modes, color-coded orb legend, economy; simple cards and section labels.
- **Armory:** previews are 64x64 SVG scaled to 56px, with 7px drop-shadow in item glow color. Hero preview mirrors pointed hood/body/eye/sigil figure; blade preview shows blade family shape. Map preview shows small bordered square, dashed circle and accent dots. The icon is still procedural/vector, not a screenshot.
- **Currency:** gold coin with bolt, cyan faceted diamond; health heart and shield are solid simple glyphs. Keep outlines crisp and geometry simple.
- **Language:** English and Persian are supported; leave direction and font shaping implementation adaptable but do not break Arabic-script joining.

## 3D/native port notes

Keep the HUD independent of the 3D camera. Use Android safe-area insets; keep score/health top-left and wallet/controls/wave top-right, with touch targets meeting native usability. Scale text and spacing proportionally to viewport density, but preserve information order, color encoding, no-center-clutter, and compact tracked micro-label style. Render panels as translucent dark materials/cards; do not place HUD as floating world-space plaques. Replace SVG icons with vector paths or native vector drawables of matching silhouette.