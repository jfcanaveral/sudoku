/** 81 digits, row by row. 0 is an empty cell. */
export type Grid = readonly number[];

const NINE = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export const DIGITS: readonly number[] = NINE.map((index) => index + 1);
export const ROWS: readonly (readonly number[])[] = NINE.map((row) => NINE.map((col) => row * 9 + col));
export const COLUMNS: readonly (readonly number[])[] = NINE.map((col) => NINE.map((row) => row * 9 + col));
export const BOXES: readonly (readonly number[])[] = NINE.map((box) =>
  NINE.map((index) => (Math.floor(box / 3) * 3 + Math.floor(index / 3)) * 9 + (box % 3) * 3 + (index % 3)),
);
export const UNITS: readonly (readonly number[])[] = [...ROWS, ...COLUMNS, ...BOXES];

/** For each cell, the 20 others that share a row, column or box with it. */
export const PEERS: readonly (readonly number[])[] = Array.from({ length: 81 }, (_, cell) => {
  const shared = UNITS.filter((unit) => unit.includes(cell)).flat();
  return [...new Set(shared)].filter((other) => other !== cell);
});

const UNITS_OF: readonly (readonly number[])[] = Array.from({ length: 81 }, (_, cell) =>
  UNITS.flatMap((unit, index) => (unit.includes(cell) ? [index] : [])),
);

/** Sets of digits are stored as 9 bits, because the searches below run thousands of times per puzzle. */
export const ALL_DIGITS = 0b111_111_111;

export function bitOf(digit: number): number {
  return digit === 0 ? 0 : 1 << (digit - 1);
}

export function countDigits(set: number): number {
  let count = 0;
  for (let rest = set; rest !== 0; rest &= rest - 1) count += 1;
  return count;
}

/** The digits that no peer of the cell already has. */
export function optionsAt(grid: Grid, cell: number): number {
  let used = 0;
  for (const peer of PEERS[cell]) used |= bitOf(grid[peer]);
  return ALL_DIGITS & ~used;
}

const MAX_STEPS = 5_000;

export interface SearchResult {
  readonly solutions: readonly Grid[];
  /** False when the steps ran out, so there may be more solutions than were found. */
  readonly finished: boolean;
}

/**
 * Looks for up to `limit` solutions, always filling the cell with the fewest options.
 * `digitOrder` is asked at each cell, so a random order gives a random solution.
 */
export function findSolutions(
  givens: Grid,
  limit: number,
  maxSteps = MAX_STEPS,
  digitOrder: () => readonly number[] = () => DIGITS,
): SearchResult {
  const grid = [...givens];
  // The digits already in each unit, kept up to date so that a step does not have to look them up again.
  const used = UNITS.map((unit) => unit.reduce((digits, cell) => digits | bitOf(givens[cell]), 0));
  const solutions: Grid[] = [];
  let steps = 0;

  const search = (): void => {
    steps += 1;
    if (steps > maxSteps) return;
    let target = -1;
    let options = 0;
    let fewest = 10;
    for (let cell = 0; cell < 81 && fewest > 1; cell += 1) {
      if (grid[cell] !== 0) continue;
      const [row, col, box] = UNITS_OF[cell];
      const open = ALL_DIGITS & ~(used[row] | used[col] | used[box]);
      const count = countDigits(open);
      if (count < fewest) [target, options, fewest] = [cell, open, count];
    }
    if (target === -1) {
      solutions.push([...grid]);
      return;
    }
    for (const digit of digitOrder()) {
      if ((options & bitOf(digit)) === 0) continue;
      grid[target] = digit;
      for (const unit of UNITS_OF[target]) used[unit] |= bitOf(digit);
      search();
      for (const unit of UNITS_OF[target]) used[unit] &= ~bitOf(digit);
      if (solutions.length >= limit || steps > maxSteps) break;
    }
    grid[target] = 0;
  };

  const clash = givens.some((digit, cell) => (bitOf(digit) & ~optionsAt(givens, cell)) !== 0);
  if (!clash) search();
  return { solutions, finished: steps <= maxSteps };
}

/**
 * Whether the puzzle has exactly one solution. Running out of steps counts as "no": the search may have missed a
 * second solution. The generator and the loader of saved games must both use this with the default limit.
 * Expects 81 whole numbers from 0 to 9: the loader checks that first.
 */
export function hasOneSolution(givens: Grid, maxSteps = MAX_STEPS): boolean {
  const { solutions, finished } = findSolutions(givens, 2, maxSteps);
  return finished && solutions.length === 1;
}
