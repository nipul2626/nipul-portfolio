import { ABOUT_TEXT } from "@/config/about";
import { INTEREST_ICONS } from "./icons";

/** The three interests: thin-line icon and a two-line label, with 1 px separators (blueprint section 6). */
export function InterestRow() {
    return (
        <ul className="about-interests" data-panel-block="interests" aria-label="Interests">
            {ABOUT_TEXT.interests.map((item) => {
                const Icon = INTEREST_ICONS[item.id];
                return (
                    <li key={item.id} className="about-interest">
                        <span className="about-icon">
                            <Icon />
                        </span>
                        <span className="about-interest-label">
                            {item.lines[0]}
                            <br />
                            {item.lines[1]}
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}
