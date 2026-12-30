import type { Level } from './generate';
import { BOXES, COLUMNS, PEERS, ROWS } from './grid';
import type { Grid } from './grid';

/** Everything that cannot be worked out from the rest. Conflicts and "solved" can, so they are not stored. */
export interface Game {
  readonly level: Level;
  readonly givens: Grid;
  /** The player's digits. Always 0 where there is a given. */
  readonly entries: Grid;
  readonly selected: number | null;
  /** Where the latest digit was entered: only that digit is named in the "repeats" message. */
  readonly lastEntered: number | null;
  /** A message that lasts until the next action. */
  readonly notice: Notice | null;
}

type Notice = 'given';

export interface CellView {
  /** 0 is an empty cell. */
  readonly digit: number;
  readonly given: boolean;
  readonly conflict: boolean;
  readonly selected: boolean;
  /** In the row, column or box of the selected cell. */
  readonly peer: boolean;
  /** Another cell with the digit of the selected cell. */
  readonly same: boolean;
}

/** All that the screen may draw of the board. */
export interface BoardView {
  readonly kind: 'board';
  /** Solved: the player can still look around, but not change anything. */
  readonly locked: boolean;
  readonly cells: readonly CellView[];
}

const NOTICES: Readonly<Record<Notice, string>> = {
  given: 'This number is part of the puzzle.',
};

/** In the order in which a repeat is named. */
const REPEATS = [
  { units: ROWS, text: (digit: number) => `${digit} repeats in this row.` },
  { units: COLUMNS, text: (digit: number) => `${digit} repeats in this column.` },
  { units: BOXES, text: (digit: number) => `${digit} repeats in this box.` },
];

export function createGame(level: Level, givens: Grid): Game {
  return { level, givens, entries: givens.map(() => 0), selected: null, lastEntered: null, notice: null };
}

/** `null` selects no cell. */
export function selectCell(game: Game, cell: number | null): Game {
  return { ...game, selected: cell, notice: null };
}

/** Puts a digit from 1 to 9 in the selected cell. */
export function enterDigit(game: Game, digit: number): Game {
  const { selected, entries } = game;
  if (selected === null || entries[selected] === digit) return game;
  return changeCell(game, selected, digit);
}

export function eraseCell(game: Game): Game {
  return game.selected === null ? game : changeCell(game, game.selected, 0);
}

/** Every change by the player goes through here. A solved game is locked, so it comes back unchanged. */
function changeCell(game: Game, cell: number, digit: number): Game {
  if (isSolved(game)) return game;
  if (game.givens[cell] !== 0) return { ...game, notice: 'given' };
  return {
    ...game,
    entries: game.entries.map((old, at) => (at === cell ? digit : old)),
    lastEntered: digit === 0 ? game.lastEntered : cell,
    notice: null,
  };
}

/** Givens and entries together. */
function digitsOf({ givens, entries }: Game): Grid {
  return givens.map((given, cell) => given || entries[cell]);
}

function hasConflict(digits: Grid, cell: number): boolean {
  return digits[cell] !== 0 && PEERS[cell].some((peer) => digits[peer] === digits[cell]);
}

function isFull(digits: Grid): boolean {
  return !digits.includes(0);
}

function anyConflict(digits: Grid): boolean {
  return digits.some((_, cell) => hasConflict(digits, cell));
}

export function isSolved(game: Game): boolean {
  const digits = digitsOf(game);
  return isFull(digits) && !anyConflict(digits);
}

/** Whether starting another game would lose something the player entered. */
export function isInProgress(game: Game): boolean {
  return game.entries.some((digit) => digit !== 0) && !isSolved(game);
}

export function boardView(game: Game): BoardView {
  const { givens, selected } = game;
  const digits = digitsOf(game);
  const locked = isSolved(game);
  const cells = digits.map((digit, cell) => ({
    digit,
    given: givens[cell] !== 0,
    conflict: hasConflict(digits, cell),
    selected: cell === selected,
    peer: !locked && selected !== null && PEERS[selected].includes(cell),
    same: !locked && selected !== null && cell !== selected && digit !== 0 && digit === digits[selected],
  }));
  return { kind: 'board', locked, cells };
}

function repeatText(digits: Grid, cell: number): string {
  const digit = digits[cell];
  if (digit === 0) return '';
  const repeat = REPEATS.find(({ units }) =>
    units.some((unit) => unit.includes(cell) && unit.some((other) => other !== cell && digits[other] === digit)),
  );
  return repeat ? repeat.text(digit) : '';
}

/** The message for the status line, or '' for none. The most important one wins. */
export function statusText(game: Game): string {
  const { selected, lastEntered, notice } = game;
  const digits = digitsOf(game);
  if (notice !== null) return NOTICES[notice];
  if (isFull(digits) && anyConflict(digits)) return 'Board full, but some numbers repeat.';
  const repeat = lastEntered === null ? '' : repeatText(digits, lastEntered);
  if (repeat !== '') return repeat;
  return selected === null && !isFull(digits) ? 'Select a cell to start.' : '';
}
