import type { Level } from './generate';
import { bitOf, BOXES, COLUMNS, DIGITS, PEERS, ROWS } from './grid';
import type { Grid } from './grid';

/** Everything that cannot be worked out from the rest. Conflicts and "solved" can, so they are not stored. */
export interface Game {
  readonly level: Level;
  readonly givens: Grid;
  /** The player's digits. Always 0 where there is a given. */
  readonly entries: Grid;
  /** The player's notes: a set of digits per cell, made with `bitOf`. Always 0 where there is a digit. */
  readonly notes: Grid;
  /** Whether a digit is entered as a note. */
  readonly notesOn: boolean;
  readonly selected: number | null;
  /** Where the latest digit was entered: only that digit is named in the "repeats" message. */
  readonly lastEntered: number | null;
  /** A message that lasts until the next action. */
  readonly notice: Notice | null;
  /** One for each change that can be undone, the latest last. */
  readonly steps: readonly Step[];
  /** The time played, in milliseconds. */
  readonly elapsedMs: number;
  readonly paused: boolean;
}

/** The cell that a change was made in, and what that change replaced. */
interface Step extends Pick<Game, 'entries' | 'notes' | 'lastEntered'> {
  readonly cell: number;
}

type Notice = 'given' | 'filled' | 'notesOn' | 'notesOff' | 'undone';

export interface CellView {
  /** 0 is an empty cell. */
  readonly digit: number;
  /** In digit order. */
  readonly notes: readonly number[];
  readonly given: boolean;
  readonly conflict: boolean;
  readonly selected: boolean;
  /** In the row, column or box of the selected cell. */
  readonly peer: boolean;
  /** Another cell with the digit of the selected cell. */
  readonly same: boolean;
}

/** All that the screen may draw of the board. A paused game has no cells, so none of it can show. */
export type BoardView = OpenView | { readonly kind: 'paused' };

export interface OpenView {
  readonly kind: 'board';
  /** Solved: the player can still look around, but not change anything. */
  readonly locked: boolean;
  readonly cells: readonly CellView[];
}

/** A longer time between two ticks is not counted: the device was probably asleep. */
const MAX_TICK_MS = 5000;

const NOTICES: Readonly<Record<Notice, string>> = {
  given: 'This number is part of the puzzle.',
  filled: 'Erase the number to add notes.',
  notesOn: 'Notes on.',
  notesOff: 'Notes off.',
  undone: 'Last move undone.',
};

/** In the order in which a repeat is named. */
const REPEATS = [
  { units: ROWS, text: (digit: number) => `${digit} repeats in this row.` },
  { units: COLUMNS, text: (digit: number) => `${digit} repeats in this column.` },
  { units: BOXES, text: (digit: number) => `${digit} repeats in this box.` },
];

export function createGame(level: Level, givens: Grid): Game {
  const none = givens.map(() => 0);
  return {
    level,
    givens,
    entries: none,
    notes: none,
    notesOn: false,
    selected: null,
    lastEntered: null,
    notice: null,
    steps: [],
    elapsedMs: 0,
    paused: false,
  };
}

/** `null` selects no cell. */
export function selectCell(game: Game, cell: number | null): Game {
  return { ...game, selected: cell, notice: null };
}

/** Puts a digit from 1 to 9 in the selected cell. With Notes on, adds or removes it as a note instead. */
export function enterDigit(game: Game, digit: number): Game {
  if (isLocked(game)) return game;
  const { selected, entries, notes, notesOn } = game;
  if (selected === null) return { ...game, notice: null };
  if (!notesOn) return changeCell(game, selected, digit, 0);
  return changeCell(game, selected, entries[selected], notes[selected] ^ bitOf(digit));
}

/** Clears the digit or all notes of the selected cell. */
export function eraseCell(game: Game): Game {
  if (isLocked(game)) return game;
  return game.selected === null ? { ...game, notice: null } : changeCell(game, game.selected, 0, 0);
}

/** Every change to a cell goes through here, except undo. */
function changeCell(game: Game, cell: number, digit: number, notes: number): Game {
  if (game.givens[cell] !== 0) return { ...game, notice: 'given' };
  if (digit !== 0 && notes !== 0) return { ...game, notice: 'filled' };
  if (digit === game.entries[cell] && notes === game.notes[cell]) return { ...game, notice: null };
  const { entries, lastEntered, steps } = game;
  return {
    ...game,
    entries: replaceAt(entries, cell, digit),
    notes: replaceAt(game.notes, cell, notes),
    lastEntered: digit === 0 ? lastEntered : cell,
    notice: null,
    steps: [...steps, { cell, entries, notes: game.notes, lastEntered }],
  };
}

function replaceAt(grid: Grid, cell: number, value: number): Grid {
  return grid.map((old, at) => (at === cell ? value : old));
}

export function toggleNotes(game: Game): Game {
  if (isLocked(game)) return game;
  const notesOn = !game.notesOn;
  return { ...game, notesOn, notice: notesOn ? 'notesOn' : 'notesOff' };
}

/** Takes back the latest change and selects its cell. */
export function undo(game: Game): Game {
  if (isLocked(game)) return game;
  const last = game.steps.at(-1);
  if (!last) return { ...game, notice: null };
  const { cell, ...before } = last;
  return { ...game, ...before, selected: cell, notice: 'undone', steps: game.steps.slice(0, -1) };
}

/** Adds the time since the last tick, unless the clock stands still. */
export function tick(game: Game, ms: number): Game {
  return isLocked(game) || ms > MAX_TICK_MS ? game : { ...game, elapsedMs: game.elapsedMs + ms };
}

export function pause(game: Game): Game {
  return isLocked(game) ? game : { ...game, paused: true, notice: null };
}

export function resume(game: Game): Game {
  return { ...game, paused: false };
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

/** A paused or solved game cannot be changed, and its clock stands still. */
function isLocked(game: Game): boolean {
  return game.paused || isSolved(game);
}

/** Whether starting another game would lose something the player entered. */
export function isInProgress(game: Game): boolean {
  return [...game.entries, ...game.notes].some((value) => value !== 0) && !isSolved(game);
}

export function boardView(game: Game): BoardView {
  if (game.paused) return { kind: 'paused' };
  const { givens, notes, selected } = game;
  const digits = digitsOf(game);
  const locked = isSolved(game);
  const cells = digits.map((digit, cell) => ({
    digit,
    notes: DIGITS.filter((note) => (notes[cell] & bitOf(note)) !== 0),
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
  if (game.paused) return ''; // Some messages have a digit in them.
  const { selected, lastEntered, notice } = game;
  const digits = digitsOf(game);
  if (notice !== null) return NOTICES[notice];
  if (isFull(digits) && anyConflict(digits)) return 'Board full, but some numbers repeat.';
  const repeat = lastEntered === null ? '' : repeatText(digits, lastEntered);
  if (repeat !== '') return repeat;
  return selected === null && !isFull(digits) ? 'Select a cell to start.' : '';
}

/** The time as minutes and seconds, and from one hour also hours: "0:00", "59:59", "1:00:00". */
export function timeText(elapsedMs: number): string {
  const seconds = Math.floor(elapsedMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const twoDigits = (value: number): string => String(value % 60).padStart(2, '0');
  return hours === 0
    ? `${minutes}:${twoDigits(seconds)}`
    : `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}`;
}
