"use client";

import * as THREE from "three";

/**
 * About's own LoadingManager. Every About file loads through it, so About never reaches `DefaultLoadingManager`, which the boot screen's
 * progress measures (state/loadProgress.ts): the boot screen counts only Arrival's files, exactly as before.
 */
export const aboutLoading = new THREE.LoadingManager();

/** Pass as useLoader's third argument: the loader then reports to About's manager instead of the default one. */
export function viaAboutManager(loader: THREE.Loader) {
    loader.manager = aboutLoading;
}

/** Fetch About's files while the browser is idle (after the opening), so they are cached when the visitor first goes to About. */
export function prefetchAbout(urls: readonly string[]) {
    if (typeof window === "undefined" || urls.length === 0) return () => {};
    const run = () => {
        for (const url of urls) {
            const link = document.createElement("link");
            link.rel = "prefetch";
            link.href = url;
            link.dataset.aboutPrefetch = "";
            document.head.appendChild(link);
        }
    };
    if ("requestIdleCallback" in window) {
        const handle = window.requestIdleCallback(run);
        return () => window.cancelIdleCallback(handle);
    }
    const handle = setTimeout(run, 1500);
    return () => clearTimeout(handle);
}
