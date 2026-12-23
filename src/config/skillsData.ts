import type { IconId } from "./skillsIcons";

/**
 * Skills: the technology inventory. Everything the chapter says about a technology is here, and nowhere else: the bodies in orbit, the
 * category labels and the information panel are all built from these records.
 *
 * Rules for editing (from the brief):
 *  - The names are exact. No proficiency figures, years or rankings.
 *  - `used` lists real use only: things stated about SkillSetu, FocusFlow, CivicPulse, this portfolio, or the general backend and AI work.
 *    The panel then says "How I've used it".
 *  - A technology without an established example has `fits` instead: what the technology is generally for. The panel then says "Where it
 *    fits", so nothing reads as a claim about a project.
 */
export type CategoryId = "languages" | "frontend" | "backend" | "databases" | "mobile" | "ai" | "graphics" | "tools" | "integrations";
export type ProjectId = "skillsetu" | "focusflow" | "civicpulse" | "portfolio";

export interface Category {
    id: CategoryId;
    label: string;
    /** The outer orbit its technologies rest on (0: the inner of the two, 1: the outer). */
    lane: 0 | 1;
}

export const CATEGORIES: readonly Category[] = [
    { id: "languages", label: "Languages", lane: 0 },
    { id: "frontend", label: "Frontend", lane: 0 },
    { id: "backend", label: "Backend", lane: 0 },
    { id: "databases", label: "Databases", lane: 0 },
    { id: "mobile", label: "Mobile", lane: 1 },
    { id: "ai", label: "AI & Intelligence", lane: 1 },
    { id: "graphics", label: "3D & Graphics", lane: 1 },
    { id: "tools", label: "Tools & Platforms", lane: 1 },
    { id: "integrations", label: "Integrations", lane: 1 },
];

export const PROJECTS: Record<ProjectId, { name: string; about: string }> = {
    skillsetu: { name: "SkillSetu", about: "AI-driven placement support Android application" },
    focusflow: { name: "FocusFlow", about: "Pomodoro and AI task manager" },
    civicpulse: { name: "CivicPulse", about: "Civic reporting and mapping platform" },
    portfolio: { name: "This portfolio", about: "The site you are exploring" },
};

export interface Technology {
    id: string;
    /** The exact name. */
    name: string;
    /** The name as set on its body, one entry per line. */
    lines: readonly string[];
    category: CategoryId;
    icon: IconId;
    description: string;
    used?: readonly string[];
    fits?: readonly string[];
    projects?: readonly ProjectId[];
}

