import type { ChannelId } from "@/config/contact";

/** The marks of the ways to write, and the small drawings beside them: 24 x 24, in the colour of the text they stand with. */
export function ChannelIcon({ id }: { id: ChannelId }) {
    if (id === "email")
        return (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
                <rect x="2.5" y="5" width="19" height="14" rx="2" />
                <path d="M3 6.5l9 7 9-7M3 18l6.6-6.4M21 18l-6.6-6.4" />
            </svg>
        );
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable="false">
            {id === "linkedin" ? (
                <path d="M3.2 9h3.9v12H3.2zM5.15 3a2.25 2.25 0 1 1 0 4.5 2.25 2.25 0 0 1 0-4.5zM9.4 9h3.7v1.65h.05c.52-.95 1.78-1.95 3.66-1.95 3.9 0 4.62 2.5 4.62 5.75V21h-3.9v-5.8c0-1.4-.03-3.15-1.95-3.15-1.96 0-2.26 1.5-2.26 3.05V21H9.4z" />
            ) : (
                <path d="M12 1.8a10.2 10.2 0 0 0-3.22 19.88c.5.1.7-.22.7-.49v-1.9c-2.84.62-3.44-1.2-3.44-1.2-.46-1.18-1.13-1.5-1.13-1.5-.93-.63.07-.62.07-.62 1.03.07 1.57 1.05 1.57 1.05.9 1.57 2.4 1.11 2.98.85.1-.66.36-1.11.65-1.37-2.27-.26-4.65-1.13-4.65-5.04 0-1.12.4-2.03 1.05-2.74-.1-.26-.46-1.3.1-2.7 0 0 .86-.28 2.8 1.04a9.8 9.8 0 0 1 5.1 0c1.95-1.32 2.8-1.05 2.8-1.05.57 1.41.21 2.45.1 2.71.66.71 1.05 1.62 1.05 2.74 0 3.92-2.38 4.78-4.66 5.03.37.32.7.94.7 1.9v2.8c0 .27.18.6.7.49A10.2 10.2 0 0 0 12 1.8z" />
            )}
        </svg>
    );
}

export function AntennaIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
            <circle cx="12" cy="9" r="1.7" />
            <path d="M12 10.7V13M12 11l-4.4 10M12 11l4.4 10M9 17.6h6M8.3 12.6a5 5 0 0 1 0-7.2M15.7 12.6a5 5 0 0 0 0-7.2M5.6 15.2a8.8 8.8 0 0 1 0-12.4M18.4 15.2a8.8 8.8 0 0 0 0-12.4" />
        </svg>
    );
}

export function OutIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
            <path d="M10 5H4.5A1.5 1.5 0 0 0 3 6.5v13A1.5 1.5 0 0 0 4.5 21h13a1.5 1.5 0 0 0 1.5-1.5V14M14 3h7v7M21 3L10.5 13.5" />
        </svg>
    );
}
