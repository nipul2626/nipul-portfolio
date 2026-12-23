import { aboutPreview, TRANSITION_SECONDS } from "./about";
import { ABOUT_TO_SKILLS } from "./aboutToSkills";
import { ARRIVAL_CAMERA } from "./arrival";
import { PROJECTS_TO_CONTACT } from "./projectsToContact";
import { SKILLS_TO_PROJECTS } from "./skillsToProjects";

export type ChapterId = "arrival" | "about" | "skills" | "projects" | "contact";

export interface Chapter {
  id: ChapterId;
  label: string;
  /** Nav underline style, taken from each chapter's reference. */
  accent: "light" | "ember";
  background: string;
  /** Every chapter uses the approved camera of Arrival. */
  camera: { position: [number, number, number]; target: [number, number, number]; fov: number };
}

export const CHAPTERS: Chapter[] = [
  { id: "arrival", label: "Arrival", accent: "light", background: "#030206",
    camera: ARRIVAL_CAMERA },
  // Phase 4: About shares Arrival's camera, so the director never moves it between the two (the transition happens in the layers).
  { id: "about", label: "About", accent: "ember", background: "#050206",
    camera: ARRIVAL_CAMERA },
  // Skills draws its world in the same design px, so it shares the camera too: the black hole can pass from About without a camera move.
  { id: "skills", label: "Skills", accent: "ember", background: "#040106",
    camera: ARRIVAL_CAMERA },
  // Projects draws its world in design px as well: nothing about the shared camera changes on the way there.
  { id: "projects", label: "Projects", accent: "ember", background: "#06020a",
    camera: ARRIVAL_CAMERA },
  // Contact is the same place as Projects, seen from farther back: the camera stays, and the picture moves (config/projectsToContact.ts).
  { id: "contact", label: "Contact", accent: "ember", background: "#020405",
    camera: ARRIVAL_CAMERA },
];

export const chapterById = Object.fromEntries(CHAPTERS.map((c) => [c.id, c])) as Record<ChapterId, Chapter>;

export const isChapterId = (value: string): value is ChapterId => value in chapterById;

/**
 * Chapters whose 3D world and interface are finished. Selecting any other chapter (nav, hash, buttons) keeps the visitor where they are
 * and shows a short notice instead of an empty scene. When a chapter is completed, add its id here (and register its scene in chapterScenes.ts).
 */
export const READY_CHAPTERS: readonly ChapterId[] = ["arrival", "about", "skills", "projects", "contact"];

export const isChapterReady = (id: ChapterId) => READY_CHAPTERS.includes(id) || (id === "about" && aboutPreview());

/** Phase 4: how long the director's transition between two chapters lasts, in seconds. */
export function transitionSeconds(from: ChapterId, to: ChapterId, reducedMotion: boolean): number {
  if (reducedMotion) return TRANSITION_SECONDS.reduced;
  if (from === "arrival" && to === "about") return TRANSITION_SECONDS.arrivalToAbout;
  if (from === "about" && to === "arrival") return TRANSITION_SECONDS.aboutToArrival;
  if (from === "about" && to === "skills") return ABOUT_TO_SKILLS.seconds;
  if (from === "skills" && to === "projects") return SKILLS_TO_PROJECTS.seconds;
  if (from === "projects" && to === "contact") return PROJECTS_TO_CONTACT.seconds;
  if (from === "contact" || to === "contact") return PROJECTS_TO_CONTACT.fade;
  if (from === "skills" || to === "skills") return ABOUT_TO_SKILLS.fade;
  if (from === "projects" || to === "projects") return SKILLS_TO_PROJECTS.fade;
  return TRANSITION_SECONDS.fallback;
}

/** Put your PDF at public/resume/Nipul-Rathod-Resume.pdf */
export const RESUME_PATH = "/resume/Nipul-Rathod-Resume.pdf";

/** Frame the references were composed for (width / height). */
export const DESIGN_ASPECT = 1376 / 768;
