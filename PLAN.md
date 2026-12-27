# Plan

Lead: main session. Contracts: `src/core/types.ts`. Spec: `docs/superpowers/specs/2026-12-27-chess-core-design.md`.

Status is kept in `docs/HANDOVER.md`.

| ID | Task | Tier | Files owned | Acceptance | Depends | Status |
|---|---|---|---|---|---|---|
| T1 | Vision core: board model, lenses, sight drills, review maths, learning model | implementer | `src/core/vision/**`, `src/core/sight/**`, `src/core/review/**`, `src/core/learn/**` | `npx vitest run src/core/{vision,sight,review,learn}` and typecheck | types | open |
| T2 | Motif engine and content, position pack, structures | implementer | `src/core/motifs/**`, `src/core/structures/**`, `src/core/pack/**`, `scripts/pack/**`, `public/pack/**` | `npx vitest run src/core/{motifs,structures,pack}`; `npx tsx scripts/pack/verify.ts` | types | open |
| T3 | Platform: Electron main/preload, custom title bar bridge, protocol, engine client, storage, packaging | implementer | `electron/**`, `src/platform/**`, `scripts/*.mjs`, `electron-builder.yml`, `build/**`, `public/engine/**` | engine and storage tests; Electron launches under xvfb and screenshots | types | open |
| T4 | Design system, shell, title bar, board, pieces, field shader | lead | `src/ui/**`, `src/app/layout.tsx`, `src/app/globals.css`, `public/pieces/**` | showcase route; CEO gate | types | open |
| T5 | Today, onboarding, Progress, Settings | implementer | `src/features/{today,progress,settings,onboarding}/**` and their pages | screenshots, build | T1-T4 | open |
| T6 | See and Patterns | implementer | `src/features/{see,patterns}/**` and their pages | screenshots, build | T1-T4 | open |
| T7 | Structures, Play, Games | implementer | `src/features/{structures,play,games}/**` and their pages | screenshots, build | T1-T4 | open |
| T8 | Validation in real Electron, parity with spec, final CEO gate | worker + reviewer | `tests/**` | all green | T5-T7 | open |
