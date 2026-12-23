import { Icon } from "../icons";
import { Phone } from "./Phone";

/**
 * CivicPulse, redrawn from its own pages in the dark theme: the public report, the coordinator's board with a match, the heatmap. The
 * entries are examples (the showcase says so); there are no totals.
 */
const Brand = () => (
    <p className="ph-brand">
        Civic<b>Pulse</b>
    </p>
);

export function CivicPulseReport() {
    return (
        <Phone tone="civicpulse">
            <Brand />
            <div className="ph-steps">
                {["Type", "Urgency", "Location", "Details"].map((s, i) => (
                    <span key={s} data-on={i === 0 || undefined}>
                        <i>{i + 1}</i>
                        {s}
                    </span>
                ))}
            </div>
            <p className="ph-ask">What do you need help with?</p>
            <div className="ph-tiles">
                {([["Food", "box"], ["Medical", "heart"], ["Shelter", "flag"], ["Water", "filter"], ["Education", "book"], ["Other", "chat"]] as const).map(([t, icon], i) => (
                    <span key={t} data-on={i === 3 || undefined}>
                        <Icon name={icon} />
                        {t}
                    </span>
                ))}
            </div>
            <p className="ph-button">Continue</p>
            <p className="ph-small">No login needed</p>
        </Phone>
    );
}

export function CivicPulseTasks() {
    return (
        <Phone tone="civicpulse">
            <Brand />
            <p className="ph-hello">
                Coordinator <b>Task Board</b>
            </p>
            <div className="ph-lanes">
                {["Unassigned", "Assigned", "In progress"].map((t, i) => (
                    <span key={t} data-on={i === 0 || undefined}>
                        {t}
                    </span>
                ))}
            </div>
            <div className="ph-task" data-level="urgent">
                <b>Water distribution drive</b>
                <span>
                    <Icon name="pin" />
                    Ward 4<em>Urgent</em>
                </span>
            </div>
            <div className="ph-match">
                <h4>
                    <Icon name="hands" />
                    Best match
                </h4>
                <ul>
                    {[["Skill", 92], ["Proximity", 80], ["Availability", 88], ["Reliability", 74]].map(([n, w]) => (
                        <li key={n}>
                            {n}
                            <i>
                                <i style={{ width: `${w}%` }} />
                            </i>
                        </li>
                    ))}
                </ul>
                <p className="ph-button">Assign volunteer</p>
            </div>
            <div className="ph-task" data-level="high">
                <b>Restock medical supplies</b>
                <span>
                    <Icon name="pin" />
                    Relief hub<em>High</em>
                </span>
            </div>
            <nav className="ph-tabs">
                {([["Dashboard", "layers"], ["Tasks", "check"], ["Heatmap", "pin"], ["Impact", "chart"]] as const).map(([t, icon], i) => (
                    <span key={t} data-on={i === 1 || undefined}>
                        <Icon name={icon} />
                        {t}
                    </span>
                ))}
            </nav>
        </Phone>
    );
}

const STREETS = "M-4 22L60 6l50 14M-4 62l44-18 40 10 36-22M-4 104l30-20 54 6 36-20M-4 140l48-26 40 8 32-14M14-4l12 60-12 50 10 60M50-4l-6 48 14 46-8 70M84-4l-6 60 10 40-6 60";
export function CivicPulseMap() {
    return (
        <Phone tone="civicpulse">
            <p className="ph-title">Crisis Heatmap</p>
            <div className="ph-lanes">
                {["All", "Food", "Medical", "Water"].map((t, i) => (
                    <span key={t} data-on={i === 0 || undefined}>
                        {t}
                    </span>
                ))}
            </div>
            <svg className="ph-map" viewBox="0 0 110 158" preserveAspectRatio="xMidYMid slice" aria-hidden>
                <defs>
                    <radialGradient id="civic-hot">
                        <stop offset="0" stopColor="#ff5533" />
                        <stop offset="0.25" stopColor="#ff8a2a" stopOpacity="0.75" />
                        <stop offset="0.6" stopColor="#5fd35a" stopOpacity="0.28" />
                        <stop offset="1" stopColor="#25d36c" stopOpacity="0" />
                    </radialGradient>
                </defs>
                <path d="M72-4c-4 40 26 60 14 100s10 50 8 66h20V-4z" fill="#0b2a33" />
                <path d={STREETS} fill="none" stroke="#2f6a4c" strokeWidth="1" />
                {([[36, 48, 26], [64, 82, 20], [26, 112, 17]] as const).map(([x, y, r]) => (
                    <circle key={x} cx={x} cy={y} r={r} fill="url(#civic-hot)" />
                ))}
                {([[36, 48], [64, 82], [26, 112], [50, 132], [78, 40]] as const).map(([x, y], i) => (
                    <circle key={i} cx={x} cy={y} r="2.6" fill={i < 3 ? "#fff" : "#a6ffc6"} stroke={i < 2 ? "#ff5533" : "#25d36c"} strokeWidth="1.4" />
                ))}
            </svg>
            <div className="ph-live">
                <i />
                Live activity
                <span>Task matched to a volunteer nearby</span>
            </div>
        </Phone>
    );
}
