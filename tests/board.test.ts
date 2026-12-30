// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';

// The example puzzle from Wikipedia's Sudoku article, with its published solution.
const { GIVENS, SOLUTION, generatePuzzle } = vi.hoisted(() => {
  const parse = (text: string): number[] => [...text].map(Number);
  const givens = parse('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
  return {
    GIVENS: givens,
    generatePuzzle: vi.fn((..._args: unknown[]) => givens),
    SOLUTION: parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179'),
  };
});

vi.mock('../src/core/generate', () => ({ generatePuzzle }));

const M1 = 'Select a cell to start.';
const M2 = 'This number is part of the puzzle.';

const find = (selector: string): HTMLElement => document.querySelector<HTMLElement>(selector)!;
const cells = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="gridcell"]')];
const cell = (index: number): HTMLElement => cells()[index];
const status = (): string | null => find('#status').textContent;
const cellsWith = (selector: string): number[] => cells().flatMap((el, index) => (el.matches(selector) ? [index] : []));
const selected = (): number[] => cellsWith('[aria-selected="true"]');

function pad(label: string): void {
  const key = [...document.querySelectorAll<HTMLElement>('#pad button')].find((el) => el.textContent === label);
  if (!key) throw new Error(`No pad key ${label}`);
  key.click();
}

/** Presses a key where the focus is. Returns whether the page handled it. */
function press(key: string, modifiers: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
  document.activeElement?.dispatchEvent(event);
  return event.defaultPrevented;
}

beforeEach(async () => {
  const page = new DOMParser().parseFromString(html, 'text/html');
  document.body.replaceChildren(page.querySelector('main')!);
  vi.resetModules();
  generatePuzzle.mockClear();
  localStorage.clear();
  await import('../src/main');
});

describe('a first visit (AC6)', () => {
  it('shows a playable Easy puzzle with nothing selected, and M1', () => {
    expect(find('#app').hidden).toBe(false);
    expect(find('#level').textContent).toBe('Easy');
    expect(cells().map((el) => Number(el.textContent))).toEqual(GIVENS);
    expect(selected()).toEqual([]);
    expect(status()).toBe(M1);
  });

  it('generates one Easy puzzle, with the default random source', () => {
    expect(generatePuzzle.mock.calls).toEqual([['easy']]);
  });

  it.each(['5', 'Erase'])('changes nothing and keeps M1 when %s is pressed with no selection', (label) => {
    pad(label);
    expect(cells().map((el) => Number(el.textContent))).toEqual(GIVENS);
    expect(selected()).toEqual([]);
    expect(status()).toBe(M1);
  });
});

describe('grid semantics (AC22)', () => {
  it('is a named grid of nine rows of nine cells', () => {
    expect(find('#board').getAttribute('role')).toBe('grid');
    expect(find('#board').getAttribute('aria-label')).toBe('Sudoku board');
    const rows = [...find('#board').children];
    expect(rows.map((row) => row.getAttribute('role'))).toEqual(Array(9).fill('row'));
    expect(rows.map((row) => row.querySelectorAll('[role="gridcell"]').length)).toEqual(Array(9).fill(9));
  });

  it('marks givens as read-only', () => {
    expect(cellsWith('[aria-readonly="true"]')).toEqual(cells().flatMap((_, index) => (GIVENS[index] ? [index] : [])));
  });

  it('is one Tab stop: the first empty cell, then the selected cell', () => {
    expect(cellsWith('[tabindex="0"]')).toEqual([2]);
    expect(cellsWith('[tabindex="-1"]')).toHaveLength(80);
    cell(40).click();
    expect(cellsWith('[tabindex="0"]')).toEqual([40]);
    expect(cellsWith('[tabindex="-1"]')).toHaveLength(80);
  });

  it('names cells by position, content and state', () => {
    const name = (index: number): string | null => cell(index).getAttribute('aria-label');
    expect(name(2)).toBe('Row 1, column 3, empty');
    expect(name(22)).toBe('Row 3, column 5, empty');
    expect(name(80)).toBe('Row 9, column 9, 9, given');
    cell(2).click();
    pad('4');
    expect(name(2)).toBe('Row 1, column 3, 4');
    pad('5');
    expect(name(2)).toBe('Row 1, column 3, 5, conflict');
    expect(name(0)).toBe('Row 1, column 1, 5, given, conflict');
  });
});

describe('selecting (AC7)', () => {
  it('selects a clicked cell and highlights its row, column, box and digit', () => {
    cell(0).click();
    expect(document.activeElement).toBe(cell(0));
    expect(selected()).toEqual([0]);
    expect(cellsWith('.peer')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 18, 19, 20, 27, 36, 45, 54, 63, 72]);
    expect(cellsWith('.same')).toEqual(GIVENS.flatMap((digit, index) => (digit === 5 && index !== 0 ? [index] : [])));
    expect(status()).toBe('');
  });

  it('moves the highlights with the selection', () => {
    cell(0).click();
    cell(40).click();
    expect(selected()).toEqual([40]);
    expect(cellsWith('.peer')).toEqual([4, 13, 22, 30, 31, 32, 36, 37, 38, 39, 41, 42, 43, 44, 48, 49, 50, 58, 67, 76]);
    expect(cellsWith('.same')).toEqual([]);
  });

  it('selects a cell that gets the focus in any other way', () => {
    cell(30).focus();
    expect(selected()).toEqual([30]);
  });

  it('keeps the selection when the pad is used, without taking the focus from the board', () => {
    cell(2).click();
    pad('4');
    expect(selected()).toEqual([2]);
    const mouseDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    find('#pad button').dispatchEvent(mouseDown);
    expect(mouseDown.defaultPrevented).toBe(true);
  });
});

