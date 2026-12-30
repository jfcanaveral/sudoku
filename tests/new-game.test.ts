// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';
import { boardView as viewOf, createGame, enterDigit, eraseCell, isInProgress, isSolved, selectCell, statusText } from '../src/core/game';
import type { Game, OpenView } from '../src/core/game';

const parse = (text: string): number[] => [...text].map(Number);

// The example puzzle from Wikipedia's Sudoku article, with its published solution.
const GIVENS = parse('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
const SOLUTION = parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179');
/** The same puzzle with other digits. Its first empty cell is also cell 2. */
const OTHER = GIVENS.map((digit) => (digit === 0 ? 0 : (digit % 9) + 1));
/** Starts with two givens fewer, so its first empty cell is cell 0. */
const EARLY = GIVENS.map((digit, cell) => (cell < 2 ? 0 : digit));

const { generatePuzzle } = vi.hoisted(() => ({ generatePuzzle: vi.fn<(level: string) => number[]>() }));
vi.mock('../src/core/generate', async (original) => ({ ...(await original<object>()), generatePuzzle }));

/** The view of a game that is not paused. */
function boardView(game: Game): OpenView {
  const view = viewOf(game);
  if (view.kind !== 'board') throw new Error('The board is not shown');
  return view;
}

const find = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
const cells = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="gridcell"]')];
const digits = (): number[] => cells().map((el) => Number(el.textContent));
const cellsWith = (selector: string): number[] => cells().flatMap((el, index) => (el.matches(selector) ? [index] : []));
const dialog = (): HTMLDialogElement => find<HTMLDialogElement>('#new-game-dialog');
const warning = (): HTMLElement => find('#new-game-warning');
const headerButton = (): HTMLElement => find('.header #new-game');
const button = (label: string): HTMLElement =>
  [...dialog().querySelectorAll('button')].find((el) => el.textContent === label)!;
const checked = (): string[] => [...dialog().querySelectorAll<HTMLInputElement>('input:checked')].map((el) => el.value);

function press(key: string, modifiers: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
  document.activeElement?.dispatchEvent(event);
  return event.defaultPrevented;
}

function enter(cell: number, digit: number): void {
  cells()[cell].focus();
  press(String(digit));
}

/** Enters the solution, with `lastDigit` in the last empty cell. */
function solve(givens = GIVENS, solution = SOLUTION, lastDigit = solution[givens.lastIndexOf(0)]): void {
  const last = givens.lastIndexOf(0);
  solution.forEach((digit, cell) => {
    if (givens[cell] === 0) enter(cell, cell === last ? lastDigit : digit);
  });
}

function startGame(level: string): void {
  dialog().querySelector<HTMLInputElement>(`[value="${level}"]`)!.click();
  button('Start game').click();
}

beforeEach(async () => {
  // jsdom has no modal dialogs. As in a browser, closing returns the focus to where it was. e2e tests the real one.
  let opener: Element | null = null;
  HTMLDialogElement.prototype.showModal = function showModal() {
    opener = document.activeElement;
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    (opener as HTMLElement).focus();
  };
  const page = new DOMParser().parseFromString(html, 'text/html');
  document.body.replaceChildren(page.querySelector('main')!);
  vi.resetModules();
  generatePuzzle.mockReset().mockReturnValue(GIVENS);
  localStorage.clear();
  await import('../src/main');
});

