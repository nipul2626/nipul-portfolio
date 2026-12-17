"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { CHAPTERS, RESUME_PATH, type ChapterId } from "@/config/chapters";
import { useExperience } from "@/state/experience";

function ResumeLink({ available }: { available: boolean }) {
  return available ? (
    <a className="resume" href={RESUME_PATH} download>Download Resume</a>
  ) : (
    <a className="resume" aria-disabled="true" title="Resume file has not been added yet">Download Resume</a>
  );
}

export function TopNav({ hasResume }: { hasResume: boolean }) {
  const active = useExperience((s) => s.to);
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
    history.replaceState(null, "", `#${id}`);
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
