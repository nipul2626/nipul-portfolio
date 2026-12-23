import { Icon } from "../icons";
import { Lines, Phone } from "./Phone";

/** AI Portfolio Generator is planned, not built: these are concepts of the intended experience, and every one of them says so. */
const Concept = ({ title }: { title: string }) => (
    <p className="ph-title">
        {title}
        <em className="ph-concept">Concept</em>
    </p>
);

export function PortfolioProfile() {
    return (
        <Phone tone="portfolio">
            <Concept title="Your profile" />
            <div className="ph-fields">
                {([["Education", "book", [82, 46]], ["Skills", "code", null], ["Projects", "layers", [90, 74]], ["Achievements", "flag", [68]]] as const).map(([t, icon, lines]) => (
                    <div key={t}>
                        <b>
                            <Icon name={icon} />
                            {t}
                        </b>
                        {lines ? (
                            <Lines of={lines} />
                        ) : (
                            <span className="ph-dots">
                                {[3.2, 4.4, 2.6, 3.8, 3].map((w, i) => (
                                    <i key={i} style={{ width: `${w}em` }} />
                                ))}
                            </span>
                        )}
                    </div>
                ))}
            </div>
            <p className="ph-button">
                <Icon name="spark" />
                Write with AI
            </p>
        </Phone>
    );
}

export function PortfolioPreview() {
    return (
        <Phone tone="portfolio">
            <Concept title="Preview" />
            <div className="ph-site">
                <div className="ph-hero">
                    <i className="ph-face" />
                    <b>Your Name</b>
                    <span>Your story, told clearly</span>
                </div>
                <h4>Selected work</h4>
                <div className="ph-works">
                    <i />
                    <i />
                </div>
                <h4>About</h4>
                <Lines of={[96, 90, 58]} />
            </div>
            <div className="ph-assist">
                <Icon name="spark" />
                <span>
                    <b>AI suggestion</b>
                    Lead with what the project changed
                </span>
            </div>
            <nav className="ph-tabs">
                {([["Content", "book"], ["Design", "brush"], ["Preview", "eye"], ["Publish", "globe"]] as const).map(([t, icon], i) => (
                    <span key={t} data-on={i === 2 || undefined}>
                        <Icon name={icon} />
                        {t}
                    </span>
                ))}
            </nav>
        </Phone>
    );
}

export function PortfolioTemplates() {
    return (
        <Phone tone="portfolio">
            <Concept title="Templates" />
            <div className="ph-templates">
                {["Orbit", "Grid", "Story", "Studio"].map((t, i) => (
                    <span key={t} data-on={i === 1 || undefined} data-look={i}>
                        <i>
                            <i />
                            <i />
                            <i />
                        </i>
                        {t}
                    </span>
                ))}
            </div>
            <h4>Accent</h4>
            <div className="ph-swatches">
                {["#6f8dff", "#b45cff", "#38c8f0", "#ff9a5c", "#e9ecff"].map((c, i) => (
                    <i key={c} style={{ background: c }} data-on={i === 0 || undefined} />
                ))}
            </div>
            <p className="ph-button">Use template</p>
        </Phone>
    );
}
