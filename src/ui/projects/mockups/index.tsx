import type { ComponentType } from "react";
import type { ProjectId } from "@/config/projectsData";
import { CivicPulseMap, CivicPulseReport, CivicPulseTasks } from "./CivicPulseScreens";
import { PortfolioPreview, PortfolioProfile, PortfolioTemplates } from "./PortfolioScreens";
import { SkillSetuChoose, SkillSetuHome, SkillSetuInterview } from "./SkillSetuScreens";

/** The three screens of a project (left, middle, right) and a name for each. A project without any stands on its platform with its words alone. */
export const SCREENS: Partial<Record<ProjectId, readonly { name: string; Screen: ComponentType }[]>> = {
    skillsetu: [
        { name: "Choosing a role and an interview", Screen: SkillSetuChoose },
        { name: "The student's home", Screen: SkillSetuHome },
        { name: "An AI mock interview", Screen: SkillSetuInterview },
    ],
    civicpulse: [
        { name: "Reporting a need", Screen: CivicPulseReport },
        { name: "The coordinator's board, with a match", Screen: CivicPulseTasks },
        { name: "The crisis heatmap", Screen: CivicPulseMap },
    ],
    "ai-portfolio-generator": [
        { name: "Concept: the structured profile", Screen: PortfolioProfile },
        { name: "Concept: the generated portfolio", Screen: PortfolioPreview },
        { name: "Concept: choosing a template", Screen: PortfolioTemplates },
    ],
};
