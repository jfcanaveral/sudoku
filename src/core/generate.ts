import {
  ALL_DIGITS,
  bitOf,
  BOXES,
  COLUMNS,
  countDigits,
  DIGITS,
  findSolutions,
  hasOneSolution,
  optionsAt,
  PEERS,
  ROWS,
  UNITS,
} from './grid';
import type { Grid } from './grid';

export const LEVELS = ['easy', 'medium', 'hard'] as const;
export type Level = (typeof LEVELS)[number];

/** A number from 0 up to but not including 1, like `Math.random`. */
export type Random = () => number;

/** The digits still possible in each cell, as bits. 0 once the cell is solved. */
type Candidates = number[];

/** One solving step. Returns whether it changed anything. */
type Technique = (candidates: Candidates) => boolean;

interface LevelRule {
  /** A given is removed only while this stays true. */
  readonly keeps: (givens: Grid) => boolean;
  readonly minGivens: number;
  readonly accepts: (givens: Grid) => boolean;
}

const EMPTY: Grid = new Array<number>(81).fill(0);
const MAX_ATTEMPTS = 60;

/** Each row or column with each box it crosses, in both directions. */
const CROSSINGS = [...ROWS, ...COLUMNS].flatMap((line) =>
  BOXES.filter((box) => box.some((cell) => line.includes(cell))).flatMap((box) => [
    { from: line, to: box },
    { from: box, to: line },
  ]),
).map(({ from, to }) => ({
  outside: from.filter((cell) => !to.includes(cell)),
  shared: from.filter((cell) => to.includes(cell)),
  rest: to.filter((cell) => !from.includes(cell)),
}));

function solveCell(candidates: Candidates, cell: number, digitBit: number): void {
  candidates[cell] = 0;
  remove(candidates, PEERS[cell], digitBit);
}

function remove(candidates: Candidates, cells: readonly number[], digits: number): boolean {
  let changed = false;
  for (const cell of cells) {
    if ((candidates[cell] & digits) === 0) continue;
    candidates[cell] &= ~digits;
    changed = true;
  }
  return changed;
}

function placesFor(candidates: Candidates, unit: readonly number[], digits: number): number[] {
  return unit.filter((cell) => (candidates[cell] & digits) !== 0);
}

/** A cell with one possible digit. */
function nakedSingle(candidates: Candidates): boolean {
  const cell = candidates.findIndex((options) => countDigits(options) === 1);
  if (cell === -1) return false;
  solveCell(candidates, cell, candidates[cell]);
  return true;
}

/** A digit with one possible place in a unit. */
function hiddenSingle(candidates: Candidates): boolean {
  for (const unit of UNITS) {
    let once = 0;
    let twice = 0;
    for (const cell of unit) {
      twice |= once & candidates[cell];
      once |= candidates[cell];
    }
    const single = once & ~twice;
    if (single === 0) continue;
    const digitBit = single & -single;
    solveCell(candidates, placesFor(candidates, unit, digitBit)[0], digitBit);
    return true;
  }
  return false;
}

/** Digits whose places in one unit all lie in a second one cannot go elsewhere in the second. */
function lockedCandidates(candidates: Candidates): boolean {
  const union = (cells: readonly number[]): number => cells.reduce((all, cell) => all | candidates[cell], 0);
  return CROSSINGS.some(({ outside, shared, rest }) => remove(candidates, rest, union(shared) & ~union(outside)));
}

/** Two cells of a unit with the same two digits: no other cell of the unit can have them. */
function nakedPair(candidates: Candidates): boolean {
  return UNITS.some((unit) =>
    unit.some((cell) => {
      const digits = candidates[cell];
      if (countDigits(digits) !== 2) return false;
      const pair = unit.filter((other) => candidates[other] === digits);
      return pair.length === 2 && remove(candidates, unit.filter((other) => !pair.includes(other)), digits);
    }),
  );
}

/** Two digits of a unit with the same two places: those cells can have no other digit. */
function hiddenPair(candidates: Candidates): boolean {
  return UNITS.some((unit) => {
    const pairs = DIGITS.map((digit) => ({ digit, places: placesFor(candidates, unit, bitOf(digit)) })).filter(
      ({ places }) => places.length === 2,
    );
    return pairs.some((low, index) =>
      pairs.slice(index + 1).some((high) => {
        if (low.places[0] !== high.places[0] || low.places[1] !== high.places[1]) return false;
        return remove(candidates, low.places, ALL_DIGITS & ~(bitOf(low.digit) | bitOf(high.digit)));
      }),
    );
  });
}

const SINGLES: readonly Technique[] = [nakedSingle, hiddenSingle];
const MEDIUM_TECHNIQUES: readonly Technique[] = [...SINGLES, lockedCandidates, nakedPair, hiddenPair];

/** Expects a puzzle that has a solution: a solved cell and a cell with no option left look the same here. */
function solvableWith(techniques: readonly Technique[], givens: Grid): boolean {
  const candidates = givens.map((digit, cell) => (digit === 0 ? optionsAt(givens, cell) : 0));
  while (candidates.some((options) => options !== 0)) {
    if (!techniques.some((technique) => technique(candidates))) return false;
  }
  return true;
}

const RULES: Readonly<Record<Level, LevelRule>> = {
  easy: {
    keeps: (givens) => solvableWith(SINGLES, givens),
    minGivens: 36,
    accepts: () => true,
  },
  medium: {
    keeps: (givens) => solvableWith(MEDIUM_TECHNIQUES, givens),
    minGivens: 0,
    accepts: (givens) => !solvableWith(SINGLES, givens),
  },
  hard: {
    keeps: (givens) => hasOneSolution(givens),
    minGivens: 0,
    accepts: (givens) => !solvableWith(MEDIUM_TECHNIQUES, givens),
  },
};

const FALLBACKS: Readonly<Record<Level, string>> = {
  easy: '000000020000574983300060150240100600000092001069400800804319500051026400006040008',
  medium: '060003040000401006900006007000040500004100090800009600000520800070000000300000079',
  hard: '207000300000009500900501004000400000015800030830060001500040000000000100060000078',
};

function shuffled<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let last = result.length - 1; last > 0; last -= 1) {
    const pick = Math.floor(random() * (last + 1));
    [result[last], result[pick]] = [result[pick], result[last]];
  }
  return result;
}

function attempt({ keeps, minGivens, accepts }: LevelRule, random: Random): Grid | undefined {
  const full = findSolutions(EMPTY, 1, undefined, () => shuffled(DIGITS, random)).solutions[0];
  if (!full) return undefined;
  const givens = [...full];
  let count = givens.length;
  for (const cell of shuffled([...givens.keys()], random)) {
    if (count === minGivens) break;
    givens[cell] = 0;
    if (keeps(givens)) count -= 1;
    else givens[cell] = full[cell];
  }
  return accepts(givens) && hasOneSolution(givens) ? givens : undefined;
}

/** Swapping digits for one another changes neither the number of solutions nor the level. */
function relabelled(puzzle: string, random: Random): Grid {
  const labels = [0, ...shuffled(DIGITS, random)];
  return [...puzzle].map((digit) => labels[Number(digit)]);
}

/** The givens of a new puzzle. After `maxAttempts` rejected puzzles it uses a built-in one, so it always ends. */
export function generatePuzzle(level: Level, random: Random = Math.random, maxAttempts = MAX_ATTEMPTS): Grid {
  for (let tries = 0; tries < maxAttempts; tries += 1) {
    const givens = attempt(RULES[level], random);
    if (givens) return givens;
  }
  return relabelled(FALLBACKS[level], random);
}
