// Connects the game to the page. Writes only with textContent, hidden and attributes (never HTML strings).
import { createBoard } from './board';
import {
  boardView,
  createGame,
  enterDigit,
  eraseCell,
  isInProgress,
  isSolved,
  selectCell,
  statusText,
} from './core/game';
import type { Game } from './core/game';
import { generatePuzzle } from './core/generate';
import type { Level } from './core/generate';
import { connectNewGame } from './new-game';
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

let game = newGame('easy');

const meta = byId('meta');
const status = byId('status');
const pad = byId('pad');
const actions = byId('actions');
const solvedPanel = byId('solved');
const solvedTitle = byId('solved-title');
const solvedText = byId('solved-text');
const board = createBoard(byId('board'), {
  // The selected cell also gets the focus again, for example on return to the window. That is not a new action.
  select: (cell) => {
    if (cell !== game.selected) update(selectCell(game, cell));
  },
  enter,
});

function enter(digit: number): void {
  update(digit === 0 ? eraseCell(game) : enterDigit(game, digit));
}

/** Replaces the game with a different puzzle and puts the player in its first empty cell. */
function start(level: Level): void {
  let next = newGame(level);
  while (next.givens.every((digit, cell) => digit === game.givens[cell])) next = newGame(level);
  update(selectCell(next, next.givens.indexOf(0)));
  board.focus();
}

function update(next: Game): void {
  const justSolved = isSolved(next) && !isSolved(game);
  game = justSolved ? selectCell(next, null) : next;
  render();
  if (justSolved) solvedTitle.focus(); // Only once: later the player may move around the board.
}

function render(): void {
  board.draw(boardView(game));
  meta.textContent = LEVEL_NAMES[game.level];
  // Only when it changes: writing the same message again could announce it again.
  const message = statusText(game);
  if (status.textContent !== message) status.textContent = message;
  const solved = isSolved(game);
  pad.hidden = solved;
  actions.hidden = solved;
  solvedPanel.hidden = !solved;
  solvedText.textContent = `You completed this ${game.level} puzzle.`;
}

pad.addEventListener('click', (event) => {
  const key = (event.target as HTMLElement).closest('button');
  if (key) enter(Number(key.value));
});

// Keeps the focus in the board when a key is pressed with a mouse or finger, so that the keyboard still works there.
pad.addEventListener('mousedown', (event) => event.preventDefault());

connectNewGame(
  {
    dialog: byId<HTMLDialogElement>('new-game-dialog'),
    form: byId<HTMLFormElement>('new-game-form'),
    warning: byId('new-game-warning'),
    cancel: byId('new-game-cancel'),
    openers: [byId('new-game'), byId('solved-new-game')],
  },
  { current: () => ({ level: game.level, inProgress: isInProgress(game) }), start },
);
connectThemeToggle(byId('theme'));
render();

// Hidden in the HTML so that without JavaScript only the message to turn it on shows.
byId('app').hidden = false;
