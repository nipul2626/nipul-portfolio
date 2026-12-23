"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { ProjectId } from "@/config/projectsData";
import { SCREENS } from "./mockups";

/** The three phones on the platform. Any of them can be brought to the middle: with a click, a swipe, or the dots under them. */
export function Phones({ project, note }: { project: ProjectId; note: string }) {
    const screens = SCREENS[project];
    const [middle, setMiddle] = useState(1);
    const from = useRef<number | null>(null);
    if (!screens) return null;
    const n = screens.length;
    const down = (e: PointerEvent) => (from.current = e.clientX);
    const up = (e: PointerEvent) => {
        const d = from.current === null ? 0 : e.clientX - from.current;
        from.current = null;
        if (Math.abs(d) > 36) setMiddle((m) => (m + (d < 0 ? 1 : n - 1)) % n);
    };
    return (
        <figure className="phones" onPointerDown={down} onPointerUp={up} onPointerCancel={() => (from.current = null)}>
            {screens.map(({ name, Screen }, i) => {
                const place = ((i - middle + n + 1) % n) - 1;
                return (
                    <button key={name} type="button" className="phone" data-place={place} style={{ "--i": i } as CSSProperties} aria-label={`${name}${place === 0 ? "" : ". Bring to the front"}`} aria-pressed={place === 0} onClick={() => setMiddle(i)}>
                        <span className="phone-turn">
                            <span className="phone-float">
                                <Screen />
                            </span>
                        </span>
                        <i className="phone-glow" aria-hidden />
                    </button>
                );
            })}
            <figcaption>{note}</figcaption>
        </figure>
    );
}
