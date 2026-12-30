// Draws the board and turns clicks, focus and keys on it into actions.
import type { BoardView, CellView } from './core/game';
import { DIGITS, ROWS } from './core/grid';

interface BoardActions {
  readonly select: (cell: number) => void;
  /** A digit from 1 to 9, or 0 to erase. */
  readonly enter: (digit: number) => void;
  readonly toggleNotes: () => void;
  readonly undo: () => void;
  readonly pause: () => void;
}

interface Board {
  readonly draw: (view: BoardView) => void;
  /** Moves the focus to the selected cell, or without one to the first empty cell. */
  readonly focus: () => void;
}

const LAST = 80;

/** Where each key moves to. At an edge it stays on the same cell. */
const MOVES: ReadonlyMap<string, (cell: number) => number> = new Map([
  ['ArrowUp', (cell) => (cell < 9 ? cell : cell - 9)],
  ['ArrowDown', (cell) => (cell > LAST - 9 ? cell : cell + 9)],
  ['ArrowLeft', (cell) => (cell % 9 === 0 ? cell : cell - 1)],
  ['ArrowRight', (cell) => (cell % 9 === 8 ? cell : cell + 1)],
  ['Home', (cell) => cell - (cell % 9)],
  ['End', (cell) => cell - (cell % 9) + 8],
]);

const CTRL_MOVES: ReadonlyMap<string, () => number> = new Map([
  ['Home', () => 0],
  ['End', () => LAST],
]);

function element(className: string, role: string): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  el.setAttribute('role', role);
  return el;
}

/** Sets an attribute to "true", or removes it. */
function mark(el: HTMLElement, attribute: string, on: boolean): void {
  if (on) el.setAttribute(attribute, 'true');
  else el.removeAttribute(attribute);
}

function cellName(index: number, { digit, notes, given, conflict }: CellView): string {
  const undecided = notes.length > 0 ? `notes ${notes.join(', ')}` : 'empty';
  const parts = [`Row ${Math.floor(index / 9) + 1}`, `column ${(index % 9) + 1}`, digit === 0 ? undecided : `${digit}`];
  if (given) parts.push('given');
  if (conflict) parts.push('conflict');
  return parts.join(', ');
}

/** Nine places, so that each note is always at the same one. The cell's name has the notes as text. */
function drawNotes(notes: readonly number[]): HTMLElement {
  const el = document.createElement('span');
  el.className = 'notes';
  el.setAttribute('aria-hidden', 'true');
  for (const digit of DIGITS) {
    const place = document.createElement('span');
    place.textContent = notes.includes(digit) ? `${digit}` : '';
    el.append(place);
  }
  return el;
}

/** The digit that a key enters, 0 for the keys that erase, or undefined for any other key. */
function digitOf(key: string): number | undefined {
  if (key === 'Backspace' || key === 'Delete') return 0;
  return /^[0-9]$/.test(key) ? Number(key) : undefined;
}

/**
 * Makes the cells once. Drawing only updates them, because replacing the focused cell would lose the focus. While the
 * game is paused, `cover` takes their place in `root`, and there is no grid.
 */
export function createBoard(
  root: HTMLElement,
  cover: HTMLElement,
  { select, enter, toggleNotes, undo, pause }: BoardActions,
): Board {
  const cells = Array.from({ length: LAST + 1 }, () => element('cell', 'gridcell'));
  const rows = ROWS.map((indexes) => {
    const row = element('row', 'row');
    row.append(...indexes.map((index) => cells[index]));
    return row;
  });

  let locked = false;

  /** -1 outside a cell: the Resume button is in `root` too. */
  const cellAt = (event: Event): number => {
    const cell = (event.target as Element).closest<HTMLElement>('.cell');
    return cell ? cells.indexOf(cell) : -1;
  };

  // However a cell gets the focus, it becomes the selected one.
  root.addEventListener('focusin', (event) => {
    const cell = cellAt(event);
    if (cell !== -1) select(cell);
  });

  // A mouse or finger already moves the focus; a click made by assistive technology may not.
  root.addEventListener('click', (event) => cells[cellAt(event)]?.focus());

  root.addEventListener('keydown', (event) => {
    const from = cellAt(event);
    if (from === -1) return;
    const { key, ctrlKey, metaKey, altKey, shiftKey, repeat } = event;
    const command = ctrlKey || metaKey;
    if (altKey || (locked && (command || !key.startsWith('Arrow')))) return;
    const next = metaKey ? undefined : (ctrlKey ? CTRL_MOVES : MOVES).get(key)?.(from);
    const digit = command ? undefined : digitOf(key);
    const letter = key.toLowerCase(); // Caps Lock may be on.
    if (next !== undefined) cells[next].focus();
    else if (digit !== undefined) {
      if (!repeat) enter(digit); // A key held down would add and remove a note over and over.
    } else if (letter === 'n' && !command) {
      if (!repeat) toggleNotes();
    } else if (letter === 'p' && !command) {
      if (!repeat) pause();
    } else if (letter === 'z' && ctrlKey !== metaKey && !shiftKey) {
      if (!repeat) undo(); // There is no redo, so holding it too long would lose moves for good.
    } else return;
    event.preventDefault();
  });

  const drawCover = (): void => {
    if (cover.parentElement === root && root.childElementCount === 1) return; // Moving it would take the focus from Resume.
    root.removeAttribute('role');
    root.removeAttribute('aria-label');
    root.replaceChildren(cover);
  };

  const draw = (board: BoardView): void => {
    if (board.kind === 'paused') {
      drawCover();
      return;
    }
    const { cells: views } = board;
    locked = board.locked;
    const selected = views.findIndex((view) => view.selected);
    const firstEmpty = views.findIndex((view) => view.digit === 0);
    const tabStop = selected !== -1 ? selected : Math.max(firstEmpty, 0);
    views.forEach((view, index) => {
      const el = cells[index];
      if (view.notes.length > 0) el.replaceChildren(drawNotes(view.notes));
      else el.textContent = view.digit === 0 ? '' : `${view.digit}`;
      el.tabIndex = index === tabStop ? 0 : -1;
      el.setAttribute('aria-label', cellName(index, view));
      mark(el, 'aria-selected', view.selected);
      mark(el, 'aria-readonly', view.given);
      mark(el, 'aria-invalid', view.conflict);
      el.classList.toggle('peer', view.peer);
      el.classList.toggle('same', view.same);
    });
    if (rows[0].parentElement === root) return;
    root.setAttribute('role', 'grid');
    root.setAttribute('aria-label', 'Sudoku board');
    root.replaceChildren(...rows);
  };

  const focus = (): void => cells.find((cell) => cell.tabIndex === 0)?.focus();

  return { draw, focus };
}