describe('a solved game, rules (AC11)', () => {
  const fill = (cell: number, digit: number, game: Game): Game => enterDigit(selectCell(game, cell), digit);
  const solved = SOLUTION.reduce(
    (game, digit, cell) => (GIVENS[cell] === 0 ? fill(cell, digit, game) : game),
    createGame('easy', GIVENS),
  );

  it('is locked, and without a selection has no highlights and no message', () => {
    expect(isSolved(solved)).toBe(true);
    const cleared = selectCell(solved, null);
    const view = boardView(cleared);
    expect(view.locked).toBe(true);
    expect(view.cells.some(({ selected, peer, same }) => selected || peer || same)).toBe(false);
    expect(statusText(cleared)).toBe('');
    expect(boardView(createGame('easy', GIVENS)).locked).toBe(false);
  });

  it('marks only the focused cell when moving around', () => {
    const { cells: views } = boardView(selectCell(solved, 40));
    expect(views.flatMap(({ selected }, cell) => (selected ? [cell] : []))).toEqual([40]);
    expect(views.some(({ peer, same }) => peer || same)).toBe(false);
  });

  it('is in progress only with a player digit and unsolved (AC12)', () => {
    const fresh = createGame('easy', GIVENS);
    const entered = fill(2, 1, fresh);
    expect([fresh, selectCell(fresh, 2), entered, eraseCell(entered), solved].map(isInProgress)).toEqual([
      false, false, true, false, false,
    ]);
  });
});

describe('the solved panel (AC11)', () => {
  it('replaces the pad and actions, names the level and gets the focus', () => {
    expect(find('#solved').hidden).toBe(true);
    solve();
    expect(find('#solved').hidden).toBe(false);
    expect([find('#pad').hidden, find('.actions').hidden]).toEqual([true, true]);
    expect(find('#solved h2').textContent).toBe('Solved');
    expect(find('#solved p').textContent).toBe('You completed this easy puzzle.');
    expect(find('#solved button').textContent).toBe('New game');
    expect(document.activeElement).toBe(find('#solved h2'));
    expect(cellsWith('[aria-selected], .peer, .same')).toEqual([]);
    expect(find('#status').textContent).toBe('');
  });

  it.each(['medium', 'hard'])('names the level of the game that was solved: %s', (level) => {
    generatePuzzle.mockReturnValue(OTHER);
    headerButton().click();
    startGame(level);
    solve(OTHER, SOLUTION.map((digit) => (digit % 9) + 1));
    expect(find('#solved').hidden).toBe(false);
    expect(find('#solved p').textContent).toBe(`You completed this ${level} puzzle.`);
  });

  it('does not show, and the board is not locked, while a full board has a repeat (AC10)', () => {
    const last = GIVENS.lastIndexOf(0);
    solve(GIVENS, SOLUTION, 5); // Its solution is 1.
    expect(digits()).not.toContain(0);
    expect(find('#status').textContent).toBe('Board full, but some numbers repeat.');
    expect(find('#solved').hidden).toBe(true);
    expect(cellsWith('.peer')).toHaveLength(20);
    press('6');
    expect(cells()[last].textContent).toBe('6');
    press('Backspace');
    expect(cells()[last].textContent).toBe('');
  });

  it('gets the focus when the last digit comes from the pad', () => {
    SOLUTION.forEach((digit, cell) => {
      if (GIVENS[cell] !== 0) return;
      cells()[cell].focus();
      const key = find(`#pad [value="${digit}"]`);
      key.focus(); // As with Tab and Enter.
      key.click();
    });
    expect(document.activeElement).toBe(find('#solved h2'));
  });

  it('lets only the arrow keys work on the board, and keeps the focus there', () => {
    solve();
    cells()[40].focus();
    for (const [key, to] of [['ArrowUp', 31], ['ArrowLeft', 30], ['ArrowDown', 39], ['ArrowRight', 40]] as const) {
      expect(press(key), key).toBe(true);
      expect(document.activeElement, key).toBe(cells()[to]);
      expect(cellsWith('[aria-selected]')).toEqual([to]);
    }
    for (const key of ['1', '9', '0', 'Backspace', 'Delete', 'Home', 'End']) expect(press(key), key).toBe(false);
    for (const key of ['Home', 'End']) expect(press(key, { ctrlKey: true }), `Ctrl+${key}`).toBe(false);
    find('#pad [value="9"]').click();
    expect(document.activeElement).toBe(cells()[40]);
    expect(digits()).toEqual(SOLUTION);
    expect(find('#status').textContent).toBe('');
  });
});

