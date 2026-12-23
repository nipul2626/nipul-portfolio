import { contactPreview } from "@/config/contact";
import { useExperience } from "./experience";

/** Contact: the review preview (as projectsPreview.ts): with ?contactPreview=1, in development or review builds only, the page opens on Contact. */
export function openContactPreview(): boolean {
    if (!contactPreview()) return false;
    useExperience.setState({ from: "contact", to: "contact", introKind: "direct" });
    useExperience.getState().setIntro("done");
    return true;
}
