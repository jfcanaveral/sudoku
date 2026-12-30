import { describe, expect, it } from 'vitest';
import {
  boardView,
  createGame,
  enterDigit,
  eraseCell,
  isSolved,
  selectCell,
  statusText,
  type CellView,
  type Game,
} from '../src/core/game';

// The example puzzle from Wikipedia's Sudoku article, with its published solution.
const GIVENS = parse('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
const SOLUTION = parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179');
const EMPTY_CELLS = [...GIVENS.keys()].filter((cell) => GIVENS[cell] === 0);

const M1 = 'Select a cell to start.';
const M2 = 'This number is part of the puzzle.';
const M5 = 'Board full, but some numbers repeat.';

function parse(text: string): number[] {
  return [...text].map(Number);
}

const newGame = (): Game => createGame('easy', GIVENS);

/** Selects each cell in turn and enters its digit. */
function play(game: Game, ...moves: readonly (readonly [cell: number, digit: number])[]): Game {
  return moves.reduce((state, [cell, digit]) => enterDigit(selectCell(state, cell), digit), game);
}

/** The solution in every empty cell, except for the digits in `wrong`. */
function fillBoard(wrong: Readonly<Record<number, number>> = {}): Game {
  return play(newGame(), ...EMPTY_CELLS.map((cell) => [cell, wrong[cell] ?? SOLUTION[cell]] as const));
}

function cellsOf(game: Game): readonly CellView[] {
  const view = boardView(game);
  if (view.kind !== 'board') throw new Error('The board is not shown');
  return view.cells;
}

const digitAt = (game: Game, cell: number): number => cellsOf(game)[cell].digit;

function cellsWith(game: Game, flag: Exclude<keyof CellView, 'digit'>): number[] {
  return cellsOf(game).flatMap((view, cell) => (view[flag] ? [cell] : []));
}

describe('a new game', () => {
  it('shows the givens with nothing selected or marked, and M1', () => {
    const game = newGame();
    expect(game.level).toBe('easy');
    expect(cellsOf(game).map(({ digit }) => digit)).toEqual(GIVENS);
    expect(cellsWith(game, 'given')).toEqual([...GIVENS.keys()].filter((cell) => GIVENS[cell] !== 0));
    for (const flag of ['selected', 'peer', 'same', 'conflict'] as const) expect(cellsWith(game, flag), flag).toEqual([]);
    expect(statusText(game)).toBe(M1);
  });

  it('changes nothing and keeps M1 when a digit or Erase is pressed with no selection (AC15)', () => {
    for (const game of [enterDigit(newGame(), 4), eraseCell(newGame())]) {
      expect(boardView(game)).toEqual(boardView(newGame()));
      expect(statusText(game)).toBe(M1);
    }
  });
});

describe('selecting (AC7)', () => {
  it('highlights the row, column and box, and the cells with the same digit', () => {
    const game = selectCell(newGame(), 0);
    expect(cellsWith(game, 'selected')).toEqual([0]);
    expect(cellsWith(game, 'peer')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 18, 19, 20, 27, 36, 45, 54, 63, 72]);
    expect(cellsWith(game, 'same')).toEqual([14, 71]);
    expect(statusText(game)).toBe('');
  });

  it('does not match empty cells with each other', () => {
    expect(cellsWith(selectCell(newGame(), 2), 'same')).toEqual([]);
  });

  it('keeps the selection after a digit and after Erase, and matches entered digits', () => {
    const entered = play(newGame(), [2, 4]);
    expect(cellsWith(entered, 'selected')).toEqual([2]);
    expect(cellsWith(entered, 'same')).toEqual([36, 66]);
    expect(cellsWith(selectCell(entered, 36), 'same')).toEqual([2, 66]);
    expect(cellsWith(eraseCell(entered), 'selected')).toEqual([2]);
  });
});

describe('entering and erasing (AC8)', () => {
  it('enters, replaces and erases a digit without changing earlier states', () => {
    const selected = selectCell(newGame(), 2);
    const entered = enterDigit(selected, 4);
    const replaced = enterDigit(entered, 1);
    const erased = eraseCell(replaced);
    expect([selected, entered, replaced, erased].map((game) => digitAt(game, 2))).toEqual([0, 4, 1, 0]);
    expect(cellsWith(entered, 'given')).not.toContain(2);
  });

  it('changes nothing when the same digit is entered again or an empty cell is erased', () => {
    const entered = play(newGame(), [2, 4]);
    expect(enterDigit(entered, 4)).toEqual(entered);
    // Also when it is not the latest digit: its repeat is not named again.
    const earlier = selectCell(play(newGame(), [6, 5], [40, 5]), 6);
    expect(enterDigit(earlier, 5)).toEqual(earlier);
    const empty = selectCell(newGame(), 2);
    expect(eraseCell(empty)).toEqual(empty);
  });

  it.each([
    ['another digit', (game: Game) => enterDigit(game, 4)],
    ['its own digit', (game: Game) => enterDigit(game, 5)],
    ['Erase', eraseCell],
  ])('keeps a given and shows M2 until the next action: %s', (_, change) => {
    const refused = change(selectCell(newGame(), 0));
    expect(boardView(refused)).toEqual(boardView(selectCell(newGame(), 0)));
    expect(statusText(refused)).toBe(M2);
    expect(statusText(selectCell(refused, 2))).toBe('');
  });
});

