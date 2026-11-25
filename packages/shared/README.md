# @zenkar/shared

One copy of logic that the web app and the Android app must agree on (MOB-02 in `docs/TECH_DEBT.md`):

- `src/estimationEngine.js`: wood / door-frame / carving / labour quote calculation. **Prices quoted on web and phone come from this file.**
- `src/format.js`: `formatINR`.

Plain JavaScript with no dependencies, so it needs no install step and works in Vite, Metro and Docker builds.

## How it's wired
- **Web** (`frontend/`): Vite alias `@zenkar/shared` → `../packages/shared/src` (`vite.config.js`); `frontend/src/utils/estimationEngine.js` re-exports it. The frontend Dockerfile copies `packages/` so production builds can resolve it.
- **Android** (`mobile/`): `tsconfig.json` path `@zenkar/shared/*` + Metro `watchFolders` (`metro.config.js`); `mobile/src/utils/estimationEngine.js` re-exports it.

## Tests
Golden tests in `test/` (run by the frontend's Vitest: `cd frontend && npx vitest run`). `estimation-golden.json` holds the engine's outputs recorded before the move. If you change pricing **on purpose**, regenerate it and say so in the commit.
