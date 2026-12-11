// src/game/skins.ts
var HERO_SKINS = [
  { id: "storm", name: "Stormborn", cost: 0, armor: 0, extraHp: 0, speedMult: 1, main: "#79f2ff", body: "#0f1838", hood: "#1b2a5e", cape: "#16224d", eyes: "#c9fbff", sigil: "#79f2ff", dust: "#5b7bff" },
  { id: "dune", name: "Dune Nomad", cost: 90, armor: 0, extraHp: 0, speedMult: 1.08, main: "#ffd166", body: "#2b2110", hood: "#543e18", cape: "#3a2d12", eyes: "#fff1c7", sigil: "#ffca52", dust: "#e5b244" },
  { id: "ember", name: "Ember Monk", cost: 160, armor: 1, extraHp: 0, speedMult: 1, main: "#ff8a3d", body: "#241009", hood: "#45200f", cape: "#33170c", eyes: "#ffddb0", sigil: "#ffb36b", dust: "#ff7a3d" },
  { id: "forest-scout", name: "Forest Scout", cost: 200, armor: 1, extraHp: 0, speedMult: 1.1, main: "#70e060", body: "#112918", hood: "#234d2f", cape: "#1b3b24", eyes: "#ccffe6", sigil: "#89ff73", dust: "#5cd66b" },
  { id: "verdant", name: "Verdant Shade", cost: 240, armor: 1, extraHp: 0, speedMult: 1, main: "#6dffb0", body: "#0b2015", hood: "#143a26", cape: "#0e2c1d", eyes: "#c8ffe3", sigil: "#7dffb2", dust: "#3ddc84" },
  { id: "bronze-knight", name: "Bronze Knight", cost: 290, armor: 2, extraHp: 0, speedMult: 1, main: "#ffae52", body: "#2e1c0d", hood: "#543317", cape: "#3d2613", eyes: "#ffeacc", sigil: "#ffca73", dust: "#d98638" },
  { id: "crimson", name: "Crimson Oath", cost: 340, armor: 2, extraHp: 0, speedMult: 1.05, main: "#ff4d6d", body: "#240912", hood: "#43101f", cape: "#320c18", eyes: "#ffc9d6", sigil: "#ff6b8a", dust: "#ff2e55" },
  { id: "azure-ronin", name: "Azure Ronin", cost: 390, armor: 2, extraHp: 0, speedMult: 1.06, main: "#4da6ff", body: "#0d1e33", hood: "#1d395c", cape: "#152b47", eyes: "#d6f0ff", sigil: "#73c2ff", dust: "#3388e6" },
  { id: "frost", name: "Frost Warden", cost: 450, armor: 2, extraHp: 0, speedMult: 1, main: "#bfe9ff", body: "#101c2c", hood: "#1e3350", cape: "#172a42", eyes: "#eaf7ff", sigil: "#cfeeff", dust: "#7fc4ff" },
  { id: "desert-falcon", name: "Desert Falcon", cost: 510, armor: 2, extraHp: 0, speedMult: 1.12, main: "#ffe066", body: "#2d2512", hood: "#574823", cape: "#40351a", eyes: "#ffffff", sigil: "#fff299", dust: "#d9bd38" },
  { id: "shadow", name: "Shadow Stalker", cost: 580, armor: 2, extraHp: 0, speedMult: 1.14, main: "#ad87ff", body: "#110b24", hood: "#24164a", cape: "#1a1036", eyes: "#ebdfff", sigil: "#c5a8ff", dust: "#8f68e8" },
  { id: "jade-warrior", name: "Jade Warrior", cost: 650, armor: 3, extraHp: 0, speedMult: 1.02, main: "#4df59f", body: "#0a2618", hood: "#184f33", cape: "#123824", eyes: "#d1ffe8", sigil: "#7effbe", dust: "#39c77d" },
  { id: "royal", name: "Royal Arcanist", cost: 720, armor: 3, extraHp: 0, speedMult: 1, main: "#c9a6ff", body: "#190f33", hood: "#2d1a5c", cape: "#221346", eyes: "#efe2ff", sigil: "#d8baff", dust: "#a97bff" },
  { id: "cyber-ninja", name: "Cyber Ninja", cost: 800, armor: 3, extraHp: 0, speedMult: 1.15, main: "#00ffcc", body: "#071f26", hood: "#123e4a", cape: "#0d2b33", eyes: "#c2ffff", sigil: "#5effe3", dust: "#00cc99" },
  { id: "valkyrie", name: "Storm Valkyrie", cost: 880, armor: 3, extraHp: 0, speedMult: 1.08, main: "#7af5ff", body: "#10223b", hood: "#1e406b", cape: "#152d4c", eyes: "#ffffff", sigil: "#a3fcff", dust: "#4dbfd9" },
  { id: "magma-lord", name: "Magma Lord", cost: 990, armor: 3, extraHp: 0, speedMult: 1.04, main: "#ff482b", body: "#2b0d08", hood: "#571c12", cape: "#3d140d", eyes: "#ffdcd6", sigil: "#ff7761", dust: "#d93116" },
  { id: "titan", name: "Obsidian Titan", cost: 1100, armor: 4, extraHp: 0, speedMult: 0.98, main: "#ff5e3a", body: "#171110", hood: "#332320", cape: "#241816", eyes: "#ffcdb8", sigil: "#ff7859", dust: "#cc4629" },
  { id: "phantom-king", name: "Phantom King", cost: 1250, armor: 4, extraHp: 0, speedMult: 1.1, main: "#b86bff", body: "#1c0f2b", hood: "#381e57", cape: "#2b1642", eyes: "#f4e8ff", sigil: "#d29bff", dust: "#974dd9" },
  { id: "sovereign", name: "Astral Sovereign", cost: 1400, armor: 4, extraHp: 0, speedMult: 1.12, main: "#ffe17d", body: "#1f1636", hood: "#453178", cape: "#312354", eyes: "#ffffff", sigil: "#ffea9f", dust: "#d9a738" },
  { id: "solar-paladin", name: "Solar Paladin", cost: 1580, armor: 4, extraHp: 0, speedMult: 1.08, main: "#ffb833", body: "#332107", hood: "#66440f", cape: "#4d330b", eyes: "#fff6e6", sigil: "#ffcf73", dust: "#d9941a" },
  // Mix-colored & High-end Heroes
  { id: "prism-monk", name: "Prism Monk", cost: 1780, armor: 4, extraHp: 0, speedMult: 1.15, main: "#00f7ff", body: "#1a0d2b", hood: "#ff4d88", cape: "#1b3b5e", eyes: "#ffe66d", sigil: "#7aff8a", dust: "#b86bff" },
  { id: "aurora-strider", name: "Aurora Strider", cost: 2e3, armor: 5, extraHp: 0, speedMult: 1.12, main: "#5effb3", body: "#0a1d2b", hood: "#855eff", cape: "#1a3d42", eyes: "#ffffff", sigil: "#ff66c4", dust: "#5effb3" },
  { id: "chaos-wraith", name: "Chaos Wraith", cost: 2250, armor: 5, extraHp: 0, speedMult: 1.18, main: "#ff3d6e", body: "#1a0c10", hood: "#ffaa00", cape: "#33111b", eyes: "#00ffcc", sigil: "#ff3d6e", dust: "#ffaa00" },
  { id: "nebula-templar", name: "Nebula Templar", cost: 2500, armor: 5, extraHp: 0, speedMult: 1.1, main: "#be66ff", body: "#0f1133", hood: "#66e2ff", cape: "#22184f", eyes: "#ffea9f", sigil: "#ff66b3", dust: "#66e2ff" },
  { id: "hyper-vanguard", name: "Hyper Vanguard", cost: 2780, armor: 5, extraHp: 0, speedMult: 1.15, main: "#00ffd5", body: "#1c1c1c", hood: "#ffcc00", cape: "#2c1e40", eyes: "#ff406e", sigil: "#00ffd5", dust: "#ffcc00" },
  { id: "dragon-slayer", name: "Dragon Slayer", cost: 3080, armor: 6, extraHp: 0, speedMult: 1.12, main: "#ff5522", body: "#29130d", hood: "#ffbb33", cape: "#421d14", eyes: "#aaff66", sigil: "#ff5522", dust: "#ffbb33" },
  { id: "eclipse-master", name: "Eclipse Master", cost: 3400, armor: 6, extraHp: 0, speedMult: 1.14, main: "#9e5eff", body: "#0e0b17", hood: "#ff5e5e", cape: "#1f1633", eyes: "#fff0a8", sigil: "#5effcf", dust: "#9e5eff" },
  { id: "omega-sentinel", name: "Omega Sentinel", cost: 3750, armor: 6, extraHp: 0, speedMult: 1.16, main: "#4fff75", body: "#0f1f1a", hood: "#ff59b3", cape: "#1b3b33", eyes: "#ffffff", sigil: "#7eeeff", dust: "#ff59b3" },
  { id: "infinity-guardian", name: "Infinity Guardian", cost: 4100, armor: 7, extraHp: 1, speedMult: 1.15, main: "#ffcf40", body: "#1c1330", hood: "#4fffbd", cape: "#301c4a", eyes: "#ff7bf0", sigil: "#ffcf40", dust: "#4fffbd" },
  { id: "celestial-avatar", name: "Celestial Avatar", cost: 4500, armor: 7, extraHp: 2, speedMult: 1.18, main: "#80eeff", body: "#141433", hood: "#ffa34d", cape: "#282159", eyes: "#ffffff", sigil: "#ff66c4", dust: "#80eeff" },
  { id: "god-of-storms", name: "God of Storms", cost: 5e3, armor: 8, extraHp: 0, speedMult: 1.2, main: "#ffffff", body: "#101736", hood: "#79f2ff", cape: "#1c285e", eyes: "#ffd166", sigil: "#ff4d6d", dust: "#79f2ff" }
];
var SWORD_SKINS = [
  { id: "storm-blade", name: "Stormblade", cost: 0, type: "long", powerKey: "pow_storm", dmg: 1, blinkCd: 1, slashCd: 1, ocShield: false, ocDur: 1, glow: "#79f2ff", blade: "#dff9ff", core: "#57e6ff", guard: "#2a3f7a", grip: "#101a3a" },
  { id: "swift-dagger", name: "Swift Dagger", cost: 80, type: "dagger", powerKey: "pow_dagger", dmg: 1.06, blinkCd: 0.88, slashCd: 0.85, ocShield: false, ocDur: 1, glow: "#7df9ff", blade: "#e6ffff", core: "#52e3ff", guard: "#1c4a5e", grip: "#0e2633" },
  { id: "bronze-saber", name: "Bronze Saber", cost: 130, type: "saber", powerKey: "pow_bronze", dmg: 1.09, blinkCd: 0.9, slashCd: 0.9, ocShield: false, ocDur: 1, glow: "#ffae52", blade: "#ffedd6", core: "#e88931", guard: "#5c381a", grip: "#261508" },
  { id: "crimson-katana", name: "Crimson Katana", cost: 180, type: "katana", powerKey: "pow_crimson", dmg: 1.12, blinkCd: 0.95, slashCd: 0.75, ocShield: false, ocDur: 1, glow: "#ff4d6d", blade: "#ffe9ee", core: "#ff6b8a", guard: "#5c1830", grip: "#2a0d18" },
  { id: "cobalt-spear", name: "Cobalt Spear", cost: 230, type: "spear", powerKey: "pow_cobalt", dmg: 1.15, blinkCd: 0.85, slashCd: 0.85, ocShield: false, ocDur: 1.1, glow: "#52b5ff", blade: "#eaf4ff", core: "#389af2", guard: "#1e3e63", grip: "#102238" },
  { id: "ember-saber", name: "Ember Saber", cost: 280, type: "saber", powerKey: "pow_ember", dmg: 1.18, blinkCd: 0.75, slashCd: 0.95, ocShield: false, ocDur: 1, glow: "#ff8a3d", blade: "#fff1e2", core: "#ffa25c", guard: "#5c3018", grip: "#241009" },
  { id: "iron-axe", name: "Iron Shuriken", cost: 340, type: "axe", powerKey: "pow_iron", dmg: 1.24, blinkCd: 1, slashCd: 0.9, ocShield: false, ocDur: 1.1, glow: "#b5c8d6", blade: "#f2f8fa", core: "#819db3", guard: "#33434f", grip: "#172026" },
  { id: "thunder-axe", name: "Thunder Shuriken", cost: 400, type: "axe", powerKey: "pow_axe", dmg: 1.3, blinkCd: 1, slashCd: 1, ocShield: false, ocDur: 1.1, glow: "#8ae8ff", blade: "#eafcff", core: "#4ac8eb", guard: "#2a4d63", grip: "#142530" },
  { id: "shadow-dagger", name: "Shadow Dagger", cost: 470, type: "dagger", powerKey: "pow_shadow", dmg: 1.34, blinkCd: 0.75, slashCd: 0.7, ocShield: false, ocDur: 1.1, glow: "#b08fff", blade: "#f5eeff", core: "#9163f2", guard: "#3f256b", grip: "#1e1036" },
  { id: "jade-katana", name: "Jade Katana", cost: 540, type: "katana", powerKey: "pow_jade", dmg: 1.38, blinkCd: 0.85, slashCd: 0.68, ocShield: false, ocDur: 1, glow: "#6dffb0", blade: "#eafff4", core: "#7dffb2", guard: "#1c5236", grip: "#0b2015" },
  { id: "azure-great", name: "Azure Greatblade", cost: 620, type: "great", powerKey: "pow_azure", dmg: 1.43, blinkCd: 0.9, slashCd: 0.85, ocShield: true, ocDur: 1, glow: "#5ec2ff", blade: "#ebf6ff", core: "#3b9deb", guard: "#1f4366", grip: "#102236" },
  { id: "tempest-spear", name: "Tempest Spear", cost: 700, type: "spear", powerKey: "pow_spear", dmg: 1.48, blinkCd: 0.8, slashCd: 0.75, ocShield: false, ocDur: 1.2, glow: "#a1d8ff", blade: "#f0f8ff", core: "#6bb8f0", guard: "#2a4463", grip: "#152436" },
  { id: "neon-saber", name: "Neon Saber", cost: 790, type: "saber", powerKey: "pow_neon", dmg: 1.54, blinkCd: 0.7, slashCd: 0.7, ocShield: false, ocDur: 1.2, glow: "#00ffd5", blade: "#e6fff9", core: "#00cca8", guard: "#0a423b", grip: "#05211e" },
  { id: "royal-great", name: "Royal Greatblade", cost: 880, type: "great", powerKey: "pow_royal", dmg: 1.6, blinkCd: 0.85, slashCd: 0.85, ocShield: true, ocDur: 1, glow: "#c9a6ff", blade: "#f5edff", core: "#c9a6ff", guard: "#3a2270", grip: "#190f33" },
  { id: "venom-dagger", name: "Venom Dagger", cost: 980, type: "dagger", powerKey: "pow_venom", dmg: 1.68, blinkCd: 0.68, slashCd: 0.65, ocShield: false, ocDur: 1.3, glow: "#80ff52", blade: "#eeffe8", core: "#52d929", guard: "#1d5212", grip: "#0e2908" },
  { id: "void-dagger", name: "Void Dagger", cost: 1100, type: "dagger", powerKey: "pow_void", dmg: 1.75, blinkCd: 0.65, slashCd: 0.6, ocShield: false, ocDur: 1.3, glow: "#d46bff", blade: "#f7ebff", core: "#b84dec", guard: "#491b61", grip: "#210b2e" },
  { id: "plasma-katana", name: "Plasma Katana", cost: 1220, type: "katana", powerKey: "pow_plasma", dmg: 1.84, blinkCd: 0.7, slashCd: 0.58, ocShield: true, ocDur: 1.3, glow: "#ff5ee2", blade: "#ffeaf9", core: "#e63bb8", guard: "#5e144a", grip: "#2b0922" },
  { id: "sunbreaker", name: "Sunbreaker", cost: 1350, type: "great", powerKey: "pow_sun", dmg: 1.95, blinkCd: 0.7, slashCd: 0.75, ocShield: true, ocDur: 1.5, glow: "#ffd166", blade: "#fff6da", core: "#ffd166", guard: "#8a6a1c", grip: "#3a2c08" },
  { id: "magma-axe", name: "Magma Shuriken", cost: 1490, type: "axe", powerKey: "pow_magma", dmg: 2.1, blinkCd: 0.7, slashCd: 0.7, ocShield: true, ocDur: 1.6, glow: "#ff5c38", blade: "#ffece8", core: "#e63e19", guard: "#5e1b0c", grip: "#2e0d05" },
  { id: "world-ender", name: "World Ender", cost: 1650, type: "axe", powerKey: "pow_world", dmg: 2.25, blinkCd: 0.6, slashCd: 0.65, ocShield: true, ocDur: 1.8, glow: "#ff5c5c", blade: "#ffece8", core: "#ff7777", guard: "#6b1c1c", grip: "#330c0c" },
  // Mix-colored & High-end Blades
  { id: "prism-spear", name: "Prism Spear", cost: 1800, type: "spear", powerKey: "pow_prism", dmg: 2.4, blinkCd: 0.6, slashCd: 0.6, ocShield: true, ocDur: 1.8, glow: "#00f7ff", blade: "#fff2aa", core: "#ff4d88", guard: "#2e184f", grip: "#150a26" },
  { id: "aurora-katana", name: "Aurora Katana", cost: 1980, type: "katana", powerKey: "pow_aurora", dmg: 2.6, blinkCd: 0.58, slashCd: 0.55, ocShield: true, ocDur: 2, glow: "#5effb3", blade: "#eafff8", core: "#855eff", guard: "#1a4538", grip: "#0c211a" },
  { id: "hyper-saber", name: "Hyper Saber", cost: 2150, type: "saber", powerKey: "pow_hyper", dmg: 2.8, blinkCd: 0.55, slashCd: 0.55, ocShield: true, ocDur: 2, glow: "#ff3d6e", blade: "#fff0a8", core: "#00ffcc", guard: "#4f1428", grip: "#260a13" },
  { id: "chaos-dagger", name: "Chaos Dagger", cost: 2350, type: "dagger", powerKey: "pow_chaos", dmg: 3, blinkCd: 0.5, slashCd: 0.5, ocShield: true, ocDur: 2, glow: "#ffaa00", blade: "#ffe8e8", core: "#ff3d6e", guard: "#543700", grip: "#291b00" },
  { id: "titan-great", name: "Titan Greatblade", cost: 2550, type: "great", powerKey: "pow_titan", dmg: 3.25, blinkCd: 0.55, slashCd: 0.6, ocShield: true, ocDur: 2.2, glow: "#be66ff", blade: "#f7f0ff", core: "#66e2ff", guard: "#3a1e54", grip: "#1c0e29" },
  { id: "dragon-spear", name: "Dragon Spear", cost: 2750, type: "spear", powerKey: "pow_dragon", dmg: 3.5, blinkCd: 0.55, slashCd: 0.55, ocShield: true, ocDur: 2.2, glow: "#ff5522", blade: "#fffae6", core: "#aaff66", guard: "#571e0c", grip: "#290e06" },
  { id: "eclipse-axe", name: "Eclipse Shuriken", cost: 2950, type: "axe", powerKey: "pow_eclipse", dmg: 3.8, blinkCd: 0.5, slashCd: 0.5, ocShield: true, ocDur: 2.5, glow: "#9e5eff", blade: "#f4ecff", core: "#5effcf", guard: "#341d59", grip: "#190e2b" },
  { id: "nebula-katana", name: "Nebula Katana", cost: 3200, type: "katana", powerKey: "pow_nebula", dmg: 4.1, blinkCd: 0.48, slashCd: 0.48, ocShield: true, ocDur: 2.5, glow: "#ff66b3", blade: "#fff0f8", core: "#66e2ff", guard: "#5c1f40", grip: "#2b0f1e" },
  { id: "omega-long", name: "Omega Blade", cost: 3500, type: "long", powerKey: "pow_omega", dmg: 4.4, blinkCd: 0.45, slashCd: 0.45, ocShield: true, ocDur: 2.8, glow: "#4fff75", blade: "#edfff2", core: "#ff59b3", guard: "#1a5929", grip: "#0c2b14" },
  // End-game blades are now duplicated at the BOTTOM of the list so they
  // sort last in the Armory. The original entries above are kept for
  // backward compatibility (existing owned lists / cloud accounts).
  // ── 10 NEW BLADES ──────────────────────────────────────────────────────────
  // Crimson Scythe: curved katana, bleed burn, mid reach
  // ── 10 NEW BLADES placed at the BOTTOM of the list so they sort last
  //   in the Armory. Both Infinity Edge and Celestial Shuriken are repositioned
  //   here so the two end-game weapons are clearly the most expensive.
  { id: "infinity-blade", name: "Infinity Edge", cost: 3850, type: "great", powerKey: "pow_infinity", dmg: 4.8, blinkCd: 0.45, slashCd: 0.45, ocShield: true, ocDur: 3, glow: "#ffcf40", blade: "#fffbe8", core: "#ff7bf0", guard: "#634b12", grip: "#2e2308" },
  { id: "celestial-edge", name: "Celestial Shuriken", cost: 4200, type: "axe", powerKey: "pow_celestial", dmg: 5.25, blinkCd: 0.4, slashCd: 0.4, ocShield: true, ocDur: 3.5, glow: "#80eeff", blade: "#ffffff", core: "#ffa34d", guard: "#2b5259", grip: "#14272b" },
  { id: "crimson-scythe", name: "Crimson Scythe", cost: 420, type: "saber", powerKey: "pow_crimson2", dmg: 1.15, blinkCd: 0.9, slashCd: 0.8, ocShield: false, ocDur: 1, glow: "#ff2244", blade: "#ffdddd", core: "#ff4466", guard: "#5c0a18", grip: "#2a0510" },
  // Moonblade: thin long, frost slow, long reach
  { id: "moonblade", name: "Moonblade", cost: 900, type: "long", powerKey: "pow_azure", dmg: 1.6, blinkCd: 0.95, slashCd: 0.9, ocShield: false, ocDur: 1, glow: "#c0dfff", blade: "#eaf4ff", core: "#8ec8ff", guard: "#2a3d5c", grip: "#141e2e" },
  // Serpent Fang: twin-colored dagger, poison, ultra-short reach, ultra-fast
  { id: "serpent-fang", name: "Serpent Fang", cost: 1600, type: "dagger", powerKey: "pow_venom", dmg: 1.95, blinkCd: 0.55, slashCd: 0.5, ocShield: false, ocDur: 1.2, glow: "#33ff80", blade: "#e8ffef", core: "#00d060", guard: "#0d3d22", grip: "#061b10" },
  // Thunderstrike: heavy shuriken, shock chain + big AOE, long reach
  { id: "thunderstrike", name: "Thunderstrike", cost: 2200, type: "axe", powerKey: "pow_axe", dmg: 2.5, blinkCd: 0.85, slashCd: 0.95, ocShield: false, ocDur: 1, glow: "#ffe566", blade: "#fffde0", core: "#ffd200", guard: "#5c4700", grip: "#2b2100" },
  // Phantom Edge: katana, void pull, mid reach, near-instant blink
  { id: "phantom-edge", name: "Phantom Edge", cost: 2900, type: "katana", powerKey: "pow_void", dmg: 2.9, blinkCd: 0.5, slashCd: 0.52, ocShield: false, ocDur: 1.4, glow: "#aa66ff", blade: "#f2eaff", core: "#7733cc", guard: "#35155f", grip: "#180a2d" },
  // Forge King: greatblade, lava pool, short reach, heavy
  { id: "forge-king", name: "Forge King", cost: 3600, type: "great", powerKey: "pow_magma", dmg: 3.6, blinkCd: 0.75, slashCd: 0.85, ocShield: true, ocDur: 1.5, glow: "#ff7733", blade: "#fff0e8", core: "#dd4400", guard: "#5a1e05", grip: "#2d0f03" },
  // Starfall Spear: spear, holy smite + aura, longest reach
  { id: "starfall-spear", name: "Starfall Spear", cost: 4400, type: "spear", powerKey: "pow_omega", dmg: 4.8, blinkCd: 0.52, slashCd: 0.52, ocShield: true, ocDur: 2.6, glow: "#ffe9a0", blade: "#fffef0", core: "#ffd700", guard: "#6b5500", grip: "#332700" },
  // Abyssal Saber: curved saber, void singularity on every hit, black + indigo
  { id: "abyssal-saber", name: "Abyssal Saber", cost: 5200, type: "saber", powerKey: "pow_eclipse", dmg: 5.5, blinkCd: 0.44, slashCd: 0.48, ocShield: true, ocDur: 2.8, glow: "#6633ff", blade: "#ece8ff", core: "#4400ee", guard: "#1a0055", grip: "#0c0028" },
  // Ragnarok Shuriken: massive shuriken, holy + shock aura, brutal reach
  { id: "ragnarok-axe", name: "Ragnarok Shuriken", cost: 6e3, type: "axe", powerKey: "pow_celestial", dmg: 6.5, blinkCd: 0.42, slashCd: 0.48, ocShield: true, ocDur: 3.2, glow: "#ffeeaa", blade: "#ffffff", core: "#ffcc44", guard: "#553300", grip: "#2a1800" },
  // First Light: elegant longsword, holy smite cascade, warm gold + white
  { id: "first-light", name: "First Light", cost: 7e3, type: "long", powerKey: "pow_omega", dmg: 7.5, blinkCd: 0.4, slashCd: 0.42, ocShield: true, ocDur: 3, glow: "#fff4cc", blade: "#fffff5", core: "#ffe066", guard: "#7a6010", grip: "#3c2e05" }
];
HERO_SKINS.sort((a, b) => {
  const ea = a.id === "infinity-guardian" || a.id === "celestial-avatar" ? 1 : 0;
  const eb = b.id === "infinity-guardian" || b.id === "celestial-avatar" ? 1 : 0;
  if (ea !== eb) return ea - eb;
  return a.cost - b.cost;
});
var SHIELD_BLADES = new Set(
  [...SWORD_SKINS].sort((a, b) => b.cost - a.cost).slice(0, 2).map((s) => s.id)
);
var _endGame = /* @__PURE__ */ new Set(["infinity-blade", "celestial-edge"]);
SWORD_SKINS.sort((a, b) => {
  const ea = _endGame.has(a.id) ? 1 : 0;
  const eb = _endGame.has(b.id) ? 1 : 0;
  if (ea !== eb) return ea - eb;
  return a.cost - b.cost;
});

