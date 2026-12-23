import type { IconName } from "@/config/projectsData";

/** The small line drawings of the showcase: 24 x 24, one stroke, in the colour of the text they stand with. */
const PATHS: Record<IconName | "back" | "github" | "play" | "case" | "out" | "close", string> = {
    back: "M15 5l-7 7 7 7",
    out: "M8 16L16.5 7.5M9 7h8v8",
    play: "M8 5.5v13l10.5-6.5z",
    close: "M6 6l12 12M18 6L6 18",
    case: "M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6M9 15.5h6",
    github: "M9.2 20.5v-3.1c-3.4.7-4.2-1.5-4.2-1.5-.5-1.3-1.3-1.7-1.3-1.7-1.1-.8.1-.8.1-.8 1.2.1 1.9 1.3 1.9 1.3 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.3-3.2-.2-.3-.6-1.6.1-3.2 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0C17.5 1.4 18.5 1.7 18.5 1.7c.7 1.6.3 2.9.1 3.2.8.8 1.3 1.9 1.3 3.2 0 4.7-2.8 5.7-5.5 6 .4.4.8 1.1.8 2.3v4.1",
    calendar: "M4 6h16v14H4zM4 10h16M8 3.5v4M16 3.5v4",
    phone: "M7 3h10v18H7zM11 18h2",
    people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.3-4 3-6 6.5-6s6.2 2 6.5 6M16 4.5a3.2 3.2 0 0 1 0 6.2M18 14.5c2.2.8 3.3 2.7 3.5 5.5",
    globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3.5 6 3.5 9s-.5 6-3.5 9c-3-3-3.5-6-3.5-9S9 6 12 3z",
    target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 12l7-7",
    layers: "M12 4l9 5-9 5-9-5zM3.5 13l8.5 4.7 8.5-4.7M3.5 16.8l8.5 4.7 8.5-4.7",
    chat: "M4 5h16v11H11l-5 4v-4H4zM8 9.5h8M8 12.5h5",
    chart: "M5 20v-7M12 20V5M19 20v-11M3 20h18",
    route: "M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 18h7a3.5 3.5 0 0 0 0-7H9a3 3 0 0 1 0-6h7",
    spark: "M12 3l2 6.5L20.5 12 14 14.5 12 21l-2-6.5L3.5 12 10 9.5z",
    shield: "M12 3l8 3v6c0 5-3.5 7.8-8 9-4.5-1.2-8-4-8-9V6zM9 12l2.2 2.2L15.5 10",
    bolt: "M13 3L5 13.5h6L10 21l8.5-11h-6z",
    pin: "M12 21c4.5-5 7-8.2 7-11.5a7 7 0 0 0-14 0C5 12.8 7.5 16 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5.3l3.5 2",
    book: "M12 6.5C10 5 7.5 4.5 4 4.5v14c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-14c-3.5 0-6 .5-8 2zM12 6.5v14",
    check: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.2l2.8 2.8L16 9.5",
    bell: "M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10 21h4",
    box: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
    server: "M4 4h16v7H4zM4 13h16v7H4zM7.5 7.5h.01M7.5 16.5h.01M11 7.5h6M11 16.5h6",
    database: "M12 9c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
    code: "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16",
    brush: "M20 4c-6 2-9.5 6-11 9l2 2c3-1.5 7-5 9-11zM8.5 14c-2.5 0-3 2-3 3.5S4.5 20 3.5 20c4 1 7.5 0 7.5-3.5",
    eye: "M2.5 12C5 7.5 8.3 5.5 12 5.5s7 2 9.5 6.5c-2.5 4.5-5.8 6.5-9.5 6.5S5 16.5 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    upload: "M12 16V4M7.5 8.5L12 4l4.5 4.5M4 15v5h16v-5",
    heart: "M12 20C6 15.5 3.5 12.5 3.5 9a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2c0 3.5-2.5 6.5-8.5 11z",
    hands: "M3 12l4-5 5 1.5L17 7l4 5-4 1M7 13l4.5 4.5c1 1 2.5-.3 1.7-1.5M13 16.5c1 .8 2.5-.4 1.7-1.7l2.3-1.8M3 12l4 5",
    flag: "M6 21V4M6 4.5c4-2 7 2 12 0v9c-5 2-8-2-12 0",
    filter: "M4 5h16l-6.5 8v6l-3-1.8V13z",
    refresh: "M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 20v-5h-5",
};

export function Icon({ name, className }: { name: keyof typeof PATHS; className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
            <path d={PATHS[name]} />
        </svg>
    );
}
