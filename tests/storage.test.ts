// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';

const KEY = 'sudoku.game';

const parse = (text: string): number[] => [...text].map(Number);

// The example puzzle from Wikipedia's Sudoku article, with its published solution.
const PUZZLE = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const SOLUTION = '534678912672195348198342567859761423426853791713924856961537284287419635345286179';
const GIVENS = parse(PUZZLE);
/** The same puzzle with other digits, for the game that starts when nothing usable is saved. */
const OTHER = GIVENS.map((digit) => (digit === 0 ? 0 : (digit % 9) + 1));
const NONE = '0'.repeat(81);
const NO_NOTES = Array<number>(81).fill(0);

const { generatePuzzle } = vi.hoisted(() => ({ generatePuzzle: vi.fn<(level: string) => number[]>() }));
vi.mock('../src/core/generate', async (original) => ({ ...(await original<object>()), generatePuzzle }));

const find = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
const cells = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="gridcell"]')];
const names = (): (string | null)[] => cells().map((el) => el.getAttribute('aria-label'));
const digits = (): number[] => cells().map((el) => Number(el.textContent));
const time = (): string | null => find('#time').textContent;
const status = (): string | null => find('#status').textContent;
const paused = (): boolean => cells().length === 0 && document.getElementById('resume') !== null;
const saved = (): Record<string, unknown> => JSON.parse(localStorage.getItem(KEY)!) as Record<string, unknown>;

/** `text` with the characters at some places replaced. */
const put = (text: string, changes: Record<number, string>): string =>
  [...text].map((old, at) => changes[at] ?? old).join('');

const notesAt = (changes: Record<number, unknown>): unknown[] => NO_NOTES.map((none, at) => changes[at] ?? none);

/** A valid saved game, with the given fields replaced. */
const gameWith = (changes: object = {}): string =>
  JSON.stringify({ v: 1, level: 'medium', givens: PUZZLE, entries: NONE, notes: NO_NOTES, elapsedMs: 61_000, ...changes });

