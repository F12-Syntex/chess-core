# Stack

Node 22, npm. Versions in package.json are current as of 2026-12.

- **Next.js 16.5** with `output: "export"`, `trailingSlash: true`. No server code, no server actions, no `next/image` optimisation, no dynamic route segments: use query params (`/patterns/motif/?id=fork`) read with `useSearchParams` inside `<Suspense>`.
- **React 19.3**, **Tailwind 4** (CSS-first config in `src/app/globals.css`, `@theme`), **motion 15** (`import { motion } from "motion/react"`), **radix-ui 1.10** (`import { Dialog } from "radix-ui"`), **zustand 5**, **dexie 4**, **ts-fsrs 5.4**, **chess.js 1.4**, **@phosphor-icons/react 2.1**.
- **TypeScript 7** strict. **vitest 5**. **Electron 45** (binary not installed by npm: run `npx install-electron`).
- Import alias `@/` = `src/`.

## Layout
- `src/core/**` pure TypeScript, no DOM, no React, runs in Node. Unit tested, tests next to the file as `*.test.ts`.
- `src/platform/**` engine worker client, Dexie storage, desktop bridge.
- `src/ui/**` design system and board. Frozen after gate 2: ask the lead for changes.
- `src/features/<area>/**` screens. `src/app/**/page.tsx` are thin.
- `electron/**` main and preload, bundled by esbuild to `electron/dist`.
- `scripts/pack/**` offline data build. `public/pack/**` its output.

## Rules
- Contracts live in `src/core/types.ts`. Do not change them without saying so in the report.
- Square index 0 = a8 ... 63 = h1.
- The renderer never uses the network. Only the main process does, for the game download and update check in `docs/AUTOMATION.md`.
- Colour on the board always means something. The interface itself is monochrome.
- Copy: plain, short, sentence case, no exclamation marks, no em dashes.

## Commands
`npm run typecheck`, `npm test`, `npm run build`, `npm run dev` (port 3210).
