/** English / Persian (Farsi) localization. */

import type { MechanicId } from './bosses';

export type Lang = 'en' | 'fa';

export interface Strings {
  presents: string;
  tagline: string;
  callsign: string;
  purse: string;
  move: string;
  moveTouch: string;
  moveKeysTail: string;
  throwBlinkLabel: string;
  throwBlinkKeys: string;
  throwBlinkTouch: string;
  slashLabel: string;
  slashKeys: string;
  slashTouch: string;
  pauseLabel: string;
  strategy: string;
  enter: string;
  armoryBtn: string;
  pressSpace: string;
  hall: string;
  noLegends: string;
  paused: string;
  stormWaits: string;
  resume: string;
  restart: string;
  sound: string;
  soundOn: string;
  soundOff: string;
  mainMenu: string;
  pauseSettings: string;
  settingsTitle: string;
  setUiSize: string;
  setCamSmooth: string;
  setMasterVol: string;
  setMusicVol: string;
  setSfxVol: string;
  setAudioExp: string;
  setMusicStyle: string;
  styleHipHop: string;
  styleJazz: string;
  styleMetal: string;
  stylePhonk: string;
  tpBar: string;
  setShake: string;
  setReduceMotion: string;
  setFx: string;
  setGfx: string;
  gfxTitle: string;
  gfxPreset: string;
  gfxSmooth: string;
  gfxBalanced: string;
  gfxCrispy: string;
  gfxGlow: string;
  gfxFlash: string;
  gfxHint: string;
  setMinimap: string;
  setAdvAudio: string;
  advAudioTitle: string;
  advAudioBack: string;
  advAudioHint: string;
  cueMusic: string;
  cueThrow: string;
  cueSlash: string;
  cueReturn: string;
  cueHit: string;
  cueKill: string;
  cueTeleport: string;
  cueScore: string;
  cueCombo: string;
  cueChest: string;
  cueBoss: string;
  cuePortal: string;
  cueWave: string;
  cueHurt: string;
  cueHeal: string;
  cueCharge: string;
  cueUi: string;
  cueDeath: string;
  setReset: string;
  setClose: string;
  youFell: string;
  newRecord: string;
  finalScore: string;
  earnedWord: string;
  wallet: string;
  statWave: string;
  statKills: string;
  statChain: string;
  retry: string;
  menuBtn: string;
  retryHint: string;
  armoryTitle: string;
  armorySub: string;
  tabBlades: string;
  tabHero: string;
  tabArenas: string;
  equipped: string;
  equipBtn: string;
  heroTag: string;
  armoryNote: string;
  publisher: string;
  waveLabel: string;
  bossLabel: string;
  stormRises: string;
  chain: string;
  slain: string;
  stormCharge: string;
  overcharged: string;
  btnThrow: string;
  btnBlink: string;
  btnSlash: string;
  btnRecall: string;
  h1k: string;
  h1t: string;
  h2k: string;
  h2t: string;
  h3k: string;
  h3t: string;
  waveClear: string;
  overchargeText: string;
  strike: string;
  plusHp: string;
  blade_long: string;
  blade_katana: string;
  blade_great: string;
  blade_saber: string;
  blade_dagger: string;
  blade_axe: string;
  blade_spear: string;
  pow_storm: string;
  pow_dagger: string;
  pow_crimson: string;
  pow_ember: string;
  pow_axe: string;
  pow_jade: string;
  pow_spear: string;
  pow_royal: string;
  pow_void: string;
  pow_sun: string;
  pow_world: string;
  pow_bronze: string;
  pow_cobalt: string;
  pow_iron: string;
  pow_shadow: string;
  pow_azure: string;
  pow_neon: string;
  pow_venom: string;
  pow_plasma: string;
  pow_magma: string;
  pow_prism: string;
  pow_aurora: string;
  pow_hyper: string;
  pow_chaos: string;
  pow_titan: string;
  pow_dragon: string;
  pow_eclipse: string;
  pow_nebula: string;
  pow_omega: string;
  pow_infinity: string;
  pow_celestial: string;
  pow_crimson2: string;
  pow_moon: string;
  pow_serpent: string;
  pow_thunder2: string;
  pow_phantom: string;
  pow_forge: string;
  pow_starfall: string;
  pow_abyssal: string;
  pow_ragnarok: string;
  pow_firstlight: string;
  armorWord: string;
  mightLabel: string;
  mightText: string;
  thunderText: string;
  triLabel: string;
  triText: string;
  freezeLabel: string;
  freezeText: string;
  score2xLabel: string;
  score2xText: string;
  boss_warden: string;
  boss_gargoyle: string;
  boss_serpent: string;
  boss_colossus: string;
  boss_sovereign: string;
  bossAlert: string;
  bossDefeated: string;
  /** Display name per encounter mechanic (boss HP bar) — keyed by wave. */
  bossMech: Record<MechanicId, string>;
  /** Mechanic telegraph cues (short, shown above the boss). */
  mechGuard: string;
  mechOpening: string;
  mechCounter: string;
  mechBehind: string;
  mechHeal: string;
  mechArmor: string;
  mechBroken: string;
  mechDisarm: string;
  mechSeal: string;
  mechDisrupt: string;
  mechPerfect: string;
  mechFury: string;
  mechPhase2: string;
  mechPhase3: string;
  mechSwitch: string;
  mechPull: string;
  mechThorns: string;
  mechJudgment: string;
  mechConstrict: string;
  apkBtn: string;
  apkTitle: string;
  apkSub: string;
  apkStep1Title: string;
  apkStep1Desc: string;
  apkStep2Title: string;
  apkStep2Desc: string;
  apkStep3Title: string;
  apkStep3Desc: string;
  apkClose: string;
  modeBattle: string;
  modeRace: string;
  raceStrategy: string;
  raceSectorLabel: string;
  raceObstaclesLabel: string;
  sectorBanner: string;
  orb_blink_free: string;
  orb_speed_boost: string;
  orb_slow_mo: string;
  orb_hyper_speed: string;
  hud_blink_free: string;
  hud_speed_boost: string;
  hud_slow_mo: string;
  hud_hyper_speed: string;
  orb_ghost_pass: string;
  orb_magnet: string;
  orb_shield: string;
  hud_ghost_pass: string;
  hud_magnet: string;
  hud_shield: string;
  hud_might: string;
  hud_tri: string;
  hud_freeze: string;
  hud_score2x: string;
  authTitle: string;
  authSub: string;
  authLogin: string;
  authRegister: string;
  authUser: string;
  authPass: string;
  authUserPh: string;
  authPassPh: string;
  authSubmitLogin: string;
  authSubmitRegister: string;
  authSwitchToRegister: string;
  authSwitchToLogin: string;
  authGuest: string;
  authSignedAs: string;
  authLogout: string;
  authSignIn: string;
  authRule: string;
  authWelcome: string;
  err_name_empty: string;
  err_name_short: string;
  err_name_long: string;
  err_name_charset: string;
  err_name_start: string;
  err_name_banned: string;
  err_name_taken: string;
  err_pw_empty: string;
  err_pw_short: string;
  err_pw_long: string;
  err_no_user: string;
  err_bad_pw: string;
  err_offline: string;
  err_server: string;
  err_rate_limited: string;
  boardGlobal: string;
  boardGuestNote: string;
  authOnline: string;
  authOffline: string;
  authNoNetwork: string;
  modeWord: string;
  wordStrategy: string;
  modeHalls: string;
  hallsStrategy: string;
  modeOutlands: string;
  outlandsStrategy: string;
  outlandsSurvive: string;
  outlandsHour: string;
  creditsLabel: string;
  pickBuff: string;
  pickSword: string;
  creditsNeed: string;
  outB_atkSpd: string;
  outB_atkSpdD: string;
  outB_twin: string;
  outB_twinD: string;
  outB_venom: string;
  outB_venomD: string;
  outB_siphon: string;
  outB_siphonD: string;
  outB_rift: string;
  outB_riftD: string;
  outB_swiftness: string;
  outB_swiftnessD: string;
  outB_might: string;
  outB_mightD: string;
  outB_fortitude: string;
  outB_fortitudeD: string;
  outB_aura: string;
  outB_auraD: string;
  outB_flameGround: string;
  outB_flameGroundD: string;
  outB_armor: string;
  outB_armorD: string;
  outB_throwSpeed: string;
  outB_throwSpeedD: string;
  outB_returnThrow: string;
  outB_returnThrowD: string;
  outB_thorns: string;
  outB_thornsD: string;
  outB_crit: string;
  outB_critD: string;
  outB_chain: string;
  outB_chainD: string;
  outB_bounty: string;
  outB_bountyD: string;
  outB_reach: string;
  outB_reachD: string;
  keepSword: string;
  twinPick: string;
  nowSiphon: string;
  nowMight: string;
  nowCrit: string;
  nowArmor: string;
  nowHp: string;
  nowBounty: string;
  nowThorns: string;
  nowChain: string;
  godImmune: string;
  godTransform: string;
  godRage: string;
  godVulnerable: string;
  arenaIntro: string;
  arenaCleared: string;
  godName_stormfather: string;
  godName_skyhunter: string;
  godName_aegis: string;
  godName_gorgon: string;
  godName_typhon: string;
  outlandsVictoryTitle: string;
  outlandsVictorySub: string;
  victoryGems: string;
  victoryCoins: string;
  victoryBoxBtn: string;
  victoryBoxReveal: string;
  victoryBoxEmpty: string;
  victoryContinue: string;
  nowAtkSpd: string;
  nowRift: string;
  nowThrow: string;
  nowSwift: string;
  nowReach: string;
  nowTwin: string;
  nowStacks: string;
  portalOpen: string;
  stunBreak: string;
  stunImmune: string;
  supplyFull: string;
  stormGodMax: string;
  stormLvl: string;
  stormGod: string;
  portalGuard: string;
  guardianNag: string;
  portalStartHint: string;
  portalEnterHint: string;
  tpReady: string;
  tpEnter: string;
  miniBoss: string;
  mapLabel: string;
  wordSolved: string;
  wordWrong: string;
  wordErased: string;
  phaseBanner: string;
  phaseLabel: string;
  wordsLabel: string;
  eraserLabel: string;
  wordTimeout: string;
  timeLabel: string;
  failedLabel: string;
  imposterHit: string;
  wordHalved: string;
  halvedTag: string;
  comboWord: string;
  gemsLabel: string;
  guideBtn: string;
  guideTitle: string;
  guideSub: string;
  guideCore: string;
  guideCoreBody: string;
  guideControls: string;
  guideModes: string;
  guideOrbs: string;
  guideEcon: string;
  guideEconBody: string;
  guideClose: string;
  playBtn: string;
  selectMode: string;
  rankLabel: string;
  youLabel: string;
  noRankYet: string;
  emptyBoard: string;
  /** Leaderboard sync chip — provenance of the rows currently on screen. */
  boardSyncing: string;
  boardOnline: string;
  boardLocal: string;
  boardOffline: string;
  dailyProgress: string;
  playerCard: string;
  unrankedLabel: string;
  reviveBtn: string;
  dailyBtn: string;
  dailyTitle: string;
  dailySub: string;
  dailyResets: string;
  dailyClaim: string;
  dailyClaimed: string;
  dailyAllDone: string;
  gemOnly: string;
  needGems: string;
  ch_kills20: string;
  ch_kills60: string;
  ch_combo20: string;
  ch_combo5: string;
  ch_wave10: string;
  ch_boss1: string;
  ch_race20k: string;
  ch_race3sectors: string;
  ch_rush30: string;
  ch_rush15k: string;
  ch_word10: string;
  ch_word3phase: string;
  ch_gems3: string;
  ch_score15k: string;
  ch_kills40: string;
  ch_combo10: string;
  ch_wave5: string;
  ch_race10k: string;
  ch_rush50: string;
  ch_word5: string;
  ch_gems5: string;
  ch_score30k: string;
  ch_play3modes: string;
  ch_hallsBoss1: string;
  ch_hallsBoss3: string;
  ch_outlandsGuardian: string;
  ch_outlandsMinute6: string;
  modeRush: string;
  rushStrategy: string;
  rushBladeLabel: string;
  rushBrokenLabel: string;
  pickedBlade: string;
  rush_storm: string;
  rush_flick: string;
  rush_wisp: string;
  rush_viper: string;
  rush_ember: string;
  rush_jade: string;
  rush_lance: string;
  rush_halberd: string;
  rush_cleaver: string;
  rush_sunder: string;
  reachShort: string;
  reachMid: string;
  reachLong: string;
  fx_poison: string;
  fx_burn: string;
  fx_frost: string;
  fx_shock: string;
  fx_void: string;
  fx_holy: string;
}

