/**
 * Phase 4C perf: About's session-level cache of prepared data (geometry built from fixed seeds and files). Each slot holds one value for
 * one key (the About tier, plus the identity of the files it was built from). The preparation (AboutPrepare.tsx) fills the slots ahead of
 * the transition; About's components read the same slots, so on the transition, and on every later visit, nothing is built again.
 *
 * A slot asked for with another key (the tier changed) builds the new value and frees the old one shortly after, once the components
 * that used it have moved to the new one. The components never dispose a cached value themselves.
 */
type Slot = { key: string; value: unknown; dispose: (value: unknown) => void };

const slots = new Map<string, Slot>();
/** How long a replaced value is kept (ms): long enough for every component to have re-rendered with its replacement. */
const RELEASE_AFTER = 2000;

export function prepared<T>(slot: string, key: string, build: () => T, dispose: (value: T) => void): T {
    const held = slots.get(slot);
    if (held && held.key === key) return held.value as T;
    const value = build();
    slots.set(slot, { key, value, dispose: dispose as (value: unknown) => void });
    if (held) setTimeout(() => held.dispose(held.value), RELEASE_AFTER);
    return value;
}

/** Whether a slot already holds the value for `key` (the preparation skips it then). */
export function isPrepared(slot: string, key: string): boolean {
    return slots.get(slot)?.key === key;
}

/** Frees every cached value (the 3D view is going away). */
export function releasePrepared() {
    for (const s of slots.values()) s.dispose(s.value);
    slots.clear();
}
