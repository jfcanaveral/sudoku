# Sudoku

A sudoku game for phone and desktop browsers, built by a team of AI agents working through a **software factory**: a fixed path from a short request to finished, reviewed code, with a person approving the key decisions.

The request was five lines long: a web-based sudoku game, mobile responsive, with a light and dark toggle, a modern design, built with Vite and TypeScript. About four and a quarter hours later, the finished game was on `main`.

## The game

- Easy, Medium and Hard puzzles, each with exactly one solution
- Pencil notes, and undo back to the start of the game
- A timer, and a pause that removes the board from the page
- Automatic pause when you leave the page
- Light and dark themes
- Your game is saved in your browser, and nothing is sent anywhere

```
npm ci
npm run build && npm run preview
```

Then open http://localhost:4173.

## How it was built

```mermaid
flowchart LR
    R([Request]) --> S[Design and spec]
    S --> G1{{Human approval}}
    G1 --> P[Plan]
    P --> G2{{Human approval}}
    G2 --> B[Build]
    B --> T[Test]
    T --> V[Review]
    T -. gaps .-> B
    V -. findings .-> B
    V --> C[Signed commit]
    C -. next slice .-> B
    C --> M([Merged into main])
```

Eight agents took part: `product-designer`, `product-analyst`, `tech-lead`, `software-engineer`, `test-engineer`, `appsec-engineer`, `devsecops-engineer` and `code-reviewer`. Claude Code coordinated them, passed work from one to the next, and made some of the smaller fixes itself.

### From five lines to a plan

Before any code existed, `product-designer` worked out the screens, wording and colours. `product-analyst` turned the request and the design into a spec with 39 acceptance criteria and two abuse cases.

That raised questions the request hadn't answered, and the answers changed the game. I asked for a timer, a pause that hides the board, and protection against screenshots. A web page can't block screenshots, so we settled on best effort: hide the board whenever the player pauses or leaves.

`tech-lead` then split the approved spec into 11 tasks, delivered as nine slices. I approved that plan before the build started.

### Nine slices, one loop

| Slice | What it added |
|---|---|
| 1 | Project setup |
| 2 | Puzzle generator |
| 3 | Game rules |
| 4 | Page layout and themes |
| 5 | Playable board |
| 6 | Theme toggle, new game, solved screen |
| 7 | Notes and undo |
| 8 | Timer, pause and print |
| 9 | Saving |

Each task went to a fresh `software-engineer`. `test-engineer` then checked each slice independently, and `code-reviewer` read it before it was committed. The other agents joined when a slice needed them.

### Where the agents changed the result

The value came from agents checking each other's work.

- **A bug only production would have had.** In slice 1, `appsec-engineer` showed that the build could turn small images into a form the game's own security policy blocks. They would have worked in development and vanished in the finished build.
- **Puzzles checked by a second opinion.** `test-engineer` checked 6,000 generated puzzles independently. Every one was correct.
- **A lost game, caught by reading.** In slice 7, `code-reviewer` suspected that holding Enter on "New game" would open the window and confirm it at once, wiping the current puzzle. A test in Chrome proved it.
- **A disagreement worth having.** In slice 8, the coordinator judged a double-click on "Cancel" harmless. `code-reviewer` disagreed. In Chrome, on a phone-sized screen, that second click changed a 4 in the puzzle to a 2.
- **Work sent back.** `test-engineer` returned seven of the nine slices, mostly for missing tests rather than faults in the game.

### Where the person stayed in charge

I answered the open questions, approved the spec and the plan, and authorised every commit, the merge and the push. The agents did the work between those decisions.

### The result

- 345 unit tests and 136 browser tests, all passing on the merged version
- No findings from the final secret and code security scans
- No runtime dependencies
- Nine slices, each a signed commit

## Limitations

**Deployment is deliberately out of scope for now.** This process is meant to produce an artifact: tested, reviewed source code that builds into a static site in `dist/`. Hosting, a domain, a delivery pipeline, release management and monitoring were not part of the work. The game has not been deployed.

Other limits:

- **Browsers and devices:** the automated tests ran only in desktop Chrome. Safari, real phones and screen readers need checking by hand.
- **Review:** the reviews were done by AI agents. They don't replace a review by another person.
- **Process:** the factory normally ends with a draft pull request. This repo had no remote at the start, so the work was merged locally with my approval.
- **Screenshots:** they can't be blocked while the board is showing.
- **Two tabs:** they share one saved game, so the last one to save wins.