function type(cell: number, keys: string): void {
  cells()[cell].focus();
  for (const key of keys) cells()[cell].dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

function solve(): void {
  for (const [cell, digit] of GIVENS.entries()) if (digit === 0) type(cell, SOLUTION[cell]);
}

function startGame(level: string, givens: number[]): void {
  generatePuzzle.mockReturnValue(givens);
  find('#new-game').click();
  find(`#new-game-dialog [value="${level}"]`).click();
  find('#new-game-form [type="submit"]').click();
}

function setHidden(hidden: boolean): void {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
}

let cleanUp: (() => void)[] = [];

/** Ends the page without any event, as a crash does. */
function crash(): void {
  vi.clearAllTimers();
  for (const remove of cleanUp) remove();
  cleanUp = [];
}

async function load(): Promise<void> {
  document.head.replaceChildren();
  document.body.replaceChildren(new DOMParser().parseFromString(html, 'text/html').querySelector('main')!);
  vi.resetModules();
  await import('../src/main');
}

async function reload(): Promise<void> {
  window.dispatchEvent(new Event('pagehide'));
  crash();
  await load();
}

/** Fails the test on a console message or an error that nothing caught. */
function expectSilence(): () => void {
  const problem = vi.fn();
  for (const name of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, name).mockImplementation(problem);
  window.addEventListener('error', problem);
  return () => {
    window.removeEventListener('error', problem);
    expect(problem).not.toHaveBeenCalled();
  };
}

beforeEach(() => {
  vi.useFakeTimers(); // Also replaces performance.now(), so the time passes only when a test says so.
  localStorage.clear();
  setHidden(false);
  // Each load leaves listeners on the window and the document. A page that has gone must not save its game any more.
  for (const target of [window, document]) {
    const add = target.addEventListener.bind(target) as (...args: unknown[]) => void;
    const remove = target.removeEventListener.bind(target) as (...args: unknown[]) => void;
    vi.spyOn(target, 'addEventListener').mockImplementation((...args: unknown[]) => {
      cleanUp.push(() => remove(...args));
      add(...args);
    });
  }
  let opener: Element | null = null;
  HTMLDialogElement.prototype.showModal = function showModal() {
    opener = document.activeElement;
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    (opener as HTMLElement).focus();
  };
  generatePuzzle.mockReset().mockReturnValue(GIVENS);
});

afterEach(() => {
  crash();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('what is saved, and when (AC39)', () => {
  it('saves the puzzle as soon as it appears, in the planned format', async () => {
    await load();
    expect(saved()).toEqual({ v: 1, level: 'easy', givens: PUZZLE, entries: NONE, notes: NO_NOTES, elapsedMs: 0 });
  });

  it('saves every change: a digit, notes, erase, undo and a new game', async () => {
    await load();
    type(2, '4');
    expect(saved().entries).toBe(put(NONE, { 2: '4' }));
    type(3, 'n16');
    expect(saved().notes).toEqual(notesAt({ 3: 0b100_001 }));
    find('#undo').click();
    expect(saved().notes).toEqual(notesAt({ 3: 0b1 }));
    type(2, '0');
    expect(saved().entries).toBe(NONE);
    startGame('hard', OTHER);
    expect(saved()).toMatchObject({ level: 'hard', givens: OTHER.join(''), notes: NO_NOTES, elapsedMs: 0 });
  });

  it.each([
    ['Pause', () => find('#pause').click()],
    ['the window losing focus', () => window.dispatchEvent(new Event('blur'))],
    ['the page going away', () => window.dispatchEvent(new Event('pagehide'))],
    [
      'the tab being hidden',
      () => {
        setHidden(true);
        document.dispatchEvent(new Event('visibilitychange'));
      },
    ],
  ])('saves the time on %s, as a whole number, but not on each tick', async (_, leave) => {
    await load();
    const write = vi.spyOn(Storage.prototype, 'setItem');
    vi.advanceTimersByTime(12_300);
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 0.7);
    expect(write).not.toHaveBeenCalled();
    leave();
    expect(write).toHaveBeenCalledOnce();
    expect(saved().elapsedMs).toBe(12_300);
  });
});

describe('an unsolved game after a reload (AC29, AC39)', () => {
  it('opens paused without drawing the board, and Resume brings back everything but undo, selection and Notes mode', async () => {
    await load();
    startGame('medium', GIVENS.map((digit) => (digit === 0 ? 0 : 10 - digit)));
    type(2, '4');
    type(3, 'n16');
    type(5, 'n8');
    const before = names();
    vi.advanceTimersByTime(65_000);
    generatePuzzle.mockClear();

    const drawn = vi.spyOn(Element.prototype, 'setAttribute');
    await reload();
    expect(drawn.mock.calls.filter(([name]) => name === 'aria-label' || name === 'aria-readonly')).toEqual([]);
    expect(generatePuzzle).not.toHaveBeenCalled();
    expect(paused()).toBe(true);
    expect(find('#app').hidden).toBe(false);
    expect(status()).toBe('');
    expect(find('#level').textContent).toBe('Medium');
    vi.advanceTimersByTime(4000);
    expect(time()).toBe('1:05');

    find('#resume').click();
    expect(names()).toEqual(before);
    expect(document.activeElement).toBe(cells()[3]); // Empty but for its notes.
    expect(cells().filter((el) => el.matches('[aria-selected="true"]'))).toEqual([cells()[3]]);
    expect(find('#notes').getAttribute('aria-pressed')).toBe('false');
    expect(find('#undo').getAttribute('aria-disabled')).toBe('true');
    find('#undo').click();
    expect(names()).toEqual(before);
    vi.advanceTimersByTime(1000);
    expect(time()).toBe('1:06');
  });

  it.each([
    ['running', () => {}],
    ['paused', () => find('#pause').click()],
  ])('opens paused with no entries, when it was %s', async (_, before) => {
    await load();
    vi.advanceTimersByTime(3000);
    before();
    await reload();
    expect(paused()).toBe(true);
    expect(time()).toBe('0:03');
    find('#resume').click();
    expect(digits()).toEqual(GIVENS);
    expect(document.activeElement).toBe(cells()[2]);
  });

  it('has nothing of the puzzle anywhere in the document before Resume: it is the same for any puzzle and any moves', async () => {
    const pages: string[] = [];
    for (const changes of [
      {},
      { givens: OTHER.join(''), entries: put(NONE, { 2: '6', 5: '9' }), notes: notesAt({ 3: 0b100_001, 6: 0b10 }) },
    ]) {
      crash();
      localStorage.setItem(KEY, gameWith(changes));
      await load();
      expect(paused()).toBe(true);
      expect(time()).toBe('1:01'); // Both are the saved game, not a new one.
      pages.push(document.documentElement.outerHTML);
    }
    expect(pages[1]).toBe(pages[0]);
  });

  it.each([
    ['a Hard game', { level: 'hard' }, 'Hard', '1:01'],
    ['all nine notes in every empty cell', { notes: GIVENS.map((digit) => (digit === 0 ? 511 : 0)) }, 'Medium', '1:01'],
    ['more than one hour', { elapsedMs: 3_754_000 }, 'Medium', '1:02:34'],
    ['no time yet', { elapsedMs: 0 }, 'Medium', '0:00'],
  ])('opens a valid game with %s', async (_, changes, level, shown) => {
    localStorage.setItem(KEY, gameWith(changes));
    await load();
    expect(paused()).toBe(true);
    expect(generatePuzzle).not.toHaveBeenCalled();
    expect(find('#level').textContent).toBe(level);
    expect(time()).toBe(shown);
    find('#resume').click();
    const empty = 'notes' in changes ? 'notes 1, 2, 3, 4, 5, 6, 7, 8, 9' : 'empty';
    expect(names().map((name) => name?.replace(/^Row \d, column \d, /, ''))).toEqual(
      GIVENS.map((digit) => (digit === 0 ? empty : `${digit}, given`)),
    );
  });

  it('opens at the last saved time after a crash', async () => {
    await load();
    vi.advanceTimersByTime(3000);
    type(2, '4');
    vi.advanceTimersByTime(8000);
    crash();
    await load();
    expect(time()).toBe('0:03');
    find('#resume').click();
    expect(cells()[2].textContent).toBe('4');
  });

  it('keeps the time through several reloads', async () => {
    await load();
    for (let round = 0; round < 3; round += 1) {
      vi.advanceTimersByTime(2000);
      await reload();
      find('#resume').click();
    }
    expect(time()).toBe('0:06');
  });

  it('marks a repeat again on a full board, does not name it again, and focuses the first cell (C3, I1)', async () => {
    const entries = put(SOLUTION, Object.fromEntries(GIVENS.map((digit, cell) => [cell, digit ? '0' : SOLUTION[cell]])));
    localStorage.setItem(KEY, gameWith({ entries: put(entries, { 2: '1' }) }));
    await load();
    expect(paused()).toBe(true);
    find('#resume').click();
    expect(document.activeElement).toBe(cells()[0]);
    expect(cells().filter((el) => el.tabIndex === 0)).toEqual([cells()[0]]);
    expect(cells()[2].getAttribute('aria-invalid')).toBe('true');
    expect(status()).toBe('Board full, but some numbers repeat.');

    localStorage.setItem(KEY, gameWith({ entries: put(NONE, { 2: '5' }) }));
    crash();
    await load();
    find('#resume').click();
    expect(cells()[2].getAttribute('aria-invalid')).toBe('true');
    expect(status()).toBe('');
  });
});

describe('a solved game after a reload (AC29)', () => {
  it('opens solved, with its time and no pause, and New game works', async () => {
    await load();
    vi.advanceTimersByTime(65_000);
    solve();
    const panel = find('#solved').outerHTML;
    await reload();
    expect(digits()).toEqual(parse(SOLUTION));
    expect(find('#solved').outerHTML).toBe(panel);
    expect(find('#solved').hidden).toBe(false);
    expect(find('#pad').hidden).toBe(true);
    expect(status()).toBe('');
    vi.advanceTimersByTime(3000);
    expect(time()).toBe('1:05');
    type(2, '9');
    expect(digits()).toEqual(parse(SOLUTION));

    startGame('hard', OTHER);
    expect(digits()).toEqual(OTHER);
    expect(saved().level).toBe('hard');
  });
});

/** 5,000 steps are not enough to search it: the slowest of the crafted puzzles that were tried. */
const HOSTILE = '000090000000501000004068000000870000000005003000900008000000004000400000798000000';

describe('a saved game that cannot be used (AB1, AB2)', () => {
  const markup = '<img src=x onerror=alert(1)>';
  it.each([
    ['nothing', ''],
    ['no JSON', '{"v":1,'],
    ['markup', markup],
    ['null', 'null'],
    ['a number', '1'],
    ['a text', '"easy"'],
    ['a list', '[]'],
    ['an empty object', '{}'],
    ['fields only on the prototype', `{"__proto__":${gameWith()}}`],
    ['too long', gameWith() + ' '.repeat(1000)],
    ['very long', '['.repeat(1_000_000)],
    ['another version', gameWith({ v: 2 })],
    ['a version as text', gameWith({ v: '1' })],
    ['an unknown level', gameWith({ level: 'expert' })],
    ['a level that every object has', gameWith({ level: 'constructor' })],
    ['markup as level', gameWith({ level: markup })],
    ['a level in a list', gameWith({ level: ['easy'] })],
    ['80 givens', gameWith({ givens: PUZZLE.slice(1) })],
    ['82 givens', gameWith({ givens: `${PUZZLE}0` })],
    ['a line end after the givens', gameWith({ givens: `${PUZZLE}\n` })],
    ['a letter in the givens', gameWith({ givens: put(PUZZLE, { 2: 'x' }) })],
    ['a digit from another script', gameWith({ givens: put(PUZZLE, { 2: '٤' }) })],
    ['givens as a list', gameWith({ givens: GIVENS })],
    ['markup in the givens', gameWith({ givens: markup.padEnd(81, '0') })],
    ['givens that repeat', gameWith({ givens: put(PUZZLE, { 2: '5' }) })],
    ['givens without a solution', gameWith({ givens: put(PUZZLE, { 2: '9', 3: '4' }) })],
    ['givens with many solutions', gameWith({ givens: put(PUZZLE, { 0: '0', 1: '0', 4: '0', 9: '0', 12: '0' }) })],
    ['no givens', gameWith({ givens: NONE })],
    ['givens that take too long to check', gameWith({ givens: HOSTILE })],
    ['80 entries', gameWith({ entries: NONE.slice(1) })],
    ['82 entries', gameWith({ entries: `${NONE}0` })],
    ['entries missing', gameWith({ entries: undefined })],
    ['a minus in the entries', gameWith({ entries: put(NONE, { 2: '-' }) })],
    ['an entry on a given', gameWith({ entries: put(NONE, { 0: '5' }) })],
    ['80 notes', gameWith({ notes: NO_NOTES.slice(1) })],
    ['82 notes', gameWith({ notes: [...NO_NOTES, 0] })],
    ['notes as text', gameWith({ notes: NONE })],
    ['notes as an object', gameWith({ notes: { length: 81 } })],
    ['a note above 511', gameWith({ notes: notesAt({ 2: 512 }) })],
    ['a note below 0', gameWith({ notes: notesAt({ 2: -1 }) })],
    ['half a note', gameWith({ notes: notesAt({ 2: 1.5 }) })],
    ['a note as text', gameWith({ notes: notesAt({ 2: '1' }) })],
    ['null as a note', gameWith().replace('"notes":[0', '"notes":[null')],
    ['a note on a given', gameWith({ notes: notesAt({ 0: 1 }) })],
    ['a note on an entry', gameWith({ entries: put(NONE, { 2: '4' }), notes: notesAt({ 2: 1 }) })],
    ['no time', gameWith({ elapsedMs: undefined })],
    ['null as time', gameWith({ elapsedMs: null })],
    ['a negative time', gameWith({ elapsedMs: -1 })],
    ['a time with a fraction', gameWith({ elapsedMs: 1.5 })],
    ['a time as text', gameWith({ elapsedMs: '61000' })],
    ['an endless time', gameWith().replace('61000', '1e999')],
    ['a time too large to count on', gameWith({ elapsedMs: 2 ** 53 })],
  ])('starts a new Easy game without an error: %s', async (_, text) => {
    generatePuzzle.mockReturnValue(OTHER);
    localStorage.setItem(KEY, text);
    localStorage.setItem('sudoku.theme', 'dark');
    const checkSilence = expectSilence();
    await load();
    checkSilence();
    expect(digits()).toEqual(OTHER); // Running, not paused.
    expect(generatePuzzle.mock.calls).toEqual([['easy']]);
    expect(find('#level').textContent).toBe('Easy');
    expect(time()).toBe('0:00');
    expect(status()).toBe('Select a cell to start.');
    expect(document.querySelector('img')).toBeNull();
    expect(saved()).toMatchObject({ level: 'easy', givens: OTHER.join('') });
    expect(localStorage.getItem('sudoku.theme')).toBe('dark');
  });

  it('the valid game that these are made from does open', async () => {
    localStorage.setItem(KEY, gameWith());
    await load();
    expect(paused()).toBe(true);
    expect(find('#level').textContent).toBe('Medium');
    expect(time()).toBe('1:01');
  });

  it('ignores fields that claim it is running or solved, and saves none of them', async () => {
    const claims = { paused: false, solved: true, notesOn: true, selected: 40, steps: [{ cell: 2 }], notice: markup };
    localStorage.setItem(KEY, gameWith(claims));
    await load();
    expect(paused()).toBe(true);
    expect(find('#solved').hidden).toBe(true);
    find('#resume').click();
    expect(document.activeElement).toBe(cells()[2]);
    expect(find('#notes').getAttribute('aria-pressed')).toBe('false');
    expect(find('#undo').getAttribute('aria-disabled')).toBe('true');
    expect(Object.keys(saved())).toEqual(['v', 'level', 'givens', 'entries', 'notes', 'elapsedMs']);
  });

  it('is not discarded because of a damaged theme', async () => {
    localStorage.setItem(KEY, gameWith());
    localStorage.setItem('sudoku.theme', markup);
    await load();
    expect(time()).toBe('1:01');
  });
});

describe('without working storage (AC31)', () => {
  const refuse = () => {
    throw new DOMException('Refused.', 'SecurityError');
  };
  const block = (get: () => unknown): void => {
    vi.stubGlobal('localStorage', undefined); // So that afterEach restores the real one.
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get });
  };

  it.each([
    ['blocked', () => block(refuse)],
    ['missing', () => block(() => null)],
    ['not readable', () => void vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)],
    [
      'full',
      () =>
        void vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        }),
    ],
  ])('plays a full game with no error or log when it is %s', async (_, breakStorage) => {
    breakStorage();
    const checkSilence = expectSilence();
    await load();
    expect(digits()).toEqual(GIVENS);
    type(2, '4');
    find('#undo').click();
    vi.advanceTimersByTime(2000);
    find('#pause').click();
    find('#resume').click();
    window.dispatchEvent(new Event('pagehide'));
    find('#resume').click();
    solve();
    expect(find('#solved').hidden).toBe(false);
    expect(time()).toBe('0:02');
    startGame('hard', OTHER);
    expect(digits()).toEqual(OTHER);
    checkSilence();
  });
});