describe('the new game dialog (AC12)', () => {
  it('has the specified text, and one option for each level', async () => {
    const { LEVELS } = await vi.importActual<typeof import('../src/core/generate')>('../src/core/generate');
    expect(headerButton().textContent).toBe('New game');
    expect(find(`#${dialog().getAttribute('aria-labelledby')}`).textContent).toBe('New game');
    expect(dialog().querySelector('fieldset > legend')?.textContent).toBe('Difficulty');
    expect([...dialog().querySelectorAll('label')].map((el) => el.textContent?.trim())).toEqual(['Easy', 'Medium', 'Hard']);
    expect([...dialog().querySelectorAll('input')].map((el) => el.value)).toEqual([...LEVELS]);
    expect([...dialog().querySelectorAll('button')].map((el) => el.textContent)).toEqual(['Cancel', 'Start game']);
    expect(warning().textContent).toBe('Your current game will be lost.');
  });

  it('opens with the current level chosen and focused, also after another choice was cancelled', () => {
    for (let round = 0; round < 2; round += 1) {
      headerButton().click();
      expect(dialog().open).toBe(true);
      expect(checked()).toEqual(['easy']);
      expect((document.activeElement as HTMLInputElement).value).toBe('easy');
      dialog().querySelector<HTMLInputElement>('[value="hard"]')!.click();
      button('Cancel').click();
    }
    generatePuzzle.mockReturnValue(OTHER);
    headerButton().click();
    startGame('hard');
    headerButton().click();
    expect(checked()).toEqual(['hard']);
  });

  it('warns only when an unsolved board holds a digit of the player', () => {
    const warns = (): boolean => {
      headerButton().click();
      const shown = !warning().hidden;
      expect(dialog().getAttribute('aria-describedby')).toBe(shown ? warning().id : null);
      button('Cancel').click();
      return shown;
    };
    expect(warns()).toBe(false);
    enter(2, 1);
    expect(warns()).toBe(true);
    cells()[2].focus();
    press('Backspace');
    expect(warns()).toBe(false);
    solve();
    expect(warns()).toBe(false);
  });

  it('changes nothing on Cancel and returns the focus to the button that opened it', () => {
    enter(2, 5);
    const state = (): unknown[] => [find('#board').outerHTML, find('#status').textContent, find('#level').textContent];
    const before = state();
    headerButton().click();
    dialog().querySelector<HTMLInputElement>('[value="hard"]')!.click();
    button('Cancel').click();
    expect(dialog().open).toBe(false);
    expect(document.activeElement).toBe(headerButton());
    expect(state()).toEqual(before);
    expect(generatePuzzle).toHaveBeenCalledOnce();

    solve();
    const panelButton = find('#solved button');
    panelButton.click();
    expect(dialog().open).toBe(true);
    button('Cancel').click();
    expect(document.activeElement).toBe(panelButton);
  });

  it('starts a different puzzle of the chosen level, with the first empty cell selected and focused', () => {
    enter(2, 5);
    generatePuzzle.mockReturnValueOnce(GIVENS).mockReturnValueOnce(GIVENS).mockReturnValueOnce(EARLY);
    headerButton().click();
    startGame('medium');
    expect(dialog().open).toBe(false);
    expect(generatePuzzle.mock.calls).toEqual([['easy'], ['medium'], ['medium'], ['medium']]);
    expect(digits()).toEqual(EARLY);
    expect(find('#level').textContent).toBe('Medium');
    expect(cellsWith('[aria-selected="true"]')).toEqual([0]);
    expect(document.activeElement).toBe(cells()[0]);
    expect(cellsWith('[aria-invalid]')).toEqual([]);
    expect(find('#status').textContent).toBe('');
  });

  it('brings the pad and actions back after a solved game', () => {
    solve();
    generatePuzzle.mockReturnValue(OTHER);
    find('#solved button').click();
    startGame('hard');
    expect(find('#solved').hidden).toBe(true);
    expect([find('#pad').hidden, find('.actions').hidden]).toEqual([false, false]);
    expect(digits()).toEqual(OTHER);
    expect(document.activeElement).toBe(cells()[2]);
    press('9');
    expect(cells()[2].textContent).toBe('9');
  });
});
