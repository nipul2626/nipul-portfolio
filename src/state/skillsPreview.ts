import { skillsPreview } from "@/config/skills";
import { useExperience } from "./experience";

/**
 * Skills: the review preview. With ?skillsPreview=1 (development builds, or a build made with NEXT_PUBLIC_ARRIVAL_REVIEW=1) the page opens
 * directly on Skills, past the boot screen and the opening, so the chapter can be reviewed on its own. Everything else works as on the
 * site: the nav goes to Arrival and About and back (as plain cuts, there is no Skills transition yet), Projects and Contact keep their
 * notice. Skills is not in READY_CHAPTERS, so without the switch, and in every normal production build, nothing changes.
 */
export function openSkillsPreview(): boolean {
    if (!skillsPreview()) return false;
    useExperience.setState({ from: "skills", to: "skills", introKind: "direct" });
    useExperience.getState().setIntro("done");
    return true;
}
