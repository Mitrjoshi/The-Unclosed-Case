# AGENTS.md

## Run and verify

- Use Node `^20.19.0 || >=22.12.0` and `npm ci`. `npm test` runs the Node regressions (`node --test --test-name-pattern='blackout'` for focused checks). `npm run dev` serves the game; `npm run build` before `npm run preview` to exercise the production asset worker.
- In a WebGL browser, a fresh save plays a 42-second intro roll. Click the canvas to regain mouse look; WASD works without capture. Aim within 2 units and press `E`; `J` opens the journal, and `B` toggles colliders in dev.
- `getHorrorState()`, `getInvestigationState()`, and `getOfficeExitState()` expose the mandatory slots, discoveries, door phase, and slam clearance. `testHorrorEvent(id)` and `setHorrorTime(seconds)` preview by default; call `resumeHorrorSchedule()` to return to the save.
- Exit fixtures intentionally change the save: `testAutomaticDoorRelease({ persist: true })` stages the real finale, `testDoorwayCrossing({ persist: true })` positions you to walk through an open door, and `testDoorSlam({ persist: true })` advances the delay while preserving the clearance check.
- `getHuntingState()` and `testHuntingPhase()` expose the post-blackout hunt; `testHuntingApparition(level)` (levels 1–4), `testFatalEncounter()` and `testGameOver()` use the same paths as gameplay. Commands preview by default; use `{ persist: true }` for save-changing fixtures and `resumeHorrorSchedule()` to leave a preview.
- Restart Investigation clears only `unclosed-case-save-v1`. `src/systems/saveManager.js` migrates older saves to v4 under that key. Committed exits take precedence over a hunt, and a saved death restores directly to game over.

## Game wiring

- `index.html` loads `src/main.js`, which owns startup and the frame loop. The rooms share one scene; corridor and maintenance reuse the materials returned by `buildOffice`.
- `src/rooms/office.js` registers prop interactions after model load. The cassette is in the steel cabinet nearest the safe. Clue text, archive files, board entries, and transcript share `src/data/documents.js`; the journal only includes opened records.
- `GameplayState` gates simulation and pointer capture independently of mouse lock. `src/data/horrorConfig.js` defines active-office slots and deadlines; `src/systems/chapter.js` owns auto-release, geometric crossing, and the permanent seal. The key alone cannot open the door.

## Assets and collision

- Pass `assets/...` paths for files under `public/assets` to the shared loader in `src/core/assetManager.js`. It prepends Vite's `BASE_URL`, and startup waits on its loads before compiling shaders.
- `loadModel()` in `src/core/assets.js` places props by their bottom center and adds a static collider by default. Load moving props with `solid: false` and update their bounds as they move; see the panel collider in `src/objects/door.js`.
- `public/sw.js` serves production assets cache-first. Bump `CACHE_NAME` when replacing assets at the same URLs.
