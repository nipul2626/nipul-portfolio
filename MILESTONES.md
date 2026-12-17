# Nipul Rathod portfolio: milestone record

| Phase | Milestone | Status |
|---|---|---|
| 1 | Fresh project foundation | Built and tested, awaiting Nipul's approval |
| 2 | Arrival page and environment | Not started |
| 3 | Opening cinematic into Arrival | Not started |
| 4 | About page | Not started |
| 5 | Arrival to About transition | Not started |
| 6 | Skills page | Not started |
| 7 | About to Skills transition | Not started |
| 8 | Projects page | Not started |
| 9 | Skills to Projects transition | Not started |
| 10 | Contact page | Not started |
| 11 | Projects to Contact transition | Not started |
| 12 | Integration, performance, responsiveness, testing | Not started |

A phase starts only after Nipul explicitly approves the one before it.

## Phase 1 decisions
- One React Three Fiber canvas; `src/three/SceneDirector.tsx` alone drives camera, background and transitions.
- Each chapter's 3D world registers in `src/three/chapterScenes.ts`.
- Heading font: Archivo. Interface font: Montserrat.
- Navigation has the five chapters from the written brief (no Education item).
- `three` is pinned to 0.182 because newer releases make React Three Fiber 9.8 log a deprecation warning.
- Camera positions in `src/config/chapters.ts` are provisional until each chapter is matched.
- Drei, Framer Motion and ScrollTrigger are added in the phase that first uses them.

## Open questions
1. Five navigation items, or six with Education as several references show?
2. Are these reference figures real: 7/9 hackathon wins; SkillSetu 3 roles, 15+ features, 78% readiness,
   team of 5, TeCHELONS '26; CivicPulse 8+ modules, team of 5, NRCM CODESTORM '26?
3. Locations shown for education: Amravati and Pune. Correct?
