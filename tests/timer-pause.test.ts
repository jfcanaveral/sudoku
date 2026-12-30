// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';
import {
  boardView,
  createGame,
  enterDigit,
  eraseCell,
  isInProgress,
  isSolved,
  pause,
  resume,
  selectCell,
  statusText,
  tick,
  timeText,
  toggleNotes,
  undo,
} from '../src/core/game';
import type { Game } from '../src/core/game';

const parse = (text: string): number[] => [...text].map(Number);

// The example puzzle from Wikipedia's Sudoku article, with its published solution.
const GIVENS = parse('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
const SOLUTION = parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179');
/** The same puzzle with other digits. */
const OTHER = GIVENS.map((digit) => (digit === 0 ? 0 : (digit % 9) + 1));

const M1 = 'Select a cell to start.';
const COVER = 'The board is hidden until you resume.';

const { generatePuzzle } = vi.hoisted(() => ({ generatePuzzle: vi.fn<(level: string) => number[]>() }));
vi.mock('../src/core/generate', () => ({ generatePuzzle }));

describe('rules', () => {
  const newGame = (): Game => createGame('easy', GIVENS);
  const at = (game: Game, cell: number, ...digits: number[]): Game => digits.reduce(enterDigit, selectCell(game, cell));
  const solved = (): Game =>
    SOLUTION.reduce((game, digit, cell) => (GIVENS[cell] === 0 ? at(game, cell, digit) : game), newGame());

  describe('the time (AC32, AC33)', () => {
    it.each([
      [0, '0:00'],
      [999, '0:00'],
      [1000, '0:01'],
      [59_999, '0:59'],
      [60_000, '1:00'],
      [754_000, '12:34'],
      [3_599_999, '59:59'],
      [3_600_000, '1:00:00'],
      [3_754_000, '1:02:34'],
      [36_154_000, '10:02:34'],
      [360_000_000, '100:00:00'],
    ])('%i ms is shown as %s', (elapsed, text) => {
      expect(timeText(elapsed)).toBe(text);
    });

    it('starts at zero and adds up, but not a gap of more than 5 s', () => {
      expect(newGame().elapsedMs).toBe(0);
      const game = tick(tick(newGame(), 300), 5000);
      expect(game.elapsedMs).toBe(5300);
      expect(tick(game, 5001)).toBe(game);
    });

    it('stands still while paused and when solved', () => {
      const paused = pause(tick(newGame(), 300));
      expect(tick(paused, 1000)).toBe(paused);
      expect(tick(resume(paused), 1000).elapsedMs).toBe(1300);
      const done = solved();
      expect(tick(done, 1000)).toBe(done);
    });

    it('is not turned back by undo', () => {
      expect(undo(tick(at(newGame(), 2, 4), 1000)).elapsedMs).toBe(1000);
    });
  });

  describe('pause (AC34, AC35, AC36)', () => {
    /** A game with a digit, notes, a repeat and Notes on. */
    const played = (): Game => at(toggleNotes(at(newGame(), 2, 5)), 3, 1, 6);

    it('leaves nothing of the board to draw, and no message', () => {
      for (const game of [newGame(), played(), selectCell(played(), 2), at(newGame(), 0, 1), undo(played()), toggleNotes(played())]) {
        expect(statusText(game)).not.toBe('');
        expect(boardView(pause(game))).toEqual({ kind: 'paused' });
        expect(statusText(pause(game))).toBe('');
      }
    });

    it('refuses every change, with and without a selection', () => {
      for (const game of [pause(played()), pause(selectCell(played(), 2)), pause(selectCell(played(), null))]) {
        const changes = [(now: Game) => enterDigit(now, 4), eraseCell, toggleNotes, undo];
        for (const change of changes) expect(change(game)).toBe(game);
        const off = { ...game, notesOn: false };
        expect(enterDigit(off, 4)).toBe(off);
      }
    });

    it('gives everything back on resume, except a message that the pause ended', () => {
      const game = selectCell(played(), 40);
      expect(resume(pause(game))).toEqual(game);
      expect(resume(pause(toggleNotes(game)))).toEqual({ ...toggleNotes(game), notice: null });
      expect(undo(resume(pause(game)))).toEqual(undo(game));
    });

    it('still counts as a game that can be lost (AC12)', () => {
      expect(isInProgress(pause(newGame()))).toBe(false);
      expect(isInProgress(pause(played()))).toBe(true);
    });

    it('does not pause a solved game', () => {
      const done = solved();
      expect(isSolved(done)).toBe(true);
      expect(pause(done)).toBe(done);
    });
  });
});

describe('screen', () => {
  const find = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
  const cells = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="gridcell"]')];
  const selected = (): number[] => cells().flatMap((el, index) => (el.matches('[aria-selected="true"]') ? [index] : []));
  const time = (): string | null => find('[role="timer"]').textContent;
  const board = (): HTMLElement => find('#board');
  const pauseButton = (): HTMLElement => find('#pause');
  const resumeButton = (): HTMLElement => find('#resume');
  const paused = (): boolean => cells().length === 0 && document.getElementById('resume') !== null;

  function press(key: string, modifiers: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
    document.activeElement?.dispatchEvent(event);
    return event.defaultPrevented;
  }

  function type(cell: number, keys: string): void {
    cells()[cell].focus();
    for (const key of keys) press(key);
  }

  function startGame(givens: number[]): void {
    generatePuzzle.mockReturnValue(givens);
    find('#new-game').click();
    find('#new-game-form [type="submit"]').click();
  }

  async function load(givens = GIVENS, hidden = false): Promise<void> {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
    const page = new DOMParser().parseFromString(html, 'text/html');
    document.body.replaceChildren(page.querySelector('main')!);
    vi.resetModules();
    generatePuzzle.mockReset().mockReturnValue(givens);
    localStorage.clear();
    await import('../src/main');
  }

  beforeEach(async () => {
    // Also replaces performance.now(), so the time passes only when a test says so.
    vi.useFakeTimers();
    let opener: Element | null = null;
    HTMLDialogElement.prototype.showModal = function showModal() {
      opener = document.activeElement;
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function close() {
      this.open = false;
      (opener as HTMLElement).focus();
    };
    await load();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('the timer (AC6, AC32, AC33)', () => {
    it('runs from 0:00 as soon as the puzzle is there, with nothing selected, and Pause is available', () => {
      expect(find('#meta').textContent?.replace(/\s+/g, ' ').trim()).toBe('Easy · Time 0:00');
      expect(find('#meta .visually-hidden').textContent).toBe('Time');
      vi.advanceTimersByTime(1000);
      expect(time()).toBe('0:01');
      vi.advanceTimersByTime(64_000);
      expect(time()).toBe('1:05');
      expect(selected()).toEqual([]);
      pauseButton().click();
      expect(paused()).toBe(true);
    });

    it('is not a live region that is read out as it changes', () => {
      for (let el: Element | null = find('#time'); el; el = el.parentElement) {
        expect(el.getAttribute('aria-live')).toBeNull();
        expect(el.getAttribute('role') ?? '').not.toMatch(/^(?:status|alert|log)$/);
      }
    });

    it('changes nothing else on the page, and itself only once a second', () => {
      type(2, 'n14');
      const changes = new MutationObserver(() => {});
      changes.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      vi.advanceTimersByTime(3000);
      const records = changes.takeRecords();
      expect(records).toHaveLength(3);
      for (const { target } of records) expect(find('#time').contains(target)).toBe(true);
    });

    it('does not count a gap of more than 5 s between ticks, and goes on after it', () => {
      vi.advanceTimersByTime(2000);
      const now = performance.now.bind(performance);
      vi.spyOn(performance, 'now').mockImplementation(() => now() + 60_000); // As if the device had slept for a minute.
      vi.advanceTimersByTime(500);
      expect(time()).toBe('0:02');
      vi.advanceTimersByTime(1000);
      expect(time()).toBe('0:03');
    });

    it('keeps running behind the new game dialog, and starts again from 0:00 in the next game', () => {
      vi.advanceTimersByTime(3000);
      find('#new-game').click();
      vi.advanceTimersByTime(4000);
      expect(time()).toBe('0:07');
      find('#new-game-cancel').click();
      vi.advanceTimersByTime(1000);
      expect(time()).toBe('0:08');
      vi.advanceTimersByTime(200); // Between two ticks: none of it may go to the next game.
      startGame(OTHER);
      expect(time()).toBe('0:00');
      vi.advanceTimersByTime(999);
      expect(time()).toBe('0:00');
      vi.advanceTimersByTime(251);
      expect(time()).toBe('0:01');
    });

    it('stops when the board is solved, and the panel shows the final time (AC11)', () => {
      vi.advanceTimersByTime(754_900);
      const last = GIVENS.lastIndexOf(0);
      SOLUTION.forEach((digit, cell) => {
        if (GIVENS[cell] === 0 && cell !== last) type(cell, String(digit));
      });
      vi.advanceTimersByTime(100); // Also counts the time since the last tick.
      type(last, String(SOLUTION[last]));
      const lines = (): (string | null)[] => [...document.querySelectorAll('#solved p')].map((el) => el.textContent);
      expect(lines()).toEqual(['You completed this easy puzzle.', 'Time: 12:35']);
      vi.advanceTimersByTime(10_000);
      expect(time()).toBe('12:35');
      expect(lines()[1]).toBe('Time: 12:35');
    });

    it('does not run, and the board is not drawn, when the page opens in a hidden tab', async () => {
      const drawn = vi.spyOn(Element.prototype, 'setAttribute');
      await load(GIVENS, true);
      expect(drawn.mock.calls.filter(([name]) => name === 'aria-label' || name === 'aria-readonly')).toEqual([]);
      expect(paused()).toBe(true);
      vi.advanceTimersByTime(5000);
      expect(time()).toBe('0:00');
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(paused()).toBe(true);
      resumeButton().click();
      expect(cells().map((el) => Number(el.textContent))).toEqual(GIVENS);
      expect(document.activeElement).toBe(cells()[2]);
      vi.advanceTimersByTime(1000);
      expect(time()).toBe('0:01');
    });
  });

  describe('pausing (AC34, AC35)', () => {
    it('stops the time and shows the cover, with the focus on Resume and its description', () => {
      vi.advanceTimersByTime(1900);
      pauseButton().click();
      vi.advanceTimersByTime(60_000);
      expect(time()).toBe('0:01');
      expect(board().querySelector('h2')?.textContent).toBe('Paused');
      expect(board().querySelector('p')?.textContent).toBe(COVER);
      expect(resumeButton().textContent).toBe('Resume');
      expect(document.activeElement).toBe(resumeButton());
      const description = resumeButton().getAttribute('aria-describedby')?.split(' ');
      expect(description?.map((id) => find(`#${id}`).textContent)).toEqual(['Paused', COVER]);
    });

    it('leaves nothing of the puzzle in the document: it is the same for any puzzle and any moves', async () => {
      const page = (): string => document.documentElement.outerHTML;
      type(2, 'n14n');
      type(3, '7');
      expect(find('#status').textContent).toBe('7 repeats in this row.');
      pauseButton().click();
      const first = page();

      await load(OTHER);
      type(80, '1'); // A given: the message is another one.
      type(5, '9');
      cells()[60].focus();
      pauseButton().click();
      expect(page()).toBe(first);

      // What is left has no grid, and no digit except the time and the labels of the pad.
      expect(document.querySelectorAll('[role="grid"], [role="row"], [role="gridcell"], .cell, .notes')).toHaveLength(0);
      expect(board().hasAttribute('aria-label')).toBe(false);
      expect(find('#status').textContent).toBe('');
      expect([...document.querySelectorAll('#pad button')].map((el) => el.outerHTML)).toEqual(
        [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('#pad button')].map((el) => el.outerHTML),
      );
      for (const id of ['#pad', '#time', '#solved-time']) find(id).remove();
      expect(document.body.textContent).not.toMatch(/\d/);
    });

    it('also works on a full board that has a repeat, where the time still runs (AC33)', () => {
      GIVENS.forEach((digit, cell) => {
        if (digit === 0) type(cell, String(cell === 2 ? 1 : SOLUTION[cell]));
      });
      expect(find('#status').textContent).toBe('Board full, but some numbers repeat.');
      vi.advanceTimersByTime(2000);
      expect(time()).toBe('0:02');
      pauseButton().click();
      expect(paused()).toBe(true);
      expect(find('#status').textContent).toBe('');
      vi.advanceTimersByTime(2000);
      expect(time()).toBe('0:02');
    });

    it.each(['p', 'P'])('pauses with %s in the board, once', (key) => {
      cells()[40].focus();
      expect(press(key, { repeat: true })).toBe(true);
      expect(paused()).toBe(false);
      expect(press(key)).toBe(true);
      expect(paused()).toBe(true);
      expect(document.activeElement).toBe(resumeButton());
    });

    it('leaves P alone with a modifier and outside the board', () => {
      cells()[40].focus();
      for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) expect(press('p', { [modifier]: true }), modifier).toBe(false);
      for (const outside of [find('#new-game'), find('#pad button'), pauseButton()]) {
        outside.focus();
        expect(press('p')).toBe(false);
      }
      expect(paused()).toBe(false);
    });

    it('makes the pad and actions inert, and ignores them and every key on Resume', () => {
      type(2, '4');
      type(3, 'n16');
      pauseButton().click();
      expect(['#pad', '#actions'].map((name) => find(name).hasAttribute('inert'))).toEqual([true, true]);
      const before = document.documentElement.outerHTML;
      for (const key of [...'1234567890nNpP', 'Backspace', 'Delete', 'ArrowDown', 'Home', 'End', 'Enter', ' ']) {
        expect(press(key), key).toBe(false);
      }
      for (const modifier of ['ctrlKey', 'metaKey']) {
        for (const key of ['z', 'Home', 'End']) expect(press(key, { [modifier]: true }), modifier + key).toBe(false);
      }
      find('#pad [value="5"]').click();
      find('#pad .erase').click();
      find('#notes').click();
      find('#undo').click();
      board().click();
      expect(document.documentElement.outerHTML).toBe(before);
      expect(document.activeElement).toBe(resumeButton());

      resumeButton().click();
      expect(['#pad', '#actions'].map((name) => find(name).hasAttribute('inert'))).toEqual([false, false]);
      expect(cells()[2].textContent).toBe('4');
      expect(cells()[3].getAttribute('aria-label')).toBe('Row 1, column 4, notes 1, 6');
    });

    it('lets the theme change and a new game be cancelled, without showing the board', () => {
      type(2, '4');
      pauseButton().click();
      find('#theme').click();
      expect(paused()).toBe(true);
      find('#new-game').click();
      expect(find('#new-game-warning').hidden).toBe(false);
      expect(paused()).toBe(true);
      find('#new-game-cancel').click();
      vi.advanceTimersByTime(5000);
      expect(paused()).toBe(true);
      expect(time()).toBe('0:00');
      expect(document.activeElement).toBe(find('#new-game'));
    });

    it('starts a new game that is not paused', () => {
      pauseButton().click();
      startGame(OTHER);
      expect(cells().map((el) => Number(el.textContent))).toEqual(OTHER);
      expect(document.activeElement).toBe(cells()[2]);
      expect(find('#pad').hasAttribute('inert')).toBe(false);
      vi.advanceTimersByTime(1000);
      expect(time()).toBe('0:01');
    });
  });

  describe('resuming (AC36)', () => {
    it('brings back the same board, Notes, undo and time, with the focus on the selected cell', () => {
      type(2, '4');
      type(3, 'n16');
      cells()[40].focus();
      vi.advanceTimersByTime(1400);
      const before = [board().outerHTML, find('#actions').outerHTML];
      press('p');
      vi.advanceTimersByTime(30_000);
      resumeButton().click();
      expect([board().outerHTML, find('#actions').outerHTML]).toEqual(before);
      expect(board().getAttribute('aria-label')).toBe('Sudoku board');
      expect(selected()).toEqual([40]);
      expect(document.activeElement).toBe(cells()[40]);
      vi.advanceTimersByTime(600);
      expect(time()).toBe('0:02');
      for (const [cell, label] of [[3, 'notes 1'], [3, 'empty'], [2, 'empty']] as const) {
        press('z', { ctrlKey: true });
        expect(cells()[cell].getAttribute('aria-label')).toMatch(new RegExp(`, ${label}$`));
      }
      expect(find('#undo').getAttribute('aria-disabled')).toBe('true');
    });

    it('goes to the first empty cell when none was selected', () => {
      type(2, '4');
      startGame(OTHER);
      pauseButton().click();
      resumeButton().click();
      expect(document.activeElement).toBe(cells()[2]);
    });

    it('shows the first message again only while nothing is selected', () => {
      expect(find('#status').textContent).toBe(M1);
      pauseButton().click();
      expect(find('#status').textContent).toBe('');
      resumeButton().click();
      expect(selected()).toEqual([2]);
      expect(document.activeElement).toBe(cells()[2]);
      expect(find('#status').textContent).toBe('');
    });
  });
});
