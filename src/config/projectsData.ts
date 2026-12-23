/**
 * Projects: the real projects, and nothing else. Which planet carries which project is decided in projectWorlds.ts, how its place looks in
 * projectStages.ts; a project added here and given a world there has its journey and its showcase without touching either machine.
 *
 * Only what is established stands here: from each project's own source code and documents, or from its author. What could not be verified
 * (team, events, figures) is left out, and what is only planned says so.
 */
export type IconName =
    | "calendar" | "phone" | "people" | "globe" | "target" | "layers" | "chat" | "chart" | "route" | "spark" | "shield" | "bolt" | "pin" | "clock" | "book" | "check" | "bell" | "box" | "server" | "database" | "code" | "brush" | "eye" | "upload" | "heart" | "hands" | "flag" | "filter" | "refresh";

export interface CaseCard {
    icon: IconName;
    title: string;
    text: string;
}

/** One tab of the case study: a lead, and what stands beside it. `flow` cards are steps, joined in their order. */
export interface CaseSection {
    heading: string;
    text: string;
    cards: readonly CaseCard[];
    kind?: "cards" | "flow" | "stack";
    /** A quiet line under it all, where something needs saying plainly. */
    note?: string;
}

export const CASE_TABS = [
    { id: "overview", label: "Overview" },
    { id: "problem", label: "Problem" },
    { id: "solution", label: "Solution" },
    { id: "features", label: "Key Features" },
    { id: "architecture", label: "Architecture" },
    { id: "stack", label: "Tech Stack" },
    { id: "challenges", label: "Challenges" },
    { id: "results", label: "Results" },
] as const;
export type CaseTab = (typeof CASE_TABS)[number]["id"];

export interface ProjectInfo {
    id: string;
    number: string;
    name: string;
    /** The name as it is drawn: its two parts, and the small figure that goes with it. */
    wordmark: { plain: string; accent: string; figure: "orbit" | "pulse" | "facets" };
    status: "built" | "planned";
    /** One line for lists and assistive technology. */
    about: string;
    subtitle: string;
    description: string;
    metadata: readonly { icon: IconName; value: string; label: string }[];
    demoUrl?: string;
    sourceUrl?: string;
    /** What its author did in it, once they have said so. */
    projectContribution?: string;
    technologyStack: readonly string[];
    features: readonly string[];
    /** The three screens on the platform (ui/projects/mockups), and what they are. */
    mockupAssets: { screens: string; note: string };
    caseStudySections: Record<CaseTab, CaseSection>;
}

