"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { CHANNELS, CONTACT_TEXT } from "@/config/contact";
import { contactDom, useContact } from "@/state/contact";
import { projectsLayout } from "@/three/scenes/projects/layout";
import { spot } from "@/ui/projects/quiet";
import { AntennaIcon, ChannelIcon, OutIcon } from "./icons";

/**
 * The Contact chapter's words, over the canvas: the invitation, the three ways to write (plain links; there is no form), and the foot of the
 * page. Sizes follow --s, one design px of the picture's composition (three/scenes/projects/layout.ts, which Contact shares).
 */
export function ContactInterface({ leaving }: { leaving: boolean }) {
    const root = useRef<HTMLDivElement>(null);
    const entered = useContact((s) => s.entered);
    const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
    const layout = projectsLayout(size.w, size.h);

    useEffect(() => {
        const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);

    // Where the picture gives way a little, so that the words can be read.
    useLayoutEffect(() => {
        const el = root.current;
        if (!el) return;
        const run = () => {
            contactDom.quiet = [...spot(el.querySelector(".contact-intro"), 0.62), ...spot(el.querySelector(".contact-channels"), 0.66), ...spot(el.querySelector(".contact-foot"), 0.55)];
        };
        run();
        const watch = new ResizeObserver(run);
        for (const node of el.children) watch.observe(node);
        return () => {
            watch.disconnect();
            contactDom.quiet = [];
        };
    }, [size]);

    return (
        <div
            ref={root}
            className="contact"
            style={{ "--s": `${layout.s}px` } as CSSProperties}
            data-mode={layout.mode}
            data-chapter-scroll
            data-entered={entered ? "" : undefined}
            inert={leaving}
            aria-hidden={leaving || undefined}
        >
            <header className="contact-intro">
                <p className="contact-index">
                    <span>{CONTACT_TEXT.index}</span>
                    <b aria-hidden>—</b>
                    <span>{CONTACT_TEXT.heading}</span>
                    <i aria-hidden />
                </p>
                <h1>
                    {CONTACT_TEXT.lines.map((line) => (
                        <span key={line}>{line} </span>
                    ))}
                    <span className="contact-last">{CONTACT_TEXT.last}</span>
                </h1>
                <p className="contact-lede">{CONTACT_TEXT.lede}</p>
            </header>
            <section className="contact-channels" aria-labelledby="contact-channels">
                <h2 id="contact-channels">
                    <AntennaIcon />
                    <span>{CONTACT_TEXT.channels}</span>
                    <i aria-hidden />
                </h2>
                <ul>
                    {CHANNELS.map(({ id, name, address, href }) => {
                        const web = href.startsWith("http");
                        return (
                            <li key={id}>
                                <a href={href} {...(web ? { target: "_blank", rel: "noopener noreferrer" } : null)} aria-label={`${name}: ${address}${web ? " (opens in a new tab)" : ""}`}>
                                    <span className="contact-tile">
                                        <ChannelIcon id={id} />
                                    </span>
                                    <i aria-hidden />
                                    <span className="contact-who">
                                        <b>{name}</b>
                                        <span>{address}</span>
                                    </span>
                                    <span className="contact-out">
                                        <OutIcon />
                                    </span>
                                </a>
                            </li>
                        );
                    })}
                </ul>
            </section>
            <footer className="contact-foot">
                <span className="contact-mark" aria-hidden>
                    <i />
                    <i />
                    <i />
                    NR
                </span>
                <i aria-hidden />
                <small>{CONTACT_TEXT.copyright}</small>
            </footer>
        </div>
    );
}