export const STR: Record<Lang, Strings> = {
  en: {
    presents: 'PICKSAW STUDIO PRESENTS',
    tagline: 'HURL THE BLADE · BLINK TO IT · CUT THE DARK',
    callsign: 'CALLSIGN',
    purse: 'COIN PURSE',
    move: 'MOVE',
    moveTouch: 'Left thumb — drag anywhere',
    moveKeysTail: '/ arrows',
    throwBlinkLabel: 'THROW → BLINK',
    throwBlinkKeys: 'SPACE or LMB',
    throwBlinkTouch: 'Tap right side or BLINK button',
    slashLabel: 'SLASH / RECALL',
    slashKeys: 'J or RMB',
    slashTouch: 'SLASH button',
    pauseLabel: 'PAUSE',
    strategy:
      'Throw the blade through a pack, then blink to it — you arrive in a lightning nova. Blink has a short cooldown, but landing it inside a pack of 3+ beasts refunds it instantly. Grab glowing orbs: MIGHT (damage boost), THUNDER (zap), SURGE (instant Overcharge), TRI-BLADE (throw 3 blades), FROST (freeze beasts), and 2X SCORE. Earn 20 coins per 1000 score!',
    enter: 'Enter the Arena',
    armoryBtn: 'Armory',
    pressSpace: 'PRESS SPACE TO BEGIN',
    hall: 'HALL OF STORMS',
    noLegends: 'NO LEGENDS YET — CLAIM THE FIRST NAME',
    paused: 'PAUSED',
    stormWaits: 'THE STORM WAITS',
    resume: 'Resume',
    restart: 'Restart',
    sound: 'Sound',
    soundOn: 'On',
    soundOff: 'Off',
    mainMenu: 'Main Menu',
    pauseSettings: 'Settings',
    settingsTitle: 'SETTINGS',
    setUiSize: 'UI Size',
    setCamSmooth: 'Camera Smoothness',
    setMasterVol: 'Master Volume',
    setMusicVol: 'Music Volume',
    setSfxVol: 'SFX Volume',
    setAudioExp: 'Experimental Audio',
    setMusicStyle: 'Music Style',
    styleHipHop: 'Ivory Pulse',
    styleJazz: 'Velvet Noir',
    styleMetal: 'Iron Tempest',
    stylePhonk: 'Neon Drift',
    tpBar: 'TELEPORT',
    setShake: 'Screen Shake',
    setReduceMotion: 'Reduce motion',
    setFx: 'Reduce particles',
  setGfx: 'Graphics',
  gfxTitle: 'GRAPHICS',
  gfxPreset: 'Preset',
  gfxSmooth: 'Smooth',
  gfxBalanced: 'Balanced',
  gfxCrispy: 'Crispy',
  gfxGlow: 'Glow effects',
  gfxFlash: 'Hit flashes',
  gfxHint: 'Smooth caps FX for the highest framerate — even on phones. Balanced keeps glows and drops flashes. Crispy is the full look.',
    setMinimap: 'Minimap',
    setAdvAudio: 'Advanced Audio',
    advAudioTitle: 'ADVANCED AUDIO',
    advAudioBack: 'Back',
    advAudioHint: 'Available when Experimental Audio is on',
    cueMusic: 'Background music',
    cueThrow: 'Sword throw',
    cueSlash: 'Slash',
    cueReturn: 'Sword return',
    cueHit: 'Enemy hit',
    cueKill: 'Enemy kill',
    cueTeleport: 'Teleport',
    cueScore: 'Score & pickups',
    cueCombo: 'Combo',
    cueChest: 'Chest & banners',
    cueBoss: 'Boss & mini boss',
    cuePortal: 'Portal & victory',
    cueWave: 'Wave horn',
    cueHurt: 'Player hurt',
    cueHeal: 'Heal & blessings',
    cueCharge: 'Overcharge',
    cueUi: 'UI clicks',
    cueDeath: 'Game over',
    setReset: 'Reset Defaults',
    setClose: 'Close',
    youFell: 'YOU FELL',
    newRecord: 'NEW RECORD',
    finalScore: 'FINAL SCORE',
    earnedWord: 'EARNED',
    wallet: 'WALLET',
    statWave: 'WAVE',
    statKills: 'SLAIN',
    statChain: 'BEST CHAIN',
    retry: 'Retry',
    menuBtn: 'Menu',
    retryHint: 'PRESS SPACE OR R TO RETRY',
    armoryTitle: 'THE ARMORY',
    armorySub: 'FORGED IN THE STORM',
    tabBlades: 'Blades',
    tabHero: 'Swordsman',
    tabArenas: 'Arenas',
    equipped: 'EQUIPPED',
    equipBtn: 'EQUIP',
    heroTag: 'SWORDSMAN',
    armoryNote: 'EARN 20 COINS FOR EVERY 1000 SCORE · SKINS APPLY INSTANTLY',
    publisher: 'PUBLISHER',
    waveLabel: 'WAVE',
    bossLabel: 'BOSS',
    stormRises: 'THE STORM RISES',
    chain: 'CHAIN',
    slain: 'SLAIN',
    stormCharge: 'STORM CHARGE',
    overcharged: 'OVERCHARGED',
    btnThrow: 'THROW',
    btnBlink: 'BLINK',
    btnSlash: 'SLASH',
    btnRecall: 'RECALL',
    h1k: 'SPACE / LEFT-CLICK → HURL THE BLADE',
    h1t: 'TAP RIGHT SIDE → HURL THE BLADE',
    h2k: 'PRESS AGAIN → BLINK TO THE BLADE',
    h2t: 'TAP AGAIN → BLINK TO THE BLADE',
    h3k: 'J / RIGHT-CLICK → SLASH & RECALL',
    h3t: 'SLASH BUTTON → CUT / RECALL',
    waveClear: 'WAVE CLEAR +{n}',
    overchargeText: 'OVERCHARGE!',
    strike: '{n}x STRIKE!',
    plusHp: '+1 HP',
    blade_long: 'LONGSWORD',
    blade_katana: 'KATANA',
    blade_great: 'GREATBLADE',
    blade_saber: 'SABER',
    blade_dagger: 'DAGGER',
    blade_axe: 'SHURIKEN',
    blade_spear: 'SPEAR',
    pow_storm: '1.0x DMG · MID reach · balanced starter',
    pow_dagger: '0.5x DMG · SHORT reach (fastest return) · quick blink & slash',
    pow_bronze: '1.0x DMG · MID reach · quick recovery',
    pow_crimson: '1.0x DMG · MID reach · POISON 3s · fast slashes',
    pow_cobalt: '1.5x DMG · LONG reach (slow return) · FREEZE 1s',
    pow_ember: '1.5x DMG · MID reach · LAVA POOL 1s on blink',
    pow_iron: '1.5x DMG · LONG reach · THROW BLAST 70r',
    pow_axe: '2.0x DMG · LONG reach · SHOCK chain · THROW BLAST 90r',
    pow_shadow: '1.5x DMG · SHORT reach · VOID PULL 260r · agile',
    pow_jade: '2.0x DMG · MID reach · POISON 5s',
    pow_azure: '2.0x DMG · LONG reach · FREEZE 1.5s',
    pow_spear: '2.5x DMG · LONGEST reach · slow return',
    pow_neon: '2.5x DMG · MID reach · SHOCK chain · rapid slashes',
    pow_royal: '2.5x DMG · LONG reach · HOLY SMITE pillar + splash',
    pow_venom: '2.0x DMG · SHORT reach · POISON 7s · deadliest venom',
    pow_void: '2.5x DMG · SHORT reach · VOID PULL 260r · rapid blink',
    pow_plasma: '3.0x DMG · MID reach · SHOCK chain',
    pow_sun: '3.0x DMG · LONG reach · BURN 3s · +50% Overcharge',
    pow_magma: '3.5x DMG · LONG reach · LAVA POOL 1.5s · BLAST 110r',
    pow_world: '4.0x DMG · LONG reach · VOID PULL · BLAST 130r',
    pow_prism: '4.0x DMG · LONGEST reach · HOLY SMITE · aura 90r',
    pow_aurora: '4.5x DMG · MID reach · FREEZE 2s · aura 95r',
    pow_hyper: '4.5x DMG · MID reach · SHOCK chain · aura 100r',
    pow_chaos: '5.0x DMG · SHORT reach · BURN 4s · aura 100r',
    pow_titan: '5.5x DMG · LONG reach · SHOCK · aura 110r · BLAST 130r',
    pow_dragon: '6.0x DMG · LONGEST reach · LAVA POOL 2s · aura 115r',
    pow_eclipse: '6.5x DMG · LONG reach · VOID PULL · aura 120r · BLAST 145r',
    pow_nebula: '7.0x DMG · MID reach · VOID PULL 260r · aura 125r',
    pow_omega: '7.5x DMG · MID reach · HOLY SMITE · aura 130r',
    pow_infinity: '8.5x DMG · LONG reach · HOLY SMITE · aura 140r · OC SHIELD',
    pow_crimson2: '1.15x DMG · BURN 2s · MID reach · heavy',
    pow_moon: '1.6x DMG · FREEZE 1s · LONGEST reach · thin',
    pow_serpent: '1.95x DMG · POISON 7s · SHORT reach · fastest return',
    pow_thunder2: '2.5x DMG · SHOCK chain · LONG reach · BLAST 150r',
    pow_phantom: '2.9x DMG · VOID PULL 260r · MID reach · near-instant blink',
    pow_forge: '3.6x DMG · LAVA POOL 1.5s · MID reach · heavy',
    pow_starfall: '4.8x DMG · HOLY SMITE + aura 90r · LONGEST reach',
    pow_abyssal: '5.5x DMG · VOID SINGULARITY on every hit · MID reach',
    pow_ragnarok: '6.5x DMG · HOLY SMITE + SHOCK aura 110r · LONG reach',
    pow_firstlight: '7.5x DMG · HOLY cascade · MID reach · cleanest look',
    pow_celestial: '10x DMG · LONG reach · HOLY SMITE · aura 155r · BLAST 165r · OC SHIELD',
    armorWord: 'ARMOR',
    mightLabel: 'MIGHT',
    mightText: 'MIGHT!',
    thunderText: 'THUNDER!',
    triLabel: 'TRI-BLADE',
    triText: 'TRI-BLADE!',
    freezeLabel: 'FROST',
    freezeText: 'FROST!',
    score2xLabel: '2X SCORE',
    score2xText: '2X SCORE!',
    boss_warden: 'STORM WARDEN',
    boss_gargoyle: 'OBSIDIAN GARGOYLE',
    boss_serpent: 'ASTRAL SERPENT',
    boss_colossus: 'MAGMA COLOSSUS',
    boss_sovereign: 'GOD OF THE STORM',
    bossAlert: 'WARNING: BOSS APPROACHING',
    bossDefeated: 'BOSS SLAIN +{n}',
    mechGuard: 'GUARD',
    mechOpening: 'OPENING',
    mechCounter: 'COUNTER',
    mechBehind: 'BEHIND!',
    mechHeal: 'HEALING',
    mechArmor: 'ARMORED',
    mechBroken: 'ARMOR BROKEN',
    mechDisarm: 'DISARMED',
    mechSeal: 'THROW SEALED',
    mechDisrupt: 'SWORD DISRUPTED',
    mechPerfect: 'PERFECT!',
    mechFury: 'FURY',
    mechPhase2: 'PHASE 2',
    mechPhase3: 'PHASE 3',
    mechSwitch: 'STANCE SHIFT',
    mechPull: 'MAGNET',
    mechThorns: 'SPIKES',
    mechJudgment: 'JUDGMENT',
    mechConstrict: 'CLOSING IN',
    bossMech: {
      heavy_strike: 'HEAVY STRIKE',
      double_slash: 'DOUBLE SLASH',
      shield_guard: 'SHIELD GUARD',
      charging_attack: 'CHARGING ATTACK',
      counter_stance: 'COUNTER STANCE',
      ground_slam: 'GROUND SLAM',
      quick_combo: 'QUICK COMBO',
      healing_phase: 'HEALING PHASE',
      rotating_attack: 'ROTATING ATTACK',
      rage_transformation: 'RAGE TRANSFORMATION',
      teleport_behind: 'TELEPORT BEHIND',
      fake_teleport: 'FAKE TELEPORT',
      sword_throw: 'SWORD THROW',
      shadow_clone: 'SHADOW CLONE',
      trap_placement: 'TRAP PLACEMENT',
      disarming_strike: 'DISARMING STRIKE',
      dash_combo: 'DASH COMBO',
      vanishing_attack: 'VANISHING ATTACK',
      delayed_explosion: 'DELAYED EXPLOSION',
      multi_stage_rage: 'MULTI-STAGE RAGE',
      parry_duel: 'PARRY DUEL',
      mirror_fighter: 'MIRROR FIGHTER',
      armor_break: 'ARMOR BREAK',
      weapon_disruption: 'WEAPON DISRUPTION',
      arena_hazards: 'ARENA HAZARDS',
      berserker_rush: 'BERSERKER RUSH',
      counter_counter: 'COUNTER-COUNTER',
      attack_directions: 'MULTIPLE DIRECTIONS',
      weak_point_rotation: 'WEAK-POINT ROTATION',
      adaptive_rage: 'ADAPTIVE RAGE',
      delayed_attacks: 'DELAYED ATTACKS',
      teleport_chain: 'TELEPORT CHAIN',
      sword_magnetism: 'SWORD MAGNETISM',
      false_vulnerability: 'FALSE VULNERABILITY',
      arena_confinement: 'ARENA CONFINEMENT',
      projectile_deflection: 'PROJECTILE DEFLECTION',
      summoned_guards: 'SUMMONED GUARDS',
      stance_switching: 'STANCE SWITCHING',
      precision_counter: 'PRECISION COUNTER',
      overdrive: 'OVERDRIVE',
      attack_prediction: 'ATTACK PREDICTION',
      reversal: 'REVERSAL',
      dual_phase: 'DUAL-PHASE COMBAT',
      moving_weak_points: 'MOVING WEAK POINTS',
      clone_combination: 'CLONE COMBINATION',
      perfect_dodge: 'PERFECT DODGE',
      arena_transformation: 'ARENA TRANSFORMATION',
      weapon_challenge: 'WEAPON CHALLENGE',
      final_judgment: 'FINAL JUDGMENT',
      final_boss: 'FINAL BOSS',
    },
    apkBtn: 'ANDROID APK',
    apkTitle: 'GET ANDROID OFFLINE APK',
    apkSub: 'PLAY 100% OFFLINE ON YOUR PHONE',
    apkStep1Title: '1. INSTANT INSTALL (NO STORE NEEDED)',
    apkStep1Desc:
      'Open this game URL in Chrome or Samsung Internet on Android → tap the 3-dot menu → tap "Install app" or "Add to Home screen". You get an offline app icon instantly!',
    apkStep2Title: '2. GENERATE STANDALONE .APK FILE',
    apkStep2Desc:
      'Want a shareable .APK file? Copy your game URL and paste it into PWABuilder.com → click Build My PWA → Android → Download APK!',
    apkStep3Title: '3. CAPACITOR / ANDROID STUDIO BUILD',
    apkStep3Desc:
      'We included Capacitor configuration (capacitor.config.ts) and Android manifest! Simply run: npx cap add android && npx cap build android in the source folder.',
    apkClose: 'GOT IT',
    modeBattle: 'BATTLE MODE',
    modeRace: 'RACE MODE',
    raceStrategy:
      'Dodge obstacles rushing from above! Throw your sword past hazards and blink to survive. Map changes every 3,000 score. Skins are cosmetic only!',
    raceSectorLabel: 'SECTOR',
    raceObstaclesLabel: 'DODGED',
    sectorBanner: 'SECTOR {n} — {map}',
    orb_blink_free: 'FREE BLINK!',
    orb_speed_boost: 'SPEED BOOST!',
    orb_slow_mo: 'SLOW MO!',
    orb_hyper_speed: 'HYPER SPEED!',
    hud_blink_free: 'FREE BLINK',
    hud_speed_boost: 'SPEED BOOST',
    hud_slow_mo: 'SLOW MO',
    hud_hyper_speed: 'HYPER SPEED',
    orb_ghost_pass: 'GHOST FORM!',
    orb_magnet: 'MAGNET AURA!',
    orb_shield: 'CHRONO SHIELD!',
    hud_ghost_pass: 'GHOST FORM',
    hud_magnet: 'MAGNET AURA',
    hud_shield: 'CHRONO SHIELD',
    hud_might: 'MIGHT',
    hud_tri: 'TRI-BLADE',
    hud_freeze: 'FROST',
    hud_score2x: '2X SCORE',
    authTitle: 'STORM ACCOUNT',
    authSub: 'CLAIM YOUR NAME ON THE LEADERBOARD',
    authLogin: 'Sign In',
    authRegister: 'Create Account',
    authUser: 'USERNAME',
    authPass: 'PASSWORD',
    authUserPh: 'English letters only',
    authPassPh: 'At least 4 characters',
    authSubmitLogin: 'Sign In',
    authSubmitRegister: 'Create Account',
    authSwitchToRegister: "No account? Create one",
    authSwitchToLogin: 'Already have an account? Sign in',
    authGuest: 'Play as Guest',
    authSignedAs: 'SIGNED IN AS',
    authLogout: 'Sign Out',
    authSignIn: 'Sign In / Register',
    authRule: 'A–Z, 0–9, _ and - · 3 to 14 characters · must start with a letter',
    authWelcome: 'Welcome, {n}!',
    err_name_empty: 'Enter a username.',
    err_name_short: 'Username must be at least 3 characters.',
    err_name_long: 'Username must be 14 characters or fewer.',
    err_name_charset: 'English letters, numbers, _ and - only.',
    err_name_start: 'Username must start with a letter.',
    err_name_banned: 'That name is not allowed. Pick another.',
    err_name_taken: 'That username is already taken.',
    err_pw_empty: 'Enter a password.',
    err_pw_short: 'Password must be at least 4 characters.',
    err_pw_long: 'Password is too long.',
    err_no_user: 'No account with that username.',
    err_bad_pw: 'Incorrect password.',
    err_offline: 'Could not reach the server — check your internet connection and try again.',
    err_server: 'Server error — please try again in a moment.',
    err_rate_limited: 'Too many attempts — wait a minute and try again.',
    boardGlobal: 'CHAMPIONS',
    boardGuestNote: 'SIGN IN TO SAVE YOUR SCORE',
    authOnline: 'ONLINE — you compete against every player worldwide',
    authOffline: 'OFFLINE MODE — scores stay on this device. Deploy the worker to go global.',
    authNoNetwork: 'NO CONNECTION — signing in needs internet. Your guest save stays on this device.',
    modeWord: 'LEXICON',
    modeHalls: 'HALLS OF BOSSES',
    hallsStrategy:
      'Straight-up endless boss duels — no minions, no waves. Every fight rolls one of the 50 mechanics at random, the chassis rotates, and each win adds +10% HP to the next boss.',
    modeOutlands: 'OUTLANDS',
    outlandsStrategy:
      'A vast open world of escalating hordes. Slash minions for credits, crack chests for blessings and blades. The exit portal waits from the first second behind a kill bar — fill it and the way out opens. Mini bosses arrive every minute; the ramp never stops.',
    outlandsSurvive: 'SURVIVE THE OUTLANDS',
    outlandsHour: 'HOUR {m}',
    creditsLabel: 'CREDITS',
    pickBuff: 'CHOOSE A BLESSING',
    pickSword: 'CHOOSE A BLADE',
    creditsNeed: 'NEED {n} CREDITS',
    outB_atkSpd: 'Frenzy',
    outB_atkSpdD: 'Faster attacks',
    outB_twin: 'Twin Edge',
    outB_twinD: '+1 sword per stack',
    outB_venom: 'Venom Gland',
    outB_venomD: 'Hits poison',
    outB_siphon: 'Siphon',
    outB_siphonD: 'Heal on every hit. The stronger your sword, the more it returns.',
    outB_rift: 'Rift Step',
    outB_riftD: 'Blink recharges faster',
    outB_swiftness: 'Fleet Foot',
    outB_swiftnessD: 'Move faster',
    outB_might: 'Might',
    outB_mightD: 'Bigger sword hits',
    outB_fortitude: 'Fortitude',
    outB_fortitudeD: '+25 max health',
    outB_aura: 'Storm Aura',
    outB_auraD: 'Pulse burns nearby foes',
    outB_flameGround: 'Flame Ground',
    outB_flameGroundD: 'Scorch the earth you cross',
    outB_armor: 'Plating',
    outB_armorD: 'Take less damage',
    outB_throwSpeed: 'Quickthrow',
    outB_throwSpeedD: 'Blade flies faster',
    outB_returnThrow: 'Return and Throw',
    outB_returnThrowD: 'Faster return & throw',
    outB_thorns: 'Thorns',
    outB_thornsD: 'Attackers take damage back',
    outB_crit: 'Thunder Crit',
    outB_critD: 'Chance to double damage',
    outB_chain: 'Arc',
    outB_chainD: 'Hits chain to foes',
    outB_bounty: 'Prospect',
    outB_bountyD: 'More kill credits',
    outB_reach: 'Storm Reach',
    outB_reachD: 'Longer blade reach',
    keepSword: 'Keep current sword',
    twinPick: 'This pick: +{g} extra swords',
    nowSiphon: 'Life steal: {v}% ({n}/{c} stacks)',
    nowMight: 'Damage: +{v}% ({n}/{c})',
    nowCrit: 'Crit chance: +{v}% ({n}/{c})',
    nowArmor: 'Damage reduction: {v}% ({n}/{c})',
    nowHp: 'Max health: +{v} ({n}/{c})',
    nowBounty: 'Kill credits: +{v}% ({n}/{c})',
    nowThorns: 'Thorns damage: +{v}% ({n}/{c})',
    nowChain: 'Chain lightning: +{v}% ({n}/{c})',
    godImmune: 'IMMUNE',
    godTransform: 'THE GOD TRANSFORMS',
    godRage: 'RAGE — NO DAMAGE LANDED',
    godVulnerable: 'VULNERABLE',
    arenaIntro: 'THE CLOUD ARENA — {name} AWAITS',
    arenaCleared: 'GOD FALLEN — THE ARENA YIELDS',
    godName_stormfather: 'Stormfather',
    godName_skyhunter: 'Sky Hunter',
    godName_aegis: 'Aegis Templar',
    godName_gorgon: 'Gorgon Spark',
    godName_typhon: 'Typhon the Wrathful',
    outlandsVictoryTitle: 'STORM GOD ASCENDANT',
    outlandsVictorySub: 'The Outlands are conquered — the sky kneels.',
    victoryGems: '+{n} gems',
    victoryCoins: '+{n} coins',
    victoryBoxBtn: 'OPEN THE ASCENSION BOX',
    victoryBoxReveal: '{item} — yours!',
    victoryBoxEmpty: 'Every item already yours — +{n} gems',
    victoryContinue: 'RETURN TO THE STORM',
    nowAtkSpd: 'Attack interval: \u2212{v}% ({n}/{c})',
    nowRift: 'Blink recharge: \u2212{v}% ({n}/{c})',
    nowThrow: 'Blade speed: +{v}% ({n}/{c})',
    nowSwift: 'Move speed: +{v}% ({n}/{c})',
    nowReach: 'Throw reach: +{v}% ({n}/{c})',
    nowTwin: 'Extra swords per throw: +{v} ({n}/{c})',
    nowStacks: 'Stacks: {n}/{c}',
    portalOpen: 'PORTAL OPEN!',
    stunBreak: 'STUN BREAK!',
    stunImmune: 'IMMUNE',
    supplyFull: 'ALL BLESSINGS MAXED — SUPPLY CACHE!',
    stormGodMax: 'STORM GOD — TOTAL MADNESS',
    stormLvl: 'STORM {n}',
    stormGod: 'STORM GOD',
    portalGuard: 'PORTAL GUARDED!',
    guardianNag: 'DEFEAT THE GUARDIAN!',
    portalStartHint: 'PRESS E — START THE GUARDIAN',
    portalEnterHint: 'PRESS E — ENTER THE PORTAL',
    tpReady: 'READY',
    tpEnter: 'ENTER',
    miniBoss: 'MINI BOSS',
    mapLabel: 'MAP {n}',
    wordStrategy:
      'A word appears in the centre. Teleport onto the scattered letters to spell it — IN ORDER. Grabbed the wrong one? SLASH the red eraser rune to delete it. Phase 1 = 3 letters, Phase 2 = 4, Phase 3 = 5, Phase 4 = all mixed. Each phase rolls a random arena. No orbs, no combat — pure precision teleporting.',
    wordSolved: 'SOLVED!',
    wordWrong: 'WRONG — SLASH THE RUNE',
    wordErased: 'ERASED',
    phaseBanner: 'PHASE {n} · {len} LETTERS · {map}',
    phaseLabel: 'PHASE',
    wordsLabel: 'WORDS',
    eraserLabel: 'SLASH TO ERASE',
    wordTimeout: 'OUT OF TIME!',
    timeLabel: 'TIME',
    failedLabel: 'FAILED',
    imposterHit: 'IMPOSTER!',
    wordHalved: 'SUDDEN DEATH — TIMERS HALVED!',
    halvedTag: 'HALVED',
    comboWord: 'COMBO',
    gemsLabel: 'GEMS',
    guideBtn: 'How to Play',
    guideTitle: 'FIELD MANUAL',
    guideSub: 'Everything you need to survive the storm',
    guideCore: 'The Core Loop',
    guideCoreBody:
      'Throw the blade, then press again to teleport to it — you arrive in a lightning nova that damages everything nearby. Blink has a short cooldown; pressing it while recharging recalls the blade instead. Landing a nova on 3 or more beasts refunds most of the cooldown, so diving into a pack is rewarded.',
    guideControls: 'Controls',
    guideModes: 'Game Modes',
    guideOrbs: 'Power Orbs',
    guideEcon: 'Coins & Gems',
    guideEconBody:
      'Every run pays 20 coins per 1,000 score. Gems are rarer — they spawn occasionally in the arena and are the main reward from daily challenges. Most blades and swordsmen can be bought with either currency, but the four end-game items are gems only.',
    guideClose: 'Close Manual',
    playBtn: 'Play',
    selectMode: 'Select Mode',
    rankLabel: 'RANK',
    youLabel: 'YOU',
    noRankYet: 'Unranked — finish a run to appear here',
    emptyBoard: 'No records yet. Set the first one.',
    boardSyncing: 'SYNCING…',
    boardOnline: 'ONLINE',
    boardLocal: 'LOCAL BOARD',
    boardOffline: 'OFFLINE',
    dailyProgress: 'Daily Progress',
    playerCard: 'OPERATOR',
    unrankedLabel: 'GUEST',
    reviveBtn: 'REVIVE',
    dailyBtn: 'Daily',
    dailyTitle: 'DAILY CHALLENGES',
    dailySub: 'THREE TASKS · RESET EVERY DAY',
    dailyResets: 'Resets in {n}',
    dailyClaim: 'CLAIM',
    dailyClaimed: 'CLAIMED',
    dailyAllDone: 'ALL DONE — COME BACK TOMORROW!',
    gemOnly: 'GEMS ONLY',
    needGems: 'NEED GEMS',
    ch_kills20: 'Slay 20 beasts in Battle Mode',
    ch_kills60: 'Slay 60 beasts in Battle Mode',
    ch_combo20: 'Reach a 20 chain in Battle Mode',
    ch_combo5: 'Land 5 kill-combos in any mode',
    ch_wave10: 'Reach wave 10 in Battle Mode',
    ch_boss1: 'Defeat a boss',
    ch_race20k: 'Score 20,000 in Race Mode',
    ch_race3sectors: 'Reach sector 3 in Race Mode',
    ch_rush30: 'Shatter 30 obstacles in Blade Rush',
    ch_rush15k: 'Score 15,000 in Blade Rush',
    ch_word10: 'Solve 10 words in Lexicon',
    ch_word3phase: 'Reach phase 3 in Lexicon',
    ch_gems3: 'Collect 3 gems from the arena',
    ch_score15k: 'Score 15,000 in any mode',
    ch_kills40: 'Slay 40 beasts in Battle Mode',
    ch_combo10: 'Reach a 10 chain in Battle Mode',
    ch_wave5: 'Reach wave 5 in Battle Mode',
    ch_race10k: 'Score 10,000 in Race Mode',
    ch_rush50: 'Shatter 50 obstacles in Blade Rush',
    ch_word5: 'Solve 5 words in Lexicon',
    ch_gems5: 'Collect 5 gems from the arena',
    ch_score30k: 'Score 30,000 in any mode',
    ch_play3modes: 'Play 3 different game modes',
    ch_hallsBoss1: 'Defeat a boss in Halls of Bosses',
    ch_hallsBoss3: 'Defeat 3 bosses in Halls of Bosses',
    ch_outlandsGuardian: 'Slay the Outlands guardian',
    ch_outlandsMinute6: 'Survive 6 minutes in the Outlands',
    modeRush: 'BLADE RUSH',
    rushStrategy:
      'Obstacles can be DESTROYED! Hurl your blade to shatter them, then blink through the wreckage. Blades drop into the lane — grab them to swap. LONG REACH = huge obstacle damage but slow recovery. SHORT REACH = weak hits but lightning-fast blink for dodging.',
    rushBladeLabel: 'BLADE',
    rushBrokenLabel: 'SHATTERED',
    pickedBlade: '{n}!',
    rush_storm: 'Balanced reach · 2 dmg · standard blink',
    rush_flick: 'SHORT reach · 1 dmg · blink 55% faster · +28% agility',
    rush_wisp: 'SHORT reach · 1 dmg · fastest blink · +34% agility',
    rush_viper: 'SHORT reach · 2 dmg · quick blink · +20% agility',
    rush_ember: 'MID reach · 3 dmg · balanced recovery',
    rush_jade: 'MID reach · 3 dmg · swift blade · +12% agility',
    rush_lance: 'LONG reach · 6 dmg · slow blink · pierces far',
    rush_halberd: 'LONG reach · 7 dmg · very slow blink · massive range',
    rush_cleaver: 'LONG reach · 9 dmg · heavy & slow · shatters blocks',
    rush_sunder: 'LONG reach · 12 dmg · one-shots almost anything',
    reachShort: 'SHORT',
    reachMid: 'MID',
    reachLong: 'LONG',
    fx_poison: 'POISON',
    fx_burn: 'BURN',
    fx_frost: 'FROST',
    fx_shock: 'SHOCK',
    fx_void: 'VOID',
    fx_holy: 'HOLY',
  },
  fa: {
    presents: 'استودیو پیک‌ساو تقدیم می‌کند',
    tagline: 'تیغه را پرتاب کن · به سویش جهش بزن · تاریکی را بشکاف',
    callsign: 'نام',
    purse: 'کیف سکه',
    move: 'حرکت',
    moveTouch: 'انگشت چپ؛ هر جا بکشید',
    moveKeysTail: '/ جهت‌نما',
    throwBlinkLabel: 'پرتاب و جهش',
    throwBlinkKeys: 'SPACE یا کلیک چپ',
    throwBlinkTouch: 'سمت راست یا دکمهٔ جهش را بزنید',
    slashLabel: 'برش و بازگشت',
    slashKeys: 'J یا کلیک راست',
    slashTouch: 'دکمهٔ برش',
    pauseLabel: 'توقف',
    strategy:
      'تیغه را میان دستهٔ هیولاها پرتاب کن و به سویش جهش بزن — با موجی از آذرخش فرود می‌آیی. جهش زمان بازیابی کوتاهی دارد اما فرود میان ۳+ هیولا فوراً آماده می‌شود. گوی‌های درخشان را بگیر: قدرت، آذرخش، اوج فوری، تیغه سه‌گانه، انجماد و امتیاز دوبرابر. هر ۱۰۰۰ امتیاز ۲۰ سکه — هر شمشیر نیروی ویژهٔ خود را دارد.',
    enter: 'ورود به میدان نبرد',
    armoryBtn: 'زرادخانه',
    pressSpace: 'برای شروع SPACE را بزنید',
    hall: 'تالار طوفان',
    noLegends: 'هنوز افسانه‌ای نیست — اولین باش',
    paused: 'توقف',
    stormWaits: 'طوفان منتظر است',
    resume: 'ادامه',
    restart: 'شروع دوباره',
    sound: 'صدا',
    soundOn: 'روشن',
    soundOff: 'خاموش',
    mainMenu: 'منوی اصلی',
    pauseSettings: 'تنظیمات',
    settingsTitle: 'تنظیمات',
    setUiSize: 'اندازه رابط',
    setCamSmooth: 'نرمی دوربین',
    setMasterVol: 'صدای اصلی',
    setMusicVol: 'موسیقی',
    setSfxVol: 'صدای افکت',
    setAudioExp: 'صدای آزمایشی',
    setMusicStyle: 'سبک موسیقی',
    styleHipHop: 'آیوری پالس',
    styleJazz: 'ولوت نوآر',
    styleMetal: 'آیرون تمپست',
    stylePhonk: 'نئون دریفت',
    tpBar: 'جهش',
    setShake: 'لرزش صفحه',
    setReduceMotion: 'کاهش حرکت',
    setFx: 'کاهش ذرات',
  setGfx: 'گرافیک',
  gfxTitle: 'گرافیک',
  gfxPreset: 'پیش‌تنظیم',
  gfxSmooth: 'روان',
  gfxBalanced: 'متعادل',
  gfxCrispy: 'واضح',
  gfxGlow: 'جلوه‌های درخشان',
  gfxFlash: 'فلش برخورد',
  gfxHint: 'حالت «روان» برای بالاترین نرخ فریم — حتی روی موبایل. «متعادل» درخشش را نگه می‌دارد و فلش‌ها را کم می‌کند. «واضح» همان نمای کامل است.',
    setMinimap: 'نقشه کوچک',
    setAdvAudio: 'صدای پیشرفته',
    advAudioTitle: 'صدای پیشرفته',
    advAudioBack: 'بازگشت',
    advAudioHint: 'وقتی صدای آزمایشی روشن است در دسترس است',
    cueMusic: 'موسیقی پس‌زمینه',
    cueThrow: 'پرتاب شمشیر',
    cueSlash: 'برش',
    cueReturn: 'بازگشت شمشیر',
    cueHit: 'برخورد دشمن',
    cueKill: 'کشتن دشمن',
    cueTeleport: 'جهش',
    cueScore: 'امتیاز و جمع‌آوری',
    cueCombo: 'کمبو',
    cueChest: 'صندوق و اعلان‌ها',
    cueBoss: 'باس و باس کوچک',
    cuePortal: 'درگاه و پیروزی',
    cueWave: 'شاخ موج',
    cueHurt: 'آسیب بازیکن',
    cueHeal: 'درمان و برکت',
    cueCharge: 'شارژ اضافه',
    cueUi: 'کلیک رابط',
    cueDeath: 'پایان بازی',
    setReset: 'بازنشانی پیش‌فرض',
    setClose: 'بستن',
    youFell: 'سقوط کردی',
    newRecord: 'رکورد جدید',
    finalScore: 'امتیاز نهایی',
    earnedWord: 'سکه گرفتی',
    wallet: 'کیف پول',
    statWave: 'موج',
    statKills: 'کشته',
    statChain: 'بهترین زنجیره',
    retry: 'دوباره',
    menuBtn: 'منو',
    retryHint: 'SPACE یا R برای تکرار',
    armoryTitle: 'زرادخانه',
    armorySub: 'آخته‌شده در دل طوفان',
    tabBlades: 'شمشیرها',
    tabHero: 'شمشیرزن',
    tabArenas: 'میدان‌ها',
    equipped: 'فعال',
    equipBtn: 'انتخاب',
    heroTag: 'شمشیرزن',
    armoryNote: 'هر ۱۰۰۰ امتیاز = ۲۰ سکه · پوسته‌ها فوراً اعمال می‌شوند',
    publisher: 'ناشر',
    waveLabel: 'موج',
    bossLabel: 'غول',
    stormRises: 'طوفان برمی‌خیزد',
    chain: 'زنجیره',
    slain: 'کشته',
    stormCharge: 'بارِ طوفان',
    overcharged: 'اوج قدرت',
    btnThrow: 'پرتاب',
    btnBlink: 'جهش',
    btnSlash: 'برش',
    btnRecall: 'بازگشت',
    h1k: 'پرتاب تیغه: SPACE / کلیک چپ',
    h1t: 'پرتاب تیغه: سمت راست را بزن',
    h2k: 'جهش به تیغه: دوباره بزن',
    h2t: 'جهش به تیغه: دوباره بزن',
    h3k: 'برش و بازگشت: J / کلیک راست',
    h3t: 'برش و بازگشت: دکمهٔ برش',
    waveClear: 'پایان موج +{n}',
    overchargeText: 'اوج قدرت!',
    strike: 'ضربه {n}x',
    plusHp: '+۱ جان',
    blade_long: 'شمشیر بلند',
    blade_katana: 'کاتانا',
    blade_great: 'شمشیر بزرگ',
    blade_saber: 'خمیده',
    blade_dagger: 'خنجر',
    blade_axe: 'شوریکن',
    blade_spear: 'نیزه',
    pow_storm: '۱.۰x آسیب · برد متوسط · تیغه آغازین',
    pow_dagger: '۰.۵x آسیب · برد کوتاه (بازگشت سریع) · جهش تند',
    pow_bronze: '۱.۰x آسیب · برد متوسط · بازیابی سریع',
    pow_crimson: '۱.۰x آسیب · برد متوسط · زهر ۳ثانیه',
    pow_cobalt: '۱.۵x آسیب · برد بلند (بازگشت کند) · انجماد ۱ثانیه',
    pow_ember: '۱.۵x آسیب · برد متوسط · برکه گدازه ۱ثانیه',
    pow_iron: '۱.۵x آسیب · برد بلند · انفجار پرتاب ۷۰',
    pow_axe: '۲.۰x آسیب · برد بلند · زنجیر صاعقه · انفجار ۹۰',
    pow_shadow: '۱.۵x آسیب · برد کوتاه · کشش تهی ۲۶۰ · چابک',
    pow_jade: '۲.۰x آسیب · برد متوسط · زهر ۵ثانیه',
    pow_azure: '۲.۰x آسیب · برد بلند · انجماد ۱.۵ثانیه',
    pow_spear: '۲.۵x آسیب · بلندترین برد · بازگشت کند',
    pow_neon: '۲.۵x آسیب · برد متوسط · زنجیر صاعقه',
    pow_royal: '۲.۵x آسیب · برد بلند · ستون مقدس + پخش',
    pow_venom: '۲.۰x آسیب · برد کوتاه · زهر ۷ثانیه',
    pow_void: '۲.۵x آسیب · برد کوتاه · کشش تهی ۲۶۰ · جهش تند',
    pow_plasma: '۳.۰x آسیب · برد متوسط · زنجیر صاعقه',
    pow_sun: '۳.۰x آسیب · برد بلند · آتش ۳ثانیه · ۵۰٪+ اوج',
    pow_magma: '۳.۵x آسیب · برد بلند · گدازه ۱.۵ثانیه · انفجار ۱۱۰',
    pow_world: '۴.۰x آسیب · برد بلند · کشش تهی · انفجار ۱۳۰',
    pow_prism: '۴.۰x آسیب · بلندترین برد · ستون مقدس · هاله ۹۰',
    pow_aurora: '۴.۵x آسیب · برد متوسط · انجماد ۲ثانیه · هاله ۹۵',
    pow_hyper: '۴.۵x آسیب · برد متوسط · زنجیر صاعقه · هاله ۱۰۰',
    pow_chaos: '۵.۰x آسیب · برد کوتاه · آتش ۴ثانیه · هاله ۱۰۰',
    pow_titan: '۵.۵x آسیب · برد بلند · صاعقه · هاله ۱۱۰ · انفجار ۱۳۰',
    pow_dragon: '۶.۰x آسیب · بلندترین برد · گدازه ۲ثانیه · هاله ۱۱۵',
    pow_eclipse: '۶.۵x آسیب · برد بلند · کشش تهی · هاله ۱۲۰ · انفجار ۱۴۵',
    pow_nebula: '۷.۰x آسیب · برد متوسط · کشش تهی ۲۶۰ · هاله ۱۲۵',
    pow_omega: '۷.۵x آسیب · برد متوسط · ستون مقدس · هاله ۱۳۰',
    pow_crimson2: '۱.۱۵x · آتش ۲ثانیه · برد متوسط',
    pow_moon: '۱.۶x · انجماد ۱ثانیه · بلندترین برد',
    pow_serpent: '۱.۹۵x · زهر ۷ثانیه · برد کوتاه · بازگشت تند',
    pow_thunder2: '۲.۵x · زنجیر صاعقه · برد بلند · انفجار ۱۵۰',
    pow_phantom: '۲.۹x · کشش تهی · برد متوسط · جهش تند',
    pow_forge: '۳.۶x · برکه گدازه ۱.۵ثانیه · برد متوسط',
    pow_starfall: '۴.۸x · ستون مقدس + هاله ۹۰ · بلندترین برد',
    pow_abyssal: '۵.۵x · تکینگی تهی · برد متوسط',
    pow_ragnarok: '۶.۵x · مقدس + صاعقه · برد بلند',
    pow_firstlight: '۷.۵x · آبشار مقدس · برد متوسط',
    pow_infinity: '۸.۵x آسیب · برد بلند · ستون مقدس · هاله ۱۴۰ · سپر اوج',
    pow_celestial: '۱۰x آسیب · برد بلند · ستون مقدس · هاله ۱۵۵ · انفجار ۱۶۵ · سپر اوج',
    armorWord: 'زره',
    mightLabel: 'قدرت',
    mightText: 'قدرت!',
    thunderText: 'آذرخش!',
    triLabel: 'تیغه سه‌گانه',
    triText: 'تیغه سه‌گانه!',
    freezeLabel: 'انجماد',
    freezeText: 'انجماد!',
    score2xLabel: 'امتیاز ۲x',
    score2xText: 'امتیاز ۲x!',
    boss_warden: 'نگهبان طوفان',
    boss_gargoyle: 'گارگویل ابسیدین',
    boss_serpent: 'افعی کیهانی',
    boss_colossus: 'غول گدازه‌ای',
    boss_sovereign: 'خدای طوفان',
    bossAlert: 'هشدار: ورود غول قدرتمند',
    bossDefeated: 'شکست غول +{n}',
    mechGuard: 'دفاع',
    mechOpening: 'آسیب‌پذیر',
    mechCounter: 'ضدحمله',
    mechBehind: 'پشت سرت!',
    mechHeal: 'درمان',
    mechArmor: 'زره',
    mechBroken: 'شکسته',
    mechDisarm: 'خنثی',
    mechSeal: 'پرتاب مسدود',
    mechDisrupt: 'شمشیر مختل',
    mechPerfect: 'عالی!',
    mechFury: 'خشم',
    mechPhase2: 'فاز ۲',
    mechPhase3: 'فاز ۳',
    mechSwitch: 'تغییر حالت',
    mechPull: 'مغناطیس',
    mechThorns: 'خار',
    mechJudgment: 'داوری',
    mechConstrict: 'تنگنا',
    bossMech: {
      heavy_strike: 'ضربه سنگین',
      double_slash: 'ضربه دوتایی',
      shield_guard: 'سپر دفاعی',
      charging_attack: 'حمله شتابی',
      counter_stance: 'ضدحمله',
      ground_slam: 'ضربه زمینی',
      quick_combo: 'ترکیب سریع',
      healing_phase: 'فاز درمان',
      rotating_attack: 'حمله چرخشی',
      rage_transformation: 'فرم خشم',
      teleport_behind: 'تله‌پورت پشت‌سر',
      fake_teleport: 'تله‌پورت فریبکارانه',
      sword_throw: 'پرتاب شمشیر',
      shadow_clone: 'کلون سایه',
      trap_placement: 'کاشت تله',
      disarming_strike: 'ضربه سلب سلاح',
      dash_combo: 'حمله پیاپی',
      vanishing_attack: 'حمله نامرئی',
      delayed_explosion: 'انفجار تاخیری',
      multi_stage_rage: 'خشم چندمرحله‌ای',
      parry_duel: 'دوئل پارویی',
      mirror_fighter: 'جنگجوی آینه‌ای',
      armor_break: 'شکست زره',
      weapon_disruption: 'اختلال سلاح',
      arena_hazards: 'تله‌های میدان',
      berserker_rush: 'هجوم بی‌امان',
      counter_counter: 'تله ضدحمله',
      attack_directions: 'جهت‌های متعدد',
      weak_point_rotation: 'چرخش نقاط ضعف',
      adaptive_rage: 'خشم تطبیقی',
      delayed_attacks: 'حملات تاخیری',
      teleport_chain: 'زنجیره تله‌پورت',
      sword_magnetism: 'مغناطیس شمشیر',
      false_vulnerability: 'آسیب‌پذیری دروغین',
      arena_confinement: 'انقباض میدان',
      projectile_deflection: 'انعکاس پرتابه',
      summoned_guards: 'نگهبانان فراخوانده',
      stance_switching: 'تغییر حالت',
      precision_counter: 'ضدحمله دقیق',
      overdrive: 'اورودرایو',
      attack_prediction: 'پیش‌بینی حمله',
      reversal: 'واژگونی حمله',
      dual_phase: 'نبرد دومرحله‌ای',
      moving_weak_points: 'نقاط ضعف متحرک',
      clone_combination: 'هماهنگی کلون‌ها',
      perfect_dodge: 'پرهیز بی‌نقص',
      arena_transformation: 'دگرگونی میدان',
      weapon_challenge: 'چالش سلاح',
      final_judgment: 'قضاوت نهایی',
      final_boss: 'فرمانروای نهایی',
    },
    apkBtn: 'نسخه آفلاین اندروید',
    apkTitle: 'دانلود نسخه آفلاین اندروید (APK)',
    apkSub: 'بازی ۱۰۰٪ آفلاین روی گوشی و تبلت',
    apkStep1Title: '۱. نصب فوری (بدون نیاز به اپ استور)',
    apkStep1Desc:
      'بازی را در مرورگر کروم یا سامسونگ در اندروید باز کنید → منوی ۳ نقطه را بزنید → روی «Install app» یا «افزودن به صفحه اصلی» بزنید. آیکون بازی روی گوشی نصب می‌شود!',
    apkStep2Title: '۲. ساخت فایل مستقل .APK',
    apkStep2Desc:
      'برای ساخت فایل .APK قابل اشتراک، آدرس بازی را در سایت PWABuilder.com وارد کنید → Build → Android → فایل APK را دانلود کنید!',
    apkStep3Title: '۳. بیلد با Capacitor',
    apkStep3Desc:
      'تنظیمات Capacitor و مانیفست اندروید در پروژه آماده است! در ترمینال پروژه دستور npx cap add android و npx cap build android را اجرا کنید.',
    apkClose: 'متوجه شدم',
    modeBattle: 'حالت نبرد',
    modeRace: 'حالت مسابقه',
    raceStrategy:
      'از موانعی که از بالا می‌آیند جاخالی بده! تیغه را از میان خطرات پرتاب کن و با جهش زنده بمان. میدان بازی هر ۳۰۰۰ امتیاز تغییر می‌کند.',
    raceSectorLabel: 'بخش',
    raceObstaclesLabel: 'عبور از مانع',
    sectorBanner: 'بخش {n} — {map}',
    orb_blink_free: 'جهش فوری!',
    orb_speed_boost: 'سرعت مضاعف!',
    orb_slow_mo: 'آهسته‌رو!',
    orb_hyper_speed: 'سرعت فراصوت!',
    hud_blink_free: 'جهش فوری',
    hud_speed_boost: 'سرعت مضاعف',
    hud_slow_mo: 'آهسته‌رو',
    hud_hyper_speed: 'سرعت فراصوت',
    orb_ghost_pass: 'حالت ارواح!',
    orb_magnet: 'جذب سکه!',
    orb_shield: 'سپر کیهانی!',
    hud_ghost_pass: 'حالت ارواح',
    hud_magnet: 'جذب سکه',
    hud_shield: 'سپر کیهانی',
    hud_might: 'قدرت',
    hud_tri: 'تیغه سه‌گانه',
    hud_freeze: 'انجماد',
    hud_score2x: 'امتیاز ۲x',
    authTitle: 'حساب طوفان',
    authSub: 'نامت را در جدول قهرمانان ثبت کن',
    authLogin: 'ورود',
    authRegister: 'ساخت حساب',
    authUser: 'نام کاربری',
    authPass: 'رمز عبور',
    authUserPh: 'فقط حروف انگلیسی',
    authPassPh: 'حداقل ۴ کاراکتر',
    authSubmitLogin: 'ورود',
    authSubmitRegister: 'ساخت حساب',
    authSwitchToRegister: 'حساب نداری؟ بساز',
    authSwitchToLogin: 'حساب داری؟ وارد شو',
    authGuest: 'بازی مهمان',
    authSignedAs: 'وارد شده به‌عنوان',
    authLogout: 'خروج',
    authSignIn: 'ورود / ثبت‌نام',
    authRule: 'A–Z و 0–9 و _ و - · ۳ تا ۱۴ کاراکتر · شروع با حرف',
    authWelcome: 'خوش آمدی، {n}!',
    err_name_empty: 'نام کاربری را وارد کن.',
    err_name_short: 'نام کاربری حداقل ۳ کاراکتر باشد.',
    err_name_long: 'نام کاربری حداکثر ۱۴ کاراکتر باشد.',
    err_name_charset: 'فقط حروف انگلیسی، عدد، _ و - مجاز است.',
    err_name_start: 'نام کاربری باید با حرف شروع شود.',
    err_name_banned: 'این نام مجاز نیست. نام دیگری انتخاب کن.',
    err_name_taken: 'این نام کاربری قبلاً گرفته شده.',
    err_pw_empty: 'رمز عبور را وارد کن.',
    err_pw_short: 'رمز عبور حداقل ۴ کاراکتر باشد.',
    err_pw_long: 'رمز عبور خیلی طولانی است.',
    err_no_user: 'حسابی با این نام کاربری یافت نشد.',
    err_bad_pw: 'رمز عبور اشتباه است.',
    err_offline: 'اتصال به سرور برقرار نشد — اینترنت خود را بررسی کن و دوباره تلاش کن.',
    err_server: 'خطای سرور — لطفاً کمی بعد دوباره تلاش کن.',
    err_rate_limited: 'تعداد تلاش‌ها زیاد شد — یک دقیقه صبر کن و دوباره امتحان کن.',
    boardGlobal: 'قهرمانان',
    boardGuestNote: 'برای ثبت امتیاز وارد شو',
    authOnline: 'آنلاین — با همه بازیکنان جهان رقابت می‌کنی',
    authOffline: 'حالت آفلاین — امتیازها فقط روی این دستگاه می‌ماند.',
    authNoNetwork: 'اتصالی نیست — ورود به حساب به اینترنت نیاز دارد. ذخیره مهمان شما روی همین دستگاه می‌ماند.',
    modeWord: 'واژه‌یاب',
    modeHalls: 'تالار غول‌ها',
    hallsStrategy:
      'نبرد بی‌پایان و مستقیم با غول‌ها — بدون سرباز، بدون موج. هر نبرد یکی از ۵۰ مکانیک را به‌صورت تصادفی انتخاب می‌کند، بدنه عوض می‌شود و هر پیروزی ۱۰٪ HP به غول بعدی اضافه می‌کند.',
    modeOutlands: 'سرزمین‌های دور',
    outlandsStrategy:
      'جهانی باز و پهناور با امواج رو به رشد. سربازان را بکش تا سکه جمع کنی، صندوق‌ها را باز کن تا نعمت و شمشیر بگیری. درگاه خروج از همان ثانیه اول پشت یک نوار کشتار بسته است — پرش کن تا راه باز شود. هر دقیقه نیمه‌غول می‌آید؛ شیب هرگز متوقف نمی‌شود.',
    outlandsSurvive: 'زنده بمان!',
    outlandsHour: 'ساعت {m}',
    creditsLabel: 'سکه',
    pickBuff: 'یک نعمت برگزین',
    pickSword: 'یک شمشیر برگزین',
    creditsNeed: '{n} سکه لازم است',
    outB_atkSpd: 'خشم',
    outB_atkSpdD: 'حمله سریع‌تر',
    outB_twin: 'شمشیر دوم',
    outB_twinD: '+۱ شمشیر',
    outB_venom: 'غده سمی',
    outB_venomD: 'ضربه‌ها سمی‌اند',
    outB_siphon: 'مکش جان',
    outB_siphonD: 'با هر ضربه جان می‌گیری',
    outB_rift: 'گام شکاف',
    outB_riftD: 'جهش زودتر آماده می‌شود',
    outB_swiftness: 'پای سبک',
    outB_swiftnessD: 'حرکت سریع‌تر',
    outB_might: 'قدرت',
    outB_mightD: 'ضربه‌های قوی‌تر',
    outB_fortitude: 'استقامت',
    outB_fortitudeD: '۲۵+ سلامتی',
    outB_aura: 'طوفانگرد',
    outB_auraD: 'ضربه الکتریکی به نزدیکان',
    outB_flameGround: 'زمین مشتعل',
    outB_flameGroundD: 'زمین زیر پایت را می‌سوزاند',
    outB_armor: 'زره',
    outB_armorD: 'آسیب کمتر',
    outB_throwSpeed: 'پرتاب سریع',
    outB_throwSpeedD: 'پرتاب سریع‌تر',
    outB_returnThrow: 'بازگشت و پرتاب',
    outB_returnThrowD: 'بازگشت و پرتاب سریع‌تر',
    outB_thorns: 'خار',
    outB_thornsD: 'به مهاجمان آسیب برمی‌گرداند',
    outB_crit: 'ضربه آذرخش',
    outB_critD: 'شانس آسیب دو برابر',
    outB_chain: 'کمانه',
    outB_chainD: 'ضربه‌ها زنجیره می‌زنند',
    outB_bounty: 'کاوش',
    outB_bountyD: 'منابع بیشتر از هر کشته',
    outB_reach: 'دست طوفان',
    outB_reachD: 'برد بیشتر تیغه',
    keepSword: 'شمشیر فعلی را نگه دار',
    twinPick: 'این انتخاب: +{g} شمشیر اضافی',
    nowSiphon: 'دزدی جان: {v}٪ ({n}/{c} انباشت)',
    nowMight: 'قدرت: {v}٪+ ({n}/{c})',
    nowCrit: 'شانس ضربه: {v}٪+ ({n}/{c})',
    nowArmor: 'کاهش آسیب: {v}٪ ({n}/{c})',
    nowHp: 'سقف سلامتی: {v}+ ({n}/{c})',
    nowBounty: 'درود کشتن: {v}٪+ ({n}/{c})',
    nowThorns: 'آسیب خاردار: {v}٪+ ({n}/{c})',
    nowChain: 'رعد زنجیره‌ای: {v}٪+ ({n}/{c})',
    godImmune: 'نامیرا',
    godTransform: 'خدای دگرگون شد',
    godRage: 'خشم — آسیبی وارد نمی‌شود',
    godVulnerable: 'آسیب‌پذیر',
    arenaIntro: 'صحنه ابرها — {name} در انتظار است',
    arenaCleared: 'خدای شکست خورد — عرصه فتح شد',
    godName_stormfather: 'پدر طوفان',
    godName_skyhunter: 'شکارچی آسمان',
    godName_aegis: 'پاسدار آیگیس',
    godName_gorgon: 'گورگون برق',
    godName_typhon: 'تیفون خشمگین',
    outlandsVictoryTitle: 'سلطان طوفان',
    outlandsVictorySub: 'سرزمین‌های بیرونی فتح شد — آسمان زانو زد.',
    victoryGems: '+{n} جواهر',
    victoryCoins: '+{n} سکه',
    victoryBoxBtn: 'جعبه صعود را باز کن',
    victoryBoxReveal: '{item} — از آن تو!',
    victoryBoxEmpty: 'همه اقلام را داری — +{n} جواهر',
    victoryContinue: 'بازگشت به طوفان',
    nowAtkSpd: 'فاصله حمله: {v}٪− ({n}/{c})',
    nowRift: 'شارژ چشمک: {v}٪− ({n}/{c})',
    nowThrow: 'سرعت تیغه: {v}٪+ ({n}/{c})',
    nowSwift: 'سرعت حرکت: {v}٪+ ({n}/{c})',
    nowReach: 'برد پرتاب: {v}٪+ ({n}/{c})',
    nowTwin: 'شمشیرهای اضافی: {v}+ ({n}/{c})',
    nowStacks: 'انباشت: {n}/{c}',
    portalOpen: 'درگاه باز شد!',
    stunBreak: 'شکست اسکان!',
    stunImmune: 'ایمن',
    supplyFull: 'همه برکت‌ها پر شد — صندوق تدارکات!',
    stormGodMax: 'خدای طوفان — دیوانگی مطلق!',
    stormLvl: 'طوفان {n}',
    stormGod: 'خدای طوفان',
    portalGuard: 'درگاه نگهبان دارد!',
    guardianNag: 'نگهبان را شکست بده!',
    portalStartHint: 'E را بزن — نگهبان را آغاز کن',
    portalEnterHint: 'E را بزن — وارد درگاه شو',
    tpReady: 'آماده',
    tpEnter: 'ورود',
    miniBoss: 'نیمه‌غول',
    mapLabel: 'نقشه {n}',
    wordStrategy:
      'یک واژه در مرکز میدان ظاهر می‌شود. با جهش روی حروف پراکنده، آن را به‌ترتیب کامل کن. حرف اشتباه گرفتی؟ روی نشان قرمز برش بزن تا پاک شود. مرحله ۱ = ۳ حرف، مرحله ۲ = ۴ حرف، مرحله ۳ = ۵ حرف، مرحله ۴ = ترکیبی. هر مرحله میدان تصادفی دارد.',
    wordSolved: 'درست!',
    wordWrong: 'اشتباه — روی نشان برش بزن',
    wordErased: 'پاک شد',
    phaseBanner: 'مرحله {n} · {len} حرفی · {map}',
    phaseLabel: 'مرحله',
    wordsLabel: 'واژه‌ها',
    eraserLabel: 'برش برای پاک کردن',
    wordTimeout: 'زمان تمام شد!',
    timeLabel: 'زمان',
    failedLabel: 'ناموفق',
    imposterHit: 'حرف جعلی!',
    wordHalved: 'مرگ ناگهانی — زمان نصف شد!',
    halvedTag: 'نصف',
    comboWord: 'کمبو',
    gemsLabel: 'جواهر',
    guideBtn: 'راهنمای بازی',
    guideTitle: 'کتابچه راهنما',
    guideSub: 'هرآنچه برای بقا در طوفان لازم داری',
    guideCore: 'حلقهٔ اصلی بازی',
    guideCoreBody:
      'تیغه را پرتاب کن و دوباره بزن تا به سویش جهش کنی — با موجی از آذرخش فرود می‌آیی که به همه‌چیز اطراف آسیب می‌زند. جهش زمان بازیابی کوتاهی دارد؛ فشردن آن هنگام شارژ، تیغه را برمی‌گرداند. فرود میان ۳ هیولا یا بیشتر، بیشترِ زمان بازیابی را برمی‌گرداند.',
    guideControls: 'کنترل‌ها',
    guideModes: 'حالت‌های بازی',
    guideOrbs: 'گوی‌های قدرت',
    guideEcon: 'سکه و جواهر',
    guideEconBody:
      'هر ۱۰۰۰ امتیاز ۲۰ سکه می‌دهد. جواهرها کمیاب‌ترند — گاهی در میدان ظاهر می‌شوند و جایزهٔ اصلی چالش‌های روزانه هستند. بیشتر شمشیرها و شمشیرزن‌ها را می‌توان با هر دو ارز خرید، اما چهار مورد پایانی فقط با جواهر.',
    guideClose: 'بستن راهنما',
    playBtn: 'شروع',
    selectMode: 'انتخاب حالت',
    rankLabel: 'رتبه',
    youLabel: 'شما',
    noRankYet: 'بدون رتبه — یک بازی کامل کن',
    emptyBoard: 'هنوز رکوردی نیست. اولین نفر باش.',
    boardSyncing: 'در حال همگام‌سازی…',
    boardOnline: 'آنلاین',
    boardLocal: 'برد محلی',
    boardOffline: 'آفلاین',
    dailyProgress: 'پیشرفت روزانه',
    playerCard: 'بازیکن',
    unrankedLabel: 'مهمان',
    reviveBtn: 'احیا',
    dailyBtn: 'روزانه',
    dailyTitle: 'چالش‌های روزانه',
    dailySub: 'سه مأموریت · هر روز تازه می‌شود',
    dailyResets: 'تا {n} دیگر تازه می‌شود',
    dailyClaim: 'دریافت',
    dailyClaimed: 'گرفته شد',
    dailyAllDone: 'همه انجام شد — فردا برگرد!',
    gemOnly: 'فقط با جواهر',
    needGems: 'جواهر کافی نیست',
    ch_kills20: '۲۰ هیولا در حالت نبرد بکش',
    ch_kills60: '۶۰ هیولا در حالت نبرد بکش',
    ch_combo20: 'زنجیره ۲۰ در حالت نبرد بساز',
    ch_combo5: '۵ کمبوی کشتار در هر حالتی',
    ch_wave10: 'به موج ۱۰ در حالت نبرد برس',
    ch_boss1: 'یک غول را شکست بده',
    ch_race20k: '۲۰٬۰۰۰ امتیاز در حالت مسابقه',
    ch_race3sectors: 'به بخش ۳ در حالت مسابقه برس',
    ch_rush30: '۳۰ مانع را در هجوم تیغه خرد کن',
    ch_rush15k: '۱۵٬۰۰۰ امتیاز در هجوم تیغه',
    ch_word10: '۱۰ واژه در واژه‌یاب حل کن',
    ch_word3phase: 'به مرحله ۳ در واژه‌یاب برس',
    ch_gems3: '۳ جواهر از میدان جمع کن',
    ch_score15k: '۱۵٬۰۰۰ امتیاز در هر حالتی',
    ch_kills40: '۴۰ هیولا در حالت نبرد بکش',
    ch_combo10: 'زنجیره ۱۰ در حالت نبرد بساز',
    ch_wave5: 'به موج ۵ در حالت نبرد برس',
    ch_race10k: '۱۰٬۰۰۰ امتیاز در حالت مسابقه',
    ch_rush50: '۵۰ مانع را در هجوم تیغه خرد کن',
    ch_word5: '۵ واژه در واژه‌یاب حل کن',
    ch_gems5: '۵ جواهر از میدان جمع کن',
    ch_score30k: '۳۰٬۰۰۰ امتیاز در هر حالتی',
    ch_play3modes: '۳ حالت مختلف بازی کن',
    ch_hallsBoss1: 'در تالار غول‌ها یک غول را شکست بده',
    ch_hallsBoss3: 'در تالار غول‌ها ۳ غول را شکست بده',
    ch_outlandsGuardian: 'نگهبان سرزمین‌های ویران را بکش',
    ch_outlandsMinute6: '۶ دقیقه در سرزمین‌های ویران زنده بمان',
    modeRush: 'هجوم تیغه',
    rushStrategy:
      'موانع نابود می‌شوند! تیغه را پرتاب کن تا خردشان کنی و از میان آوار جهش بزن. شمشیرها در مسیر می‌افتند — بردار و عوض کن. برد بلند = آسیب زیاد ولی بازیابی کند. برد کوتاه = آسیب کم ولی جهش برق‌آسا برای جاخالی دادن.',
    rushBladeLabel: 'تیغه',
    rushBrokenLabel: 'خردشده',
    pickedBlade: '{n}!',
    rush_storm: 'برد متعادل · ۲ آسیب · جهش استاندارد',
    rush_flick: 'برد کوتاه · ۱ آسیب · جهش ۵۵٪ سریع‌تر · ۲۸٪+ چابکی',
    rush_wisp: 'برد کوتاه · ۱ آسیب · سریع‌ترین جهش · ۳۴٪+ چابکی',
    rush_viper: 'برد کوتاه · ۲ آسیب · جهش سریع · ۲۰٪+ چابکی',
    rush_ember: 'برد متوسط · ۳ آسیب · بازیابی متعادل',
    rush_jade: 'برد متوسط · ۳ آسیب · تیغه چابک · ۱۲٪+ چابکی',
    rush_lance: 'برد بلند · ۶ آسیب · جهش کند · نفوذ دوربرد',
    rush_halberd: 'برد بلند · ۷ آسیب · جهش خیلی کند · برد عظیم',
    rush_cleaver: 'برد بلند · ۹ آسیب · سنگین و کند · خردکننده',
    rush_sunder: 'برد بلند · ۱۲ آسیب · تقریباً همه‌چیز را یک‌ضربه‌ای می‌کند',
    reachShort: 'کوتاه',
    reachMid: 'متوسط',
    reachLong: 'بلند',
    fx_poison: 'زهر',
    fx_burn: 'آتش',
    fx_frost: 'یخ',
    fx_shock: 'صاعقه',
    fx_void: 'تهی',
    fx_holy: 'مقدس',
  },
};

export const bladeLabel = (t: Strings, type: 'long' | 'katana' | 'great' | 'saber' | 'dagger' | 'axe' | 'spear') => t[`blade_${type}`];
