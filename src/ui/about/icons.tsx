/**
 * About's line icons, drawn for the site (no icon library). 24 x 24 viewBox, stroked in currentColor; the stylesheet sets the colour,
 * the 1.5 px stroke and the small static glow.
 */

const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
};

/** </> */
export function CodeIcon() {
    return (
        <svg {...common}>
            <path d="M8.5 7 3.5 12l5 5" />
            <path d="m15.5 7 5 5-5 5" />
            <path d="m13.6 4.5-3.2 15" />
        </svg>
    );
}

/** Stacked layers */
export function LayersIcon() {
    return (
        <svg {...common}>
            <path d="m12 3.5 8.5 4.3L12 12 3.5 7.8 12 3.5Z" />
            <path d="m3.5 12 8.5 4.2 8.5-4.2" />
            <path d="m3.5 16.2 8.5 4.3 8.5-4.3" />
        </svg>
    );
}

/** A chip */
export function ChipIcon() {
    return (
        <svg {...common}>
            <rect x="6.5" y="6.5" width="11" height="11" rx="1.6" />
            <rect x="9.6" y="9.6" width="4.8" height="4.8" rx="0.6" />
            <path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3" />
        </svg>
    );
}

/** A building with columns (education) */
export function BuildingIcon() {
    return (
        <svg {...common}>
            <path d="M3.5 9 12 4l8.5 5" />
            <path d="M4.5 9h15" />
            <path d="M6.5 11.5v6M10 11.5v6M14 11.5v6M17.5 11.5v6" />
            <path d="M3.5 20h17M4.5 17.8h15" />
        </svg>
    );
}

/** A graduation cap (the Education heading) */
export function CapIcon() {
    return (
        <svg {...common}>
            <path d="M12 5 2.5 9.5 12 14l9.5-4.5L12 5Z" />
            <path d="M6.5 11.6v4.2c1.6 1.5 3.4 2.2 5.5 2.2s3.9-.7 5.5-2.2v-4.2" />
            <path d="M21.5 9.5v5" />
        </svg>
    );
}

/** A map pin */
export function PinIcon() {
    return (
        <svg {...common}>
            <path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11Z" />
            <circle cx="12" cy="10" r="2.3" />
        </svg>
    );
}

/** A trophy (highlights) */
export function TrophyIcon() {
    return (
        <svg {...common}>
            <path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0V4Z" />
            <path d="M7.5 6H4.5v1.5A3 3 0 0 0 7.6 10.5M16.5 6h3v1.5a3 3 0 0 1-3.1 3" />
            <path d="M12 13.5V17M8.5 20.5h7M9.5 17h5v3.5h-5z" />
        </svg>
    );
}

export const INTEREST_ICONS = { code: CodeIcon, layers: LayersIcon, chip: ChipIcon } as const;