// src/game/telegram.ts
var tg = () => window.Telegram?.WebApp ?? null;
function tgCloudGet(key) {
  return new Promise((resolve) => {
    const cs = tg()?.CloudStorage;
    if (!cs) return resolve(null);
    try {
      cs.getItem(key, (err, val) => resolve(err ? null : val ?? null));
    } catch {
      resolve(null);
    }
  });
}
function tgCloudSet(key, json) {
  const cs = tg()?.CloudStorage;
  if (!cs) return;
  try {
    cs.setItem(key, json);
  } catch {
  }
}

// src/game/meta.ts
var LEADERBOARD_API = "https://curly-hall-ecb2.amirpixie82.workers.dev";

// src/game/auth.ts
var ACCOUNTS_KEY = "stormblade.accounts.v1";
var SESSION_KEY = "stormblade.session.v1";
var BANNED = [
  "nigg",
  "nigr",
  "negro",
  "chink",
  "gook",
  "kike",
  "spic",
  "wetback",
  "coon",
  "raghead",
  "tranny",
  "faggot",
  "fagot",
  "fag",
  "dyke",
  "homo",
  "queer",
  "retard",
  "tard",
  "spastic",
  "cripple",
  "fuck",
  "fuk",
  "fvck",
  "phuck",
  "shit",
  "sh1t",
  "bullshit",
  "crap",
  "cunt",
  "kunt",
  "twat",
  "bitch",
  "b1tch",
  "biatch",
  "whore",
  "hoe",
  "slut",
  "skank",
  "bastard",
  "wanker",
  "prick",
  "dick",
  "d1ck",
  "cock",
  "cok",
  "knob",
  "penis",
  "peni5",
  "vagina",
  "pussy",
  "pussi",
  "puss1",
  "clit",
  "boob",
  "tits",
  "titty",
  "nipple",
  "anal",
  "anus",
  "arse",
  "ass",
  "asshole",
  "butthole",
  "rectum",
  "poop",
  "turd",
  "piss",
  "sex",
  "sexo",
  "porn",
  "pron",
  "porno",
  "hentai",
  "milf",
  "dildo",
  "orgasm",
  "cum",
  "jizz",
  "semen",
  "sperm",
  "masturb",
  "fap",
  "blowjob",
  "handjob",
  "rimjob",
  "bdsm",
  "fetish",
  "rape",
  "rapist",
  "molest",
  "pedo",
  "paedo",
  "incest",
  "bestial",
  "nazi",
  "hitler",
  "kkk",
  "isis",
  "jihad",
  "terrorist",
  "genocide",
  "kill yourself",
  "kys",
  "suicide",
  "damn",
  "goddamn",
  "bloody hell",
  "admin",
  "moderator",
  "official",
  "piksaw",
  "picksaw",
  "system"
];
function normalize(s) {
  return s.toLowerCase().replace(/[0]/g, "o").replace(/[1!|]/g, "i").replace(/[3]/g, "e").replace(/[4@]/g, "a").replace(/[5$]/g, "s").replace(/[7]/g, "t").replace(/[8]/g, "b").replace(/[9]/g, "g").replace(/[^a-z]/g, "");
}
function validateName(raw) {
  const name = raw.trim();
  if (!name) return "empty";
  if (name.length < 3) return "short";
  if (name.length > 14) return "long";
  if (!/^[A-Za-z0-9_-]+$/.test(name)) return "charset";
  if (!/^[A-Za-z]/.test(name)) return "start";
  const flat = normalize(name);
  for (const bad of BANNED) {
    const b = normalize(bad);
    if (b && flat.includes(b)) return "banned";
  }
  return null;
}
function validatePassword(pw) {
  if (!pw) return "empty";
  if (pw.length < 4) return "short";
  if (pw.length > 32) return "long";
  return null;
}
function loadAccounts() {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
function saveAccounts(map) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(map));
  } catch {
  }
  tgCloudSet(ACCOUNTS_KEY, JSON.stringify(map));
}
function pullCloudAccounts() {
  return tgCloudGet(ACCOUNTS_KEY);
}
function loadSession() {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}
function saveSession(user) {
  try {
    if (user) localStorage.setItem(SESSION_KEY, user);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
  }
}
var randSalt = () => {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
};
async function hashPw(pw, salt) {
  try {
    const data = new TextEncoder().encode(`stormblade::${salt}::${pw}`);
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    let h = 0;
    const s = `${salt}:${pw}`;
    for (let i = 0; i < s.length; i++) h = Math.imul(31, h) + s.charCodeAt(i) | 0;
    return `fb${(h >>> 0).toString(16)}`;
  }
}
var TOKEN_KEY = "stormblade.token.v1";
var isOnline = () => !!LEADERBOARD_API;
var getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};
var setToken = (t) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
  }
};
async function api(path, body) {
  const r = await fetch(`${LEADERBOARD_API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return await r.json();
}
function detectPlatform() {
  try {
    const ua = navigator.userAgent || "";
    if (/Android/i.test(ua)) return "android";
    if (window.matchMedia("(pointer: coarse)").matches && !/Windows|Macintosh|Linux x86/i.test(ua)) {
      return "android";
    }
    return "pc";
  } catch {
    return "pc";
  }
}
var PENDING_KEY = "stormblade.pending.v1";
var PENDING_CAP = 50;
function readPending() {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((r) => r && typeof r.id === "string" && typeof r.score === "number") : [];
  } catch {
    return [];
  }
}
function writePending(list) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-PENDING_CAP)));
  } catch {
  }
}
function newRunId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
function enqueuePending(run) {
  const list = readPending().filter((r) => r.id !== run.id);
  list.push(run);
  writePending(list);
}
function refreshPendingTokens(user, token) {
  if (!token) return;
  const list = readPending();
  let changed = false;
  for (const r of list) {
    if (r.user === user && r.token !== token) {
      r.token = token;
      changed = true;
    }
  }
  if (changed) writePending(list);
}
var flushing = false;
async function flushPendingSubmissions() {
  if (flushing || !LEADERBOARD_API) return;
  flushing = true;
  try {
    const list = readPending();
    if (!list.length) return;
    const settled = /* @__PURE__ */ new Set();
    for (const run of list) {
      try {
        const res = await api("/submit", {
          user: run.user,
          token: run.token,
          mode: run.mode,
          score: run.score,
          wave: run.wave,
          blade: run.blade,
          kills: run.kills,
          platform: run.platform,
          runId: run.id
        });
        if (res.ok) settled.add(run.id);
        else if (res.error !== "server") settled.add(run.id);
      } catch {
      }
    }
    if (settled.size) {
      writePending(readPending().filter((r) => !settled.has(r.id)));
    }
  } finally {
    flushing = false;
  }
}
async function submitOnlineScore(mode, score, wave, blade, kills, runId) {
  if (!LEADERBOARD_API) return;
  const user = loadSession();
  const token = getToken();
  if (!user || !token) return;
  const id = runId || newRunId();
  const payload = { user, token, mode, score, wave, blade, kills, platform: detectPlatform() };
  try {
    const res = await api("/submit", { ...payload, runId: id });
    if (res.ok) {
      const pending = readPending();
      if (pending.some((r) => r.id === id)) {
        writePending(pending.filter((r) => r.id !== id));
      }
      void flushPendingSubmissions();
      return;
    }
    if (res.error === "server") enqueuePending({ id, at: Date.now(), ...payload });
  } catch {
    enqueuePending({ id, at: Date.now(), ...payload });
  }
}
async function syncProfileUp(profile) {
  if (!LEADERBOARD_API) return null;
  const user = loadSession();
  const token = getToken();
  if (!user || !token) return null;
  try {
    const res = await api("/profile", { user, token, profile });
    return res.ok ? res.profile : null;
  } catch {
    return null;
  }
}
async function fetchOnlineBoard(mode) {
  if (!LEADERBOARD_API) return null;
  try {
    const r = await fetch(`${LEADERBOARD_API}/board?mode=${mode}`);
    if (!r.ok) return null;
    const d = await r.json();
    return Array.isArray(d) ? d : null;
  } catch {
    return null;
  }
}
async function registerAccount(rawName, pw) {
  const nameErr = validateName(rawName);
  if (nameErr) return { ok: false, error: `name_${nameErr}` };
  const pwErr = validatePassword(pw);
  if (pwErr) return { ok: false, error: `pw_${pwErr}` };
  const accounts = loadAccounts();
  const key = rawName.trim().toLowerCase();
  if (LEADERBOARD_API) {
    try {
      const res = await api("/register", { user: rawName.trim(), pass: pw });
      if (!res.ok) return { ok: false, error: res.error || "server" };
      setToken(String(res.token || ""));
      refreshPendingTokens(key, String(res.token || ""));
    } catch {
      return { ok: false, error: "offline" };
    }
  } else if (accounts[key]) {
    return { ok: false, error: "name_taken" };
  }
  const salt = randSalt();
  const hash = await hashPw(pw, salt);
  const account = {
    user: key,
    display: rawName.trim(),
    hash,
    salt,
    created: Date.now(),
    bestBattle: 0,
    bestRace: 0,
    bestWave: 0,
    bestSector: 0
  };
  accounts[key] = account;
  saveAccounts(accounts);
  saveSession(key);
  return { ok: true, account };
}
async function loginAccount(rawName, pw) {
  const key = rawName.trim().toLowerCase();
  if (!key) return { ok: false, error: "name_empty" };
  const accounts = loadAccounts();
  if (LEADERBOARD_API) {
    try {
      const res = await api("/login", { user: rawName.trim(), pass: pw });
      if (!res.ok) return { ok: false, error: res.error || "server" };
      setToken(String(res.token || ""));
      refreshPendingTokens(key, String(res.token || ""));
      const best = res.best || {};
      const acc2 = accounts[key] ?? {
        user: key,
        display: String(res.user || rawName.trim()),
        hash: "",
        salt: "",
        created: Date.now(),
        bestBattle: 0,
        bestRace: 0,
        bestWave: 0,
        bestSector: 0
      };
      const b = res.best;
      acc2.bestBattle = Math.max(acc2.bestBattle || 0, best.battle || 0);
      acc2.bestRace = Math.max(acc2.bestRace || 0, best.race || 0);
      acc2.bestRush = Math.max(acc2.bestRush || 0, best.rush || 0);
      acc2.bestWave = Math.max(acc2.bestWave || 0, Number(b?.wave) || 0);
      acc2.bestSector = Math.max(acc2.bestSector || 0, Number(b?.sector) || 0);
      acc2.bestBroken = Math.max(acc2.bestBroken || 0, Number(b?.broken) || 0);
      acc2.bladeBattle = b?.bladeBattle || acc2.bladeBattle;
      acc2.bladeRace = b?.bladeRace || acc2.bladeRace;
      acc2.bladeRush = b?.bladeRush || acc2.bladeRush;
      accounts[key] = acc2;
      saveAccounts(accounts);
      saveSession(key);
      return { ok: true, account: acc2, profile: res.profile ?? null };
    } catch {
      return { ok: false, error: "offline" };
    }
  }
  const acc = accounts[key];
  if (!acc) return { ok: false, error: "no_user" };
  const hash = await hashPw(pw, acc.salt);
  if (hash !== acc.hash) return { ok: false, error: "bad_pw" };
  saveSession(key);
  return { ok: true, account: acc };
}
function currentAccount() {
  const key = loadSession();
  if (!key) return null;
  const accounts = loadAccounts();
  return accounts[key] ?? null;
}
function logout() {
  saveSession(null);
  setToken(null);
}
function recordRun(user, mode, score, wave, sector, blade) {
  const accounts = loadAccounts();
  const acc = accounts[user];
  if (!acc) return null;
  if (mode === "rush") {
    if (score > (acc.bestRush || 0)) acc.bladeRush = blade;
    acc.bestRush = Math.max(acc.bestRush || 0, score);
    acc.bestBroken = Math.max(acc.bestBroken || 0, sector);
  } else if (mode === "race") {
    if (score > (acc.bestRace || 0)) acc.bladeRace = blade;
    acc.bestRace = Math.max(acc.bestRace || 0, score);
    acc.bestSector = Math.max(acc.bestSector || 0, sector);
  } else {
    if (score > (acc.bestBattle || 0)) acc.bladeBattle = blade;
    acc.bestBattle = Math.max(acc.bestBattle || 0, score);
    acc.bestWave = Math.max(acc.bestWave || 0, wave);
  }
  accounts[user] = acc;
  saveAccounts(accounts);
  return acc;
}
function accountBoard(mode) {
  const accounts = loadAccounts();
  return Object.values(accounts).map((a) => ({
    name: a.display,
    score: mode === "rush" ? a.bestRush || 0 : mode === "race" ? a.bestRace || 0 : a.bestBattle || 0,
    wave: mode === "rush" ? a.bestBroken || 0 : mode === "race" ? a.bestSector || 0 : a.bestWave || 0,
    blade: mode === "rush" ? a.bladeRush : mode === "race" ? a.bladeRace : a.bladeBattle,
    kills: 0,
    date: a.created,
    mode
  })).filter((e) => e.score > 0).sort((a, b) => b.score - a.score).slice(0, 20);
}
function mergeAccounts(cloudRaw) {
  if (!cloudRaw) return;
  try {
    const cloud = JSON.parse(cloudRaw);
    if (!cloud || typeof cloud !== "object") return;
    const local = loadAccounts();
    for (const [k, c] of Object.entries(cloud)) {
      const l = local[k];
      if (!l) {
        local[k] = c;
      } else {
        l.bestBattle = Math.max(l.bestBattle || 0, c.bestBattle || 0);
        l.bestRace = Math.max(l.bestRace || 0, c.bestRace || 0);
        l.bestWave = Math.max(l.bestWave || 0, c.bestWave || 0);
        l.bestSector = Math.max(l.bestSector || 0, c.bestSector || 0);
      }
    }
    saveAccounts(local);
  } catch {
  }
}
export {
  accountBoard,
  currentAccount,
  detectPlatform,
  fetchOnlineBoard,
  flushPendingSubmissions,
  getToken,
  isOnline,
  loadAccounts,
  loadSession,
  loginAccount,
  logout,
  mergeAccounts,
  newRunId,
  pullCloudAccounts,
  recordRun,
  registerAccount,
  saveAccounts,
  saveSession,
  submitOnlineScore,
  syncProfileUp,
  validateName,
  validatePassword
};