describe('conflicts (AC9)', () => {
  it.each([
    ['row', 6, 5, [0, 6], 'row'],
    ['column', 6, 2, [6, 60], 'column'],
    ['box', 2, 6, [2, 9], 'box'],
    ['row and column', 8, 5, [0, 8, 71], 'row'],
    ['row and box', 2, 3, [1, 2], 'row'],
    ['column and box', 2, 8, [2, 20], 'column'],
  ])('marks every cell of a repeat in a %s and names the first match', (_, cell, digit, marked, unit) => {
    const game = play(newGame(), [cell, digit]);
    expect(digitAt(game, cell)).toBe(digit);
    expect(cellsWith(game, 'conflict')).toEqual(marked);
    expect(statusText(game)).toBe(`${digit} repeats in this ${unit}.`);
  });

  it('removes the marks and M4 when the repeat is erased, replaced, or changed at its other end', () => {
    const repeated = play(newGame(), [2, 1], [3, 1]);
    expect(cellsWith(repeated, 'conflict')).toContain(2);
    const fixed = [eraseCell(repeated), enterDigit(repeated, 6), eraseCell(selectCell(repeated, 2))];
    // Cell 12 is a given 1 in the same column and box as cell 3, so the last one still has that repeat.
    expect(fixed.map((game) => cellsWith(game, 'conflict'))).toEqual([[], [], [3, 12]]);
    expect(fixed.map(statusText)).toEqual(['', '', '1 repeats in this column.']);
  });

  it('keeps M4 while moving around, but only for the latest digit', () => {
    const repeated = play(newGame(), [6, 5]);
    expect(statusText(selectCell(repeated, 40))).toBe('5 repeats in this row.');
    const later = play(repeated, [40, 5]);
    expect(cellsWith(later, 'conflict')).toEqual([0, 6]);
    expect(statusText(later)).toBe('');
  });

  it('shows M2 before M4, and M4 again after the next selection (AC15)', () => {
    const refused = eraseCell(selectCell(play(newGame(), [6, 5]), 0));
    expect(statusText(refused)).toBe(M2);
    expect(statusText(selectCell(refused, 40))).toBe('5 repeats in this row.');
  });

  it('never marks a wrong digit that does not repeat', () => {
    const game = play(newGame(), [2, 1]);
    expect(SOLUTION[2]).not.toBe(1);
    expect(cellsWith(game, 'conflict')).toEqual([]);
    expect(statusText(game)).toBe('');
  });
});

describe('a full board', () => {
  it('shows M5 for a conflict, before M4 and after M2, and play continues (AC10, AC15)', () => {
    const full = fillBoard({ 78: 2 });
    expect(isSolved(full)).toBe(false);
    expect(statusText(play(full, [78, 3]))).toBe(M5);
    expect(statusText(full)).toBe(M5);
    expect(statusText(selectCell(full, 40))).toBe(M5);
    expect(statusText(eraseCell(selectCell(full, 0)))).toBe(M2);
    expect(statusText(eraseCell(selectCell(full, 78)))).toBe('');

    const corrected = play(full, [78, SOLUTION[78]]);
    expect(isSolved(corrected)).toBe(true);
    expect(statusText(corrected)).toBe('');
  });

  it('is solved only when full and without repeats', () => {
    expect(isSolved(newGame())).toBe(false);
    const oneEmpty = fillBoard({ 78: 0 });
    expect(cellsOf(oneEmpty).flatMap(({ digit }, cell) => (digit === 0 ? [cell] : []))).toEqual([78]);
    expect(isSolved(oneEmpty)).toBe(false);
    expect(isSolved(fillBoard())).toBe(true);
  });

  it('comes back unchanged from every change once solved (AC11)', () => {
    for (const cell of [0, 78]) {
      const solved = selectCell(fillBoard(), cell);
      expect(enterDigit(solved, 9)).toBe(solved);
      expect(eraseCell(solved)).toBe(solved);
    }
  });
});
