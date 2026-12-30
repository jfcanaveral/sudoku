// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';

const parse = (text: string): number[] => [...text].map(Number);

// The example puzzle from Wikipedia's Sudoku article, with its published solution.
const GIVENS = parse('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
const SOLUTION = parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179');

const { generatePuzzle } = vi.hoisted(() => ({ generatePuzzle: vi.fn<(level: string) => number[]>() }));
vi.mock('../src/core/generate', () => ({ generatePuzzle }));

const find = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
const cells = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="gridcell"]')];
const running = (): boolean => cells().length === 81 && document.getElementById('resume') === null;
const time = (): string | null => find('#time').textContent;
const status = (): string | null => find('#status').textContent;

/** Everything a player could notice: the page itself and where the focus is. */
const screen = (): unknown[] => [find('main').outerHTML, document.activeElement];

function type(cell: number, keys: string): void {
  cells()[cell].focus();
  for (const key of keys) cells()[cell].dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

function solve(): void {
  for (const [cell, digit] of GIVENS.entries()) if (digit === 0) type(cell, String(SOLUTION[cell]));
}

/** Fills the board, with a digit that repeats, so that it is full but not solved. */
function fillWithRepeat(): void {
  for (const [cell, digit] of GIVENS.entries()) if (digit === 0) type(cell, String(cell === 2 ? 1 : SOLUTION[cell]));
  expect(status()).toBe('Board full, but some numbers repeat.');
}

function showTab(visible: boolean): void {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(!visible);
  document.dispatchEvent(new Event('visibilitychange'));
}

const hideTab = (): void => showTab(false);
const leaveWindow = (): void => void window.dispatchEvent(new Event('blur'));

function comeBack(): void {
  showTab(true);
  window.dispatchEvent(new Event('focus'));
}

const WAYS: readonly [string, () => void][] = [
  ['the tab is hidden', hideTab],
  ['the window loses focus', leaveWindow],
];

beforeEach(async () => {
  vi.useFakeTimers(); // Also replaces performance.now(), so the time passes only when a test says so.
  // jsdom has no showModal(). Like the real one, these give the focus back on closing.
  let opener: Element | null = null;
  HTMLDialogElement.prototype.showModal = function showModal() {
    opener = document.activeElement;
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    (opener as HTMLElement).focus();
  };
  document.head.replaceChildren(); // Nothing that an earlier test left there may hide a difference.
  document.body.replaceChildren(new DOMParser().parseFromString(html, 'text/html').querySelector('main')!);
  vi.resetModules();
  generatePuzzle.mockReset().mockReturnValue(GIVENS);
  localStorage.clear();
  await import('../src/main');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(WAYS)('when %s (AC37)', (_, leave) => {
  it('pauses at once: no digit, note, grid or message is left, and the time stops', () => {
    type(2, '4');
    type(3, 'n16n');
    type(5, '5');
    expect(status()).toBe('5 repeats in this row.');
    vi.advanceTimersByTime(3000);
    leave();
    // Nothing is awaited and no timer runs in between.
    expect(cells()).toEqual([]);
    expect(find('#board').getAttribute('role')).toBeNull();
    expect(find('#board').textContent).not.toMatch(/\d/);
    expect(status()).toBe('');
    expect(document.activeElement).toBe(find('#resume'));
    vi.advanceTimersByTime(4000);
    expect(time()).toBe('0:03');
  });

  it('pauses a full board that has a repeat', () => {
    fillWithRepeat();
    vi.advanceTimersByTime(2000);
    leave();
    expect(cells()).toEqual([]);
    expect(status()).toBe('');
    vi.advanceTimersByTime(4000);
    expect(time()).toBe('0:02');
  });

  it('leaves the same document as Pause does, and Resume gives back Notes mode and undo', () => {
    const page = (): string => document.documentElement.outerHTML;
    type(2, '4');
    type(3, 'n16');
    find('#pause').click();
    const paused = page();
    find('#resume').click();
    const actions = find('#actions').outerHTML;
    expect(find('#notes').getAttribute('aria-pressed')).toBe('true');
    leave();
    expect(page()).toBe(paused);
    comeBack();
    expect(page()).toBe(paused);
    find('#resume').click();
    expect(find('#actions').outerHTML).toBe(actions);
    for (const [cell, label] of [[3, 'notes 1'], [3, 'empty'], [2, 'empty']] as const) {
      find('#undo').click();
      expect(cells()[cell].getAttribute('aria-label')).toMatch(new RegExp(`, ${label}$`));
    }
    expect(find('#undo').getAttribute('aria-disabled')).toBe('true');
  });

  it('pauses a first visit too, with no cell selected', () => {
    leave();
    expect(running()).toBe(false);
  });

  it('stays paused on return, until Resume brings everything back', () => {
    type(2, '4');
    type(3, 'n16');
    const before = find('#board').innerHTML;
    leave();
    comeBack();
    vi.advanceTimersByTime(4000);
    expect(running()).toBe(false);
    expect(time()).toBe('0:00');
    find('#resume').click();
    expect(find('#board').innerHTML).toBe(before);
    expect(document.activeElement).toBe(cells()[3]);
    vi.advanceTimersByTime(1000);
    expect(time()).toBe('0:01');
    leave();
    expect(running()).toBe(false);
  });

  it('keeps the focus in an open dialog, and is still paused after Cancel', () => {
    find('#new-game').click();
    const chosen = document.activeElement;
    expect(find('#new-game-dialog').contains(chosen)).toBe(true);
    leave();
    expect(cells()).toEqual([]);
    expect(document.activeElement).toBe(chosen);
    comeBack();
    expect(document.activeElement).toBe(chosen);
    find('#new-game-cancel').click();
    expect(running()).toBe(false);
    expect(document.activeElement).toBe(find('#new-game'));
  });

  it('lets the open dialog start a new game, which runs', () => {
    find('#new-game').click();
    leave();
    expect(running()).toBe(false);
    generatePuzzle.mockReturnValue(GIVENS.map((digit) => (digit === 0 ? 0 : (digit % 9) + 1)));
    find('#new-game-form [type="submit"]').click();
    expect(running()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(time()).toBe('0:01');
  });

  it('changes nothing in a game that is already paused, also not the focus', () => {
    find('#pause').click();
    find('#theme').focus();
    const before = screen();
    leave();
    comeBack();
    expect(screen()).toEqual(before);
  });

  it('changes nothing in a solved game', () => {
    solve();
    expect(find('#solved').hidden).toBe(false);
    find('#theme').focus();
    const before = screen();
    leave();
    comeBack();
    expect(screen()).toEqual(before);
    expect(cells()).toHaveLength(81);
  });
});

describe('does not pause (AC37)', () => {
  it('when the focus moves inside the page or into the dialog', () => {
    for (const el of [cells()[2], cells()[40], find('#pause'), find('#theme')]) {
      el.focus();
      el.blur();
    }
    find('#new-game').click();
    find('#new-game-cancel').focus();
    expect(running()).toBe(true);
    find('#new-game-cancel').click();
    expect(running()).toBe(true);
  });

  it('when the tab is shown', () => {
    comeBack();
    expect(running()).toBe(true);
  });

  it('when the page opens visible but without focus; only a later loss of focus does', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    document.body.replaceChildren(new DOMParser().parseFromString(html, 'text/html').querySelector('main')!);
    vi.resetModules();
    localStorage.clear();
    await import('../src/main');
    vi.advanceTimersByTime(1000);
    expect(running()).toBe(true);
    expect(time()).toBe('0:01');
    leaveWindow();
    expect(running()).toBe(false);
  });
});
