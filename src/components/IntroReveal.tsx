import { useCallback, useEffect, useRef, useState } from 'react';
import logoReveal from '../../android/Logo_reveal_animation_abde065c_1080p_opt.mp4';

/**
 * Startup brand reveal.
 *
 * The intro is a pure overlay above the fully-mounted shell: the canvas,
 * saves, service worker and menu all boot underneath it, so a slow or broken
 * video can never delay game initialization or offline capability. It plays
 * exactly once per browser session (a reload inside the same tab skips it, a
 * fresh tab/window plays it again), auto-continues on `ended`, and can be
 * dismissed with a click/tap or any key. Playback failure falls straight
 * through to the menu.
 *
 * The video element itself stays fully transparent until its first real
 * frame has been produced: Android WebView paints its generic grey +
 * play-button placeholder for any visible <video> that has no decoded frame
 * yet (desktop just shows black), so revealing on first frame — instead of
 * on mount — removes the placeholder while the intentional #05060f overlay
 * background covers initialization.
 */

/** Session-scoped once-per-launch key (sessionStorage survives reloads). */
const INTRO_SESSION_KEY = 'stormblade.intro.v1';

/** Hard ceiling so a wedged media pipeline can never hold the shell hostage. */
const SAFETY_MS = 12000;

/** Whether the intro should be shown for this launch (call once at mount). */
export function introShouldPlay(reduceMotion = false): boolean {
  if (reduceMotion) return false; // in-app "reduce motion" setting
  try {
    if (sessionStorage.getItem(INTRO_SESSION_KEY)) return false;
  } catch {
    /* storage unavailable (private mode) — a fresh session, so play it */
  }
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  } catch {
    /* no matchMedia — play it */
  }
  return true;
}

type Props = {
  onDone: () => void;
};

export function IntroReveal({ onDone }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const doneRef = useRef(false);
  // Only flipped once a real decoded frame exists — until then the <video>
  // is opacity-0 so the placeholder can never paint (see header comment).
  const [frameReady, setFrameReady] = useState(false);

  // Idempotent: `ended`, the safety timer, an error, a click and a keypress
  // may all race — only the first one finishes the intro.
  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    try {
      sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      /* private mode — in-page state still guards this session */
    }
    onDone();
  }, [onDone]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) {
      finish();
      return;
    }

    const onEnded = () => finish(); // normal auto-continue
    const onError = () => finish(); // codec/source failure → menu immediately
    // Any key dismisses on desktop. Capture phase + stopImmediatePropagation:
    // the skip key must not also reach the menu/game key handlers (App's
    // Enter-to-start and the input queue both listen on window), otherwise
    // "skip" would double-fire as "start game" on the very same keypress.
    const onSkipKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      finish();
    };

    v.addEventListener('ended', onEnded);
    v.addEventListener('error', onError);
    window.addEventListener('keydown', onSkipKey, true);
    const safety = window.setTimeout(finish, SAFETY_MS);

    // Autoplay policy: try with sound first (desktop/Electron allow it),
    // fall back to muted playback, and treat a hard failure as "skip now".
    const tryPlay = async () => {
      try {
        await v.play();
        return;
      } catch {
        /* audible autoplay blocked — retry muted below */
      }
      try {
        v.muted = true;
        await v.play();
      } catch {
        finish();
      }
    };
    void tryPlay();

    return () => {
      window.clearTimeout(safety);
      window.removeEventListener('keydown', onSkipKey, true);
      v.removeEventListener('ended', onEnded);
      v.removeEventListener('error', onError);
      if (doneRef.current) {
        // Release the decoder and the inlined source once we are finished so
        // the intro leaves no memory behind.
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {
          /* ignore */
        }
      }
      // On a pre-unmount sweep (dev StrictMode) the intro is not done yet:
      // keep the source so the re-run effect can keep playing.
    };
  }, [finish]);

  // Reveal the video only once a real frame exists (Issue: Android startup
  // placeholder). Preferred signal: requestVideoFrameCallback — it fires
  // when the first decoded frame has actually been handed to the
  // compositor, i.e. the frame is what will paint, not the placeholder.
  // Fallback for engines without rVFC: loadeddata/canplay (HAVE_CURRENT_DATA
  // = a frame is available) followed by two animation frames so the paint
  // with the frame has run. A slow-but-healthy pipeline keeps the intentional
  // dark overlay background (no placeholder, no premature cut); the existing
  // safety timer/error handlers still own the failure paths.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      setFrameReady(true);
    };
    const haveFrame = () => v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;

    const rvfc = (
      v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }
    ).requestVideoFrameCallback;
    if (typeof rvfc === 'function') {
      v.requestVideoFrameCallback(reveal);
      // Safety net: if the rVFC callback is dropped by an old WebView but a
      // frame does exist, revealing is still placeholder-free (readyState
      // HAVE_CURRENT_DATA guarantees a frame to paint).
      const late = window.setTimeout(() => {
        if (haveFrame()) reveal();
      }, 3000);
      return () => window.clearTimeout(late);
    }

    const frameAfterPaint = () => {
      if (revealed || !haveFrame()) return;
      requestAnimationFrame(() => requestAnimationFrame(reveal));
    };
    v.addEventListener('loadeddata', frameAfterPaint);
    v.addEventListener('canplay', frameAfterPaint);
    frameAfterPaint(); // may already be ready (faststart + warm cache)
    return () => {
      v.removeEventListener('loadeddata', frameAfterPaint);
      v.removeEventListener('canplay', frameAfterPaint);
    };
  }, []);

  return (
    <div
      onClick={finish}
      className="fixed inset-0 z-[100] flex cursor-pointer touch-manipulation select-none items-center justify-center bg-[#05060f]"
      role="presentation"
    >
      {/* object-contain keeps the 16:9 frame intact in both orientations —
          portrait letterboxes it, landscape fits it, nothing is ever stretched. */}
      <video
        ref={videoRef}
        src={logoReveal}
        playsInline
        preload="auto"
        disablePictureInPicture
        aria-hidden="true"
        // opacity-0 until the first real frame exists: Android WebView
        // otherwise paints its generic grey/play placeholder during init.
        // Instant flip (no transition) so no opacity animation ever touches
        // the video's compositing path.
        className={`pointer-events-none h-full w-full object-contain${frameReady ? '' : ' opacity-0'}`}
      />
    </div>
  );
}
