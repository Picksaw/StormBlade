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
var MAP_SKINS = [
  {
    id: "storm",
    name: "Storm Arena",
    cost: 0,
    tag: "TEMPEST VOID",
    bg0: "#05060f",
    floorCenter: "#141c3f",
    floorMid: "#0c1130",
    floorEdge: "#06081a",
    grid: "rgba(94,132,255,0.10)",
    gridHot: "rgba(120,220,255,0.20)",
    cracks: "rgba(120,200,255,0.10)",
    rings: "rgba(130,180,255,0.09)",
    borderOuter: "rgba(121,242,255,0.55)",
    borderInner: "rgba(169,123,255,0.22)",
    enemyAccent: "#ff4d6d",
    enemyBody: "#1a0b22",
    enemyEye: "#ff8a3d",
    enemyGlow: "#c9a6ff",
    ringColor: "#ff5c8a",
    chunkColor: "#2a1030",
    sparkColor: "#ff4d6d"
  },
  {
    id: "circuit",
    name: "Green Circuit",
    cost: 500,
    tag: "CYBER MATRIX",
    bg0: "#030a06",
    floorCenter: "#0b301a",
    floorMid: "#061c0f",
    floorEdge: "#030d07",
    grid: "rgba(64,255,130,0.14)",
    gridHot: "rgba(110,255,180,0.28)",
    cracks: "rgba(80,255,150,0.15)",
    rings: "rgba(60,240,120,0.12)",
    borderOuter: "rgba(80,255,150,0.65)",
    borderInner: "rgba(30,180,90,0.28)",
    enemyAccent: "#ff4070",
    enemyBody: "#0f2415",
    enemyEye: "#5eff95",
    enemyGlow: "#00e699",
    ringColor: "#00ffcc",
    chunkColor: "#0c3321",
    sparkColor: "#66ffc2"
  },
  {
    id: "sun",
    name: "Solar Temple",
    cost: 900,
    tag: "GOLDEN DESERT",
    bg0: "#0f0b03",
    floorCenter: "#3b2c0f",
    floorMid: "#241a08",
    floorEdge: "#120d04",
    grid: "rgba(255,209,102,0.13)",
    gridHot: "rgba(255,230,150,0.25)",
    cracks: "rgba(255,210,110,0.14)",
    rings: "rgba(255,190,80,0.11)",
    borderOuter: "rgba(255,210,100,0.60)",
    borderInner: "rgba(230,150,50,0.25)",
    enemyAccent: "#ff385c",
    enemyBody: "#261807",
    enemyEye: "#ffdd6b",
    enemyGlow: "#ffb834",
    ringColor: "#ffaa2b",
    chunkColor: "#42280d",
    sparkColor: "#ffd166"
  },
  {
    id: "volcano",
    name: "Magma Inferno",
    cost: 1400,
    tag: "CRIMSON VOLCANO",
    bg0: "#0c0203",
    floorCenter: "#360c0b",
    floorMid: "#210605",
    floorEdge: "#120303",
    grid: "rgba(255,80,60,0.13)",
    gridHot: "rgba(255,140,100,0.26)",
    cracks: "rgba(255,110,80,0.16)",
    rings: "rgba(255,70,50,0.11)",
    borderOuter: "rgba(255,90,70,0.65)",
    borderInner: "rgba(220,50,40,0.30)",
    enemyAccent: "#ff9933",
    enemyBody: "#260807",
    enemyEye: "#ff4824",
    enemyGlow: "#ff5e38",
    ringColor: "#ff5030",
    chunkColor: "#3d110d",
    sparkColor: "#ff7859"
  },
  {
    id: "astral",
    name: "Astral Nebula",
    cost: 2e3,
    tag: "COSMIC VOID",
    bg0: "#080312",
    floorCenter: "#28114a",
    floorMid: "#16082d",
    floorEdge: "#0a0317",
    grid: "rgba(190,102,255,0.14)",
    gridHot: "rgba(220,160,255,0.28)",
    cracks: "rgba(200,120,255,0.15)",
    rings: "rgba(180,90,255,0.12)",
    borderOuter: "rgba(210,130,255,0.65)",
    borderInner: "rgba(150,70,230,0.30)",
    enemyAccent: "#7af5ff",
    enemyBody: "#1a0b30",
    enemyEye: "#e6b8ff",
    enemyGlow: "#a97bff",
    ringColor: "#8c5eff",
    chunkColor: "#2a1252",
    sparkColor: "#bdf6ff"
  },
  {
    id: "ice",
    name: "Frost Citadel",
    cost: 2600,
    tag: "ARCTIC TUNDRA",
    bg0: "#030814",
    floorCenter: "#10305a",
    floorMid: "#0a1d38",
    floorEdge: "#050f21",
    grid: "rgba(160,230,255,0.14)",
    gridHot: "rgba(200,245,255,0.28)",
    cracks: "rgba(150,225,255,0.16)",
    rings: "rgba(140,215,255,0.12)",
    borderOuter: "rgba(160,235,255,0.65)",
    borderInner: "rgba(80,180,240,0.30)",
    enemyAccent: "#66e8ff",
    enemyBody: "#0b1d36",
    enemyEye: "#ffffff",
    enemyGlow: "#7af5ff",
    ringColor: "#4dcfff",
    chunkColor: "#122c4d",
    sparkColor: "#ccecff"
  },
  {
    id: "shadow",
    name: "Shadow Abyss",
    cost: 3300,
    tag: "OBSIDIAN DEEP",
    bg0: "#07030a",
    floorCenter: "#2a1136",
    floorMid: "#16081f",
    floorEdge: "#0b0412",
    grid: "rgba(200,110,255,0.13)",
    gridHot: "rgba(235,165,255,0.26)",
    cracks: "rgba(210,120,255,0.15)",
    rings: "rgba(180,95,240,0.11)",
    borderOuter: "rgba(215,125,255,0.60)",
    borderInner: "rgba(140,55,200,0.28)",
    enemyAccent: "#d280ff",
    enemyBody: "#160b24",
    enemyEye: "#ff66c4",
    enemyGlow: "#b86bff",
    ringColor: "#ab5cff",
    chunkColor: "#281140",
    sparkColor: "#eac4ff"
  },
  {
    id: "cyber_pink",
    name: "Neon Tokyo",
    cost: 4e3,
    tag: "CYBERPUNK NEON",
    bg0: "#0a030e",
    floorCenter: "#3b0e36",
    floorMid: "#220820",
    floorEdge: "#100311",
    grid: "rgba(255,100,200,0.15)",
    gridHot: "rgba(255,160,225,0.30)",
    cracks: "rgba(0,255,213,0.16)",
    rings: "rgba(255,90,190,0.13)",
    borderOuter: "rgba(255,110,210,0.70)",
    borderInner: "rgba(0,255,213,0.32)",
    enemyAccent: "#00ffd5",
    enemyBody: "#1c0a24",
    enemyEye: "#ff66d9",
    enemyGlow: "#ff3d9a",
    ringColor: "#ff48a6",
    chunkColor: "#3d1240",
    sparkColor: "#a8ffea"
  },
  {
    id: "blood_moon",
    name: "Lunar Eclipse",
    cost: 4800,
    tag: "LUNAR NIGHT",
    bg0: "#030614",
    floorCenter: "#16284d",
    floorMid: "#0d1730",
    floorEdge: "#060b1c",
    grid: "rgba(180,210,255,0.16)",
    gridHot: "rgba(220,240,255,0.32)",
    cracks: "rgba(170,220,255,0.18)",
    rings: "rgba(150,205,255,0.14)",
    borderOuter: "rgba(180,225,255,0.70)",
    borderInner: "rgba(120,180,255,0.35)",
    enemyAccent: "#9cd9ff",
    enemyBody: "#0c142b",
    enemyEye: "#ffffff",
    enemyGlow: "#70baff",
    ringColor: "#78d0ff",
    chunkColor: "#152847",
    sparkColor: "#e6f5ff"
  },
  {
    id: "emerald",
    name: "Emerald Jungle",
    cost: 5800,
    tag: "ANCIENT RUINS",
    bg0: "#020d08",
    floorCenter: "#133d26",
    floorMid: "#0a2416",
    floorEdge: "#04120a",
    grid: "rgba(90,255,160,0.14)",
    gridHot: "rgba(150,255,200,0.28)",
    cracks: "rgba(255,210,90,0.15)",
    rings: "rgba(80,240,150,0.12)",
    borderOuter: "rgba(100,255,170,0.65)",
    borderInner: "rgba(255,195,60,0.28)",
    enemyAccent: "#ffd166",
    enemyBody: "#0d2417",
    enemyEye: "#5effb3",
    enemyGlow: "#3ddc84",
    ringColor: "#39c77d",
    chunkColor: "#103320",
    sparkColor: "#abffe0"
  }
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
function tgUserName() {
  try {
    return tg()?.initDataUnsafe?.user?.first_name ?? null;
  } catch {
    return null;
  }
}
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
var PROFILE_KEY = "stormblade.profile.v1";
var GUEST_KEY = "stormblade.profile.guest.v1";
function saveGuestProfile(p) {
  try {
    localStorage.setItem(GUEST_KEY, JSON.stringify(p));
  } catch {
  }
}
function loadGuestProfile() {
  try {
    const raw = localStorage.getItem(GUEST_KEY);
    if (!raw) return defaultProfile();
    return { ...defaultProfile(), ...JSON.parse(raw) };
  } catch {
    return defaultProfile();
  }
}
var defaultProfile = () => ({
  coins: 0,
  gems: 0,
  name: "",
  hero: "storm",
  sword: "storm-blade",
  map: "storm",
  ownedHeroes: ["storm"],
  ownedSwords: ["storm-blade"],
  ownedMaps: ["storm"],
  lang: "en"
});
var coinsForScore = (score) => Math.floor(score / 1e3) * 20;
function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return defaultProfile();
    const p = { ...defaultProfile(), ...JSON.parse(raw) };
    p.ownedHeroes = Array.isArray(p.ownedHeroes) && p.ownedHeroes.length ? p.ownedHeroes : ["storm"];
    p.ownedSwords = Array.isArray(p.ownedSwords) && p.ownedSwords.length ? p.ownedSwords : ["storm-blade"];
    p.ownedMaps = Array.isArray(p.ownedMaps) && p.ownedMaps.length ? p.ownedMaps : ["storm"];
    if (!HERO_SKINS.some((s) => s.id === p.hero) || !p.ownedHeroes.includes(p.hero)) p.hero = "storm";
    if (!SWORD_SKINS.some((s) => s.id === p.sword) || !p.ownedSwords.includes(p.sword)) p.sword = "storm-blade";
    if (!MAP_SKINS.some((m) => m.id === p.map) || !p.ownedMaps.includes(p.map)) p.map = "storm";
    if (typeof p.coins !== "number" || p.coins < 0) p.coins = 0;
    if (typeof p.gems !== "number" || p.gems < 0) p.gems = 0;
    if (p.lang !== "en" && p.lang !== "fa") p.lang = "en";
    return p;
  } catch {
    return defaultProfile();
  }
}
function persistProfile(p) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
  }
}
function saveProfileEverywhere(p) {
  persistProfile(p);
  tgCloudSet(PROFILE_KEY, JSON.stringify(p));
}
function pullCloudProfile() {
  return tgCloudGet(PROFILE_KEY);
}
function mergeProfile(local, cloudRaw, tgName) {
  let cloud = null;
  if (cloudRaw) {
    try {
      cloud = { ...defaultProfile(), ...JSON.parse(cloudRaw) };
    } catch {
      cloud = null;
    }
  }
  const merged = {
    coins: Math.max(local.coins, cloud?.coins ?? 0),
    gems: Math.max(local.gems || 0, cloud?.gems ?? 0),
    name: tgName || local.name || cloud?.name || "",
    ownedHeroes: [.../* @__PURE__ */ new Set([...local.ownedHeroes, ...cloud?.ownedHeroes ?? []])],
    ownedSwords: [.../* @__PURE__ */ new Set([...local.ownedSwords, ...cloud?.ownedSwords ?? []])],
    ownedMaps: [.../* @__PURE__ */ new Set([...local.ownedMaps, ...cloud?.ownedMaps ?? []])],
    hero: local.hero,
    sword: local.sword,
    map: local.map,
    lang: local.lang === "fa" || !cloud?.lang ? local.lang || "en" : cloud.lang
  };
  if (cloud && merged.ownedHeroes.includes(cloud.hero) && HERO_SKINS.some((s) => s.id === cloud.hero)) {
    merged.hero = cloud.hero;
  }
  if (cloud && merged.ownedSwords.includes(cloud.sword) && SWORD_SKINS.some((s) => s.id === cloud.sword)) {
    merged.sword = cloud.sword;
  }
  if (cloud && merged.ownedMaps.includes(cloud.map) && MAP_SKINS.some((m) => m.id === cloud.map)) {
    merged.map = cloud.map;
  }
  return merged;
}
var accSnapKey = (user) => `stormblade.profile.acc.${user}`;
var srvSnapKey = (user) => `stormblade.profile.srv.${user}`;
function readSnapshot(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || typeof s.at !== "number" || !s.profile || typeof s.profile !== "object") return null;
    return { v: 1, at: s.at, profile: { ...defaultProfile(), ...s.profile } };
  } catch {
    return null;
  }
}
function writeSnapshot(key, profile) {
  try {
    const snap = { v: 1, at: Date.now(), profile };
    localStorage.setItem(key, JSON.stringify(snap));
  } catch {
  }
}
function saveAccountSnapshot(user, p) {
  writeSnapshot(accSnapKey(user), p);
}
function loadAccountSnapshot(user) {
  return readSnapshot(accSnapKey(user));
}
function saveServerSnapshot(user, p) {
  writeSnapshot(srvSnapKey(user), { ...defaultProfile(), ...p });
}
function mergeAccountState(server, snapshot, deviceLang, displayName) {
  const base = defaultProfile();
  const srv = server ? { ...server } : null;
  const snap = snapshot ? { ...snapshot.profile } : null;
  const primary = snap ?? srv ?? {};
  const mergeList = (a, b, c) => [.../* @__PURE__ */ new Set([...a ?? [], ...b ?? [], ...c ?? []])].filter(
    (id) => typeof id === "string" && id.length > 0
  );
  const ownedHeroes = mergeList(base.ownedHeroes, srv?.ownedHeroes, snap?.ownedHeroes);
  const ownedSwords = mergeList(base.ownedSwords, srv?.ownedSwords, snap?.ownedSwords);
  const ownedMaps = mergeList(base.ownedMaps, srv?.ownedMaps, snap?.ownedMaps);
  const pick = (candidates, owned, valid) => {
    for (const c of candidates) {
      if (c && owned.includes(c) && valid.some((s) => s.id === c)) return c;
    }
    return null;
  };
  const hero = pick([snap?.hero, srv?.hero, base.hero], ownedHeroes, HERO_SKINS) ?? base.hero;
  const sword = pick([snap?.sword, srv?.sword, base.sword], ownedSwords, SWORD_SKINS) ?? base.sword;
  const map = pick([snap?.map, srv?.map, base.map], ownedMaps, MAP_SKINS) ?? base.map;
  const money = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
  return {
    coins: money(primary.coins ?? base.coins),
    gems: money(primary.gems ?? base.gems),
    name: displayName,
    hero,
    sword,
    map,
    ownedHeroes,
    ownedSwords,
    ownedMaps,
    lang: deviceLang
  };
}
function resolveName(p) {
  const n = (p.name || tgUserName() || "Wanderer").trim();
  return n || "Wanderer";
}
var LEADERBOARD_API = "https://curly-hall-ecb2.amirpixie82.workers.dev";
async function pushGlobalScore(entry) {
  if (!LEADERBOARD_API) return;
  try {
    await fetch(`${LEADERBOARD_API}?mode=${entry.mode || "battle"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry)
    });
  } catch {
  }
}
async function fetchGlobalScores(mode = "battle") {
  if (!LEADERBOARD_API) return null;
  try {
    const r = await fetch(`${LEADERBOARD_API}?mode=${mode}`);
    if (!r.ok) return null;
    const d = await r.json();
    return Array.isArray(d) ? d : null;
  } catch {
    return null;
  }
}
export {
  LEADERBOARD_API,
  PROFILE_KEY,
  coinsForScore,
  defaultProfile,
  fetchGlobalScores,
  loadAccountSnapshot,
  loadGuestProfile,
  loadProfile,
  mergeAccountState,
  mergeProfile,
  persistProfile,
  pullCloudProfile,
  pushGlobalScore,
  resolveName,
  saveAccountSnapshot,
  saveGuestProfile,
  saveProfileEverywhere,
  saveServerSnapshot
};
