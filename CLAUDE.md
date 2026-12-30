# Sudoku

Static web page for playing Sudoku in a phone or desktop browser. No login, no backend, no analytics.

## Stack
Vanilla TypeScript (no UI framework), Vite for the dev server and build, Vitest for unit and DOM tests (jsdom), Playwright for browser tests in the installed Chrome. Font: Inter, served by the app. Node `^22.22.2 || ^24.15.0 || >=26.0.0` (`engines.node` in `package.json`).

## Commands
- `npm ci`: install exact versions from the lockfile. Where `~/.npm` is not writable, add `--cache "$TMPDIR/npm-cache"`.
- `npm run dev`: Vite dev server on localhost.
- `npm test`: run the unit and DOM tests once.
- `npm run typecheck`: `tsc --noEmit`.
- `npm run build`: production bundle in `dist/`.
- `npm run preview`: serve `dist/` on http://localhost:4173.
- `npm run e2e`: build, serve and test the production bundle in Chrome. Chrome does not start inside the Claude Code Bash sandbox, so this one runs outside it, with approval.

## Layout
- `src/core/`: puzzle generation and game rules as pure functions. No page access and no imports from outside the folder.
- `src/main.ts`: starts the page, keeps the game state and connects the core to the screen.
- `src/board.ts`: draws the board and handles focus and keys on it. It updates the cells in place, because replacing the focused cell would lose the focus.
- `src/new-game.ts`: the dialog that asks for a level before a new game.
- `src/storage.ts`: saves the game in `localStorage` and checks everything it reads back. Anything wrong gives a new Easy game, with no error.
- `src/theme.ts`: the light and dark toggle, and saving the choice. `public/theme-init.js` sets the saved theme before the first paint; both use the same key and values.
- `src/style.css`: all styles, with the colour tokens for both themes at the top.
- `tests/`: Vitest, in Node by default; a test that needs a page starts with `// @vitest-environment jsdom`. `e2e/`: Playwright. For the same puzzle in every run, the browser tests replace `Math.random` before the page loads (`e2e/support.ts`); the app itself has no test hook. `e2e/screens.spec.ts` saves review images in `test-results/`. `tests/support/solver.ts` is a separate solver that checks the generated puzzles.

## Conventions
- Write to the page with `textContent` and attributes only, never HTML strings. `tests/project.test.ts` rejects the unsafe APIs.
- No runtime dependencies. Dev dependencies are pinned to exact versions; change them only through `npm`, never by editing the lockfile.
- No network requests after the page loads, and no files from other origins. The build adds a Content Security Policy that enforces this (`vite.config.ts`), so inline scripts and inline styles do not work. The dev server has no policy: check such changes with `npm run e2e`.
- Dev and preview servers bind to `localhost` only; do not add `--host`.

## Decisions
Approved in the first plan (2026-12-30) in place of ADRs: no UI framework, `localStorage` with a hand-written validator, strict CSP, no ESLint, WCAG 2.2 AA with colour tokens in one CSS file.
