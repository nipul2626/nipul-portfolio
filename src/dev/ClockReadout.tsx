"use client";

import { useEffect, useRef, useState } from "react";
import { soundtrackDebug } from "@/audio/soundtrack";
import { useExperience } from "@/state/experience";
import { openingTime } from "@/three/scenes/opening/timeline";

type MotionClock = { t: number; frozen: boolean; rate: number };

/**
 * Development only (Experience renders it only outside production). Shows Arrival's shared clock and the Phase 3 hold, so the hold can be
 * checked without the review aids: motion.t must read 0.000 and clockHold true until the reveal, then t advances and clockHold is false.
 * T hides or shows it. On the boot screen, B makes the boot layer see-through so the held scene can be watched. The last line is the
 * average frame time over the last second. 3C: the audio context's state, the audio clock's opening time and its difference from the
 * opening's clock (the picture), in milliseconds, while the opening is in step with the score.
 */
export function ClockReadout() {
    const ref = useRef<HTMLPreElement>(null);
    const [visible, setVisible] = useState(true);

    useEffect(() => {
        let motion: MotionClock | null = null;
        // The same module instance the Arrival scene uses, loaded on demand so this file adds nothing to the scene's own loading.
        void import("@/three/scenes/arrival/motion").then((m) => (motion = m.motion));
        let frame = 0;
        // 3B rework: frame time, averaged over the last second (the opening's safety valve acts above 22 ms).
        let last = performance.now();
        let sum = 0;
        let count = 0;
        let shown = "-";
        const draw = (now: number) => {
            sum += now - last;
            count++;
            last = now;
            if (sum >= 1000) {
                shown = `${(sum / count).toFixed(1)} ms`;
                sum = 0;
                count = 0;
            }
            const s = useExperience.getState();
            const audio = soundtrackDebug();
            const drift = audio.synced && Number.isFinite(audio.time) ? `${((audio.time - openingTime()) * 1000).toFixed(1)} ms` : "-";
            if (ref.current) {
                const t = motion ? motion.t.toFixed(3) : "(scene not loaded)";
                ref.current.textContent =
                    `motion.t   ${t}\n` +
                    `frozen     ${motion ? motion.frozen : "-"}\n` +
                    `clockHold  ${s.clockHold}\n` +
                    `intro      ${s.intro}${s.introKind ? ` (${s.introKind})` : ""}\n` +
                    `load       ${s.loadState} ${(s.loadProgress * 100).toFixed(0)}%\n` +
                    `sound      ${s.audioAvailable ? (s.soundOn ? "on" : "off") : "unavailable"} (${audio.state})\n` +
                    `audio t    ${Number.isFinite(audio.time) ? audio.time.toFixed(3) : "-"}  drift ${drift}\n` +
                    `frame      ${shown}`;
            }
            frame = requestAnimationFrame(draw);
        };
        frame = requestAnimationFrame(draw);
        const onKey = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key.toLowerCase() === "t") setVisible((v) => !v);
        };
        window.addEventListener("keydown", onKey);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("keydown", onKey);
        };
    }, []);

    return (
        <pre
            ref={ref}
            aria-hidden
            className="pointer-events-none fixed right-3 top-[72px] z-[70] rounded-ui border border-ink/20 bg-void/90 p-3 text-[11px] leading-5"
            style={{ display: visible ? undefined : "none" }}
        />
    );
}
