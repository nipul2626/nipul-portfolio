"use client";

import { useEffect } from "react";
import { addAfterEffect, addEffect, useThree } from "@react-three/fiber";
import { useExperience } from "@/state/experience";
import { aboutPreview } from "@/config/about";
import { aboutTier } from "./quality";

/** The measurement overlay (4B-6): review and development builds only, with ?aboutPerf=1 next to ?aboutPreview=1. */
export function aboutPerf(): boolean {
    if (!aboutPreview()) return false;
    return new URLSearchParams(window.location.search).get("aboutPerf") === "1";
}

type Bucket = { gpu: number[]; cpu: number[] };

const SAMPLES = 600;

/** What the frame is drawing, for grouping the samples. */
function stateOf(): string {
    const { from, to } = useExperience.getState();
    if (document.querySelector(".about-scroll[data-collapse]")) return "collapse";
    if (from !== to) return `${from} to ${to}`;
    return `${to} at rest`;
}

function stats(v: number[]) {
    if (!v.length) return null;
    const s = [...v].sort((a, b) => a - b);
    const at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))];
    return { n: s.length, median: +at(0.5).toFixed(2), p95: +at(0.95).toFixed(2), max: +s[s.length - 1].toFixed(2) };
}

/**
 * Measures About on the visitor's own GPU (blueprint section 12: the GTX 1650 figures are targets until measured). Each frame's GPU time
 * comes from a WebGL2 timer query around the whole frame (EXT_disjoint_timer_query_webgl2); the CPU time is the frame's JavaScript,
 * from the start of R3F's frame to the end of its render. Samples are grouped by what was on screen (About at rest, each transition,
 * the collapse) and shown as median and 95th percentile in milliseconds. "Copy" puts the figures on the clipboard as JSON.
 * Nothing here runs for visitors.
 */
export function AboutPerf() {
    const gl = useThree((s) => s.gl);

    useEffect(() => {
        const ctx = gl.getContext() as WebGL2RenderingContext;
        const ext = ctx.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
        const buckets: Record<string, Bucket> = {};
        const pending: { q: WebGLQuery; key: string }[] = [];
        let active: WebGLQuery | null = null;
        let key = "";
        let t0 = 0;

        const panel = document.createElement("div");
        panel.setAttribute("data-about-perf", "");
        panel.style.cssText =
            "position:fixed;right:12px;top:64px;z-index:9999;max-width:430px;padding:10px 12px;font:11px/1.45 ui-monospace,monospace;" +
            "color:#f3e9dc;background:rgb(8 6 12 / 0.86);border:1px solid rgb(255 255 255 / 0.15);border-radius:6px;white-space:pre;pointer-events:auto";
        const text = document.createElement("div");
        const copy = document.createElement("button");
        copy.textContent = "Copy";
        copy.style.cssText = "margin-top:6px;font:inherit;color:inherit;background:none;border:1px solid currentColor;border-radius:4px;padding:2px 8px;cursor:pointer";
        panel.append(text, copy);
        document.body.append(panel);

        const report = () => {
            const q = useExperience.getState().quality;
            const out: Record<string, unknown> = {
                gpuTimer: !!ext,
                renderer: (() => {
                    const dbg = ctx.getExtension("WEBGL_debug_renderer_info");
                    return dbg ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "unknown";
                })(),
                size: `${ctx.drawingBufferWidth}x${ctx.drawingBufferHeight}`,
                pixelRatio: gl.getPixelRatio(),
                quality: q,
                aboutTier: aboutTier(q),
            };
            for (const [k, b] of Object.entries(buckets)) out[k] = { gpuMs: stats(b.gpu), cpuMs: stats(b.cpu) };
            return out;
        };
        copy.onclick = () => void navigator.clipboard?.writeText(JSON.stringify(report(), null, 1));
        const show = setInterval(() => {
            const r = report();
            const lines = [`About performance  ${r.size} @${r.pixelRatio}  tier ${r.aboutTier}`, String(r.renderer).slice(0, 60)];
            if (!ext) lines.push("GPU timer queries are not available in this browser: CPU times only.");
            for (const [k, b] of Object.entries(buckets)) {
                const g = stats(b.gpu);
                const c = stats(b.cpu);
                lines.push(`${k.padEnd(20)} gpu ${g ? `${g.median} / ${g.p95}` : "-"}  cpu ${c ? `${c.median} / ${c.p95}` : "-"}  (${b.cpu.length})`);
            }
            lines.push("median / 95th percentile, ms");
            text.textContent = lines.join("\n");
        }, 500);

        const bucket = (k: string) => (buckets[k] ??= { gpu: [], cpu: [] });
        const push = (arr: number[], v: number) => {
            arr.push(v);
            if (arr.length > SAMPLES) arr.shift();
        };

        const stopBefore = addEffect(() => {
            key = stateOf();
            t0 = performance.now();
            if (ext && !active) {
                active = ctx.createQuery();
                if (active) ctx.beginQuery(ext.TIME_ELAPSED_EXT, active);
            }
        });
        const stopAfter = addAfterEffect(() => {
            push(bucket(key).cpu, performance.now() - t0);
            if (ext && active) {
                ctx.endQuery(ext.TIME_ELAPSED_EXT);
                pending.push({ q: active, key });
                active = null;
            }
            if (!ext) return;
            const disjoint = ctx.getParameter(ext.GPU_DISJOINT_EXT);
            while (pending.length && ctx.getQueryParameter(pending[0].q, ctx.QUERY_RESULT_AVAILABLE)) {
                const p = pending.shift()!;
                if (!disjoint) push(bucket(p.key).gpu, ctx.getQueryParameter(p.q, ctx.QUERY_RESULT) / 1e6);
                ctx.deleteQuery(p.q);
            }
        });

        return () => {
            stopBefore();
            stopAfter();
            clearInterval(show);
            panel.remove();
            if (active && ext) ctx.endQuery(ext.TIME_ELAPSED_EXT);
            pending.forEach((p) => ctx.deleteQuery(p.q));
        };
    }, [gl]);

    return null;
}
