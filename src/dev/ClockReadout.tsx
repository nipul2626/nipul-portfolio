"use client";

import { useEffect, useRef, useState } from "react";
import { useExperience } from "@/state/experience";

type MotionClock = { t: number; frozen: boolean; rate: number };

/**
 * Development only (Experience renders it only outside production). Shows Arrival's shared clock and the Phase 3 hold, so the hold can be
 * checked without the review aids: motion.t must read 0.000 and clockHold true until the reveal, then t advances and clockHold is false.
 * T hides or shows it. On the boot screen, B makes the boot layer see-through so the held scene can be watched.
 */
export function ClockReadout() {
    const ref = useRef<HTMLPreElement>(null);
    const [visible, setVisible] = useState(true);

    useEffect(() => {
        let motion: MotionClock | null = null;
        // The same module instance the Arrival scene uses, loaded on demand so this file adds nothing to the scene's own loading.
        void import("@/three/scenes/arrival/motion").then((m) => (motion = m.motion));
        let frame = 0;
        const draw = () => {
            const s = useExperience.getState();
            if (ref.current) {
                const t = motion ? motion.t.toFixed(3) : "(scene not loaded)";
                ref.current.textContent =
                    `motion.t   ${t}\n` +
                    `frozen     ${motion ? motion.frozen : "-"}\n` +
                    `clockHold  ${s.clockHold}\n` +
                    `intro      ${s.intro}${s.introKind ? ` (${s.introKind})` : ""}\n` +
                    `load       ${s.loadState} ${(s.loadProgress * 100).toFixed(0)}%`;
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
