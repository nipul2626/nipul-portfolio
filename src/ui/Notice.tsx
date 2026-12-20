"use client";

import { useEffect } from "react";
import { useExperience } from "@/state/experience";

const SHOW_MS = 4200;

/** One short message at a time (an unfinished chapter was chosen, the resume file is missing). It fades out by itself and can be closed. */
export function Notice() {
    const notice = useExperience((s) => s.notice);
    const dismiss = useExperience((s) => s.dismissNotice);

    useEffect(() => {
        if (!notice) return;
        const timer = window.setTimeout(dismiss, SHOW_MS);
        return () => window.clearTimeout(timer);
    }, [notice, dismiss]);

    return (
        <div className="notice-region" role="status" aria-live="polite">
            {notice && (
                <p key={notice.id} className="notice">
                    <span>{notice.text}</span>
                    <button type="button" aria-label="Dismiss message" onClick={dismiss}>
                        <i aria-hidden />
                    </button>
                </p>
            )}
        </div>
    );
}
