/**
 * Review aids: query-string switches for capturing and comparing frames (frozen clock, effects off, effect scale...).
 * They exist only in development builds, or in a production build made with NEXT_PUBLIC_ARRIVAL_REVIEW=1. Normal visitors never get them.
 */
export function reviewParams(): URLSearchParams | null {
    if (typeof window === "undefined") return null;
    if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_ARRIVAL_REVIEW === "1") return new URLSearchParams(window.location.search);
    return null;
}
