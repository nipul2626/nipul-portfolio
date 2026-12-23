import { projectsPreview } from "@/config/projects";
import { useExperience } from "./experience";

/**
 * Projects: the review preview, as Skills has one (skillsPreview.ts). With ?projectsPreview=1 (development builds, or a build made with
 * NEXT_PUBLIC_ARRIVAL_REVIEW=1) the page opens directly on Projects, past the boot screen and the opening. Everything else works as on the
 * site. Without the switch, and in every normal production build, nothing changes.
 */
export function openProjectsPreview(): boolean {
    if (!projectsPreview()) return false;
    useExperience.setState({ from: "projects", to: "projects", introKind: "direct" });
    useExperience.getState().setIntro("done");
    return true;
}
