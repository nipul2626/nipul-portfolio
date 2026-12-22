import { ABOUT_TEXT } from "@/config/about";
import { TrophyIcon } from "./icons";

/** The two highlight cards (blueprint section 6). */
export function HighlightCards() {
    return (
        <section className="about-highlights" data-panel-block="highlights" aria-labelledby="about-highlights-title">
            <h2 id="about-highlights-title" className="about-label about-label-rule">
                <TrophyIcon />
                {ABOUT_TEXT.highlightsLabel}
            </h2>
            <ul className="about-cards">
                {ABOUT_TEXT.highlights.map((card) => (
                    <li key={card.value} className="about-card">
                        <span className="about-card-value">{card.value}</span>
                        <span className="about-card-caption">{card.caption}</span>
                    </li>
                ))}
            </ul>
        </section>
    );
}