export const PROJECTS = [
    {
        id: "skillsetu",
        number: "P01",
        name: "SkillSetu",
        wordmark: { plain: "Skill", accent: "Setu", figure: "orbit" },
        status: "built",
        about: "AI-driven placement support system",
        subtitle: "AI Driven Placement Support System",
        description: "An Android app that prepares students for campus placements: AI mock interviews for a chosen job role, feedback on every answer, and a training plan built from the result.",
        metadata: [
            { icon: "calendar", value: "2026", label: "Year" },
            { icon: "phone", value: "Android", label: "Platform" },
            { icon: "people", value: "Student, TPO", label: "Roles" },
        ],
        sourceUrl: "https://github.com/nipul2626/skillsetu",
        technologyStack: ["Java", "Android XML", "Retrofit", "Groq", "Gemini", "Spring Boot", "PostgreSQL", "JPA/Hibernate"],
        features: ["AI mock interviews", "Interview evaluation", "30-day training plan", "Readiness dashboard", "Placement officer dashboard"],
        mockupAssets: { screens: "skillsetu", note: "Screens redrawn from the app's own layouts" },
        caseStudySections: {
            overview: {
                heading: "Project Overview",
                text: "A student picks a target job role and an interview type, and answers ten questions written by an AI. SkillSetu scores the interview, comments on each answer and turns the weak spots into a four-week plan. Placement officers follow their students on a dashboard of their own.",
                cards: [
                    { icon: "people", title: "2 roles", text: "Student, and Training and Placement Officer (TPO)" },
                    { icon: "chat", title: "4 interview types", text: "HR, Technical, Aptitude and Mixed" },
                    { icon: "route", title: "30-day plan", text: "Four weeks of focus areas after each evaluation" },
                ],
            },
            problem: {
                heading: "The Problem",
                text: "Interview practice is hard to come by before the real thing. General question lists do not know which role a student is aiming for, and they cannot say what was wrong with an answer. A placement cell, in turn, has little to show who is ready and who needs help.",
                cards: [
                    { icon: "target", title: "Not role specific", text: "The same questions for a tester, a developer and a designer" },
                    { icon: "chat", title: "No feedback", text: "Practice without anyone to judge the answer" },
                    { icon: "eye", title: "No overview", text: "Officers cannot see readiness across a batch" },
                ],
            },
            solution: {
                heading: "The Solution",
                text: "Practice, evaluation and training in one loop. Every interview is generated for the chosen role and type; every evaluation leads to concrete next steps; and each new attempt shows whether they worked.",
                kind: "flow",
                cards: [
                    { icon: "target", title: "Choose", text: "Job role and interview type" },
                    { icon: "chat", title: "Practise", text: "Ten AI questions, with follow-ups" },
                    { icon: "check", title: "Evaluate", text: "Score and notes on each answer" },
                    { icon: "route", title: "Train", text: "A weekly plan for the gaps" },
                ],
            },
            features: {
                heading: "Key Features",
                text: "What the Android app does today, as found in its source code: practice for the student, and an overview for the placement cell.",
                cards: [
                    { icon: "chat", title: "AI mock interview", text: "Open and multiple-choice questions, written answers, a timer and AI follow-ups" },
                    { icon: "check", title: "Evaluation", text: "A score out of ten, a breakdown by question and prioritised next actions" },
                    { icon: "route", title: "Training plan", text: "Weekly focus areas, practice problems and resources" },
                    { icon: "chart", title: "Student dashboard", text: "Placement readiness, skills and recent activity" },
                    { icon: "filter", title: "TPO dashboard", text: "Students by branch, role and readiness, with trends" },
                    { icon: "target", title: "Eight job roles", text: "From Software Developer to UI/UX Designer and AI Engineer" },
                ],
            },
            architecture: {
                heading: "Architecture",
                text: "A native Android client talks to a REST backend for accounts, interviews and dashboards, and to language models for questions and evaluation. If one model does not answer, the next one does.",
                kind: "flow",
                cards: [
                    { icon: "phone", title: "Android client", text: "Java, XML layouts" },
                    { icon: "route", title: "REST client", text: "Retrofit, token header" },
                    { icon: "server", title: "Backend", text: "Spring Boot, JPA, PostgreSQL" },
                    { icon: "spark", title: "AI services", text: "Groq, then Gemini, then a local question bank" },
                ],
                note: "The public repository holds the Android client. The backend is not part of it.",
            },
            stack: {
                heading: "Tech Stack",
                text: "The client, the services it talks to and the models behind the interviews.",
                kind: "stack",
                cards: [
                    { icon: "phone", title: "App", text: "Java, Android XML, Material Components, Lottie" },
                    { icon: "route", title: "Network", text: "Retrofit, REST APIs" },
                    { icon: "spark", title: "AI", text: "Groq (Llama 3.1 8B Instant), Gemini" },
                    { icon: "database", title: "Backend design", text: "Spring Boot, Microservices, JPA/Hibernate, PostgreSQL" },
                ],
            },
            challenges: {
                heading: "Challenges",
                text: "Three things the code had to answer for.",
                cards: [
                    { icon: "refresh", title: "When a model fails", text: "Questions come from Groq first, Gemini second and a question bank on the device last, so an interview can always start" },
                    { icon: "check", title: "Judging open answers", text: "Written answers are evaluated one by one, and the result is reduced to a score and a short list of next actions" },
                    { icon: "people", title: "Two audiences", text: "Students and placement officers have separate sign-in, navigation and dashboards in one app" },
                ],
            },
            results: {
                heading: "Results",
                text: "The Android client covers the whole loop: sign-up, interview, evaluation, plan and dashboards for both roles. Usage has not been measured, so there are no figures here.",
                cards: [
                    { icon: "check", title: "In the app", text: "Interviews, evaluation, training plan, student and TPO dashboards" },
                    { icon: "clock", title: "Marked as coming", text: "Voice interviews and emotion analysis are labelled \"Coming Soon\"" },
                    { icon: "flag", title: "Planned", text: "Multilingual interviews and a chat interface" },
                ],
            },
        },
    },
    {
        id: "civicpulse",
        number: "P02",
        name: "CivicPulse",
        wordmark: { plain: "Civic", accent: "Pulse", figure: "pulse" },
        status: "built",
        about: "AI-powered community resource coordination platform for NGOs",
        subtitle: "AI-Powered NGO Resource Coordination",
        description: "Turns scattered reports of need into verified, prioritised tasks, matches them with the right volunteers, and follows each one until help has arrived.",
        metadata: [
            { icon: "calendar", value: "2026", label: "Year" },
            { icon: "globe", value: "Web", label: "Platform" },
            { icon: "people", value: "3", label: "User roles" },
        ],
        demoUrl: "https://civicpulse.vercel.app",
        sourceUrl: "https://github.com/nipul2626/civicpulse",
        technologyStack: ["React", "Vite", "Tailwind CSS", "Node.js", "Express", "Firebase", "Redis", "Groq", "Gemini"],
        features: ["Public need reports", "AI triage", "Volunteer matching", "Task tracking", "Impact reporting"],
        mockupAssets: { screens: "civicpulse", note: "Screens redrawn from the app; the entries are examples" },
        caseStudySections: {
            overview: {
                heading: "Project Overview",
                text: "CivicPulse coordinates community help from the first report to the finished task. Needs arrive from the public and from field workers, AI sorts them by urgency, a matching engine finds suitable volunteers, and coordinators follow the work live.",
                cards: [
                    { icon: "people", title: "3 roles", text: "Coordinator, volunteer and community member" },
                    { icon: "spark", title: "AI triage", text: "Category, language and urgency for every report" },
                    { icon: "hands", title: "Matching", text: "Six factors decide who is asked first" },
                    { icon: "bolt", title: "Live updates", text: "Boards and map follow events as they happen" },
                ],
            },
            problem: {
                heading: "The Problem",
                text: "NGOs collect needs on paper surveys, in WhatsApp groups and in field notes. The information is fragmented: the same need is reported twice, the urgent one waits behind the loud one, and nobody sees which volunteer is free, close and able to help.",
                cards: [
                    { icon: "layers", title: "Fragmented data", text: "Paper, chats and notes that never meet" },
                    { icon: "clock", title: "Lost urgency", text: "No shared way to say what comes first" },
                    { icon: "people", title: "Slow matching", text: "Volunteers found by phone call and memory" },
                ],
            },
            solution: {
                heading: "The Solution",
                text: "One continuous workflow, from what the community says to what the organisation learns.",
                kind: "flow",
                cards: [
                    { icon: "upload", title: "Collect", text: "Public and field reports" },
                    { icon: "spark", title: "Analyze", text: "AI reads and sorts" },
                    { icon: "flag", title: "Prioritize", text: "An urgency score" },
                    { icon: "hands", title: "Match", text: "Skill, distance, time" },
                    { icon: "route", title: "Deploy", text: "Assign and remind" },
                    { icon: "pin", title: "Track", text: "Live task status" },
                    { icon: "chart", title: "Report", text: "Impact dashboards" },
                    { icon: "refresh", title: "Improve", text: "Feedback to the rules" },
                ],
            },
            features: {
                heading: "Key Features",
                text: "The parts of the platform, for the people who ask, the people who help and the people who organise.",
                cards: [
                    { icon: "upload", title: "Report a need", text: "A four-step public form that needs no account" },
                    { icon: "spark", title: "AI triage", text: "Language detection, category, urgency and duplicates" },
                    { icon: "hands", title: "Volunteer matching", text: "Skill, proximity, availability, reliability, workload, history" },
                    { icon: "layers", title: "Task board", text: "From unassigned to verified, with reminders" },
                    { icon: "pin", title: "Crisis heatmap", text: "Needs by category, status and urgency on a live map" },
                    { icon: "heart", title: "Volunteer care", text: "Workload limits and signs of burnout" },
                ],
            },
            architecture: {
                heading: "Architecture",
                text: "A React client and an Express API. Reports pass through layered AI routing: rules first, then a cache of similar reports, then language models, and rules again if no model answers.",
                kind: "flow",
                cards: [
                    { icon: "globe", title: "Web client", text: "React, offline ready" },
                    { icon: "server", title: "API", text: "Node.js, Express" },
                    { icon: "spark", title: "AI routing", text: "Rules, cache, Groq, Gemini" },
                    { icon: "layers", title: "Queues", text: "Redis priorities, jobs" },
                    { icon: "database", title: "Firebase", text: "Firestore, Auth, FCM" },
                    { icon: "bell", title: "Outreach", text: "SSE, SMS, WhatsApp" },
                ],
            },
            stack: {
                heading: "Tech Stack",
                text: "Client, server, intelligence and the services that carry messages.",
                kind: "stack",
                cards: [
                    { icon: "globe", title: "Frontend", text: "React, Vite, Tailwind CSS, Framer Motion, Leaflet, OpenStreetMap, Zustand, React Query" },
                    { icon: "server", title: "Backend", text: "Node.js, Express, Redis, Firebase Firestore, Auth, Storage, FCM, Cloud Tasks" },
                    { icon: "spark", title: "AI", text: "Groq LLaMA 3 70B, Gemini 1.5 Flash; Ollama with Mistral planned" },
                    { icon: "bell", title: "Realtime and ops", text: "SSE, Twilio SMS and WhatsApp, Sentry, Pino" },
                ],
            },
            challenges: {
                heading: "Challenges",
                text: "What makes coordination hard, and how the design answers it.",
                cards: [
                    { icon: "layers", title: "The same need, twice", text: "Reports of one category within 500 m and 24 hours are joined" },
                    { icon: "flag", title: "Fair urgency", text: "Severity, people affected, time and vulnerability weigh into one score that can be explained" },
                    { icon: "refresh", title: "AI that may be away", text: "Rules stand before and behind the models, so triage never stops" },
                    { icon: "shield", title: "Privacy", text: "Donors see locations only roughly" },
                ],
            },
            results: {
                heading: "Results",
                text: "The client and the API are both in the public repository, with a live deployment linked in its README. No field figures are claimed: the numbers in the demo are sample data.",
                cards: [
                    { icon: "check", title: "In the repository", text: "Public reports, triage, matching, task board, heatmap and dashboards" },
                    { icon: "globe", title: "Online", text: "Frontend on Vercel, backend on Render" },
                    { icon: "flag", title: "Next", text: "An own model through Ollama, as the README sets out" },
                ],
            },
        },
    },
    {
        id: "ai-portfolio-generator",
        number: "P03",
        name: "AI Portfolio Generator",
        wordmark: { plain: "AI Portfolio ", accent: "Generator", figure: "facets" },
        status: "planned",
        about: "Planned: an AI-powered portfolio generation platform",
        subtitle: "From Raw Career Data to a Finished Portfolio",
        description: "An intelligent platform that will help developers and professionals create personalized, polished portfolios using AI. It is planned; nothing here is built yet.",
        metadata: [
            { icon: "flag", value: "Planned", label: "Status" },
            { icon: "globe", value: "Web", label: "Platform" },
            { icon: "people", value: "Developers", label: "And professionals" },
        ],
        technologyStack: ["Next.js", "React", "TypeScript", "Microservices", "PostgreSQL", "Redis", "AI/LLM"],
        features: ["Structured profile", "AI-written content", "Multiple templates", "Preview and customise", "Publishing"],
        mockupAssets: { screens: "ai-portfolio-generator", note: "Concept mockups of a planned product" },
        caseStudySections: {
            overview: {
                heading: "Project Overview",
                text: "A person brings what they have: education, skills, projects, achievements. The platform is meant to structure it, let AI turn it into clear descriptions, and set it in a professionally designed template that can still be changed in every part.",
                cards: [
                    { icon: "flag", title: "Planned", text: "A concept. There is no release, demo or repository" },
                    { icon: "spark", title: "AI writing", text: "Raw notes become polished project stories" },
                    { icon: "layers", title: "Many templates", text: "One profile, several finished looks" },
                ],
            },
            problem: {
                heading: "The Problem",
                text: "A good portfolio asks for three crafts at once: writing about oneself, designing a page and building it. Many people with solid work have the facts scattered over a résumé, repositories and notes, and never get to a site that shows them well.",
                cards: [
                    { icon: "book", title: "Hard to write", text: "Describing one's own work clearly takes practice" },
                    { icon: "brush", title: "Hard to design", text: "Layout and hierarchy are a craft of their own" },
                    { icon: "refresh", title: "Hard to keep", text: "Every new project means doing it again" },
                ],
            },
            solution: {
                heading: "The Planned Solution",
                text: "Content and appearance stay apart, so one structured profile can fill any template and be edited at any time.",
                kind: "flow",
                cards: [
                    { icon: "upload", title: "Provide", text: "Education, skills, projects" },
                    { icon: "layers", title: "Structure", text: "One clean profile" },
                    { icon: "spark", title: "Generate", text: "Descriptions by AI" },
                    { icon: "brush", title: "Choose", text: "A designed template" },
                    { icon: "eye", title: "Preview", text: "Adjust every section" },
                    { icon: "globe", title: "Publish", text: "Through the platform" },
                ],
            },
            features: {
                heading: "Planned Features",
                text: "What the first version is meant to offer.",
                cards: [
                    { icon: "layers", title: "Structured profile", text: "All professional information in one place" },
                    { icon: "spark", title: "AI presentations", text: "Descriptions written from the raw facts" },
                    { icon: "brush", title: "Reusable templates", text: "Several designs for the same content" },
                    { icon: "eye", title: "Live preview", text: "The result beside the editor" },
                    { icon: "box", title: "Personal layout", text: "Sections, content and appearance can be changed" },
                    { icon: "globe", title: "Publishing", text: "Deployment through the platform, later on" },
                ],
            },
            architecture: {
                heading: "Planned Architecture",
                text: "A web client in front of small services with one duty each, so that writing, templates and publishing can grow separately.",
                kind: "flow",
                cards: [
                    { icon: "globe", title: "Web client", text: "Next.js, React" },
                    { icon: "book", title: "Profile service", text: "PostgreSQL" },
                    { icon: "spark", title: "Writing service", text: "LLM, Redis cache" },
                    { icon: "brush", title: "Template service", text: "Reusable designs" },
                    { icon: "upload", title: "Publishing", text: "A later step" },
                ],
                note: "A design on paper. It may change once building starts.",
            },
            stack: {
                heading: "Planned Tech Stack",
                text: "The technologies the project is planned with.",
                kind: "stack",
                cards: [
                    { icon: "globe", title: "Frontend", text: "Next.js, React, TypeScript" },
                    { icon: "server", title: "Services", text: "Microservices, TypeScript" },
                    { icon: "database", title: "Data", text: "PostgreSQL, Redis" },
                    { icon: "spark", title: "AI", text: "AI/LLM Integration" },
                ],
            },
            challenges: {
                heading: "Expected Challenges",
                text: "Questions the design has to answer before the first release.",
                cards: [
                    { icon: "shield", title: "True to the facts", text: "AI may polish wording, but must not invent experience" },
                    { icon: "brush", title: "One content, many looks", text: "Templates have to hold long and short profiles alike" },
                    { icon: "eye", title: "Freedom without breakage", text: "Personal changes should never spoil the layout" },
                ],
            },
            results: {
                heading: "Results",
                text: "None yet. The project is planned, and results will stand here once there are some.",
                cards: [
                    { icon: "check", title: "Defined", text: "The idea, the workflow and the intended stack" },
                    { icon: "brush", title: "Shown here", text: "Concept screens for the intended experience" },
                    { icon: "flag", title: "Still to come", text: "Everything a user could try" },
                ],
            },
        },
    },
] as const satisfies readonly ProjectInfo[];

export type ProjectId = (typeof PROJECTS)[number]["id"];

export const projectById = Object.fromEntries((PROJECTS as readonly ProjectInfo[]).map((p) => [p.id, p])) as Record<ProjectId, ProjectInfo>;
