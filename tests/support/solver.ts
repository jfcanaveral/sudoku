/**
 * A second opinion on generated puzzles. It shares no code or method with `src/core/`, so that a bug there cannot
 * hide here. Sudoku is treated as an exact cover problem: a choice is "this digit in this cell", and each group
 * (a cell, or a digit within a row, column or box) must end up with exactly one choice.
 */
type Groups = Map<string, Set<number>>;

const groupsOf = Array.from({ length: 729 }, (_, choice) => {
  const cell = Math.floor(choice / 9);
  const digit = (choice % 9) + 1;
  const row = Math.floor(cell / 9);
  const col = cell % 9;
  const box = Math.floor(row / 3) * 3 + Math.floor(col / 3);
  return [`cell:${cell}`, `row${row}:${digit}`, `col${col}:${digit}`, `box${box}:${digit}`];
});

/** Groups still to be filled, with their remaining choices. Undefined when two givens clash. */
function start(givens: readonly number[]): Groups | undefined {
  const groups: Groups = new Map();
  groupsOf.forEach((names, choice) => {
    for (const name of names) groups.set(name, (groups.get(name) ?? new Set()).add(choice));
  });
  for (const [cell, digit] of givens.entries()) {
    if (digit === 0) continue;
    const choice = cell * 9 + digit - 1;
    if (!groups.get(`cell:${cell}`)?.has(choice)) return undefined;
    choose(groups, choice);
  }
  return groups;
}

function rule(groups: Groups, choice: number): void {
  for (const name of groupsOf[choice]) groups.get(name)?.delete(choice);
}

function choose(groups: Groups, choice: number): void {
  for (const name of groupsOf[choice]) {
    for (const other of [...(groups.get(name) ?? [])]) rule(groups, other);
    groups.delete(name);
  }
}

/** Every solution, up to `limit`. There is no step limit, so the count is certain. */
export function findAllSolutions(givens: readonly number[], limit = 2): number[][] {
  const found: number[][] = [];
  const search = (groups: Groups, grid: readonly number[]): void => {
    if (groups.size === 0) {
      found.push([...grid]);
      return;
    }
    const tightest = [...groups.values()].reduce((best, group) => (group.size < best.size ? group : best));
    for (const choice of tightest) {
      if (found.length >= limit) return;
      const next: Groups = new Map([...groups].map(([name, group]) => [name, new Set(group)]));
      choose(next, choice);
      search(next, grid.map((digit, cell) => (cell === Math.floor(choice / 9) ? (choice % 9) + 1 : digit)));
    }
  };
  const groups = start(givens);
  if (groups) search(groups, givens);
  return found;
}

/** Keeps only `keep` in every group that holds all of `within`. Returns whether anything was removed. */
function narrow(groups: Groups, within: readonly number[], keep: readonly number[]): boolean {
  const shared = groupsOf[within[0]].filter((name) => within.every((choice) => groupsOf[choice].includes(name)));
  const surplus = shared.flatMap((name) => [...(groups.get(name) ?? [])]).filter((choice) => !keep.includes(choice));
  for (const choice of surplus) rule(groups, choice);
  return surplus.length > 0;
}

/** A digit's places in one line or box all lie in another: it goes nowhere else in that other one. */
function lockedCandidates(groups: Groups): boolean {
  return [...groups.values()].some((group) => narrow(groups, [...group], [...group]));
}

/**
 * Two cells with the same two digits (naked), or two digits of one unit with the same two cells (hidden).
 * Either way the four choices form a square, and the groups along its other two sides hold nothing else.
 */
function pairs(groups: Groups): boolean {
  const twos = [...groups].filter(([, group]) => group.size === 2);
  return twos.some(([nameA, groupA], index) =>
    twos.slice(index + 1).some(([nameB, groupB]) => {
      if (nameA.split(':')[0] !== nameB.split(':')[0]) return false;
      const [a1, a2] = [...groupA].sort((x, y) => x - y);
      const [b1, b2] = [...groupB].sort((x, y) => x - y);
      const sameDigits = a1 % 9 === b1 % 9 && a2 % 9 === b2 % 9;
      const sameCells = Math.floor(a1 / 9) === Math.floor(b1 / 9) && Math.floor(a2 / 9) === Math.floor(b2 / 9);
      if (nameA.startsWith('cell') ? !sameDigits : !sameCells) return false;
      const first = narrow(groups, [a1, b1], [a1, b1]);
      return narrow(groups, [a2, b2], [a2, b2]) || first;
    }),
  );
}

/** Whether the puzzle can be solved without guessing, by singles alone or by the Medium techniques (AC3). */
export function solvableBy(techniques: 'singles' | 'medium', givens: readonly number[]): boolean {
  const groups = start(givens);
  if (!groups) return false;
  while (groups.size > 0) {
    const single = [...groups.values()].find((group) => group.size === 1);
    if (single) choose(groups, [...single][0]);
    else if (techniques === 'singles' || !(lockedCandidates(groups) || pairs(groups))) return false;
  }
  return true;
}
