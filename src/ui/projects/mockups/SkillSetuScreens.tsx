import { Icon } from "../icons";
import { Lines, Phone } from "./Phone";

/** SkillSetu, redrawn from the layouts in its source: choosing a role and an interview, the student's home, an interview. No figures. */
const Brand = () => (
    <p className="ph-brand">
        Skill<b>Setu</b>
    </p>
);

export function SkillSetuChoose() {
    return (
        <Phone tone="skillsetu">
            <Brand />
            <h4>Target job role</h4>
            <div className="ph-chips">
                {["Software Developer", "Android Developer", "Web Developer", "Cyber Security", "DevOps Engineer", "AI Engineer"].map((r, i) => (
                    <span key={r} data-on={i === 1 || undefined}>
                        {r}
                    </span>
                ))}
            </div>
            <h4>Interview type</h4>
            <div className="ph-rows">
                {(["HR", "Technical", "Aptitude", "Mixed"] as const).map((t, i) => (
                    <span key={t} data-on={i === 1 || undefined}>
                        <Icon name={(["people", "code", "chart", "layers"] as const)[i]} />
                        {t}
                    </span>
                ))}
            </div>
        </Phone>
    );
}

export function SkillSetuHome() {
    return (
        <Phone tone="skillsetu">
            <Brand />
            <p className="ph-hello">
                Train smart. <b>Interview better.</b>
            </p>
            <div className="ph-call">
                <Icon name="spark" />
                <span>
                    <b>AI Mock Interview</b>
                    Ten questions for your role
                </span>
                <em>Start</em>
            </div>
            <h4>Placement readiness</h4>
            <div className="ph-ready">
                <svg viewBox="0 0 60 60" aria-hidden>
                    <circle cx="30" cy="30" r="24" />
                    <circle cx="30" cy="30" r="24" pathLength={100} strokeDasharray="66 100" />
                    <path d="M22 31l6 6 11-13" />
                </svg>
                <ul>
                    {[["Technical", 78], ["Communication", 58], ["Problem solving", 68], ["Confidence", 46]].map(([n, w]) => (
                        <li key={n}>
                            {n}
                            <i>
                                <i style={{ width: `${w}%` }} />
                            </i>
                        </li>
                    ))}
                </ul>
            </div>
            <h4>30-day training plan</h4>
            <div className="ph-weeks">
                {[1, 2, 3, 4].map((w) => (
                    <span key={w} data-on={w === 1 || undefined}>
                        Week {w}
                    </span>
                ))}
            </div>
            <nav className="ph-tabs">
                {(["Home", "Interview", "Plan", "Profile"] as const).map((t, i) => (
                    <span key={t} data-on={i === 0 || undefined}>
                        <Icon name={(["target", "chat", "route", "people"] as const)[i]} />
                        {t}
                    </span>
                ))}
            </nav>
        </Phone>
    );
}

export function SkillSetuInterview() {
    return (
        <Phone tone="skillsetu">
            <p className="ph-title">Technical Interview</p>
            <div className="ph-progress">
                <span>Question 3 of 10</span>
                <i>
                    <i style={{ width: "30%" }} />
                </i>
            </div>
            <div className="ph-orb">
                <i />
                <i />
                <Icon name="spark" />
            </div>
            <p className="ph-who">AI Interviewer</p>
            <p className="ph-question">How does a RecyclerView reuse its views, and why does that matter?</p>
            <div className="ph-answer">
                <span>Your answer, 50–150 words</span>
                <Lines of={[96, 88, 93, 52]} />
            </div>
            <p className="ph-button">Submit answer</p>
        </Phone>
    );
}
