import { ABOUT_TEXT } from "@/config/about";
import { BuildingIcon, CapIcon, PinIcon } from "./icons";

/** Education as an ordered list on a glowing timeline (blueprint section 6). */
export function EducationTimeline() {
    return (
        <section className="about-education" data-panel-block="education" aria-labelledby="about-education-title">
            <h2 id="about-education-title" className="about-label about-label-rule">
                <CapIcon />
                {ABOUT_TEXT.educationLabel}
            </h2>
            <ol className="about-timeline">
                {ABOUT_TEXT.education.map((entry) => (
                    <li key={entry.school} className="about-entry">
                        <span className="about-node" aria-hidden />
                        <span className="about-entry-icon">
                            <BuildingIcon />
                        </span>
                        <div className="about-entry-text">
                            <p className="about-school">{entry.school}</p>
                            <p className="about-course">{entry.course}</p>
                            <p className="about-meta">
                                <span className="about-status" data-state={entry.state}>
                                    {entry.state === "pursuing" && <i aria-hidden />}
                                    {entry.status}
                                </span>
                                <span className="about-place">
                                    <PinIcon />
                                    {entry.place}
                                </span>
                            </p>
                        </div>
                    </li>
                ))}
            </ol>
        </section>
    );
}
