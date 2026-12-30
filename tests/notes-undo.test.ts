// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';
import {
  boardView as viewOf,
  createGame,
  enterDigit,
  eraseCell,
  isInProgress,
  isSolved,
  selectCell,
  statusText,
  toggleNotes,
  undo,
} from '../src/core/game';
import type { Game, OpenView } from '../src/core/game';

const parse = (text: string): number[] => [...text].map(Number);

// The example puzzle from Wikipedia's Sudoku article, with its published solution.
const GIVENS = parse('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
const SOLUTION = parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179');
/** The same puzzle with other digits. */
const OTHER = GIVENS.map((digit) => (digit === 0 ? 0 : (digit % 9) + 1));

const M1 = 'Select a cell to start.';
const M2 = 'This number is part of the puzzle.';
const M3 = 'Erase the number to add notes.';
const M5 = 'Board full, but some numbers repeat.';
const NOTES_ON = 'Notes on.';
const NOTES_OFF = 'Notes off.';
const M7 = 'Last move undone.';

const { generatePuzzle } = vi.hoisted(() => ({ generatePuzzle: vi.fn<(level: string) => number[]>() }));
vi.mock('../src/core/generate', () => ({ generatePuzzle }));

/** The view of a game that is not paused. */
function boardView(game: Game): OpenView {
  const view = viewOf(game);
  if (view.kind !== 'board') throw new Error('The board is not shown');
  return view;
}

describe('rules', () => {
  const newGame = (): Game => createGame('easy', GIVENS);
  const at = (game: Game, cell: number, ...digits: number[]): Game => digits.reduce(enterDigit, selectCell(game, cell));
  const view = (game: Game, cell: number) => boardView(game).cells[cell];
  /** What the player can see of the board, without the selection. */
  const content = (game: Game) => boardView(game).cells.map(({ digit, notes, conflict }) => ({ digit, notes, conflict }));
  const solved = (): Game =>
    SOLUTION.reduce((game, digit, cell) => (GIVENS[cell] === 0 ? at(game, cell, digit) : game), newGame());

  describe('notes (AC13)', () => {
    it('adds and removes a note, in digit order, and keeps the cell empty', () => {
      const noted = at(toggleNotes(newGame()), 2, 9, 1, 4);
      expect(view(noted, 2)).toMatchObject({ digit: 0, notes: [1, 4, 9] });
      expect(view(enterDigit(noted, 4), 2).notes).toEqual([1, 9]);
      expect(boardView(noted).cells.filter(({ notes }) => notes.length > 0)).toHaveLength(1);
      expect(view(at(toggleNotes(newGame()), 2, 1, 2, 3, 4, 5, 6, 7, 8, 9), 2).notes).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    });

    it('never marks a note as a conflict, and shows no message for it', () => {
      const noted = at(toggleNotes(newGame()), 2, 5); // 5 is a given in the same row.
      expect(boardView(noted).cells.some(({ conflict, same }) => conflict || same)).toBe(false);
      expect(statusText(noted)).toBe('');
    });

    it('stays on when another cell is selected, until it is switched off', () => {
      const on = at(at(toggleNotes(newGame()), 2, 1), 3, 6);
      expect(view(on, 3)).toMatchObject({ digit: 0, notes: [6] });
      expect(view(at(toggleNotes(on), 3, 6), 3)).toMatchObject({ digit: 6, notes: [] });
    });

    it('shows M3 on a digit of the player, also for the same digit, and M2 on a given', () => {
      const on = toggleNotes(at(newGame(), 2, 4));
      for (const digit of [1, 4]) {
        const refused = enterDigit(on, digit);
        expect(statusText(refused)).toBe(M3);
        expect(content(refused)).toEqual(content(on));
      }
      const given = at(on, 0, 4);
      expect(statusText(given)).toBe(M2);
      expect(content(given)).toEqual(content(on));
    });

    it('is replaced by a digit, and cleared by Erase in either mode (AC8)', () => {
      const noted = at(toggleNotes(newGame()), 2, 1, 4);
      expect(view(enterDigit(toggleNotes(noted), 4), 2)).toMatchObject({ digit: 4, notes: [] });
      expect(view(eraseCell(noted), 2)).toMatchObject({ digit: 0, notes: [] });
      expect(view(eraseCell(toggleNotes(noted)), 2)).toMatchObject({ digit: 0, notes: [] });
    });

    it('is off in a new game, and counts as progress that can be lost (AC12)', () => {
      expect(newGame().notesOn).toBe(false);
      expect(isInProgress(toggleNotes(newGame()))).toBe(false);
      const noted = at(toggleNotes(newGame()), 2, 1);
      expect(isInProgress(noted)).toBe(true);
      expect(isInProgress(enterDigit(noted, 1))).toBe(false);
    });
  });

  describe('undo (AC14)', () => {
    it('reverses every kind of change in turn, back to the start, and selects its cell', () => {
      const steps: [Game, number][] = [];
      let game = newGame();
      const change = (cell: number, action: (game: Game) => Game): void => {
        const before = selectCell(game, cell);
        steps.push([before, cell]);
        game = action(before);
      };
      change(2, (now) => enterDigit(now, 4));
      change(2, (now) => enterDigit(now, 1));
      change(2, eraseCell);
      game = toggleNotes(game);
      change(3, (now) => enterDigit(now, 6));
      change(3, (now) => enterDigit(now, 2));
      change(3, (now) => enterDigit(now, 6));
      change(3, eraseCell);
      change(5, (now) => enterDigit(now, 8));
      game = toggleNotes(game);
      change(5, (now) => enterDigit(now, 8));

      for (const [before, cell] of steps.reverse()) {
        game = undo(selectCell(game, 40));
        expect(content(game)).toEqual(content(before));
        expect(boardView(game).cells.findIndex(({ selected }) => selected)).toBe(cell);
        expect(statusText(game)).toBe(M7);
      }
      expect(content(game)).toEqual(content(newGame()));
      expect(game.steps).toEqual([]);
    });

    it('goes all the way back after 200 changes', () => {
      let game = newGame();
      for (let turn = 0; turn < 200; turn += 1) game = at(game, turn % 2 === 0 ? 2 : 3, (turn % 9) + 1);
      expect(game.steps).toHaveLength(200);
      for (let turn = 0; turn < 200; turn += 1) game = undo(game);
      expect(content(game)).toEqual(content(newGame()));
      expect(game.steps).toEqual([]);
    });

    it('brings back the notes that a digit replaced', () => {
      const noted = toggleNotes(at(toggleNotes(newGame()), 2, 1, 4));
      expect(view(undo(enterDigit(noted, 4)), 2)).toMatchObject({ digit: 0, notes: [1, 4] });
    });

    it('takes no step for an action that changes nothing', () => {
      const game = at(newGame(), 2, 4);
      const idle = [
        enterDigit(game, 4),
        eraseCell(selectCell(game, 3)),
        at(game, 0, 4),
        eraseCell(selectCell(game, 0)),
        enterDigit(toggleNotes(game), 4),
        eraseCell(selectCell(game, null)),
        enterDigit(selectCell(game, null), 4),
        toggleNotes(game),
        selectCell(game, 40),
      ];
      for (const after of idle) expect(after.steps).toEqual(game.steps);
      expect(game.steps).toHaveLength(1);
    });

    it('leaves Notes as it is', () => {
      const game = toggleNotes(at(newGame(), 2, 4));
      expect(undo(game).notesOn).toBe(true);
      expect(undo(toggleNotes(game)).notesOn).toBe(false);
    });

    it('names the repeat of the digit that was entered before the undone one', () => {
      const repeated = at(newGame(), 6, 5);
      const undone = undo(at(repeated, 40, 5));
      expect(statusText(undone)).toBe(M7);
      expect(statusText(selectCell(undone, 41))).toBe('5 repeats in this row.');
      // And none when the repeat itself is undone.
      expect(statusText(selectCell(undo(undone), 41))).toBe('');
    });

    it('does nothing at the start, except that the last message goes', () => {
      expect(undo(newGame())).toEqual(newGame());
      const undone = undo(at(newGame(), 2, 4));
      expect(statusText(undone)).toBe(M7);
      expect(content(undo(undone))).toEqual(content(undone));
      expect(statusText(undo(undone))).toBe('');
    });
  });

  describe('messages (AC15)', () => {
    it.each([
      ['M3', () => enterDigit(toggleNotes(at(newGame(), 2, 4)), 1), M3],
      ['M6 on', () => toggleNotes(at(newGame(), 2, 4)), NOTES_ON],
      ['M6 off', () => toggleNotes(toggleNotes(at(newGame(), 2, 4))), NOTES_OFF],
      ['M7', () => undo(at(newGame(), 2, 4, 1)), M7],
    ])('%s shows until the next action, also one that changes nothing', (_, make, text) => {
      const game = make();
      expect(statusText(game)).toBe(text);
      expect(statusText(selectCell(game, 3))).toBe('');
      expect(statusText(eraseCell(game))).toBe('');
      const off = game.notesOn ? { ...game, notesOn: false } : game;
      expect(statusText(enterDigit(off, 4))).toBe(''); // The digit that is already there.
      const nothingSelected = { ...game, selected: null };
      expect(statusText(enterDigit(nothingSelected, 4))).toBe(M1);
      expect(statusText(eraseCell(nothingSelected))).toBe(M1);
    });

    it('clears on erasing an empty cell', () => {
      expect(statusText(eraseCell(toggleNotes(selectCell(newGame(), 2))))).toBe('');
    });

    it('goes before M5, M4 and M1', () => {
      const last = GIVENS.lastIndexOf(0);
      const full = at(undo(at(solvedExcept(last), last, 5, 6)), 0);
      expect(statusText(full)).toBe(M5);
      expect(statusText(toggleNotes(full))).toBe(NOTES_ON);
      expect(statusText(toggleNotes(at(newGame(), 6, 5)))).toBe(NOTES_ON);
      expect(statusText(toggleNotes(newGame()))).toBe(NOTES_ON);
    });

    function solvedExcept(skipped: number): Game {
      return SOLUTION.reduce(
        (game, digit, cell) => (GIVENS[cell] === 0 && cell !== skipped ? at(game, cell, digit) : game),
        newGame(),
      );
    }
  });

  it('locks notes and undo on a solved game (AC11)', () => {
    const game = selectCell(solved(), 2);
    expect(isSolved(game)).toBe(true);
    expect(game.steps).not.toEqual([]);
    expect(undo(game)).toBe(game);
    expect(toggleNotes(game)).toBe(game);
    const withNotes = { ...game, notesOn: true };
    expect(enterDigit(withNotes, 1)).toBe(withNotes);
  });
});

describe('screen', () => {
  const find = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
  const cells = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="gridcell"]')];
  const status = (): string | null => find('#status').textContent;
  const selected = (): number[] => cells().flatMap((el, index) => (el.matches('[aria-selected="true"]') ? [index] : []));
  const name = (index: number): string | null => cells()[index].getAttribute('aria-label');
  const notes = (): HTMLElement => find('#notes');
  const undoButton = (): HTMLElement => find('#undo');

  function press(key: string, modifiers: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
    document.activeElement?.dispatchEvent(event);
    return event.defaultPrevented;
  }

  function type(cell: number, keys: string): void {
    cells()[cell].focus();
    for (const key of keys) press(key);
  }

  beforeEach(async () => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function close() {
      this.open = false;
    };
    const page = new DOMParser().parseFromString(html, 'text/html');
    document.body.replaceChildren(page.querySelector('main')!);
    vi.resetModules();
    generatePuzzle.mockReset().mockReturnValue(GIVENS);
    localStorage.clear();
    await import('../src/main');
  });

  it('has the Notes, Undo and Pause buttons, in that order', () => {
    expect([...find('#actions').children].map((el) => el.textContent?.trim())).toEqual(['Notes', 'Undo', 'Pause']);
    expect(notes().getAttribute('aria-pressed')).toBe('false');
    expect(undoButton().getAttribute('aria-disabled')).toBe('true');
  });

  it('switches Notes with the button and with N, and says so', () => {
    notes().click();
    expect(notes().getAttribute('aria-pressed')).toBe('true');
    expect(notes().classList.contains('primary')).toBe(true);
    expect(status()).toBe(NOTES_ON);
    find('#pad [value="5"]').click(); // With no cell selected.
    expect(status()).toBe(M1);
    cells()[2].focus();
    for (const [key, pressed, text] of [['n', 'false', NOTES_OFF], ['N', 'true', NOTES_ON]]) {
      expect(press(key)).toBe(true);
      expect(notes().getAttribute('aria-pressed')).toBe(pressed);
      expect(notes().classList.contains('primary')).toBe(pressed === 'true');
      expect(status()).toBe(text);
    }
  });

  it('draws each note at its own place, and names them (AC13, AC22)', () => {
    type(22, 'n941');
    const places = [...cells()[22].querySelectorAll('.notes > *')].map((el) => el.textContent);
    expect(places).toEqual(['1', '', '', '4', '', '', '', '', '9']);
    expect(name(22)).toBe('Row 3, column 5, notes 1, 4, 9');
    expect(cells()[22].querySelector('.notes')?.getAttribute('aria-hidden')).toBe('true'); // The name has them already.
    find('#pad [value="4"]').click();
    expect(name(22)).toBe('Row 3, column 5, notes 1, 9');
    press('Backspace');
    expect(cells()[22].childElementCount).toBe(0);
    expect(name(22)).toBe('Row 3, column 5, empty');
    type(22, '1n4');
    expect(cells()[22].textContent).toBe('4');
    expect(cells()[22].childElementCount).toBe(0);
    expect(name(22)).toBe('Row 3, column 5, 4');
  });

  it('selects the cell when a note in it is clicked', () => {
    type(22, 'n1');
    cells()[40].focus();
    cells()[22].querySelector<HTMLElement>('.notes > *')!.click();
    expect(selected()).toEqual([22]);
    expect(document.activeElement).toBe(cells()[22]);
  });

  it('ignores a key that is held down where it would switch back and forth', () => {
    type(2, 'n1');
    expect(press('1', { repeat: true })).toBe(true);
    expect(press('n', { repeat: true })).toBe(true);
    expect(name(2)).toBe('Row 1, column 3, notes 1');
    expect(notes().getAttribute('aria-pressed')).toBe('true');
  });

  it.each(['ctrlKey', 'metaKey'])('undoes once while Z is held down with %s, and keeps the browser out', (modifier) => {
    type(2, '4');
    expect(undoButton().getAttribute('aria-disabled')).toBe('false');
    type(3, '6');
    expect(press('z', { [modifier]: true })).toBe(true);
    expect(press('z', { [modifier]: true, repeat: true })).toBe(true);
    expect(cells()[3].textContent).toBe('');
    expect(cells()[2].textContent).toBe('4');
  });

  it.each([
    ['Ctrl+Z', { ctrlKey: true }, 'z'],
    ['Cmd+Z', { metaKey: true }, 'z'],
    ['Cmd+Z with Caps Lock', { metaKey: true }, 'Z'],
  ])('undoes with %s and moves the focus to the changed cell', (_, modifiers, key) => {
    type(2, '4');
    type(3, '6');
    cells()[40].focus();
    expect(undoButton().getAttribute('aria-disabled')).toBe('false');
    expect(press(key, modifiers)).toBe(true);
    expect(cells()[3].textContent).toBe('');
    expect(selected()).toEqual([3]);
    expect(document.activeElement).toBe(cells()[3]);
    expect(status()).toBe(M7);
    press(key, modifiers);
    expect(cells()[2].textContent).toBe('');
    expect(document.activeElement).toBe(cells()[2]);
    expect(undoButton().getAttribute('aria-disabled')).toBe('true');
    expect(press(key, modifiers)).toBe(true); // Not left to the browser, which may have its own undo.
    expect(cells().map((el) => Number(el.textContent))).toEqual(GIVENS);
  });

  it('leaves other key combinations alone', () => {
    type(2, '4');
    const others: [string, KeyboardEventInit][] = [
      ['z', {}],
      ['Z', { metaKey: true, shiftKey: true }],
      ['Z', { ctrlKey: true, shiftKey: true }],
      ['z', { metaKey: true, altKey: true }],
      ['z', { metaKey: true, ctrlKey: true }],
      ['n', { ctrlKey: true }],
      ['n', { metaKey: true }],
      ['n', { altKey: true }],
      ['y', { ctrlKey: true }],
    ];
    for (const [key, modifiers] of others) expect(press(key, modifiers), key + JSON.stringify(modifiers)).toBe(false);
    expect(cells()[2].textContent).toBe('4');
    expect(notes().getAttribute('aria-pressed')).toBe('false');
  });

  it('has these keys only while the focus is in the board (AC21)', () => {
    type(2, '4');
    for (const outside of [undoButton(), find('#pad button'), find('#new-game')]) {
      outside.focus();
      expect(press('n')).toBe(false);
      expect(press('z', { ctrlKey: true })).toBe(false);
      expect(press('z', { metaKey: true })).toBe(false);
    }
    expect(cells()[2].textContent).toBe('4');
    expect(notes().getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the focus on the Undo button when it is pressed there, also with nothing left to undo', () => {
    type(2, '4');
    cells()[40].focus();
    undoButton().focus();
    undoButton().click();
    expect(cells()[2].textContent).toBe('');
    expect(selected()).toEqual([2]);
    expect(undoButton().getAttribute('aria-disabled')).toBe('true');
    expect(undoButton().hasAttribute('disabled')).toBe(false);
    expect(document.activeElement).toBe(undoButton());
    undoButton().click();
    expect(selected()).toEqual([2]);
  });

  it('does not take the focus from the board when pressed with a mouse or finger', () => {
    for (const el of [notes(), undoButton()]) {
      const mouseDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      el.dispatchEvent(mouseDown);
      expect(mouseDown.defaultPrevented).toBe(true);
    }
  });

  it('warns that notes will be lost, and starts the next game with Notes off and nothing to undo (AC12)', () => {
    type(2, 'n1');
    find('#new-game').click();
    expect(find('#new-game-warning').hidden).toBe(false);
    generatePuzzle.mockReturnValue(OTHER);
    find('#new-game-form [type="submit"]').click();
    expect(cells().map((el) => Number(el.textContent))).toEqual(OTHER);
    expect(notes().getAttribute('aria-pressed')).toBe('false');
    expect(notes().classList.contains('primary')).toBe(false);
    expect(undoButton().getAttribute('aria-disabled')).toBe('true');
    expect(status()).toBe('');
  });

  it('does nothing on a solved board (AC11)', () => {
    SOLUTION.forEach((digit, cell) => {
      if (GIVENS[cell] === 0) type(cell, String(digit));
    });
    expect(find('#actions').hidden).toBe(true);
    cells()[40].focus();
    expect(press('n')).toBe(false);
    expect(press('z', { ctrlKey: true })).toBe(false);
    expect(press('z', { metaKey: true })).toBe(false);
    undoButton().click();
    notes().click();
    expect(cells().map((el) => Number(el.textContent))).toEqual(SOLUTION);
    expect(notes().getAttribute('aria-pressed')).toBe('false');
    expect(status()).toBe('');
  });
});