describe('entering and erasing (AC8)', () => {
  it('enters, replaces and erases with the pad, in the same elements', () => {
    const before = cells();
    before[2].focus();
    for (const [label, text] of [['4', '4'], ['4', '4'], ['1', '1'], ['Erase', '']]) {
      pad(label);
      expect(cell(2).textContent).toBe(text);
    }
    expect(cells().every((el, index) => el === before[index])).toBe(true);
    expect(document.activeElement).toBe(before[2]);
  });

  it('keeps a given and shows M2, also when it gets the focus again, until the next action', () => {
    cell(0).click();
    pad('4');
    expect(cell(0).textContent).toBe('5');
    expect(status()).toBe(M2);
    cell(0).blur();
    cell(0).focus();
    cell(0).click();
    expect(status()).toBe(M2);
    cell(2).click();
    expect(status()).toBe('');
  });
});

describe('conflicts (AC9, AC10)', () => {
  it('accepts a repeat, marks every cell in it and says where, until it is gone', () => {
    cell(2).click();
    pad('8'); // Repeats only in the box and the column.
    expect(cell(2).textContent).toBe('8');
    expect(cellsWith('[aria-invalid="true"]')).toEqual([2, 20]);
    expect(status()).toBe('8 repeats in this column.');
    pad('Erase');
    expect(cellsWith('[aria-invalid]')).toEqual([]);
    expect(status()).toBe('');
  });

  it('does not write the same message again, which could announce it twice', () => {
    cell(2).click();
    pad('5');
    const [message] = find('#status').childNodes;
    press('ArrowRight');
    expect(status()).toBe('5 repeats in this row.');
    expect(find('#status').firstChild).toBe(message);
  });

  it('shows M5 on a full board with a repeat and nothing once it is solved, and play continues', () => {
    const fill = (index: number, digit: number): void => {
      cell(index).click();
      pad(String(digit));
    };
    SOLUTION.forEach((digit, index) => {
      if (GIVENS[index] === 0) fill(index, index === 2 ? 5 : digit);
    });
    expect(status()).toBe('Board full, but some numbers repeat.');
    fill(2, SOLUTION[2]);
    expect(cells().map((el) => Number(el.textContent))).toEqual(SOLUTION);
    expect(cellsWith('[aria-invalid]')).toEqual([]);
    expect(status()).toBe('');
  });
});

describe('keyboard (AC21)', () => {
  it.each([
    ['ArrowUp', 40, 31],
    ['ArrowDown', 40, 49],
    ['ArrowLeft', 40, 39],
    ['ArrowRight', 40, 41],
    ['ArrowUp', 4, 4],
    ['ArrowDown', 76, 76],
    ['ArrowLeft', 36, 36],
    ['ArrowRight', 44, 44],
    ['Home', 40, 36],
    ['End', 40, 44],
  ])('%s moves from cell %i to %i', (key, from, to) => {
    cell(from).focus();
    expect(press(key)).toBe(true);
    expect(selected()).toEqual([to]);
    expect(document.activeElement).toBe(cell(to));
  });

  it.each([
    ['Home', 0],
    ['End', 80],
  ])('Ctrl+%s moves to cell %i', (key, to) => {
    cell(40).focus();
    expect(press(key, { ctrlKey: true })).toBe(true);
    expect(selected()).toEqual([to]);
  });

  it.each(['Backspace', 'Delete', '0'])('enters digits and erases with %s', (key) => {
    cell(2).focus();
    for (const digit of '123456789') {
      expect(press(digit)).toBe(true);
      expect(cell(2).textContent).toBe(digit);
    }
    expect(press(key)).toBe(true);
    expect(cell(2).textContent).toBe('');
  });

  it('leaves other keys and browser shortcuts alone', () => {
    cell(40).focus();
    for (const key of ['Tab', 'Enter', ' ', 'a', 'F5', 'toString']) expect(press(key), key).toBe(false);
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
      for (const key of ['1', '0', 'Backspace', 'ArrowLeft']) expect(press(key, { [modifier]: true }), modifier + key).toBe(false);
    }
    expect(selected()).toEqual([40]);
    expect(cell(40).textContent).toBe('');
  });

  it('works only while the focus is in the board', () => {
    cell(2).click();
    find('#pad button').focus();
    expect(press('4')).toBe(false);
    expect(press('ArrowRight')).toBe(false);
    expect(selected()).toEqual([2]);
    expect(cell(2).textContent).toBe('');
  });
});
