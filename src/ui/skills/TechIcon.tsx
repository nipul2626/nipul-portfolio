import { ICONS, type IconId, type IconShape } from "@/config/skillsIcons";

/** A technology's mark as inline SVG (the same shapes the bodies in orbit carry). Decorative: the name is always beside it. */
export function TechIcon({ id }: { id: IconId }) {
    return (
        <svg viewBox="0 0 24 24" aria-hidden focusable="false">
            {(ICONS[id] as readonly IconShape[]).map((shape, i) => {
                const g = 24 / (shape.grid ?? 24);
                const [x, y, k] = shape.at ?? [0, 0, 1];
                return (
                    <path
                        key={i}
                        d={shape.d}
                        transform={`translate(${x} ${y}) scale(${k * g})`}
                        fillRule={shape.evenOdd ? "evenodd" : undefined}
                        {...(shape.stroke
                            ? { fill: "none", stroke: "currentColor", strokeWidth: shape.stroke, strokeLinecap: "round" as const, strokeLinejoin: "round" as const }
                            : { fill: "currentColor" })}
                    />
                );
            })}
        </svg>
    );
}
