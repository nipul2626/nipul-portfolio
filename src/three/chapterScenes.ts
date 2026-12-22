import { lazy, type ComponentType } from "react";
import type { ChapterId } from "@/config/chapters";

/**
 * Each chapter's 3D world registers here. Adding a chapter never requires
 * editing another chapter.
 */
export const CHAPTER_SCENES: Partial<Record<ChapterId, ComponentType>> = {
    arrival: lazy(() => import("./scenes/arrival/ArrivalScene")),
    about: lazy(() => import("./scenes/about/AboutScene")),
};