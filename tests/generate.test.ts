import { describe, expect, it } from 'vitest';
import { generatePuzzle, LEVELS, type Level } from '../src/core/generate';
import { hasOneSolution, UNITS } from '../src/core/grid';
import { findAllSolutions, solvableBy } from './support/solver';

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

// The example puzzle from Wikipedia's Sudoku article, with its published solution.
const KNOWN = parse('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
const KNOWN_SOLUTION = parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179');

function parse(text: string): number[] {
  return [...text].map(Number);
}

function withDigit(grid: readonly number[], at: number, digit: number): number[] {
  return grid.map((old, cell) => (cell === at ? digit : old));
}

/** Repeatable randomness (mulberry32): a failure names its seed. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** 136: without locked candidates from a box to a line, this Hard puzzle would only be Medium. */
const SEEDS = [...Array.from({ length: 100 }, (_, i) => i + 1), 136];

const MAX_MS = 250;

/**
 * The time to make a puzzle. When it is over the limit, the same work is timed again, at most twice, and the fastest
 * run counts: one run can only be slower than another because of other work on the computer, or because the engine is
 * warming up.
 */
function timePuzzle(level: Level, seed: number): { givens: readonly number[]; ms: number } {
  let givens: readonly number[] = [];
  let ms = Infinity;
  for (let run = 0; run < 3 && ms >= MAX_MS; run += 1) {
    const started = performance.now();
    givens = generatePuzzle(level, seeded(seed));
    ms = Math.min(ms, performance.now() - started);
  }
  return { givens, ms };
}

function expectValidPuzzle(level: Level, givens: readonly number[], label: string): void {
  const solutions = findAllSolutions(givens);
  expect(solutions, `${label}: solutions`).toHaveLength(1);
  for (const unit of UNITS) {
    expect(unit.map((cell) => solutions[0][cell]).sort(), `${label}: unit`).toEqual(DIGITS);
  }
  expect(givens.every((digit, cell) => digit === 0 || digit === solutions[0][cell]), `${label}: givens`).toBe(true);
  expect(hasOneSolution(givens), `${label}: accepted again when loaded`).toBe(true);
  expect(
    { singles: solvableBy('singles', givens), medium: solvableBy('medium', givens) },
    `${label}: level`,
  ).toEqual({ singles: level === 'easy', medium: level !== 'hard' });
  if (level === 'easy') expect(givens.filter(Boolean), `${label}: givens left`).toHaveLength(36);
}

describe('test solver', () => {
  it('finds the published solution of a known puzzle', () => {
    expect(findAllSolutions(KNOWN)).toEqual([KNOWN_SOLUTION]);
    expect(solvableBy('singles', KNOWN)).toBe(true);
  });
});

describe('UNITS', () => {
  it('is the 9 rows, 9 columns and 9 boxes', () => {
    expect(UNITS).toHaveLength(27);
    expect(UNITS[0]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(UNITS[9]).toEqual([0, 9, 18, 27, 36, 45, 54, 63, 72]);
    expect(UNITS[26]).toEqual([60, 61, 62, 69, 70, 71, 78, 79, 80]);
  });
});

describe('hasOneSolution', () => {
  // Swapping 6 and 7 in these four cells gives the second solution.
  const twoSolutions = KNOWN_SOLUTION.map((digit, cell) => ([3, 4, 30, 31].includes(cell) ? 0 : digit));

  it('accepts exactly one solution', () => {
    expect(hasOneSolution(KNOWN)).toBe(true);
    expect(hasOneSolution(KNOWN_SOLUTION)).toBe(true);
  });

  it('rejects several solutions, none, and clashing givens', () => {
    expect(hasOneSolution(new Array<number>(81).fill(0))).toBe(false);
    expect(hasOneSolution(withDigit(KNOWN, 2, 1))).toBe(false);
    expect(hasOneSolution(withDigit(KNOWN_SOLUTION, 0, 3))).toBe(false);
  });

  it('counts running out of steps as not unique', () => {
    // One solution, but far more than the default number of steps are needed to prove it.
    const slow = parse('000000000000003085001020000000507000004000100090000000500000073002010000000040009');
    expect(hasOneSolution(slow, Infinity)).toBe(true);
    expect(hasOneSolution(slow)).toBe(false);
  });

  it('never accepts two solutions, wherever the steps run out', () => {
    for (let maxSteps = 0; maxSteps <= 20; maxSteps += 1) {
      expect(hasOneSolution(twoSolutions, maxSteps), `${maxSteps} steps`).toBe(false);
    }
  });
});

describe.each(LEVELS)('generatePuzzle: %s', (level) => {
  it('makes 101 puzzles with one solution at the right level, each within 250 ms (AC2, AC3, AC4)', () => {
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const { givens, ms } = timePuzzle(level, seed);
      expect(ms, `seed ${seed}: ms`).toBeLessThan(MAX_MS);
      expectValidPuzzle(level, givens, `seed ${seed}`);
      seen.add(givens.join(''));
    }
    expect(seen.size).toBe(SEEDS.length);
  }, 60_000);

  it('repeats a puzzle from the same randomness', () => {
    expect(generatePuzzle(level, seeded(7))).toEqual(generatePuzzle(level, seeded(7)));
  });

  it('falls back to a valid built-in puzzle, as stored and relabelled, when no attempt succeeds', () => {
    // Randomness just below 1 leaves the digits in their stored order.
    const stored = generatePuzzle(level, () => 1 - Number.EPSILON, 0);
    expectValidPuzzle(level, stored, 'as stored');
    const layout = stored.map(Boolean);
    for (let seed = 1; seed <= 20; seed += 1) {
      const relabelled = generatePuzzle(level, seeded(seed), 0);
      expect(relabelled.map(Boolean), `seed ${seed}`).toEqual(layout);
      expect(relabelled, `seed ${seed}`).not.toEqual(stored);
      expectValidPuzzle(level, relabelled, `seed ${seed}`);
    }
  });
});
