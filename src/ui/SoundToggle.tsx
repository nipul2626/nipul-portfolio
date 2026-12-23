"use client";

import { setSoundEnabled } from "@/audio/soundtrack";
import { SOUNDTRACK } from "@/config/soundtrack";
import { useExperience } from "@/state/experience";

/**
 * Phase 3C (D6): SOUND ON / SOUND OFF, fixed at the bottom left, outside the nav, in every chapter. It appears from ENTER on (and on a
 * return visit from the start of its short reveal), so the score can be turned off during the cinematic.
 *
 * Its look is the boot screen's own: the thin ember line of the loading bar, here as five strands that move like a faint signal while
 * sound is on and lie flat, as one dim line, while it is off. The words are the boot screen's small spaced capitals. The strands move by
 * CSS alone (no clock of their own in JavaScript) and stand still with reduced motion.
 *
 * One press fades the soundtrack in or out over 0.3 s (audio/soundtrack.ts) and remembers the choice. It is a toggle button with a fixed
 * name ("Sound") and a pressed state, so screen readers announce "Sound, toggle button, pressed / not pressed". Where this browser cannot
 * play the soundtrack it says so, and does nothing.
 */
export function SoundToggle() {
    const intro = useExperience((s) => s.intro);
    const loadState = useExperience((s) => s.loadState);
    const soundOn = useExperience((s) => s.soundOn);
    const available = useExperience((s) => s.audioAvailable);
    // On, but this browser starts audio only after a first press or key: the control says On, and its strands lie still until then.
    const waiting = useExperience((s) => s.soundOn && s.soundWaiting);

    if (intro === "boot" || loadState === "failed") return null;

    const state = !available ? "unavailable" : soundOn ? "on" : "off";
    return (
        <button
            type="button"
            className="sound"
            data-state={state}
            data-waiting={waiting || undefined}
            aria-label={available ? "Sound" : SOUNDTRACK.text.unavailable}
            aria-pressed={available ? soundOn : undefined}
            aria-disabled={available ? undefined : true}
            title={!available ? SOUNDTRACK.text.unavailable : waiting ? SOUNDTRACK.text.waiting : undefined}
            onClick={() => {
                if (available) setSoundEnabled(!soundOn);
            }}
        >
            <span className="sound-wave" aria-hidden>
                <i />
                <i />
                <i />
                <i />
                <i />
            </span>
            <span className="sound-label" aria-hidden>
                <span className="sound-word">Sound</span>
                <span className="sound-state">
                    <b data-word="on">On</b>
                    <b data-word="off">{available ? "Off" : "Unavailable"}</b>
                </span>
            </span>
        </button>
    );
}