export const TECHNOLOGIES: readonly Technology[] = [
    // Languages
    {
        id: "java", name: "Java", lines: ["Java"], category: "languages", icon: "java",
        description: "Object-oriented language for backend services and Android applications.",
        used: ["Backend applications with Spring Boot", "Android development with XML layouts"],
        projects: ["skillsetu"],
    },
    {
        id: "python", name: "Python", lines: ["Python"], category: "languages", icon: "python",
        description: "General-purpose language known for readable code and a broad library ecosystem.",
        fits: ["Scripting and automation", "Data processing", "AI and machine learning tooling"],
    },
    {
        id: "javascript", name: "JavaScript", lines: ["JavaScript"], category: "languages", icon: "javascript",
        description: "The language of the web, running in the browser and on the server with Node.js.",
        fits: ["Interactive web interfaces", "Server-side code on Node.js"],
    },
    {
        id: "typescript", name: "TypeScript", lines: ["TypeScript"], category: "languages", icon: "typescript",
        description: "JavaScript with static types, so errors surface while the code is being written.",
        used: ["Interface, scenes and state of this portfolio", "Typed configuration and data"],
        projects: ["portfolio"],
    },
    // Frontend
    {
        id: "react", name: "React.js", lines: ["React.js"], category: "frontend", icon: "react",
        description: "Library for building user interfaces from reusable components.",
        used: ["Component-based web interfaces", "The interface layer of this portfolio"],
        projects: ["focusflow", "portfolio"],
    },
    {
        id: "nextjs", name: "Next.js", lines: ["Next.js"], category: "frontend", icon: "nextjs",
        description: "React framework with routing, rendering and an optimised production build.",
        used: ["The application framework of this portfolio"],
        projects: ["portfolio"],
    },
    {
        id: "vite", name: "Vite", lines: ["Vite"], category: "frontend", icon: "vite",
        description: "Build tool and development server for modern web projects.",
        used: ["Development and build tooling for a React application"],
        projects: ["focusflow"],
    },
    {
        id: "htmlcss", name: "HTML / CSS", lines: ["HTML", "/ CSS"], category: "frontend", icon: "htmlcss",
        description: "The structure and the styling of every page on the web.",
        fits: ["Semantic page structure", "Responsive layout and visual styling"],
    },
    {
        id: "tailwind", name: "Tailwind CSS", lines: ["Tailwind", "CSS"], category: "frontend", icon: "tailwind",
        description: "Utility-first CSS framework for composing designs directly in markup.",
        used: ["Interface styling in React applications"],
        projects: ["focusflow", "portfolio"],
    },
    {
        id: "framer-motion", name: "Framer Motion", lines: ["Framer", "Motion"], category: "frontend", icon: "framer",
        description: "Animation library for React components, gestures and layout changes.",
        fits: ["Component and page transitions", "Gesture-driven interface motion"],
    },
    {
        id: "react-router", name: "React Router", lines: ["React", "Router"], category: "frontend", icon: "reactrouter",
        description: "Routing library that maps addresses to views in React applications.",
        fits: ["Client-side navigation", "Nested layouts and routes"],
    },
    // Backend
    {
        id: "nodejs", name: "Node.js", lines: ["Node.js"], category: "backend", icon: "node",
        description: "JavaScript runtime for servers, tools and real-time applications.",
        used: ["Server-side application development", "Runtime for an Express.js backend"],
        projects: ["focusflow"],
    },
    {
        id: "express", name: "Express.js", lines: ["Express.js"], category: "backend", icon: "express",
        description: "Minimal web framework for Node.js servers and APIs.",
        used: ["Backend routes and middleware on Node.js"],
        projects: ["focusflow"],
    },
    {
        id: "spring-boot", name: "Spring Boot", lines: ["Spring Boot"], category: "backend", icon: "spring",
        description: "Java framework for building backend applications and REST APIs.",
        used: ["REST API development", "Microservices", "JPA / Hibernate"],
        projects: ["skillsetu"],
    },
    {
        id: "rest-apis", name: "REST APIs", lines: ["REST APIs"], category: "backend", icon: "restapi",
        description: "An architectural style for exposing resources and operations over HTTP.",
        used: ["REST API development with Spring Boot"],
        projects: ["skillsetu"],
    },
    {
        id: "microservices", name: "Microservices", lines: ["Micro-", "services"], category: "backend", icon: "microservices",
        description: "An architecture that splits a system into small services deployed on their own.",
        used: ["Service-based backend with Spring Boot"],
        projects: ["skillsetu"],
    },
    {
        id: "socketio", name: "Socket.io", lines: ["Socket.io"], category: "backend", icon: "socketio",
        description: "Library for real-time, two-way communication between browser and server.",
        used: ["Real-time communication in a Node.js application"],
        projects: ["focusflow"],
    },
    // Databases and data access
    {
        id: "postgresql", name: "PostgreSQL", lines: ["PostgreSQL"], category: "databases", icon: "postgresql",
        description: "Relational database with strong consistency and a rich SQL feature set.",
        used: ["Relational data storage", "Backend application development", "Prisma and JPA-based persistence"],
        projects: ["skillsetu", "focusflow"],
    },
    {
        id: "mongodb", name: "MongoDB", lines: ["MongoDB"], category: "databases", icon: "mongodb",
        description: "Document database that stores data as flexible, JSON-like records.",
        fits: ["Document-shaped application data", "Schemas that change over time"],
    },
    {
        id: "firebase", name: "Firebase", lines: ["Firebase"], category: "databases", icon: "firebase",
        description: "Google's app development platform with hosted backend services.",
        used: ["Backend services for civic reporting"],
        projects: ["civicpulse"],
    },
    {
        id: "firestore", name: "Firestore", lines: ["Firestore"], category: "databases", icon: "firestore",
        description: "Firebase's cloud document database with real-time updates.",
        used: ["Cloud document storage for civic reports"],
        projects: ["civicpulse"],
    },
    {
        id: "sqlite", name: "SQLite", lines: ["SQLite"], category: "databases", icon: "sqlite",
        description: "Embedded relational database that lives in a single file.",
        fits: ["Local storage inside an application", "Lightweight relational data"],
    },
    {
        id: "redis", name: "Redis", lines: ["Redis"], category: "databases", icon: "redis",
        description: "In-memory data store for fast reads, caching and messaging.",
        used: ["In-memory data layer beside PostgreSQL"],
        projects: ["focusflow"],
    },
    {
        id: "prisma", name: "Prisma", lines: ["Prisma"], category: "databases", icon: "prisma",
        description: "Type-safe ORM: a data-access layer between Node.js code and a database.",
        used: ["Data access to PostgreSQL from Node.js"],
        projects: ["focusflow"],
    },
    {
        id: "jpa-hibernate", name: "JPA / Hibernate", lines: ["JPA /", "Hibernate"], category: "databases", icon: "hibernate",
        description: "Java's persistence standard and its leading implementation: maps objects to relational tables.",
        used: ["Persistence layer in Spring Boot applications"],
        projects: ["skillsetu"],
    },
    // Mobile
    {
        id: "android", name: "Android Development", lines: ["Android", "Development"], category: "mobile", icon: "android",
        description: "Building native applications for Android phones and tablets.",
        used: ["Native Android application in Java and XML"],
        projects: ["skillsetu"],
    },
    {
        id: "java-android", name: "Java for Android", lines: ["Java for", "Android"], category: "mobile", icon: "androidjava",
        description: "Java as the application language of native Android projects.",
        used: ["Application logic of an Android app"],
        projects: ["skillsetu"],
    },
    {
        id: "xml", name: "XML", lines: ["XML"], category: "mobile", icon: "xml",
        description: "Markup language that describes Android layouts and resources.",
        used: ["Android screen layouts and resources"],
        projects: ["skillsetu"],
    },
    // AI and LLM integration
    {
        id: "ai-llm", name: "AI / LLM Integration", lines: ["AI / LLM", "Integration"], category: "ai", icon: "ai",
        description: "Connecting applications to language models and inference services.",
        used: ["AI-powered application features", "Model and inference API integration", "Groq, Gemini and other model ecosystems"],
        projects: ["skillsetu"],
    },
    {
        id: "groq", name: "Groq API / Groq SDK", lines: ["Groq API /", "Groq SDK"], category: "ai", icon: "groq",
        description: "Hosted inference service for running language models with low latency, and its client SDK.",
        used: ["Inference through the Groq SDK"],
        projects: ["civicpulse"],
    },
    {
        id: "gemini", name: "Gemini", lines: ["Gemini"], category: "ai", icon: "gemini",
        description: "Google's family of multimodal models, available through an API.",
        used: ["Model API integration in AI-powered features"],
    },
    {
        id: "llama", name: "LLaMA", lines: ["LLaMA"], category: "ai", icon: "meta",
        description: "Meta's family of openly available language models.",
        fits: ["Text generation and chat", "Use through hosted inference services"],
    },
    {
        id: "mistral", name: "Mistral", lines: ["Mistral"], category: "ai", icon: "mistral",
        description: "Language models from Mistral AI, several with open weights.",
        fits: ["Text generation and chat", "Use through hosted inference services"],
    },
    {
        id: "huggingface", name: "Hugging Face Inference API", lines: ["Hugging Face", "Inference API"], category: "ai", icon: "huggingface",
        description: "API for running models hosted on the Hugging Face Hub.",
        fits: ["Trying and comparing open models", "Inference without hosting a model"],
    },
    {
        id: "claude", name: "Claude", lines: ["Claude"], category: "ai", icon: "claude",
        description: "Anthropic's family of language models, available through an API.",
        fits: ["Reasoning and writing tasks", "Code and document understanding"],
    },
    {
        id: "gpt", name: "GPT", lines: ["GPT"], category: "ai", icon: "openai",
        description: "OpenAI's family of language models, available through an API.",
        fits: ["Text generation and chat", "Structured output from natural language"],
    },
    // 3D and graphics
    {
        id: "threejs", name: "Three.js", lines: ["Three.js"], category: "graphics", icon: "three",
        description: "JavaScript library for 3D scenes in the browser.",
        used: ["The 3D worlds of this portfolio", "Custom render passes and particle systems"],
        projects: ["portfolio"],
    },
    {
        id: "r3f", name: "React Three Fiber", lines: ["React Three", "Fiber"], category: "graphics", icon: "three",
        description: "React renderer for Three.js: 3D scenes written as components.",
        used: ["One persistent canvas for every chapter of this portfolio"],
        projects: ["portfolio"],
    },
    {
        id: "webgl", name: "WebGL", lines: ["WebGL"], category: "graphics", icon: "webgl",
        description: "Browser API for GPU-accelerated graphics.",
        used: ["Real-time rendering of this portfolio's environments"],
        projects: ["portfolio"],
    },
    {
        id: "glsl", name: "GLSL / Shader Programming", lines: ["GLSL / Shader", "Programming"], category: "graphics", icon: "glsl",
        description: "The language of GPU programs that place vertices and colour pixels.",
        used: ["Custom shaders for nebulae, planets and particles", "The black hole on this page"],
        projects: ["portfolio"],
    },
    // Tools and platforms
    {
        id: "git", name: "Git", lines: ["Git"], category: "tools", icon: "git",
        description: "Distributed version control for tracking and merging changes.",
        used: ["Version history of this portfolio"],
        projects: ["portfolio"],
    },
    {
        id: "github", name: "GitHub", lines: ["GitHub"], category: "tools", icon: "github",
        description: "Hosting and collaboration platform for Git repositories.",
        used: ["Repository hosting for this portfolio"],
        projects: ["portfolio"],
    },
    {
        id: "docker", name: "Docker", lines: ["Docker"], category: "tools", icon: "docker",
        description: "Packages applications with their dependencies into portable containers.",
        fits: ["Consistent development environments", "Repeatable deployments"],
    },
    {
        id: "figma", name: "Figma", lines: ["Figma"], category: "tools", icon: "figma",
        description: "Collaborative design tool for interfaces and prototypes.",
        fits: ["Interface design and prototyping", "Handing designs over to code"],
    },
    {
        id: "vercel", name: "Vercel", lines: ["Vercel"], category: "tools", icon: "vercel",
        description: "Cloud platform for deploying web frontends.",
        fits: ["Hosting for frontend frameworks", "Preview deployments"],
    },
    {
        id: "render", name: "Render", lines: ["Render"], category: "tools", icon: "render",
        description: "Cloud platform for running web services and databases.",
        fits: ["Hosting for backend services", "Managed databases"],
    },
    // Maps and messaging
    {
        id: "leaflet", name: "Leaflet.js", lines: ["Leaflet.js"], category: "integrations", icon: "leaflet",
        description: "Lightweight JavaScript library for interactive maps.",
        used: ["Real-time map visualization of civic reports"],
        projects: ["civicpulse"],
    },
    {
        id: "openstreetmap", name: "OpenStreetMap", lines: ["OpenStreet", "Map"], category: "integrations", icon: "osm",
        description: "Free, community-built map data of the world.",
        used: ["Map data for the civic reporting map"],
        projects: ["civicpulse"],
    },
    {
        id: "twilio", name: "Twilio", lines: ["Twilio"], category: "integrations", icon: "twilio",
        description: "Communications platform with APIs for messaging and voice.",
        used: ["Twilio webhook integration"],
        projects: ["civicpulse"],
    },
];

/** The view the chapter opens with: one or more principal technologies from most fields, clockwise from the top (as in the reference). */
export const OVERVIEW: readonly string[] = ["java", "python", "react", "nodejs", "spring-boot", "postgresql", "android", "typescript"];

/** The technology selected at first. */
export const INITIAL_TECHNOLOGY = "spring-boot";

export type GroupId = "overview" | CategoryId;

export const technologyIndex: Readonly<Record<string, number>> = Object.fromEntries(TECHNOLOGIES.map((t, i) => [t.id, i]));
export const categoryById = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<CategoryId, Category>;

/** The technologies (as indices) a view brings to the main orbit. */
export function groupMembers(group: GroupId): readonly number[] {
    if (group === "overview") return OVERVIEW.map((id) => technologyIndex[id]);
    return TECHNOLOGIES.flatMap((t, i) => (t.category === group ? [i] : []));
}
