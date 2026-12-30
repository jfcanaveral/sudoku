// Connects the game to the page. Writes only with textContent, hidden and attributes (never HTML strings).
import { createBoard } from './board';
import {
  boardView,
  createGame,
  enterDigit,
  eraseCell,
  isInProgress,
  isSolved,
  pause,
  resume,
  selectCell,
  statusText,
  tick,
  timeText,
  toggleNotes,
  undo,
} from './core/game';
import type { Game } from './core/game';
import { generatePuzzle } from './core/generate';
import type { Level } from './core/generate';
import { connectNewGame } from './new-game';
import { loadGame, saveGame } from './storage';
import { connectThemeToggle } from './theme';

const LEVEL_NAMES: Readonly<Record<Level, string>> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function newGame(level: Level): Game {
  return createGame(level, generatePuzzle(level));
}

const savedGame = loadGame();
let game = savedGame ?? newGame('easy');
// A saved game always waits for Resume, so that reloading is not a way to study the board with the clock stopped. Any
// game does in a background tab, where the time would run without the player. A solved game stays open.
if (savedGame || document.hidden) game = pause(game);
if (!savedGame) saveGame(game);
let lastTick = performance.now();

const levelName = byId('level');
const time = byId('time');
const status = byId('status');
const pad = byId('pad');
const actions = byId('actions');
const notesButton = byId('notes');
const undoButton = byId('undo');
const resumeButton = byId('resume');
const solvedPanel = byId('solved');
const solvedTitle = byId('solved-title');
const solvedText = byId('solved-text');
const solvedTime = byId('solved-time');
const newGameDialog = byId<HTMLDialogElement>('new-game-dialog');
const boardRoot = byId('board');
const board = createBoard(boardRoot, byId('paused'), {
  // The selected cell also gets the focus again, for example when Tab returns to the board. That is not a new action.
  select: (cell) => {
    if (cell !== game.selected) update((now) => selectCell(now, cell));
  },
  enter,
  toggleNotes: switchNotes,
  undo: undoLast,
  pause: pauseGame,
});

function enter(digit: number): void {
  update((now) => (digit === 0 ? eraseCell(now) : enterDigit(now, digit)));
}

function switchNotes(): void {
  update(toggleNotes);
}

function undoLast(): void {
  update(undo);
  // It may have selected another cell, and a focused cell is always the selected one.
  if (boardRoot.contains(document.activeElement)) board.focus();
}

function pauseGame(): void {
  update(pause);
  // An open dialog keeps the focus: everything behind it is out of reach until it closes.
  if (game.paused && !newGameDialog.open) resumeButton.focus();
}

/** The player left the page. Coming back does not resume: only the Resume button does. */
function pauseOnLeave(): void {
  if (!game.paused && !isSolved(game)) pauseGame(); // Otherwise nothing changes, also not the focus.
}

function resumeGame(): void {
  update(resume);
  board.focus();
}

/** Replaces the game with a different puzzle and puts the player in its first empty cell. */
function start(level: Level): void {
  let next = newGame(level);
  while (next.givens.every((digit, cell) => digit === game.givens[cell])) next = newGame(level);
  update(() => selectCell(next, next.givens.indexOf(0)));
  board.focus();
}

/** Adds the time since the last call to the game. */
function countTime(): void {
  const now = performance.now();
  game = tick(game, now - lastTick);
  lastTick = now;
}

/** Every change to the game goes through here. The time up to now counts for the game before the change. */
function update(change: (game: Game) => Game): void {
  countTime();
  const next = change(game);
  const justSolved = isSolved(next) && !isSolved(game);
  game = justSolved ? selectCell(next, null) : next;
  saveGame(game);
  render();
  if (justSolved) solvedTitle.focus(); // Only once: later the player may move around the board.
}

/** Writes only a text that is new: writing the same message again could announce it again. */
function show(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function render(): void {
  board.draw(boardView(game));
  show(levelName, LEVEL_NAMES[game.level]);
  show(time, timeText(game.elapsedMs));
  show(status, statusText(game));
  const solved = isSolved(game);
  pad.hidden = solved;
  actions.hidden = solved;
  for (const keys of [pad, actions]) keys.toggleAttribute('inert', game.paused);
  notesButton.setAttribute('aria-pressed', String(game.notesOn));
  notesButton.classList.toggle('primary', game.notesOn);
  // Not `disabled`: undoing the last change with the keyboard would then lose the focus.
  undoButton.setAttribute('aria-disabled', String(game.steps.length === 0));
  solvedPanel.hidden = !solved;
  solvedText.textContent = `You completed this ${game.level} puzzle.`;
  solvedTime.textContent = `Time: ${timeText(game.elapsedMs)}`;
}

pad.addEventListener('click', (event) => {
  const key = (event.target as HTMLElement).closest('button');
  if (key) enter(Number(key.value));
});

notesButton.addEventListener('click', switchNotes);
undoButton.addEventListener('click', undoLast);
byId('pause').addEventListener('click', pauseGame);
resumeButton.addEventListener('click', resumeGame);

// Keeps the focus in the board when a key is pressed with a mouse or finger, so that the keyboard still works there.
for (const keys of [pad, actions]) keys.addEventListener('mousedown', (event) => event.preventDefault());

// Resume, Cancel and Start game go away when they are pressed. The second press of a double-click then lands on what
// was behind them, a cell or a pad key. It is not meant for that, so it does nothing. A new click has `detail` 1.
let pressed: Element | null = null;
for (const type of ['mousedown', 'click'] as const) {
  document.addEventListener(
    type,
    (event) => {
      if (event.detail < 2) pressed = (event.target as Element).closest('button');
      else if (pressed?.getClientRects().length === 0) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );
}

// One press is one action. While Enter is held down, a browser clicks the focused button again and again: held on
// New game, it would open the dialog and then start the game too.
document.addEventListener('keydown', (event) => {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
});

connectNewGame(
  {
    dialog: newGameDialog,
    form: byId<HTMLFormElement>('new-game-form'),
    warning: byId('new-game-warning'),
    cancel: byId('new-game-cancel'),
    openers: [byId('new-game'), byId('solved-new-game')],
  },
  { current: () => ({ level: game.level, inProgress: isInProgress(game) }), start },
);
connectThemeToggle(byId('theme'));
render();

// The whole window: moving the focus inside the page, or into the dialog, does not send these.
window.addEventListener('blur', pauseOnLeave);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseOnLeave();
});
// Closing or reloading the page: pausing saves the time up to now.
window.addEventListener('pagehide', pauseOnLeave);

// Several times a second, so that each second shows on time. Only the time is written, not the whole board.
setInterval(() => {
  countTime();
  show(time, timeText(game.elapsedMs));
}, 250);

// Hidden in the HTML so that without JavaScript only the message to turn it on shows.
byId('app').hidden = false;
