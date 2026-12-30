// Connects the game to the page. Writes only with textContent, hidden and attributes (never HTML strings).
import { createBoard } from './board';
import { boardView, createGame, enterDigit, eraseCell, selectCell, statusText } from './core/game';
import type { Game } from './core/game';
import { generatePuzzle } from './core/generate';
import type { Level } from './core/generate';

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

function update(next: Game): void {
  game = next;
  render();
}

function render(): void {
  board.draw(boardView(game));
  meta.textContent = LEVEL_NAMES[game.level];
  // Only when it changes: writing the same message again could announce it again.
  const message = statusText(game);
  if (status.textContent !== message) status.textContent = message;
}

pad.addEventListener('click', (event) => {
  const key = (event.target as HTMLElement).closest('button');
  if (key) enter(Number(key.value));
});

// Keeps the focus in the board when a key is pressed with a mouse or finger, so that the keyboard still works there.
pad.addEventListener('mousedown', (event) => event.preventDefault());

render();

// Hidden in the HTML so that without JavaScript only the message to turn it on shows.
byId('app').hidden = false;
