/** Stormblade audio facade — stable public surface over the new engines.
 *
 *  `sfx`   → src/game/sfx.ts    (layered procedural sound design)
 *  `music` → src/game/music.ts  (per-mode adaptive compositions)
 *  Call sites keep the exact API they always used; the internals were
 *  rebuilt for the Stormblade identity pass. */

import { SFX, renderSfxOffline } from './sfx';
import { MusicEngine, renderMusicOffline, renderActionOffline } from './music';
import { voiceCount, ensureBus } from './audio-core';

export const sfx = new SFX();
export const music = new MusicEngine();

// QA/debug handles — offline renderers let headless checks listen for us.
if (typeof window !== 'undefined') {
  (window as unknown as { __sbAudio?: unknown }).__sbAudio = {
    sfx,
    music,
    renderSfxOffline,
    renderMusicOffline,
    renderActionOffline,
    voiceCount,
    getBus: ensureBus,
  };
}
