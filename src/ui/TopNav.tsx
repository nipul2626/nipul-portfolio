"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { CHAPTERS, RESUME_PATH, isChapterReady, type ChapterId } from "@/config/chapters";
import { useContact } from "@/state/contact";
import { useExperience } from "@/state/experience";

export const RESUME_MISSING = "The resume file has not been added to the site yet.";

function ResumeLink({ available }: { available: boolean }) {
  const announce = useExperience((s) => s.announce);
  return available ? (
      <a className="resume" href={RESUME_PATH} download>Download Resume</a>
  ) : (
      <a
          className="resume"
          role="link"
          aria-disabled="true"
          title="Resume file has not been added yet"
          tabIndex={0}
          onClick={(event) => {
            event.preventDefault();
            announce(RESUME_MISSING);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") announce(RESUME_MISSING);
          }}
      >
        Download Resume
      </a>
  );
}

export function TopNav({ hasResume }: { hasResume: boolean }) {
  // On the way from Projects to Contact the menu fades out as Projects' and comes back as Contact's.
  const arrived = useContact((s) => s.entered);
  const active = useExperience((s) => (s.from === "projects" && s.to === "contact" && !arrived ? s.from : s.to));
  const goTo = useExperience((s) => s.goTo);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const select = (id: ChapterId) => (event: MouseEvent) => {
    event.preventDefault();
    // Mouse clicks should not leave a focus ring; keyboard users keep theirs.
    if (event.detail > 0) (event.currentTarget as HTMLElement).blur();
    // The address only follows chapters that exist; an unfinished one just shows a notice and the visitor stays put.
    if (isChapterReady(id)) history.replaceState(null, "", `#${id}`);
    goTo(id);
    setOpen(false);
  };

  const links = CHAPTERS.map((c) => (
      <a
          key={c.id}
          href={`#${c.id}`}
          className="nav-link"
          data-accent={c.accent}
          aria-current={c.id === active ? "page" : undefined}
          onClick={select(c.id)}
      >
        {c.label}
      </a>
  ));

  return (
      <header className="nav">
        <a href="#arrival" className="logo" aria-label="Nipul Rathod, home" onClick={select("arrival")}>
          <i /><i /><i />NR
        </a>
        <nav className="nav-links" aria-label="Chapters">{links}</nav>
        <div className="nav-end">
          <span className="divider" aria-hidden />
          <ResumeLink available={hasResume} />
        </div>
        <button type="button" className="menu-button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "CLOSE" : "MENU"}
        </button>
        {open && (
            <nav className="menu" aria-label="Chapters">
              {links}
              <ResumeLink available={hasResume} />
            </nav>
        )}
      </header>
  );
}
