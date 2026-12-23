import type { ReactNode } from "react";

/** A phone, standing: its frame, its status line, and a screen. Everything in it is sized in em, so it stays sharp at any size. */
export function Phone({ children, tone }: { children: ReactNode; tone?: string }) {
    return (
        <div className="ph" data-tone={tone}>
            <div className="ph-screen">
                <div className="ph-status">
                    <span>9:41</span>
                    <i className="ph-island" />
                    <svg viewBox="0 0 34 10" fill="currentColor" aria-hidden>
                        <path d="M0 7h2v3H0zM3 5h2v5H3zM6 3h2v7H6zM9 1h2v9H9z" />
                        <rect x="17.500" y="1.500" width="14" height="7.500" rx="2" fill="none" stroke="currentColor" />
                        <rect x="19" y="3" width="9" height="4.500" rx="1" />
                    </svg>
                </div>
                {children}
                <i className="ph-home" />
            </div>
            <i className="ph-glass" />
        </div>
    );
}

export const Lines = ({ of }: { of: readonly number[] }) => (
    <span className="ph-lines">
        {of.map((w, i) => (
            <i key={i} style={{ width: `${w}%` }} />
        ))}
    </span>
);
